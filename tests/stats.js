/* أداة الإحصائيات (stats.html + lib/stats-link.js): بيانات تجريبية بس. سيرفر المصنع الحقيقي في الذاكرة زي tests/portal.js.
   STATS_SHOTS=<فولدر/> بيصوّر كل الصفحات. */
'use strict';
const {memServer, memStore} = require('../server/test/mem');
module.exports = async function stats(device, unlock, eq) {
  const server = await memServer(), store = memStore(), {mailbox} = await import('../server/src/partner.js');
  server.url = 'https://factory-sync.mostafasukar33.workers.dev/'; server.log = [];
  const ctx = await device(server), A = await ctx.page('accounts.html'), requests = [], H = {'Access-Control-Allow-Origin': '*'};
  await unlock(A, true);
  let down = false;
  await ctx.route(server.url + '?s=ptn', async route => {
    if (down) return route.abort('failed');
    const b = route.request().postDataJSON(), owner = !['read', 'subscribe', 'find'].includes(b.op); requests.push(b);
    if (owner && !await server.core.auth(b.k)) return route.fulfill({status: 403, headers: H, json: {ok: false, error: 'key'}});
    if (owner && b.op === 'publish' && b.rev !== server.core.seq()) return route.fulfill({status: 409, headers: H, json: {ok: false, error: 'stale'}});
    await route.fulfill({headers: H, json: mailbox(store, b, owner)});
  });
  await A.evaluate(async () => {
    ensureVaults(); ensureMktVault();
    const at = nowS(), t = todayISO(), base = {at, upd: at, del: false, hist: []}, back = n => addDays(t, -n), vs = ['v_main', 'v_mkt'];
    const C = ['شركة النور', 'معرض الأمل', 'محل الجديد', 'مؤسسة تجربة للمقاولات العمومية والتوريدات', 'ورشة السلام', 'عميل واحد', 'عميل اتنين', 'عميل تلاتة', 'عميل أربعة'], W = ['موقع التجمع', 'موقع أكتوبر'], U = ['مورد الخامات', 'مورد الكرتون', 'مورد النحاس'];
    const add = (n, sec, i, o) => db.parties.push(Object.assign({id: sec + i, sec, name: n + ' تجربة'}, base, o));
    C.forEach((n, i) => add(n, 'mkt', i)); W.forEach((n, i) => add(n, 'site', i)); U.forEach((n, i) => add(n, 'sup', i)); add('حساب فرعي', 'mkt', 99, {noTot: true});
    let k = 0; const E = (party, kind, d, o) => db.entries.push(Object.assign({id: 'e_st' + k++, party, kind, date: back(d), dr: 0, cr: 0}, base, {at: at + k}, o));
    const doc = (party, kind, d, lines, disc = 0) => { const s = lines.reduce((n, l) => n + lineTot(l), 0) - disc; E(party, kind, d, Object.assign({lines, disc}, kind === 'inv' || kind === 'rpur' ? {dr: s} : {cr: s})); };
    const pay = (party, d, amt, v, note) => E(party, party.startsWith('sup') ? 'ppay' : 'pay', d, Object.assign({amt, vault: v, note: note || ''}, party.startsWith('sup') ? {dr: amt} : {cr: amt}));
    const I = [['خرطوم 16 مم 4.5 كيلو', 'لفة', 52500], ['خرطوم بيور 5 كيلو', 'لفة', 71033], ['خرطوم مخلوط 3.5 كيلو', 'لفة', 41000], ['ماجيك تجربة', 'كرتونة', 18500], ['سلك تجربة', 'لفة', 93000]], L = (i, q) => ({name: I[i][0], unit: I[i][1], qty: q, price: I[i][2]});
    E('mkt0', 'open', 420, {dr: 4850000}); E('sup0', 'open', 420, {cr: 9000000});
    for (let d = 400, n = 0; d >= 0; d -= 3, n++) {
      const c = n % 11 < 9 ? 'mkt' + n % 11 : 'site' + (n % 11 - 9);
      if (c !== 'mkt6' || d > 100) { doc(c, 'inv', d, [L(n % 5, 6 + n % 17), L((n + 2) % 5, 2.5 + n % 4)], n % 6 ? 0 : 12345); if (c !== 'mkt4' || d > 60) pay(c, Math.max(0, d - 2), 350000 + n * 1777 % 200000, vs[n % 2], n % 9 ? '' : 'تحويل بنكي'); }
      if (n % 13 === 0) doc(c, 'rinv', d, [L(n % 5, 1)]);
      if (n % 5 === 0) doc('sup0', 'pur', d, [{name: 'خامة سابك بيور', unit: 'كيلو', qty: 400 + n, price: 6500}, {name: 'كسر مبلور', unit: 'كيلو', qty: 250, price: 3700}]);
      if (n % 8 === 0) { doc('sup1', 'pur', d, [{name: 'كرتون تعبئة', unit: 'وحدة', qty: 100, price: 900}]); doc('sup2', 'pur', d, [{name: 'نحاس أحمر', unit: 'كيلو', qty: 12, price: 42000}]); }
      if (n % 3 === 0) pay('sup' + n % 2, d, 900000 + n * 1000, 'v_main');
      if (n % 7 === 0) E(c, 'adj', d, {cr: 5000 + n});
    }
    doc('mkt99', 'inv', 3, [L(0, 900)]);
    let j = 0; const T = (type, cat, d, amt, note, o) => db.txs.push(Object.assign({id: 't_st' + j++, type, cat, date: back(d), amt, note, vault: 'v_main', to: ''}, base, o));
    const ce = catsL('exp').map(c => c.id);
    for (let d = 400; d >= 0; d -= 4) { T('exp', ce[d / 4 % ce.length], d, 45000 + d * 111, d % 3 ? '' : 'ملاحظة تجربة ' + d); if (d % 20 === 0) T('inc', 'c_inc1', d, 230000 + d, 'بيع كاش'); if (d % 28 === 0) { T('exp', 'c_psal', d, 300000, 'مرتب', {pt: 'pa'}); T('exp', 'c_pdraw', d, 80000, '', {pt: 'pb'}); T('exp', ce[0], d, 500000, 'قسط جمعية تجربة'); } }
    T('tr', '', 2, 700000, '', {vault: 'v_mkt', to: 'v_main'}); T('exp', ce[1], 1, 20000, '', {vault: 'v_mkt'}); T('inc', 'c_adj_in', 5, 12300, ''); T('inc', 'c_inc2', 6, 77700, 'بيع خردة');
    db.sets.push({id: 'partners', val: {list: [{id: 'pa', name: 'شريك أول'}, {id: 'pb', name: 'شريك تاني'}]}, upd: at, del: false});
    reindex(); dataVer++;
    Object.assign(db.cfg, {sheetKey: 'stats-test-key', sheetOk: true, lastSync: at});
    await srvBoot(); if (!srvOn()) throw Error(JSON.stringify(srvS()));
    go('more');
  });
  A.setDefaultTimeout(20000);
  const shot = async (X, n, o) => { if (process.env.STATS_SHOTS) { await X.waitForFunction(() => document.fonts.status === 'loaded' && document.getAnimations().every(a => a.playState !== 'running')); await X.screenshot({path: process.env.STATS_SHOTS + n + '.png', ...o}); } };
  await shot(A, 'acc-more');
  await A.click('[data-mo=stats]'); await A.click('#stNew'); await A.waitForSelector('#stPin'); await shot(A, 'acc-pin');
  const pin = (await A.textContent('#stPin')).trim();
  eq('الإحصائيات: رقم سري ٨ أرقام، ولينك ثابت', [/^\d{8}$/.test(pin), await A.evaluate(() => /stats(\.html)?$/.test($('.stack b').textContent))], [true, true]);
  const B = await ctx.page('stats.html'); B.setDefaultTimeout(20000);
  await B.addInitScript(u => { window.__srvUrl = u; }, server.url);
  await B.setViewportSize({width: 390, height: 844}); await B.waitForSelector('#pinI'); await shot(B, 'pin');
  await B.fill('#pinI', pin === '00000000' ? '00000001' : '00000000'); await B.click('#pinG'); await B.waitForFunction(() => document.querySelector('#pinM').textContent === 'الرقم مش صح');
  await B.fill('#pinI', pin); await B.click('#pinG'); await B.waitForSelector('.hero');
  /* نفس أرقام الحسابات بالقرش: فترات مختلفة */
  const want = await A.evaluate(() => { const t = todayISO(), R = [[t, t], [weekStart(t), t], [t.slice(0, 8) + '01', t], [t.slice(0, 4) + '-01-01', t], [addDays(t, -200), addDays(t, -33)], ['2000-01-01', t]];
    return R.map(([f, z]) => { const p = profitOf(f, z), m = fbMoves(f, z).R; let col = 0, paid = 0; db.entries.forEach(e => { const q = P.get(e.party); if (e.del || q.noTot || e.date < f || e.date > z) return; if (e.kind === 'pay') col += e.amt; if (e.kind === 'ppay') paid += e.amt; });
      return [f, z, [p.sales, p.cs, p.purch, p.exp, p.inc, p.sal, p.draw, p.net, col, paid, fbSum(m, x => x.dir === 'in'), fbSum(m, x => x.dir === 'out')]]; }); });
  for (const [f, z, w] of want) eq(`الإحصائيات = الحسابات بالقرش (${f} ← ${z})`, await B.evaluate(([f, z]) => { const a = St.agg(f, z); return [a.sales, a.cs, a.purch, a.exp, a.inc, a.sal, a.draw, a.net, a.col, a.paid, a.cin, a.cout]; }, [f, z]), w);
  eq('المتأخرين في الدفع = نفس قايمة الحسابات', await B.evaluate(() => St.people().filter(p => p.late).map(p => p.name).sort()), await A.evaluate(() => lateParties().map(p => p.name).sort()));
  eq('الخزن وليك وعليك = الحسابات', await B.evaluate(() => { const n = St.D.now; return [n.me, n.mk, n.mkt + n.site, n.sup]; }), await A.evaluate(() => { const b = allBalances(), s = f => liveParties().filter(p => !p.noTot && f(p)).reduce((n, p) => n + b.get(p.id), 0); return [vaultBal(''), vaultBal('v_mkt'), s(p => p.sec !== 'sup'), -s(p => p.sec === 'sup')]; }));
  eq('خامات الشهر والسيولة = ملخص المصنع', await B.evaluate(() => { const R = [St.D.day.slice(0, 8) + '01', St.D.day].map(x => Date.parse(x) / 864e5); return [St.D.fac.raw.filter(x => x[0] >= R[0] && x[0] <= R[1]).reduce((n, x) => n + x[4], 0), St.D.liq.available]; }), await A.evaluate(() => { const t = todayISO(); return [Overview.purchases(t.slice(0, 8) + '01', t).raw, Overview.liquidity().q.available]; }));
  eq('مجموع الأصناف = الفواتير بعد المرتجع والخصم', await B.evaluate(() => { const a = St.agg('2000-01-01', St.D.day); return [...a.item.values()].reduce((n, x) => n + x.v, 0) === a.inv - a.ret; }), true);
  /* السر: مفيش رقم سري ولا مفتاح ولا اسم وصل السيرفر */
  const secret = (await B.evaluate(() => localStorage.getItem('fo_stats_v1'))).split('.')[1], sent = JSON.stringify(requests) + server.log.join('');
  eq('الرقم السري والمفتاح والأسامي مبيوصلوش السيرفر', [pin, secret, 'شركة النور', 'ملاحظة تجربة'].filter(x => sent.includes(x)), []);
  /* الشكل: كل صفحة على الموبايل واللاب */
  const checks = () => B.evaluate(() => {
    const bad = []; if (document.documentElement.scrollWidth > innerWidth) bad.push('تمرير أفقي');
    document.querySelectorAll('.seg button, .tabs button, .tile b, .hero b, .hero .v').forEach(b => { if (b.scrollWidth > b.clientWidth + 1) bad.push('طالع برّه: ' + b.textContent); });
    document.querySelectorAll('.seg button').forEach(b => { const r = document.createRange(); r.selectNodeContents(b); if (new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1) bad.push('سطرين: ' + b.textContent); });
    document.querySelectorAll('.box').forEach(x => { const L = [...x.querySelectorAll('.rw>.n,.bh>.n')].map(n => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().left; }); if (L.length && Math.max(...L) - Math.min(...L) > 1.5) bad.push('أرقام مش تحت بعض: ' + x.querySelector('h2').textContent); });
    const z = new Set([...document.querySelectorAll('body *')].filter(e => e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && !e.closest('.n small,script,style')).map(e => getComputedStyle(e).fontSize)); if (z.size > 5) bad.push('أحجام خط: ' + [...z]);
    return bad;
  });
  for (const w of [360, 390, 1280]) {
    await B.setViewportSize({width: w, height: w > 1000 ? 860 : 844});
    for (const p of ['home', 'sales', 'money', 'cust', 'sup', 'fac']) {
      await B.click(`.tabs [data-a="go:${p}"]`); await B.waitForSelector(`.tabs .on[data-a="go:${p}"]`);
      eq(`صفحة ${p} عرض ${w}`, await checks(), []);
      if (w !== 360) await shot(B, `${w}-${p}`, {fullPage: true});
    }
  }
  await B.setViewportSize({width: 390, height: 844});
  /* كل زرار بيفتح تفاصيله من غير أخطاء، والرجوع بيرجّع خطوة خطوة */
  await B.click('[data-a="per:year"]');
  const seen = new Set();
  for (const p of ['home', 'sales', 'money', 'cust', 'sup', 'fac']) {
    await B.click(`.tabs [data-a="go:${p}"]`); await B.waitForSelector(`.tabs .on[data-a="go:${p}"]`);
    for (const a of await B.evaluate(() => [...new Map([...document.querySelectorAll('#m [data-a]')].map(e => [e.dataset.a.split(':')[0], e.dataset.a])).values()].filter(a => !/^(go|per|step|seg)/.test(a)))) {
      await B.locator(`#m [data-a="${a}"]`).first().click(); await B.waitForSelector('#sh.on .rw, #sh.on .emp'); seen.add(a.split(':')[0]);
      if (/^(p|cat|profit|tbl):?/.test(a) && process.env.STATS_SHOTS) await shot(B, 'sheet-' + a.split(':')[0]);
      await B.click('#sh [data-a=back]'); await B.waitForSelector('#sh:not(.on)', {state: 'attached'});
    }
  }
  eq('التفاصيل بتفتح وتقفل', [seen.size >= 10, ctx.errs], [true, []]);
  await B.click('.tabs [data-a="go:cust"]'); await B.locator('#m [data-a^="p:"]').first().click(); await B.waitForSelector('#sh.on');
  const who = await B.textContent('#shT');
  /* التحديث: دفعة جديدة في الحسابات بتوصل لوحدها، والنافذة المفتوحة بتفضل على نفس العميل */
  const n0 = requests.filter(x => x.op === 'publish').length;
  await A.evaluate(() => { closeModal(); const at = nowS(), t = todayISO(); db.entries.unshift({id: 'e_new', party: 'mkt1', kind: 'pay', date: t, dr: 0, cr: 123456, amt: 123456, vault: 'v_main', note: 'ملاحظة جديدة خالص', at, upd: at, del: false, hist: []}); reindex(); saveDB(); });
  await A.waitForFunction(() => !srvPend().length && !syncing);
  const c0 = await B.evaluate(() => { const t = St.D.day; return St.agg(t, t).col; });
  await B.waitForFunction(v => { document.querySelector('#bRef').click(); const t = St.D.day; return St.agg(t, t).col === v; }, c0 + 123456, {polling: 400});
  eq('حركة جديدة وصلت لوحدها، والنافذة على نفس الاسم', [await B.textContent('#shT'), requests.filter(x => x.op === 'publish').length - n0], [who, 1]);
  await A.evaluate(async () => { await syncNow(); await (await import('./lib/stats-link.js')).afterSync(db); });
  eq('مزامنة من غير تغيير: مفيش رفع زيادة', requests.filter(x => x.op === 'publish').length - n0, 1);
  /* غلطة في التصنيف = مبيترفعش (المراجعة قبل الرفع) */
  eq('لو رقم مش راكب على الأرباح مبيترفعش', await A.evaluate(async () => { const f = window.profitOf; window.profitOf = (a, b) => { const r = f(a, b); r.sales += 1; return r; }; try { await (await import('./lib/stats-link.js')).build(); return ''; } catch (e) { return e.message.slice(0, 11); } finally { window.profitOf = f; } }), 'stats:sales');
  /* من غير نت: آخر أرقام محفوظة بتتفتح */
  down = true; await B.reload(); await B.waitForSelector('#st:has-text("مفيش نت")'); await B.waitForSelector('.tile');
  eq('من غير نت: آخر أرقام بتتفتح من غير رقم سري', await B.evaluate(() => !document.querySelector('#pinI')), true);
  down = false;
  await B.evaluate(() => { localStorage.setItem('fo_ui', '{"theme":"dark","fs":"1"}'); uiApply(); }); await B.click('.tabs [data-a="go:home"]'); await shot(B, 'dark-home', {fullPage: true}); await B.click('.tabs [data-a="go:money"]'); await shot(B, 'dark-money', {fullPage: true});
  /* رقم جديد: القديم بيقف */
  await A.evaluate(() => { db.cfg.clash = [{id: 'x', seen: false}]; statsOpen(); }); await A.click('#stNew'); await A.click('#cOk');   // وفيه تعارض مستني: الرقم لازم يظهر برضه
  await A.waitForFunction(p => document.querySelector('#stPin') && document.querySelector('#stPin').textContent.trim() !== p, pin);
  await B.click('#bRef'); await B.waitForSelector('#pinI');
  eq('رقم سري جديد: القديم بيقف والمحفوظ بيتمسح', await B.evaluate(() => [localStorage.getItem('fo_stats_v1'), localStorage.getItem('fo_stats_c')]), [null, null]);
  eq('مفيش أخطاء في الصفحات', ctx.errs, []);
  await ctx.close();
};
