/* أداة الإحصائيات (stats.html) من ناحية الحسابات (بطلبه 25/12/2026). بيتحمّل وقت الحاجة بس: من «الإحصائيات» في المزيد والإعدادات، وبعد كل مزامنة مع السيرفر.
   - build(t): قراية بس. بيطلّع كل حركة متصنّفة من نفس دوال البرنامج (المبيعات والمصروفات زي profitOf، الخزنة زي fbMoves، الخامات زي ملخص المصنع)،
     والأداة بتجمع وبس. قبل الرفع بيقارن مجموعه بـ profitOf وcapital: لو فيه فرق قرش واحد مبيترفعش (check).
   - afterSync(d): بيشفّر الأرقام على الجهاز ويرفعها لصندوق على سيرفر المصنع (نفس صناديق رابط الشريك، ?s=ptn، من غير أي تغيير في السيرفر).
   - المفتاح والرقم السري (٨ أرقام) محفوظين ملفوفين في إعداد set اسمه statsBox (srvSeal)، والسيرفر عمره ما يشوفهم ولا يشوف رقم. */
import {random, url64, channel, request, lookupOf, wrap} from '../partner/wire.js';

const PAGE = /^(localhost|127\.)/.test(location.hostname) ? new URL('stats.html', location.href).href : 'https://app.flashoneg.com/stats';
const MAXB = 1550000;   // السيرفر بيقبل 1.6 مليون حرف
const newPin = () => { const a = crypto.getRandomValues(new Uint32Array(2)); return String(a[0] % 10000).padStart(4, '0') + String(a[1] % 10000).padStart(4, '0'); };
const call = (k, box, op, f = {}) => request({k, box, op, ...f}, SRV_URL);
const rest = () => new Promise(r => setTimeout(r, 0));

/* نوع حركة الخزنة في الأرباح، نفس شروط cashSums بالظبط: 0 مصروف، 1 إيراد، 2 بيع كاش، 3 مرتب شريك، 4 مسحوبات شريك، -1 مش في الأرباح */
function plKind(x) {
  if (x.type === 'tr' || NOT_PL.has(x.cat) || isJm(x) || x.iv || x.cat === 'c_ivdraw' || x.cat === 'c_ivcap') return -1;
  if (x.pt || x.cat === 'c_psal' || x.cat === 'c_pdraw') return x.cat === 'c_pdraw' ? 4 : 3;
  return x.type === 'exp' ? 0 : x.cat === 'c_inc1' ? 2 : 1;
}
export const KINDS = ['inv', 'rinv', 'adj', 'pay', 'bnc', 'man', 'pur', 'rpur', 'ppay'];
const CASH = {col: 0, mkcol: 0, cs: 1, inc: 2, ivcap: 3, spay: 4, mkspay: 4, exp: 5, mkexp: 5, part: 6, ivdraw: 7, gave: 8, mkgave: 8};
const CASHN = ['تحصيل من العملاء', 'بيع كاش', 'إيرادات أخرى', 'إيداع مساهمين', 'دفعات للموردين', 'مصروفات', 'الشركاء', 'سحب مساهمين', 'فلوس لعملاء'];

