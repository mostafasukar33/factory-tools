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
    const C = ['شركة النور', 'معرض الأمل', 'محل الجديد', 'مؤسسة تجربة للمقاولات العمومية والتوريدات', 'ورشة السلام', 'عميل واحد', 'عميل اتنين', 'عميل تلاتة', 'عميل أربعة'], W = ['موقع التجمع', 'موقع أكتوبر'], U = ['مورد الخامات', 'مورد الكرتون', 'مورد النحاس', 'مورد أرخص'];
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
    doc('sup3', 'pur', 20, [{name: 'خامة سابك بيور', unit: 'كيلو', qty: 100, price: 6100}]); doc('sup2', 'pur', 1, [{name: 'نحاس أحمر', unit: 'كيلو', qty: 5, price: 45000}]); doc('sup3', 'pur', 15, [{name: 'صبغة تجربة', unit: 'كيلو', qty: 10, price: 10000}]); doc('sup3', 'pur', 4, [{name: 'صبغة تجربة', unit: 'كيلو', qty: 10, price: 10100}]);   // النحاس غلي 7% والصبغة 1% بس
    doc('mkt1', 'inv', 10, [{name: I[0][0], unit: I[0][1], qty: 3, price: 61000}]);
    doc('mkt99', 'inv', 3, [L(0, 900)]);
    doc('mkt3', 'pur', 2, [{name: 'شغل من عميل تجربة', unit: 'لفة', qty: 40, price: 21000}]); db.entries.push(Object.assign({id: 'e_stgv', party: 'mkt3', kind: 'ppay', date: back(1), dr: 333300, cr: 0, amt: 333300, vault: 'v_mkt', note: ''}, base));   // أخدنا منه شغل واديناه فلوس (1/1/2027)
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
    return R.map(([f, z]) => { const p = profitOf(f, z), m = fbMoves(f, z).R; let col = 0, paid = 0; db.entries.forEach(e => { const q = P.get(e.party); if (e.del || q.noTot || e.date < f || e.date > z) return; if (e.kind === 'pay') col += e.amt; if (e.kind === 'ppay' && q.sec === 'sup') paid += e.amt; });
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
  /* صفحة العميل والمورد: كل شهر لوحده (بعتله/حصّلت، سحبت/اديته) ورصيد آخر الشهر = الحسابات بالقرش، لكل الحسابات */
  eq('كل شهر لوحده لكل عميل ومورد = الحسابات بالقرش', await B.evaluate(() => St.D.parties.map((p, i) => [p[0], [...St.party(i).M].map(([m, o]) => [m, o.s, o.c, o.end])])), await A.evaluate(() => db.parties.filter(p => !p.noTot).map(p => {
    const s = p.sec === 'sup', g = s ? -1 : 1, l = partyEntries(p.id).filter(e => e.kind !== 'open'), out = []; if (!l.length) return [p.name, out];
    const next = m => addDays(m + '-01', 32).slice(0, 7); let m = l.map(e => e.date).sort()[0].slice(0, 7);
    for (; m <= todayISO().slice(0, 7); m = next(m)) { const q = l.filter(e => e.date.slice(0, 7) === m), pay = q.filter(e => e.kind === (s ? 'ppay' : 'pay')).reduce((n, e) => n + e.amt, 0), all = q.filter(e => !isGot(e) && !isGave(e)).reduce((n, e) => n + (e.dr || 0) - (e.cr || 0), 0) * g; out.unshift([m, all + pay, pay, g * balance(p.id, next(m) + '-01')]); }
    return [p.name, out]; })));
  eq('عميل أخدنا منه شغل واديناه فلوس: كل واحدة لوحدها، مش مبيعات ولا تحصيل', await B.evaluate(() => { const T = St.party(St.D.parties.findIndex(p => p[0].startsWith('مؤسسة تجربة'))), s = k => [...T.M.values()].reduce((n, o) => n + o[k], 0); return [s('got'), s('gave')]; }), [840000, 333300]);
  eq('عمر الدين: مجموعه = الرصيد', await B.evaluate(() => St.D.parties.map((p, i) => St.party(i)).filter(T => T.age.reduce((a, b) => a + b, 0) !== Math.max(0, T.bal)).length), 0);
  /* محتاج متابعة، أولوية التحصيل، ديون العملاء من إمتى، زاد وقلّ */
  const vals = (h, s = '#m') => B.evaluate(([h, s]) => { const b = [...document.querySelectorAll(s + ' .box')].find(x => x.querySelector('h2').textContent === h); return b && [...b.querySelectorAll('.rw')].map(r => [r.querySelector('span').firstChild.textContent, Math.round(+r.querySelector(':scope>.n').textContent.replace(/,/g, '') * 100) / 100]); }, [h, s]);
  const tab = async p => { await B.click(`.tabs [data-a="go:${p}"]`); await B.waitForSelector(`.tabs .on[data-a="go:${p}"]`); };
  await tab('home'); const fl = new Map(await vals('محتاج متابعة')), lateSum = await A.evaluate(() => { const b = allBalances(); return lateParties().reduce((n, p) => n + b.get(p.id), 0) / 100; });
  eq('محتاج متابعة: المتأخرين والعجز = الحسابات، والخامة اللي غلت 1% مبتتحسبش', [fl.get('متأخرين في الدفع'), fl.get('عجز متوقع لحد الجمعة'), fl.get('خامات غليت'), fl.has('بيتباع أقل من تكلفته')], [lateSum, await A.evaluate(() => { const q = Overview.liquidity().q; return q.weeks && q.balance < 0 ? Math.round(-q.balance) / 100 : undefined; }), 1, false]);
  await tab('cust'); const ages = await vals('ديون العملاء من إمتى');
  eq('ديون العملاء من إمتى = مجموع صفحات العملاء والأرصدة', [ages.map(x => x[1]), Math.round(ages.reduce((n, x) => n + x[1], 0) * 100)], await (async () => [await B.evaluate(() => { const s = [0, 0, 0, 0]; St.D.parties.forEach((p, i) => { if (p[1] !== 'sup' && p[2] > 0) St.party(i).age.forEach((v, k) => s[k] += v); }); return s.filter((v, i) => i < 3 || v).map(v => v / 100); }), await A.evaluate(() => { const b = allBalances(); return liveParties().filter(p => p.sec !== 'sup' && !p.noTot).reduce((n, p) => n + Math.max(0, b.get(p.id)), 0); })])());
  await B.click('#m [data-a=prio]'); await B.waitForSelector('#sh.on .rw');
  eq('تكلم مين الأول: المتأخرين كلهم فوق', await B.evaluate(() => { const L = new Set(St.people().filter(p => p.late).map(p => p.name)), n = [...document.querySelectorAll('#sh .rw>span')].map(e => L.has(e.firstChild.data)); return [L.size > 0, n.slice(0, L.size).every(Boolean), n.length]; }), [true, true, await B.evaluate(() => St.people().filter(p => p.sec !== 'sup' && p.bal > 0).length)]);
  await B.click('#sh [data-a=back]'); await B.waitForSelector('#sh:not(.on)', {state: 'attached'});
  await tab('sales'); await B.click('[data-a="per:month"]');
  eq('أصناف زادت وقلّت: مجموع الفروق = فرق المبيعات بالأصناف', await B.evaluate(() => { const R = St.range(), s = (f, t) => [...St.agg(f, t).item.values()].reduce((n, x) => n + x.v, 0); return Math.round(s(R.f, R.t) - s(R.pf, R.pt)) / 100; }), Math.round((await vals('أصناف بيعها زاد أو قلّ')).reduce((n, x) => n + x[1], 0) * 100) / 100);
  await B.click('[data-a="per:year"]');
  if (await B.evaluate(() => St.D.day.slice(5) < '01-31')) await B.click('.per [data-a="step:-1"]');   // أول السنة: لسه مفيش فواتير كفاية في السنة الجديدة، فالسنة اللي فاتت
  /* البحث: من غير همزات، والعميل والمورد */
  const find = async (q, w) => { await B.click('#bFind'); await B.fill('#fI', q); await B.waitForFunction(w => document.querySelector('#fR .rw span')?.firstChild.data === w, w); };
  const back = async () => { const h = await B.textContent('#shT'); await B.click('#sh [data-a=back]'); await B.waitForFunction(h => !document.querySelector('#sh.on') || document.querySelector('#shT').textContent !== h, h); };
  await find('الامل', 'معرض الأمل تجربة'); await shot(B, '390-find');
  for (const [q, w, n] of [['الامل', 'معرض الأمل تجربة', 'cust'], ['مورد الخامات', 'مورد الخامات تجربة', 'sup']]) {
    if (n === 'sup') await find(q, w);
    await B.locator('#fR .rw').first().click(); await B.waitForSelector('.shb.full .mt');
    for (const x of [360, 390, 1280]) {
      await B.setViewportSize({width: x, height: x > 1000 ? 860 : 844}); eq(`صفحة ${w} عرض ${x}`, await checks(), []);
      eq(`جدول الشهور تحت بعض (${n} ${x})`, await B.evaluate(() => { const L = [0, 1].map(i => [...document.querySelectorAll('.mt .mr:not(.mh)')].map(r => { const g = document.createRange(); g.selectNodeContents(r.querySelectorAll('.n')[i]); return g.getBoundingClientRect(); })); return [L.every(l => Math.max(...l.map(a => a.left)) - Math.min(...l.map(a => a.left)) < 1.5), L[0].every((a, i) => a.left > L[1][i].right + 4), document.querySelector('.shb').scrollWidth <= innerWidth]; }), [true, true, true]);
      if (process.env.STATS_SHOTS && x !== 360) { const h = await B.evaluate(() => document.querySelector('.shb').scrollHeight); await B.setViewportSize({width: x, height: Math.ceil(h) + 10}); await shot(B, `${x}-party-${n}`); }
    }
    await B.setViewportSize({width: 390, height: 844});
    const acts = await B.evaluate(() => [...new Map([...document.querySelectorAll('.shb [data-a]')].map(e => [e.dataset.a.split(':')[0], e.dataset.a])).values()].filter(a => !/^(back|per|step|mf|find|p)(:|$)/.test(a)));
    for (const a of acts) { await B.locator(`.shb [data-a="${a}"]`).first().click(); await B.waitForSelector('.shb:not(.full) :is(.rw,.mr)'); await shot(B, `sheet-${n}-` + a.split(':')[0]); await back(); await B.waitForSelector('.shb.full .mt'); }
    eq(`كل تفاصيل صفحة ${n} بتفتح`, acts.map(a => a.split(':')[0]).sort(), n === 'sup' ? ['doc', 'mat', 'pi', 'pm', 'pms', 'pmv'] : ['doc', 'pi', 'pm', 'pms', 'pmv']);
    if (n === 'sup') eq('سعر الكيلو: مين أرخص', await B.evaluate(() => document.querySelector('.shb [data-a^="mat:"][data-a$="m0"] small').textContent.includes('أرخص منه مورد أرخص تجربة بـ 61')), true);
    await B.click('.shb [data-a="mf:pay"]'); await B.waitForSelector('.shb .on[data-a="mf:pay"]'); eq('فلتر الدفعات', await B.evaluate(() => [...new Set([...document.querySelectorAll('.shb .box:last-child .rw>span')].map(e => e.firstChild.data))].length), 1);
    await back(); eq('الرجوع من الصفحة للبحث بنفس الكلمة', await B.inputValue('#fI'), q); await back();
  }
  await B.click('#bFind'); eq('آخر ناس فتحتهم', await B.evaluate(() => [...document.querySelectorAll('#fR .rw>span')].slice(0, 2).map(e => e.firstChild.data)), ['مورد الخامات تجربة', 'معرض الأمل تجربة']); await back();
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
  await B.evaluate(() => { localStorage.setItem('fo_ui', '{"theme":"dark","fs":"1"}'); uiApply(); }); await B.click('.tabs [data-a="go:home"]'); await shot(B, 'dark-home', {fullPage: true}); await B.click('.tabs [data-a="go:money"]'); await shot(B, 'dark-money', {fullPage: true}); if (process.env.STATS_SHOTS) { await B.click('.tabs [data-a="go:cust"]'); await B.locator('#m [data-a^="p:"]').first().click(); await shot(B, 'dark-party'); await back(); }
  /* رقم جديد: القديم بيقف */
  await A.evaluate(() => { db.cfg.clash = [{id: 'x', seen: false}]; statsOpen(); }); await A.click('#stNew'); await A.click('#cOk');   // وفيه تعارض مستني: الرقم لازم يظهر برضه
  await A.waitForFunction(p => document.querySelector('#stPin') && document.querySelector('#stPin').textContent.trim() !== p, pin);
  await B.click('#bRef'); await B.waitForSelector('#pinI');
  eq('رقم سري جديد: القديم بيقف والمحفوظ بيتمسح', await B.evaluate(() => [localStorage.getItem('fo_stats_v1'), localStorage.getItem('fo_stats_c'), localStorage.getItem('fo_stats_r')]), [null, null, null]);
  eq('مفيش أخطاء في الصفحات', ctx.errs, []);
  await ctx.close();
};
