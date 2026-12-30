/* ====================== المكن والتوسعة: الصفحة والنوافذ (بطلبه 30/12/2026، plans/second-place.md) ======================
   بيتحمّل وقت الحاجة بس من accounts.html (astPage/astLoad). الحسبة كلها هناك (astCalc/astInst/astDep)، وهنا الشاشة والتسجيل:
   - page(): الصفحة (#ast) وصفحة كل مكنة (#ast/<id>).
   - الدفعات بنافذة الدفعة العادية (payModal) على حساب البايع، والاستلام فاتورة شرا على نفس الحساب (e_as_<id>)، فمفيش فلوس بتتسجل مرتين.
   - move(): نقل حاجة اتسجلت مصروف أو دفعة لمورد قبل كده. **الخزنة مبتتحركش**: نفس المبلغ والخزنة واليوم ووقت التسجيل (at)، وفي نفس الحفظة، والفترة المقفولة مبتتلمسش. */
const Assets = (() => {
'use strict';
const $1 = s => $('#p-ast ' + s);
const cnt3 = (n, a, b, c, d) => n === 1 ? a : n === 2 ? b : n > 2 && n <= 10 ? fmtQ(n) + ' ' + c : fmtQ(n) + ' ' + d, yrs = n => cnt3(n, 'سنة', 'سنتين', 'سنين', 'سنة'), mons = n => cnt3(n, 'شهر واحد', 'شهرين', 'شهور', 'شهر');
const dSt = d => d ? dispDate(d) : '';
const seller = a => (P.get(a.pid) || {name: '؟'}).name;
const agreed = x => x.got ? x.cost : x.a.price || x.paid;
const left = x => Math.max(0, agreed(x) - x.paid);
const srcOf = e => e.by ? `من جيب ${partName(e.by)} (${e.byk === 'c' ? 'زيادة في نصيبه' : 'هترجعله'})` : e.vault ? (isMkv(e.vault) ? 'من ' + MK_PN : 'من ' + vName(e.vault)) : 'من غير خزنة';
/* المقدم اللي اتكتب في الاتفاق ولسه متسجلش دفعة (الأقساط بتبدأ بعده). من غير السطر ده مجموع الأقساط مكانش بيساوي الباقي (بصورة منه) */
const downDue = x => x.a.inst && x.a.inst.a > 0 ? Math.max(0, agreed(x) - Math.min(x.a.inst.left, agreed(x)) - x.paid) : 0;
/* الحالة بكلمة: لسه ماستلمتهاش / استلمتها / شغالة */
function status(x) {
  const a = x.a;
  if (a.k === 'd') return x.paid > 0 ? 'هيرجعلك' : 'لسه متدفعش';
  if (a.start) return 'شغالة من ' + dSt(a.start);
  if (x.got) return (a.k === 'f' ? 'خلص ' : 'استلمتها ') + dSt(x.got);
  return a.k === 'f' ? (a.price ? 'لسه مخلصش' : 'تجهيز') : 'لسه ماستلمتهاش';
}
const tr = (o, l, sub, amt, amtSub, cls = '') => `<tr ${o ? `data-${o}` : 'class="nohov"'}><td class="w"><b>${esc(l)}</b>${sub ? `<small>${sub}</small>` : ''}</td><td class="am ${cls}">${amt}${amtSub ? `<small>${amtSub}</small>` : ''}</td></tr>`;
const box = (title, tot, rows, id) => rows ? `<section class="ctab"${id ? ` id="${id}"` : ''}><div class="cth"><span>${title}</span><b>${tot}</b></div><table class="cmt"><tbody>${rows}</tbody></table></section>` : '';
const head = (back, t) => `<div class="sech ppbar tb" style="margin-top:0"><a id="asBack">→<em> ${back}</em></a><b class="tt">${t}</b><span></span></div>`;
const hero = (a, b, c, sub) => `<div class="asH"><div><span>الاتفاق كله</span><b>${fmtP(a)}</b></div><div class="g"><span>اتدفع</span><b>${fmtP(b)}</b></div><div class="r"><span>الباقي</span><b>${fmtP(c)}</b></div>${sub ? `<p>${sub}</p>` : ''}</div>`;

function page() {
  if (!db) return;
  const id = decodeURIComponent(location.hash.slice(1)).split('/')[1];
  return id ? itemPage(id) : home();
}

/* ---------- الصفحة ---------- */
function home() {
  const pg = $('#p-ast'), A = astCalc(), t = todayISO(), X = [...A.it.values()], live = X.filter(x => !x.a.own), own = X.filter(x => x.a.own), sum = (L, f) => L.reduce((n, x) => n + f(x), 0);
  const guess = sellersGuess(), odd = A.odd;
  const tot = sum(live, agreed) + sum(odd, o => Math.max(o.cost, o.paid)), rest = sum(live, left) + sum(odd, o => Math.max(0, o.cost - o.paid));
  const by = sum([...A.loans.values(), ...A.caps.values()], v => v), dues = astDue(addDays(t, 60)), d30 = sum(dues.filter(d => d.date <= addDays(t, 30)), d => d.amt);
  const part = k => { const L = live.filter(x => x.a.k === k); return [L.map(x => tr(`a="${esc(x.a.id)}"`, x.a.name, `${norm(seller(x.a)) === norm(x.a.name) ? '' : esc(seller(x.a)) + ' · '}${status(x)}`, fmtP(x.paid), x.got || x.a.price ? (left(x) ? 'باقي ' + fmtP(left(x)) : 'خالص ✔') : '')).join(''), fmtP(sum(L, x => x.paid))]; };
  const [m, mT] = part('m'), [f, fT] = part('f'), [d, dT] = part('d');
  const P1 = new Set([...A.loans.keys(), ...A.caps.keys()]);
  const exps = placeExp('n'), raw = rawNew(), any = live.length || odd.length;
  pg.innerHTML = (isWide() ? '' : head('المزيد', '🏭 المكن والتوسعة')) +
    (any ? hero(tot, A.paid, rest, [by > 0 ? `من جيب الشركا <bdi>${fmtP(by)}</bdi>` : '', A.owe ? `عليك للي استلمته <bdi>${fmtP(A.owe)}</bdi>` : '', d30 ? `أقساط 30 يوم الجايين <bdi>${fmtP(d30)}</bdi>` : ''].filter(Boolean).join(' · '))
      : `<div class="card"><h2>🏭 المكن والتوسعة</h2><p class="asIn">سجّل هنا كل مكنة وتجهيز وتأمين، والدفعات اللي بتدفعها ليهم. الفلوس بتنزل من الخزنة ومبتتحسبش خسارة في الأرباح، والمكن بيبان في الجرد.</p><p class="hint" style="margin:8px 0 0">سجلت فلوس للمكن مصروف قبل كده؟ ضيف المكنة الأول، وبعدها هيظهر زرار «انقل حاجة اتسجلت قبل كده».</p></div>`) +
    `<div class="asB">${any ? '<button class="btn green" id="asPay" type="button">💵 دفعة</button>' : ''}<button class="btn gold" id="asNew" type="button">+ مكنة أو تجهيز</button></div>` +
    (guess.length ? `<div class="card asG"><h2>حسابات في الموردين شكلها للمكن</h2><p class="hint">دفعتلهم من غير فواتير. لو دي فلوس المكن أو المكان الجديد، ضيفهم هنا علشان يخرجوا من «ليا» ومن دفعات الموردين.</p>${guess.map(g => `<div class="asGr"><span>${esc(g.p.name)}<small>اتدفع ${fmtP(g.v)}</small></span><button class="btn line sm" data-g="${esc(g.p.id)}" type="button">ضيفه</button></div>`).join('')}</div>` : '') +
    odd.map((o, i) => `<button class="asW" data-odd="${i}" type="button">«${esc(o.p.name)}»: ${o.cost ? `فاتورة أو رصيد ${fmtP(o.cost)}` : `دفعات ${fmtP(o.paid)}`} لسه مش على مكنة. دوس تربطها ‹</button>`).join('') +
    box('المكن', mT, m, 'asM') + box('التجهيزات', fT, f, 'asF') + box('التأمينات', dT, d, 'asD') +
    box('أقساط جاية (شهرين)', fmtP(sum(dues, x => x.amt)), dues.map(x => tr(`a="${esc(x.id)}"`, x.name, dSt(x.date) + (x.date < t ? ' · <em class="late">متأخر</em>' : ''), fmtP(x.amt))).join(''), 'asI') +
    box('فلوس الشركا', fmtP(by), [...P1].map(id => { const l = A.loans.get(id) || 0, c = A.caps.get(id) || 0; return tr(`pt="${esc(id)}"`, partName(id), [l ? 'هترجعله ' + fmtP(l) : '', c ? 'زيادة في نصيبه ' + fmtP(c) : ''].filter(Boolean).join(' · ') || 'رجعله كله ✔', fmtP(l + c)); }).join(''), 'asP') +
    box('مصاريف المكان الجديد', fmtP(sum(exps, x => x.v)), exps.map(x => tr(`xc="${esc(x.c)}"`, x.n, x.m ? 'الشهر ده ' + fmtP(x.m) : '', fmtP(x.v))).join(''), 'asX') +
    box('خامة نزلت المكان الجديد', kgT(raw.kg), raw.rows.map(r => tr(`rk="${r.k}"`, r.n, r.sub, kgT(r.kg))).join(''), 'asR') +
    box('المكن القديم (قيمته دلوقتي)', fmtP(sum(own, x => x.val)), own.map(x => tr(`a="${esc(x.a.id)}"`, x.a.name, 'من ' + dSt(x.a.date), fmtP(x.val))).join(''), 'asO') +
    `<div class="asL">${any ? '<button class="btn line sm" id="asRaw" type="button">⇄ نقل خامة بين المكانين</button><button class="btn line sm" id="asMove" type="button">↩ انقل حاجة اتسجلت قبل كده</button>' : ''}<button class="btn line sm" id="asOwn" type="button">+ مكنة قديمة</button></div>` +
    qh('<b>إيه اللي بيحصل للفلوس:</b> دفعة المكنة بتنزل من الخزنة، والربح زي ما هو. لما تستلمها الباقي بيدخل في «عليا». ولما تشتغل تمنها بيتوزع على سنين عمرها وينزل نصيب كل شهر من الربح. الإيجار والمرتبات مصروف عادي، بس اختار «الجديد» فيه علشان ميغلّيش تكلفة الكيلو. وعمال المكان الجديد حسن بيحدد مكانهم من تطبيقه، ومرتباتهم بتبان هنا لوحدها. والخامة: اختار «الجديد» في فاتورة الشرا، أو سجّل نقلها من هنا (كيلو بس من غير فلوس).');
  if ($1('#asBack')) $1('#asBack').onclick = () => go('more');
  if ($1('#asPay')) $1('#asPay').onclick = payPick;
  $1('#asNew').onclick = () => itemForm(null);
  if ($1('#asMove')) $1('#asMove').onclick = () => move();
  if ($1('#asRaw')) $1('#asRaw').onclick = () => rawForm(null);
  $1('#asOwn').onclick = () => ownForm(null);
  $$('#p-ast tr[data-rk]').forEach(el => el.onclick = () => rawSheet(el.dataset.rk));
  $$('#p-ast [data-g]').forEach(b => b.onclick = () => itemForm(null, {pid: b.dataset.g}));
  $$('#p-ast [data-odd]').forEach(b => b.onclick = () => itemForm(null, {pid: odd[+b.dataset.odd].p.id}));
  $$('#p-ast tr[data-a]').forEach(el => el.onclick = () => go('ast/' + el.dataset.a));
  $$('#p-ast tr[data-pt]').forEach(el => el.onclick = () => partnerSheet(el.dataset.pt));
  $$('#p-ast tr[data-xc]').forEach(el => el.onclick = () => expSheet(el.dataset.xc));
}
/* ---------- الخامة في المكان الجديد (كيلو بس، من غير فلوس) ----------
   اللي نزل = فواتير الشرا اللي مكتوب عليها «الجديد» (ومرتجعها) ± النقل بين المكانين. النقل سجل إعداد rmv_<رقم> لوحده {d يوم، kg، k النوع، to رايح فين n|o، t ملاحظة}:
   سجلات set كل النسخ بتزامنها، وكل نقلة سجل لوحدها فجهازين ميكتبوش فوق بعض */
const kgT = v => fmtQ(Math.round(v)) + ' ك';
const RK = {pure: 'بيور', recycle: 'ريسايكل', color: 'صبغات وماستر', plastic: 'خامة تانية'};
const rawMvs = () => db.sets.filter(r => !r.del && r.id.startsWith('rmv_') && r.val && r.val.kg > 0);
function rawNew() {
  const M = new Map(), row = k => { if (!M.has(k)) M.set(k, {k, n: RK[k] || Factory.mats[k] || k, kg: 0, buy: 0, mv: 0, odd: 0, L: []}); return M.get(k); };
  const inv = db.entries.filter(e => !e.del && e.pl === 'n' && (e.kind === 'pur' || e.kind === 'rpur') && !(P.get(e.party) || {}).noTot);
  if (inv.length) Overview.rawsOf(inv).forEach(x => { const r = row(x.key); r.kg += x.kg; r.buy += x.kg; if (!x.kg) r.odd += x.value; r.L.push({date: x.date, n: x.who, s: x.name || 'فاتورة', kg: x.kg, e: E.get(x.id)}); });
  rawMvs().forEach(m => { const v = m.val, r = row(v.k), kg = v.to === 'n' ? v.kg : -v.kg; r.kg += kg; r.mv += kg; r.L.push({date: v.d, n: v.to === 'n' ? 'اتنقل من القديم' : 'رجع للقديم', s: v.t || '', kg, m}); });
  const rows = [...M.values()].sort((a, b) => b.kg - a.kg);
  rows.forEach(r => { r.sub = [r.buy ? 'فواتير ' + kgT(r.buy) : '', r.mv ? (r.mv > 0 ? 'نقل ' : 'رجع ') + kgT(Math.abs(r.mv)) : '', r.odd ? `${fmtP(r.odd)} ج من غير وزن` : ''].filter(Boolean).join(' · '); });
  return {rows, kg: rows.reduce((n, r) => n + r.kg, 0)};
}
function rawSheet(k) {
  const r = rawNew().rows.find(x => x.k === k); if (!r) return;
  const L = r.L.sort((a, b) => b.date.localeCompare(a.date));
  modal(`<h3>${esc(r.n)} · المكان الجديد<small class="mnm">${kgT(r.kg)}</small></h3><div class="asLs">${L.slice(0, 80).map((x, i) => `<div class="cm" data-i="${i}"><div class="m"><b>${esc(x.n)}</b><small>${dSt(x.date)}${x.s ? ' · ' + esc(x.s) : ''}</small></div><div class="a">${x.kg ? kgT(x.kg) : '—'}</div></div>`).join('')}</div><button class="btn line" id="axX" type="button" style="margin-top:10px">رجوع</button>`, true);
  $('#axX').onclick = closeModal;
  $$('#modal .cm[data-i]').forEach(el => el.onclick = () => { const x = L[+el.dataset.i]; x.m ? rawForm(x.m) : openEntry(P.get(x.e.party), x.e); });
}
function rawForm(m) {
  const v = m ? m.val : {d: todayISO(), kg: 0, k: 'pure', to: 'n', t: ''}; let dir = v.to;
  modal(`<h3>⇄ ${m ? 'تعديل نقل خامة' : 'نقل خامة بين المكانين'}</h3>
    <div class="fld"><label>رايحة فين؟</label><div class="seg s2" id="rmT">${['n', 'o'].map(x => `<button type="button" data-v="${x}" class="${x === dir ? 'on' : ''}">للمكان ${PLACES[x]}</button>`).join('')}</div></div>
    <div class="fld"><label>كام كيلو</label><input class="inp num amt" id="rmK" inputmode="decimal" placeholder="0" value="${v.kg || ''}"></div>
    <div class="g2"><div class="fld"><label>النوع</label><select class="inp" id="rmN">${Object.entries(RK).map(([k, n]) => `<option value="${k}" ${k === v.k ? 'selected' : ''}>${n}</option>`).join('')}</select></div><div class="fld"><label>التاريخ</label><input class="inp" type="date" id="rmD" value="${esc(v.d)}"></div></div>
    <div class="fld"><label>ملاحظة (اختياري)</label><input class="inp" id="rmO" autocomplete="off" value="${esc(v.t || '')}"></div>
    <p class="hint">كيلو بس: مفيش فلوس بتتحرك، والأرباح والمورد زي ما هم. أجرة العربية سجلها مصروف.</p>
    <div class="mfoot">${m ? '<div class="msec"><button class="btn red sm" id="rmDel" type="button">إلغاء النقلة</button></div>' : ''}<div class="mrow"><button class="btn gold" id="rmOk" type="button">حفظ</button><button class="btn line" id="rmX" type="button">رجوع</button></div></div>`);
  if (!m) focusSoon('#rmK', 50);
  $('#rmX').onclick = closeModal;
  $('#rmK').addEventListener('input', () => { $('#rmK').value = normDigits($('#rmK').value).replace(/[^\d.]/g, ''); });
  $$('#rmT button').forEach(b => b.onclick = () => { dir = b.dataset.v; $$('#rmT button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#rmOk').onclick = () => {
    const kg = Math.round(num($('#rmK').value) * 1000) / 1000, k = $('#rmN').value, d = $('#rmD').value;
    if (!(kg > 0)) return toast('اكتب كام كيلو');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > todayISO()) return toast('راجع التاريخ');
    /* الراجع مينفعش يعدّي اللي نزل هناك أصلاً من النوع ده */
    const here = (rawNew().rows.find(r => r.k === k) || {kg: 0}).kg - (m && m.val.k === k ? (m.val.to === 'n' ? m.val.kg : -m.val.kg) : 0);
    if (dir === 'o' && kg > here) return toast(`اللي نزل المكان الجديد من ${RK[k]} ${kgT(Math.max(0, here))} بس`, 5000);
    putSet(m ? m.id : newId('rmv_'), {d, kg, k, to: dir, t: $('#rmO').value.trim()}); done('اتسجلت ✔');
  };
  if (m) $('#rmDel').onclick = async () => { if (!(await confirmBox('تلغي النقلة دي؟', 'ألغيها', true))) return; m.del = true; touch(m); done('اتلغت'); };
}
/* مصاريف مكان معين بالبند: من نفس مصروفات الأرباح (kwExp). مصاريف حسن: الجزء اللي في المكان ده بس (plAmt) */
function placeExp(pl) {
  const M = new Map(), mo = todayISO().slice(0, 7);
  for (const x of db.txs) { const v = kwExp(x) ? plAmt(x, pl) : 0; if (!v) continue; const g = M.get(x.cat) || {c: x.cat, n: cName(x.cat), v: 0, m: 0, L: []}; g.v += v; if (x.date.slice(0, 7) === mo) g.m += v; g.L.push({x, v, date: x.date, at: x.at}); M.set(x.cat, g); }
  return [...M.values()].sort((a, b) => b.v - a.v);
}
function expSheet(cat) {
  const g = placeExp('n').find(x => x.c === cat); if (!g) return;
  const L = g.L.sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  modal(`<h3>${esc(g.n)} · المكان الجديد</h3><div class="asLs">${L.slice(0, 80).map((x, i) => `<div class="cm" data-i="${i}"><div class="m"><b>${esc(x.x.note || g.n)}</b><small>${dSt(x.date)}${x.x.hs ? ' · من تطبيق حسن' : ''}</small></div><div class="a">${fmtP(x.v)}</div></div>`).join('')}</div><button class="btn line" id="axX" type="button" style="margin-top:10px">رجوع</button>`, true);
  $('#axX').onclick = closeModal;
  $$('#modal .cm[data-i]').forEach(el => el.onclick = () => { const x = L[+el.dataset.i].x; if (x.hs) return hsLoad('hsWin').catch(() => {}); txModal('exp', x); });   // مصاريف حسن بتتعدل من تطبيقه بس
}
/* حسابات موردين اتدفعلها من غير أي فاتورة (الطريقة المؤقتة اللي اتفقنا عليها قبل الصفحة): اقتراح بس، ومفيش حاجة بتتغير غير بدوسته */
const MW = /مكن|ماكين|تجهيز|توسع|تركيب|سمسر|(مكان|مصنع|فرع)\s+(ال)?جديد/;
function sellersGuess() {
  const M = new Map();
  db.parties.forEach(p => { if (!p.del && p.sec === 'sup' && !p.ast && !p.noTot) M.set(p.id, {p, v: 0, bad: false}); });
  for (const e of db.entries) { if (e.del) continue; const g = M.get(e.party); if (!g) continue; if (e.kind === 'ppay') g.v += e.amt; else g.bad = true; }
  return [...M.values()].filter(g => !g.bad && g.v > 0 && (MW.test(norm(g.p.name)) || MW.test(g.p.name) || db.entries.some(e => !e.del && e.party === g.p.id && MW.test(norm(e.note || '')))));
}

/* ---------- صفحة المكنة ---------- */
function itemPage(id) {
  const a = IDX.ast.get(id), pg = $('#p-ast');
  if (!a || a.del) return go('ast');
  const x = astCalc().it.get(id), t = todayISO(), dep = astDepRows(a), I = a.own ? [] : astInst(x), dn = a.own ? 0 : downDue(x), pays = x.pays.slice().sort((p, q) => q.date.localeCompare(p.date) || (q.at || 0) - (p.at || 0));
  const info = [
    ...(a.own ? [['قيمتها يوم ' + dSt(a.date), fmtP(a.val)]] : [[a.k === 'd' ? 'عند' : 'البايع', `<a data-p="${esc(a.pid)}">${esc(seller(a))} ‹</a>`]]),
    ['المكان', PLACES[a.pl || 'n']], ...(a.k === 'd' || a.own ? [] : [['الحالة', status(x)]]),
    ...(a.start ? [['نصيب الشهر من تمنها', fmtP(Math.round(a.base / Math.max(1, Math.round(a.life * 12)))) + ` <small>على ${yrs(a.life)}</small>`], ['اتوزع لحد دلوقتي', fmtP(x.dep) + ` <small>${mons(dep.length)}</small>`], ['قيمتها دلوقتي', fmtP(x.val)]] : []),
    ...(a.note ? [['ملاحظة', esc(a.note)]] : [])];
  pg.innerHTML = head('المكن والتوسعة', esc(a.name)) + (a.own ? '' : hero(agreed(x), x.paid, left(x), x.owe ? 'الباقي داخل في «عليا»' : left(x) && a.k !== 'd' ? 'الباقي مش محسوب في «عليا» لحد ما تستلم' : '')) +
    (dn ? `<div class="card asG" id="aiDnW"><h2>${x.paid > 0 ? "باقي من المقدم" : "المقدم"} ${fmtP(dn)}: دفعته؟</h2><p class="hint">لحد ما تقول إنك دفعته، مش هينزل من الباقي ولا من الخزنة.</p><div class="asB" style="margin:0"><button class="btn gold" id="aiDnP" type="button">أيوه، دفعته</button><button class="btn line" id="aiDnM" type="button">سجلته قبل كده</button></div></div>` : '') +
    `<div class="asB">${a.own ? '' : '<button class="btn green" id="aiPay" type="button">💵 دفعة</button>'}${
      a.k === 'd' ? (x.paid > 0 ? '<button class="btn gold" id="aiBk" type="button">↩ رجعلي</button>' : '') : a.own ? '' : !x.got && (a.k === 'm' || a.price) ? `<button class="btn gold" id="aiGot" type="button">📦 ${a.k === 'f' ? 'خلص' : 'استلمتها'}</button>` : !a.start ? '<button class="btn gold" id="aiSt" type="button">⚙ اشتغلت</button>' : '<button class="btn line" id="aiSt" type="button">⚙ مدة العمر</button>'}
      <button class="btn line" id="aiEd" type="button">✎ تعديل</button></div>
    <div class="card asK">${info.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>` +
    box('الدفعات', fmtP(pays.reduce((n, e) => n + (e.dr || 0) - (e.cr || 0), 0)), pays.map(e => tr(`e="${esc(e.id)}"`, e.note || (e.kind === 'pay' ? 'رجعلك' : 'دفعة'), `${dSt(e.date)} · ${esc(srcOf(e))}`, fmtP((e.dr || 0) - (e.cr || 0)), '', e.kind === 'pay' ? 'neg' : '')).join(''), 'aiL') +
    box(dn ? 'المقدم والأقساط' : 'الأقساط الجاية', fmtP(I.reduce((n, i) => n + i.amt, dn)), (dn ? tr('', 'المقدم', 'لسه مدفعتوش', fmtP(dn)) : '') + I.slice(0, 24).map(i => tr('', dSt(i.date), i.date < t ? '<em class="late">متأخر</em>' : '', fmtP(i.amt))).join(''), 'aiI') +
    (x.got && !a.own && !a.start ? '<div class="asL"><button class="btn line sm" id="aiUn" type="button">مستلمتهاش (رجّعها)</button></div>' : '');
  $1('#asBack').onclick = () => go('ast');
  if ($1('#aiPay')) $1('#aiPay').onclick = () => payModal(P.get(a.pid), 'ppay', null, {ast: a.id});
  if ($1('#aiDnP')) {
    $1('#aiDnP').onclick = () => payDown(a, dn);
    $1('#aiDnM').onclick = () => move();
  }
  if ($1('#aiBk')) $1('#aiBk').onclick = () => payModal(P.get(a.pid), 'pay', null, {ast: a.id});
  if ($1('#aiGot')) $1('#aiGot').onclick = () => gotForm(a);
  if ($1('#aiSt')) $1('#aiSt').onclick = () => startForm(a);
  if ($1('#aiUn')) $1('#aiUn').onclick = async () => { const e = astEnt(a); if (!e) return; if (isLocked(e.date)) return lockToast(); if (!(await confirmBox('هترجع «لسه ماستلمتهاش»، والباقي يخرج من «عليا». الدفعات زي ما هي.', 'رجّعها'))) return; e.del = true; e.delAt = nowS(); touch(e); done('رجعت ✔'); };
  $1('#aiEd').onclick = () => a.own ? ownForm(a) : itemForm(a);
  $$('#p-ast [data-p]').forEach(el => el.onclick = () => go('p/' + el.dataset.p));
  $$('#p-ast tr[data-e]').forEach(el => el.onclick = () => payTap(E.get(el.dataset.e)));
}
const payDown = (a, v) => { payModal(P.get(a.pid), 'ppay', null, {ast: a.id}); $('#pyAmt').value = fmtP(v); };
/* بعد حفظ اتفاق فيه مقدم: «دفعته؟» على طول (بطلبه). بيستنى التنقل اللي قفل نافذة المكنة يخلص، زي ptnAsk */
function askDown(a, n = 0) {
  if (n < 30 && (mdlSkip || !$1('#aiEd') || n < 2)) return setTimeout(() => askDown(a, n + 1), 50);
  const x = astCalc().it.get(a.id), v = x ? downDue(x) : 0;
  if (!v || $('#mask').classList.contains('on') || location.hash !== '#ast/' + a.id) return;
  modal(`<h3>دفعت المقدم ${fmtP(v)}؟<small class="mnm">${esc(a.name)}</small></h3><div class="stack">
    <button class="btn green" id="dnY" type="button">أيوه، دفعته</button><button class="btn line" id="dnM" type="button">دفعته وسجلته قبل كده</button><button class="btn line" id="dnN" type="button">لسه مدفعتوش</button></div>`);
  $('#dnY').onclick = () => payDown(a, v); $('#dnM').onclick = () => move(); $('#dnN').onclick = closeModal;
}
const done = msg => { saveDB(); closeModal(); route(); if (msg) toast(msg); };
/* دفعة اتنقلت من مصروف: تعديل، أو ترجع مصروف زي ما كانت */
function payTap(e) {
  const t = e.from && IDX.tx.get(e.from), p = P.get(e.party);
  if (!t || e.id.startsWith('e_mk_') || isLocked(e.date)) return openEntry(p, e);
  modal(`<div class="kmenu"><button class="btn line" id="ptE" type="button">✎ تعديل الدفعة</button><button class="btn line" id="ptB" type="button">↩ رجّعها مصروف زي ما كانت</button><button class="btn line" id="ptX" type="button">رجوع</button></div>`);
  $('#ptX').onclick = closeModal; $('#ptE').onclick = () => openEntry(p, e);
  $('#ptB').onclick = () => { unmove(e, t); done('رجعت مصروف ✔'); };
}
function payPick() {
  const L = astL().filter(a => !a.own), A = astCalc();
  if (L.length === 1) return payModal(P.get(L[0].pid), 'ppay', null, {ast: L[0].id});
  modal(`<h3>💵 الدفعة على إيه؟</h3><div class="asLs">${L.map(a => { const x = A.it.get(a.id); return `<div class="cm" data-a="${esc(a.id)}"><div class="m"><b>${esc(a.name)}</b><small>${esc(seller(a))}</small></div><div class="a">${left(x) ? fmtP(left(x)) : '—'}<small>${left(x) ? 'باقي' : ''}</small></div></div>`; }).join('')}</div>
    <button class="btn line" id="axX" type="button" style="margin-top:10px">رجوع</button>`, true);
  $('#axX').onclick = closeModal;
  $$('#modal .cm[data-a]').forEach(el => el.onclick = () => { const a = IDX.ast.get(el.dataset.a); payModal(P.get(a.pid), 'ppay', null, {ast: a.id}); });
}

/* ---------- إضافة وتعديل ---------- */
/* حساب مورد موجود ينفع يبقى حساب مكن؟ خامات = لأ (المشتريات هتقل)، وفاتورة في فترة مقفولة = لأ (ربحها هيتغير) */
function canSell(p) {
  const L = partyEntries(p.id), doc = L.filter(e => PUR_K.has(e.kind)), rules = Overview.matRules(), F = Factory;
  if (p.sec !== 'sup') return {no: 'ده حساب عميل مش مورد'};
  if (doc.some(e => (e.lines || []).some(l => F.bought(F.clean(l.name), F.clean(l.unit), rules)))) return {no: `«${p.name}» بتشتري منه خامات. اعمل للمكن حساب جديد باسم تاني (زي «${p.name} - مكن»)`};
  if (doc.some(e => isLocked(e.date))) return {no: `«${p.name}» عليه فاتورة في فترة مقفولة. افتح الفترة من الإعدادات الأول`};
  const pays = L.filter(isPay), pv = pays.reduce((n, e) => n + (e.dr || 0) - (e.cr || 0), 0), dv = doc.reduce((n, e) => n + (e.cr || 0) - (e.dr || 0), 0);
  return {pays: pays.length, pv, dv, inv: doc.filter(e => e.kind === 'pur')};
}
function itemForm(a, pre = {}) {
  const isNew = !a, x = a && astCalc().it.get(a.id), pid0 = a ? a.pid : pre.pid || '', I = (a && a.inst) || {};
  const sup = liveParties().filter(p => p.sec === 'sup').sort((p, q) => !!q.ast - !!p.ast || p.name.localeCompare(q.name, 'ar'));
  let k = a ? a.k : 'm', pl = a ? a.pl || 'n' : 'n';
  const fixed = a && (x.pays.length || x.got);   // عليها حركات: البايع مبيتغيرش من هنا (الدفعة الواحدة بتتنقل من نافذتها)
  modal(`<h3>${isNew ? 'مكنة أو تجهيز جديد' : 'تعديل'}</h3>
    <div class="fld"><div class="seg s3" id="aiK">${Object.entries(AST_K).map(([v, n]) => `<button type="button" data-v="${v}" class="${v === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    <div class="fld"><label>الاسم</label><input class="inp" id="aiN" autocomplete="off" value="${esc(a ? a.name : '')}" placeholder="مثلاً: مكنة خرطوم 1"></div>
    ${fixed ? `<div class="fld"><label>البايع</label><b>${esc(seller(a))}</b></div>` : `<div class="fld"><label>البايع أو لمين</label><select class="inp" id="aiP"><option value="">حساب جديد…</option>${sup.map(p => `<option value="${esc(p.id)}" ${p.id === pid0 ? 'selected' : ''}>${esc(p.name)}${p.ast ? '' : ' (من الموردين)'}</option>`).join('')}</select>
      <input class="inp" id="aiPN" autocomplete="off" placeholder="اسم البايع" style="margin-top:8px"></div>`}
    <div id="aiW"></div>
    <div class="fld"><label id="aiAl">السعر المتفق عليه</label><input class="inp num amt" id="aiA" placeholder="سيبه فاضي لو مفيش اتفاق" value="${a && a.price ? fmtP(a.price) : ''}"></div>
    <div class="fld" id="aiPlW"><label>المكان</label><div class="seg s2" id="aiPl">${['n', 'o'].map(v => `<button type="button" data-v="${v}" class="${v === pl ? 'on' : ''}">${PLACES[v]}</button>`).join('')}</div></div>
    <details class="asDt" id="aiIn" ${I.a ? 'open' : ''}><summary>بالتقسيط؟</summary>
      <div class="g2"><div class="fld"><label>المقدم</label><input class="inp num amt" id="aiDn" placeholder="0" value="${I.a ? fmtP((a.price || 0) - I.left) : ''}"></div><div class="fld"><label>القسط</label><input class="inp num amt" id="aiIa" placeholder="0" value="${I.a ? fmtP(I.a) : ''}"></div></div>
      <div class="g2"><div class="fld"><label>أول قسط يوم</label><input class="inp" type="date" id="aiId" value="${esc(I.d || '')}"></div><div class="fld"><label>كل</label><select class="inp" id="aiIc"><option value="month">شهر</option><option value="week" ${I.c === 'week' ? 'selected' : ''}>أسبوع</option></select></div></div><p class="hint" id="aiIh"></p></details>
    <div class="fld"><label>ملاحظة (اختياري)</label><input class="inp" id="aiT" autocomplete="off" value="${esc(a ? a.note || '' : '')}"></div>
    <div class="mfoot">${isNew ? '' : '<div class="msec"><button class="btn red sm" id="aiDel" type="button">شيلها</button></div>'}<div class="mrow"><button class="btn gold" id="aiOk" type="button">${isNew ? 'إضافة' : 'حفظ'}</button><button class="btn line" id="aiX" type="button">رجوع</button></div></div>`);
  ['#aiA', '#aiDn', '#aiIa'].forEach(s => bindMoney($(s)));
  $('#aiX').onclick = closeModal;
  const show = () => {
    $('#aiAl').textContent = k === 'd' ? 'مبلغ التأمين' : 'السعر المتفق عليه';
    $('#aiPlW').hidden = $('#aiIn').hidden = k === 'd';
    if (!$('#aiP')) return;
    const p = P.get($('#aiP').value); $('#aiPN').hidden = !!p; let w = '';
    if (p && !p.ast) {
      const c = canSell(p);
      if (c.no) w = `<div class="sync warn">${esc(c.no)}.</div>`;
      else {
        w = `<div class="sync"><b>«${esc(p.name)}» هيبقى حساب مكن:</b><br>الخزنة: زي ما هي<br>${c.pays ? `${cnt3(c.pays, 'دفعة', 'دفعتين', 'دفعات', 'دفعة')} بـ ${fmtP(c.pv)} هتتحسب على المكن، وتخرج من «ليا» ومن دفعات الموردين<br>` : ''}الربح: ${c.dv ? `هيزيد ${fmtP(c.dv)} (الفاتورة كانت محسوبة مشتريات)` : 'زي ما هو'}</div>`;
        if (c.inv.length === 1 && !$('#aiA').value) $('#aiA').value = fmtP(docTotal(c.inv[0]));
        if (!$('#aiN').value) $('#aiN').value = c.inv.length === 1 && (c.inv[0].lines || [])[0] ? c.inv[0].lines[0].name : p.name;
        if (isNew && !k0 && /تجهيز|مكان|سمسر/.test(p.name) && !/مكن[هة]/.test(p.name)) { k = 'f'; $$('#aiK button').forEach(b => b.classList.toggle('on', b.dataset.v === k)); }
      }
    }
    $('#aiW').innerHTML = w;
  };
  let k0 = !isNew;
  const hint = () => { const pr = toP($('#aiA').value), dn = toP($('#aiDn').value), i = toP($('#aiIa').value), n = i > 0 ? Math.ceil(Math.max(0, pr - dn) / i) : 0; $('#aiIh').textContent = n ? `الباقي بعد المقدم ${fmtP(pr - dn)} على ${cnt3(n, 'قسط واحد', 'قسطين', 'أقساط', 'قسط')}` : ''; };
  $$('#aiK button').forEach(b => b.onclick = () => { k = b.dataset.v; k0 = true; $$('#aiK button').forEach(z => z.classList.toggle('on', z === b)); show(); });
  $$('#aiPl button').forEach(b => b.onclick = () => { pl = b.dataset.v; $$('#aiPl button').forEach(z => z.classList.toggle('on', z === b)); });
  if ($('#aiP')) $('#aiP').onchange = show;
  ['#aiA', '#aiDn', '#aiIa'].forEach(s => $(s).addEventListener('input', hint));
  show(); hint(); if (isNew && !pid0) focusSoon('#aiN', 50);
  $('#aiOk').onclick = () => {
    const name = $('#aiN').value.trim().replace(/\s+/g, ' '), price = toP($('#aiA').value), note = $('#aiT').value.trim(), now = nowS();
    if (!name) return toast('اكتب الاسم');
    if (price < 0) return toast('راجع السعر');
    let inst = null; const ia = toP($('#aiIa').value), dn = toP($('#aiDn').value), d = $('#aiId').value;
    if (k !== 'd' && ia > 0) {
      if (!price) return toast('اكتب السعر المتفق عليه علشان الأقساط تتحسب');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return toast('اختار يوم أول قسط');
      if (dn < 0 || dn >= price) return toast('المقدم لازم يبقى أقل من السعر');
      inst = {a: ia, d, c: $('#aiIc').value, left: price - dn};
    }
    let p = a ? P.get(a.pid) : null;
    if ($('#aiP')) {
      p = P.get($('#aiP').value);
      const nm = $('#aiPN').value.trim().replace(/\s+/g, ' ');
      if (!p && !nm) return toast('اكتب اسم البايع');
      if (!p) p = liveParties().find(z => z.sec === 'sup' && norm(z.name) === norm(nm));
      if (p && !p.ast) {
        const c = canSell(p); if (c.no) return toast(c.no, 6000);
        if (!$('#aiP').value) { $('#aiP').value = p.id; show(); return toast('الاسم ده موجود في الموردين. راجع اللي هيحصل فوق ودوس تاني', 5000); }
        p.ast = 1; p.noTot = true; touch(p);
      }
      if (!p) { p = {id: newId('p_'), sec: 'sup', name: nm, phone: '', note: '', noTot: true, ast: 1, at: now, upd: now, del: false}; db.parties.push(p); P.set(p.id, p); }
    }
    const o = {k, name, pid: p.id, price, note, pl: k === 'd' ? 'n' : pl, inst};
    if (isNew) {
      stamp(p.id);
      const r = Object.assign({id: newId('as_'), date: todayISO(), at: now, upd: now, del: false, hist: []}, o);
      /* فاتورة شرا اتسجلت قبل كده على الحساب ومش على مكنة = فاتورة الاستلام بتاعتها */
      if (k !== 'd') { const used = new Set(astL().map(z => z.ent)), e = partyEntries(p.id).find(z => z.kind === 'pur' && !used.has(z.id)); if (e) { r.ent = e.id; if (!price) r.price = docTotal(e); } }
      db.asts.push(r); IDX.ast.set(r.id, r); saveDB(); closeModal(); go('ast/' + r.id); route(); if (inst) askDown(r); return toast('اتضافت ✔');
    }
    log(a, `${AST_K[a.k]} ${a.name}`, a.price);
    const e = astEnt(a); if (e && (a.price !== price || a.name !== name) && e.id === 'e_as_' + a.id && !isLocked(e.date)) { (e.hist = e.hist || []).push(snapshot(e)); e.lines = [{name, unit: 'قطعة', qty: 1, price: price || docTotal(e)}]; applyAmounts(e); e.desc = docDesc(e); touch(e); }
    if (a.pid !== o.pid) stamp(o.pid);
    const ask = inst && JSON.stringify(inst) !== JSON.stringify(a.inst || null);
    Object.assign(a, o); touch(a); done('اتحفظ ✔'); if (ask) askDown(a);
  };
  if (!isNew) $('#aiDel').onclick = async () => {
    if (x.pays.length || x.got) return toast('عليها دفعات أو فاتورة استلام. الغيهم أو انقلهم الأول.', 5000);
    if (!(await confirmBox(`تشيل «${a.name}»؟`, 'شيلها', true))) return;
    a.del = true; a.delAt = nowS(); touch(a); saveDB(); closeModal(); go('ast'); route(); toast('اتشالت');
  };
}
const log = (a, desc, v) => (a.hist = a.hist || []).push({t: nowS(), date: a.date || '', desc, dr: v || 0, cr: 0});
/* الحساب هيبقى عليه أكتر من مكنة: الدفعات اللي مش مكتوب عليها حاجة بتتكتب على اللي كانت محسوبة عليها، علشان متتوزعش من تاني */
function stamp(pid) { const A = astCalc(); A.it.forEach(x => { if (x.a.pid === pid) x.pays.forEach(e => { if (!e.ast) { e.ast = x.a.id; touch(e); } }); }); }

/* الاستلام = فاتورة شرا على حساب البايع برقم ثابت، فالباقي بيدخل «عليا» وكشف حسابه مظبوط */
function gotForm(a) {
  const x = astCalc().it.get(a.id);
  modal(`<h3>📦 ${a.k === 'f' ? 'خلص' : 'استلمت'}: ${esc(a.name)}</h3>
    <div class="g2"><div class="fld"><label>التمن النهائي</label><input class="inp num amt" id="agA" placeholder="0" value="${a.price ? fmtP(a.price) : ''}"></div><div class="fld"><label>يوم</label><input class="inp" type="date" id="agD" value="${todayISO()}"></div></div>
    <p class="hint" id="agH"></p><div class="mrow"><button class="btn gold" id="agOk" type="button">تمام</button><button class="btn line" id="agX" type="button">رجوع</button></div>`);
  bindMoney($('#agA')); $('#agX').onclick = closeModal;
  const h = () => { const v = toP($('#agA').value), r = v - x.paid; $('#agH').textContent = v > 0 ? (r > 0 ? `مدفوع ${fmtP(x.paid)}، والباقي ${fmtP(r)} هيدخل في «عليا».` : r < 0 ? `المدفوع أكتر من التمن بـ ${fmtP(-r)}.` : 'مدفوعة بالكامل ✔') : ''; };
  $('#agA').addEventListener('input', h); h();
  $('#agOk').onclick = () => {
    const v = toP($('#agA').value), date = $('#agD').value, id = 'e_as_' + a.id;
    if (v <= 0) return toast('اكتب التمن');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayISO()) return toast('راجع التاريخ');
    if (isLocked(date)) return lockToast();
    const o = {party: a.pid, kind: 'pur', date, lines: [{name: a.name, unit: 'قطعة', qty: 1, price: v}], disc: 0, note: ''};
    let e = E.get(id);
    if (e) { (e.hist = e.hist || []).push(snapshot(e)); Object.assign(e, o, {del: false}); delete e.delAt; touch(e); } else e = addEntry(Object.assign({id}, o));
    applyAmounts(e); e.desc = docDesc(e);
    log(a, 'استلام', v); a.ent = e.id; a.price = v; if (a.inst) a.inst = Object.assign({}, a.inst, {left: Math.min(a.inst.left, v)}); touch(a); done('اتسجل الاستلام ✔');
  };
}
/* بدأت شغل: التمن بيتوزع على العمر (base ثابت من اليوم ده) */
function startForm(a) {
  const x = astCalc().it.get(a.id), base = x.got ? x.cost : x.paid;
  if (!(base > 0)) return toast('لسه مفيش تمن ولا دفعات عليها');
  modal(`<h3>⚙ ${esc(a.name)} اشتغلت</h3>
    <div class="g2"><div class="fld"><label>من يوم</label><input class="inp" type="date" id="atD" value="${a.start || todayISO()}"></div><div class="fld"><label>هتعيش كام سنة</label><input class="inp num" id="atL" inputmode="decimal" value="${a.life || 10}"></div></div>
    <p class="hint" id="atH"></p><div class="mfoot">${a.start ? '<div class="msec"><button class="btn red sm" id="atR" type="button">شيل التوزيع</button></div>' : ''}<div class="mrow"><button class="btn gold" id="atOk" type="button">تمام</button><button class="btn line" id="atX" type="button">رجوع</button></div></div>`);
  $('#atX').onclick = closeModal;
  const h = () => { const l = num($('#atL').value); $('#atH').textContent = l > 0 ? `تمنها ${fmtP(base)}، هينزل من الربح ${fmtP(Math.round(base / Math.max(1, Math.round(l * 12))))} كل شهر.` : ''; };
  $('#atL').addEventListener('input', h); h();
  $('#atOk').onclick = () => {
    const d = $('#atD').value, l = num($('#atL').value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > todayISO()) return toast('راجع التاريخ');
    if (!(l >= 0.5 && l <= 50)) return toast('اكتب عدد السنين (من نص سنة لـ 50)');
    if (isLocked(d) || (a.start && isLocked(a.start))) return lockToast();
    log(a, a.start ? `كانت على ${yrs(a.life)} من ${dSt(a.start)}` : 'بدأت شغل', base); Object.assign(a, {start: d, life: l, base}); touch(a); done('تمام ✔');
  };
  if ($('#atR')) $('#atR').onclick = () => { if (isLocked(a.start)) return lockToast(); log(a, `اتشال التوزيع (كانت على ${yrs(a.life)} من ${dSt(a.start)})`, a.base); a.start = ''; a.life = 0; a.base = 0; touch(a); done('اتشال ✔'); };
}
/* مكنة قديمة: قيمتها النهارده بس. مبتحركش خزنة ولا ربح، ولو كتب عمر بيتوزع من تاريخها */
function ownForm(a) {
  modal(`<h3>${a ? 'تعديل مكنة قديمة' : 'مكنة قديمة عندك'}</h3>
    <div class="fld"><label>الاسم</label><input class="inp" id="aoN" autocomplete="off" value="${esc(a ? a.name : '')}"></div>
    <div class="g2"><div class="fld"><label>تسوى كام</label><input class="inp num amt" id="aoA" placeholder="0" value="${a ? fmtP(a.val) : ''}"></div><div class="fld"><label>يوم</label><input class="inp" type="date" id="aoD" value="${a ? a.date : todayISO()}"></div></div>
    <div class="fld"><label>فاضل في عمرها كام سنة (اختياري)</label><input class="inp num" id="aoL" inputmode="decimal" value="${a && a.life ? a.life : ''}" placeholder="فاضي = قيمتها ثابتة"></div>
    <p class="hint">بتبان في الجرد الشامل بس. مبتحركش الخزنة، ومبتتحسبش ربح.</p>
    <div class="mfoot">${a ? '<div class="msec"><button class="btn red sm" id="aoDel" type="button">شيلها</button></div>' : ''}<div class="mrow"><button class="btn gold" id="aoOk" type="button">حفظ</button><button class="btn line" id="aoX" type="button">رجوع</button></div></div>`);
  bindMoney($('#aoA')); $('#aoX').onclick = closeModal;
  $('#aoOk').onclick = () => {
    const name = $('#aoN').value.trim(), val = toP($('#aoA').value), date = $('#aoD').value, l = num($('#aoL').value) || 0, now = nowS();
    if (!name) return toast('اكتب الاسم'); if (val <= 0) return toast('اكتب قيمتها');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayISO()) return toast('راجع التاريخ');
    if (l && !(l >= 0.5 && l <= 50)) return toast('راجع عدد السنين');
    if (isLocked(date) || (a && a.start && isLocked(a.start))) return lockToast();
    const o = {k: 'm', own: 1, name, val, date, pl: 'o', pid: '', price: 0, life: l, start: l ? date : '', base: l ? val : 0};
    if (a) { log(a, 'مكنة قديمة ' + a.name, a.val); Object.assign(a, o); touch(a); } else { const r = Object.assign({id: newId('as_'), at: now, upd: now, del: false, hist: []}, o); db.asts.push(r); IDX.ast.set(r.id, r); }
    done('اتحفظ ✔');
  };
  if (a) $('#aoDel').onclick = async () => { if (a.start && isLocked(a.start)) return lockToast(); if (!(await confirmBox(`تشيل «${a.name}»؟`, 'شيلها', true))) return; a.del = true; a.delAt = nowS(); touch(a); saveDB(); closeModal(); go('ast'); route(); toast('اتشالت'); };
}

/* ---------- فلوس الشركا ---------- */
function partnerSheet(id) {
  const A = astCalc(), l = A.loans.get(id) || 0, c = A.caps.get(id) || 0;
  const L = [...db.entries.filter(e => !e.del && e.by === id && e.kind === 'ppay' && isAstMv(e)).map(e => ({r: e, date: e.date, at: e.at, n: ((astL().find(a => a.id === e.ast) || {}).name || (P.get(e.party) || {}).name || '') + (e.byk === 'c' ? ' (زيادة في نصيبه)' : ''), v: e.amt})),
    ...db.txs.filter(t => !t.del && t.cat === AST_BACK[0] && t.ap === id).map(t => ({r: t, tx: 1, date: t.date, at: t.at, n: 'رجعله من ' + vName(t.vault), v: -t.amt}))].sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  modal(`<h3>👥 ${esc(partName(id))} والتوسعة</h3><div class="card asK"><div><span>هترجعله</span><b>${fmtP(l)}</b></div><div><span>زيادة في نصيبه</span><b>${fmtP(c)}</b></div></div>
    <div class="asLs">${L.map((x, i) => `<div class="cm" data-i="${i}"><div class="m"><b>${esc(x.n)}</b><small>${dSt(x.date)}</small></div><div class="a">${fmtP(x.v)}</div></div>`).join('')}</div>
    <div class="mrow" style="margin-top:10px">${l > 0 ? '<button class="btn gold" id="apB" type="button">رجّعله فلوس</button>' : ''}<button class="btn line" id="apX" type="button">رجوع</button></div>`, true);
  $('#apX').onclick = closeModal; if ($('#apB')) $('#apB').onclick = () => backForm(id, l);
  $$('#modal .cm[data-i]').forEach(el => el.onclick = () => { const x = L[+el.dataset.i]; x.tx ? txModal('exp', x.r) : openEntry(P.get(x.r.party), x.r); });
}
function backForm(id, max) {
  modal(`<h3>رجّع فلوس ل${esc(partName(id))}</h3><div class="fld"><label>المبلغ</label><input class="inp num amt" id="apA" value="${fmtP(max)}"></div>
    <div class="g2"><div class="fld"><label>طلعت من خزنة</label><select class="inp" id="apV">${vaultOpts(defVault())}</select></div><div class="fld"><label>التاريخ</label><input class="inp" type="date" id="apD" value="${todayISO()}"></div></div>
    <p class="hint">سداد اللي دفعه من جيبه، فمش مصروف ومبيغيرش الربح.</p><div class="mrow"><button class="btn green" id="apOk" type="button">حفظ</button><button class="btn line" id="apX" type="button">رجوع</button></div>`);
  bindMoney($('#apA')); $('#apX').onclick = closeModal; const st = {a: null};
  $('#apOk').onclick = () => {
    const amt = toP($('#apA').value), vault = $('#apV').value, date = $('#apD').value, now = nowS();
    if (amt <= 0) return toast('اكتب المبلغ'); if (amt > max) return toast(`اللي ليه ${fmtP(max)} بس`); if (!vault) return toast('اختار الخزنة');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast('اختار التاريخ'); if (isLocked(date)) return lockToast();
    const hits = cntHits([{v: vault, d: -amt}], date, now); if (cntGate($('#apOk'), hits, st)) return; if (st.a) cntFix(hits, `رد فلوس ${partName(id)} ${fmtP(amt)}`);
    if (!IDX.cat.get(AST_BACK[0])) { const c = {id: AST_BACK[0], type: 'exp', name: AST_BACK[1], ord: 98, upd: 1, del: false}; db.cats.push(c); IDX.cat.set(c.id, c); }
    const r = {id: newId('t_'), type: 'exp', cat: AST_BACK[0], amt, vault, to: '', date, note: 'رجعت ل' + partName(id) + ' (التوسعة)', ap: id, at: now, upd: now, del: false, hist: []};
    db.txs.push(r); IDX.tx.set(r.id, r); done('اتسجلت ✔');
  };
}

/* ---------- نقل حاجة اتسجلت قبل كده ---------- */
const moveList = q => {
  const from = addDays(todayISO(), -240), n = +normDigits(q).replace(/,/g, ''), hit = (s, v) => q ? (n > 0 && v === Math.round(n * 100)) || norm(s).includes(q) : MW.test(norm(s)) || MW.test(s);
  const L = [];
  for (const x of db.txs) if (kwExp(x) && !x.nv && x.vault && (q || x.date >= from) && hit((x.note || '') + ' ' + cName(x.cat), x.amt)) L.push({t: x, date: x.date, at: x.at, n: x.note || cName(x.cat), s: 'مصروف · ' + cName(x.cat), v: x.amt});
  for (const e of db.entries) { if (e.del || e.kind !== 'ppay' || e.chk || (!q && e.date < from)) continue; const p = P.get(e.party); if (!p || p.ast || p.sec !== 'sup' || !hit(p.name + ' ' + (e.note || ''), e.amt)) continue; L.push({e, date: e.date, at: e.at, n: p.name, s: 'دفعة لمورد' + (e.note ? ' · ' + e.note : ''), v: e.amt}); }
  return L.sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0)).slice(0, 80);
};
function move() {
  modal(`<h3>↩ انقل حاجة اتسجلت قبل كده</h3><p class="hint" style="margin:0 0 8px">اختار المصروف أو الدفعة اللي كانت للمكن أو التجهيز. الخزنة مش هتتحرك.</p>
    <input class="inp" id="amQ" type="search" placeholder="🔍 دوّر بالكلام أو المبلغ" autocomplete="off" style="margin-bottom:8px"><div class="asLs" id="amL"></div><button class="btn line" id="amX" type="button" style="margin-top:10px">رجوع</button>`, true);
  $('#amX').onclick = closeModal;
  const draw = () => {
    const q = norm($('#amQ').value.trim()), L = q.length === 1 ? [] : moveList(q);
    $('#amL').innerHTML = L.map((x, i) => `<div class="cm" data-i="${i}"><div class="m"><b>${isLocked(x.date) ? '🔒 ' : ''}${esc(x.n)}</b><small>${dSt(x.date)} · ${esc(x.s)}</small></div><div class="a">${fmtP(x.v)}</div></div>`).join('') || `<div class="empty">${q ? 'مفيش حاجة بالكلام ده' : 'ملقتش مصروف أو دفعة شكلها للمكن. دوّر بالكلام أو المبلغ.'}</div>`;
    $$('#amL .cm').forEach(el => el.onclick = () => { const x = L[+el.dataset.i]; if (isLocked(x.date)) return lockToast(); moveTo(x); });
  };
  $('#amQ').oninput = draw; draw();
}
function moveTo(x) {
  const L = astL().filter(a => !a.own);
  modal(`<h3>انقل ${fmtP(x.v)}</h3><p style="margin:0 0 8px"><b>${esc(x.n)}</b><br><small>${dSt(x.date)} · ${esc(x.s)}</small></p>
    <div class="fld"><label>كانت لإيه؟</label><select class="inp" id="mvA">${L.map(a => `<option value="${esc(a.id)}">${esc(a.name)} — ${esc(seller(a))}</option>`).join('')}</select></div>
    <div class="sync" id="mvI"><b>اللي هيحصل:</b><br>الخزنة: زي ما هي<br>${x.t ? `الربح (${MONTHS[+x.date.slice(5, 7) - 1]}): هيزيد ${fmtP(x.v)}<br>المكن في الجرد الشامل: هيزيد ${fmtP(x.v)}` : `الربح: زي ما هو<br>حساب «${esc(x.n)}»: الدفعة هتتشال منه، والمكن في الجرد الشامل هيزيد ${fmtP(x.v)}`}</div>
    <div class="mrow"><button class="btn gold" id="mvOk" type="button">انقلها</button><button class="btn line" id="mvX" type="button">رجوع</button></div>`);
  $('#mvX').onclick = closeModal;
  $('#mvOk').onclick = () => {
    const a = IDX.ast.get($('#mvA').value); if (!a) return;
    if (x.t) { const e = moveTx(x.t, a); if (!e) return; const mk = e.id.startsWith('e_mk_'); done(mk ? 'اتنقلت ✔' : ''); if (mk) { flushSave(); mkSync(); } else toastUndo('اتنقلت للمكن ✔', () => { unmove(e, x.t); saveDB(); route(); toast('رجعت مصروف ✔'); }); }
    else { const e = x.e, old = {party: e.party, ast: e.ast}; (e.hist = e.hist || []).push(snapshot(e)); to(e, a.pid, a.id); done(''); toastUndo('اتنقلت للمكن ✔', () => { to(e, old.party, old.ast || ''); saveDB(); route(); toast('رجعت ✔'); }); }
  };
}
function to(e, pid, id) { e.party = pid; e.ast = id; if (e.id.startsWith('e_mk_')) mkSetSt(e.id.slice(5), {pid}); applyAmounts(e); touch(e); }
/* المصروف بيتلغي والدفعة بتتسجل في نفس الحفظة بنفس المبلغ والخزنة واليوم ووقت التسجيل، فرصيد الخزنة وعدّ الفلوس مبيتأثروش.
   مصروف أحمد (t_mk_) بيتحوّل من طريق حركة السوق نفسه (mkMove) علشان الوارد يفضل عارفه */
function moveTx(t, a) {
  if (isLocked(t.date)) { lockToast(); return null; }
  const now = nowS(), mk = t.id.startsWith('t_mk_'), o = mk && mkDb().ops[t.id.slice(5)], note = t.note || cName(t.cat);
  if (mk && !o) { toast('المصروف ده من حركة السوق ومش لاقي أصله. حوّله من «الوارد» الأول.', 5000); return null; }
  (t.hist = t.hist || []).push({t: now, date: t.date, desc: `مصروف ${cName(t.cat)} — اتنقل للمكن والتوسعة (${a.name})`, dr: t.amt, cr: 0});
  t.del = true; t.delAt = now; touch(t);
  let e;
  if (mk) { mkMove(Object.assign({}, o, {t: 'spay'}), {pid: a.pid, amt: t.amt, date: t.date, vault: t.vault}); e = E.get('e_mk_' + o.id); }
  else {
    const f = {party: a.pid, kind: 'ppay', date: t.date, amt: t.amt, method: 'نقدي', vault: t.vault}; e = E.get('e_ax_' + t.id);
    if (e) { Object.assign(e, f, {del: false}); delete e.delAt; } else e = addEntry(Object.assign({id: 'e_ax_' + t.id, at: t.at || now}, f));
  }
  e.note = note; e.ast = a.id; e.from = t.id; applyAmounts(e); e.desc = docDesc(e); touch(e);
  return e;
}
function unmove(e, t) { const now = nowS(); e.del = true; e.delAt = now; touch(e); t.del = false; delete t.delAt; touch(t); }

return {page, move: moveTx, unmove};
})();