export async function build(t = todayISO()) {
  const S = [''], SI = new Map([['', 0]]), str = s => { s = String(s || '').trim(); let i = SI.get(s); if (i == null) { i = S.push(s) - 1; SI.set(s, i); } return i; };
  const ps = db.parties.filter(p => !p.noTot), PI = new Map(ps.map((p, i) => [p.id, i])), bal = allBalances();
  const K = new Map(KINDS.map((k, i) => [k, i]));
  /* الأصناف بنفس مفتاح تقرير «بالصنف» (الاسم الموحّد + الوحدة)، والقيمة بعد نصيبها من خصم الفاتورة فمجموعها = المبيعات */
  const items = [], II = new Map(), item = l => { const k = norm(l.name) + '|' + (l.unit || ''); let i = II.get(k); if (i == null) { i = items.push([String(l.name || '').trim(), l.unit || '']) - 1; II.set(k, i); } return i; };
  const e = [];
  for (const x of db.entries) {
    if (x.del || x.kind === 'open' || !K.has(x.kind)) continue;
    const p = PI.get(x.party); if (p == null) continue;
    const row = [dayNo(x.date), p, K.get(x.kind), (x.dr || 0) - (x.cr || 0), str(x.note)];
    if (['inv', 'rinv', 'pur', 'rpur'].includes(x.kind)) {
      const sg = x.kind === 'rinv' || x.kind === 'rpur' ? -1 : 1, [ls, sh] = docShares(x), L = [];
      ls.forEach((l, i) => L.push(item(l), Math.round(sg * (+l.qty || 0) * 1000) / 1000, sg * (lineTot(l) - sh[i])));
      if (L.length) row.push(L);
    }
    e.push(row);
  }
  await rest();
  const parts = new Map((((getSet('partners', null) || {}).list) || []).map(p => [p.id, p.name]));
  const x = [];
  for (const r of db.txs) { if (r.del) continue; const k = plKind(r); if (k >= 0) x.push([dayNo(r.date), k, str(k > 2 ? parts.get(r.pt) || cName(r.cat) : cName(r.cat)), r.amt, str(r.note)]); }
  for (const a of db.asts) for (const r of astDepRows(a)) x.push([dayNo(r.date), 0, str(AST_DEP), r.amt, str(a.name)]);   // نصيب المكن من تمنه: مصروف من غير خزنة (زي profitOf)
  const iv = db.ivrs.filter(r => !r.del && ivGet(r.iv) && r.k !== 'cap' && r.k !== 'draw').map(r => [dayNo(r.date), ivSign(r), str(ivGet(r.iv).name)]);
  /* حركة الخزنة: زي شاشة الخزنة (خزن مصطفى وخزنة السوق مع بعض، من غير التحويلات وتسوية الجرد) */
  const m = [];
  for (const r of fbMoves('', '').R) if (r.g in CASH) m.push([dayNo(r.date), r.g === 'col' && isAstMv(r.m.r) ? CASH.inc : CASH[r.g], r.side === 'mk' ? 1 : 0, r.amt, r.party ? PI.get(r.party) ?? -1 : -1, r.party ? (PI.has(r.party) ? 0 : str((P.get(r.party) || {}).name)) : str(r.m.r.note || cName(r.m.r.cat))]);
  await rest();
  const total = s => ps.reduce((n, p) => n + (!p.del && p.sec === s ? bal.get(p.id) || 0 : 0), 0), me = vaultBal(''), mk = hasMkv() ? vaultBal(MKV) : 0;
  const now = {me, mk, mkt: total('mkt'), site: total('site'), sup: astCalc().owe - total('sup'), has: hasMkv() ? 1 : 0,
    vaults: vaultsL().filter(v => !isMkv(v.id)).map(v => [v.name, vaultBal(v.id)]), wait: mkCreds() ? mkPending().length : 0};
  const out = {v: 1, day: t, S, names: [MK_ME, MK_PN], cash: CASHN, parties: ps.map(p => [p.name, p.sec, p.del ? 0 : bal.get(p.id) || 0, p.del ? 1 : 0]), items, e, x, iv, m, now, fac: null, liq: null};
  await rest();
  if (typeof Overview !== 'undefined') Object.assign(out, await factory(t, PI, str));
  check(out, t);
  return out;
}

/* المصنع والسيولة: من ملخص المصنع نفسه. الخامات والوزن من أول السنة اللي فاتت (علشان مقارنة السنة بالسنة)، والتكلفة شهر بشهر آخر 12 شهر */
async function factory(t, PI, str) {
  const F = Factory, from = (+t.slice(0, 4) - 1) + '-01-01', data = Overview.read(from, t), A = F.analyze(data, from, t);
  await rest();
  const types = Object.keys(F.types), mats = Object.keys(F.mats);
  const raw = A.raws.map(r => [dayNo(r.date), PI.get(r.party) ?? -1, str(r.name), Math.round((r.kg || 0) * 1000) / 1000, r.value, mats.indexOf(r.key)]);
  const sold = new Map();
  for (const r of A.sold) { const k = dayNo(r.date) + '|' + types.indexOf(r.type), o = sold.get(k) || [0, 0]; o[0] += r.kg; o[1] += r.value; sold.set(k, o); }
  const months = [], rn = v => v == null || !Number.isFinite(v) ? null : Math.round(v);
  for (let i = 11, mo = t.slice(0, 7); i >= 0; i--) {
    const d = new Date(Date.UTC(+mo.slice(0, 4), +mo.slice(5) - 1 - i, 1)).toISOString().slice(0, 7), a = d + '-01', z = i ? addDays(addDays(a, 32).slice(0, 7) + '-01', -1) : t;
    if (a < from) continue;
    const r = F.analyze(data, a, z);
    months.push([d, rn(r.sums.out || 0), rn(r.load), rn(r.recipes.pure?.unit), rn(r.recipes.blend?.unit)]);
    await rest();
  }
  const base = addDays(t, -59), d60 = Overview.read(base, t), c = F.analyze(d60, base, t);
  const cost = {from: base, load: rn(c.load), out: rn(c.sums.out || 0), total: rn(c.total), parts: Object.entries(F.costs).map(([k, n]) => [n, rn(c.sums[k] || 0)]).filter(z => z[1]),
    mixes: Object.entries(c.recipes).map(([k, r]) => [F.types[k], rn(r.now), rn(r.unit), c.stats[k]?.kg > 0 ? rn(c.stats[k].value / c.stats[k].kg) : null]).filter(z => z[1] != null || z[2] != null || z[3] != null)};
  await rest();
  const st = Overview.estimate(t), C = matCnts().filter(z => z[0] <= t).at(-1), q = Overview.liquidity().q;
  return {
    fac: {from, types: types.map(k => F.types[k]), mats: mats.map(k => F.mats[k]), raw, sold: [...sold].map(([k, o]) => [...k.split('|').map(Number), Math.round(o[0] * 1000) / 1000, Math.round(o[1])]), months, cost, stock: st && [st.lo, st.hi, C ? C[0] : '']},
    liq: {weeks: q.weeks, available: q.available, need: q.need, balance: q.balance, spend: q.spend, held: q.held, guess: q.guess, reserve: q.reserve, collected: q.collected, paid: q.paid,
      pending: q.pending.concat(q.unsure).map(z => [z.name, z.date, z.amt])}
  };
}

