/*
  اختبار السرعة: حسابات تجريبية كبيرة (أكبر من الشغل الحقيقي بكتير) على معالج أبطأ 4 مرات زي الموبايل،
  وبيقيس وقت أهم الحاجات (فتح البرنامج، الحفظ، فحص البيانات، القوايم والكشف والخزنة والتقارير).
  لو أي حاجة عدّت الحد بيفشل، علشان أي تعديل يبطّأ البرنامج يتمسك قبل ما يوصل الموبايل (زي فحص البيانات 19/10/2026: كان 7 ثواني).
  التشغيل:  node tests/speed.js        (حوالي نص دقيقة، و--changed في run.js بيشغّله لوحده لما الحسابات أو lib تتغير)
  بيانات تجريبية بس، مفيهاش أي اسم عميل حقيقي.
*/
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/opt/node-tools/node_modules/playwright'); }
const ROOT = path.join(__dirname, '..');
const CHROME = process.env.PW_CHROMIUM || ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome'].find(f => fs.existsSync(f));
const PASS = String(require('node:crypto').randomInt(100000,1000000));
const SLOW = 4;                         // المعالج أبطأ كام مرة (الموبايل المتوسط)
const LIMIT = +process.env.SPEED_LIMIT || 4000;   // أقصى وقت لأي حاجة (ملّي ثانية على المعالج البطيء)، حوالي 3 أضعاف وقتها دلوقتي علشان جهاز GitHub ممكن يبقى أبطأ
const OPEN_LIMIT = 8000;   // الفتح: فك تشفير الحسابات كلها مرة واحدة (~3.6 ثانية هنا للحجم ده، يعني حوالي ثانية على الموبايل)
const SIZE = {parties: 300, entries: 30000, txs: 8000};
const T00 = Date.now();

const types = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml'};
const srv = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f));
});