/* المراجعة قبل الرفع: مجموع الأداة = تقرير الأرباح في البرنامج بالقرش (الشهر، السنة، وكله)، والخزن والأرصدة = ملخص المصنع */
export function sums(o, f, t) {
  const a = dayNo(f), z = dayNo(t), r = {sales: 0, cs: 0, purch: 0, exp: 0, inc: 0, sal: 0, draw: 0, iv: 0};
  for (const [d, p, k, v] of o.e) { if (d < a || d > z) continue; const sup = o.parties[p][1] === 'sup'; if (k === 6 || k === 7 || (sup && k === 2)) r.purch -= v; else if (sup) continue; else if (k < 3) r.sales += v; }
  for (const [d, k, , v] of o.x) if (d >= a && d <= z) r[['exp', 'inc', 'cs', 'sal', 'draw'][k]] += v;
  for (const [d, v] of o.iv) if (d >= a && d <= z) r.iv += v;
  r.sales += r.cs; r.net = r.sales + r.inc - r.purch - r.exp - r.sal;
  return r;
}
function check(o, t) {
  for (const [f, to] of [[t.slice(0, 8) + '01', t], [t.slice(0, 4) + '-01-01', t], ['1990-01-01', '2100-01-01']]) {
    const a = sums(o, f, to), b = profitOf(f, to);
    for (const k of ['sales', 'cs', 'purch', 'exp', 'inc', 'sal', 'draw', 'iv', 'net']) if (Math.round(a[k]) !== Math.round(b[k])) throw new Error('stats:' + k + ' ' + f);
  }
}

/* ---------- الرفع ---------- */
const boxOf = () => { const s = getSet('statsBox', null); return s && s.box ? s : null; };
async function unlockBox(s, K) { const o = await srvOpen(K, {kind: 'portal', id: 'stats', upd: 1, data: s.data}); return {box: s.box, secret: o.secret, pin: o.pin, wire: await channel(s.box, o.secret)}; }
let done = '', lastTag = '', busy = false;
async function pack(w, o) {
  let data = await w.sealZ(o);
  /* لو الحسابات كبرت أوي: الأصناف القديمة بس هي اللي بتتشال من الأداة (o.cut)، والفلوس كلها بتفضل */
  for (const back of [730, 365, 180]) { if (data.length <= MAXB) break; o.cut = addDays(o.day, -back); const c = dayNo(o.cut); o.e.forEach(r => { if (r[0] < c && r.length > 5) r.length = 5; }); data = await w.sealZ(o); }
  if (data.length > MAXB) throw new Error('big');
  return data;
}
async function publish(s, d, K) {
  const rev = srvS().cur, t = todayISO(), key = [s.box, dataVer, rev, t].join('|');
  if (key === done) return true;
  const ready = () => db === d && rev === srvS().cur && t === todayISO() && !srvPend().length;   // تعارض مستني مراجعة مبيوقفش الأداة: الأرقام = اللي ظاهر في الحسابات
  if (!ready()) return false;
  const u = await unlockBox(s, K), o = await build(t);
  if (!ready()) return false;
  const tag = await u.wire.tag(JSON.stringify(o));
  if (tag !== lastTag) {
    const st = await call(K.tok, s.box, 'status').catch(e => { if (e.message !== 'gone') throw e; return null; });
    if (!st || st.tag !== tag || !st.pin) {
      const data = await pack(u.wire, o);
      if (!ready()) return false;
      try { await call(K.tok, s.box, 'publish', {data, tag, rev}); }
      catch (e) { if (e.message !== 'stale') throw e; done = key; return false; }   // جهاز تاني رفع لنفس المزامنة: الجاية بترفع الجديد
      if (!st || !st.pin) await call(K.tok, s.box, 'pin', {lookup: await lookupOf(u.pin), ...await wrap(u.pin, u.secret)});
    }
    lastTag = tag;
  }
  done = key;
  return true;
}
/* بعد كل مزامنة ناجحة. أي فشل هنا ساكت: المزامنة الجاية بتعيد، والأداة نفسها بتقول آخر أرقام وصلتها إمتى */
export async function afterSync(d) {
  const s = db === d && srvOn() && boxOf();
  if (!s || busy) return;
  busy = true;
  try { await publish(s, d, await srvKeys()); } catch (e) { console.warn('stats', e && e.message); } finally { busy = false; }
}