(async () => {
  await new Promise(r => srv.listen(0, r));
  const base = 'http://localhost:' + srv.address().port;
  const browser = await pw.chromium.launch(CHROME ? {executablePath: CHROME} : {});
  const ctx = await browser.newContext({viewport: {width: 400, height: 860}});
  await ctx.route(/^https:/, r => r.abort());   // مفيش نت: الشيت وتليجرام وGitHub برّه الاختبار ده
  const A = await ctx.newPage(), errs = [];
  A.on('pageerror', e => errs.push(e.message));
  const navs = []; A.on('framenavigated', f => { if (f === A.mainFrame()) navs.push(((Date.now() - T00) / 1000).toFixed(1) + ' ' + f.url().replace(base, '')); });   // لو وقف: مين عمل تحميل للصفحة
  global.__navs = navs;
  await A.goto(base + '/accounts.html');
  await A.fill('#suP', PASS); await A.fill('#suP2', PASS); await A.click('#suGo');
  await A.waitForSelector('#lock', {state: 'hidden'});

  /* البيانات التجريبية: عملا وموردين، فواتير بأصناف ودفعات على الخزن، ومصاريف، من 2023 لحد النهارده */
  const info = await A.evaluate(async S => {
    ensureVaults();
    const vs = ['v_main', 'v_sp1', 'v_sp2'];
    db.vaults.push({id: 'v_sp1', name: 'خزنة تجربة ١', open: 0, ord: 1, upd: 1, del: false}, {id: 'v_sp2', name: 'خزنة تجربة ٢', open: 0, ord: 2, upd: 1, del: false});
    const days = Math.max(1, Math.round((Date.now() - Date.UTC(2023, 0, 1)) / 864e5));
    const ds = i => new Date(Date.UTC(2023, 0, 1) + (i % days) * 864e5).toISOString().slice(0, 10);
    for (let i = 0; i < S.parties; i++) db.parties.push({id: 'p_sp' + i, name: (i % 6 ? 'عميل سرعة ' : 'مورد سرعة ') + i, sec: i % 6 ? (i % 2 ? 'mkt' : 'site') : 'sup', upd: 1, at: 1, del: false});
    const exp = db.cats.filter(c => c.type === 'exp').map(c => c.id);
    let at = Date.UTC(2023, 0, 1);
    for (let i = 0; i < S.entries; i++) {
      const pi = i % S.parties, sup = !(pi % 6), date = ds(Math.floor(i * days / S.entries)), id = 'e_sp' + i; at += 60000;
      if (i % 3) {
        const lines = [{name: 'صنف تجربة ' + (i % 40), unit: 'لفة', qty: 1 + i % 9, price: 5000 + i % 700}, {name: 'صنف تجربة ' + (i % 13), unit: 'كيلو', qty: 2.5, price: 8000}];
        const tot = Math.round(lines.reduce((s, l) => s + l.qty * l.price, 0));
        db.entries.push(sup ? {id, party: 'p_sp' + pi, kind: 'pur', date, lines, dr: 0, cr: tot, at, upd: at, del: false, hist: []} : {id, party: 'p_sp' + pi, kind: 'inv', date, lines, dr: tot, cr: 0, at, upd: at, del: false, hist: i % 10 ? [] : [{dr: tot - 100, upd: at - 1}]});
      } else {
        const amt = 20000 + i % 5000;
        db.entries.push(sup ? {id, party: 'p_sp' + pi, kind: 'ppay', date, amt, dr: amt, cr: 0, vault: vs[i % 3], at, upd: at, del: false, hist: [], desc: 'دفعة'} : {id, party: 'p_sp' + pi, kind: 'pay', date, amt, dr: 0, cr: amt, vault: vs[i % 3], at, upd: at, del: false, hist: [], desc: 'دفعة'});
      }
    }
    for (let i = 0; i < S.txs; i++) db.txs.push({id: 't_sp' + i, type: i % 4 ? 'exp' : 'inc', amt: 1000 + i % 900, vault: vs[i % 3], cat: i % 4 ? exp[i % exp.length] : 'c_inc2', date: ds(Math.floor(i * days / S.txs)), at: Date.UTC(2023, 0, 1) + i * 1e5, upd: 1, del: false});
    /* السيولة لحد الجمعة بأتقل حالة: جمعية متأكدة من 300 يوم (الحسبة بتقرا حركات الخزنة من أول قسط) وأقساطها كل أسبوع */
    for (let d = days - 300; d < days; d += 7) db.txs.push({id: 't_spj' + d, type: 'exp', amt: 50000, vault: 'v_main', cat: exp[0], note: 'قسط جمعية سرعة', date: ds(d), at: Date.UTC(2023, 0, 1) + d * 864e5, upd: 1, del: false});
    db.sets.push({id: 'fxLiquidity', val: {rules: [{key: 'جمعية|سرعه', name: 'جمعية سرعة', amount: 50000, cycle: 'week', due: ds(days - 300), since: ds(days - 300)}]}, upd: 1, del: false});
    /* شريك بالتكلفة (lib/partner.js) في أكبر 5 عملا من أول 2023، وكل فواتيرهم متسعّرة: متابعته بتشتغل بعد كل حفظ */
    await ptnLoad();
    const cnt = new Map(); db.entries.forEach(e => { if (e.kind === 'inv') cnt.set(e.party, (cnt.get(e.party) || 0) + 1); });
    const kp = [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 5).map(x => x[0]), cfg = Factory.config(null);
    db.ivps.push({id: 'ip_spk', name: 'شريك سرعة', mode: 'k', parties: kp.map(p => ({party: p, from: '2023-01-01'})), party: kp[0], from: '2023-01-01', pct: 50, mfg: 1500, msrc: 'buy', note: '', at: 1, upd: 1, del: false, hist: []});
    for (const e of db.entries) if (e.kind === 'inv' && kp.includes(e.party)) {
      const o = {mat: 10000, mfg: 1500, fr: 0, bp: 5000, lm: [], lw: [], uc: e.lines.map(l => Math.round(l.price * .8))}, c = Partner.calc(e, 'mkt', o, cfg, {});
      db.ivrs.push({id: 'ir_spk' + e.id, iv: 'ip_spk', k: 'cost', src: e.id, note: '', at: e.at, upd: e.upd, del: false, hist: [], mat: 10000, mfg: 1500, bp: 5000, frTx: [],
        date: e.date, kg: c.kg, sale: c.sale, matT: c.matT, mfgT: c.mfgT, ucT: c.ucT, fr: c.fr, net: c.net, amt: c.amt, ls: c.ls, sig: Partner.sigOf(e)});
    }
    /* المكن والتوسعة (lib/assets.js): 20 مكنة شغالة من 4 بايعين و600 دفعة، ومصاريف مكتوب فيها «المكان الجديد» */
    await astLoad(); reindex();
    for (let i = 0; i < 4; i++) db.parties.push({id: 'p_spa' + i, sec: 'sup', name: 'بايع مكن سرعة ' + i, phone: '', note: '', noTot: true, ast: 1, at: 1, upd: 1, del: false});
    for (let i = 0; i < 20; i++) {
      const pid = 'p_spa' + i % 4, date = ds(days - 700 + i * 20);
      db.asts.push({id: 'as_sp' + i, k: 'm', name: 'مكنة سرعة ' + i, pid, price: 50000000, ent: 'e_as_as_sp' + i, pl: 'n', note: '', inst: {a: 1000000, d: date, c: 'month', left: 40000000}, start: date, life: 10, base: 50000000, date, at: i + 1, upd: 1, del: false, hist: []});
      db.entries.push({id: 'e_as_as_sp' + i, party: pid, kind: 'pur', date, lines: [{name: 'مكنة سرعة ' + i, unit: 'قطعة', qty: 1, price: 50000000}], disc: 0, dr: 0, cr: 50000000, at: 1, upd: 1, del: false, hist: []});
      for (let k = 0; k < 30; k++) db.entries.push({id: 'e_spa' + i + '_' + k, party: pid, kind: 'ppay', date: ds(Math.min(days - 1, days - 700 + i * 20 + k * 10)), amt: 1000000, dr: 1000000, cr: 0, vault: 'v_main', method: 'نقدي', ast: 'as_sp' + i, at: 1, upd: 1, del: false, hist: []});
    }
    db.txs.forEach((x, i) => { if (x.type === 'exp' && i % 50 === 1) x.note = 'إيجار المكان الجديد'; });
    reindex(); await flushSave();
    await drLoad();
    return {mb: +(JSON.stringify(db).length / 1e6).toFixed(1), n: db.entries.length + db.txs.length};
  }, SIZE);
  console.log(`حسابات تجريبية: ${SIZE.parties} حساب و${info.n} حركة (${info.mb} ميجا)، والمعالج أبطأ ${SLOW} مرات\n`);

  const cdp = await ctx.newCDPSession(A);
  await cdp.send('Emulation.setCPUThrottlingRate', {rate: SLOW});

  /* كل حاجة بتتقاس مرتين وبناخد الأقل (علشان لحظة زحمة في الجهاز متفشّلش الاختبار) */
  const R = [];
  const measure = async (name, code, arg) => {
    global.__step = name;
    let best = Infinity;
    for (let k = 0; k < 2; k++) best = Math.min(best, await A.evaluate(async ([c, a]) => { const f = (0, eval)(c); const t = performance.now(); await f(a); return performance.now() - t; }, [code, arg]));
    R.push([name, Math.round(best)]);
  };
  const pg = h => `async () => { history.replaceState(null, '', '#${h}'); route(); }`;
  const big = await A.evaluate(() => { const n = new Map(); db.entries.forEach(e => n.set(e.party, (n.get(e.party) || 0) + 1)); return [...n].sort((a, b) => b[1] - a[1])[0][0]; });

  await measure('الحفظ (تشفير الحسابات كلها)', 'async () => { saveDB(); await flushSave(); }');
  await measure('فحص البيانات بعد الحفظ', 'async () => { await docRun(false); }');
  await measure('ملخص المصنع شامل التحليل', `async () => {
    history.replaceState(null, '', '#overview'); route();
    await new Promise(done=>requestAnimationFrame(done));
    if (!document.querySelector('#fxBody:not(.fxOld) [data-fx=liquidity]')) throw Error('الملخص ناقص');
  }`);
  await measure('نافذة السيولة لحد الجمعة (فيها جمعية متأكدة من 300 يوم)', `async () => {
    document.querySelector('[data-fx=liquidity]').click();
    if (!document.querySelector('#fxFloor')) throw Error('النافذة مفتحتش');
    closeModal();
  }`);
  await measure('قايمة العملا', pg('home'));
  await measure('كشف حساب عميل كبير', pg('p/' + big));
  await measure('الخزنة', pg('cash'));
  await measure('المكن والتوسعة', pg('ast'));
  await measure('التقارير', pg('rep'));
  await measure('الإعدادات', pg('set'));
  await measure('تقرير الخامات بالمورد (سنة)', `async () => { repKind = 'mat'; repMatKind = 'sup'; repMode = 'year'; history.replaceState(null, '', '#rep'); route(); repKind = 'home'; repMatKind = 'name'; }`);
  await measure('مكسب الفاتورة من ملخص المصنع (أول مرة من غير كاش)', `async () => { dataVer++; Overview.margin('mkt', todayISO(), [{name: 'خرطوم تجربة', unit: 'لفة', qty: 5, price: 50000}], 0); }`);
  await measure('متابعة الشريك بالتكلفة بعد كل حفظ', 'async () => { if (Partner.sync()) throw Error("المتابعة غيّرت حاجة من غير أي تعديل"); }');
  await measure('تجهيز ملخص الرابط المشفر', "async () => { JSON.stringify(Partner.summary(db.ivps.find(v => v.id === 'ip_spk'))); }");
  /* أداة الإحصائيات بتتجهز في الخلفية بعد كل مزامنة فيها جديد: وقتها، وحجمها بعد الضغط والتشفير لازم يعدّي من السيرفر (1.6 مليون حرف) */
  await measure('تجهيز أرقام أداة الإحصائيات', "async () => { window.__st = await (await import('./lib/stats-link.js')).build(); }");
  const stLen = await A.evaluate(async () => { const w = await import('./partner/wire.js'), k = w.url64(w.random()); return (await (await w.channel(k, k)).sealZ(window.__st)).length; });
global.__stLen = stLen;
  await measure('صفحة الشريك بالتكلفة', `async () => { history.replaceState(null, '', '#jrd/iv/ip_spk'); route(); await Promise.resolve(); if (!document.querySelector('#ptList .cth')) throw Error('صفحة الشريك مفتحتش'); }`);

  /* فتح البرنامج: من بعد كلمة السر لحد ما القايمة تظهر (فيها فك التشفير، وده ثابت ومقصود علشان الأمان) */
  let open = Infinity; global.__step = 'الفتح';
  for (let k = 0; k < 2; k++) {
    await A.reload(); await A.waitForSelector('#lkP');
    await A.fill('#lkP', PASS);
    open = Math.min(open, await A.evaluate(() => new Promise(res => {
      const t = performance.now();
      new MutationObserver((m, o) => { if (getComputedStyle($('#lock')).display === 'none') { o.disconnect(); res(performance.now() - t); } }).observe(document.body, {attributes: true, subtree: true, childList: true});
      $('#lkGo').click();
    })));
  }
  /* كلمة السر نفسها (deriveKey، 250 ألف لفة) وقت ثابت مقصود للأمان ومبيكبرش مع الحسابات، فبيتشال من وقت الفتح */
  const kdf = await A.evaluate(async () => { const t = performance.now(); await deriveKey('x', new Uint8Array(16)); return performance.now() - t; });
  R.push(['فتح البرنامج بكلمة السر (من غير وقت كلمة السر الثابت ' + (kdf / 1000).toFixed(1) + ' ثانية)', Math.round(open - kdf), OPEN_LIMIT]);
  let fails = 0;
  for (const [n, ms, lim = LIMIT] of R) { const ok = ms <= lim; if (!ok) fails++; console.log(`  ${ok ? '✔' : '✖'} ${n}: ${(ms / 1000).toFixed(2)} ثانية${ok ? '' : ` (الحد ${lim / 1000} ثانية)`}`); }
  { const n = global.__stLen, ok = n < 1550000; if (!ok) fails++; console.log(`  ${ok ? '✔' : '✖'} حجم أرقام الإحصائيات: ${Math.round(n / 1000)} ألف حرف (الحد 1550)`); }
  if (errs.length) { fails++; console.log('  ✖ أخطاء في الصفحة:', errs.slice(0, 3).join(' | ')); }
  await browser.close(); srv.close();
  console.log(fails ? `\n✖ ${fails} حاجة أبطأ من الحد` : '\n✔ كله أسرع من الحد');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('✖ اختبار السرعة وقف:', e.message, '|', (e.stack || '').split('\n').filter(l => /speed\.js/.test(l)).slice(0, 2).join(' | '), '| تحميل الصفحة:', (global.__navs || []).join(' , '), '| مرحلة:', global.__step || ''); process.exit(1); });