/* ---------- نافذة «الإحصائيات» في الحسابات ---------- */
export async function manage() {
  const d = db;
  if (!srvOn()) return toast('لازم سيرفر الحسابات يكون متصل الأول. استنى المزامنة تخلص وجرّب تاني');
  const K = await srvKeys(), s = boxOf(), u = s && await unlockBox(s, K), st = s && await call(K.tok, s.box, 'status').catch(e => { if (e.message !== 'gone') throw e; return null; });
  if (db !== d) return;
  const show = PAGE.replace(/^https?:\/\//, ''), when = n => new Date(n).toLocaleString('ar-EG-u-nu-latn', {day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit'});
  modal('<h3>📊 أداة الإحصائيات</h3><div class="stack">' + (st ? `<p>افتح اللينك ده على موبايلك<br><b dir="ltr">${esc(show)}</b></p>
      <p>واكتب الرقم السري مرة واحدة<br><b id="stPin" dir="ltr" style="font-size:var(--f5);letter-spacing:.12em">${u.pin}</b></p>
      <p class="hint">آخر أرقام اتبعتت ${when(st.updated)} · آخر فتح ${st.opened ? when(st.opened) : 'لسه متفتحتش'}</p>
      <p class="hint">أي حد معاه الرقم ده هيشوف كل أرقامك. متبعتوش لحد.</p>
      <button class="btn gold" id="stOpen" type="button">افتح الأداة</button><button class="btn line" id="stCopy" type="button">نسخ الرقم السري</button>`
    : s ? '<p>الرقم اتعمل بس الأرقام لسه مترفعتش. استنى المزامنة تخلص وافتح الشاشة دي تاني.</p>'
    : '<p>كل أرقام المصنع في أداة لوحدها، للفرجة بس. اعمل رقم سري علشان تفتحها بيه.</p>') +
    `<button class="btn ${st ? 'line' : 'gold'}" id="stNew" type="button">${s ? 'رقم سري جديد' : 'اعمل رقم سري'}</button>` +
    (s ? '<button class="btn red" id="stStop" type="button">إيقاف الأداة</button>' : '') + '<button class="btn line" id="stX" type="button">رجوع</button></div>');
  $('#stX').onclick = closeModal;
  if (st) {
    $('#stOpen').onclick = () => window.open(PAGE, '_blank', 'noopener');
    $('#stCopy').onclick = () => navigator.clipboard.writeText(u.pin).then(() => toast('اتنسخ الرقم'), () => toast('النسخ منفعش'));
  }
  let run = false;
  const change = async make => {
    if (run) return; run = true;
    try {
      if (s && !await confirmBox(make ? 'الرقم القديم هيقف على كل الأجهزة، وهتكتب الرقم الجديد.' : 'الأداة هتقف على كل الأجهزة لحد ما تعمل رقم جديد.', make ? 'رقم جديد' : 'إيقاف', true)) return;
      let next = null;
      if (make) { const box = url64(random()); next = {box, data: await srvSeal(K, 'portal', {id: 'stats', upd: 1, secret: url64(random()), pin: newPin()})}; await call(K.tok, box, 'status').catch(e => { if (e.message !== 'gone') throw e; }); }
      if (s) await call(K.tok, s.box, 'stop');
      if (db !== d) return;
      done = lastTag = '';
      putSet('statsBox', next || {}); await saveDB(true); closeModal();
      if (!next) { schedSync(); return toast('الأداة وقفت'); }
      toast('بجهّز الأرقام…', 1500);
      for (let i = 0; i < 30 && db === d; i++) {   // المزامنة الأول (الأرقام بترفع بعدها)
        if (!syncing) await syncNow();
        if (!busy && !srvPend().length && srvOn()) { busy = true; try { if (await publish(boxOf(), d, K)) break; } finally { busy = false; } }
        await new Promise(r => setTimeout(r, 300));
      }
      if (db === d) await manage();
    } catch (e) { console.warn('stats', e && e.message); toast(/^stats:/.test(e && e.message) ? 'فيه رقم مش راكب على تقرير الأرباح، فالأرقام متبعتتش. قول لـ Claude' : 'منفعش دلوقتي. اتأكد من النت وجرّب تاني'); } finally { run = false; }
  };
  $('#stNew').onclick = () => change(true);
  if (s) $('#stStop').onclick = () => change(false);
}
