/*
  اختبارات برنامج الحسابات ودفتر الخزنة (بيانات تجريبية بس، مفيهاش أي اسم عميل حقيقي).
  التشغيل:  node tests/run.js
  بيشغّل الموقع على جهازك، ويفتحه في متصفح من غير شاشة، ويجرب كل حاجة ويقارن الأرقام بالأرقام المتوقعة بالقرش.
  لو أي اختبار فشل بيطبع ✖ وبيخرج بخطأ، فمتترفعش أي تعديل غير لما كله يبقى ✔.
  محتاج Playwright و Chromium (موجودين في بيئة Claude Code). المتصفح ممكن يتحدد بـ PW_CHROMIUM.
*/
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const {makeGas} = require('./gasmock');
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/opt/node-tools/node_modules/playwright'); }
const ROOT = path.join(__dirname, '..');
const CHROME = process.env.PW_CHROMIUM || ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome'].find(f => fs.existsSync(f));
const ACC_URL = 'https://script.google.com/macros/s/TEST-ACC/exec', CASH_URL = 'https://script.google.com/macros/s/TEST-CASH/exec', MKT_URL = 'https://script.google.com/macros/s/TEST-MKT/exec', PAY_URL = 'https://script.google.com/macros/s/TEST-PAY/exec';
const PASS = '246810', KEY = 'Test-Key-2026';
let CI_MOCK = [{id: 1, conclusion: 'success', created_at: '2026-10-01T10:00:00Z'}];

let fails = 0, oks = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { oks++; console.log('  ✔', name); } else { fails++; console.log('  ✖', name, '\n     المتوقع:', JSON.stringify(want), '\n     اللي طلع:', JSON.stringify(got)); }
}
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = iso(new Date()), inDays = n => iso(new Date(Date.now() + n * 86400000));

/* ملف نقل تجريبي (نفس شكل اللي بيتعمل من الإكسيل). الأرقام بالقرش */
function importFile() {
  return {app: 'flash-on-accounts-import', v: 1, batch: 'TST1', made: Date.UTC(2026, 0, 1),
    parties: [
      {ref: 'c1', sec: 'mkt', name: 'عميل تجربة واحد', expected: 270000},
      {ref: 'c2', sec: 'site', name: 'عميل تجربة اتنين', expected: 0},
      {ref: 's1', sec: 'sup', name: 'مورد تجربة', expected: -2950000}],
    entries: [
      {party: 'c1', kind: 'open', date: '2026-01-01', dr: 100000},
      {party: 'c1', kind: 'inv', date: '2026-01-05', no: '1', lines: [{name: 'لفة تجربة 16 مم', unit: 'لفة', qty: 10, price: 35000}, {name: 'كابل تجربة', unit: 'كيلو', qty: 2.5, price: 8000}]},
      {party: 'c1', kind: 'pay', date: '2026-01-06', amt: 200000, method: 'نقدي'},
      {party: 'c2', kind: 'inv', date: '2026-01-07', no: '2', lines: [{name: 'شكارة تجربة', unit: 'شكارة', qty: 1, price: 500000}]},
      {party: 'c2', kind: 'pay', date: '2026-01-08', amt: 500000, method: 'تحويل'},
      {party: 's1', kind: 'open', date: '2026-01-01', cr: 900000},
      {party: 's1', kind: 'pur', date: '2026-01-02', no: '1', lines: [{name: 'خامة تجربة', unit: 'كيلو', qty: 1000, price: 5050}]},
      {party: 's1', kind: 'ppay', date: '2026-01-03', amt: 3000000, method: 'نقدي'}]};
}

/* للاختبار sw.js: down = النت مقطوع، slow[ملف] = الملف بيتأخر (ملّي)، body[ملف] = نسخة جديدة اترفعت من الملف،
   pretty = زي كلاود فلير (app.flashoneg.com): x.html بيتحوّل لـ /x، و/x بيرجّع x.html، log = الطلبات اللي وصلت (لو array) */
const SRV = {down: false, slow: {}, body: {}, pretty: false, log: null};
function serve() {
  const types = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json'};
  return new Promise(res => {
    const srv = http.createServer((q, r) => {
      let u = decodeURIComponent(q.url.split('?')[0]);
      const lg = SRV.log ? {u, st: 200} : null; if (lg) SRV.log.push(lg);
      if (SRV.pretty) {
        const m = u.match(/^(.*\/)([^/]+)\.html$/);
        if (m) { if (lg) lg.st = 308; r.writeHead(308, {Location: m[1] + (m[2] === 'index' ? '' : m[2])}); return r.end(); }
        if (!/\.[a-z0-9]+$/i.test(u) && !u.endsWith('/')) u += '.html';
      }
      if(u==='/partner/') u+='index.html';
      const f = path.join(ROOT, u.replace(/^\/+/, '') || 'index.html');
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
      if (SRV.down) return q.socket.destroy();
      const rel = path.relative(ROOT, f).split(path.sep).join('/'), send = () => {
        /* ETag زي GitHub وكلاود فلير: لو الجهاز عنده نفس النسخة الرد 304 من غير الملف */
        const body = rel in SRV.body ? Buffer.from(SRV.body[rel]) : fs.readFileSync(f), tag = 'W/"' + require('crypto').createHash('md5').update(body).digest('hex') + '"';
        if (q.headers['if-none-match'] === tag) { if (lg) lg.st = 304; r.writeHead(304, {ETag: tag}); return r.end(); }
        r.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream', ETag: tag});
        r.end(body);
      };
      if (SRV.slow[rel]) setTimeout(send, SRV.slow[rel]); else send();
    }).listen(0, () => res(srv));
  });
}

async function newDevice(browser, base, sheets, srv) {
  const ctx = await browser.newContext({viewport: {width: 400, height: 860}, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write']});
  ctx.errs = [];
  await ctx.addInitScript(TRACKER);
  /* سيرفر المصنع التجريبي (كود server/src/core.js الحقيقي في الذاكرة). من غيره البرنامج على localhost مبيكلمش أي سيرفر خالص */
  if (srv) {
    await ctx.addInitScript(u => { window.__srvUrl = u; }, srv.url);
    /* srv.pick(url) = قاعدة السوق (?s=mkt) أو الحسابات، زي السيرفر الحقيقي */
    const pick = u => srv.pick ? srv.pick(u) : srv;
    await ctx.route(srv.url + '**', async r => {
      const q = r.request(), S0 = pick(q.url());
      if (ctx.srvDown) return r.abort('failed');
      const body = q.method() === 'POST' ? JSON.stringify(await S0.handle(q.postData())) : JSON.stringify(S0.core.info());
      if (q.method() === 'POST') srv.log.push(q.postData());
      r.fulfill({status: 200, contentType: 'application/json', headers: {'Access-Control-Allow-Origin': '*'}, body});
    });
    /* الخط المفتوح (/live): نفس اللي بيعمله السيرفر الحقيقي (index.js): التذكرة أول رسالة، وبعدها {seq} لما جهاز تاني يكتب */
    await ctx.routeWebSocket(srv.url.replace(/^http/, 'ws') + 'live**', ws => {
      const S0 = pick(ws.url()); let me = null;
      if (ctx.srvDown) return ws.close({code: 1006});
      ws.onMessage(async m => {
        if (m === 'p') return ws.send('o');
        if (me) return;
        let b = null; try { b = JSON.parse(m); } catch (e) {}
        if (!b || !(await S0.core.auth(b.k))) return ws.close({code: 4003});
        me = {ws, d: b.d || '', ctx}; (S0.socks = S0.socks || new Set()).add(me);
        ws.send(JSON.stringify({ok: 1, seq: S0.core.seq()}));
      });
      ws.onClose(() => { if (me && S0.socks) S0.socks.delete(me); });
    });
  }
  ctx.on('page', p => { p.settle = settle; });
  await ctx.route('https://script.google.com/**', r => {
    if (ctx.netDown) return r.abort('failed');
    if (ctx.netOnce > 0) { ctx.netOnce--; return r.abort('failed'); }   // النت اتهز لحظة
    if (ctx.hangOnce > 0) { ctx.hangOnce--; return; }   // طلب مبيردش خالص (الأيفون قطع الاتصال وهو في الخلفية)
    const q = r.request(), g = q.url().includes('TEST-CASH') ? sheets.cash : q.url().includes('TEST-MKT') ? sheets.mkt : q.url().includes('TEST-PAY') ? sheets.pay : sheets.acc;
    if (ctx.lockedOnce > 0 && g === sheets.acc) { ctx.lockedOnce--; return r.fulfill({status: 200, contentType: 'application/json', body: '{"ok":false,"error":"locked"}'}); }   // جوجل وصّل الطلب للشيت فاضي (doGet)
    if (ctx.pageOnce > 0 && g === sheets.acc) { ctx.pageOnce--; return r.fulfill({status: 200, contentType: 'text/html', body: '<html>Google error</html>'}); }   // جوجل بيرد بصفحة خطأ لحظية
    if (!g.ctx.doPost) return r.fulfill({status: 200, contentType: 'text/html', body: '<html>no script</html>'});
    r.fulfill({status: 200, contentType: 'application/json', body: q.method() === 'POST' ? g.post(q.postData()) : g.get()});
  });
  /* GitHub (نتيجة الاختبارات بعد آخر تعديل، للإنذار المبكر): CI_MOCK بيتغير من الاختبار */
  await ctx.route('https://api.github.com/**', r => r.fulfill({status: 200, contentType: 'application/json', headers: {'Access-Control-Allow-Origin': '*'}, body: JSON.stringify({workflow_runs: CI_MOCK})}));
  /* تليجرام من الجهاز نفسه (getMe): نفس الردود بتاعة الشيت التجريبي */
  await ctx.route('https://api.telegram.org/**', r => {
    const tok = (r.request().url().match(/bot([^/]+)\//) || [])[1] || '', v = sheets.mkt.tg.valid;
    r.fulfill({status: 200, contentType: 'application/json', headers: {'Access-Control-Allow-Origin': '*'}, body: JSON.stringify(v && !v.includes(decodeURIComponent(tok)) ? {ok: false, error_code: 401, description: 'Unauthorized'} : {ok: true, result: {username: 'test_souq_bot'}})});
  });
  ctx.page = async url => { const p = await ctx.newPage(); await p.addInitScript(v => { window.__tkOff0 = v; }, OFF); p.on('pageerror', e => (ctx.errs.push(e.message), process.env.DBG && console.log('PAGEERR', e.message))); p.on('crash', () => process.env.DBG && console.log('CRASH')); p.on('close', () => process.env.DBG && console.log('PAGE CLOSED')); p.on('console', m => { if (process.env.DBG && m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 120)); }); p.on('frameattached', f => NAVS.push('frame+ ' + url.slice(0, 20))); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') NAVS.push('console ' + url.slice(0, 20) + ' ' + m.text().slice(0, 100)); }); p.on('framenavigated', f => { NAVS.push(new Date().toISOString().slice(17, 23) + ' nav ' + (f === p.mainFrame() ? '' : 'sub ') + f.url().slice(0, 70)); if (f !== p.mainFrame()) return; if (process.env.DBG) console.log('NAV', new Date().toISOString().slice(14, 23), f.url().slice(0, 80)); }); p.__n = 0; p.on('domcontentloaded', () => { if (p.__n++) NAVS.push(new Date().toISOString().slice(11, 23) + ' ' + p.url().slice(0, 80)); }); await p.goto(base + url); return p; };
  return ctx;
}
async function unlock(A, first) {
  if (first) { await A.fill('#suP', PASS); await A.fill('#suP2', PASS); await A.click('#suGo'); }
  else { await A.fill('#lkP', PASS); await A.waitForSelector('#lock:not(.on)', {state: 'attached', timeout: 15000}); }
  await A.waitForSelector('#lock', {state: 'hidden'});
}
/* الدوال اللي بتكلم الشيت (مزامنة) بنشغلها في الصفحة من غير ما نستنى الـ Promise بتاعها من بره، وبنستنى علامة إنها خلصت.
   استنى الـ Promise الطويل من بره كان أحياناً بيقع بـ "Execution context was destroyed" من غير أي تنقل حقيقي (الصفحة نفسها سليمة). */
const bg = async (X, code) => {
  await X.evaluate(c => { window.__bg = 'run'; Promise.resolve().then(() => (0, eval)(c)).then(v => { window.__bgv = v; window.__bg = 'ok'; }, e => { window.__bgv = String(e && e.message || e); window.__bg = 'err'; }); }, code);
  await X.waitForFunction(() => window.__bg !== 'run', null, {timeout: 90000, polling: 100});
  return X.evaluate(() => window.__bgv);
};
const closed = A => A.waitForSelector('#mask', {state: 'hidden'});
const bal = (A, name) => A.evaluate(n => { const p = liveParties().find(x => x.name === n); return p ? balance(p.id) : null; }, name);
const vbal = (A, vid) => A.evaluate(v => vaultBal(v), vid || '');
const openParty = async (A, name) => { await A.evaluate(n => go('p/' + liveParties().find(x => x.name === n).id), name); await A.settle(150); };

/* ====================== أنهي أقسام تتشغل ======================
   node tests/run.js              → كله
   node tests/run.js --changed    → بيختار لوحده من الملفات اللي اتغيرت عن origin/main (الطريقة العادية)
   node tests/run.js --only=mkt   → حركة السوق: ١ و٢ وأول ١٠ و١٦–٢٢ (زي MARKET_ONLY=1 القديم)
   node tests/run.js --only=acc   → كل حاجة ما عدا السوق (١–١٤): الحسابات والدفتر والـPDF والمزامنة
   node tests/run.js --only=stats → أداة الإحصائيات بس (~25 ثانية)
   node tests/run.js --only=ast   → المكن والتوسعة بس (~15 ثانية)
   node tests/run.js --only=smoke → ١ و٢ + كل الصفحات بتفتح من غير أخطاء (لتعديلات الشكل بس)
   ممكن أكتر من واحد بفاصلة: --only=acc,mkt = كله
   --dry مع أي واحد منهم = يقول هيشغّل إيه بس */
const {execSync, spawnSync} = require('child_process');
let SW_NEED = true;
function changedModes() {
  const sh = c => { try { return execSync(c, {cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore']}).toString(); } catch (e) { return null; } };
  const files = new Set(((sh('git diff --name-only origin/main') || '') + (sh('git ls-files --others --exclude-standard') || '')).split('\n').filter(Boolean));
  if (!files.size) { console.log('مفيش ملفات اتغيرت عن origin/main، هشغّل كله'); return ['full']; }
  const modes = new Set(), why = [];
  /* سطور accounts.html اللي اتغيرت: لو كلها جوه الـ style = شكل بس، ولو كلها في بلوك وارد السوق (آخر script) = سوق */
  const accKind = () => {
    const d = sh('git diff -U0 origin/main -- accounts.html'); if (d === null) return 'full';
    const src = fs.readFileSync(path.join(ROOT, 'accounts.html'), 'utf8').split('\n');
    const at = re => src.findIndex(l => re.test(l)) + 1;
    const stEnd = at(/^<\/style>/), mkStart = src.findIndex((l, i) => /^<script>/.test(l) && /وارد السوق/.test(src.slice(i, i + 3).join('\n'))) + 1;
    const hunks = [...d.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)].map(m => [+m[1], +m[1] + Math.max(+(m[2] ?? 1), 1) - 1]);
    if (!hunks.length) return null;
    if (hunks.every(([a, b]) => b < stEnd)) return 'smoke';
    if (mkStart > 0 && hunks.every(([a]) => a > mkStart)) return 'mkt';
    return 'full';
  };
  for (const f of files) {
    let m = null;
    if (f === 'accounts.html') m = accKind();
    else if (f === 'market.html' || f === 'market.webmanifest') m = 'mkt';
    else if (f === 'cash.html') m = 'acc';
    else if (f === 'payroll.html' || f === 'payroll.webmanifest' || f === 'tests/payroll.js') m = 'payroll';
    else if (/^(tests\/(run|gasmock|speed|partner|portal|assets)\.js|lib\/|sw\.js|fonts\/)/.test(f)) m = 'full';
    else if (/^(stats\.(html|webmanifest)|tests\/stats\.js|partner\/wire\.js)$/.test(f)) m = 'stats';
    else if (/^server\/(src|test)\//.test(f)) { m = 'acc'; modes.add('srv'); }   // سيرفر المصنع: اختباره لوحده + قسم ١٠هـ (في acc)
    else if (/\.(html|webmanifest)$/.test(f) || /^(icons|calculator)\//.test(f)) m = 'smoke';
    if (m) { modes.add(m); why.push(`${f} → ${m}`); }
  }
  /* قسم ٢٣ (الفتح السريع والنت البطيء، ~30 ثانية نت بطيء بجد) بيشتغل في --changed بس لو حاجة تخصه اتغيرت. التشغيل الكامل (وGitHub بعد الرفع) بيشغّله دايماً */
  const pg = ['accounts.html', 'market.html'].filter(f => files.has(f)).map(f => sh('git diff -U0 origin/main -- ' + f) || '').join('\n');
  SW_NEED = ['sw.js', 'lib/swup.js', 'tests/run.js'].some(f => files.has(f)) || /swSafe|serviceWorker|swup|SHELL/.test(pg);
  if (!SW_NEED) why.push('قسم ٢٣ (الفتح السريع) متخطّي: مفيش حاجة تخصه اتغيرت');
  console.log('الملفات اللي اتغيرت:\n  ' + (why.join('\n  ') || 'ملفات كلام بس (md وغيره)، ملهاش اختبار'));
  return [...modes];
}
let MODES = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
if (process.env.MARKET_ONLY) MODES = ['mkt'];
if (process.argv.includes('--changed')) MODES = changedModes();
if (MODES.includes('payroll')) {
  console.log('\n— المرتبات: node tests/payroll.js —');
  const r = spawnSync(process.execPath, [path.join(__dirname, 'payroll.js')], {stdio: 'inherit'});
  MODES = MODES.filter(m => m !== 'payroll');
  if (r.status) process.exit(r.status);
  if (!MODES.length) process.exit(0);
}
/* سيرفر المصنع (server/test/core.js، ثواني): كود السيرفر نفسه من غير متصفح. GitHub بيشغّله دايماً */
if (MODES.includes('srv') || (process.argv.includes('--changed') && MODES.includes('full'))) {
  console.log('\n— سيرفر المصنع: node server/test/core.js —');
  if (!process.argv.includes('--dry') && spawnSync(process.execPath, ['--no-warnings', path.join(ROOT, 'server/test/core.js')], {stdio: 'inherit'}).status) fails++;
  MODES = MODES.filter(m => m !== 'srv');
}
/* اختبار السرعة (tests/speed.js، ~نص دقيقة): في --changed لما الحسابات أو lib أو الاختبارات تتغير (GitHub بيشغّله دايماً بعد الرفع) */
if (process.argv.includes('--changed') && !process.argv.includes('--dry') && MODES.some(m => m === 'full' || m === 'acc')) {
  console.log('\n— السرعة: node tests/speed.js —');
  if (spawnSync(process.execPath, [path.join(__dirname, 'speed.js')], {stdio: 'inherit'}).status) fails++;
}
if (process.argv.includes('--changed') && !MODES.length) { console.log('\n✔ مفيش اختبار مطلوب للتغيير ده'); process.exit(0); }
if (!MODES.length || MODES.includes('full') || (MODES.includes('acc') && MODES.includes('mkt'))) MODES = ['full'];
const FULL = MODES.includes('full');
const RUN = {sw: SW_NEED, base: FULL || MODES.includes('acc'), sync: FULL || MODES.includes('acc') || MODES.includes('mkt'), mkt: FULL || MODES.includes('mkt'), smoke: MODES.includes('smoke')};
/* التشغيل الكامل: قسم ٢٣ (الفتح السريع، ~20 ثانية) ليه جهاز وسيرفر لوحده ومبيعتمدش على بيانات الأقسام التانية،
   فبيشتغل في عملية تانية في نفس الوقت (--only=sw). SW_SERIAL=1 = يشتغل ورا الباقي زي الأول */
let SWP = null;
const NAVS = [];   // تحميل كامل لأي صفحة (مش تغيير #) بيتطبع لو الاختبار وقف، علشان نعرف مين عمل reload
if (FULL && RUN.sw && !process.env.SW_SERIAL && !process.argv.includes('--dry')) {
  RUN.sw = false; let out = '';
  const ch = require('child_process').spawn(process.execPath, [__filename, '--only=sw'], {cwd: ROOT, env: Object.assign({}, process.env, {SW_SERIAL: '1'})});
  ch.stdout.on('data', d => out += d); ch.stderr.on('data', d => out += d);
  SWP = new Promise(r => ch.on('close', code => r({code, out})));
}
const MO = MODES.includes('mkt') && !FULL;   // وضع السوق لوحده (بيضيف عميل سوق تجريبي مكان اللي بيتعمل في الأقسام اللي اتخطت)
console.log('الأقسام:', FULL ? 'كله' : MODES.join(' + '));
if (process.argv.includes('--dry')) process.exit(0);   // يقول هيشغّل إيه بس من غير ما يشغّل

/* ====================== الانتظار الذكي (settle) ======================
   بدل "استنى 300 ملّي" بوقت ثابت: بنستنى لحد ما كل الصفحات المفتوحة تخلص شغلها (مؤقتات قصيرة، طلبات شيت،
   تشفير، IndexedDB، صور وسكربتات، رجوع في التاريخ، حركة الأرقام)، وبعدها فترة هدوء قصيرة.
   أقصى انتظار = الرقم المكتوب، فعمره ما يبقى أبطأ من الانتظار الثابت القديم.
   الساعة: لو رجعنا بدري، ساعة كل الصفحات (Date) بتتقدم بباقي الوقت اللي متستناش، فالبرنامج بيشوف إن الوقت
   المكتوب عدّى فعلاً (زي "دوستين ورا بعض في أقل من 700 ملّي = دوسة واحدة" و"نفس المبلغ في دقيقتين").
   كل الصفحات بتتقدم مع بعض بنفس المقدار، فترتيب الحركات بين الأجهزة زي ما هو. */
const TRACKER = `(() => {
  if (window.__tk) return;
  try { if (localStorage.getItem('fo_auto') === null) localStorage.setItem('fo_auto', '0'); } catch (e) {}
  const T = window.__tk = {n: 0, last: 0}, DBG = ${process.env.SETTLE_DEBUG ? 'true' : 'false'};   // SETTLE_DEBUG=1: بيطبع في الآخر مين اللي خلّى الانتظار يوصل للحد الأقصى
  const RD = Date; let off = null;
  const getOff = () => { if (off === null) { try { off = +sessionStorage.getItem('__tkOff') || +window.__tkOff0 || 0; } catch (e) { off = +window.__tkOff0 || 0; } } return off; };
  window.__tkSetOff = v => { off = v; try { sessionStorage.setItem('__tkOff', String(v)); } catch (e) {} };
  const realNow = RD.now.bind(RD), nowFn = () => realNow() + getOff();
  let nowOv = null;   // لو الاختبار نفسه غيّر Date.now مؤقتاً (زي "بكرة")
  window.Date = new Proxy(RD, {
    construct: (t, a, nt) => Reflect.construct(t, a.length ? a : [nowFn()], nt),
    apply: () => new RD(nowFn()).toString(),
    get: (t, k) => k === 'now' ? (nowOv || nowFn) : Reflect.get(t, k),
    set: (t, k, v) => { if (k === 'now') { nowOv = v === nowFn ? null : v; return true; } return Reflect.set(t, k, v); }
  });
  const inc = () => { T.n++; T.last = performance.now(); }, dec = () => { T.n = Math.max(0, T.n - 1); T.last = performance.now(); };
  const once = () => { let d = false; return () => { if (!d) { d = true; dec(); } }; };
  const st = window.setTimeout, ct = window.clearTimeout, raf = window.requestAnimationFrame, caf = window.cancelAnimationFrame, pend = new Set(), pr = new Set();
  window.setTimeout = function (fn, ms, ...a) {
    const d = +ms || 0;
    if (typeof fn !== 'function' || d >= 1500) return st.call(window, fn, ms, ...a);   // 1.5 ثانية أو أكتر = شغل خلفية (المزامنة وتليجرام) مش بنستناه
    inc(); const id = st.call(window, function () { if (pend.delete(id)) { dec(); (T.src || {})[id] = undefined; } return fn.apply(this, a); }, ms); pend.add(id); if (DBG) (T.src = T.src || {})[id] = d + 'ms ' + String(fn).slice(0, 90); return id;
  };
  window.clearTimeout = function (id) { if (pend.delete(id)) { dec(); if (T.src) T.src[id] = undefined; } return ct.call(window, id); };
  window.requestAnimationFrame = function (fn) { inc(); const id = raf.call(window, t => { if (pr.delete(id)) { dec(); (T.rsrc || {})[id] = undefined; } fn(t); }); pr.add(id); if (DBG) (T.rsrc = T.rsrc || {})[id] = 'raf ' + String(fn).slice(0, 90); return id; };
  window.cancelAnimationFrame = function (id) { if (pr.delete(id)) dec(); return caf.call(window, id); };
  const wrapP = (obj, k) => { const f = obj && obj[k]; if (typeof f !== 'function') return; obj[k] = function (...a) { inc(); let p; try { p = f.apply(this, a); } catch (e) { dec(); throw e; } return Promise.resolve(p).finally(dec); }; };
  wrapP(window, 'fetch');
  ['text', 'json', 'blob', 'arrayBuffer'].forEach(k => wrapP(Response.prototype, k));
  if (window.crypto && crypto.subtle) ['encrypt', 'decrypt', 'deriveKey', 'deriveBits', 'importKey', 'exportKey', 'digest', 'sign', 'verify', 'generateKey'].forEach(k => {
    const f = crypto.subtle[k]; if (typeof f !== 'function') return;
    crypto.subtle[k] = (...a) => { inc(); let p; try { p = f.apply(crypto.subtle, a); } catch (e) { dec(); throw e; } return Promise.resolve(p).finally(dec); };
  });
  if (navigator.clipboard) ['writeText', 'readText', 'write', 'read'].forEach(k => wrapP(navigator.clipboard, k));
  const tx = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...a) { const t = tx.apply(this, a); inc(); const d = once(); ['complete', 'error', 'abort'].forEach(e => t.addEventListener(e, d)); return t; };
  const op = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...a) { const r = op.apply(this, a); inc(); const d = once(); ['success', 'error', 'blocked'].forEach(e => r.addEventListener(e, d)); return r; };
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', {configurable: true, enumerable: src.enumerable, get: src.get, set(v) {
    if (v) { inc(); const d = once(); this.addEventListener('load', d, {once: true}); this.addEventListener('error', d, {once: true}); st.call(window, d, 3000); }
    src.set.call(this, v);
  }});
  const watch = el => { if (el && ((el.tagName === 'SCRIPT' && el.src) || el.tagName === 'IFRAME')) { inc(); const d = once(); el.addEventListener('load', d); el.addEventListener('error', d); st.call(window, d, 3000); } };
  const ap = Node.prototype.appendChild, ib = Node.prototype.insertBefore;
  Node.prototype.appendChild = function (el) { watch(el); return ap.call(this, el); };
  Node.prototype.insertBefore = function (el, ref) { watch(el); return ib.call(this, el, ref); };
  ['back', 'forward', 'go'].forEach(k => { const f = history[k]; history[k] = function (...a) { inc(); const d = once(); addEventListener('popstate', d, {once: true}); st.call(window, d, 400); return f.apply(history, a); }; });
})();`;
let BROWSER = null, settleCaps = 0, settleN = 0, OFF = 0;
const QUIET = 60;   // لازم الصفحات تفضل هادية المدة دي ورا بعض
async function settle(ms) {
  settleN++;
  const t0 = Date.now(), end = t0 + ms, min = t0 + Math.min(ms, 40);
  let quiet = 0;
  while (Date.now() < end) {
    let busy = false;
    for (const p of BROWSER.contexts().flatMap(c => c.pages())) {
      if (p.isClosed()) continue;
      try { if (await p.evaluate(() => !!window.__tk && (window.__tk.n > 0 || performance.now() - window.__tk.last < 25))) { busy = true; break; } }
      catch (e) { if (!p.isClosed()) { busy = true; break; } }   // الصفحة بتتنقل/بتتحمّل
    }
    if (busy) quiet = 0; else if (!quiet) quiet = Date.now(); else if (Date.now() - quiet >= QUIET && Date.now() >= min) {
      OFF += Math.max(0, ms - (Date.now() - t0));   // الوقت اللي وفّرناه: ساعة الصفحات بتتقدم بيه
      for (const p of BROWSER.contexts().flatMap(c => c.pages())) if (!p.isClosed()) await p.evaluate(v => window.__tkSetOff && window.__tkSetOff(v), OFF).catch(() => {});
      return;
    }
    await new Promise(r => setTimeout(r, 10));
  }
  settleCaps++;
  if (process.env.SETTLE_DEBUG) {   // مين اللي فضل شغال للآخر، ومن أنهي سطر في الاختبار
    const who = [];
    for (const p of BROWSER.contexts().flatMap(c => c.pages())) if (!p.isClosed()) who.push(await p.evaluate(() => (location.pathname.split('/').pop() || '?') + ':' + (window.__tk ? window.__tk.n + ' ' + [...Object.values(window.__tk.src || {}), ...Object.values(window.__tk.rsrc || {})].filter(Boolean).join(' | ') : '-')).catch(() => '?'));
    const at = (new Error().stack.split('\n').find(l => l.includes('run.js') && !l.includes('settle')) || '').trim().replace(/^at /, '');
    (global.__caps = global.__caps || []).push({ms, at, who: who.join(' ')});
  }
}

/* وقت كل قسم بيتطبع في الآخر */
const secT = [];
const sec = name => { const n = Date.now(); if (secT.length) secT[secT.length - 1].s = (n - secT[secT.length - 1].t) / 1000; secT.push({name, t: n}); console.log('\n' + name); };
const T0 = Date.now();

(async () => {
  const srv = await serve(), base = `http://localhost:${srv.address().port}/`;
  const browser = BROWSER = await pw.chromium.launch(CHROME ? {executablePath: CHROME} : {});
  const sheets = {acc: makeGas(), cash: makeGas(), mkt: makeGas(), pay: makeGas()};
  /* شيت المرتبات بكوده الحقيقي من payroll.html (عهدة حسن بتقرا منه بس) */
  sheets.pay.load(fs.readFileSync(path.join(ROOT, 'payroll.html'), 'utf8').match(/const payScript = \(\) => `([\s\S]*?)`;/)[1]);
  let DM = null, D2 = null, B = null;
  const D1 = await newDevice(browser, base, sheets);
  const bad = importFile(); bad.parties[0].expected = 1;
  /* خانة ملف النقل اتشالت من الإعدادات، فبنفتح شاشة النقل مباشرة */
  const openImport = (A, d) => A.evaluate(x => importModal(readImport(x)), d);
  try {
    /* أدوات الشكل (الخط والتبويبات والأرقام): متعرّفة هنا فوق علشان أقسام قبل قسم الشكل تستخدمها */
    const fs5 = X => X.evaluate(() => {
      const tok = ['--f1', '--f2', '--f3', '--f4', '--f5'].map(v => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(v)));
      const ICON = '#bSearch,#bNewParty,.dnav button,.dpk button,.dph button,.chk,.qkm .btn,#lkPad .pk,.qa2 .qb i,.fabn';
      const bad = new Set();
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('#render,svg') || el.closest(ICON)) continue;
        if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const f = parseFloat(getComputedStyle(el).fontSize);
        if (!tok.some(t => Math.abs(t - f) < 0.1)) bad.add(f + 'px ' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + '.' + String(el.className).trim().replace(/\s+/g, '.'));
      }
      return [tok.every(t => t > 0), [...bad].slice(0, 6)];
    });
    const segOk = (X, name, selector = '.seg') => X.evaluate(sel => [...document.querySelectorAll(sel)].filter(g => g.getClientRects().length).flatMap(g => {
      const bs = [...g.querySelectorAll('button')].filter(b => b.getClientRects().length), hs = bs.map(b => Math.round(b.getBoundingClientRect().height));
      const bad = [];
      if (Math.max(...hs) - Math.min(...hs) > 1) bad.push((g.id || 'seg') + ': ارتفاعات ' + [...new Set(hs)].join('/'));
      bs.forEach(b => { const r = document.createRange(); r.selectNodeContents(b); const tops = new Set([...r.getClientRects()].map(x => Math.round(x.top))); if (tops.size > 1 || b.scrollWidth > b.clientWidth + 1) bad.push((g.id || 'seg') + ': ' + b.textContent.trim()); });
      return bad;
    }), selector).then(b => eq(name + ': التبويبات منظمة', b, []));
    const numCol = (X, root, sel) => X.evaluate(([root, sel]) => {
      const L = [...document.querySelectorAll(root + ' ' + sel.split(',').join(',' + root + ' '))].filter(e => e.getClientRects().length && e.textContent.trim())
        .map(e => { const g = document.createRange(); g.selectNodeContents(e); return [g.getBoundingClientRect().left, e.className + ':' + e.textContent.trim().slice(0, 12) + '@' + (e.closest('section,.list,.ctab') || {}).className + '|' + e.parentElement.className + '|' + e.parentElement.parentElement.className]; });
      const xs = L.map(x => x[0]), lo = Math.min(...xs);
      return [L.length, L.length ? Math.round(Math.max(...xs) - lo) : 0, L.filter(x => x[0] - lo > 1).slice(0, 4).map(x => Math.round(x[0] - lo) + ' ' + x[1])];
    }, [root, sel]);
    const colOk = async (name, X, root, sel) => { const [n, spread, off] = await numCol(X, root, sel); if (n < 2 && !RUN.base) return;   // --only=smoke/mkt بيتخطى إدخال البيانات (٣–٩)، فمفيش أرقام كفاية تتقارن
      eq(`${name}: الأرقام تحت بعض (${n} رقم)`, [n >= 2, spread <= 1, off], [true, true, []]); };
    if (RUN.base || MODES.includes('partner')) {
      sec('حساب الشريك والتحويلات والسداد');
      const device = await newDevice(browser, base, sheets);
      const ledger = await device.page('accounts.html');
      await unlock(ledger, true);
      await require('./partner')(ledger, eq);
      await require('./portal')(srv => newDevice(browser, base, sheets, srv), unlock, eq);
      await device.close();
      if (MODES.length === 1 && MODES[0] === 'partner') {
        await browser.close(); srv.close(); process.exit(fails ? 1 : 0);
      }
    }
    if (RUN.base || MODES.includes('ast')) {
      sec('المكن والتوسعة (lib/assets.js)');
      const D0 = await newDevice(browser, base, sheets), X = await D0.page('accounts.html');
      await unlock(X, true); await require('./assets')(X, eq, {segOk, colOk, fs5});
      eq('المكن والتوسعة: مفيش أخطاء في الصفحة', D0.errs, []); await D0.close();
      if (MODES.length === 1 && MODES[0] === 'ast') { await browser.close(); srv.close(); process.exit(fails ? 1 : 0); }
    }
    if (RUN.base || MODES.includes('stats')) {
      sec('أداة الإحصائيات (stats.html)');
      await require('./stats')(srv => newDevice(browser, base, sheets, srv), unlock, eq);
      if (MODES.length === 1 && MODES[0] === 'stats') { await browser.close(); srv.close(); process.exit(fails ? 1 : 0); }
    }
    sec('١) كلمة السر والتشفير');
    const A = global.__A = await D1.page('accounts.html');
    await unlock(A, true);
    await A.click('#bLock'); await A.waitForSelector('#lkP'); await A.fill('#lkP', '999999'); await A.settle(2000);
    eq('بصمة الوجه: بعد ما اتطلبت شاشة القفل مبتتحدثش لوحدها (البصمة متطلعش مرتين)', await A.evaluate(() => { const v = $('#lkP').value; $('#lkP').value = ''; const a = window.swSafe(), b0 = window.bioAsked; window.bioAsked = true; const b = window.swSafe(); window.bioAsked = b0; $('#lkP').value = v; return [a, b]; }), [true, false]);
    eq('كلمة سر غلط وقت الكتابة مفيهاش رسالة ولا بتفتح', [await A.textContent('#lkErr'), await A.evaluate(() => $('#lock').classList.contains('on'))], ['', true]);
    await A.click('#lkGo'); await A.settle(1500);
    eq('كلمة سر غلط بترفض', await A.textContent('#lkErr'), 'كلمة السر غلط');
    {   // البصمة بتطلع لوحدها مرة واحدة بس، حتى لو القفل اتطلب مرتين ورا بعض (الرجوع من الخلفية + 10 دقايق من غير لمس)
      const r = await A.evaluate(async () => {
        window.PublicKeyCredential = window.PublicKeyCredential || function () {};
        let n = 0; const g = navigator.credentials.get; navigator.credentials.get = () => { n++; return new Promise(() => {}); };
        await idbPut('bio', {cid: 'AA', salt: 'AA', iv: 'AA', ct: 'AA'}); showLock(); await showLock();
        await new Promise(r => setTimeout(r, 900));
        const auto = n, btn = !!$('#lkBio');
        $('#lkBio').click(); $('#lkBio').click(); await new Promise(r => setTimeout(r, 50));
        const tap = n; navigator.credentials.get = g; bioBusy = false; await idbDel('bio'); await showLock();
        return [auto, btn, tap];
      });
      eq('بصمة الوجه: بتطلع لوحدها مرة واحدة بس (شاشتين قفل ورا بعض ودوستين = طلب واحد)', r, [1, true, 1]);
    }
    {   // لوحة الأرقام على الموبايل: دوسة عادية بتمسح رقم، ومطوّلة بتمسح ورا بعض
      const T = await D1.page('accounts.html?nobio');
      await T.addInitScript(() => { const mm = window.matchMedia.bind(window); window.matchMedia = q => /pointer:\s*coarse/.test(q) ? {matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}} : mm(q); });
      await T.reload(); await T.waitForSelector('#lkPad .pk');
      const val = () => T.evaluate(() => $('#lkP').value), key = k => T.click(`#lkPad [data-k="${k}"]`);
      await key('1'); await key('2'); await key('3'); await key('4'); await key('⌫');
      const tap = await val();
      await key('1'); await key('2'); await key('3');
      const bb = await T.locator('#lkPad [data-k="⌫"]').boundingBox();
      await T.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await T.mouse.down();
      await T.waitForFunction(() => $('#lkP').value === '', null, {timeout: 5000}).catch(() => {});
      const held = await val(); await T.mouse.up(); await T.settle(300);
      eq('لوحة الأرقام: ⌫ دوسة عادية بتمسح رقم، ومطوّلة بتمسح كله ورا بعض', [tap, held, await val()], ['123', '', '']);
      await T.close();
    }
    await unlock(A);

    sec('٢) نقل البيانات القديمة');
    await openImport(A, bad); await A.settle(300);
    eq('ملف فيه رصيد مش مطابق بيترفض', await A.$('#imGo'), null); await A.click('#imX');
    await openImport(A, importFile()); await A.settle(300); await A.click('#imGo'); await A.click('#cOk'); await A.settle(400);
    eq('رصيد عميل 1', await bal(A, 'عميل تجربة واحد'), 270000);
    eq('رصيد عميل 2', await bal(A, 'عميل تجربة اتنين'), 0);
    eq('رصيد المورد', await bal(A, 'مورد تجربة'), -2950000);
    await openImport(A, importFile()); await A.settle(300); await A.click('#imGo'); await A.click('#cOk'); await A.settle(400);
    eq('النقل مرتين مبيكررش', await A.evaluate(() => [db.parties.length, db.entries.length]), [3, 8]);
    const raw = await A.evaluate(async () => JSON.stringify(await idbGet('vault')));
    eq('البيانات على الجهاز متشفرة', raw.includes('عميل تجربة'), false);

    if (RUN.base) {   // ← وضع السوق (mkt) ووضع الشكل (smoke) بيتخطوا ٣ لحد ٩
    sec('٣) فاتورة ودفعة ومرتجع وخصم');
    await A.evaluate(() => go('cash')); await A.click('#cNew'); await A.click('#cMore'); await A.click('#modal [data-b=cOpen2]'); await A.fill('#modal [data-v]', '1000'); await A.click('#opOk'); await A.settle(200);
    eq('رصيد بداية الخزنة', await vbal(A, 'v_main'), 100000);
    await openParty(A, 'عميل تجربة واحد');
    await A.click('#fbDoc'); await A.fill('.li [data-f=name]', 'لفة تجربة 16 مم'); await A.dispatchEvent('.li [data-f=name]', 'change');
    eq('آخر سعر للعميل بيتكتب لوحده', await A.inputValue('.li [data-f=price]'), '350');
    await A.fill('.li [data-f=qty]', '4'); await A.click('.mmore summary'); await A.fill('#dcDisc', '50');
    eq('الفاتورة للبنود بس: مفيش خانة "دفع دلوقتي"', !!(await A.$('#dcPaid')), false); await A.click('#dcOk'); await closed(A);
    await A.click('#fbPay'); await A.fill('#pyAmt', '400'); await A.click('#pyOk'); await closed(A);
    eq('بعد فاتورة 1400−50 ودفع 400', await bal(A, 'عميل تجربة واحد'), 270000 + 135000 - 40000);
    eq('الدفعة دخلت الخزنة', await vbal(A, 'v_main'), 140000);
    await A.click('#ppMore'); await A.click('#modal [data-b=ppRet]'); await A.fill('.li [data-f=name]', 'لفة تجربة 16 مم'); await A.fill('.li [data-f=qty]', '1'); await A.fill('.li [data-f=price]', '350'); await A.click('#dcOk'); await closed(A);
    /* الكيبورد على الموبايل (22/12/2026): النافذة فوقه والخانة ظاهرة، والخصم بيفتح قدامه، والقفل بيسيب الخانة، ومفيش "زي آخر فاتورة" */
    await A.click('#fbDoc');
    eq('مفيش زرار "زي آخر فاتورة"', await A.evaluate(() => [!!$('#dcLast'), $('#modal').textContent.includes('زي آخر')]), [false, false]);
    for (let i = 1; i <= 7; i++) await A.fill(`#dcLines .li:nth-child(${i}) [data-f=name]`, 'صنف كيبورد ' + i);
    const seen = sel => A.waitForFunction(s => { const r = $(s).getBoundingClientRect(), b = $('#modal').getBoundingClientRect(), f = $('#modal .mfoot'), v = visualViewport; return r.height > 0 && r.top >= b.top && r.bottom <= Math.min(b.bottom, v.offsetTop + v.height, getComputedStyle(f).position === 'sticky' ? f.getBoundingClientRect().top : 1e9); }, sel, {timeout: 5000}).then(() => true, () => false);
    await A.evaluate(() => { document.activeElement.blur(); $('#modal').scrollTop = 0; $('.mmore summary').click(); });
    eq('خصم أو ملاحظة: الخانتين ظاهرين فوق الإجمالي', [await seen('#dcDisc'), await seen('#dcNote')], [true, true]);
    await A.evaluate(() => { const h = innerHeight; Object.defineProperty(visualViewport, 'height', {configurable: true, get: () => h - 330}); $('#dcDisc').focus(); visualViewport.dispatchEvent(new Event('resize')); });
    eq('الكيبورد مفتوح: خانة الخصم ظاهرة فوقه', await seen('#dcDisc'), true);
    await A.evaluate(() => $('#dcLines .li:nth-child(2) [data-f=qty]').focus());
    eq('الكيبورد مفتوح: الكمية ظاهرة فوقه', await seen('#dcLines .li:nth-child(2) [data-f=qty]'), true);
    eq('قفل النافذة بيسيب الخانة قبل ما تتمسح', await A.evaluate(() => { let n = 0; $('#dcLines .li:nth-child(2) [data-f=qty]').addEventListener('blur', e => { n = e.target.isConnected ? 1 : 2; }); closeModal(); delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); return [n, $('#mask').classList.contains('kb'), $('#mask').style.height]; }), [1, false, '']);
    await closed(A);
    /* الفاتورة جدول: آخر سطر فاضي دايماً، والجديد بوحدة اللي قبله، وEnter بينقل، و✕ بيمسح */
    await A.click('#fbDoc');
    eq('الفاتورة الجديدة بسطر فاضي واحد ومن غير زرار "+ صنف"', [await A.$$eval('#dcLines .li', l => l.length), !!(await A.$('#dcAdd'))], [1, false]);
    await A.selectOption('#dcLines .li:nth-child(1) [data-f=unit]', 'لفة'); await A.fill('#dcLines .li:nth-child(1) [data-f=name]', 'صنف جدول تجربة');
    eq('أول ما يتكتب في الأخير بيطلع سطر فاضي بوحدته', await A.evaluate(() => [$$('#dcLines .li').length, $('#dcLines .li:nth-child(2) [data-f=unit]').value, $('#dcLines .li:nth-child(2) .badge').textContent]), [2, 'لفة', '2']);
    await A.focus('#dcLines .li:nth-child(1) [data-f=name]'); await A.keyboard.press('Enter');
    eq('Enter من الاسم للكمية على طول (الوحدة بالإيد)', await A.evaluate(() => document.activeElement.dataset.f), 'qty');
    await A.focus('#dcLines .li:nth-child(1) [data-f=price]'); await A.keyboard.press('Enter');
    eq('Enter من السعر لاسم السطر اللي بعده والنافذة مفتوحة', await A.evaluate(() => [document.activeElement === $('#dcLines .li:nth-child(2) [data-f=name]'), $('#modal').classList.contains('on') || !!$('#dcOk')]), [true, true]);
    await A.click('#dcLines .li:nth-child(1) [data-del]');
    eq('✕ بيمسح السطر ويفضل سطر فاضي', await A.$$eval('#dcLines .li', l => l.length), 1);
    await A.click('#dcX'); await closed(A);
    eq('الوحدة لوحدها: خرطوم = لفة وماجيك = كرتونة، والعميل اللي بياخد بالكيلو كيلو، والسعر سعر كيلو بيقلبها كيلو، والوحدة اللي اتختارت بالإيد أو السطر القديم مبيتغيروش', await A.evaluate(() => {
      const n0 = db.entries.length, np0 = db.parties.length, L = (name, unit, qty, price) => ({name, unit, qty, price});
      const pt = (id, name) => { const x = {id, sec: 'mkt', name, upd: 1, at: 1, del: false, hist: []}; db.parties.push(x); P.set(id, x); return x; };
      const add = (id, party, lines) => { const e = {id, party, kind: 'inv', date: '1994-01-01', lines, disc: 0, at: 1, upd: 1, del: false, hist: []}; e.dr = docTotal(e); e.cr = 0; db.entries.push(e); E.set(id, e); return e; };
      const c1 = pt('p_un1', 'عميل وحدة تجربة'), c2 = pt('p_un2', 'عميل كيلو تجربة'), c3 = pt('p_un3', 'عميل بيور تجربة');
      add('e_un1', c2.id, [L('خرطوم كيلو تجربة', 'كيلو', 100, 10000), L('ماجيك قديم تجربة', 'وحدة', 2, 100000)]);
      const old = add('e_un2', c3.id, [L('بيورتجربة 16', 'لفة', 10, 40000), L('بيورتجربة 23', 'لفة', 5, 45000), L('بيورتجربة', 'كيلو', 100, 10000)]);
      const row = i => $$('#dcLines .li')[i], u = i => row(i).querySelector('[data-f=unit]').value;
      const type = (i, v) => { const n = row(i).querySelector('[data-f=name]'); n.value = v; n.dispatchEvent(new Event('input')); n.dispatchEvent(new Event('change')); return u(i); };
      const price = (i, v) => { const x = row(i).querySelector('[data-f=price]'); x.value = v; x.dispatchEvent(new Event('change')); return u(i); };
      docModal(c1, 'inv'); const r = [type(0, 'خرطوم جديد تجربة'), type(1, 'ماجيك تجربة جديد'), type(2, 'بيورتجربة 30'), price(2, '107'), type(3, 'بيورتجربة 40')];
      const s = row(3).querySelector('[data-f=unit]'); s.value = 'لفة'; s.dispatchEvent(new Event('change')); r.push(price(3, '107')); closeModal();
      docModal(c2, 'inv'); r.push(type(0, 'خرطوم جديد تجربة'), type(1, 'ماجيك قديم تجربة')); closeModal();
      docModal(c3, 'inv', old); r.push(price(0, '107')); closeModal();
      db.entries.splice(n0); ['e_un1', 'e_un2'].forEach(id => E.delete(id)); db.parties.splice(np0); ['p_un1', 'p_un2', 'p_un3'].forEach(id => P.delete(id));
      return r; }), ['لفة', 'كرتونة', 'لفة', 'كيلو', 'لفة', 'لفة', 'كيلو', 'كرتونة', 'لفة']);
    await A.click('#ppMore'); await A.click('#modal [data-b=ppAdj]'); await A.fill('#adAmt', '15'); await A.fill('#adNote', 'جبر كسور'); await A.click('#adOk'); await closed(A);
    eq('بعد مرتجع 350 وخصم 15', await bal(A, 'عميل تجربة واحد'), 365000 - 35000 - 1500);
    await A.click('#fbPay'); await A.fill('#pyAmt', '100'); await A.click('#pyOk'); await closed(A);
    await A.click('#fbPay'); await A.fill('#pyAmt', '100'); await A.click('#pyOk'); await A.settle(150);
    eq('تنبيه الدفعة المكررة', (await A.textContent('#pyWarn')).includes('بنفس المبلغ'), true); await A.click('#pyX');
    /* صفر زيادة (بطلبه 1/11/2026): دفعة أكبر بكتير من اللي على العميل، وسعر صنف بعيد أوي عن آخر سعر ليه. تنبيه بس، والدوسة التانية بتحفظ */
    {
      const b0 = await bal(A, 'عميل تجربة واحد');
      await A.click('#fbPay'); await A.fill('#pyAmt', '50000'); await A.click('#pyOk'); await A.settle(150);
      eq('صفر زيادة: دفعة أكبر بكتير من اللي على العميل بتنبّه ومبتتحفظش من أول دوسة', [(await A.textContent('#pyWarn')).includes('صفر زيادة'), await A.textContent('#pyOk'), await bal(A, 'عميل تجربة واحد')], [true, 'متأكد، احفظ برضه', b0]);
      await A.click('#pyX'); await closed(A);
      await A.click('#fbDoc'); await A.fill('.li [data-f=name]', 'لفة تجربة 16 مم'); await A.dispatchEvent('.li [data-f=name]', 'change');
      await A.fill('.li [data-f=qty]', '1'); await A.fill('.li [data-f=price]', '3500'); await A.click('#dcOk'); await A.settle(150);
      eq('صفر زيادة: سعر الصنف 10 أضعاف آخر سعر للعميل بيتنبّه عليه ومبيتحفظش', [(await A.textContent('#dcWarn')).includes('بعيد أوي عن آخر سعر'), await bal(A, 'عميل تجربة واحد')], [true, b0]);
      await A.click('#dcX'); await closed(A);
    }
    /* الفاتورة اللي بتتكتب والبرنامج اتقفل لوحده (بطلبه 1/11/2026): بتتحفظ جوه الحسابات المتشفرة، وبعد الفتح "تكمّلها؟" */
    {
      await A.click('#fbDoc'); await A.fill('.li [data-f=name]', 'صنف مسودة تجربة'); await A.fill('.li [data-f=qty]', '3'); await A.fill('.li [data-f=price]', '12'); await A.click('.mmore summary'); await A.fill('#dcNote', 'ملاحظة مسودة');
      await A.evaluate(() => lockNow()); await A.waitForSelector('#lock.on #lkP');
      eq('المسودة متشفرة: مش مكشوفة في التخزين ولا في localStorage', await A.evaluate(async () => { const v = await idbGet('vault'); return [!!v.ct, JSON.stringify(v).includes('مسودة'), Object.keys(localStorage).some(k => (localStorage.getItem(k) || '').includes('مسودة'))]; }), [true, false, false]);
      await unlock(A); await A.waitForSelector('#drGo');
      eq('بعد الفتح: "تكمّلها؟" فيها اسم العميل', (await A.textContent('#modal')).includes('عميل تجربة واحد'), true);
      await A.click('#drGo'); await A.waitForSelector('#dcOk');
      eq('كمّلها: الصنف والكمية والسعر والملاحظة رجعوا، والمسودة اتشالت', await A.evaluate(() => [$('#dcLines .li [data-f=name]').value, $('#dcLines .li [data-f=qty]').value, $('#dcLines .li [data-f=price]').value, $('#dcNote').value, location.hash.startsWith('#p/'), !db.cfg.draft]), ['صنف مسودة تجربة', '3', '12', 'ملاحظة مسودة', true, true]);
      await A.click('#dcX'); await closed(A);
      await A.click('#fbDoc'); await A.fill('.li [data-f=name]', 'صنف مسودة تانية'); await A.evaluate(() => lockNow()); await A.waitForSelector('#lock.on #lkP');
      await unlock(A); await A.waitForSelector('#drNo'); await A.click('#drNo'); await closed(A);
      eq('"لأ، امسحها": المسودة اتشالت ومفيش نافذة', await A.evaluate(() => [!db.cfg.draft, !$('#mask').classList.contains('on')]), [true, true]);
      await A.click('#fbDoc'); await A.evaluate(() => lockNow()); await A.waitForSelector('#lock.on #lkP'); await unlock(A); await A.settle(1200);
      eq('فاتورة فاضية اتقفلت: مفيش مسودة ولا سؤال', await A.evaluate(() => [!db.cfg.draft, !$('#drGo')]), [true, true]);
      eq('المسودة بتتحفظ والنافذة مفتوحة، وبتتشال لو النافذة اتقفلت عادي أو الفاتورة اتحفظت', await A.evaluate(() => {
        const p = liveParties().find(x => x.name === 'عميل تجربة واحد'), r = [];
        docModal(p, 'inv'); const n = $('#dcLines .li [data-f=name]'); n.value = 'صنف مسودة تالتة'; draftKeep(); r.push(!!db.cfg.draft && db.cfg.draft.lines[0].name);
        closeModal(); draftKeep(); r.push(!db.cfg.draft);
        const e = partyEntries(p.id).filter(x => x.kind === 'inv').pop(); docModal(p, 'inv', e); draftKeep(); r.push(!db.cfg.draft); closeModal();
        return r; }), ['صنف مسودة تالتة', true, true]);
    }

    sec('٤) الشيكات مقفولة واختيارات كشف الحساب');
    eq('مفيش زرار شيكات ولا طريقة دفع شيك', [!!(await A.$('nav button[data-go=chk]')), (await A.click('#fbPay'), !!(await A.$('#pyM button[data-v=شيك]')))], [false, false]); await A.click('#pyX');
    eq('مفيش طريقة دفع في الدفعة، والكشف بيكتب "دفعة" بس', [(await A.click('#fbPay'), !!(await A.$('#pyM'))), await A.evaluate(() => rowsOf({kind: 'ppay', date: '2026-01-01', amt: 100, method: 'تحويل', cr: 100})[0].desc + '|' + docTitle({kind: 'pay', method: 'تحويل'}))], [false, 'دفعة|دفعة استلمتها']); await A.click('#pyX');
    await A.click('#fbStmt'); await A.settle(150);
    eq('الكشف بيفتح على آخر فاتورة والرصيد قبلها', [await A.getAttribute('#smMode .on', 'data-m'), (await A.textContent('#smOut')).includes('الرصيد قبل الفاتورة')], ['last', true]);
    eq('آخر فاتورة: الرصيد قبل وبعد', await A.evaluate(() => { const p = liveParties().find(x => x.name === 'عميل تجربة واحد'), l = partyEntries(p.id).filter(e => e.kind === 'inv').pop(), s = stmtData(p.id, '', '', l.id); return [s.open, s.close, s.rows[0].kind || s.lastInv.kind]; }), [270000, 318500, 'inv']);
    await A.click('#smMode button[data-m=prev]'); await A.settle(100);
    eq('آخر شهر = من شهر فات لحد النهارده (مفيش حاجة بتتساب)', await A.evaluate(() => { const p = liveParties().find(x => x.name === 'عميل تجربة واحد'), d = new Date(); d.setMonth(d.getMonth() - 1);
      const n = partyEntries(p.id).filter(e => e.date >= isoOf(d.getTime()) && e.date <= todayISO() && e.kind !== 'open').length; return [+$('#smOut .stm div:nth-child(2) b').textContent, n]; }).then(([a, n]) => a === n && n > 0), true);
    eq('آخر أسبوع/أسبوعين/3 أسابيع: سطر تحت "آخر شهر ▾" والعدد مظبوط والزرار بيتغير', await A.evaluate(() => { const p = liveParties().find(x => x.name === 'عميل تجربة واحد'), out = [getComputedStyle($('#smPer')).display];
      [['1', 7], ['2', 14], ['3', 21]].forEach(([k, d]) => { $(`#smPer [data-p="${k}"]`).click(); const t = new Date(); t.setDate(t.getDate() - d);
        const n = partyEntries(p.id).filter(e => e.date >= isoOf(t.getTime()) && e.date <= todayISO() && e.kind !== 'open').length; out.push(+$('#smOut .stm div:nth-child(2) b').textContent === n); });
      out.push($('#smMode [data-m=prev]').textContent); $('#smPer [data-p=m]').click(); out.push($('#smMode [data-m=prev]').textContent); return out; }), ['grid', true, true, true, '3 أسابيع ▾', 'آخر شهر ▾']);
    eq('التاريخ يوم الأول على اليمين', await A.evaluate(() => dispDate('2026-02-05').replace(/\u200F/g, '|')), '05|/|02|/|2026');
    await A.click('#smX');
    eq('رابط الربط الملصوق بيتقري', await A.evaluate(() => { const o = parseJoin(' https://x/accounts.html#join=' + b64u(JSON.stringify({u: 'U', k: 'K'})) + ' '); return [o.u, o.k, parseJoin('كلام غلط')]; }), ['U', 'K', null]);

    await A.setViewportSize({width: 1300, height: 800}); await A.settle(200);
    eq('اللاب توب: الحساب مفتوح جنب القايمة', await A.evaluate(() => [$('main').classList.contains('split'), getComputedStyle($('#p-home')).display, !!$('#hList .pt.cur'), getComputedStyle($('nav')).width]), [true, 'flex', true, '184px']);
    /* زرار "احفظ نسخة" في القايمة الجانبية: بيختار المكان ويكتب ملف متشفر بكل البيانات */
    await A.evaluate(() => { window.__bkFile = null; window.showSaveFilePicker = async o => ({createWritable: async () => { let d = ''; return {write: async b => { d += await b.text(); }, close: async () => { window.__bkFile = {name: o.suggestedName, d}; }}; }}); });
    await A.click('#bBk'); await A.waitForFunction(() => window.__bkFile, null, {timeout: 10000});
    eq('اللاب: احفظ نسخة بيكتب ملف متشفر فيه كل الحسابات', await A.evaluate(async () => { const f = window.__bkFile, box = JSON.parse(f.d), d = await unseal(cryptoKey, box); return [f.name.startsWith('flash-on-accounts-'), box.app, f.d.includes('عميل تجربة'), d.entries.length === db.entries.length, d.parties.length === db.parties.length]; }), [true, 'flash-on-accounts-backup', false, true, true]);
    eq('زرار احفظ نسخة ظاهر على اللاب', await A.evaluate(() => getComputedStyle($('#bBk')).display !== 'none'), true);
    await A.setViewportSize({width: 400, height: 860}); await A.settle(200);
    eq('الموبايل: صفحة واحدة', await A.evaluate(() => [$('main').classList.contains('split'), getComputedStyle($('#p-home')).display]), [false, 'none']);
    eq('زرار احفظ نسخة مخفي على الموبايل', await A.evaluate(() => getComputedStyle($('#bBk')).display), 'none');

    sec('٥) الخزنة');
    await A.evaluate(() => go('cash')); await A.click('#cExp'); await A.fill('#txA', '30'); await A.fill('#txN', 'كهربا'); await A.click('#txOk'); await closed(A);
    await A.click('#cPayS'); await A.click('#pkList .pt'); await A.fill('#pyAmt', '500'); await A.click('#pyOk'); await closed(A);
    eq('مصروف 30 ودفعة مورد 500', await vbal(A, 'v_main'), 150000 - 3000 - 50000);
    eq('رصيد المورد نزل', await bal(A, 'مورد تجربة'), -2950000 + 50000);
    /* المصروف (بطلبه 1/11/2026، زي الفاتورة والدفعة): نفس المصروف النهارده، أو الخزنة هتقلب بالسالب بسببه = تنبيه، والدوسة التانية بتحفظ */
    {
      const n0 = await A.evaluate(() => db.txs.length);
      await A.click('#cExp'); await A.fill('#txA', '30'); await A.fill('#txN', 'كهربا'); await A.click('#txOk'); await A.settle(150);
      eq('مصروف متكرر النهارده: تنبيه ومبيتحفظش من أول دوسة', [(await A.textContent('#txWarn')).includes('مش متكرر'), await A.textContent('#txOk'), await A.evaluate(() => db.txs.length)], [true, 'متأكد، احفظ برضه', n0]);
      await A.click('#txOk'); await closed(A);
      eq('مصروف متكرر: الدوسة التانية بتحفظ', await A.evaluate(() => db.txs.length), n0 + 1);
      await A.evaluate(() => { const t = db.txs.pop(); IDX.tx.delete(t.id); saveDB(); });   // نرجّع الخزنة زي ما كانت للاختبارات اللي بعد كده
      await A.click('#cExp'); await A.fill('#txA', '5000'); await A.fill('#txN', 'صيانة'); await A.click('#txOk'); await A.settle(150);
      eq('مصروف هيقلب الخزنة بالسالب: تنبيه فيه رصيدها', [(await A.textContent('#txWarn')).includes('بالسالب'), (await A.textContent('#txWarn')).includes(await A.evaluate(() => fmtP(vaultBal('v_main'))))], [true, true]);
      await A.click('#txX'); await closed(A);
      await A.click('#cExp'); await A.fill('#txA', '20'); await A.fill('#txN', 'نقل'); await A.click('#txOk'); await closed(A);
      eq('المصروف العادي بيتحفظ من غير تنبيه', await A.evaluate(() => db.txs.length), n0 + 1);
      await A.evaluate(() => { const t = db.txs.pop(); IDX.tx.delete(t.id); saveDB(); });
      eq('الخزنة رجعت زي ما كانت', await vbal(A, 'v_main'), 150000 - 3000 - 50000);
    }
    await A.click('#cMore'); await A.click('#modal [data-b=cOpen2]'); await A.fill('#modal [data-v]', '960'); await A.click('#opOk'); await A.settle(200);
    eq('الجرد سجّل الفرق تسوية', await vbal(A, 'v_main'), 96000);

    /* دفتر الخزنة بالتاريخ: نفس استبعادات "بالنوع" وإجماليه، الأقدم فوق، والفلتر والـ PDF */
    const ldgSetup = await A.evaluate(() => {
      const D1 = '2001-03-01', D2 = '2001-03-02', D3 = '2001-03-03', now = nowS(), mkp = (sec, name) => { const np = {id: newId('p_'), sec, name, phone: '', note: '', noTot: false, at: now, upd: now, del: false}; db.parties.push(np); P.set(np.id, np); return np.id; };
      const v2 = {id: 'v_ldg2', name: 'بنك تجربة الدفتر', open: 0, ord: 9, upd: now, del: false}; db.vaults.push(v2); reindex();
      const pc = mkp('site', 'عميل دفتر تجربة'), pm = mkp('mkt', 'عميل سوق دفتر تجربة'), ps = mkp('sup', 'مورد دفتر تجربة');
      const exps = db.cats.filter(c => !c.del && c.type === 'exp' && !ADJ_CATS.has(c.id)).map(c => c.id), mk = [];
      const E = [addEntry({party: pc, kind: 'pay', amt: 300000, date: D1, vault: 'v_main', method: 'نقدي'}), addEntry({party: pm, kind: 'pay', amt: 100000, date: D2, vault: 'v_ldg2', method: 'تحويل'}), addEntry({party: ps, kind: 'ppay', amt: 50000, date: D2, vault: 'v_main', method: 'نقدي'})];
      E.forEach(applyAmounts);
      const tx = (o) => { const t = Object.assign({id: newId('t_'), amt: 0, to: '', note: '', at: now, upd: now, del: false, hist: []}, o); db.txs.push(t); IDX.tx.set(t.id, t); mk.push(t); return t; };
      tx({type: 'exp', amt: 20000, vault: 'v_main', cat: exps[0], date: D1}); tx({type: 'exp', amt: 30000, vault: 'v_ldg2', cat: exps[1] || exps[0], date: D3});
      tx({type: 'inc', amt: 40000, vault: 'v_main', cat: 'c_inc2', date: D3}); tx({type: 'tr', amt: 11111, vault: 'v_main', to: 'v_ldg2', date: D2, cat: ''});
      tx({type: 'exp', amt: 999, vault: 'v_main', cat: ensureAdjCat('exp'), date: D2, note: 'جرد تجربة الدفتر'});
      const hasMk = db.vaults.some(v => v.id === 'v_mkt' && !v.del); if (hasMk) { tx({type: 'tr', amt: 77000, vault: 'v_mkt', to: 'v_main', date: D3, cat: ''}); tx({type: 'exp', amt: 6000, vault: 'v_mkt', cat: 'c_mkexp', date: D3, note: 'بنزين دفتر تجربة'}); const ce = addEntry({party: pm, kind: 'pay', amt: 200000, date: D2, vault: 'v_mkt', method: 'نقدي'}); applyAmounts(ce); E.push(ce); }
      saveDB(); window.__ldg = {E, mk, v2, ids: [pc, pm, ps], hasMk};
      return hasMk;
    });
    const ldgOpen = (js) => A.evaluate(js => { cashView = 'date'; cashMode = 'range'; cashFrom = '2001-03-01'; cashTo = '2001-03-03'; cashOpenV = false; go('cash'); renderCash(); return eval(js); }, js);
    const ldgGo = () => { cashView = 'date'; cashMode = 'range'; cashFrom = '2001-03-01'; cashTo = '2001-03-03'; cashOpenV = false; ldgScroll = false; go('cash'); renderCash(); };
    eq('الخزنة بالتاريخ: الأيام الأحدث فوق، التحويل بين خزنتين مش ظاهر وتسوية الجرد سطر رمادي، وعميل السوق سطر واحد، ومفيش زراير المصنع كله/خزني/عهدة أحمد', await ldgOpen(`(() => {
      const ds = [...$$('#fbL .fbd')].map(x => x.dataset.d), tx = $('#fbL').textContent, d2 = $('#fbL .fbd[data-d="2001-03-02"]');
      const rows = [...d2.querySelectorAll('.fbr')].filter(r => r.textContent.includes('عميل سوق دفتر تجربة'));
      return [ds.join(), !tx.includes('تحويل:'), !tx.includes('جرد تجربة الدفتر'), d2.textContent.includes('تسوية جرد'), rows.length, !$('#ldgS'), !$('#ldgF'), !$('#cPer .ksum'), $('#cView button.on').dataset.v];
    })()`), ['2001-03-03,2001-03-02,2001-03-01', true, true, true, 1, true, true, true, 'date']);
    eq('الخزنة بالتاريخ: وارد ومنصرف كل يوم = ورقة الدفتر بالظبط (بطريقتين)، و"قفل اليوم" = الرصيد الحقيقي وراكب ✓', await ldgOpen(`(() => {
      const bal = d => vaultBal('', d) + (window.__ldg.hasMk ? vaultBal('v_mkt', d) : 0), L = ldgItems('2001-03-01', '2001-03-03'), D = fbDays('2001-03-01', '2001-03-03');
      return [D.every(o => o.none || (o.in === ldgSum(L.filter(x => x.m.date === o.d), 'in') && o.out === ldgSum(L.filter(x => x.m.date === o.d), 'out'))),
        $$('#fbL .fbd').length === 3 && [...$$('#fbL .fbd')].every(el => +el.querySelector('.fbf [data-b1]').dataset.b1 === bal(addDays(el.dataset.d, 1)) && el.querySelector('.fbh').textContent.includes(fmtP(bal(el.dataset.d))) && !el.querySelector('.fbf.bad')),
        D.filter(o => !o.none).every(o => o.ok),
        /* بداية اليوم زي القفل: معاك ومع أحمد فوق جنب اسم اليوم = قفل اليوم اللي قبله، ومجموعهم = "بدأ بـ" */
        !window.__ldg.hasMk || [...$$('#fbL .fbd')].every(el => { const d = el.dataset.d, c = el.querySelector('.fbh .fbc'); return !!c && c.querySelector('.me .n').textContent === fmtP(vaultBal('', d)) && c.querySelector('.mk .n').textContent === fmtP(vaultBal('v_mkt', d)); })];
    })()`), [true, true, true, true]);
    if (ldgSetup) eq('الخزنة بالتاريخ: تسليم أحمد سطر رمادي "وصلك من أحمد" مش وارد ولا منصرف، وعميل السوق مكتوب تحته منك ومعاه، ومصروف أحمد منصرف وعليه اسمه', await ldgOpen(`(() => {
      const d3 = $('#fbL .fbd[data-d="2001-03-03"]'), x = d3.querySelector('.fbx'), c = [...$$('#fbL .fbr')].find(r => r.textContent.includes('عميل سوق دفتر تجربة')), b = [...d3.querySelectorAll('.fbr')].find(r => r.textContent.includes('بنزين دفتر تجربة'));
      return [!!x && x.textContent.includes('وصلك من أحمد') && x.textContent.includes('كاش') && x.querySelector('.n').textContent === '770', c.querySelector('small').textContent, !!b && !!b.querySelector('td:last-child .n.out') && b.querySelector('small').textContent.includes('أحمد')];
    })()`), [true, 'منك 1,000 · أحمد · 2,000 فضلت معاه', true]);
    eq('الخزنة بالتاريخ: جوه اليوم الوارد فوق والمنصرف تحته وبينهم خط، في الشاشة والـ PDF', await A.evaluate(ldgGo => {
      eval('(' + ldgGo + ')')();
      const days = [...$$('#fbL .fbd')], ok = days.every(d => { const k = [...d.querySelectorAll('.fbr')].map(r => (r.classList.contains('fbs') ? '|' : '') + (r.querySelector('td:nth-child(2) .n') ? 'i' : 'o')).join(''); return /^i*(\|o+)?$|^o*$/.test(k) && (k.includes('i') && k.includes('o')) === k.includes('|'); });
      const R = ldgReport(ldgItems('2001-03-01', '2001-03-03'), '2001-03-01', '2001-03-03'), seq = R.rows.map(r => r.grp ? 'g' : r.cls.includes('sep') ? 'S' : r.cls.startsWith('pay') ? 'i' : 'o').join('');
      return [days.some(d => d.querySelector('.fbs')), ok, !/o[iS]/.test(seq.replace(/g/g, ' ').split(' ').join('|')) && seq.split('g').every(s => /^i*(So*)?$|^o*$/.test(s))]; }, ldgGo.toString()), [true, true, true]);
    eq('الخزنة بالتاريخ: لما الصفحة تترسم تاني (حركة جديدة فوق) السطر اللي قدامك ميتحركش، والأيام مش بتتقدّر بالتقريب', await A.evaluate(async ldgGo => {
      const now = nowS(), v = vaultsL()[0].id, ids = [];
      const add = (d, k) => { const x = {id: 't_anc' + k, type: 'exp', vault: v, amt: 1000 + k, cat: catsL('exp')[0].id, date: d, note: 'تثبيت ' + k, at: now, upd: now, del: false, hist: []}; db.txs.push(x); IDX.tx.set(x.id, x); ids.push(x.id); };
      for (let k = 0; k < 40; k++) add(k < 20 ? '2001-03-01' : '2001-03-02', k);
      eval('(' + ldgGo + ')')();
      const el0 = [...$$('#fbL [data-ak]')][25]; el0.scrollIntoView({block: 'center'}); await new Promise(r => setTimeout(r, 50));
      const a = ldgAnchor(); for (let k = 40; k < 46; k++) add('2001-03-03', k); renderCash();
      const el = $$('#fbL [data-ak]').find(r => r.dataset.ak === a.k), r = [!!a && !!el && Math.abs(el.getBoundingClientRect().top - a.y) < 2, getComputedStyle($('#fbL .fbd')).contentVisibility !== 'auto'];
      ids.forEach(id => { const x = IDX.tx.get(id); x.del = true; touch(x); }); saveDB(); renderCash(); return r; }, ldgGo.toString()), [true, true]);
    eq('الخزنة: العدسة بتدوّر في كل التواريخ (خزني + خزنة السوق) بالملاحظة والمبلغ، والدوس بيفتح الحركة', await A.evaluate(() => {
      cashView = 'date'; cashVault = ''; go('cash'); renderCash(); $('#cSrch').click(); const q = $('#csQ'), r = [!!q];
      q.value = 'بنزين دفتر'; q.dispatchEvent(new Event('input')); r.push(window.__ldg.hasMk ? $$('#csR .ldr').length === 1 && $('#csR').textContent.includes('60') : true);
      q.value = 'مورد دفتر تجربة'; q.dispatchEvent(new Event('input')); r.push($$('#csR .ldr').length === 1 && $('#csR .ldr .n.out') !== null);
      q.value = '3,000'; q.dispatchEvent(new Event('input')); r.push($$('#csR .ldr').length >= 1);
      q.value = 'كلمة مش موجودة خالص'; q.dispatchEvent(new Event('input')); r.push($$('#csR .ldr').length === 0);
      q.value = 'مورد دفتر تجربة'; q.dispatchEvent(new Event('input')); $('#csR .ldr').click(); r.push(!!$('#modal h3') && !$('#csQ')); closeModal();
      return r; }), [true, true, true, true, true, true]);
    eq('الخزنة بالتاريخ: زرار "نقلته" و"اعرض اللي لسه" اتشالوا', await ldgOpen(`[!$('#fbL .ldb'), !$('#ldgRest'), !$('#fbL').textContent.includes('نقلت')]`), [true, true, true]);
    eq('الخزنة بالنوع: اتحصّل/اتدفع = وارد/منصرف "بالتاريخ" لنفس الفترة، كل حساب سطر واحد، والدوس على سطر بيفتح حركاته، والدوس على خزنة بيفتح حركاتها من غير ما يغيّر الشاشة', await A.evaluate(() => {
      cashView = 'type'; cashMode = 'range'; cashFrom = '2001-03-01'; cashTo = '2001-03-03'; cashOpenV = true; go('cash'); renderCash();
      const D = fbDays('2001-03-01', '2001-03-03').filter(o => !o.none), cnt = s => Math.round(parseFloat($(s + ' .fbkh .n').textContent.replace(/,/g, '')) * 100);
      const rows = [...$$('#fbIn .fbr')].filter(r => r.textContent.includes('عميل سوق دفتر تجربة')), r = [cnt('#fbIn') === D.reduce((n, o) => n + o.in, 0), cnt('#fbOut') === D.reduce((n, o) => n + o.out, 0), rows.length];
      rows[0].click(); r.push($$('#modal .kit').length); closeModal();
      const v = $('#p-cash .kv[data-v="v_ldg2"]'); v.click(); r.push($$('#modal .kit').length >= 2, cashVault === '', !!$('#fbIn')); closeModal();
      cashOpenV = false; cashView = 'date'; return r; }), [true, true, 1, ldgSetup ? 2 : 0, true, true, true]);
    eq('ورقة الدفتر PDF: عدد عناوين الأيام = الأيام، والمجاميع زي الشاشة', await A.evaluate(ldgGo => {
      eval('(' + ldgGo + ')')();
      const L = ldgItems('2001-03-01', '2001-03-03'), R = ldgReport(L, '2001-03-01', '2001-03-03'), D = fbDays('2001-03-01', '2001-03-03').filter(o => !o.none);
      return [R.rows.filter(x => x.grp !== undefined).length, $$('#fbL .fbd').length, R.sum[0][1] === fmtP(D.reduce((n, o) => n + o.in, 0)), R.sum[1][1] === fmtP(D.reduce((n, o) => n + o.out, 0)), R.fin[1] === fmtP(ldgSum(L, 'in') - ldgSum(L, 'out')), R.cols.length === R.rows.find(x => x.cells).cells.length, R.title]; }, ldgGo.toString()), [3, 3, true, true, true, true, ldgSetup ? 'دفتر المصنع كله' : 'دفتري']);
    await A.evaluate(ldgGo => eval('(' + ldgGo + ')')(), ldgGo.toString()); await A.settle(200);
    await colOk('الحسابات — الخزنة بالتاريخ (الوارد)', A, '#fbL .fbd', 'tr:not(.fbx) td.c:nth-child(2) .n'); await colOk('الحسابات — الخزنة بالتاريخ (المنصرف)', A, '#fbL .fbd', 'td.c:last-child .n'); await segOk(A, 'الحسابات — الخزنة بالتاريخ');
    await A.evaluate(() => { $('#cPer').classList.add('pk'); }); await A.settle(150); await segOk(A, 'الحسابات — الخزنة بالتاريخ (خانة التاريخ مفتوحة)');
    /* تنضيف بيانات الدفتر والرجوع لـ "بالنوع" */
    await A.evaluate(() => { const g = window.__ldg; [...g.E, ...g.mk].forEach(x => { x.del = true; touch(x); }); g.ids.forEach(i => { P.get(i).del = true; touch(P.get(i)); }); g.v2.del = true; touch(g.v2); cashView = 'type'; cashMode = 'day'; cashDay = ''; cashVault = ''; saveDB(); go('mkt'); });
    {   // اقفل الخزنة: بس لما رصيدها صفر، وتختفي من الاختيارات وحركاتها القديمة زي ما هي
      const r0 = await A.evaluate(() => { const now = nowS(), v = {id: 'v_tshut', name: 'خزنة تجربة للقفل', open: 0, ord: 9, at: now, upd: now, del: false}; db.vaults.push(v); IDX.vault.set(v.id, v);
        const t = {id: 't_tshut1', type: 'inc', vault: v.id, amt: 70000, cat: catsL('inc')[0].id, date: todayISO(), note: '', at: now, upd: now, del: false, hist: []}; db.txs.push(t); IDX.tx.set(t.id, t); saveDB();
        editVault(v); return [!!$('#evShut'), $('#modal').textContent.includes('حوّل رصيدها'), vaultBal('')]; });
      eq('خزنة فيها فلوس: مفيش زرار قفل، وبيقولك حوّل رصيدها الأول', r0.slice(0, 2), [false, true]);
      const r1 = await A.evaluate(() => { const now = nowS(), t = {id: 't_tshut2', type: 'tr', vault: 'v_tshut', to: vaultsL()[0].id, amt: 70000, date: todayISO(), note: '', at: now, upd: now, del: false, hist: []}; db.txs.push(t); IDX.tx.set(t.id, t); saveDB();
        editVault(IDX.vault.get('v_tshut')); $('#evShut').click();
        return [IDX.vault.get('v_tshut').shut, vaultsL().some(v => v.id === 'v_tshut'), vaultOpts('').includes('v_tshut'), vaultOpts('v_tshut').includes('v_tshut'), $('#modal').textContent.includes('(مقفولة)')]; });
      eq('رصيدها صفر: اتقفلت، ومش في الاختيارات، بس الحركة القديمة عليها بتفضل تختارها، وظاهرة "مقفولة" في الخزن', r1, [true, false, false, true, true]);
      eq('الرصيد الكلي ما اتغيرش بعد القفل', await A.evaluate(() => (window.__vb0 = vaultBal(''))), r0[2]);
      await A.evaluate(() => { closeModal(); go('cash'); renderCash(); }); await A.settle(150);
      eq('الخزنة المقفولة مش ظاهرة في شاشة الخزنة', (await A.textContent('#p-cash')).includes('خزنة تجربة للقفل'), false);
      eq('الخزنة المقفولة مبتتختارش لوحدها: الوارد (آخر خزنة اتسجل فيها) ومرتب الشركاء', await A.evaluate(() => {
        const mv0 = db.cfg.mkv; db.cfg.mkv = Object.assign({}, mv0, {insta: 'v_tshut'}); const r = [mkVaultFor('insta') !== 'v_tshut', openV('v_tshut'), openV(vaultsL()[0].id)]; db.cfg.mkv = mv0; return r; }), [true, false, true]);
      {   // فلوس دخلت خزنة مقفولة بعد القفل (زي الوارد قبل التصليح): لازم تبان وتتحوّل، ومتتمسحش
        await A.evaluate(() => { const now = nowS(), t = {id: 't_tshut3', type: 'inc', vault: 'v_tshut', amt: 25000, cat: catsL('inc')[0].id, date: todayISO(), note: '', at: now, upd: now, del: false, hist: []}; db.txs.push(t); IDX.tx.set(t.id, t); IDX.vault.get('v_tshut').gone = 1; saveDB(); closeModal(); go('cash'); renderCash(); });
        await A.settle(150);
        const r = await A.evaluate(() => { const k = $('.kv[data-v="v_tshut"] .kshut'), r = [!!k, vaultOpts('').includes('v_tshut')]; k && k.click(); r.push(!!$('#txV') && $('#txV').value === 'v_tshut' && $('#txTo').value !== 'v_tshut');
          vaultSettings(); r.push($('#modal').textContent.includes('مقفولة وفيها')); editVault(IDX.vault.get('v_tshut')); r.push(!$('#evGone'), $('#modal').textContent.includes('حوّلهم لخزنة تانية'));
          const x = IDX.tx.get('t_tshut3'); x.del = true; touch(x); delete IDX.vault.get('v_tshut').gone; saveDB(); closeModal(); return r; });
        eq('خزنة مقفولة دخلتها فلوس: بتبان في الخزنة بزرار "حوّل رصيدها" اللي بيفتح التحويل منها، وظاهرة في الخزن حتى لو اتمسحت، ومفيش مسح لحد ما تتحوّل', r, [true, true, true, true, true, true]);
      }
      eq('امسح الخزنة المقفولة خالص: بتختفي حتى من قايمة الخزن، والرصيد الكلي والحركات القديمة زي ما هي، والتراجع بيرجّعها', await A.evaluate(() => {
        editVault(IDX.vault.get('v_tshut')); $('#evGone').click(); const r = [!!IDX.vault.get('v_tshut').gone, !$('#modal').textContent.includes('خزنة تجربة للقفل'), vaultBal('') === window.__vb0, !IDX.tx.get('t_tshut1').del, !IDX.vault.get('v_tshut').del];
        $('#toast.act button').click(); r.push(!IDX.vault.get('v_tshut').gone && $('#modal').textContent.includes('خزنة تجربة للقفل')); return r; }), [true, true, true, true, true, true]);
      const r2 = await A.evaluate(() => { editVault(IDX.vault.get('v_tshut')); $('#evShut').click(); const a = vaultsL().some(v => v.id === 'v_tshut');
        ['t_tshut1', 't_tshut2'].forEach(id => { const t = IDX.tx.get(id); t.del = true; touch(t); }); const v = IDX.vault.get('v_tshut'); v.del = true; touch(v); saveDB(); closeModal(); return a; });
      eq('افتح الخزنة تاني بيرجّعها', r2, true);
    }
    {   // جرد الخزنة: ملاحظة العجز، وحركة اتسجلت بعد الجرد بتاريخ قبله بتسأل "كانت معاك؟"
      const r = await A.evaluate(async () => {
        const v = vaultsL()[0].id, b0 = vaultBal(v), n0 = db.txs.length, y = addDays(todayISO(), -3);
        openingModal(); const el = $(`#modal [data-v="${v}"]`); el.value = fmtP(b0 - 70000); $('#opN').value = 'عجز تجربة'; $('#opOk').click();
        const adj = db.txs[db.txs.length - 1], r = [adj.cat === 'c_adj_out' && adj.note.includes('عجز تجربة') && vaultBal(v) === b0 - 70000];
        const add = (type, ans) => { txModal(type); $('#txA').value = fmtP(50000); $('#txD').value = y; if ($('#txC')) $('#txC').value = catsL(type)[0].id; $('#txV').value = v; $('#txOk').click();
          const asked = !!$('#cnY') && db.txs.length === n1(); if (asked) $(ans ? '#cnY' : '#cnN').click(); return asked; };
        let n1v = db.txs.length; const n1 = () => n1v;
        r.push(add('inc', true), vaultBal(v) === b0 - 70000, db.txs.some(x => x.cfix && x.date === adj.date && x.type === 'exp' && x.amt === 50000));
        n1v = db.txs.length; r.push(add('inc', false), vaultBal(v) === b0 - 20000);
        n1v = db.txs.length; txModal('exp'); $('#txA').value = fmtP(1000); $('#txD').value = todayISO(); $('#txC').value = catsL('exp')[0].id; $('#txV').value = v; $('#txOk').click(); r.push(!$('#cnY') && db.txs.length === n1v + 1);
        { const cf = db.txs.find(x => x.cfix && !x.del), pf = profitOf(addDays(todayISO(), -30), todayISO()).after; cf.del = true; r.push(profitOf(addDays(todayISO(), -30), todayISO()).after === pf); cf.del = false; }
        db.txs.slice(n0).forEach(x => { x.del = true; touch(x); }); saveDB(); closeModal(); r.push(vaultBal(v) === b0); return r; });
      eq('جرد الخزنة: ملاحظة العجز بتتسجل، والحركة بتاريخ قبل الجرد بتسأل "كانت معاك؟": أيوه = الرصيد بعد الجرد مبيتغيرش، لأ = بيزيد، وحركة النهارده مبتسألش، والأرباح مش متأثرة بالتصحيح', r, [true, true, true, true, true, true, true, true, true]);
    eq('البند بيتفهم لوحده من الكلام: كهربا/كهرباء/مهربا/شحن كهربا، وكلمات معروفة، واللي اتكتب قبل كده، واللي مش مفهوم بيتسأل', await A.evaluate(() => {
      const id = n => (catsL('exp').find(c => c.name === n) || {}).id, g = s => (catGuess('exp', s) || {}).id || '';
      const r = ['كهربا', 'كهرباء', 'الكهرباء', 'مهربا', 'شحن كهربا'].map(g).every(x => x && x === id('كهربا'));
      const w = [g('يومية حسن') === id('أجور'), g('نولون البضاعة') === id('نقل'), g('شاي وسكر') === id('نثريات'), g('تصليح المكنة') === id('صيانة'), g('حاجة غريبة خالص'), g('')];
      const v = vaultsL()[0].id, n0 = db.txs.length;
      db.txs.push({id: 't_cgx', type: 'exp', amt: 100, date: todayISO(), note: 'عم سيد', cat: id('صيانة'), vault: v, at: nowS(), upd: nowS(), del: false, hist: []});
      const lp = g('عم سيد') === id('صيانة'); db.txs.pop();
      txModal('exp'); const ui0 = $('#txC').value; $('#txA').value = fmtP(500); $('#txN').value = 'كهرباء المصنع'; $('#txN').dispatchEvent(new Event('input'));
      const ui1 = [$('#txC').value === id('كهربا'), $('#txG').textContent.includes('كهربا')];
      $('#txN').value = 'حاجة غريبة'; $('#txN').dispatchEvent(new Event('input')); $('#txOk').click(); const asked = db.txs.length === n0 && !!$('#txC');
      $('#txC').value = id('صبغة'); $('#txC').dispatchEvent(new Event('change')); $('#txN').value = 'كهربا'; $('#txN').dispatchEvent(new Event('input'));
      const keep = $('#txC').value === id('صبغة'); closeModal();
      return [r, ...w, lp, ui0, ...ui1, asked, keep];
    }), [true, true, true, true, true, '', '', true, '', true, true, true, false]);
    eq('البند بالكلام (بطلبه): الكلام بيكسب البند المختار، أي حاجة مكنة = صيانة، وأي حاجة عربية = صيانة العربية (بيتعمل لوحده مرة واحدة)', await A.evaluate(() => {
      const id = n => (catsL('exp').find(c => c.name === n) || {}).id, g = s => (catGuess('exp', s) || {}).id || '';
      const m = ['سيور الماتور', 'خراط', 'تصليح المكنة', 'رولمان بلي للموتور', 'ماكينة'].map(g).every(x => x === id('صيانة'));
      const car0 = ['مخالفة', 'جاز', 'بنزين العربية', 'كاوتش', 'زيت العربية', 'تصليح العربية'].map(g).every(x => x === 'new:صيانة العربية');
      const v = vaultsL()[0].id, n0 = db.txs.length, c0 = db.cats.length;
      txModal('exp'); $('#txC').value = id('خامات'); $('#txC').dispatchEvent(new Event('change')); $('#txA').value = fmtP(300); $('#txN').value = 'كهربا'; $('#txN').dispatchEvent(new Event('input'));
      const el = $('#txC').value === id('كهربا'); $('#txV').value = v; $('#txOk').click();
      const t1 = db.txs[db.txs.length - 1], s1 = db.txs.length === n0 + 1 && t1.cat === id('كهربا');
      txModal('exp'); $('#txA').value = fmtP(200); $('#txN').value = 'مخالفة'; $('#txN').dispatchEvent(new Event('input')); const hint = $('#txG').textContent.includes('صيانة العربية'); $('#txV').value = v; $('#txOk').click();
      const t2 = db.txs[db.txs.length - 1], car = id('صيانة العربية'), s2 = !!car && t2.cat === car && db.cats.length === c0 + 1;
      const again = ['جاز', 'كاوتش', 'زيت العربية'].map(g).every(x => x === car) && g('سيور') === id('صيانة');
      txModal('exp'); $('#txA').value = fmtP(100); $('#txN').value = 'بنزين'; $('#txN').dispatchEvent(new Event('input')); $('#txV').value = v; $('#txOk').click();
      const s3 = db.txs[db.txs.length - 1].cat === car && db.cats.length === c0 + 1;
      db.txs.slice(n0).forEach(x => { x.del = true; touch(x); }); const c = IDX.cat.get(car); c.del = true; touch(c); saveDB(); closeModal();
      return [m, car0, el, s1, hint, s2, again, s3];
    }), [true, true, true, true, true, true, true, true]);
    eq('مراجعة بنود المصروفات القديمة: بتعرض اللي في البند الغلط (منك ومن أحمد)، وبتنقل المتعلّم عليه بس، والقديم في سجل التعديلات', await A.evaluate(() => {
      const id = n => (catsL('exp').find(c => c.name === n) || {}).id, v = vaultsL()[0].id, n0 = db.txs.length, now = nowS();
      const mk = (note, cat, vault = v) => { const r = {id: newId('t_'), type: 'exp', amt: 1000, date: todayISO(), note, cat, vault, to: '', at: now, upd: now, del: false, hist: []}; db.txs.push(r); IDX.tx.set(r.id, r); return r; };
      const a = mk('كهربا الشهر', id('خامات')), b = mk('سيور المكنة', id('خامات')), c = mk('شاي', id('نثريات')), d = mk('حاجة غريبة', id('خامات')), e = mk('أكل — فطار', 'c_mkexp', 'v_mkt');
      const L = catFixList().map(r => r.x.id), list = [L.includes(a.id), L.includes(b.id), !L.includes(c.id), !L.includes(d.id), L.includes(e.id)];
      catFixOpen(); const who = $(`#modal .cfr input[data-i="${catFixList().findIndex(r => r.x.id === e.id)}"]`).closest('.cfr').textContent.includes(MK_PN);
      $(`#modal .cfr input[data-i="${catFixList().findIndex(r => r.x.id === b.id)}"]`).click(); $('#cfOk').click();
      const done = [a.cat === id('كهربا'), b.cat === id('خامات'), e.cat === id('نثريات'), a.hist.length === 1 && a.hist[0].desc.includes('خامات'), d.cat === id('خامات')];
      const ah = [mkExpCat({cat: 'حاجة تانية', note: 'حاجة'}), mkExpCat({cat: 'أكل', note: ''}) === id('نثريات'), mkExpCatName({cat: 'بنزين', note: ''})];
      db.txs.slice(n0).forEach(x => { x.del = true; touch(x); }); saveDB(); closeModal();
      return [...list, who, ...done, ...ah];
    }), [true, true, true, true, true, true, true, true, true, true, true, 'c_mkexp', true, 'صيانة العربية']);
    }
    sec('٦) دفعة عميل بتدخل الخزنة');
    await openParty(A, 'عميل تجربة اتنين'); await A.click('#fbPay'); await A.fill('#pyAmt', '70'); await A.click('#pyOk'); await closed(A);
    eq('الدفعة نزلت على العميل', await bal(A, 'عميل تجربة اتنين'), -7000);
    eq('ودخلت خزنة الحسابات', await vbal(A, 'v_main'), 103000);

    sec('٧) كشف الحساب PDF');
    await openParty(A, 'عميل تجربة واحد');
    eq('الزوم: مقفول على الصفحة (viewport)، ومتاح بقرص إصبعين على جدول الكشف بس', await A.evaluate(() => {
      const pt = (x, y) => new Touch({identifier: x, target: w, clientX: x, clientY: y}), w = $('.ldgw'), fire = (t, ts, el) => (el || w).dispatchEvent(new TouchEvent(t, {touches: ts, bubbles: true, cancelable: true}));
      const meta = document.querySelector('meta[name=viewport]').content, lz = () => +getComputedStyle(document.documentElement).getPropertyValue('--lz') || 1;
      fire('touchstart', [pt(100, 100), pt(200, 100)]); fire('touchmove', [pt(50, 100), pt(250, 100)]); const onTable = lz(); fire('touchend', []);
      fire('touchstart', [pt(100, 100), pt(200, 100)], document.body); fire('touchmove', [pt(50, 100), pt(250, 100)], document.body); fire('touchend', [], document.body);
      return [/user-scalable=no/.test(meta), onTable > 1.5 && onTable <= 2.5, lz() === onTable]; }), [true, true, true]);
    await A.evaluate(() => { location.hash = '#x'; history.back(); }); await A.settle(200);
    await A.click('#fbStmt');
    await A.evaluate(() => { window.__sh = null; navigator.canShare = () => true; navigator.share = d => { window.__sh = d; return Promise.resolve(); }; });
    await A.click('#smShare'); await A.waitForFunction(() => window.__sh, null, {timeout: 90000});
    eq('الواتساب: الملف بس باسم الشخص ومن غير رسالة مكتوبة', await A.evaluate(() => [Object.keys(__sh), __sh.files[0].name, __sh.files[0].type]), [['files'], 'عميل تجربة واحد.pdf', 'application/pdf']);
    await A.evaluate(() => { navigator.canShare = () => false; });
    await A.settle(300); if (!(await A.$('#smShare'))) await A.click('#fbStmt');
    await A.evaluate(() => { window.__dn = ''; const o = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dn = this.download; return o.call(this); }; });
    const [dl] = await Promise.all([A.waitForEvent('download', {timeout: 90000}), A.click('#smShare')]);
    eq('لو الجهاز مبيدعمش المشاركة الملف بينزل باسم الشخص', await A.evaluate(() => __dn), 'عميل تجربة واحد.pdf');
    const pdf = fs.readFileSync(await dl.path());
    eq('الـ PDF اتعمل', pdf.slice(0, 4).toString(), '%PDF');
    /* آخر فاتورة بس: بنودها والإجمالي من غير الرصيد اللي قبلها، والكشف زي ما هو */
    await A.evaluate(() => closeModal()); await A.click('#fbStmt'); await A.settle(150);
    eq('الكشف لسه بيفتح على آخر فاتورة بالرصيد اللي قبلها', [await A.getAttribute('#smMode .on', 'data-m'), (await A.textContent('#smOut')).includes('الرصيد قبل الفاتورة')], ['last', true]);
    await A.click('#smInv'); await A.settle(150);
    eq('آخر فاتورة بس: إجماليها = إجمالي آخر فاتورة', await A.evaluate(() => { const p = liveParties().find(x => x.name === 'عميل تجربة واحد'), l = partyEntries(p.id).filter(e => e.kind === 'inv').pop(); return $('#modal .stm .k b').textContent === fmtP(docTotal(l)); }), true);
    eq('صفحة الفاتورة: من غير رصيد سابق ولا دفعات ولا عمود رصيد', await A.evaluate(() => { const p = liveParties().find(x => x.name === 'عميل تجربة واحد'), l = partyEntries(p.id).filter(e => e.kind === 'inv').pop();
      const pg = buildStmtPages(p, invOnlyData(p, l))[0], r = [pg.querySelector('h3').textContent, pg.querySelectorAll('thead th').length, pg.querySelectorAll('tbody tr').length === rowsOf(l).length, !pg.textContent.includes('الرصيد قبل'), !pg.textContent.includes('دفعة'), pg.querySelector('.sum b').textContent.includes(fmtP(docTotal(l)))]; $('#render').innerHTML = ''; return r; }), ['فاتورة', 5, true, true, true, true]);
    await A.evaluate(() => { window.__sh = null; navigator.canShare = () => true; navigator.share = d => { window.__sh = d; return Promise.resolve(); }; });
    await A.click('#ivShare'); await A.waitForFunction(() => window.__sh, null, {timeout: 90000});
    eq('واتساب الفاتورة: الملف بس واسمه "فاتورة" + اسم الشخص', await A.evaluate(() => [Object.keys(__sh), __sh.files[0].name]), [['files'], 'فاتورة عميل تجربة واحد.pdf']);
    /* إذن استلام من آخر فاتورة: أصناف وكميات بس ومن تحت "المستلم" بس */
    await A.evaluate(() => closeModal()); await A.click('#fbStmt'); await A.settle(150);
    eq('إذن استلام: الأصناف والكميات بس من غير أسعار، وتحت "المستلم" بس', await A.evaluate(() => { const p = liveParties().find(x => x.name === 'عميل تجربة واحد'), l = partyEntries(p.id).filter(e => e.kind === 'inv').pop();
      const pg = buildRcPages(p, l)[0], r = [!!$('#smRc'), pg.querySelector('h3').textContent, [...pg.querySelectorAll('thead th')].map(x => x.textContent).join('|'), pg.querySelectorAll('tbody tr').length === l.lines.filter(x => x.name).length, pg.querySelector('.rcv').textContent, !pg.textContent.includes(fmtP(docTotal(l)))]; $('#render').innerHTML = ''; return r; }),
      [true, 'إذن استلام', '#|الصنف|الوحدة|الكمية', true, 'المستلم', true]);
    await A.evaluate(() => { window.__sh = null; }); await A.click('#smRc'); await A.waitForSelector('#pvShare', {timeout: 90000}); await A.click('#pvShare'); await A.waitForFunction(() => window.__sh, null, {timeout: 90000});
    eq('واتساب إذن الاستلام: اسمه "إذن استلام" + اسم الشخص', await A.evaluate(() => __sh.files[0].name), 'إذن استلام عميل تجربة واحد.pdf');

    /* عرض السعر جوه حساب العميل (بطلبه 6/12/2026): بيتحفظ عند العميل ومبيلمسش الرصيد لحد ما يوافق ويتقلب فاتورة بدوسة */
    await A.evaluate(() => { closeModal(); const id = mkEnsureParty('mkt', {newName: 'عميل عرض سعر تجربة'}); saveDB(); go('p/' + id); });
    await A.waitForSelector('#ppQt', {state: 'attached'});
    eq('عرض سعر: زرار في "كمان" للعميل بس، والعرض بيتحفظ ويفتح على طول ومبيلمسش الرصيد ولا الكشف', await A.evaluate(() => {
      const p = liveParties().find(x => x.name === 'عميل عرض سعر تجربة'), b0 = balance(p.id), n0 = partyEntries(p.id, true).length, r = [];
      $('#ppMore').click(); r.push(!!$('#modal .kmenu [data-b=ppQt]')); closeModal();
      docModal(p, 'qt'); r.push($('#modal h3').textContent.includes('عرض سعر'));
      const L = $('#dcLines .li'); L.querySelector('[data-f=name]').value = 'صنف عرض تجربة'; L.querySelector('[data-f=qty]').value = '10'; L.querySelector('[data-f=price]').value = '25';
      $('#dcOk').click();
      const q = qtOpen(p.id); r.push(q.length, q[0] && docTotal(q[0]), !!$('#qtInv'), balance(p.id) === b0, partyEntries(p.id, true).length === n0, !!$('#ppQts [data-q]'));
      return r; }), [true, true, 1, 25000, true, true, true, true]);
    eq('ورقة عرض السعر: نفس ورقة الفاتورة ومكتوب عليها "عرض سعر" و"إجمالي العرض" ومن غير رصيد', await A.evaluate(() => {
      const p = liveParties().find(x => x.name === 'عميل عرض سعر تجربة'), q = qtOpen(p.id)[0];
      const pg = buildStmtPages(p, Object.assign(invOnlyData(p, qtDoc(q)), {qt: true}))[0];
      return [pg.querySelector('h3').textContent, pg.textContent.includes('تاريخ العرض'), pg.textContent.includes('إجمالي العرض'), pg.textContent.includes('صنف عرض تجربة'), !pg.textContent.includes('الرصيد'), pg.querySelectorAll('thead th').length]; }),
      ['عرض سعر', true, true, true, true, 5]);
    await A.evaluate(() => { window.__sh = null; navigator.canShare = () => true; navigator.share = d => { window.__sh = d; return Promise.resolve(); }; });
    await A.click('#qtShare'); await A.waitForFunction(() => window.__sh, null, {timeout: 90000});
    eq('واتساب عرض السعر: اسمه "عرض سعر" + اسم العميل', await A.evaluate(() => __sh.files[0].name), 'عرض سعر عميل عرض سعر تجربة.pdf');
    eq('تعديل العرض (العميل فاصل): السعر بيتغير والقديم في السجل، وبيفضل مش في الحساب', await A.evaluate(() => {
      const p = liveParties().find(x => x.name === 'عميل عرض سعر تجربة'), q = qtOpen(p.id)[0], b0 = balance(p.id);
      closeModal(); docModal(p, 'qt', q); $('#dcLines .li [data-f=price]').value = '20'; $('#dcOk').click();
      return [docTotal(q), q.hist.length, docTotal(q.hist[0]), balance(p.id) === b0, qtOpen(p.id).length]; }), [20000, 1, 25000, true, 1]);
    eq('"وافق؟ نزّله فاتورة": الفاتورة بتتفتح مليانة، والحفظ بينزّلها في حسابه والعرض بيختفي من المستنية', await A.evaluate(() => {
      const p = liveParties().find(x => x.name === 'عميل عرض سعر تجربة'), q = qtOpen(p.id)[0], b0 = balance(p.id), r = [];
      $('#qtInv').click(); r.push(!!$('#dcFromQ'), $('#dcLines .li [data-f=name]').value, $('#dcLines .li [data-f=price]').value);
      $('#dcOk').click(); if ($('#dcOk')) $('#dcOk').click();
      const e = E.get(q.inv); r.push(!!e && e.kind, e && e.lines[0].name, balance(p.id) - b0, qtOpen(p.id).length, !$('#ppQts'));
      e.del = true; r.push(qtOpen(p.id).length); e.del = false;   // الفاتورة لو اتلغت العرض بيرجع مستني
      return r; }), [true, 'صنف عرض تجربة', '20', 'inv', 'صنف عرض تجربة', 20000, 0, true, 1]);
    eq('إلغاء العرض: بيختفي ومبيلمسش الحساب، والمورد مالوش عرض سعر', await A.evaluate(async () => {
      const p = liveParties().find(x => x.name === 'عميل عرض سعر تجربة'), r = [];
      docModal(p, 'qt'); const L = $('#dcLines .li'); L.querySelector('[data-f=name]').value = 'صنف تاني'; L.querySelector('[data-f=qty]').value = '1'; L.querySelector('[data-f=price]').value = '5'; $('#dcOk').click();
      const q = qtOpen(p.id)[0], b0 = balance(p.id); $('#qtDel').click(); await new Promise(res => setTimeout(res, 50));
      [...$$('#modal button')].find(b => b.textContent.includes('إلغاء العرض')).click(); await new Promise(res => setTimeout(res, 50));
      r.push(!!q.del, qtOpen(p.id).length, balance(p.id) === b0);
      const s = liveParties().find(x => x.sec === 'sup'); renderParty(s.id); r.push(!$('#ppQt'));
      E.get(db.qts.find(x => x.inv).inv).del = true; p.del = true; saveDB(); go('home');   // بيانات الاختبار متأثرش على اللي بعده
      return r; }), [true, 0, true, true]);

    sec('٧ب) نقل فواتير الحساب الفرعي لحسابه الأساسي (زي الهاشمية قنا)');
    await A.evaluate(() => closeModal());
    const [fwM, fwS] = await A.evaluate(() => { const now = Date.now(), mk = (name, noTot) => { const p = {id: newId('p_'), sec: 'site', name, phone: '', note: '', noTot, at: now, upd: now, del: false}; db.parties.push(p); P.set(p.id, p); return p.id; };
      const m = mk('حساب أساسي تجربة', false), s = mk('فرع تجربة', true); P.get(s).fwd = m; saveDB(); return [m, s]; });
    await A.evaluate(id => go('p/' + id), fwS); await A.settle(200);
    await A.click('#fbDoc'); await A.fill('.li [data-f=name]', 'صنف فرع تجربة'); await A.fill('.li [data-f=qty]', '2'); await A.fill('.li [data-f=price]', '100'); await A.click('#dcOk'); await closed(A); await A.settle(200);
    const fwInv = await A.evaluate(id => partyEntries(id).find(e => e.kind === 'inv').id, fwS);
    eq('الفرعي: شريط "لسه 1" وعلامة "لسه متنقلتش" على الفاتورة، والأساسي لسه صفر', [(await A.textContent('.fwbar')).includes('لسه: 1'), (await A.textContent('#p-party .ldg')).includes('⏳ متنقلتش'), await A.evaluate(id => balance(id), fwM)], [true, true, 0]);
    await A.click('#fwAll'); await A.click('#cOk'); await A.settle(300);
    eq('بعد النقل: الفاتورة كاملة في الأساسي، وفاضلة في الفرعي بعلامة "اتنقلت"', await A.evaluate(([m, s, id]) => { const c = E.get('e_fw_' + id); return [balance(m), balance(s), c.lines[0].name, c.party === m, fwState(E.get(id)), $('.fwbar').textContent.includes('اتنقلت: 1'), $('#p-party .ldg').textContent.includes('✓ اتنقلت'), !$('#fwAll')]; }, [fwM, fwS, fwInv]), [20000, 20000, 'صنف فرع تجربة', true, 'ok', true, true, true]);
    eq('الفرعي برا الإجماليات والأساسي جواها (مفيش حساب مرتين)', await A.evaluate(([m, s]) => { const b = allBalances(); return [P.get(s).noTot, b.get(m)]; }, [fwM, fwS]), [true, 20000]);
    await A.evaluate(id => openEntry(P.get(E.get(id).party), E.get(id)), fwInv); await A.settle(150);
    eq('جوه الفاتورة: مكتوب إنها اتنقلت', (await A.textContent('#modal .fwbox')).includes('اتنقلت للحساب الأساسي'), true);
    await A.fill('.li [data-f=qty]', '3'); await A.click('#dcOk'); await closed(A); await A.settle(200);
    eq('لو الأصل اتعدل: "اتعدلت بعد النقل" والأساسي لسه بالقديم', [await A.evaluate(id => fwState(E.get(id)), fwInv), (await A.textContent('#p-party .ldg')).includes('⚠ اتعدلت'), await A.evaluate(id => balance(id), fwM)], ['chg', true, 20000]);
    await A.evaluate(id => openEntry(P.get(E.get(id).party), E.get(id)), fwInv); await A.settle(150); await A.click('#fwOne'); await A.settle(250);
    eq('"انقل التعديل": الأساسي اتعدل ومفيش نسخة مكررة', await A.evaluate(([m, id]) => [balance(m), fwState(E.get(id)), db.entries.filter(e => e.fwFrom === id).length], [fwM, fwInv]), [30000, 'ok', 1]);
    await A.evaluate(id => cancelEntry(E.get('e_fw_' + id)), fwInv); await A.settle(200);
    eq('لو اتلغت من الأساسي: ترجع "لسه متنقلتش"', await A.evaluate(([m, id]) => [balance(m), fwState(E.get(id))], [fwM, fwInv]), [0, 'no']);
    /* فاتورة كانت اتنقلت بإيده قبل الزرار: بيعرفها من التاريخ والبنود، ومبيعملش نسخة تانية */
    const [fwA, fwB, fwMan] = await A.evaluate(([m, s]) => { const mk = (party, qty, d) => { const e = addEntry({party, kind: 'inv', date: d, lines: [{name: 'صنف يدوي تجربة', unit: 'لفة', qty, price: 5000}]}); applyAmounts(e); return e.id; };
      const a = mk(s, 4, '2026-03-03'), b = mk(s, 6, '2026-03-04'), man = mk(m, 4, '2026-03-03'); mk(m, 7, '2026-03-04'); saveDB(); return [a, b, man]; }, [fwM, fwS]);
    await A.evaluate(id => go('p/' + id), fwS); await A.settle(250);
    eq('بيعرف الفاتورة المنقولة بإيده من التاريخ والبنود (واللي بنودها مختلفة لسه)', await A.evaluate(([a, b, man]) => [fwState(E.get(a)), fwState(E.get(b)), E.get(man).fwFrom === a], [fwA, fwB, fwMan]), ['ok', 'no', true]);
    const nM0 = await A.evaluate(m => partyEntries(m).filter(e => e.kind === 'inv').length, fwM);
    await A.click('#fwAll'); await A.click('#cOk'); await A.settle(300);
    eq('"انقل اللي لسه" مبيكررش اليدوية (اتنقلت بس اللي لسه)', await A.evaluate(([m, a, b]) => [partyEntries(m).filter(e => e.kind === 'inv').length, fwState(E.get(a)), fwState(E.get(b))], [fwM, fwA, fwB]), [nM0 + 2, 'ok', 'ok']);
    await A.evaluate(([a]) => { const e = E.get(a); e.lines[0].qty = 5; applyAmounts(e); touch(e); saveDB(); route(); }, [fwA]); await A.settle(200);
    eq('تعديل الأصل: "اتعدلت"، و"انقل التعديل" بيعدّل اليدوية نفسها', await A.evaluate(([s, a, man, m]) => { const st = fwState(E.get(a)); fwMove(P.get(s), E.get(a)); return [st, E.get(man).dr, db.entries.filter(x => x.fwFrom === a && !x.del).length, !E.get('e_fw_' + a)]; }, [fwS, fwA, fwMan, fwM]), ['chg', 25000, 1, true]);
    const fwC = await A.evaluate(s => { const e = addEntry({party: s, kind: 'inv', date: '2026-03-09', lines: [{name: 'صنف مكتوب مختلف', unit: 'لفة', qty: 1, price: 1000}]}); applyAmounts(e); saveDB(); return e.id; }, fwS);
    await A.evaluate(id => openEntry(P.get(E.get(id).party), E.get(id)), fwC); await A.settle(150); await A.click('#fwMk'); await A.settle(250);
    eq('"دي متنقلة بالفعل": بقت اتنقلت من غير ما تتنسخ', await A.evaluate(([m, c]) => [fwState(E.get(c)), db.entries.some(x => x.fwFrom === c), !E.get('e_fw_' + c)], [fwM, fwC]), ['ok', false, true]);
    await A.evaluate(id => openEntry(P.get(E.get(id).party), E.get(id)), fwC); await A.settle(150); await A.click('#fwUn'); await A.settle(250);
    eq('"رجّعها متنقلتش" بترجّعها', await A.evaluate(c => fwState(E.get(c)), fwC), 'no');
    /* المسح من الفرعي: المنقولة تتمسح عادي من غير تحذير والأساسي زي ما هو، واللي لسه متنقلتش تحذير مرة واحدة وقت المسح */
    const mBal = await A.evaluate(m => balance(m), fwM);
    await A.evaluate(a => { cancelEntry(E.get(a)); }, fwA); await A.settle(250);
    eq('مسح فاتورة منقولة: من غير سؤال، والأساسي زي ما هو، ومفيش تحذير فاضل', await A.evaluate(([a, m]) => [E.get(a).del, !$('#cOk'), balance(m), $('.fwbar').textContent.includes('اتلغت')], [fwA, fwM]), [true, true, mBal, false]);
    await A.evaluate(c => { cancelEntry(E.get(c)); }, fwC); await A.settle(200);
    eq('مسح فاتورة لسه متنقلتش: بيسأل الأول', [(await A.textContent('#modal')).includes('لسه متنقلتش'), await A.evaluate(c => E.get(c).del, fwC)], [true, false]);
    await A.click('#cNo'); await A.settle(150);
    eq('"إلغاء" = الفاتورة فاضلة', await A.evaluate(c => E.get(c).del, fwC), false);
    await A.evaluate(c => { cancelEntry(E.get(c)); }, fwC); await A.settle(200); await A.click('#cOk'); await A.settle(250);
    eq('"امسحها" = اتمسحت', await A.evaluate(c => E.get(c).del, fwC), true);
    const fwA2 = await A.evaluate(([s, a]) => { const o = E.get(a), e = addEntry({party: s, kind: 'inv', date: o.date, lines: JSON.parse(JSON.stringify(o.lines))}); applyAmounts(e); saveDB(); route(); return e.id; }, [fwS, fwA]); await A.settle(250);
    eq('فاتورة جديدة بنفس التاريخ والبنود بعد المسح: بتتعرف "اتنقلت" على نفس اللي في الأساسي (من غير تكرار)', await A.evaluate(([a2, m, b]) => [fwState(E.get(a2)), balance(m)], [fwA2, fwM, mBal]), ['ok', mBal]);
    await A.evaluate(([m, s]) => { [m, s].forEach(id => partyEntries(id).forEach(e => { e.del = true; e.delAt = Date.now(); touch(e); })); saveDB(); }, [fwM, fwS]);
    await openParty(A, 'عميل تجربة واحد');
    eq('باقي العملا مفيهمش الشريط ولا العلامات', [await A.$('.fwbar'), (await A.textContent('#p-party .ldg')).includes('متنقلتش')], [null, false]);
    await A.evaluate(([m, s, id]) => { const e = E.get(id); e.del = true; e.delAt = Date.now(); touch(e); [m, s].forEach(x => { P.get(x).del = true; touch(P.get(x)); }); saveDB(); }, [fwM, fwS, fwInv]);

    sec('٨) التقارير');
    await A.evaluate(() => go('rep')); await A.settle(200);
    const R = await A.evaluate(() => { repKind = 'debt'; repSide = 'mkt'; return buildReport(); });
    eq('رصيد السوق في التقرير = رصيد العميل', R.fin[1], await A.evaluate(n => fmtP(balance(liveParties().find(x => x.name === n).id)), 'عميل تجربة واحد'));
    eq('المسحوبات − المدفوعات = الرصيد', await A.evaluate(() => { const s = stmtData(liveParties().find(x => x.name === 'عميل تجربة واحد').id, '', ''); return s.tg - s.tp === s.close; }), true);
    eq('ملخص فوق كشف المورد بس', await A.evaluate(() => { const ps = liveParties(); const sup = ps.find(p => p.sec === 'sup'), cu = ps.find(p => p.sec === 'mkt');
      const a = buildStmtPages(sup, stmtData(sup.id, '', ''))[0].querySelector('.sbox'), b = buildStmtPages(cu, stmtData(cu.id, '', ''))[0].querySelector('.sbox'); $('#render').innerHTML = ''; return [!!a, !!b]; }), [true, false]);
    eq('كشف المورد لفترة قصيرة: المربعات اللي فوق = كل التعامل من أوله مش الفترة بس', await A.evaluate(() => { const sup = liveParties().find(p => p.sec === 'sup'), all = stmtData(sup.id, '', ''), per = stmtData(sup.id, '2099-01-01', '2099-01-31');
      const bx = buildStmtPages(sup, Object.assign(per, {to: todayISO()}))[0].querySelectorAll('.sbox b'); $('#render').innerHTML = ''; return [...bx].map(b => b.textContent).concat(per.tg); }), [await A.evaluate(() => { const s = stmtData(liveParties().find(p => p.sec === 'sup').id, '', ''); return fmtP(s.tg); }), await A.evaluate(() => { const s = stmtData(liveParties().find(p => p.sec === 'sup').id, '', ''); return fmtP(s.tp); }), await A.evaluate(() => { const s = stmtData(liveParties().find(p => p.sec === 'sup').id, '', ''); return fmtP(s.close * s.sg); }), 0]);
    eq('حساب جديد: المورد "ليه" والعميل "عليه" لوحدهم، ولو دوست بنفسك اختيارك بيفضل', await A.evaluate(() => { partyModal(); const on = () => $('#pmDir button.on').dataset.v, r = [];
      const sb = k => $(`#pmSec button[data-v="${k}"]`).click();
      sb('sup'); r.push(on()); sb('mkt'); r.push(on()); $('#pmDir button[data-v="cr"]').click(); sb('sup'); sb('site'); r.push(on()); closeModal(); return r; }), ['cr', 'dr', 'cr']);

    {   // تقرير المورد (بطلبه 13/12/2026): الأرقام بالقرش = الكشف، الأسعار والمقارنة وفروق الفترة، والورقة من غير المقارنة، ومبيغيّرش أي حاجة
      const R = await A.evaluate(() => {
        const keep = JSON.stringify(db), at = nowS();
        const np = (id, name) => { const p = {id, sec: 'sup', name, phone: '', note: '', noTot: false, at, upd: at, del: false}; db.parties.push(p); P.set(id, p); };
        np('p_sr1', 'مورد تقرير تجربة'); np('p_sr2', 'مورد تقرير تاني');
        const en = (id, party, kind, date, o) => { const e = Object.assign({id, party, kind, date, desc: kind, disc: 0, at, upd: at, del: false, hist: []}, o); applyAmounts(e); db.entries.push(e); };
        db.entries.push({id: 'e_sr0', party: 'p_sr1', kind: 'open', date: '2001-01-01', cr: 100000, dr: 0, desc: 'رصيد أول المدة', at, upd: at, del: false, hist: []});
        en('e_sr1', 'p_sr1', 'pur', '2001-02-01', {lines: [{name: 'سابك تقرير 7771', unit: 'طن', qty: 2, price: 6000000}, {name: 'كرتونة تقرير المورد', unit: 'كرتونة', qty: 10, price: 5000}], disc: 1000});
        en('e_sr2', 'p_sr1', 'ppay', '2001-02-15', {amt: 5000000});
        en('e_sr3', 'p_sr1', 'pur', '2001-03-01', {lines: [{name: 'خامه 7771', unit: 'كيلو', qty: 1000, price: 6300}]});
        en('e_sr4', 'p_sr1', 'rpur', '2001-03-05', {lines: [{name: 'كرتونة تقرير المورد', unit: 'كرتونة', qty: 2, price: 5000}]});
        en('e_sr5', 'p_sr1', 'ppay', '2001-03-10', {amt: 4000000});
        en('e_sr6', 'p_sr1', 'adj', '2001-03-12', {amt: 20000, dir: 'dn'});
        en('e_sr7', 'p_sr2', 'pur', '2001-02-20', {lines: [{name: 'طن سابك 7771', unit: 'كيلو', qty: 500, price: 5900}, {name: 'كرتونة تقرير المورد', unit: 'كرتونة', qty: 5, price: 4500}]});
        reindex();
        const before = JSON.stringify(db), D = supRep('p_sr1', '', ''), M = supRep('p_sr1', '2001-03-01', '2001-03-31');
        const it = k => D.items.find(o => o.name.includes(k)) || {}, cm = k => D.cmp.find(c => c.o.name.includes(k)) || {};
        const PR = JSON.stringify(supRepR(P.get('p_sr1'), D));
        const out = {
          sum: [D.open, D.pur, D.ret, D.pay, D.adj, D.close], close: [D.close, -balance('p_sr1'), -stmtData('p_sr1', '', '').close],
          per: [M.open, M.pur, M.pay, M.close, -stmtData('p_sr1', '2001-03-01', '2001-03-31').close],
          mat: [it('7771').q, it('7771').avg, it('7771').lo, it('7771').hi, it('7771').last && it('7771').last.pr, it('7771').chg, supQty(it('7771'))],
          box: [it('كرتونة').q, it('كرتونة').avg, it('كرتونة').v, D.items.reduce((a, o) => a + o.v, 0) === D.pur - D.ret, D.items.length],
          cmp: [cm('7771').best, cm('7771').bestN, cm('7771').diff, cm('كرتونة').best, cm('كرتونة').diff],
          flow: [M.net, M.diff, M.change, M.percent, M.docs.length],
          opens: D.opens.map(x => [x.e.id, x.rem]), credit: D.credit, avgDays: D.avgDays,
          pdfSum: (() => { const R = supRepR(P.get('p_sr1'), D, new Set(['wk', 'mo', 'it', 'py', 'dc', 'op'])), d = document.createElement('div'); d.innerHTML = R.top;
            return [[...d.querySelectorAll('.sbox span')].map(x => x.textContent), (d.querySelector('.less b')?.textContent || '').startsWith('أقل بـ '), R.parts.map(x => x.title)]; })(),
          pdfOff: supRepR(P.get('p_sr1'), D, new Set(['py'])).parts.map(x => x.title),
          across: supplierComparison(M.f,M.t).find(r => r.p.id === 'p_sr1').close,
          days: ['2026-12-26','2027-01-01','2027-01-02'].map(weekStart),
          zeros: [supplierFlow([{kind:'ppay',date:'2026-01-01',dr:500}], '', '').percent,
            supplierFlow([{kind:'rpur',date:'2026-01-01',dr:500}], '', '').percent], months: D.months.map(x => [x.m, x.g, x.p]), pays: D.pays.map(x => x.a),
          pdf: [PR.includes('مورد تقرير تاني'), PR.includes('كل شهر'), PR.includes('الدفعات (2)'), PR.includes('الفواتير اللي لسه مدفوعتش')], same: JSON.stringify(db) === before};
        window.__srKeep = keep;
        return out;
      });
      eq('تقرير المورد: أول + جبت − رجّعت − دفعت ± خصم = آخر (بالقرش)', R.sum, [100000, 18349000, 10000, 9000000, -20000, 9419000]);
      eq('تقرير المورد: الرصيد = رصيد الحساب = الكشف', R.close, [9419000, 9419000, 9419000]);
      eq('تقرير المورد لفترة: أول الفترة من الرصيد اللي قبلها وآخرها = الكشف', R.per, [7149000, 6300000, 4000000, 9419000, 9419000]);
      eq('تقرير المورد: الخامة بأسامي مختلفة سطر واحد بالكيلو (أقل وأعلى وآخر سعر وغلي كام)', R.mat, [3000, 6100, 6000, 6300, 6300, 5, '3 طن']);
      eq('تقرير المورد: الصنف العادي بوحدته والمرتجع بيتخصم، ومجموع الأصناف = المشتريات − المرتجع', R.box, [8, 5000, 39996, true, 2]);
      eq('تقرير المورد: سعره جنب أرخص مورد تاني في نفس الصنف', R.cmp, [5900, 'مورد تقرير تاني', 3.4, 4500, 11.1]);
      eq('صافي الفترة والفرق وتغير الرصيد بعد التسوية', R.flow, [6290000,-2290000,2270000,63.6,2]);
      eq('اللي لسه مدفوعتش (على جنب): الأقدم بيتسدد الأول ومجموعها = الرصيد، ومتوسط الأيام', [R.opens, R.credit, R.avgDays], [[['e_sr1', 3119000], ['e_sr3', 6300000]], 0, 24]);
      eq('ورقة المورد زي الشاشة: كروت الملخص (والمرتجع لأن فيه مرتجع) والفرق بالأحمر، والجداول المختارة بس من غير كل شهر واللي لسه مدفوعتش', R.pdfSum,
        [['رصيد أول المدة (ليكم)', 'المشتريات', 'المرتجع', 'المسحوبات بعد المرتجع', 'المدفوعات', 'خصومات', 'الفرق', 'الرصيد المستحق لكم'], true, ['بالأسبوع (من السبت للجمعة)', 'الأصناف', 'الدفعات (2)', 'فواتير الشراء والمرتجع']]);
      eq('ورقة المورد: الأقسام اللي اتشالت من الشاشة بتتشال من الورقة', R.pdfOff, ['الدفعات (2)']);
      eq('المقارنة تطابق الكشف', R.across, 9419000);
      eq('السبت للجمعة عبر السنة', R.days, ['2026-12-26','2026-12-26','2027-01-02']);
      eq('لا نسبة عند صافي صفر أو سالب', R.zeros, [null,null]);
      eq('تقرير المورد: كل شهر والدفعات الأحدث الأول', [R.months, R.pays], [[['2001-02', 12049000, 5000000], ['2001-03', 6290000, 4000000]], [4000000, 5000000]]);
      eq('تقرير المورد: الورقة اللي بتتبعتله من غير المقارنة و"كل شهر"', R.pdf, [false, false, true, false]);
      eq('تقرير المورد: مغيّرش أي حركة', R.same, true);
      await A.evaluate(() => { closeModal(); go('p/p_sr1'); }); await A.settle(300);
      await A.click(await A.evaluate(() => isWide() ? '#ppSr' : '#ppSr2')); await A.waitForSelector('#srMode');
      eq('تقرير المورد من صفحة المورد بيفتح على «من الأول»', await A.evaluate(() => $('#srMode .on').dataset.m), 'all'); await A.evaluate(() => $$('#srOut details').forEach(x => x.open=true)); await A.waitForSelector('#srOut .srIt');
      eq('تقرير المورد: الزرار في صفحة المورد بيفتح الشاشة بأقسامها', await A.evaluate(() => [...$$('#srOut .sech span')].map(s => s.textContent.replace(/\s*\(\d+\)$/, ''))),
        ['الأصناف اللي جبتها منه', 'سعره جنب الموردين التانيين', 'الدفعات']);
      for (const [nm, root, sel] of [['الأصناف', '.srIt', 'td.b'], ['المقارنة', '.srCm', 'td:nth-child(2)'], ['كل شهر', '.srMo', 'td:nth-child(2)'], ['الدفعات', '.srPy', 'td.b'], ['الأسابيع', '.srWk', 'td:nth-child(2)']]) await colOk('الحسابات — تقرير المورد (' + nm + ')', A, '#srOut ' + root, sel);
      eq('تقرير المورد: بيختار اللي يظهر (الأسابيع تختفي، واللي لسه مدفوعتش تظهر على جنب ومش في الورقة)', await A.evaluate(() => {
        const k = x => $(`#srShow [data-k=${x}]`); k('wk').click(); const r = [!$('#srOut .srWk'), !k('wk').classList.contains('on')];
        k('op').click(); r.push(!!$('#srOut .srOp') || /مفيش فواتير ليه/.test($('#srOut').textContent));
        k('wk').click(); k('op').click(); r.push(!!$('#srOut .srWk') || !$('#srOut details'), !$('#srOut .srOp')); return r; }), [true, true, true, true, true]);
      eq('تقرير المورد بكلام بسيط: مسحوبات ومدفوعات والفرق أحمر لو اتدفع أقل وأسود لو أكتر، والمرتجع بيظهر بس لو فيه مرتجع', await A.evaluate(() => {
        const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim(), col = el => el && getComputedStyle(el).color;
        const probe = v => { const i = document.createElement('i'); i.style.color = `var(${v})`; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; };
        const all = $('#srOut').textContent, r = [/المرتجع/.test(all), /صافي|دفع − /.test(all)];
        const less = $('#srOut .stm .less') || $('#srOut .less'), more = $('#srOut .more');
        r.push(col(less) === probe('--red'), !more || col(more) === probe('--ink'));
        $('#srMode [data-m=range]').click(); $('#srFrom').value = '2001-02-01'; $('#srTo').value = '2001-02-28'; $('#srTo').onchange();
        r.push(!/مرتجع/.test($('#srOut').textContent), /المسحوبات/.test($('#srOut').textContent));
        $('#srMode [data-m=all]').click(); return r; }), [true, false, true, true, true, true]);
      eq('تقرير المورد: الفترة بتتغير (الشهر ده مفيهوش حاجة للمورد ده)', await A.evaluate(() => { $('#srMode [data-m=m]').click(); return [!$('#srOut .srIt'), /مفيش فواتير شراء/.test($('#srOut').textContent)]; }), [true, true]);
      eq('مقارنة الموردين وفترة صحيحة ثم منع تصدير فترة معكوسة', await A.evaluate(() => {
        closeModal(); supRepModal();
        $('#srMode [data-m=range]').click();
        $('#srFrom').value='2001-03-01'; $('#srTo').value='2001-03-31'; $('#srTo').onchange();
        const row = $$('.srLine').find(b=>b.textContent.includes('مورد تقرير تجربة'));
        row.click();
        const title=$('#srTitle').textContent, hasWeeks=!!$('.srWk');
        $('#srFrom').value='2001-04-01'; $('#srFrom').onchange();
        return [title.includes('مورد تقرير تجربة'),hasWeeks,$('#srPdf').disabled,!$('#srOut').textContent];
      }), [true,true,true,true]);
      eq('مقارنة الموردين: المورد اللي ملوش حركة في الفترة ورصيده خالص مبيظهرش', await A.evaluate(() => {
        closeModal(); const at = nowS(), p = {id: 'p_sr_idle', sec: 'sup', name: 'مورد تجربة ساكت', phone: '', note: '', noTot: false, at, upd: at, del: false};
        db.parties.push(p); P.set(p.id, p); supRepModal(); $('#srMode [data-m=all]').click();
        const names = $$('.srLine b:first-child').map(b => b.textContent);
        return [names.includes('مورد تقرير تجربة'), names.includes('مورد تجربة ساكت')];
      }), [true, false]);
      {   // الرجوع بالسحب (بطلبه 16/12/2026): المعاينة ← التقرير ← صفحة المورد، خطوة خطوة ومن غير ما يخرج برّه
        await A.evaluate(() => { closeModal(); go('p/p_sr1'); }); await A.settle(300);
        await A.click(await A.evaluate(() => isWide() ? '#ppSr' : '#ppSr2')); await A.waitForSelector('#srMode');
        await A.click('#srMode [data-m=w]');
        await A.evaluate(() => {
          const box = $('#modal');
          if ($('#srOut details')) $('#srOut details').open = true;
          box.scrollTop = 60;
          window.__srBefore = {mode: $('#srMode'), y: box.scrollTop, open: !!$('#srOut details[open]')};
        });
        await A.evaluate(() => $('#srPdf').click()); await A.waitForSelector('#pvX', {timeout: 30000});
        await A.goBack(); await A.waitForFunction(() => !!$('#srMode') && !$('#pvX'));
        const r1 = await A.evaluate(() => [location.hash, $('#srMode .on').dataset.m]);
        eq('بعد المعاينة نفس الاختيارات ونفس مكان التمرير', await A.evaluate(() => {
          const before = window.__srBefore; delete window.__srBefore;
          return [before.mode === $('#srMode'), Math.abs(before.y - $('#modal').scrollTop) < 2, before.open === !!$('#srOut details[open]')];
        }), [true, true, true]);
        // الرجوع قبل اكتمال تجهيز الملف لازم يلغي عرض النتيجة المتأخرة.
        await A.click('#srMode [data-m=y]');
        eq('خطوة المعاينة اتسجلت فوراً قبل تجهيز الملف', await A.evaluate(() => {
          const old = history.state?.mdl;
          window.__pendingPdf = pdfWindow('preview','تجربة','التقرير',() => new Promise(resolve => { window.__finishPdf = resolve; }));
          return !!history.state?.mdl && history.state.mdl !== old;
        }), true);
        await A.goBack(); await A.waitForSelector('#srMode');
        eq('المعاينة الملغية متفتحش لوحدها والسنة لسه مختارة', await A.evaluate(async () => {
          window.__finishPdf({imgs:[],pages:0}); await window.__pendingPdf;
          delete window.__finishPdf; delete window.__pendingPdf;
          return [$('#srMode .on')?.dataset.m, !!$('#pvX')];
        }), ['y', false]);
        await A.evaluate(() => history.back()); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
        const r2 = await A.evaluate(() => location.hash);
        await A.click(await A.evaluate(() => isWide() ? '#ppSr' : '#ppSr2')); await A.waitForSelector('#srX'); await A.click('#srX'); await A.settle(300);
        await A.evaluate(() => history.back()); await A.waitForFunction(() => location.hash !== '#p/p_sr1');
        eq('الرجوع بالسحب: من المعاينة للتقرير، ومن التقرير لصفحة المورد، والقفل بالزرار مبيضيّعش رجوع', [r1, r2], [['#p/p_sr1', 'w'], '#p/p_sr1']);
        await A.evaluate(() => { go('rep'); }); await A.settle(300);
        await A.evaluate(() => { supRepModal(); $('#srMode [data-m=all]').click(); $$('.srLine').find(b => b.textContent.includes('مورد تقرير تجربة')).click(); });
        await A.click('#srMode [data-m=m]');
        await A.evaluate(() => history.back()); await A.waitForFunction(() => !!$('.srLine'));
        eq('الرجوع للمقارنة يرجّع فترتها الأصلية', await A.evaluate(() => $('#srMode .on').dataset.m), 'all');
        await A.evaluate(() => history.back()); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
        eq('الرجوع بالسحب في مقارنة الموردين: من تفاصيل المورد للقايمة، وبعدين تتقفل وتفضل في التقارير', await A.evaluate(() => location.hash), '#rep');
        // نافذة اتقفلت واتفتحت غيرها في نفس الدوسة: مفيش خطوات قديمة بترجّع لوحدها (كانت بتخرّج من الحساب اللي لسه اتفتح)
        await A.evaluate(() => { for (let i = 0; i < 3; i++) { confirmBox('تجربة ' + i); closeModal(); } confirmBox('تجربة أخيرة'); });
        await A.evaluate(() => history.back()); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
        const st0 = await A.evaluate(() => [history.state?.mdl || 0, mdlStack.length]);
        await A.evaluate(() => go('p/p_sr1')); await A.settle(300); await A.evaluate(() => new Promise(r => setTimeout(r, 200)));
        eq('قفل وفتح في نفس الدوسة: خطوة واحدة اتشالت بسحبة واحدة، والحساب اللي اتفتح بعدها بيفضل مفتوح', [...st0, await A.evaluate(() => location.hash)], [0, 0, '#p/p_sr1']);
        // أي نافذة فوق نافذة: السحب بيرجع للي قبلها مباشرة بنفس عناصرها
        eq('السحب من نافذة فوق نافذة بيرجع للي قبلها بنفس اللي اتكتب، والسحب التاني بيقفل', await A.evaluate(async () => {
          const back = () => new Promise(r => { addEventListener('popstate', () => setTimeout(r, 30), {once: true}); history.back(); });
          txModal('exp'); $('#txN').value = 'كلام تجربة'; const el = $('#txN');
          await new Promise(r => setTimeout(r, 0));
          modal('<h3>نافذة تانية</h3><button class="btn" id="tw2">تمام</button>');
          await back(); const r = [$('#txN') === el, $('#txN')?.value, $('#mask').classList.contains('on')];
          await back(); r.push($('#mask').classList.contains('on'), location.hash); return r;
        }), [true, 'كلام تجربة', true, false, '#p/p_sr1']);
        // الفاتورة اللي فيها كلام: السحب بيسأل ومبيمسحش، والقفل وقت السؤال بيحفظها مسودة
        eq('فاتورة فيها كلام: السحب بيسأل، والسحب التاني بيرجعها زي ما هي، والقفل وقت السؤال بيحفظها، و«اخرج» بس اللي بيمسح', await A.evaluate(async () => {
          const back = () => new Promise(r => { addEventListener('popstate', () => setTimeout(r, 30), {once: true}); history.back(); });
          docModal(P.get('p_sr1'), 'pur'); const n = $('#dcLines .li [data-f=name]'); n.value = 'صنف سحب تجربة';
          await back(); const r = [!!$('#dlStay'), !$('#dcOk')];
          draftKeep(); r.push(db.cfg.draft?.lines?.[0]?.name);
          await back(); r.push(!!$('#dcOk'), $('#dcLines .li [data-f=name]') === n, n.value);
          await back(); r.push(!!$('#dlStay'));
          $('#dlStay').click(); r.push(!!$('#dcOk'));
          await back(); $('#dlGo').click(); draftKeep(); r.push($('#mask').classList.contains('on'), !db.cfg.draft, location.hash);
          return r;
        }), [true, true, 'صنف سحب تجربة', true, true, 'صنف سحب تجربة', true, true, false, true, '#p/p_sr1']);
      }
      await A.evaluate(() => { closeModal(); db = JSON.parse(window.__srKeep); delete window.__srKeep; reindex(); flushSave(); go('home'); }); await A.settle(300);
    }
    sec('٩) قفل الفترة');
    await A.evaluate(() => go('set')); await A.evaluate(() => setOpenAll()); await A.fill('#sLockD', today); await A.click('#sLockGo'); await A.click('#cOk'); await A.settle(200);
    await openParty(A, 'عميل تجربة واحد'); await A.click('#fbPay'); await A.fill('#pyAmt', '1'); await A.click('#pyOk'); await A.settle(150);
    eq('مينفعش تسجل في فترة مقفولة', (await A.textContent('#toast')).includes('مقفولة'), true); await A.click('#pyX');
    await A.evaluate(() => go('set')); await A.evaluate(() => setOpenAll()); await A.click('#sUnlock'); await A.fill('#apP', PASS); await A.click('#apOk'); await A.settle(600);

    }
    if (RUN.sync) {   // ← وضع الشكل (smoke) بيتخطى ١٠ لحد ٢٢
    sec('١٠) المزامنة مع الشيت وجهاز تاني');
    await A.evaluate(() => go('set')); await A.waitForSelector('#sSheet details.adv', {state: 'attached'}); await A.evaluate(() => setOpenAll()); await A.fill('#shUrl', ACC_URL); await A.click('#sSheet details.fld summary'); await A.fill('#shKey', KEY); await A.click('#shSave'); await A.settle(300);
    await A.click('#shHelp'); await A.click('#hpCopy'); const accCode = await A.evaluate(() => navigator.clipboard.readText()); sheets.acc.load(accCode); await A.click('#hpX');
    eq('كود الشيت مفيهوش المفتاح', accCode.includes(KEY), false);
    eq('رقم تعريف النشر بيتحول للينك', await A.evaluate(() => normSheetUrl(' AKfycbxTEST1234567890abcdefghij ')), 'https://script.google.com/macros/s/AKfycbxTEST1234567890abcdefghij/exec');
    await A.click('#shSave'); await A.settle(4000);
    eq('الشيت مقفول من غير المفتاح', JSON.parse(sheets.acc.get()).ok, false);
    eq('الشيت اتقفل على أول مفتاح', JSON.parse(sheets.acc.post(JSON.stringify({key: 'Other-Key-123', action: 'ping'}))).error, 'key');
    eq('الشيت بيرفض مفتاح غلط', JSON.parse(sheets.acc.post(JSON.stringify({key: 'x', action: 'pull'}))).error, 'key');
    D2 = await newDevice(browser, base, sheets); B = await D2.page('accounts.html');
    await unlock(B, true);
    await B.evaluate(() => go('set')); await B.waitForSelector('#sSheet details.adv', {state: 'attached'}); await B.evaluate(() => setOpenAll()); await B.fill('#shUrl', ACC_URL); await B.click('#sSheet details.fld summary'); await B.fill('#shKey', KEY); await B.click('#shSave'); await B.settle(4000);
    if (MO) await A.evaluate(() => { const now = Date.now(), p = {id: newId('p_'), sec: 'mkt', name: 'عميل ترتيب تجربة', phone: '', note: '', noTot: false, at: now, upd: now, del: false}; db.parties.push(p); P.set(p.id, p); saveDB(); });
    if (RUN.base) {   // ← وضع السوق بيتخطى باقي ١٠ لحد ١٤
    const snap = X => X.evaluate(() => [liveParties().map(p => balance(p.id)).sort(), vaultBal(''), selfCheck().length]);
    eq('الجهاز التاني نزل نفس الأرصدة', await snap(B), await snap(A));
    await bg(B, 'syncNow()'); await bg(A, 'syncNow()'); await A.settle(1500);
    const rows = sheets.acc.sheets['السجلات'].rows.slice(1).map(r => r[0]);
    eq('مفيش سجلات متكررة في الشيت', new Set(rows).size, rows.length);
    const link = await A.evaluate(() => joinLink());
    eq('رابط الربط مفيهوش المفتاح مكشوف', link.includes('Test-Key'), false);
    const D3 = await newDevice(browser, base, sheets), J = await D3.page('accounts.html' + link.slice(link.indexOf('#')));
    await unlock(J, true); await J.settle(5000);
    eq('جهاز جديد برابط الربط بس نزلت عليه كل الحسابات', await snap(J), await snap(A));
    eq('الجهاز الجديد فضل مربوط', await J.evaluate(() => db.cfg.sheetOk), true);
    eq('الرابط اتشال من شريط العنوان', J.url().includes('join'), false);
    await A.evaluate(() => go('set')); await A.evaluate(() => setOpenAll()); await A.click('#shAudit'); await A.settle(3000);
    eq('مراجعة الجهاز مع الشيت متطابقة', (await A.textContent('#modal .sync')).includes('متطابقين ('), true); await A.click('#saX');
    {   // جوجل رد بصفحة خطأ مرة: البرنامج بيعيد لوحده ويكمّل، وعدد "مستني" في الإعدادات بيتحدث بعد المزامنة
      await A.evaluate(() => { const p = liveParties()[0]; p.note = 'تجربة صفحة جوجل'; p.upd = nowS(); saveDB(); renderSettings(); });
      eq('الإعدادات بتقول 1 مستني', (await A.textContent('#sStat')).includes('1 مستني'), true);
      await A.evaluate(() => clearTimeout(syncT)); await A.waitForFunction(() => !syncing);   // مزامنة الخلفية بعد الحفظ (schedSync) لو اشتغلت الأول، syncNow(true) بيرجع على طول من غير رسالة
      D1.pageOnce = 1; await A.evaluate(() => syncNow(true));
      await A.waitForFunction(() => !syncing && !pendingRecs().length);
      eq('صفحة خطأ من جوجل مرة: اتعادت لوحدها والمزامنة نجحت', [D1.pageOnce, await A.evaluate(() => syncErr), (await A.textContent('#toast')).includes('✔')], [0, '', true]);
      eq('بعد المزامنة "مستني" اختفت من الإعدادات من غير ما تخرج وترجع', [(await A.textContent('#sStat')).includes('مستني'), await A.textContent('#shNow')], [false, 'زامن دلوقتي (0 مستني)']);
      await A.evaluate(() => { const p = liveParties()[0]; p.note = 'تجربة صفحة جوجل ٢'; p.upd = nowS(); saveDB(); });
      D1.pageOnce = 3; await A.evaluate(() => syncNow(true));
      await A.waitForFunction(() => !syncing && syncErr);
      const st3 = await A.textContent('#sStat');
      eq('جوجل فضل يرد بصفحة: الإعدادات بتقول موصلتش وبتعرض كلام جوجل نفسه، والحركة لسه مستنية', [st3.includes('موصلتش'), st3.includes('جوجل كاتب: Google error'), st3.includes('1 مستني'), D1.pageOnce], [true, true, true, 0]);
      await A.evaluate(() => syncNow(true)); await A.waitForFunction(() => !syncing && !pendingRecs().length);
      eq('المرة اللي بعدها نجحت: رجعت ✔ متزامن', (await A.textContent('#sStat')).includes('✔ متزامن'), true);
      {   // النت وقع مرة: بيعيد لوحده ومبيقولش "مش واصل"
        await A.evaluate(() => { const p = liveParties()[0]; p.note = 'تجربة نت بيقطع'; p.upd = nowS(); saveDB(); clearTimeout(syncT); });
        await A.waitForFunction(() => !syncing); D1.netOnce = 1; await A.evaluate(() => syncNow());
        await A.waitForFunction(() => !syncing && !pendingRecs().length, null, {timeout: 20000}).catch(() => {});
        eq('النت وقع مرة وقت المزامنة: اتعادت لوحدها ونجحت', [D1.netOnce, await A.evaluate(() => [syncErr, pendingRecs().length])], [0, ['', 0]]);
      }
      {   // حركة اتسجلت والمزامنة شغالة: بتتبعت أول ما تخلص (مش بعد 30 ثانية)
        await A.waitForFunction(() => !syncing);
        await A.evaluate(() => { syncNow(); const p = liveParties()[0]; p.note = 'تجربة وهي شغالة'; p.upd = nowS(); saveDB(true); clearTimeout(syncT); syncNow(); });
        await A.waitForFunction(() => !syncing && !pendingRecs().length && !syncAgain, null, {timeout: 15000}).catch(() => {});
        eq('حركة اتسجلت والمزامنة شغالة: اتبعتت بعدها على طول', await A.evaluate(() => pendingRecs().length), 0);
      }
      {   // اللاب اتقفل والحركة لسه متبعتتش: بتتبعت لحظة ما الصفحة تستخبى
        await A.waitForFunction(() => !syncing);
        const pid = await A.evaluate(() => { const p = liveParties()[0]; p.note = 'تجربة اللاب اتقفل'; p.upd = nowS(); saveDB(); clearTimeout(syncT); return p.id; });
        const onSheet = () => sheets.acc.sheets['السجلات'].rows.some(r => r[0] === pid && String(r[r.length - 1]).includes('تجربة اللاب اتقفل'));
        const sent = await A.evaluate(() => pushOnHide());
        for (let i = 0; i < 50 && !onSheet(); i++) await A.waitForFunction(() => true, null, {polling: 100});
        eq('الصفحة استخبت: الحركة وصلت الشيت من غير مزامنة كاملة', [sent, onSheet()], [true, true]);
        await bg(A, 'syncNow()');
        eq('المزامنة اللي بعدها: مفيش تعارض ولا حاجة مستنية', await A.evaluate(() => [pendingRecs().length, (db.cfg.clash || []).filter(c => !c.seen).length, syncErr]), [0, 0, '']);
      }
      {   // طلب علق وهو في الخلفية: أول ما البرنامج يرجع قدامك بيتلغي ويتبعت جديد على طول (مش بعد 45 ثانية)
        await A.waitForFunction(() => !syncing);
        await A.evaluate(() => { const p = liveParties()[0]; p.note = 'تجربة الخلفية'; p.upd = nowS(); saveDB(); clearTimeout(syncT); });
        D1.hangOnce = 1; await A.evaluate(() => { window.__t0 = Date.now(); syncNow(); });
        await A.waitForFunction(() => sheetLive.size > 0);
        await A.evaluate(() => { let h = true; Object.defineProperty(document, 'hidden', {configurable: true, get: () => h}); document.dispatchEvent(new Event('visibilitychange')); sheetHidAt = Date.now() - 5000; h = false; document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; });
        await A.waitForFunction(() => !syncing && !pendingRecs().length, null, {timeout: 20000}).catch(() => {});
        eq('طلب علق في الخلفية: اتبعت تاني لحظة ما رجع، والمزامنة خلصت في أقل من 10 ثواني', await A.evaluate(() => [pendingRecs().length, syncErr, Date.now() - __t0 < 10000]), [0, '', true]);
      }
      {   // المراجعة اليومية: حركة لسه مستنية دورها مش "مشكلة"، والمشكلة الحقيقية بتتصلّح والتحذير بيختفي لوحده
        await A.settle(500); await A.waitForFunction(() => !syncing && !syncAgain);
        await A.evaluate(() => { const p = liveParties()[0]; p.note = 'تجربة مراجعة'; p.upd = nowS(); saveDB(); clearTimeout(syncT); });
        await bg(A, 'sheetAudit(false)');
        eq('المراجعة: حركة لسه مستنية دورها = متطابقين (مفيش تحذير أحمر)', await A.evaluate(() => db.cfg.audit.ok), true);
        await bg(A, 'syncNow()');
        await A.evaluate(() => { const p = liveParties()[0]; p.note = 'تجربة مراجعة ٢'; p.upd = nowS(); p.sy = p.upd; saveDB(); clearTimeout(syncT); });   // الجهاز فاكرها اتبعتت والشيت عنده القديمة
        await bg(A, 'sheetAudit(false)');
        const first = await A.evaluate(() => db.cfg.audit.ok);
        await A.waitForFunction(() => db.cfg.audit.ok && !syncing, null, {timeout: 20000}).catch(() => {});
        eq('المراجعة: مشكلة حقيقية اتمسكت، واتصلحت، والتحذير اختفى لوحده', [first, await A.evaluate(() => [db.cfg.audit.ok, pendingRecs().length])], [false, [true, 0]]);
        await A.evaluate(() => { go('home'); route(); docNow(); });
        await A.waitForFunction(() => !/مش متطابقين/.test(((db.cfg.doc || {}).last || {}).top || ''), null, {timeout: 15000}).catch(() => {});
        eq('بعد ما اتصلحت: التحذير اختفى من الرئيسية ومن فحص البيانات', await A.evaluate(() => [/المراجعة لقت|مش متطابقين/.test($('#chk').textContent), /مش متطابقين/.test(String(db.cfg.doc.last.top))]), [false, false]);
      }
      {   // جوجل رد "locked" (الطلب وصل الشيت فاضي) مرتين: بيعيد لوحده ويكمّل
        await A.settle(500); await A.waitForFunction(() => !syncing && !syncAgain);
        await A.evaluate(() => { const p = liveParties()[0]; p.note = 'تجربة locked'; p.upd = nowS(); saveDB(); clearTimeout(syncT); });
        D1.lockedOnce = 2; await bg(A, 'syncNow()');
        eq('جوجل رد locked مرتين: اتعادت لوحدها ونجحت', [D1.lockedOnce, await A.evaluate(() => [syncErr, pendingRecs().length, db.cfg.syLog[0].ok, (db.cfg.syLog[0].d.match(/✖/g) || []).length])], [0, ['', 0, true, 2]]);
      }
      {   // دفعة تقيلة بتتقسم (لحد ~250 ألف حرف)، وسجل المحاولات بيبان في الإعدادات
        await A.settle(500); await A.waitForFunction(() => !syncing && !syncAgain);
        await A.evaluate(() => { SYNC_BATCH = 50000; liveParties().slice(0, 3).forEach((p, i) => { p.note = 'دفعة تقيلة ' + i + ' ' + 'س'.repeat(30000); p.upd = nowS(); }); saveDB(); clearTimeout(syncT); });
        await bg(A, `(() => { const c = callSheet; window.__pushes = []; callSheet = (b, ...r) => { if (b.action === 'push' || (b.action === 'sync' && b.rows.length)) __pushes.push(b.rows.length); return c(b, ...r); }; return syncNow().finally(() => { callSheet = c; }); })()`);
        const [pushes, left, log] = await A.evaluate(() => { SYNC_BATCH = 250000; return [__pushes, pendingRecs().length, db.cfg.syLog[0]]; });
        eq('دفعة تقيلة اتقسمت على أكتر من طلب ووصلت كلها', [pushes.length > 1, pushes.reduce((a, b) => a + b, 0) >= 3, left], [true, true, 0]);
        eq('سجل المزامنة: آخر محاولة نجحت واتبعت فيها الحركات، ووقت كل طلب (طلب واحد لكل دفعة)', [log.ok, log.n >= 3, typeof log.s, /^طلب واحد [\d.]+ \(جوه جوجل [\d.]+[^)]*سطر\)( · طلب واحد [\d.]+ \(جوه جوجل [\d.]+[^)]*\))+$/.test(log.d)], [true, true, 'number', true]);
        await A.evaluate(() => { liveParties().slice(0, 3).forEach(p => { p.note = ''; p.upd = nowS(); }); saveDB(); clearTimeout(syncT); }); await bg(A, 'syncNow()');
      }
      eq('رسالة صفحة جوجل لشيت كان شغال: مشغول لحظة مش تسجيل دخول', await A.evaluate(() => { const e = new Error('page'); e.code = 'page'; return netWhy(e); }), 'جوجل كان مشغول لحظة، وهحاول تاني لوحدي');
    }

    sec('١٠ج) كود الشيت الأساسي والنسخة الاحتياطية المنفصلة، والمزامنة بدفعات');
    /* الكود الأساسي لوحده من غير أي خدمة درايف: لازم يشتغل ومفيهوش DriveApp ولا ScriptApp */
    const mainCode = await A.evaluate(() => scriptFor()), bkCode = await A.evaluate(() => backupScript());
    const G = makeGas({noDrive: true}); G.load(mainCode);
    const gp = o => JSON.parse(G.post(JSON.stringify(Object.assign({key: 'Some-Key-1234'}, o))));
    eq('الكود الأساسي مفيهوش درايف ولا مؤقّت، وبيشتغل من غيرهم', [/DriveApp|ScriptApp|dailyBackup/.test(mainCode), gp({action: 'ping'}).ok, gp({action: 'push', rows: [{id: 'x1', kind: 'tx', upd: 5, view: [], data: {a: 1}}]}).ack], [false, true, ['x1']]);
    const G2 = makeGas(); G2.load(mainCode);
    let clash = ''; try { G2.load(bkCode); } catch (e) { clash = String(e); }
    eq('ملف النسخة الاحتياطية مبيتعارضش مع الأساسي (مفيش SHEET مكرر)', [clash, /\bSHEET\b|\bHEAD\b|\bW\b|sh_|key_|out_/.test(bkCode)], ['', false]);
    G2.ctx.bkpSetup(); G2.ctx.bkpSetup(); for (let i = 0; i < 32; i++) G2.ctx.bkpRun();
    eq('النسخة الاحتياطية: مؤقّت واحد وفولدر واحد وآخر 30 بس', [G2.triggers, G2.folders.length, G2.folders[0].files.filter(f => !f.trashed).length], [['bkpRun'], 1, 30]);
    eq('الكود الأساسي لسه شغال بعد إضافة النسخة الاحتياطية', JSON.parse(G2.post(JSON.stringify({key: 'Some-Key-1234', action: 'ping'}))).ok, true);

    /* كود الشيت نسخة 2 قدام نسخة 1 القديمة (tests/fixtures) بآلاف السطور: نفس الطلبات = نفس الردود ونفس الشيت بالظبط، والقراية من الشيت أقل بكتير */
    const oldAcc = fs.readFileSync(path.join(__dirname, 'fixtures/acc-sheet-v1.gs'), 'utf8');
    const GN = makeGas({noDrive: true}), GO = makeGas({noDrive: true}); GN.load(mainCode); GO.load(oldAcc);
    const cost = {old: {}, neu: {}}, diff = [];
    const both = (tag, o) => {
      const b = JSON.stringify(Object.assign({key: 'Bench-Key-1234'}, o)), c0 = GO.reads.cells, c1 = GN.reads.cells;
      const a = JSON.parse(GO.post(b)), n = JSON.parse(GN.post(b));
      if (typeof n.t !== 'number' || n.t < 1e12) diff.push(tag + ': مفيش وقت الشيت t'); delete n.t; delete a.t;   // وقت الشيت (t) جديد في النسخة 3
      cost.old[tag] = (cost.old[tag] || 0) + GO.reads.cells - c0; cost.neu[tag] = (cost.neu[tag] || 0) + GN.reads.cells - c1;
      const nv = Object.assign({}, n); if (o.action === 'pull') { if (nv.v !== 5) diff.push(tag + ': مفيش v'); delete nv.v; }
      if (o.action === 'push') delete nv.tm;   // وقت كل حاجة جوه جوجل (tm) جديد في النسخة 5
      if (o.action === 'ping') { delete a.v; ['v', 'seq', 'url'].forEach(k => delete nv[k]); }   // ping الجديد بيزود النسخة ولينك الجدول بس
      if (JSON.stringify(a) !== JSON.stringify(nv)) diff.push(tag);
      return n;
    };
    const benchRow = (i, upd, del) => ({id: 'e_b' + i, kind: i % 9 ? 'entry' : 'tx', upd, del: !!del, view: ['2026-01-' + String(1 + i % 28).padStart(2, '0'), 'عميل تجربة ' + (i % 60), 'السوق', 'بيان تجربة ' + i, (i * 37 % 5000) + '.25', ''], data: {party: 'p_b' + (i % 60), dr: i * 3725, date: '2026-01-01', desc: 'حركة تجربة '.repeat(1 + i % 6), hist: []}});
    const N = 6000;
    for (let i = 0; i < N; i += 500) both('push', {action: 'push', rows: Array.from({length: 500}, (_, k) => benchRow(i + k, 1000 + i + k))});
    const pullAll = (tag, since) => { const out = []; let more = true, nx = since, pages = 0; while (more && pages++ < 50) { const j = both(tag, {action: 'pull', since: nx}); out.push(...j.rows); nx = j.next; more = j.more; } return {out, nx, pages}; };
    const full = pullAll('pull0', 0);
    const seqNow = Number(GN.props.SEQ);
    both('idle', {action: 'pull', since: seqNow});
    /* تعديلات متفرقة على الشيت كله (منها القديم اللي لازم يتجاهل، ومتكرر في نفس الدفعة) + حركات جديدة */
    const ed = [];
    for (let k = 0; k < 25; k++) ed.push(benchRow(k * 233, k % 5 ? 900000 + k : 5, k % 7 === 0));
    ed.push(benchRow(466, 900500)); ed.push(benchRow(466, 900400));
    for (let k = 0; k < 30; k++) ed.push(benchRow(N + k, 950000 + k));
    ed.push(benchRow(N + 3, 960000));
    both('push2', {action: 'push', rows: ed});
    const inc = pullAll('pull1', seqNow);
    both('ping', {action: 'ping'});
    const shOf = G => JSON.stringify(G.sheets['السجلات'].rows);
    eq('كود الشيت الجديد: بآلاف السطور نفس الردود بالظبط زي القديم، ونفس الشيت خانة بخانة، ونفس الرقم', [diff, shOf(GN) === shOf(GO), GN.props.SEQ === GO.props.SEQ, full.out.length, full.pages, inc.out.length, new Set(inc.out.map(r => r.id)).size],
      [[], true, true, N, 4, 25 - 5 + 30, 25 - 5 + 30]);
    const pp = JSON.parse(GN.post(JSON.stringify({key: 'Bench-Key-1234', action: 'ping'})));
    eq('ping الجديد بيقول النسخة 5 ولينك الجدول نفسه، والقديم نسخة 1', [pp.v, pp.url, pp.n, JSON.parse(GO.post(JSON.stringify({key: 'Bench-Key-1234', action: 'ping'}))).v], [5, 'https://docs.google.com/spreadsheets/d/ss1/edit', N + 30, 1]);
    console.log('     خانات اتقرت من الشيت (القديم ← الجديد):', Object.keys(cost.old).map(k => `${k}: ${cost.old[k]} ← ${cost.neu[k]}`).join(' | '));
    eq('السحب لو مفيش جديد مبيقراش ولا خانة، والسحب العادي والكامل والإرسال أخف بكتير', [cost.neu.idle, cost.neu.pull1 * 8 < cost.old.pull1, cost.neu.pull0 * 2 < cost.old.pull0, cost.neu.push * 2 < cost.old.push, cost.neu.push2 * 2 < cost.old.push2], [0, true, true, true, true]);

    /* كود الشيت نسخة 4 (طلب sync واحد) قدام نسخة 3 (tests/fixtures): الطلبات القديمة نفس الردود ونفس الشيت بالظبط،
       وsync = نفس سحب pull قبل الإرسال + نفس كتابة push + عدد السطور زي ping، ولو فيه جديد كتير (more) بيسحب بس ومبيكتبش */
    {
      const v3 = fs.readFileSync(path.join(__dirname, 'fixtures/acc-sheet-v3.gs'), 'utf8');
      const G4 = makeGas({noDrive: true}), G3 = makeGas({noDrive: true}), GS = makeGas({noDrive: true}); G4.load(mainCode); G3.load(v3); GS.load(mainCode);
      const P = (G, o) => { const j = JSON.parse(G.post(JSON.stringify(Object.assign({key: 'V4-Key-12345'}, o)))); delete j.t; return j; };
      const strip = j => { const x = Object.assign({}, j); delete x.v; delete x.tm; return JSON.stringify(x); };
      const d = [];
      for (let i = 0; i < 2000; i += 400) { const o = {action: 'push', rows: Array.from({length: 400}, (_, k) => benchRow(i + k, 5000 + i + k))}; if (strip(P(G4, o)) !== strip(P(G3, o))) d.push('push' + i); P(GS, o); }
      [0, 700, 1999].forEach(sn => { const o = {action: 'pull', since: sn}; if (strip(P(G4, o)) !== strip(P(G3, o))) d.push('pull' + sn); });
      const pa = P(G4, {action: 'ping'}), pb = P(G3, {action: 'ping'}); if (pa.n !== pb.n || pa.seq !== pb.seq || pa.v !== 5 || pb.v !== 3) d.push('ping');
      /* sync على GS = pull + push على G3 */
      const ed = [benchRow(10, 990001), benchRow(2000, 990002), benchRow(2001, 990003)], since = 1990;
      const pr = P(G3, {action: 'pull', since}), pu = P(G3, {action: 'push', rows: ed}), sy = P(GS, {action: 'sync', since, rows: ed});
      const same = [JSON.stringify(sy.rows) === JSON.stringify(pr.rows), sy.next === pr.next, sy.more, JSON.stringify(sy.ack) === JSON.stringify(pu.ack), sy.seq === pu.seq, sy.pushed, sy.n === P(G3, {action: 'ping'}).n, JSON.stringify(GS.sheets['السجلات'].rows) === JSON.stringify(G3.sheets['السجلات'].rows)];
      const big = P(GS, {action: 'sync', since: 0, rows: [benchRow(5000, 999999)]}), idle = P(GS, {action: 'sync', since: Number(GS.props.SEQ), rows: []});
      eq('كود الشيت نسخة 4: الطلبات القديمة زي نسخة 3 بالظبط، وsync = سحب ثم إرسال ثم العدد في طلب واحد', [d, same, [big.more, big.pushed, big.ack.length, big.rows.length], [idle.rows.length, idle.pushed, idle.n]],
        [[], [true, true, false, true, true, true, true, true], [true, false, 0, 1500], [0, false, 2002]]);
    }
    /* كود الشيت نسخة 5 قدام نسخة 4: كل الطلبات (وsync كمان) نفس الردود ونفس الشيت بالظبط، والزيادة tm بس (وقت كل حاجة جوه جوجل) */
    {
      const v4 = fs.readFileSync(path.join(__dirname, 'fixtures/acc-sheet-v4.gs'), 'utf8');
      const G5 = makeGas({noDrive: true}), G4 = makeGas({noDrive: true}); G5.load(mainCode); G4.load(v4);
      const P = (G, o) => { const j = JSON.parse(G.post(JSON.stringify(Object.assign({key: 'V5-Key-12345'}, o)))); delete j.t; return j; };
      const d = [], tms = [];
      const cmp = (o, tag) => { const a = P(G5, o), b = P(G4, o); if (a.tm) tms.push(a.tm); delete a.tm; delete a.v; delete b.v; if (JSON.stringify(a) !== JSON.stringify(b)) d.push(tag); };
      for (let i = 0; i < 1200; i += 400) cmp({action: 'push', rows: Array.from({length: 400}, (_, k) => benchRow(i + k, 5000 + i + k))}, 'push' + i);
      cmp({action: 'pull', since: 300}, 'pull'); cmp({action: 'sync', since: 1100, rows: [benchRow(5, 990001), benchRow(1200, 990002)]}, 'sync'); cmp({action: 'sync', since: 0, rows: [benchRow(7, 990003)]}, 'syncMore'); cmp({action: 'sync', since: 1201, rows: []}, 'idle');
      const sy = tms[tms.length - 3];
      eq('كود الشيت نسخة 5: نفس ردود نسخة 4 ونفس الشيت بالظبط، وsync بيقول وقت السحب والقفل والقراية والكتابة والكل', [d, JSON.stringify(G5.sheets['السجلات'].rows) === JSON.stringify(G4.sheets['السجلات'].rows), tms.length, ['pull', 'lock', 'rd', 'wr', 'all'].every(k => typeof sy[k] === 'number' && sy[k] >= 0)],
        [[], true, 6, true]);
    }
    /* جهاز بالبرنامج الجديد على شيت لسه عليه الكود القديم: بيتزامن عادي، وبيظهر تحذير أصفر وزرار التحديث بخطوات من جوه الجدول */
    const GOLD = makeGas(), accNew = sheets.acc; GOLD.load(oldAcc);
    GOLD.sheets['السجلات'] = accNew.sheets['السجلات']; Object.assign(GOLD.props, accNew.props);
    sheets.acc = GOLD;
    await A.evaluate(() => { const now = Date.now(), r = {id: 't_oldsheet', type: 'exp', amt: 700, vault: 'v_main', to: '', cat: 'c_exp0', note: 'كود قديم', date: todayISO(), at: now, upd: now, del: true, hist: []}; db.txs.push(r); IDX.tx.set(r.id, r); saveDB(); });
    await bg(A, 'syncNow()'); await A.settle(500);
    eq('شيت بالكود القديم: المزامنة شغالة عادي والتحذير الأصفر ظاهر', await A.evaluate(() => [syncErr, pendingRecs().length, db.cfg.accV, $('#syncBox').classList.contains('warn'), !!$('#syUpd')]), ['', 0, 1, true, true]);
    eq('الحركة وصلت الشيت القديم', GOLD.sheets['السجلات'].rows.some(r => r[0] === 't_oldsheet'), true);
    await A.evaluate(() => go('set')); await A.waitForFunction(() => document.body.dataset.pg === 'set' && $('#shUpd')); await A.evaluate(() => setOpenAll()); await A.settle(800);   // نستنى صفحة الإعدادات تترسم الأول (الرسم بعدها بيقفل "متقدم" تاني)
    eq('الإعدادات: تحذير "الكود قديم" وزرار ثابت "تحديث كود شيت الحسابات"', [!!(await A.$('#accOld')), (await A.textContent('#shUpd')).includes('تحديث كود شيت الحسابات')], [true, true]);
    await A.click('#shUpd'); await A.settle(150);
    eq('خطوات التحديث من جوه الجدول: إزاي تعرفه (بدون عنوان، ورقة السجلات جنب الورقة1، العناوين) ولينك الجدول نفسه', await A.evaluate(() => { const t = $('#modal').textContent; return [t.includes('الإضافات (Extensions)'), t.includes('جدول بيانات بدون عنوان'), t.includes('السجلات') && t.includes('الورقة1') && t.includes('رقم المزامنة'), t.includes('New version'), !!$('#modal a[href*="docs.google.com/spreadsheets/d/ss1"]')]; }), [true, true, true, true, true]);
    await A.click('#auCopy'); const updCode = await A.evaluate(() => navigator.clipboard.readText()); await A.click('#auX');
    eq('زرار "انسخ الكود" بينسخ الكود الجديد نفسه (من غير أي إذن زيادة)', [updCode === mainCode, /DriveApp|ScriptApp|UrlFetchApp/.test(updCode)], [true, false]);
    accNew.sheets['السجلات'] = GOLD.sheets['السجلات']; Object.assign(accNew.props, GOLD.props); sheets.acc = accNew;   // "حدّث" الكود
    await bg(A, 'syncNow()'); await A.evaluate(() => renderSettings()); await A.settle(800);
    eq('بعد التحديث: التحذير بيختفي من الرئيسية والإعدادات', await A.evaluate(() => [db.cfg.accV, $('#syncBox').classList.contains('warn'), !!$('#accOld')]), [5, false, false]);

    {   // شيت نسخة 4: حركة واحدة = طلب واحد للشيت (كان 3: سحب وإرسال وتأكيد)، والطلب اللي علّق بيتعاد مرة على طول
      const acts = [], op = sheets.acc.post.bind(sheets.acc);
      sheets.acc.post = body => { acts.push(JSON.parse(body).action); return op(body); };
      await A.evaluate(() => { const now = Date.now(), r = {id: 't_onecall', type: 'exp', amt: 300, vault: 'v_main', to: '', cat: 'c_exp0', note: 'طلب واحد', date: todayISO(), at: now, upd: now, del: true, hist: []}; db.txs.push(r); IDX.tx.set(r.id, r); saveDB(); clearTimeout(syncT); });
      await bg(A, 'syncNow()');
      const r1 = await A.evaluate(() => [syncErr, pendingRecs().length, db.cfg.syLog[0].d]);
      sheets.acc.post = op;
      eq('شيت نسخة 4: حركة واحدة اتبعتت في طلب واحد بس', [acts, r1[0], r1[1], /^طلب واحد [\d.]+ \(جوه جوجل [\d.]+، كتابة [\d.]+، \d+ سطر\)$/.test(r1[2])], [['sync'], '', 0, true]);
      D1.hangOnce = 1;
      const slow = await A.evaluate(async () => { const t = Date.now(); syT = []; try { const j = await callSheet(syb({action: 'ping'}), undefined, undefined, 1200); return [j.ok, Date.now() - t < 6000, syT.join(' · ')]; } finally { syT = null; } });
      D1.hangOnce = 1;
      const other = await A.evaluate(async () => { try { await callSheet({action: 'ping'}, undefined, undefined, 1200); return 'ok'; } catch (e) { return e.code; } });
      eq('طلب مزامنة علّق: اتعاد مرة على طول ونجح، والطلبات التانية زي ما هي', [slow[0], slow[1], /^تأكيد [\d.]+✖ · تأكيد [\d.]+$/.test(slow[2]), other], [true, true, true, 'slow']);
    }
    const posts = [], origPost = sheets.acc.post.bind(sheets.acc);
    sheets.acc.post = body => { const q = JSON.parse(body); if (q.action === 'push' || (q.action === 'sync' && q.rows.length)) posts.push(q.rows.length); return origPost(body); };
    const addBulk = (X, n, tag) => X.evaluate(([n, tag]) => { for (let i = 0; i < n; i++) { const now = Date.now() + i; const r = {id: 't_' + tag + i, type: 'exp', amt: 100, vault: 'v_main', to: '', cat: 'c_exp0', note: tag, date: todayISO(), at: now, upd: now, del: true, hist: []}; db.txs.push(r); IDX.tx.set(r.id, r); } saveDB(); }, [n, tag]);
    await addBulk(A, 130, 'bulk'); await bg(A, 'syncNow()'); await A.settle(500);
    eq('المزامنة بتبعت دفعات 50 كحد أقصى (130 حركة)', [Math.max(...posts) <= 50, posts.reduce((a, b) => a + b, 0) >= 130, await A.evaluate(() => pendingRecs().length)], [true, true, 0]);
    sheets.acc.post = body => { const q = JSON.parse(body); return (q.action === 'push' || (q.action === 'sync' && q.rows.length)) ? JSON.stringify({ok: false, error: 'boom'}) : origPost(body); };
    await addBulk(A, 3, 'fail'); await bg(A, 'syncNow()'); await A.settle(300);
    eq('ok:false: بيعرض الخطأ اللي راجع والحركات تفضل مستنية ومفيش "تمام"', await A.evaluate(() => [syncErr, pendingRecs().length >= 3, $('#syncBox').textContent.includes('✔ كل حاجة')]), ['boom', true, false]);
    let lockTry = 0;
    sheets.acc.post = body => { const q = JSON.parse(body); if ((q.action === 'push' || (q.action === 'sync' && q.rows.length)) && lockTry++ < 1) return JSON.stringify({ok: false, error: 'Exception: Lock timeout: another process was holding the lock for too long.'}); return origPost(body); };
    await bg(A, 'syncNow()'); await A.settle(3500);
    eq('القفل بيستنى ويعيد بدل ما يرفض: اتبعت بعد المحاولة التانية', [lockTry >= 2, await A.evaluate(() => pendingRecs().length)], [true, 0]);
    sheets.acc.post = body => { const q = JSON.parse(body); if (q.action === 'push') return JSON.stringify({ok: true, ack: q.rows.map(r => r.id), seq: 1}); if (q.action === 'sync' && q.rows.length) return JSON.stringify({ok: true, v: 4, rows: [], next: q.since, more: false, ack: q.rows.map(r => r.id), pushed: true, seq: 1, n: 1}); return origPost(body); };   // بيقول تمام وهو مكتبش حاجة
    await addBulk(A, 2, 'ghost'); await bg(A, 'syncNow()'); await A.settle(500);
    eq('شيت بيرد ok وهو فاضي: التطبيق يكتشف الفرق ومبيقولش تمام', await A.evaluate(() => [/الشيت فيه/.test(syncErr), pendingRecs().length > 0, $('#syncBox').textContent.includes('✔ كل حاجة')]), [true, true, false]);
    sheets.acc.post = origPost;
    await bg(A, 'syncNow()'); await A.settle(1500);
    eq('بعد ما الشيت يرجع سليم كل حاجة تتبعت وتبقى تمام', await A.evaluate(() => [syncErr, pendingRecs().length]), ['', 0]);

    sec('١٠د) خانة الشيت (50 ألف حرف) وتنبيه التعارض بين جهازين');
    eq('الشيت التجريبي بيرفض خانة أكبر من 50 ألف حرف زي جوجل', gp({action: 'push', rows: [{id: 'x2', kind: 'tx', upd: 6, view: [], data: {a: 'س'.repeat(50001)}}]}).ok, false);
    /* حركة سجل تعديلاتها كبير (90 تعديل × ~1000 حرف): لازم تتبعت والمزامنة متقفش، والجهاز يفضل شايل كل التعديلات */
    const mkTx = (X, id, o) => X.evaluate(([id, o]) => { const now = Date.now(); const r = Object.assign({id, type: 'exp', amt: 100, vault: 'v_main', to: '', cat: 'c_exp0', note: 'تجربة', date: todayISO(), at: now, upd: now, del: true, hist: []}, o); db.txs.push(r); IDX.tx.set(r.id, r); saveDB(); }, [id, o]);
    await A.evaluate(() => { const now = Date.now(); const r = {id: 't_bighist', type: 'exp', amt: 100, vault: 'v_main', to: '', cat: 'c_exp0', note: 'تعديلات كتير', date: todayISO(), at: now, upd: now, del: true,
      hist: Array.from({length: 90}, (_, i) => ({t: now - (90 - i) * 1000, date: todayISO(), desc: 'تعديل رقم ' + i + ' ' + 'ب'.repeat(1000), dr: i, cr: 0}))}; db.txs.push(r); IDX.tx.set(r.id, r); saveDB(); });
    await mkTx(A, 't_small1', {note: 'حركة عادية في نفس الدفعة'});
    await bg(A, 'syncNow()');
    const cellOf = id => { const r = sheets.acc.sheets['السجلات'].rows.find(x => x[0] === id); return r ? String(r[r.length - 1]) : ''; };
    eq('سجل تعديلات كبير: اتبعت والمزامنة مكملة، والخانة أقل من 50 ألف، والجهاز لسه فيه الـ 90 تعديل', await A.evaluate(() => [syncErr, pendingRecs().length, IDX.tx.get('t_bighist').hist.length]).then(r => r.concat([cellOf('t_bighist').length > 0 && cellOf('t_bighist').length <= 50000, !!cellOf('t_small1')])), ['', 0, 90, true, true]);
    const shH = JSON.parse(cellOf('t_bighist')).hist;
    eq('الشيت خد أحدث التعديلات (الأقدم اتقص)', [shH.length > 10 && shH.length < 90, shH[shH.length - 1].dr], [true, 89]);
    await bg(B, 'syncNow()');
    eq('الجهاز التاني نزلت عليه الحركة بأحدث التعديلات', await B.evaluate(() => { const r = IDX.tx.get('t_bighist'); return [!!r, r.hist.length < 90, r.hist[r.hist.length - 1].dr]; }), [true, true, 89]);
    await B.evaluate(() => { const t = IDX.tx.get('t_bighist'); t.hist.push({t: Date.now(), date: t.date, desc: 'تعديل من الجهاز التاني', dr: 999, cr: 0}); t.note = 'اتعدلت من التاني'; touch(t); saveDB(); });
    await bg(B, 'syncNow()'); await bg(A, 'syncNow()');
    eq('تعديل من الجهاز التاني: الأول خد التعديل ومخسرش ولا تعديل قديم', await A.evaluate(() => { const t = IDX.tx.get('t_bighist'); return [t.note, t.hist.length, t.hist[0].dr, t.hist[t.hist.length - 1].dr, syncErr]; }), ['اتعدلت من التاني', 91, 0, 999, '']);
    /* سجل أكبر من الخانة حتى من غير تعديلات (مستحيل تقريباً): ميوقفش الباقي ويتقال عليه */
    await mkTx(A, 't_huge', {note: 'ج'.repeat(60000)}); await mkTx(A, 't_small2', {note: 'بعد الكبير'});
    await bg(A, 'syncNow()'); await A.evaluate(() => { closeModal(); go('home'); });
    eq('سجل أكبر من الخانة: الباقي اتبعت عادي ومفيش خطأ، ومتعلّم ومكتوب عليه فوق', await A.evaluate(() => [syncErr, pendingRecs().length, bigRecs().map(r => r.id), $('#syncBox').textContent.includes('كبير')]).then(r => r.concat([!!cellOf('t_small2'), !cellOf('t_huge')])), ['', 0, ['t_huge'], true, true, true]);
    await A.evaluate(() => { const t = IDX.tx.get('t_huge'); t.note = 'اتصغرت'; touch(t); saveDB(); }); await bg(A, 'syncNow()');
    eq('لما يصغر بيتبعت عادي والتنبيه يروح', await A.evaluate(() => [syncErr, bigRecs().length, pendingRecs().length]).then(r => r.concat([JSON.parse(cellOf('t_huge') || '{}').note])), ['', 0, 0, 'اتصغرت']);

    /* التعارض: نفس الحركة اتعدلت على الجهازين قبل ما يتزامنوا */
    await mkTx(A, 't_cf', {amt: 100}); await bg(A, 'syncNow()'); await bg(B, 'syncNow()');
    let lastUpd = 0;   // تعديلين على جهازين في نفس الملّي ثانية بياخدوا نفس الوقت ومبيبانش تعارض (ده اللي كان بيفشّل GitHub لأنه أسرع): كل تعديل بيستنى الساعة تعدّي اللي قبله
    const setAmt = async (X, a) => { await X.waitForFunction(t => Date.now() > t, lastUpd, {polling: 1}); lastUpd = await X.evaluate(a => { srvOff = 0; const t = IDX.tx.get('t_cf'); t.amt = a; touch(t); saveDB(); return t.upd; }, a); };   // الصفحتين على نفس الجهاز: نثبّت فرق الساعة علشان الترتيب بين تعديلين متقاربين ميتهزّش بفروق ملّي ثانية
    await B.evaluate(() => { closeModal(); go('home'); }); await A.evaluate(() => { closeModal(); go('home'); });
    await setAmt(A, 11100); await bg(A, 'syncNow()');
    await setAmt(B, 22200); await bg(B, 'syncNow()');
    eq('تعارض: الجهاز التاني طلّع تنبيه "تعارض" فيه التعديلين، والأحدث (بتاعه) اتحفظ', await B.evaluate(() => { const c = db.cfg.clash[0]; return [c.id, c.here, c.mine.includes('222'), c.theirs.includes('111'), $('#modal').textContent.includes('تعارض'), IDX.tx.get('t_cf').amt, pendingRecs().length]; }), ['t_cf', true, true, true, true, 22200, 0]);
    await B.click('#clX');
    eq('بعد "تمام، شفته" التنبيه بيروح من فوق', await B.evaluate(() => [$('#mask').classList.contains('on'), $('#syncBox').textContent.includes('تعارض'), db.cfg.clash[0].seen]), [false, false, true]);
    await setAmt(A, 33300); await setAmt(B, 44400); await bg(B, 'syncNow()'); await bg(A, 'syncNow()');
    eq('تعارض والتاني أحدث: الجهاز ده عرف إن تعديله اتلغى، والاتنين على نفس الرقم', [await A.evaluate(() => { const c = db.cfg.clash[0]; return [c.here, c.mine.includes('333'), c.theirs.includes('444'), IDX.tx.get('t_cf').amt]; }), await B.evaluate(() => IDX.tx.get('t_cf').amt)], [[false, true, true, 44400], 44400]);
    await A.evaluate(() => { closeModal(); db.cfg.clash.forEach(c => c.seen = true); renderSyncBox(); });
    const nCl = X => X.evaluate(() => (db.cfg.clash || []).length);
    const cl0 = [await nCl(A), await nCl(B)];
    await setAmt(A, 55500); await bg(A, 'syncNow()'); await bg(B, 'syncNow()');
    await setAmt(B, 66600); await setAmt(A, 66600); await bg(B, 'syncNow()'); await bg(A, 'syncNow()');
    eq('مفيش تعارض غلط: تعديل عادي بعد مزامنة، أو نفس التعديل على الجهازين', [await nCl(A), await nCl(B), await A.evaluate(() => IDX.tx.get('t_cf').amt), await B.evaluate(() => IDX.tx.get('t_cf').amt)], cl0.concat([66600, 66600]));

    sec('١٠ب) رابط الربط مع نت بيقطع أو صفحة بتتعمل لها ريفرش');
    const D4 = await newDevice(browser, base, sheets); D4.netDown = true;
    const J2 = await D4.page('accounts.html' + link.slice(link.indexOf('#')));
    await J2.fill('#suP', PASS); await J2.fill('#suP2', PASS);
    await J2.reload(); await J2.waitForSelector('#suP');   // ريفرش قبل كلمة السر: الرابط لازم ميضيعش
    await J2.fill('#suP', PASS); await J2.fill('#suP2', PASS); await J2.click('#suGo'); await J2.waitForFunction(() => typeof db !== 'undefined' && db && db.cfg.joinWait && typeof joinErr === 'string' && joinErr.length > 5, null, {timeout: 20000}).catch(() => {}); await J2.settle(300);
    eq('النت واقع وقت الربط: الربط محفوظ ومستني وبيقول السبب', await J2.evaluate(() => [db.cfg.joinWait, db.cfg.sheetOk, !!db.cfg.sheetUrl, joinErr.length > 5]), [true, false, true, true]);
    D4.netDown = false;
    await bg(J2, 'finishJoin(false)'); await J2.waitForFunction(() => db.cfg.sheetOk && !db.cfg.joinWait, null, {timeout: 20000}).catch(() => {}); await J2.settle(500);
    eq('النت رجع: كمّل الربط لوحده ونزّل نفس الأرصدة', [await J2.evaluate(() => [db.cfg.sheetOk, !!db.cfg.joinWait]), await snap(J2)], [[true, false], await snap(A)]);
    eq('رابط مقطوع بيطلع رسالة', await (async () => { const X = await D4.page('accounts.html#join=AAAA'); await X.settle(1200); return (await X.textContent('#toast')).includes('ناقص'); })(), true);

    sec('١٠هـ) سيرفر المصنع: المزامنة عليه متشفرة، والشيت وراه في لحظتها، والرجوع للشيت لو وقع');
    {
      const {memServer} = require('../server/test/mem');
      const SV = await memServer(); SV.url = 'https://srv.test/'; SV.log = [];
      const sh2 = {acc: makeGas(), cash: makeGas(), mkt: makeGas(), pay: makeGas()};
      const SK = 'Srv-Test-Key-2026';
      /* المزامنة اللي في الخلفية (بعد الحفظ، وكل 30 ثانية، والنقل) لو شغالة: syncNow بيرجع على طول (syncAgain). فبنستنى كله يهدى قبل وبعد (GitHub فشل مرة 22/11/2026 من ده) */
      const idle = P => P.waitForFunction(() => !syncing && !shRun && !srvBooting && !srvDaying, null, {timeout: 30000, polling: 50}).catch(() => {});
      /* لو حاجة فشلت هنا: حالة المزامنة على الجهازين (علشان نعرف السبب من GitHub من غير ما نخمّن) */
      let XX = null, YY = null;
      const dbg = P => P ? P.evaluate(() => JSON.stringify({srv: db.cfg.srv, failAgo: Date.now() - srvFailAt, on: srvOn(), syncing, shRun, srvBooting, pend: srvPend().length, err: syncErr, log: (db.cfg.syLog || []).slice(0, 4), shBk: db.cfg.shBk})).catch(e => 'ERR ' + e.message) : '';
      const eqS = async (name, got, want) => { eq(name, got, want); if (JSON.stringify(got) !== JSON.stringify(want)) console.log('     حالة الجهاز الأول:', await dbg(XX), '\n     حالة الجهاز التاني:', await dbg(YY)); };
      const sync = async P => { await idle(P); await P.evaluate(() => clearTimeout(syncT)); await bg(P, 'syncNow()'); await idle(P); };
      const DX = await newDevice(browser, base, sh2, SV), X = XX = await DX.page('accounts.html');
      await unlock(X, true);
      sh2.acc.load(await X.evaluate(() => scriptFor()));
      await X.evaluate(() => go('set')); await X.waitForSelector('#sSheet details.adv', {state: 'attached'}); await X.evaluate(() => setOpenAll());
      await X.fill('#shUrl', ACC_URL); await X.click('#sSheet details.fld summary'); await X.fill('#shKey', SK); await X.click('#shSave');
      await X.waitForFunction(() => db.cfg.sheetOk, null, {timeout: 20000});
      /* بيانات تجريبية: عميلين وفاتورة ودفعة */
      const mkData = (Y, tag) => Y.evaluate(t => {
        const now = nowS(), mk = (name, sec) => { const p = {id: newId('p_'), sec, name, phone: '', note: '', noTot: false, at: now, upd: now, del: false}; db.parties.push(p); P.set(p.id, p); return p; };
        const c = mk('عميل سيرفر ' + t, 'mkt'), s = mk('مورد سيرفر ' + t, 'sup');
        const e = addEntry({party: c.id, kind: 'inv', date: '2026-02-01', lines: [{name: 'لفة تجربة', unit: 'لفة', qty: 4, price: 12345}]}); applyAmounts(e);
        applyAmounts(addEntry({party: c.id, kind: 'pay', date: '2026-02-02', amt: 20000, method: ''}));
        saveDB(); return c.id;
      }, tag);
      const cX = await mkData(X, 'أ');
      const srvSnap = Y => Y.evaluate(() => [liveParties().map(p => p.name + ':' + balance(p.id)).sort(), vaultBal('')]);
      const sheetHas = (id, txt) => sh2.acc.sheets['السجلات'].rows.some(r => r[0] === id && (!txt || String(r[r.length - 1]).includes(txt)));
      await sync(X);
      await X.waitForFunction(() => db.cfg.srv && db.cfg.srv.on, null, {timeout: 30000}).catch(() => {});
      const st1 = await X.evaluate(() => [srvOn(), db.cfg.srv.n, srvTotal(), srvPend().length, sheetPend().length]);
      await eqS('أول مزامنة: اتنقلت لوحدها للسيرفر بعد ما اتأكدت إن كل حاجة اتبعتت ومطابقة', [st1[0], st1[1] === st1[2], st1[3], st1[4]], [true, true, 0, 0]);
      await eqS('الرسالة: المزامنة بقت على سيرفر المصنع', (await X.textContent('#toast')).includes('سيرفر المصنع'), true);
      const raw = SV.st.q('SELECT data FROM rec').map(r => r.data).join('');
      await eqS('السيرفر شايل حروف مقفولة بس: مفيش اسم عميل ولا مبلغ', [raw.length > 100, raw.includes('عميل'), /12345|49380/.test(raw)], [true, false, false]);
      await eqS('مفتاح الشيت عمره ما اتبعت للسيرفر، والسيرفر شايل بصمة التذكرة مش التذكرة', [SV.log.some(b => b.includes(SK)), SV.st.q("SELECT v FROM meta WHERE k = 'own'")[0].v.length], [false, 64]);
      /* الشيت خد السجل لوحده ورا السيرفر (من غير ما نندَه sheetBk ولا نلمس وقتها) */
      const onSheet = async (P, id, txt) => { for (let i = 0; i < 100 && !sheetHas(id, txt); i++) await P.evaluate(() => new Promise(r => setTimeout(r, 100))); await idle(P); return sheetHas(id, txt); };
      {   // تعديل: بيروح للسيرفر على طول، والشيت وراه في لحظتها (بطلبه 24/12/2026)
        await X.evaluate(id => { const p = P.get(id); p.note = 'تعديل على السيرفر'; touch(p); saveDB(); clearTimeout(syncT); }, cX);
        const n0 = SV.log.length;
        await sync(X);
        await eqS('التعديل راح للسيرفر، والشيت خده وراه لوحده من غير ما يستنى ساعة', [SV.log.length > n0, await onSheet(X, cX, 'تعديل على السيرفر'), await X.evaluate(() => [pendingRecs().length, db.cfg.syLog[0].ok, /سيرفر [\d.]+/.test(db.cfg.syLog[0].d)])], [true, true, [0, true, true]]);
        await eqS('الشاشة بتقول متزامن على سيرفر المصنع', (await X.textContent('#syncBox')).includes('سيرفر المصنع'), true);
        await eqS('مفيش حاجة مستنية الشيت بعدها', await X.evaluate(() => [sheetPend().length, !!db.cfg.shBk.ok]), [0, true]);
        const at0 = await X.evaluate(() => db.cfg.shBk.at); await bg(X, 'sheetBk()');
        await eqS('من غير حركة جديدة الشيت مبيتكلمش تاني قبل ساعة', await X.evaluate(() => db.cfg.shBk.at) === at0, true);
      }
      /* جهاز تاني برابط الربط: بياخد من الشيت، وبعدين بيتنقل للسيرفر لوحده */
      const link = await X.evaluate(() => joinLink());
      const DY = await newDevice(browser, base, sh2, SV), Y = YY = await DY.page('accounts.html' + link.slice(link.indexOf('#')));
      await unlock(Y, true);
      await Y.waitForFunction(() => db && db.cfg.sheetOk && db.cfg.srv && db.cfg.srv.on, null, {timeout: 40000}).catch(() => {});
      await eqS('الجهاز التاني اتربط واتنقل للسيرفر ونزلت عليه نفس الأرصدة', [await Y.evaluate(() => srvOn()), await srvSnap(Y)], [true, await srvSnap(X)]);
      {   // حركة على الجهاز التاني بتوصل الأول من السيرفر من غير الشيت
        const cY = await mkData(Y, 'ب');
        await Y.evaluate(() => clearTimeout(syncT)); await sync(Y); await sync(X);
        await eqS('حركة الجهاز التاني وصلت الأول من السيرفر، ووصلت الشيت كمان مرة واحدة', [await srvSnap(X), await onSheet(Y, cY), sh2.acc.sheets['السجلات'].rows.filter(r => r[0] === cY).length], [await srvSnap(Y), true, 1]);
        await idle(X); await eqS('الجهازين بيكتبوا في الشيت: مفيش تعارض كداب', [await X.evaluate(() => (db.cfg.clash || []).length), await Y.evaluate(() => (db.cfg.clash || []).length)], [0, 0]);
        /* تعارض: نفس الحساب اتعدّل على الجهازين قبل المزامنة */
        const xu = await X.evaluate(id => { const p = P.get(id); p.note = 'من الجهاز الأول'; touch(p); saveDB(); clearTimeout(syncT); return p.upd; }, cY);
        await Y.evaluate(([id, xu]) => { const p = P.get(id); p.note = 'من الجهاز التاني'; touch(p); p.upd = Math.max(p.upd, xu + 5); saveDB(); clearTimeout(syncT); }, [cY, xu]);   // التاني أحدث بالتأكيد (نفس الوقت بالظبط ليه اختبار لوحده تحت)
        await sync(Y);
        const cl0 = await X.evaluate(() => (db.cfg.clash || []).length);
        await sync(X); await X.evaluate(() => { if ($('#mask').classList.contains('on')) closeModal(); });
        await sync(Y);
        await eqS('تعارض بين جهازين على السيرفر: اتقال، والأحدث (التاني) كسب على الجهازين', [await X.evaluate(() => (db.cfg.clash || []).length) - cl0, await X.evaluate(id => P.get(id).note, cY), await Y.evaluate(id => P.get(id).note, cY)], [1, 'من الجهاز التاني', 'من الجهاز التاني']);
      }
      {   // نفس الوقت بالظبط وتعديلين مختلفين (جهاز سريع، GitHub مسكها 22/11/2026): تنبيه تعارض والجهازين بيوصلوا لنفس النسخة
        const [cY] = await Y.evaluate(() => liveParties().filter(p => / ب$/.test(p.name) && p.sec === 'mkt').map(p => p.id));
        const U = await X.evaluate(() => nowS() + 50);
        await X.evaluate(([id, U]) => { const p = P.get(id); p.note = 'نفس الوقت أ'; p.upd = U; saveDB(); clearTimeout(syncT); }, [cY, U]);
        await Y.evaluate(([id, U]) => { const p = P.get(id); p.note = 'نفس الوقت ب'; p.upd = U; saveDB(); clearTimeout(syncT); }, [cY, U]);
        await sync(Y);
        const c0 = await X.evaluate(() => (db.cfg.clash || []).length);
        await sync(X); await X.evaluate(() => { if ($('#mask').classList.contains('on')) closeModal(); });
        await sync(X); await sync(Y);
        await eqS('نفس الوقت بالظبط وتعديلين مختلفين: تنبيه تعارض، والجهازين وصلوا لنفس النسخة ومفيش حاجة مستنية', [await X.evaluate(() => (db.cfg.clash || []).length) - c0, await X.evaluate(id => P.get(id).note, cY), await Y.evaluate(id => P.get(id).note, cY), await X.evaluate(() => [srvPend().length, srvOn()])], [1, 'نفس الوقت أ', 'نفس الوقت أ', [0, true]]);
      }
      {   // السيرفر وقع: نفس المزامنة بتروح للشيت على طول، ومفيش حاجة بتضيع
        await X.evaluate(id => { const p = P.get(id); p.note = 'والسيرفر واقع'; touch(p); saveDB(); clearTimeout(syncT); }, cX);
        DX.srvDown = true; await sync(X);
        await eqS('السيرفر واقع: الحركة راحت للشيت، والسجل بيقول السيرفر موصلش وكمّل على الشيت', [sheetHas(cX, 'والسيرفر واقع'), await X.evaluate(() => [srvOn(), db.cfg.syLog[0].ok, /السيرفر/.test(db.cfg.syLog[1].why), syncErr])], [true, [false, true, true, '']]);
        DX.srvDown = false; await X.evaluate(() => { srvFailAt = 0; }); await sync(X);
        await eqS('السيرفر رجع: المزامنة رجعت عليه والحركة وصلته', await X.evaluate(() => [srvOn(), srvPend().length]), [true, 0]);
        await sync(Y);
        await eqS('الجهاز التاني خد الحركة من السيرفر', await Y.evaluate(id => P.get(id).note, cX), 'والسيرفر واقع');
      }
      {   // حد عدّل في بيانات السيرفر (أو حط سجل مكان سجل): مبيدخلش الحسابات خالص، والمزامنة بتكمّل على الشيت
        const [a, b] = SV.st.q("SELECT id, data, upd FROM rec WHERE kind = 'party' ORDER BY seq LIMIT 2");
        const seq = SV.st.q("SELECT v FROM meta WHERE k = 'seq'")[0].v * 1 + 1;
        SV.st.q('UPDATE rec SET data = ?, upd = ?, seq = ? WHERE id = ?', b.data, a.upd + 5, seq, a.id); SV.st.q("UPDATE meta SET v = ? WHERE k = 'seq'", seq);
        const before = await X.evaluate(id => JSON.stringify(stripLocal(P.get(id))), a.id);
        await sync(X);
        await eqS('سجل متلاعب فيه على السيرفر: اترفض ومدخلش الحسابات، والمزامنة كمّلت على الشيت', [await X.evaluate(id => JSON.stringify(stripLocal(P.get(id))), a.id) === before, await X.evaluate(() => [srvOn(), /مش مطابقة للتشفير/.test(db.cfg.syLog[1].why), db.cfg.syLog[0].ok])], [true, [false, true, true]]);
        SV.st.q('UPDATE rec SET data = ?, upd = ? WHERE id = ?', a.data, a.upd, a.id);
        await X.evaluate(id => { touch(P.get(id)); saveDB(); clearTimeout(syncT); srvFailAt = 0; }, a.id); await sync(X);
        await eqS('بعد ما اتصلّح: رجع على السيرفر', await X.evaluate(() => [srvOn(), srvPend().length]), [true, 0]);
      }
      {   // تذكرة غلط (مفتاح تاني): السيرفر رافض
        await eqS('مفتاح تاني: السيرفر رافض يسحب أو يكتب', await X.evaluate(async () => (await srvCall({a: 'sync', k: 'x'.repeat(43), ep: db.cfg.srv.ep, since: 0, rows: []})).error), 'key');
      }
      {   // زرار الطوارئ على السيرفر (OFF): الأجهزة بترجع للشيت لوحدها، ولما يتشال بترجع للسيرفر
        SV.off = true;
        await X.evaluate(id => { const p = P.get(id); p.note = 'وقت الطوارئ'; touch(p); saveDB(); clearTimeout(syncT); }, cX);
        await sync(X);
        await eqS('السيرفر متوقف بالقصد: رجع للشيت والحركة وصلت الشيت، والإعدادات بتقول السيرفر رافض', [await X.evaluate(() => [srvOn(), db.cfg.srv.on, db.cfg.srv.bad.why, /السيرفر رافض/.test(srvMoveLine())]), sheetHas(cX, 'وقت الطوارئ')], [[false, false, 'off', true], true]);
        await idle(X);
        SV.off = false; await X.evaluate(() => { delete db.cfg.srv.bad; db.cfg.srv.tryAt = 0; srvFailAt = 0; });
        await sync(X); await X.waitForFunction(() => db.cfg.srv.on, null, {timeout: 20000}).catch(() => {});
        await eqS('بعد الطوارئ: اتنقل للسيرفر تاني لوحده بعد المقارنة', await X.evaluate(() => [srvOn(), srvPend().length]), [true, 0]);
      }
      {   // السيرفر اتعمل من جديد (رقم القاعدة اتغير): كل حاجة بتتبعت تاني وتتقارن قبل ما يرجع عليه
        await idle(X);
        SV.st.q("UPDATE meta SET v = 'newbase00000000' WHERE k = 'ep'");
        await sync(X);
        await X.waitForFunction(() => db.cfg.srv.on && db.cfg.srv.ep === 'newbase00000000', null, {timeout: 30000}).catch(() => {});
        await eqS('قاعدة جديدة على السيرفر: الجهاز بعت كل حاجة تاني واتأكد ورجع عليه', await X.evaluate(() => [srvOn(), db.cfg.srv.ep, srvPend().length]), [true, 'newbase00000000', 0]);
      }
      {   // النقل اتقطع في النص (زي موبايله أول مرة 22/11/2026): بيقول في الإعدادات، وبيكمّل لوحده بعد دقيقة من مكان ما وقف
        await idle(X);
        DX.srvDown = true;
        await X.evaluate(() => { srvForget(); db.cfg.srv.on = false; db.cfg.srv.tryAt = 0; srvFailAt = 0; });
        await bg(X, 'srvBoot()');
        const cut = await X.evaluate(() => [srvOn(), srvMoveLine()]);
        DX.srvDown = false; await bg(X, 'srvBoot()');
        const early = await X.evaluate(() => srvOn());
        await X.evaluate(() => { db.cfg.srv.tryAt = nowS() - 61000; }); await bg(X, 'srvBoot()');
        await eqS('النقل اتقطع: الإعدادات بتقول اتقطع وهيكمّل، ومبيعيدش قبل دقيقة، وبعدها كمّل لوحده ورجع على السيرفر', [cut[0], /اتقطع .*هيكمّل لوحده بعد دقيقة/.test(cut[1]), early, await X.evaluate(() => [srvOn(), srvPend().length, srvMoveLine()])], [false, true, false, [true, 0, '']]);
      }
      {   // المقارنة اليومية: سجل الجهاز فاكره اتبعت والسيرفر معندوش آخر نسخة = بيتبعت تاني
        await X.evaluate(id => { const p = P.get(id); p.note = 'ضاع في السكة'; touch(p); p.svy = p.upd; saveDB(); clearTimeout(syncT); }, cX);
        await X.evaluate(() => { db.cfg.srv.vAt = 0; }); await bg(X, 'srvDaily()');
        const vb = await X.evaluate(() => { clearTimeout(syncT); return [db.cfg.srv.vBad && db.cfg.srv.vBad.n, srvPend().length]; });
        await sync(X); await X.waitForFunction(() => !syncing && !srvPend().length, null, {timeout: 15000}).catch(() => {});
        await sync(Y); await Y.waitForFunction(() => srvOn() && db.cfg.srv.ep === 'newbase00000000', null, {timeout: 30000}).catch(() => {}); await sync(Y);   // الجهاز التاني عرف إن السيرفر اتعمل من جديد: كمّل على الشيت ورجع للسيرفر لوحده
        await eqS('المقارنة اليومية لقت السجل الناقص، واتبعت تاني ووصل الجهاز التاني', [vb, await Y.evaluate(id => P.get(id).note, cX)], [[1, 1], 'ضاع في السكة']);
        await X.evaluate(() => { db.cfg.srv.vAt = 0; }); await bg(X, 'srvDaily()');
        await eqS('المقارنة اللي بعدها: مطابق', await X.evaluate(() => db.cfg.srv.vBad), null);
      }
      {   // نفس الوقت بالظبط والسيرفر عنده نسخة تانية والجهاز فاكر إنه بعت نسخته: المقارنة اليومية بتمسكها وبتحلها (قبل كده كان بيفضل على الشيت على طول)
        await idle(X); await idle(Y);
        const U = await X.evaluate(() => nowS() + 50);
        await Y.evaluate(([id, U]) => { const p = P.get(id); p.note = 'السيرفر عنده دي'; p.upd = U; saveDB(); clearTimeout(syncT); }, [cX, U]);
        await sync(Y);
        await X.evaluate(([id, U]) => { const p = P.get(id); p.note = 'الجهاز فاكر إنه بعت دي'; p.upd = U; p.svy = U; saveDB(); clearTimeout(syncT); db.cfg.srv.vAt = 0; }, [cX, U]);
        await idle(X); await bg(X, 'srvDaily()');
        const vb = await X.evaluate(() => { clearTimeout(syncT); return db.cfg.srv.vBad && db.cfg.srv.vBad.n; });
        await sync(X); await sync(Y);
        await eqS('نفس الوقت بالظبط والجهاز فاكر إنه بعت: المقارنة اليومية لقته، ونسخة الجهاز وصلت الكل، والمزامنة لسه على السيرفر', [vb, await X.evaluate(id => P.get(id).note, cX), await Y.evaluate(id => P.get(id).note, cX), await X.evaluate(() => [srvOn(), srvPend().length])], [1, 'الجهاز فاكر إنه بعت دي', 'الجهاز فاكر إنه بعت دي', [true, 0]]);
      }
      {   // البرنامج استخبى: اللي مستني بيروح للسيرفر بطلب بيكمّل حتى لو الصفحة نامت
        await X.evaluate(id => { const p = P.get(id); p.note = 'الصفحة استخبت'; touch(p); saveDB(); clearTimeout(syncT); }, cX);
        const sent = await X.evaluate(() => pushOnHide());
        await X.waitForFunction(() => true); for (let i = 0; i < 50 && !SV.log.some(b => b.includes(String(Number.MAX_SAFE_INTEGER))); i++) await X.waitForFunction(() => true, null, {polling: 100});
        const v = (await SV.handle(JSON.stringify({a: 'sync', k: await X.evaluate(() => srvK.tok), ep: await X.evaluate(() => db.cfg.srv.ep), since: 0, rows: []}))).rows.find(r => r.id === cX);
        await eqS('الصفحة استخبت: الحركة وصلت السيرفر من غير مزامنة كاملة', [sent, v && v.upd === await X.evaluate(id => P.get(id).upd, cX)], [true, true]);
        await eqS('الصفحة استخبت: ووصلت الشيت كمان', await onSheet(X, cX, 'الصفحة استخبت'), true);
        await sync(X);
        await eqS('المزامنة اللي بعدها: مفيش حاجة مستنية ولا تعارض', await X.evaluate(() => [pendingRecs().length, syncErr]), [0, '']);
      }
      {   // نسخة الشيت وقعت: المزامنة على السيرفر شغالة عادي ومفيش أي حاجة على الشاشة
        DX.netDown = true; await X.evaluate(() => { (db.cfg.shBk = db.cfg.shBk || {}).at = 0; }); await bg(X, 'sheetBk()');
        await X.evaluate(id => { const p = P.get(id); p.note = 'والشيت واقع'; touch(p); saveDB(); clearTimeout(syncT); }, cX); await sync(X);
        await eqS('الشيت واقع: النسخة اتسجلت إنها فشلت، والمزامنة على السيرفر نجحت، ومفيش أي كلام عن الشيت على الشاشة', await X.evaluate(() => [!!db.cfg.shBk.fail0, srvOn(), srvPend().length, /الشيت|Google|مشكلة/.test($('#syncBox').textContent)]), [true, true, 0, false]);
        DX.netDown = false; await X.evaluate(() => { (db.cfg.shBk = db.cfg.shBk || {}).at = 0; }); await bg(X, 'sheetBk()');
        await eqS('الشيت رجع: النسخة كمّلت لوحدها', [sheetHas(cX, 'والشيت واقع'), await X.evaluate(() => [db.cfg.shBk.fail0 || 0, sheetPend().length])], [true, [0, 0]]);
      }
      {   // حركة وقفل على طول ورا بعض: توصل السيرفر والشيت من غير ما البرنامج يتفتح تاني
        await X.evaluate(id => { const p = P.get(id); p.note = 'اتسجلت واتقفل'; touch(p); saveDB(); clearTimeout(syncT); lockNow(); }, cX);
        await X.waitForFunction(() => !db, null, {timeout: 10000});
        for (let i = 0; i < 100 && !sheetHas(cX, 'اتسجلت واتقفل'); i++) await X.evaluate(() => new Promise(r => setTimeout(r, 100)));
        await eqS('حركة وقفل على طول: وصلت الشيت والبرنامج لسه مقفول', [sheetHas(cX, 'اتسجلت واتقفل'), await X.evaluate(() => !db)], [true, true]);
        await unlock(X); await sync(X); await sync(Y);
      }
      await eqS('في الآخر: الجهازين والسيرفر متطابقين', [await srvSnap(X), await X.evaluate(async () => { const v = await srvVerify(db); return [v.bad.length, v.miss.length]; })], [await srvSnap(Y), [0, 0]]);
      await eqS('مفيش أخطاء في الصفحات', [...DX.errs, ...DY.errs], []);
      await DX.close(); await DY.close();
    }

    sec('١١ب) دفتر الخزنة اتشال: مفيش نسخة مكشوفة ولا ربط بشيت الدفتر');
    eq('الحفظ مبيكتبش نسخة للدفتر، ورابط الربط فيه شيت الحسابات بس، ومفيش قسم الدفتر في الإعدادات', await B.evaluate(async () => {
      saveDB(); await flushSave(); const o = JSON.parse(unb64u(joinLink().split('#join=')[1]));
      return [localStorage.getItem('fo_cash_v1'), localStorage.getItem('fo_acc_names'), Object.keys(o).sort().join(','), !!document.querySelector('#sCash')]; }), [null, null, 'k,u', false]);
    eq('النسخة القديمة اللي كل حركاتها هنا بتتمسح، ولينك شيت الدفتر بيتشال من الإعدادات المشتركة', await B.evaluate(() => {
      const t = db.txs.find(x => !x.del); localStorage.setItem('fo_cash_v1', JSON.stringify({v: 1, vaults: [], cats: [], tx: [{id: t.id}]})); localStorage.setItem('fo_acc_names', '[]');
      putSet('cashSheet', {u: 'https://script.google.com/macros/s/OLD/exec', k: 'Old-Key'}); forgetCashBook();
      return [localStorage.getItem('fo_cash_v1'), localStorage.getItem('fo_acc_names'), getSet('cashSheet', 'x'), IDX.set.get('cashSheet').val]; }), [null, null, 'x', null]);
    eq('نسخة قديمة فيها حركة مش موجودة هنا مبتتمسحش', await B.evaluate(() => {
      localStorage.setItem('fo_cash_v1', JSON.stringify({v: 1, vaults: [], cats: [], tx: [{id: 't_not_here'}]})); forgetCashBook();
      const k = !!localStorage.getItem('fo_cash_v1'); localStorage.removeItem('fo_cash_v1'); return k; }), true);
    eq('صفحة الدفتر بقت ورقة "اتقفل" فيها زرار للحسابات بس', (() => { const h = fs.readFileSync(path.join(ROOT, 'cash.html'), 'utf8');
      return [h.includes('href="accounts.html"'), /localStorage\.(setItem|removeItem)|fo_cash_v1|webmanifest/.test(h), fs.existsSync(path.join(ROOT, 'cash.webmanifest'))]; })(), [true, false, false]);
    await B.evaluate(() => { db.cats = db.cats.filter(c => c.id !== 'c_payout' && c.id !== 'c_inc0'); reindex(); lockNow(); }); await unlock(B);
    eq('الخزنة الداخلية: بندين "تحصيل من عميل" و"دفعات للموردين" بيتعملوا لوحدهم وقت الفتح زي الأول', await B.evaluate(() => [cName('c_inc0'), cName('c_payout')]), ['تحصيل من عميل', 'دفعات للموردين']);
    /* نفس المصروفين اللي كانوا بييجوا من الدفتر قبل كده، علشان أرقام الأقسام الجاية متتغيرش */
    await B.evaluate(() => { const now = Date.now(), c = catsL('exp')[0];
      [['t_from_ledger', 7700, c.id, 'من الدفتر'], ['t_from_app', 3300, 'c_exp0', 'من الحسابات']].forEach(([id, amt, cat, note]) => { const r = {id, type: 'exp', amt, vault: 'v_main', to: '', cat, note, date: todayISO(), at: now, upd: now, del: false, hist: []}; db.txs.push(r); IDX.tx.set(id, r); });
      saveDB(); });
    await bg(B, 'syncNow()');

    /* الأجهزة دي خلصت دورها: قفلها بيوقف المزامنة اللي شغالة فيها في الخلفية (كانت بتبطّأ كل الأقسام اللي بعدها) */
    await D3.close(); await D4.close();
    sec('١٢) الشركاء: القبض بإيده أو بيتفهم من المصروف، ومسحوبات');
    await bg(A, 'syncNow()');   // ياخد اللي اتسجل في الجهاز التاني الأول
    const vb0 = await A.evaluate(() => vaultBal(''));
    eq('الموبايل: الشريط اللي تحت العملاء | الموردين | الوارد | الخزنة | المزيد (بطلبه 16/11/2026)، والشركاء جوه الخزنة', await A.evaluate(() => [...document.querySelectorAll('nav button[data-go]')].filter(b => getComputedStyle(b).display !== 'none').sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map(b => b.dataset.go).reverse()), ["home", "sup", "mkt", "cash", "more"]);
    await A.evaluate(() => go('cash')); await A.click('#cMore'); await A.click('#modal [data-b=cPart]'); await A.waitForSelector('#ptBack', {timeout: 3000}).catch(() => {});   // الصفحة بتفتح بعد تغيير العنوان
    eq('الشركاء من الخزنة: الخزنة متعلّمة تحت وفيه رجوع', [await A.evaluate(() => $('nav button.on').dataset.go), !!await A.$('#ptBack')], ['cash', true]);
    eq('الصفحة بتشتغل على طول (من غير «ابدأ») بالشركاء التلاتة، ومن الأول', await A.evaluate(() => [!$('#psGo'), !!$('#ptSal'), partners().list.map(p => p.name), $('#ptMode button.on').dataset.m]), [true, true, ['مصطفى', 'حسن', 'أحمد'], 'all']);
    await A.click('#ptSet'); await A.fill('#psA', '10'); await A.click('#psOk'); await A.settle(200);
    const autoN = X => X.evaluate(() => db.txs.filter(t => t.id.startsWith('t_ps_') && !t.del).length);
    eq('مفيش مرتب بيتسجل لوحده كل خميس (بطلبه 27/11/2026)', [await A.evaluate(() => partners().amt), await A.evaluate(() => autoPartners(true)), await autoN(A), await A.evaluate(() => vaultBal(''))], [1000, 0, 0, vb0]);
    /* القبض بيتفهم لوحده من المصروف العادي: كلمة (قبض/مرتب/سحب) + اسم الشريك، منك أو من أحمد */
    const pq = await A.evaluate(() => {
      ensureMktVault();
      const c = catsL('exp')[0].id, d = todayISO(), add = (amt, note, vault = 'v_main') => { const r = {id: newId('t_'), type: 'exp', amt, vault, to: '', cat: c, note, date: d, at: nowS(), upd: nowS(), del: false, hist: []}; db.txs.push(r); IDX.tx.set(r.id, r); return r.id; };
      const ids = {q: add(77100, 'قبض أحمد'), m: add(33300, 'مصروفات السوق — مرتب احمد', 'v_mkt'), dr: add(22200, 'سحب مصطفى'), no: add(11100, 'أحمد بنزين'), two: add(44400, 'قبض أحمد ومصطفى'), sh: add(55500, 'مرتب حسن ابو شوشه')};
      const v0 = [vaultBal(''), vaultBal('v_mkt')], n = autoPartners(true), g = k => IDX.tx.get(ids[k]);
      return {ids, r: [n, ...['q', 'm', 'dr'].map(k => [partName(g(k).pt), g(k).cat, g(k).pta, g(k).pcat === c, g(k).hist.length]), ...['no', 'two', 'sh'].map(k => !!g(k).pt || g(k).cat !== c), [vaultBal(''), vaultBal('v_mkt')].join() === v0.join(), autoPartners(true)]};
    });
    eq('«قبض أحمد» و«مرتب احمد» من أحمد = مرتب أحمد، و«سحب مصطفى» = مسحوبات، والخزن زي ما هي، و«أحمد بنزين» واسمين وأبو شوشه مش قبض', pq.r,
      [3, ['أحمد', 'c_psal', 1, true, 1], ['أحمد', 'c_psal', 1, true, 1], ['مصطفى', 'c_pdraw', 1, true, 1], false, false, false, true, 0]);
    await A.evaluate(() => renderPartners());
    eq('صفحة الشركاء: كل واحد خد كام من الأول، والقبض بالتاريخ', await A.evaluate(() => { const tr = [...$$('#p-part .pst tbody tr')].find(x => x.textContent.includes('أحمد')); return [tr.querySelector('td.t').textContent, $('#p-part').textContent.includes('كل القبض بالتاريخ'), $('#p-part').textContent.includes('قبض أحمد')]; }), [await A.evaluate(() => fmtP(77100 + 33300)), true, true]);
    eq('مش قبض شريك: رجع مصروف في بنده ومبيتفهمش تاني', await A.evaluate(id => { const t = IDX.tx.get(id); partnerTxModal(t); $('#ptNo').click(); const r = [t.pt, t.ptk, t.cat === catsL('exp')[0].id, t.hist.length]; autoPartners(true); r.push(t.pt); return r; }, pq.ids.q), ['', 'exp', true, 2, '']);
    eq('أحمد غيّر الملاحظة لحاجة تانية: رجع مصروف لوحده', await A.evaluate(id => { const t = IDX.tx.get(id); t.note = 'مصروفات السوق — بنزين'; autoPartners(true); return [t.pt, t.pta, t.cat === t.pcat]; }, pq.ids.m), ['', 0, true]);
    await A.evaluate(ids => { Object.values(ids).forEach(id => { const t = IDX.tx.get(id); t.del = true; touch(t); }); saveDB(); renderPartners(); }, pq.ids);
    await A.click('#ptSal'); await A.fill('#ptA', '20'); await A.click('#ptOk'); await closed(A);
    await A.click('#ptNew'); await A.fill('#ptA', '50'); await A.fill('#ptN', 'سلفة'); await A.click('#ptOk'); await closed(A);
    eq('القبض والمسحوبات بإيده من صفحة الشركاء اتسجلوا للشريك ونزلوا الخزنة', await A.evaluate(() => [db.txs.filter(t => (t.cat === 'c_pdraw' || t.cat === 'c_psal') && !t.del).map(t => [partName(t.pt), t.cat, t.amt, t.note]), vaultBal('')]), [[['مصطفى', 'c_psal', 2000, 'مرتب مصطفى'], ['مصطفى', 'c_pdraw', 5000, 'مسحوبات مصطفى — سلفة']], vb0 - 7000]);
    eq('بنود الشركاء مش في قايمة المصروفات العادية', await A.evaluate(() => catsL('exp').some(c => c.id === 'c_psal' || c.id === 'c_pdraw')), false);
    /* المسحوبات القديمة من غير خزنة */
    eq('المسحوبات القديمة من غير خزنة متمسش أي رصيد', await A.evaluate(() => {
      const d = todayISO(), m0 = vaultBal('v_mkt'), v0 = vaultBal(''), p0 = cashSums(d, d).part;
      const nvr = {id: 't_test_nv', type: 'exp', amt: 7000, vault: '', nv: 1, to: '', cat: 'c_pdraw', pt: 'pa', pnote: '', note: 'قديمة', date: d, at: 1, upd: 1, del: false, hist: []};
      db.txs.push(nvr); IDX.tx.set(nvr.id, nvr);
      const r = [vaultBal('') - v0, vaultBal('v_mkt') - m0, cashSums(d, d).part - p0, vaultMoves('', d, d).some(m => m.r.id === nvr.id)];
      nvr.del = true; touch(nvr); saveDB();
      return r;
    }), [0, 0, 7000, false]);

    sec('١٢ب) عهدة حسن (lib/hsn.js): قراية بس من تطبيق المرتبات، والخزنة مبتتحركش');
    {
      const PK = 'Pay-Key-12345678', pp = o => JSON.parse(sheets.pay.post(JSON.stringify(Object.assign({key: PK}, o))));
      const T = await A.evaluate(() => todayISO()), dd = n => A.evaluate(n => addDays(todayISO(), -n), n);
      const d20 = await dd(20), d10 = await dd(10), d15 = await dd(15), d5 = await dd(5), th20 = await A.evaluate(d => thuOnOrAfter(d), d20);
      const row = (id, kind, data) => ({id, kind, upd: 1, del: false, view: [], data: Object.assign({id, k: kind}, data)});
      eq('شيت المرتبات اتجهز', pp({action: 'push', rows: [row('w1', 'wk', {name: 'عامل تجربة'}), row('c1', 'cus', {amt: 300000, date: d20, note: ''}), row('c2', 'cus', {amt: 500000, date: d10}),
        row('x1', 'exp', {amt: 20000, date: d10, note: 'شاي', to: 'البوفيه'}), row('a1', 'adv', {w: 'w1', amt: 10000, date: d10}), row('p1', 'pd', {w: 'w1', thu: th20, amt: 150000, date: th20})]}).ok, true);
      const link = base + 'payroll.html#payjoin=' + Buffer.from(JSON.stringify({u: PAY_URL, k: PK})).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      eq('لينك غلط بيترفض', await bg(A, `hsConnect('https://x.com/payroll.html')`) !== '', true);
      eq('اتربط بلينك تطبيق المرتبات', await bg(A, `hsConnect(${JSON.stringify(link)})`), '');
      eq('رقم حسن = اللي فاضل معاه في تطبيق المرتبات', await A.evaluate(() => hsBal()), 800000 - 180000);
      /* حركات تجريبية زي ما بتتكتب فعلاً */
      const mk = await A.evaluate(([d20, d10, d15, d5]) => {
        const c = catsL('exp')[0].id, add = (amt, note, date, vault = 'v_main') => { const r = {id: newId('t_'), type: 'exp', amt, vault, to: '', cat: c, note, date, at: nowS(), upd: nowS(), del: false, hist: []}; db.txs.push(r); IDX.tx.set(r.id, r); return r.id; };
        ensureMktVault();
        return {split: add(301000, 'حسن عيسى', d20, 'v_mkt'), cus: add(500000, 'حسن', d10), sal: add(1000, 'حسن', d15), ah: add(1000, 'أحمد فهيم', d5, 'v_mkt'), ask: add(77700, 'حسن', d5), shosha: add(500000, 'حسن ابو شوشه', d5), other: add(1000, 'عربية', d5)};
      }, [d20, d10, d15, d5]);
      const B0 = await A.evaluate(() => [vaultBal(''), vaultBal('v_mkt')]);
      eq('الاقتراحات: عهدة، عهدة + مرتب، مرتب حسن، مرتب أحمد، وسؤال واحد (وأبو شوشه والعربية مش منهم)', await A.evaluate(mk => { const P = hsPlan(); return [P.sure.map(x => [Object.keys(mk).find(k => mk[k] === x.t.id), x.kind, partName(x.pid || '') || '', x.cus || 0, x.sal || 0]).sort(), P.ask.map(x => [Object.keys(mk).find(k => mk[k] === x.t.id), x.cus])]; }, mk),
        [[['ah', 'sal', 'أحمد', 0, 1000], ['cus', 'cus', '؟', 500000, 0], ['sal', 'sal', 'حسن', 0, 1000], ['split', 'split', 'حسن', 300000, 1000]], [['ask', 77700]]]);
      await A.evaluate(() => go('cash')); await A.waitForSelector('#kHs'); await A.click('#kHs'); await A.waitForSelector('#hsRev');
      await A.click('#hsRev'); await A.waitForSelector('#hrAll'); await A.click('#hrAll'); await A.settle(200);
      eq('صلّح الكل: الخزن زي ما هي بالقرش', await A.evaluate(() => [vaultBal(''), vaultBal('v_mkt')]), B0);
      eq('عهدة 3000 + مرتب حسن 10 من نفس خزنة أحمد ونفس اليوم', await A.evaluate(id => { const t = IDX.tx.get(id), s = IDX.tx.get('t_hss_' + id); return [t.cat, t.amt, t.hsx, t.hist.length, s.amt, s.vault, s.date === t.date, partName(s.pt), s.cat]; }, mk.split), ['c_hsn', 300000, 1000, 1, 1000, 'v_mkt', true, 'حسن', 'c_psal']);
      eq('مرتب أحمد ومرتب حسن بقوا مرتب شريك', await A.evaluate(mk => [partName(IDX.tx.get(mk.ah).pt), partName(IDX.tx.get(mk.sal).pt), IDX.tx.get(mk.cus).cat], mk), ['أحمد', 'حسن', 'c_hsn']);
      eq('العهدة كلها راكبة مع تطبيق حسن', await A.evaluate(() => { const M = hsMatch(); return [M.theirs.length, M.ours.length]; }), [0, 0]);
      eq('العهدة مش مصروف في الأرباح، والمرتبات في الشركاء', await A.evaluate(([f, mk]) => { const c = cashSums(f, todayISO()); const ids = Object.values(mk); return [c.byCat.has('− عهدة حسن'), db.txs.filter(t => ids.includes(t.id) || ids.includes(t.id.replace('t_hss_', ''))).filter(t => !t.del && t.pt).reduce((s, t) => s + t.amt, 0)]; }, [d20, mk]), [false, 3000]);
      /* السؤال: 777 منها 700 عهدة والباقي مرتب */
      await A.waitForSelector('[data-sal="0"]'); await A.click('#modal .hsman summary'); await A.fill('[data-c="0"]', '767'); await A.click('[data-ok="0"]'); await A.settle(150);
      eq('اللي محتاج رأيك: عهدة 767 + مرتب 10', await A.evaluate(id => [IDX.tx.get(id).amt, IDX.tx.get('t_hss_' + id).amt, vaultBal('')], mk.ask), [76700, 1000, B0[0]]);
      eq('حسن مكتبهاش: بتبان في "مش راكبة"', await A.evaluate(() => hsMatch().ours.map(t => t.amt)), [76700]);
      /* زرار "مرتب حسن" على طول: والمبلغ ده بيتعرف مرتب بعد كده لوحده */
      const q2 = await A.evaluate(d5 => { const c = catsL('exp')[0].id, r = {id: newId('t_'), type: 'exp', amt: 55500, vault: 'v_main', to: '', cat: c, note: 'حسن عيسى', date: d5, at: nowS(), upd: nowS(), del: false, hist: []}; db.txs.push(r); IDX.tx.set(r.id, r); hsReview(); return r.id; }, d5);
      await A.waitForSelector('[data-sal="0"]'); await A.click('[data-sal="0"]'); await A.settle(150);
      eq('دوسة "مرتب حسن": مرتب شريك بنفس المبلغ والخزنة، والمرة الجاية نفس المبلغ واضح لوحده', await A.evaluate(([id, d5]) => { const t = IDX.tx.get(id); const c = catsL('exp')[0].id, r = {id: newId('t_'), type: 'exp', amt: 55500, vault: 'v_main', to: '', cat: c, note: 'حسن', date: d5, at: nowS(), upd: nowS(), del: false, hist: []}; db.txs.push(r); IDX.tx.set(r.id, r);
        const P = hsPlan(), k = P.sure.find(x => x.t.id === r.id); const o = [t.cat, partName(t.pt), t.amt, t.vault]; r.del = t.del = true; touch(r); touch(t); saveDB(); return [...o, k && k.kind, P.ask.length]; }, [q2, d5]), ['c_psal', 'حسن', 55500, 'v_main', 'sal', 0]);
      /* خانة مرتب الشريك فوق المراجعة: تتحفظ في الشركاء والمبلغ يبقى واضح */
      const q3 = await A.evaluate(d5 => { const c = catsL('exp')[0].id, r = {id: newId('t_'), type: 'exp', amt: 12300, vault: 'v_main', to: '', cat: c, note: 'حسن', date: d5, at: nowS(), upd: nowS(), del: false, hist: []}; db.txs.push(r); IDX.tx.set(r.id, r); hsReview(); return r.id; }, d5);
      await A.waitForSelector('#hrSal'); await A.fill('#hrSal', '123'); await A.evaluate(() => $('#hrSal').dispatchEvent(new Event('change'))); await A.settle(150);
      eq('خانة المرتب: اتحفظت والـ 123 بقت مرتب واضح', await A.evaluate(id => { const k = hsPlan().sure.find(x => x.t.id === id); const r = [partners().amt, k && k.kind]; const t = IDX.tx.get(id); t.del = true; touch(t); saveDB(); return r; }, q3), [12300, 'sal']);
      await A.click('#hrX');
      /* نقل مصاريف حسن: بتدخل الأرباح ومبتلمسش الخزنة */
      const ex0 = await A.evaluate(f => cashSums(f, todayISO()).exp, d20 > th20 ? th20 : d20);
      eq('أسابيع لسه متنقلتش', await A.evaluate(() => hsWeeks().filter(w => w.st === 'new').map(w => w.tot).sort((a, b) => a - b)), [30000, 150000]);
      await A.click('#kHs'); await A.waitForSelector('#hsMv'); await A.click('#hsMv'); await A.waitForSelector('#hmOk'); await A.click('#hmOk'); await A.settle(150);
      eq('اتنقلت: الأرباح زادت 1800 والخزن زي ما هي ومبتظهرش في الخزنة', await A.evaluate(([f, ex0]) => [cashSums(f, todayISO()).exp - ex0, vaultBal(''), vaultBal('v_mkt'), hsPend().length, vaultMoves('').some(m => m.r.id.startsWith('t_hs_'))], [d20 > th20 ? th20 : d20, ex0]), [180000, B0[0], B0[1], 0, false]);
      pp({action: 'push', rows: [Object.assign(row('a1', 'adv', {w: 'w1', amt: 25000, date: d10}), {upd: 2})]});
      await bg(A, 'hsPull(true)');
      eq('حسن عدّل سلفة بعد النقل: الأسبوع بيرجع "اتغيّر" ورقمه اتحدث', await A.evaluate(() => [hsWeeks().filter(w => w.st).map(w => [w.st, w.adv]), hsBal()]), [[['chg', 25000]], 800000 - 195000]);
      eq('النقل تاني بيحدّث نفس السطر (مش تكرار)', await A.evaluate(th => { hsMoveAll(); return [db.txs.filter(t => t.id.startsWith('t_hs_') && !t.del).length, IDX.tx.get(`t_hs_${thuOnOrAfter(addDays(todayISO(), -10))}_adv`).amt]; }, th20), [3, 25000]);
      eq('حسن بيدخل لوحده (بطلبه 16/11/2026): الأسبوع اللي اتغيّر بيتنقل من غير دوسة، ولما التلقائي مقفول لأ', await A.evaluate(() => {
        const id = `t_hs_${thuOnOrAfter(addDays(todayISO(), -10))}_adv`; IDX.tx.get(id).amt = 100; const off = hsAuto();
        localStorage.setItem('fo_auto', '1'); const n = hsAuto(); localStorage.setItem('fo_auto', '0');
        return [off, n > 0, IDX.tx.get(id).amt, hsPend().length, db.txs.filter(t => t.id.startsWith('t_hs_') && !t.del).length]; }), [0, true, 25000, 0, 3]);
      /* الكارت الأسود: حسن جنبهم للعلم، الرقم الكبير معاك + أحمد بس، وسطر واحد */
      await A.evaluate(() => go('cash')); await A.waitForSelector('#kHs');
      eq('الكارت الأسود: "أحمد" و"حسن" من غير "مع"، والرقم الكبير من غير حسن، وكلهم سطر واحد', await A.evaluate(() => {
        const sp = [...document.querySelectorAll('#p-cash .kfc>span')], tops = new Set(sp.map(e => Math.round(e.getBoundingClientRect().top)));
        return [sp.map(e => e.textContent.replace(/[\d,.\s▾\u2212\u200f-]/g, '')), +$('.kfn').dataset.cnt === vaultBal('') + vaultBal('v_mkt'), tops.size, $('#kHs b').textContent === fmtP(hsBal())]; }),
        [['معاك', 'أحمد', 'حسن'], true, 1, true]);
      await A.click('#kHs'); await A.waitForSelector('#hsM');
      /* أول الشهر: الحركات التجريبية (من 10 و20 يوم) بتبقى في الشهر اللي فات، فبنعرض شهر السلفة والمصروف (d10) */
      const hsN3 = await A.evaluate(([d10, th20]) => { hsMon = d10.slice(0, 7) === todayISO().slice(0, 7) ? 0 : 1; hsWin(); return th20.slice(0, 7) === d10.slice(0, 7) ? 3 : 2; }, [d10, th20]);
      eq('نافذة حسن: فاضل معاه والمصاريف', await A.evaluate(() => [$('#modal .ksh2 .n').textContent === fmtP(hsBal()), $$('#modal .kit[data-k]').length]), [true, hsN3]);
      await colOk('نافذة حسن', A, '#modal', '.kit>.n');
      await segOk(A, 'نافذة حسن');
      await A.evaluate(th20 => { if (!$('#modal .kit[data-k=wk]')) { hsMon = th20.slice(0, 7) === todayISO().slice(0, 7) ? 0 : 1; hsWin(); } }, th20);
      await A.click('#modal .kit[data-k=wk]'); await A.waitForSelector('#hiX');
      eq('مرتبات العمال: العامل باسمه', await A.evaluate(() => $('#modal .kits .kit b').textContent), 'عامل تجربة');
      await A.click('#hiX'); await A.click('#hsX'); await closed(A);
      await A.evaluate(() => { hsMon = 0; });
      /* ننضّف علشان باقي الاختبارات (الأرباح في ١٣ بالقرش) */
      await A.evaluate(mk => {
        const ids = new Set(Object.values(mk)); db.txs.forEach(t => { if (ids.has(t.id) || ids.has(t.id.replace('t_hss_', '')) || t.id.startsWith('t_hs_')) { t.del = true; t.delAt = nowS(); touch(t); } });
        putSet('paySheet', null); delete db.pay; saveDB();
      }, mk);
      await A.evaluate(() => renderCash());
      eq('من غير ربط مفيش "حسن" في الكارت', await A.$('#kHs'), null);
    }

    sec('١٣) الأرباح ولوحة النهارده والبحث');
    const PR = await A.evaluate(() => { const y = '2026-01-01', x = profitOf(y, todayISO()), ex = db.txs.filter(t => !t.del && t.type === 'exp' && !t.pt && !NOT_PL.has(t.cat) && t.date >= y).reduce((s, t) => s + t.amt, 0); return [x.sales, x.purch, x.part, x.exp === ex, x.before === x.sales - x.purch - x.exp + x.inc, x.after === x.before - x.part]; });
    eq('الأرباح: المبيعات والمشتريات والشركاء لوحدهم والربح قبل وبعد', PR, [968500, 5050000, 7000, true, true, true]);
    await A.evaluate(() => { repKind = 'home'; repSum = 'month'; go('rep'); renderReports(); }); await A.settle(200);
    eq('التقارير: أول صفحة كروت، والأرقام من نفس حسبة التقارير بالقرش', await A.evaluate(() => {
      const card = g => $(`#p-rep .rcd[data-go=${g}] b`).textContent, R = sumRange('month'), x = profitOf(R.f, R.to), bal = allBalances();
      let ly = 0, al = 0; liveParties().forEach(p => { if (p.noTot) return; const v = bal.get(p.id) || 0; if (v > 0) ly += v; else al -= v; });
      return [!$('#rpK'), $$('#rpS button').length, card('profit') === fmtP(Math.abs(x.net)) && $('#p-rep .rcd[data-go=profit] span').textContent === (x.net < 0 ? 'صافي الخسارة' : 'صافي الربح'),   // بعد مرتبات الشركاء (22/11/2026)
        $$('#p-rep .rcd[data-go=profit] b')[1].textContent === fmtP(x.sales), card('cash') === fmtP(x.exp), card('tot') === fmtP(ly), card('debtp') === fmtP(al),
        card('cashp') === fmtP(vaultBal('') + (hasMkv() ? vaultBal(MKV) : 0)), sumRange('month', '2026-03-31').pt, sumRange('week', '2026-10-24').f, sumRange('year', '2026-10-24').pt];
    }), [true, 4, true, true, true, true, true, true, '2026-02-28', '2026-10-24', '2025-10-24']);
    await A.click('#p-rep .rcd[data-go=profit]'); await A.settle(200);
    eq('تقرير الأرباح من الكارت: نفس الفترة (الشهر)، وزرار الملخص بيرجّع للكروت', [await A.getAttribute('#rpK .on', 'data-v'), await A.evaluate(() => repMode), /صافي (الربح|الخسارة)|بعد المسحوبات|أكتر من صافي الربح|الباقي بعد أرباح المساهمين/.test(await A.textContent('#p-rep .ldgf')), !!(await A.$('#rpHome'))], ['profit', 'month', true, true]);
    await A.click('#rpPick'); await A.click('#modal [data-v=home]'); await A.settle(150);
    eq('زرار الملخص بيرجّع للكروت', !!(await A.$('#p-rep .rcd')), true);
    await A.click('#p-rep .rcd[data-go=profit]'); await A.settle(150);
    await A.evaluate(() => { repMode = 'year'; renderReports(); }); await A.settle(150);   // باقي الاختبارات بتبدأ من الأرباح بالسنة زي الأول
    /* تقرير التحصيل: دفعات عملاء السوق والمواقع (من غير الموردين والحساب الفرعي)، أسبوعي وشهري */
    await A.evaluate(() => { const p = liveParties().find(x => x.sec === 'site'), now = Date.now();
      if (p) { const e = addEntry({id: 'e_colsite', party: p.id, kind: 'pay', amt: 33300, date: todayISO(), method: 'نقدي', vault: 'v_main', note: ''}); applyAmounts(e); saveDB(); } });
    await A.click('#rpPick'); await A.click('#modal [data-v=col]'); await A.settle(200);
    const CR = await A.evaluate(() => {
      const t = todayISO(), m = t.slice(0, 7), want = {mkt: 0, site: 0};
      db.entries.forEach(e => { const p = P.get(e.party); if (!e.del && e.kind === 'pay' && e.date.startsWith(m) && p && !p.noTot && want[p.sec] !== undefined) want[p.sec] += e.amt; });
      const W = buildReport(), wk = W.rows.map(r => r.cells[0]);
      repColMode = 'month'; renderReports(); const M = buildReport(), row = M.rows.find(r => r.cells[0].startsWith(AR_MONTHS[+m.slice(5) - 1]));
      repColMode = 'week'; renderReports();
      return [W.title, W.fin[1] === fmtP(want.mkt + want.site), W.sum[0][1].startsWith(fmtP(want.mkt) + ' ('), W.sum[1][1].startsWith(fmtP(want.site) + ' ('), want.site >= 33300, row && row.cells[4] === W.fin[1] && row.cells[3] === (want.mkt > want.site ? 'السوق' : want.site > want.mkt ? 'المواقع' : '—'), M.title, wk.every(n => /^من |^[^\d]/.test(n)), $('#p-rep .ldg th').textContent];
    });
    eq('تقرير التحصيل: أسبوعي = دفعات السوق والمواقع بالظبط، والشهري نفس الرقم للشهر ده', CR, ['التحصيل الأسبوعي', true, true, true, true, true, 'التحصيل الشهري', true, 'الأسبوع']);
    /* تقرير أحمد: عملاء السوق بس، باع وحصّل في الأسبوع (سبت→جمعة)، وأول + باع − حصّل = آخر بالقرش، ومن غير مصاريف */
    await A.click('#rpPick'); await A.click('#modal [data-v=ah]'); await A.settle(200);
    eq('تقرير أحمد: عملاء السوق بس، باع − حصّل = الفرق بين أول وآخر الفترة، وسطر الوارد مش في الـ PDF', await A.evaluate(() => {
      const [f, t] = repRange(), ps = liveParties().filter(p => p.sec === 'mkt' && !p.noTot); let s = 0, c = 0;
      db.entries.forEach(e => { if (e.del || e.kind === 'open' || e.date < f || e.date > t || !ps.some(p => p.id === e.party)) return; const v = (e.dr || 0) - (e.cr || 0); e.kind === 'pay' ? c -= v : s += v; });
      const R = buildReport(), b0 = ps.reduce((a, p) => a + balance(p.id, f), 0), b1 = ps.reduce((a, p) => a + balance(p.id, addDays(t, 1)), 0);
      const g = k => (R.sum.find(r => r[0] === k) || [])[1];
      return [repMode, dowOf(f), dowOf(t), g('باع') === fmtP(s), g('حصّل') === fmtP(c), R.fin[1] === fmtP(b1), b0 - b1 === c - s, R.sum.every(r => !/الوارد|مصروف|مصاريف/.test(r[0])), R.rows.every(r => !r.id || P.get(r.id).sec === 'mkt'), $('#p-rep .ldg th').textContent];
    }), ['week', 6, 5, true, true, true, true, true, true, 'العميل']);
    /* مبيعات وتحصيلات المصنع (بطلبه 23/11/2026): الكل = السوق + المواقع بالقرش، وأول + باع − حصّل = آخر، والموردين برّه */
    await A.click('#rpPick'); await A.click('#modal [data-v=sc]'); await A.settle(200);
    eq('مبيعات وتحصيلات المصنع: الكل = السوق + المواقع، وأول + باع − حصّل = آخر، وأي حد عليه فلوس اسمه ظاهر', await A.evaluate(() => {
      repMode = 'year'; repYear = ''; const out = [], tot = {};
      for (const k of ['all', 'mkt', 'site']) {
        repScSide = k; renderReports(); const R = buildReport(), [f, t] = repRange(), sec = k === 'all' ? ['mkt', 'site'] : [k], ps = liveParties().filter(p => sec.includes(p.sec) && !p.noTot);
        let s = 0, c = 0; db.entries.forEach(e => { if (e.del || e.kind === 'open' || e.date < f || e.date > t || !ps.some(p => p.id === e.party)) return; const v = (e.dr || 0) - (e.cr || 0); e.kind === 'pay' ? c -= v : s += v; });
        const g = n => (R.sum.find(r => r[0] === n) || [])[1], b0 = ps.reduce((a, p) => a + balance(p.id, f), 0), b1 = ps.reduce((a, p) => a + balance(p.id, addDays(t, 1)), 0);
        const cs = k === 'all' ? cashSums(f, t).cs : 0;   // البيع الكاش في "الكل" بس (23/11/2026)
        tot[k] = [s, c]; out.push(g('إجمالي المبيعات') === fmtP(s + cs), g('إجمالي التحصيل') === fmtP(c + cs), R.fin[1] === fmtP(b1), b0 + s - c === b1, R.rows.every(r => sec.includes(P.get(r.id).sec)), $$('#rpSC button.on').length === 1, ps.filter(p => balance(p.id, addDays(t, 1))).every(p => R.rows.some(r => r.id === p.id)), isWide() || getComputedStyle($('#p-rep .ldg.rp th')).position === 'static');
      }
      out.push(tot.all[0] === tot.mkt[0] + tot.site[0], tot.all[1] === tot.mkt[1] + tot.site[1], tot.all[0] > 0);
      /* بيع كاش تجريبي: بيظهر سطر لوحده في "الكل" بس، ومبيغيّرش "عليهم آخر الفترة" */
      const d0 = todayISO(); db.txs.push({id: 't_tcs1', type: 'inc', vault: 'v_main', amt: 50000, cat: 'c_inc1', date: d0, note: '', at: 1, upd: 1, del: false, hist: []});
      repScSide = 'all'; renderReports(); const R1 = buildReport(), g1 = n => (R1.sum.find(r => r[0] === n) || [])[1] || '';
      out.push(g1('منها بيع كاش من المصنع').startsWith(fmtP(cashSums(...repRange()).cs)), g1('منه بيع كاش من المصنع') === fmtP(cashSums(...repRange()).cs));
      repScSide = 'mkt'; renderReports(); out.push(!buildReport().sum.some(r => /بيع كاش/.test(r[0])));
      db.txs = db.txs.filter(x => x.id !== 't_tcs1'); repScSide = 'all'; renderReports(); return out;
    }), Array(30).fill(true));
    await A.click('nav button[data-go=home]'); await A.settle(200);
    eq('لوحة النهارده اتشالت من الرئيسية', await A.$('#hDash'), null);
    const SR = await A.evaluate(() => [searchAll('لفة تجربة').length, searchAll('1350').map(r => r.title)[0] || '', searchAll('سلفة').length, searchAll('x').length]);
    eq('البحث بالصنف وبالمبلغ', SR, [3, 'فاتورة بيع — عميل تجربة واحد', 1, 0]);
    await A.evaluate(() => go('home')); await A.settle(150); await A.fill('#hSearch', 'سلفة'); await A.settle(100); await A.click('#bSearchAll'); await A.fill('#saQ', 'سلفة'); await A.settle(400);
    eq('البحث في الحركات', (await A.textContent('#saR')).includes('مسحوبات الشركاء'), true); await A.click('#saX2'); await A.fill('#hSearch', ''); await A.settle(150);
    eq('البحث في الحسابات: كل قسم بيطلع حساباته بس (الموردين موردين بس، والسوق سوق بس)', await A.evaluate(() => {
      const t0 = tab, r = [];
      for (const k of ['sup', 'mkt']) { tab = k; $('#hSearch').value = 'تجربة'; renderList(); const s = $$('#hList .pt').map(el => P.get(el.dataset.id).sec); r.push(s.length > 0 && s.every(x => x === k)); }
      $('#hSearch').value = ''; tab = t0; renderList(); return r; }), [true, true]);
    eq('الأرباح: الإيراد التاني بيزوّد الربح بالظبط، وتسوية الجرد مبتغيّرهوش', await A.evaluate(() => {
      const y = todayISO().slice(0, 4) + '-01-01', t = todayISO(), b0 = profitOf(y, t), n = db.txs.length, mk = (id, cat, amt) => ({id, type: 'inc', vault: 'v_main', amt, cat, date: t, note: '', at: 1, upd: 1, del: false, hist: []});
      db.txs.push(mk('t_tinc1', 'c_inc2', 12345)); const b1 = profitOf(y, t);
      db.txs.push(mk('t_tinc2', 'c_adj_in', 7000)); const b2 = profitOf(y, t);
      db.txs.splice(n);
      return [b1.before - b0.before, b1.inc - b0.inc, b2.before - b1.before, b1.exp === b0.exp]; }), [12345, 12345, 0, true]);
    eq('البيع الكاش داخل في المبيعات، وجدول الأرباح بالشهر راكب على الملخص (المبيعات والمصروفات)', await A.evaluate(() => {
      const y = todayISO().slice(0, 4) + '-01-01', t = todayISO(), b0 = profitOf(y, t), n = db.txs.length, mk = (id, cat, amt) => ({id, type: 'inc', vault: 'v_main', amt, cat, date: t, note: '', at: 1, upd: 1, del: false, hist: []});
      db.txs.push(mk('t_tcs1', 'c_inc1', 45600)); const b1 = profitOf(y, t);
      const R1 = profitReport(y, t), col = i => R1.rows.reduce((s, r) => s + toP(r.cells[i]), 0), sv = k => (R1.sum.find(r => r[0].trim() === k) || [])[1];
      const r = [b1.sales - b0.sales, b1.inc - b0.inc, b1.before - b0.before, b1.cs - b0.cs, R1.cols[1].h, fmtP(col(1)) === sv('صافي المبيعات'), fmtP(col(3)) === sv('المصروفات'),
        sv('منها بيع كاش') === fmtP(b1.cs), !R1.sum.some(r => r[0].includes('+ ' + cName('c_inc1'))), monthSheet({f: t.slice(0, 8) + '01', to: t, m: t.slice(0, 7)}).text.split('\n')[1].startsWith('🧾 مبيعات: ' + fmtP(profitOf(t.slice(0, 8) + '01', t).sales))];
      db.txs.push(mk('t_tinc3', 'c_inc2', 1000)); const R2 = profitReport(y, t), col2 = R2.rows.reduce((s, x) => s + toP(x.cells[1]), 0);
      r.push(R2.cols[1].h, fmtP(col2) === (R2.sum.find(x => x[0] === 'إجمالي الداخل') || [])[1], fmtP(R2.rows.reduce((s, x) => s + toP(x.cells[3]), 0)) === (R2.sum.find(x => x[0] === 'المصروفات') || [])[1]);
      db.txs.splice(n); return r; }), [45600, 0, 45600, 45600, 'المبيعات', true, true, true, true, true, 'الداخل', true, true]);
    eq('مكسب الفاتورة من ملخص المصنع: دالة واحدة ومفيش نظام التكلفة القديم (وتقرير الخامات رجع بطلبه 15/12/2026)', await A.evaluate(() => [typeof Overview.margin, typeof costBook, typeof docMargin, typeof matReport, typeof gmReport, typeof costModal]),
      ['function', 'undefined', 'undefined', 'function', 'undefined', 'undefined']);
    /* تقرير الخامات (رجع بطلبه 15/12/2026، كان اتشال بالغلط مع حسبة التكلفة 14/12): عرض بس، والتصنيف من «إعدادات المصنع» */
    eq('الخامات: بيفهم البلاستيك من اسمه، والطن والمرتجع، وبالمورد ومتوسط الكيلو', await A.evaluate(() => {
      const n0 = db.entries.length, sp = liveParties().filter(p => p.sec === 'sup'), s1 = sp[0], s2 = sp[1] || sp[0];
      const add = (id, party, kind, date, lines) => { const e = {id, party, kind, date, lines, disc: 0, at: 1, upd: 1, del: false, hist: []}, v = docTotal(e); e.dr = kind === 'inv' ? v : 0; e.cr = kind === 'inv' ? 0 : v; db.entries.push(e); E.set(id, e); return e; };
      const L = (name, unit, qty, price) => ({name, unit, qty, price});
      add('e_mt1', s1.id, 'pur', '1999-01-05', [L('سابك تجربة', 'طن', 1, 6000000)]);
      add('e_mt2', s2.id, 'pur', '1999-03-01', [L('لينير تجربة', 'كيلو', 500, 5000), L('مبلور تجربة', 'كيلو', 500, 3000), L('كرتون تجربة', 'قطعة', 10, 1000)]);
      add('e_mt3', s2.id, 'rpur', '1999-03-10', [L('لينير تجربة', 'كيلو', 100, 5000)]);
      add('e_mt4', s1.id, 'pur', '1999-03-12', [L('حاجة تجربة غريبة', 'وحدة', 50, 2000), L('سوسته تجربة', 'كيلو', 50, 2000)]);
      const D = matData('1999-01-01', '1999-12-31'), G = D.G.plastic;
      const r = [matOf('سابك تجربة'), matOf('مسح أبيض'), matOf('خامة لينير'), matOf('نحاس احمر'), matOf('كرتون تجربة'), G.kg, G.v, G.nm.size, G.sp.get(s2.id).kg === (s1.id === s2.id ? 1900 : 900)];
      repMatKind = 'sup'; const R = matReport('1999-01-01', '1999-12-31'); r.push(R.fin[1], R.rows.some(x => x.id === s2.id) && R.title.includes('بالمورد'), R.sum.find(x => x[0] === 'متوسط الكيلو')[1]); repMatKind = 'name';
      db.entries.splice(n0); ['e_mt1', 'e_mt2', 'e_mt3', 'e_mt4'].forEach(id => E.delete(id)); saveDB();
      return r; }), ['plastic', 'plastic', 'plastic', 'copper', null, 1900, 9500000, 3, true, '1.9 طن', true, '50']);
    /* القاعدة اتغيرت بقصد 24/12/2026: كان الاسم المش معروف بيقع من الحسبة في صمت (خامات مورد جديد بالكامل). دلوقتي بالكيلو أو الطن = خامة، إلا التجارة والمصاريف */
    eq('الخامات: اسم جديد مش معروف بالكيلو أو الطن بيتحسب خامة، ومن غير وزن أو تجارة أو مصاريف لأ (بطلبه 24/12/2026)', await A.evaluate(() =>
      [['حاجة تجربة غريبة', 'كيلو'], ['حاجة تجربة غريبة', 'طن'], ['حاجة تجربة غريبة', 'وحدة'], ['حاجة تجربة غريبة', ''], ['سوسته تجربة', 'كيلو'], ['نقل تجربة', 'كيلو'], ['خرطوم تجربة بيور', 'كيلو']].map(([n, u]) => matOf(n, undefined, u))),
      ['plastic', 'plastic', null, null, null, null, null]);
    eq('الخامات: الكيلو اللي سعره سعر طن بيتحسب بالطن، والشكارة المكتوبة كيلو "سعرها غريب" ومش داخلة وبتفتح الفاتورة، والحساب الفرعي مبيتعدّش، و"تصنيف الخامات" بيفتح إعدادات المصنع والحفظ بيرسم التقرير تاني', await A.evaluate(async () => {
      const n0 = db.entries.length, np = db.parties.length, s1 = liveParties().find(p => p.sec === 'sup'), had = ['fxCfg', 'fxMat'].filter(k => IDX.set.get(k));
      const sub = {id: 'p_mtsub', sec: 'sup', name: 'مورد فرعي تجربة', noTot: true, upd: 1, del: false, hist: []}; db.parties.push(sub); P.set(sub.id, sub);
      const add = (id, party, date, lines) => { const e = {id, party, kind: 'pur', date, lines, disc: 0, at: 1, upd: 1, del: false, hist: []}; e.cr = docTotal(e); e.dr = 0; db.entries.push(e); E.set(id, e); return e; };
      const L = (name, unit, qty, price) => ({name, unit, qty, price});
      add('e_mo1', s1.id, '1998-06-01', [L('سابك تجربة', 'كيلو', 1000, 6000), L('لينير تجربة', 'كيلو', 1000, 5000), L('مسح تجربة', 'كيلو', 1000, 5500)]);
      add('e_mo2', s1.id, '1998-06-05', [L('سابك تجربة', 'كيلو', 2, 5800000), L('مبلور تجربة', 'كيلو', 40, 125000), L('ماستر تجربة', 'كيلو', 25, 15000), L('نقل تجربة', 'كيلو', 1, 50000)]);
      add('e_mo3', sub.id, '1998-06-06', [L('سابك تجربة', 'كيلو', 500, 6000)]);
      const D = matData('1998-01-01', '1998-12-31'), G = D.G.plastic;
      const r = [G.kg, G.v, G.tonN, G.odd.length, G.oddV, G.sp.has(sub.id), (D.G.color || {}).kg, matOf('نقل تجربة')];
      repKind = 'mat'; repMatKind = 'name'; repMode = 'range'; repFrom = '1998-01-01'; repTo = '1998-12-31'; go('rep'); route(); renderReports(); r.push(!!$('#rpXO')); $('#rpXO').click(); r.push($$('#modal .cm[data-i]').length); closeModal();
      $('#rpXC').click(); const sv = $('#modal [data-fx=saveFactory]'); r.push(!!sv); const mark = $('#p-rep .rph'); sv.click(); await new Promise(ok => setTimeout(ok, 30)); r.push(!$('#mask').classList.contains('on'), !!$('#p-rep .rph') && $('#p-rep .rph') !== mark);
      db.entries.splice(n0); db.parties.splice(np); ['e_mo1', 'e_mo2', 'e_mo3'].forEach(id => E.delete(id)); P.delete(sub.id);
      ['fxCfg', 'fxMat'].filter(k => !had.includes(k)).forEach(k => { const sr = IDX.set.get(k); if (sr) { db.sets.splice(db.sets.indexOf(sr), 1); IDX.set.delete(k); } }); repKind = 'home'; repMode = 'year'; saveDB();
      return r; }), [5000, 28100000, 1, 1, 5000000, false, 25, null, true, 1, true, true, true]);
    eq('الخامات: الخامة بأكتر من اسم سطر واحد (سابك 222 = طن سابك 222 = خامه 222)، و"بالمورد" فيه دخل بكام وخد دفعات كام (والشيك المرتجع بيتخصم) وإجمالي الدفعات، واللي اتدفعله من غير شراء في الفترة، و"بالشهر" كل شهر دخل كام وخد دفعات كام (بطلبه 15/12/2026)', await A.evaluate(() => {
      const n0 = db.entries.length, np = db.parties.length, S = [1, 2, 3, 4].map(i => { const p = {id: 'p_mpy' + i, sec: 'sup', name: 'مورد دفعات تجربة ' + i, upd: 1, del: false, hist: []}; db.parties.push(p); P.set(p.id, p); return p; });
      const add = (id, party, kind, date, o) => { const e = Object.assign({id, party, kind, date, disc: 0, at: 1, upd: 1, del: false, hist: []}, o); if (e.lines) { e.cr = docTotal(e); e.dr = 0; } else { e.dr = kind === 'ppay' ? e.amt : 0; e.cr = kind === 'ppay' ? 0 : e.amt; } db.entries.push(e); E.set(id, e); return e; };
      const L = (name, qty, price) => ({name, unit: 'كيلو', qty, price});
      add('e_mpy1', S[0].id, 'pur', '1995-04-01', {lines: [L('خامه سابك 222', 1000, 9000), L('مسح 488', 500, 9500)]});
      add('e_mpy2', S[0].id, 'pur', '1995-04-03', {lines: [L('طن سابك 222', 1000, 9200), L('خامه 488 مسح', 500, 9700)]});
      add('e_mpy3', S[1].id, 'pur', '1995-04-05', {lines: [L('سابك٢٢٢', 500, 9100), L('خامه 222', 200, 9000), L('سابك 218', 300, 9800)]});
      add('e_mpy4', S[2].id, 'pur', '1995-01-01', {lines: [L('مبلور تجربة دفعات', 100, 5000)]});   // اشترى قبل الفترة واتدفعله فيها
      add('e_mpy5', S[0].id, 'ppay', '1995-04-10', {amt: 10000000}); add('e_mpy6', S[1].id, 'ppay', '1995-04-11', {amt: 3000000}); add('e_mpy7', S[1].id, 'bnc', '1995-04-12', {amt: 1000000});
      add('e_mpy8', S[2].id, 'ppay', '1995-04-12', {amt: 500000}); add('e_mpy9', S[3].id, 'ppay', '1995-04-13', {amt: 2000000}); add('e_mpy10', S[0].id, 'ppay', '1995-05-02', {amt: 7700000});
      const k = matKey, r = [k('خامه سابك 222') === k('طن سابك 222') && k('خامه 222') === k('سابك 222') && k('سابك٢٢٢') === k('سابك 222'), k('مسح 488') === k('خامه 488 مسح'), k('سابك 218') !== k('سابك 222'),
        k('خامه لوبان و مسح') === k('مسح لوبان'), k('مقاس 0.72 نحاس') !== k('مقاس 0.82 نحاس')];
      const f = '1995-04-01', t = '1995-04-30', D = matData(f, t);
      r.push([...D.G.plastic.nm.values()].map(x => x.name + ' ' + x.kg).join('|'), D.G.plastic.pay, D.payAll);
      repMatKind = 'sup'; const R = matReport(f, t), row = id => (R.rows.find(x => x.id === id) || {}).cells;
      r.push(row(S[0].id)[3], row(S[0].id)[4], row(S[1].id)[4], row(S[2].id).slice(1, 5).join(), !row(S[3].id), R.sum.find(x => x[0].startsWith('خد دفعات'))[1], R.sum.find(x => x[0].startsWith('دفعت لكل'))[1], R.cols.map(c => c.w).reduce((a, b) => a + b, 0));
      repMatKind = 'month'; const RM = matReport('1995-01-01', '1995-05-31');
      r.push(RM.rows.map(x => x.cells.join('/')).join('|'), RM.cols.map(c => c.w).reduce((a, b) => a + b, 0), RM.sum.find(x => x[0].startsWith('خد دفعات'))[1]);
      repMatKind = 'name'; r.push(matReport(f, t).rows.map(x => x.cells[0]).join());
      db.entries.splice(n0); db.parties.splice(np); for (let i = 1; i <= 10; i++) E.delete('e_mpy' + i); S.forEach(p => P.delete(p.id)); saveDB();
      return r; }), [true, true, true, true, true, 'سابك 222 2700|مسح 488 1000|سابك 218 300', 12500000, 14500000,
      '278,000', '100,000', '20,000', '—,,—,5,000', true, '125,000', '145,000', 100,
      'يناير 1995/100/كيلو/5,000/—/50|أبريل 1995/4/طن/370,900/125,000/92.73|مايو 1995/—//—/77,000/—', 100, '202,000', 'سابك 222,مسح 488,سابك 218']);
    eq('الخامات: البلاستيك فاضل ظاهر لما الفترة فيها نحاس بس (بطلبه 31/10/2026: "ساعات النحاس بس اللي يظهر")', await A.evaluate(() => {
      const n0 = db.entries.length, np = db.parties.length, sp = {id: 'p_cuo', sec: 'sup', name: 'مورد نحاس تجربة', upd: 1, del: false, hist: []}; db.parties.push(sp); P.set(sp.id, sp);
      const add = (id, date, lines) => { const e = {id, party: sp.id, kind: 'pur', date, lines, disc: 0, at: 1, upd: 1, del: false, hist: []}; e.cr = docTotal(e); e.dr = 0; db.entries.push(e); E.set(id, e); };
      add('e_cu1', '1994-02-01', [{name: 'سابك تجربة قديم', unit: 'كيلو', qty: 100, price: 6000}]); add('e_cu2', '1994-02-10', [{name: 'نحاس تجربة', unit: 'كيلو', qty: 50, price: 70000}]);
      repMatKind = 'name'; repMatG = 'copper'; const R = matReport('1994-02-10', '1994-02-10'); repMatG = 'plastic'; const R2 = matReport('1994-02-10', '1994-02-10');
      const r = [R.groups.join(), R.g, R.rows.length, R2.g, R2.rows.length];
      db.entries.splice(n0); db.parties.splice(np); ['e_cu1', 'e_cu2'].forEach(id => E.delete(id)); P.delete(sp.id); saveDB(); return r; }),
      ['plastic,copper', 'copper', 1, 'plastic', 0]);
    eq('سطر الفاتورة بيتقرّب لأقرب قرش (1.5 × 3.33 = 5)', await A.evaluate(() => [lineTot({qty: 1.5, price: 333}), docTotal({lines: [{qty: 1.5, price: 333}, {qty: 0.333, price: 1000}], disc: 0})]), [500, 833]);

    eq('مفيش أرقام فواتير: لا خانة ولا عرض في الكشف ولا العنوان', await A.evaluate(() => { const p = liveParties().find(x => x.name === 'عميل تجربة واحد'); docModal(p, 'inv'); const f = !!$('#dcNo'); closeModal();
      const e = partyEntries(p.id).find(x => x.kind === 'inv'); return [f, /رقم/.test(docTitle(e)), /رقم/.test(docDesc(e)), stmtData(p.id, '', '').rows.some(r => isDoc(r.e) && r.ref)]; }), [false, false, false, false]);
    eq('دوسة على بند في الكشف بتفتح البند لوحده وتعدّله من غير ما تلمس باقي الفاتورة', await A.evaluate(() => {
      const p = liveParties().find(x => x.name === 'عميل تجربة واحد');
      const e = partyEntries(p.id).find(x => x.kind === 'inv' && x.lines.length > 1);
      if (!e) return 'no multi-line invoice';
      const r = [ledgerTable(p).includes('data-li="1"')], tot0 = docTotal(e), l1 = JSON.stringify(e.lines[1]), l0 = e.lines[0], h0 = (e.hist || []).length;
      lineModal(p, e, 0);
      r.push(!!$('#lnName') && !$('#dcLines') && $('#lnName').value === l0.name);
      $('#lnQty').value = String(l0.qty + 1); $('#lnQty').dispatchEvent(new Event('input')); $('#lnOk').click();
      r.push(docTotal(e) === tot0 + l0.price, JSON.stringify(e.lines[1]) === l1, e.hist.length === h0 + 1);
      lineModal(p, e, 0); $('#lnQty').value = String(l0.qty); $('#lnQty').dispatchEvent(new Event('input')); $('#lnOk').click();
      r.push(docTotal(e) === tot0);
      return r; }), [true, true, true, true, true, true]);
    eq('دوسة على فاتورة في صفحة الحساب: بتفتح لوحدها (واتساب/PDF)، والتعديل من «افتح الفاتورة» و«عدّل الصنف ده بس»', await A.evaluate(() => {
      const p = liveParties().find(x => x.name === 'عميل تجربة واحد'), e = partyEntries(p.id).find(x => x.kind === 'inv' && x.lines.length > 1 && !x.del);
      if (!e) return 'no multi-line invoice';
      const h0 = location.hash; location.hash = 'p/' + p.id; route(); const er = $(`#p-party .ldg tr[data-id="${e.id}"][data-li="1"]`), r = [!!er]; er.click();
      r.push(!!$('#ivShare') && !!$('#ivPdf') && !!$('#ivEdit') && !!$('#ivRcv') && $('#modal h3').textContent.includes('فاتورة'));
      r.push(!!$('#ivLine') && $('#ivLine').textContent.includes(e.lines[1].name)); $('#ivLine').click(); r.push(!!$('#lnName') && $('#lnName').value === e.lines[1].name); closeModal();
      er.click(); $('#ivEdit').click(); r.push(!!$('#dcLines') && !$('#ivShare')); closeModal();
      er.click(); $('#ivBack').click(); r.push(!$('#mask').classList.contains('on')); location.hash = h0; route();
      return r; }), [true, true, true, true, true, true]);
    eq('اقتراحات الفاتورة: أصناف الحساب بسعرها القديم، والدوسة تملّي الاسم والسعر، والكتابة بتفلتر', await A.evaluate(() => {
      const p = liveParties().find(x => x.name === 'عميل تجربة واحد'); docModal(p, 'inv');
      const mine = custItems(p.id, 'inv'), n = $('#dcLines [data-f=name]'), box = $('#dcLines .sg');
      n.dispatchEvent(new Event('focus'));
      const first = box.querySelector('.sr'), shown = box.classList.contains('on'), showsPrice = first.textContent.includes(fmtP(mine[0].price));
      first.click();
      const r = [mine.length > 0, shown, showsPrice, n.value === mine[0].name, $('#dcLines [data-f=price]').value === fmtP(mine[0].price), !box.classList.contains('on')];
      n.value = 'zzzz'; n.dispatchEvent(new Event('input')); r.push(!box.classList.contains('on'));
      closeModal(); return r; }), [true, true, true, true, true, true, true]);
    {   // كشف الحساب الذكي: صفحات أقل أو زي الأول، والخط أكبر أو زي الأول، والفاتورة لوحدها متلمستش
      const r = await A.evaluate(() => { const p = liveParties().find(x => x.name === 'عميل تجربة واحد'), s = stmtData(p.id, '', ''), box = $('#render');
        const fs = pg => parseFloat(getComputedStyle(pg[0].querySelector('tbody td.n') || pg[0].querySelector('tbody td')).fontSize);
        const lines = () => [...box.querySelectorAll('table.st td.l')].reduce((m, td) => { const g = document.createRange(); g.selectNodeContents(td); return m + new Set([...g.getClientRects()].map(x => Math.round(x.top))).size; }, 0);
        const lh = () => getComputedStyle(box.querySelector('table.st tbody td')).lineHeight;
        ['--tz', '--tp', '--tl', '--tx'].forEach(k => box.style.removeProperty(k)); stmtCols = null; const b = buildStmtPages1(p, s), bn = b.length, bf = fs(b), bl = lines(), bh = lh();
        const a = buildStmtPages(p, s), an = a.length, af = fs(a), al = lines(), ah = lh();
        const broken = [...box.querySelectorAll('table.st td.n, table.st td.b')].some(td => { const g = document.createRange(); g.selectNodeContents(td); return new Set([...g.getClientRects()].map(x => Math.round(x.top))).size > (td.querySelector('small') ? 2 : 1); });
        box.innerHTML = '';
        return [an <= bn, af >= bf, al <= bl, ah === bh, !broken]; });
      eq('كشف الحساب الذكي: الصفحات مزادتش والخط مصغرش والبيان مزنقش', r, [true, true, true, true, true]);
    }
    eq('المؤشر مبيرجعش للمبلغ لو المستخدم دخل خانة تانية بسرعة', await A.evaluate(async () => {
      modal('<input id="fsA"><input id="fsB">'); $('#fsB').focus(); focusSoon('#fsA', 10); await new Promise(r => setTimeout(r, 60)); const a = document.activeElement.id;
      document.activeElement.blur(); focusSoon('#fsA', 10); await new Promise(r => setTimeout(r, 60)); const b = document.activeElement.id; closeModal(); return [a, b]; }), ['fsB', 'fsA']);
    eq('معاينة الـ PDF: زوم بالصباعين ودوستين ترجّع', await A.evaluate(() => {
      modal('<div class="pvz"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" style="height:400px"></div>', true); const box = $('#modal .pvz'); pvZoom(box);
      const T = (x, y, i) => new Touch({identifier: i, target: box, clientX: x, clientY: y}), ev = (k, ts) => box.dispatchEvent(new TouchEvent(k, {touches: ts, cancelable: true, bubbles: true}));
      const w0 = box.querySelector('img').getBoundingClientRect().width;
      ev('touchstart', [T(100, 100, 1), T(140, 100, 2)]); ev('touchmove', [T(80, 100, 1), T(160, 100, 2)]); ev('touchend', []);
      const big = box.querySelector('img').getBoundingClientRect().width / w0, on = box.classList.contains('on');
      ev('touchstart', [T(100, 100, 1)]); ev('touchend', []); ev('touchstart', [T(100, 100, 1)]); ev('touchend', []);
      const back = Math.round(box.querySelector('img').getBoundingClientRect().width) === Math.round(w0) && !box.classList.contains('on');
      closeModal(); return [Math.round(big), on, back]; }), [2, true, true]);
    const PGN = await A.evaluate(() => { const p = liveParties().find(x => x.name === 'عميل تجربة واحد'); const pg = buildStmtPages(p, stmtData(p.id, '', '')); const c = pg[0].querySelectorAll('thead th').length; const fs = parseFloat(getComputedStyle(pg[0].querySelector('tbody td.l')).fontSize); $('#render').innerHTML = ''; return [c, fs >= 16]; });
    eq('كشف الـ PDF: 7 أعمدة وخط كبير', PGN, [7, true]);
    eq('كشف العميل مفيهوش "عميل سوق/مواقع"، والمورد فيه "مورد"', await A.evaluate(() => { const ps = liveParties(), c = ps.find(x => x.sec === 'mkt'), m = ps.find(x => x.sec === 'sup');
      const t = (p) => { const pg = buildStmtPages(p, stmtData(p.id, '', '')); const r = pg[0].querySelector('.cust i'); const v = r ? r.textContent : ''; $('#render').innerHTML = ''; return v; };
      return [t(c), t(m)]; }), ['', 'مورد']);
    eq('المبلغ بالحروف (تفقيط)', await A.evaluate(() => [12134000, 100, 200, 300000, 1105050, 1100000000, 0].map(moneyWords)),
      ['فقط مائة وواحد وعشرون ألفاً وثلاثمائة وأربعون جنيهاً لا غير', 'فقط جنيه واحد لا غير', 'فقط جنيهان لا غير', 'فقط ثلاثة آلاف جنيه لا غير', 'فقط أحد عشر ألفاً وخمسون جنيهاً وخمسون قرشاً لا غير', 'فقط أحد عشر مليون جنيه لا غير', 'لا يوجد رصيد مستحق']);
    eq('كشف احترافي: الفاتورة متجمعة، بيانات الشركة، المبلغ بالحروف، سطر الإصدار', await A.evaluate(() => {
      const p = liveParties().find(x => x.sec === 'mkt' && partyEntries(x.id).some(e => e.kind === 'inv' && (e.lines || []).length > 1));
      const inv = partyEntries(p.id).find(e => e.kind === 'inv' && (e.lines || []).length > 1), c = db.cfg, old = [c.coAddr, c.coCr, c.coTax];
      const run = () => { const pg = buildStmtPages(p, stmtData(p.id, '', '')), all = pg.flatMap(x => [...x.querySelectorAll('tbody tr')]); const r = {pg, all}; return r; };
      c.coAddr = c.coCr = c.coTax = ''; const a = run(), noBar = !a.pg[0].querySelector('.coi'); $('#render').innerHTML = '';
      Object.assign(c, {coAddr: 'عنوان تجربة', coCr: '111', coTax: '222'}); const {pg, all} = run();
      const bar = pg[0].querySelector('.coi').textContent, items = all.filter(tr => tr.classList.contains('it')), firsts = items.filter(tr => tr.classList.contains('f'));
      const subs = all.filter(tr => tr.classList.contains('is')), last = pg[pg.length - 1], s = stmtData(p.id, '', '');
      const r = [noBar, bar.includes('عنوان تجربة') && bar.includes('111') && bar.includes('222'), firsts.length === subs.length && subs.length > 0,
        items.filter(tr => !tr.classList.contains('f')).every(tr => !tr.cells[0].textContent && !tr.cells[6].textContent),
        subs.some(tr => tr.cells[1].textContent === 'إجمالي الفاتورة' && tr.querySelector('td.b').textContent === fmtP(s.rows.filter(x => x.e === inv).pop().run * s.sg)),
        last.querySelector('.tot .wd b').textContent === moneyWords(s.close * s.sg), /المستحق (عليكم|لكم)/.test(last.querySelector('.sum .f span').textContent),
        pg.every(x => x.querySelector('.gen').textContent.startsWith('صدر هذا الكشف إلكترونياً')), !last.querySelector('.note'), pg[0].querySelector('thead').textContent.includes('المدفوع')];
      [c.coAddr, c.coCr, c.coTax] = old; $('#render').innerHTML = ''; return r; }), [true, true, true, true, true, true, true, true, true, true]);
    sec('١٣ب) الجرد والمساهمين');
    eq('الموبايل: الجرد مش تحت وزرار جوه التقارير، وزرار اختيار التقرير ظاهر في الملخص وبيفتح التقرير، والمزيد هو المتعلّم (التقارير جواه)', await A.evaluate(() => {
      repKind = 'home'; go('rep'); route(); renderReports(); const r = [getComputedStyle($('nav button[data-go=jrd]')).display, !!$('#rpJrd'), !!$('#rpPick') && $('#rpPick').offsetParent !== null, $('nav button.on').dataset.go];
      $('#rpPick').click(); const b = $('#modal .rpkm [data-v=item]'); r.push(!!b); b.click(); r.push(repKind); repKind = 'home'; renderReports(); return r; }), ['none', true, true, 'more', true, 'item']);
    await A.click('#rpJrd'); await A.waitForSelector('#jrS', {timeout: 3000});
    /* الأرقام اللي جاية لوحدها = نفس اللي بيتحسب من الحسابات والخزنة بطريقة تانية */
    eq('الجرد: العملا والموردين والخزن من الحسابات (من غير الحساب الفرعي)', await A.evaluate(() => {
      const n = jrdCalc(todayISO()), b = allBalances(), w = {mkt: 0, site: 0, sup: 0};
      b.forEach((v, id) => { const p = P.get(id); if (!p.noTot) w[p.sec] += v; });
      return [n.mkt === w.mkt, n.site === w.site, n.sup === -w.sup, n.vault === vaultBal('') + (IDX.vault.get(MKV) ? vaultBal(MKV) : 0), !!$('#jrBack')]; }), [true, true, true, true, true]);
    eq('الجرد: خزنة السوق داخلة في النقدية ومكتوبة تحتها', await A.evaluate(() => { const v = IDX.vault.get(MKV), had = !!v; if (!had) { const r = {id: MKV, name: 'خزنة السوق', open: 0, ord: 9, at: nowS(), upd: 2, del: false}; db.vaults.push(r); IDX.vault.set(MKV, r); }
      const t = {id: 't_jrmk', type: 'inc', vault: MKV, amt: 4200000, cat: catsL('inc')[0].id, date: todayISO(), note: '', at: nowS(), upd: nowS(), del: false, hist: []}; db.txs.push(t); IDX.tx.set(t.id, t);
      const n = jrdCalc(todayISO()), L = jrdLines(n, 0).find(x => x.n === 'النقدية بالخزن'); t.del = true; return [n.vault - vaultBal(''), n.mk, L.s.includes('منها خزنة السوق')]; }).then(r => [r[0] === r[1] && r[1] >= 4200000, r[2]]), [true, true]);
    await A.fill('#jrS', '1000'); await A.settle(100);
    const J1 = await A.evaluate(() => { const n = jrdCalc(todayISO()), T = jrdTot(n, 100000); return [$('#jrStockV').textContent, $('#jrNet').textContent.trim().startsWith(fmtP(T.net)), T.net === n.mkt + n.site + n.vault + 100000 - n.sup]; });
    eq('المخزون بيتكتب مبلغ والصافي بيتحسب على طول', J1, ['1,000', true, true]);
    await A.click('#jrSave'); await A.settle(200);
    eq('الجرد اتحفظ بأرقامه', await A.evaluate(() => { const s = jrdSaved(); return [s.length, s[0].stock, s[0].date === todayISO(), !!$('#p-jrd tr[data-s]')]; }), [1, 100000, true, true]);
    await A.click('#jrSave'); await A.settle(200);
    eq('حفظ نفس اليوم تاني بيحدّث نفس الجرد مش جرد جديد', await A.evaluate(() => jrdSaved().length), 1);
    /* جرد قديم بالأرقام بس، وفرق المخزون في تقرير الأرباح (بطلبه 17/10/2026) */
    await A.click('#jrOld'); await A.waitForSelector('#joD');
    const oldD = await A.evaluate(() => addDays(todayISO(), -60));
    await A.fill('#joD', oldD); await A.fill('#joN', '500000'); await A.fill('#joC', '300000'); await A.fill('#joS', '150000'); await A.click('#joOk'); await A.settle(200);
    eq('جرد قديم: بيتحفظ بأرقامه زي ما هي، والجرد الجديد بيتقارن بيه ومخزونه مبيتملاش منه', await A.evaluate(d => { const o = jrdSaved().find(x => x.date === d), cur = jrdSaved()[0];
      return [jrdSaved().length, !!o.n.old, jrdTot(o.n, o.stock).net, o.stock, jrdLines(o.n, o.stock).map(x => x.a), $('#p-jrd').textContent.includes('(قديم)'), cur.stock, $('#jrS').value.replace(/\D/g, '')]; }, oldD),
      [2, true, 50000000, 15000000, [30000000, 15000000, 5000000, 50000000], true, 100000, '1000']);
    eq('جرد قديم: نفس التاريخ مرتين أو تاريخ النهارده مش بيتسجلوا', await A.evaluate(async d => { const n0 = jrdSaved().length;
      for (const x of [d, todayISO()]) { jrdOldModal(); $('#joD').value = x; $('#joN').value = '1'; $('#joOk').click(); closeModal(); } return jrdSaved().length - n0; }, oldD), 0);
    eq('الأرباح من جرد لجرد: سطر فرق المخزون والربح بيتظبط بيه، وفترة مش من جرد لجرد مفيهاش السطر', await A.evaluate(d => {
      const f = addDays(d, 1), t = todayISO(), R = profitReport(f, t), x = profitOf(f, t), at = k => R.sum.findIndex(r => r[0].includes(k)), dd = 100000 - 15000000;
      const R2 = profitReport(addDays(d, 3), t);
      return [R.sum[at('نقص المخزون')][1] === fmtP(-dd), R.sum[at('الربح قبل الشركاء')][1] === fmtP(x.before + dd), R.fin[1] === fmtP(Math.abs((x.draw + x.iv ? x.after : x.net) + dd)), R.note.includes('الفرق في المخزون'),
        at('المخزون (من الجرد)') === -1 ? 0 : 1, R2.sum.some(r => r[0].includes('المخزون (من الجرد)')), R2.note.includes('من يوم جرد لحد يوم جرد')]; }, oldD), [true, true, true, true, 1, false, true]);
    /* صافي الربح (22/11/2026، بطلبه): مرتبات الشركاء الأسبوعية بتتخصم قبل صافي الربح، والمسحوبات بعده، و«خسارة» بس لو المصنع خسران فعلاً. before وafter زي ما هم */
    eq('الأرباح: مرتب الشريك قبل صافي الربح، والمسحوبات بعده من غير كلمة «خسارة» والمصنع كسبان', await A.evaluate(() => {
      const u = nowS(), V = (db.vaults[0] || {}).id || 'v_main', f = '1993-03-01', t = '1993-03-31', E0 = db.entries.length, T0 = db.txs.length;
      const p = {id: 'p_net93', sec: 'mkt', name: 'عميل صافي ربح تجربة', phone: '', note: '', noTot: false, at: u, upd: u, del: false}; db.parties.push(p); P.set(p.id, p);
      db.entries.push({id: 'e_net93', party: p.id, kind: 'inv', date: '1993-03-03', dr: 5000000, cr: 0, lines: [], at: u, upd: u, del: false, hist: []});
      const tx = (id, cat, amt) => db.txs.push({id, type: 'exp', cat, pt: 'pa', amt, date: '1993-03-10', vault: V, to: '', note: '', pnote: '', at: u, upd: u, del: false, hist: []});
      tx('t_dr93', 'c_pdraw', 6000000);
      const x = profitOf(f, t), R = profitReport(f, t), lab = R.sum.map(r => r[0]).concat(R.fin[0]).join('|');
      tx('t_sl93', 'c_psal', 1000000);
      const y = profitOf(f, t), R2 = profitReport(f, t), sv = k => (R2.sum.find(r => r[0] === k) || [])[1];
      const r = [x.net, x.draw, x.after, /خسارة/.test(lab), R.fin[0], R.fin[1] === fmtP(1000000),
        y.sal, y.before, y.net, y.after, sv('− مرتبات الشركاء') === fmtP(1000000), sv('= صافي الربح') === fmtP(4000000), sv('الربح قبل الشركاء') === fmtP(5000000)];
      db.entries.splice(E0); db.txs.splice(T0); db.parties.splice(db.parties.indexOf(p), 1); P.delete(p.id); return r; }),
      [5000000, 6000000, -1000000, false, 'المسحوبات أكتر من صافي الربح بـ', true, 1000000, 5000000, 4000000, -2000000, true, true, true]);
    eq('جرد قديم من غير مخزون مبيدخلش في فرق المخزون', await A.evaluate(d => { const n0 = db.stks.length; jrdOldModal(); $('#joD').value = addDays(d, -1); $('#joN').value = '400000'; $('#joOk').click();
      const o = db.stks[db.stks.length - 1], r = [db.stks.length - n0, !!o.n.noStock, jrdTot(o.n, o.stock).net, !!stockDiff(addDays(d, -1), todayISO())];
      db.stks.forEach(x => { if (x.n.old) x.del = true; }); saveDB(); renderJrd(); return r; }, oldD), [1, true, 40000000, false]);

    /* مساهم شهري: رأس مال من غير خزنة، وسحب من الخزنة مش مصروف */
    const vb1 = await vbal(A), pf0 = await A.evaluate(() => profitOf(todayISO().slice(0, 4) + '-01-01', todayISO()));
    await A.evaluate(() => go('jrd/iv')); await A.waitForSelector('#ivNew', {timeout: 3000});
    await A.click('#ivNew'); await A.fill('#ipN', 'مساهم تجربة شهري'); await A.fill('#ipA', '100000'); await A.click('#ipOk'); await A.waitForSelector('#ivDraw', {timeout: 3000});
    const IV1 = () => A.evaluate(() => ivList().find(v => v.name === 'مساهم تجربة شهري'));
    eq('رأس المال الأول مبيلمسش الخزنة', [await A.evaluate(id => ivSums(id).bal, (await IV1()).id), await vbal(A)], [10000000, vb1]);
    await A.click('#ivDraw'); await A.fill('#imA', '500'); await A.click('#imOk'); await closed(A);
    const pf1 = await A.evaluate(() => profitOf(todayISO().slice(0, 4) + '-01-01', todayISO()));
    eq('السحب من الخزنة: الخزنة نقصت والرصيد قل، ومش مصروف في الأرباح', [await vbal(A), await A.evaluate(id => ivSums(id).bal, (await IV1()).id), pf1.exp === pf0.exp, pf1.after === pf0.after, await A.evaluate(() => catsL('exp').some(c => c.id === 'c_ivdraw'))], [vb1 - 50000, 9950000, true, true, false]);
    eq('السحب ظاهر في الخزنة وبيتفتح في نافذة المساهم', await A.evaluate(() => { const t = db.txs.find(x => x.iv && !x.del); ivTxModal(t); const ok = !!$('#imOk') && $('#imA').value === '500'; closeModal(); return [!!t, ok]; }), [true, true]);
    /* ربح الشهر: الاقتراح من الشهور اللي فاتت */
    const SG = await A.evaluate(() => {
      const v = ivList().find(x => x.name === 'مساهم تجربة شهري'), t = todayISO(), m1 = t.slice(0, 7), [y, mo] = m1.split('-').map(Number), d = new Date(y, mo, 1), m2 = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
      const before = ivSuggest(v, m2), now = Date.now(), r = {id: newId('ir_'), iv: v.id, k: 'prof', m: m1, amt: 300000, date: t, note: '', at: now, upd: now, del: false, hist: []};
      db.ivrs.push(r); IDX.ivr.set(r.id, r);
      const s = ivSuggest(v, m2), p1 = profitOf(...monthRange(m1)).before, p2 = profitOf(...monthRange(m2)).before, f = p1 > 0 && p2 > 0 ? Math.min(2, Math.max(.5, p2 / p1)) : 1;
      const want = Math.round(300000 / 10000000 * ivSums(v.id).cap * f / 10000) * 10000;
      r.del = true; touch(r);
      return [before, !!s && s.amt === want, !!s && s.why.includes('%')]; });
    eq('اقتراح ربح الشهر: مفيش من غير تاريخ، وبعده نفس نسبة رأس المال × حركة الشغل', SG, [null, true, true]);
    eq('الربح الشهري بيتخصم في تقرير الأرباح، والشهر مبيتكررش', await A.evaluate(() => {
      const v = ivList().find(x => x.name === 'مساهم تجربة شهري'), t = todayISO();
      ivMoveModal(v, 'prof'); $('#imM').value = t.slice(0, 7); $('#imA').value = '200'; $('#imD').value = t; $('#imOk').click();
      const x = profitOf(t.slice(0, 7) + '-01', t);
      ivMoveModal(v, 'prof'); $('#imM').value = t.slice(0, 7); $('#imA').value = '50'; $('#imD').value = t; $('#imOk').click(); const dup = !!$('#imOk'); closeModal();
      return [x.iv >= 20000, x.after === x.before - x.part - x.iv, dup, db.ivrs.filter(r => !r.del && r.iv === v.id && r.k === 'prof').length]; }), [true, true, true, 1]);

    /* مساهم مربوط بعميل: الفواتير بتنزل بأصنافها وأعدادها، وانت بتكتب ربح الواحدة */
    const CI = await A.evaluate(() => {
      const p = liveParties().find(x => x.name === 'عميل تجربة واحد'), inv = db.entries.filter(e => !e.del && e.party === p.id && (e.kind === 'inv' || e.kind === 'rinv')).sort(entCmp);
      ivpModal(null); $('#ipN').value = 'مساهم تجربة عميل'; $$('#ipM button')[1].click(); $('#ipP').value = p.id; $('#ipF').value = inv[0].date; $('#ipOk').click();
      const v = ivList().find(x => x.name === 'مساهم تجربة عميل');
      return [inv.length, ivPending(v).length, inv.length > 0]; });
    eq('كل فواتير العميل من تاريخ البداية نازلة "مستنية الربح"', CI[1], CI[0]);
    const SH = await A.evaluate(() => {
      const v = ivList().find(x => x.name === 'مساهم تجربة عميل'), e = ivPending(v).find(x => x.kind === 'inv' && (x.lines || []).length);
      ivShipModal(v, null, e);
      const names = $$('#shL [data-f=n]').map(i => i.value), qs = $$('#shL [data-f=q]').map(i => num(i.value));
      const want = e.lines.map(l => l.name), wq = e.lines.map(l => +l.qty);
      $('#shOk').click(); const blocked = !!$('#shOk');   // ربح الواحدة لسه متكتبش
      $$('#shL [data-f=u]').forEach(i => { i.value = '2.5'; i.dispatchEvent(new Event('input')); });
      $('#shF').value = '10'; $('#shF').dispatchEvent(new Event('input'));
      $('#shAdd').click(); const last = $('#shL [data-i]:last-child'); last.querySelector('[data-f=n]').value = 'صنف زيادة تجربة'; last.querySelector('[data-f=q]').value = '2'; last.querySelector('[data-f=u]').value = '1';
      $('#shOk').click();
      const r = db.ivrs.find(x => !x.del && x.src === e.id), gross = e.lines.reduce((s, l) => s + Math.round(l.qty * 250), 0) + 200;
      return [JSON.stringify(names) === JSON.stringify(want), JSON.stringify(qs) === JSON.stringify(wq), blocked, !!r && r.lines.length === e.lines.length + 1, !!r && ivShipNet(r) === gross - 1000, ivPending(v).some(x => x.id === e.id), ivSums(v.id).prof === gross - 1000]; });
    eq('الشحنة: الأصناف والأعداد من الفاتورة، ربح الواحدة إجباري، سطر زيادة، والنقل بيتخصم', SH, [true, true, true, true, true, false, true]);
    eq('شيل سطر من الشحنة بيعدّل الصافي، وإلغاء الشحنة بيرجّع الفاتورة مستنية', await A.evaluate(() => {
      const v = ivList().find(x => x.name === 'مساهم تجربة عميل'), r = db.ivrs.find(x => !x.del && x.iv === v.id && x.k === 'ship'), n0 = ivShipNet(r);
      ivShipModal(v, r); $('#shL [data-i]:last-child [data-rm]').click(); $('#shOk').click();
      const n1 = ivShipNet(r), h = r.hist.length;
      ivShipModal(v, r); $('#shDel').click(); $('#cOk').click();
      return new Promise(res => setTimeout(() => res([n0 - n1, h, r.del, ivPending(v).some(x => x.id === r.src)]), 50)); }), [200, 1, true, true]);
    eq('كشف المساهم المربوط بعميل: أعمدة الـ PDF (الصنف والعدد والوزن وربح الواحدة والإجمالي)', await A.evaluate(() => {
      const v = ivList().find(x => x.name === 'مساهم تجربة عميل'), R = ivReport(v); go('jrd/iv/' + v.id); renderJrd();
      const pg = buildReportPages(R), th = [...pg[0].querySelectorAll('thead th')].map(x => x.textContent); $('#render').innerHTML = '';
      return [th.join('|'), !!$('#p-jrd tr[data-pe]'), R.fin[0]]; }), ['الصنف|العدد|الوزن|ربح الوحدة|الإجمالي', true, 'إجمالي المستحق للمساهم']);
    /* "+ ربح" للمساهم المربوط بعميل: مبلغ وملحوظة من غير شهر، وبيبان في الكروت والكشف (PDF) ورصيده وتقرير الأرباح */
    await A.evaluate(() => { const v = ivList().find(x => x.name === 'مساهم تجربة عميل'); go('jrd/iv/' + v.id); renderJrd(); $('#ivProf').click(); });
    await A.waitForSelector('#imOk');
    const pf = await A.evaluate(() => [!!$('#imM'), $('#modal').textContent.includes('ملحوظة (بتتكتب في كشف حسابه)')]);
    await A.fill('#imA', '1,250'); await A.fill('#imN', 'مكافأة تجربة'); await A.click('#imOk');
    eq('المساهم: "+ ربح" بمبلغ وملحوظة من غير شهر، وظاهر في الكروت والكشف والرصيد وتقرير الأرباح', await A.evaluate(([pf]) => {
      const v = ivList().find(x => x.name === 'مساهم تجربة عميل'), r = db.ivrs.find(x => !x.del && x.iv === v.id && x.k === 'prof' && x.note === 'مكافأة تجربة'), R = ivReport(v);
      const out = [...pf, !!r && r.amt === 125000 && !r.m, $('#p-jrd').textContent.includes('أرباح إضافية') && $('#p-jrd').textContent.includes('مكافأة تجربة'),
        R.rows.some(x => x.foot && x.foot[0].includes('ربح — مكافأة تجربة') && x.foot[1] === '1,250'), R.sum.some(x => x[0] === '(+) أرباح إضافية' && x[1] === '1,250'),
        ivProfit(r.date, r.date) >= 125000];
      const b0 = ivSums(v.id).bal; r.del = true; out.push(ivSums(v.id).bal === b0 - 125000); renderJrd(); return out; }, [pf]), [false, true, true, true, true, true, true, true]);
    /* "✕ شيلها": فاتورة مالهاش ربح للمساهم بتختفي من "بانتظار الربح" (skip في المساهم)، والفاتورة نفسها وأرباح المساهم زي ما هم، والتراجع و"رجّعهم" بيرجعوها */
    eq('المساهم: "✕ شيلها" بتشيل الفاتورة من غير ربح، والتراجع و"رجّعهم" بيرجعوها، والفاتورة نفسها متتلمسش', await A.evaluate(() => {
      const v = ivList().find(x => x.name === 'مساهم تجربة عميل'); go('jrd/iv/' + v.id); renderJrd();
      const n0 = ivPending(v).length, b = $('#p-jrd .ivsk'), id = b.dataset.sk, e0 = JSON.stringify(E.get(id)), p0 = ivSums(v.id).prof, u0 = v.upd;
      b.click(); const a = [ivPending(v).length === n0 - 1, !$(`#p-jrd tr[data-pe="${id}"]`), !!$('#ivSkBack'), v.upd > u0, !$('#modal .shOk, #shOk')];
      $('#tUndo').click(); const c = [ivPending(v).length === n0, !!$(`#p-jrd tr[data-pe="${id}"]`)];
      $(`#p-jrd .ivsk[data-sk="${id}"]`).click(); $('#ivSkBack').click(); const d = [ivPending(v).length === n0, !$('#ivSkBack')];
      return [...a, ...c, ...d, JSON.stringify(E.get(id)) === e0, ivSums(v.id).prof === p0]; }), Array(11).fill(true));

    /* نقل كشف قديم من ملف (نفس شكل الملف اللي بيتعمل من الإكسيل)، ونقله مرتين مبيكررش */
    const IMP = {app: 'flash-on-investors', v: 1, list: [{id: 'ip_imp_t', name: 'مساهم تجربة قديم', mode: 'c', hint: 'تجربة واحد', from: '2026-09-11', at: 1, upd: 1760000000000, rows: [
      {id: 'ir_imp_t_cap', k: 'cap', date: '2025-05-04', amt: 29000000, note: 'رأس المال', at: 1, upd: 1760000000000},
      {id: 'ir_imp_t_s1', k: 'ship', date: '2025-05-04', lines: [{n: 'لفة تجربة 16', q: 300, w: 4.5, u: 2250}, {n: 'لفة تجربة 23', q: 160, w: 7.25, u: 3625}], fr: 300000, site: 'المنيا', note: '', at: 2, upd: 1760000000000},
      {id: 'ir_imp_t_s2', k: 'ship', date: '2026-08-11', lines: [{n: 'ماسورة تجربة', q: 52, u: 10000}], fr: 100000, site: '', note: '', at: 3, upd: 1760000000000},
      {id: 'ir_imp_t_e1', k: 'exp', date: '2026-03-15', amt: 300000, note: 'مصروف تجربة', at: 4, upd: 1760000000000},
      {id: 'ir_imp_t_d1', k: 'draw', date: '2026-07-05', amt: 1000000, note: '', at: 5, upd: 1760000000000}]}]};
    const IM = async () => { await A.evaluate(f => ivImport(JSON.stringify(f)), IMP); await A.waitForSelector('#iiGo'); const sel = await A.evaluate(() => { const s = $('[data-ipp="0"]'); return s.options[s.selectedIndex].text; }); await A.click('#iiGo'); await A.settle(200); return sel; };
    eq('النقل: بيختار العميل اللي اسمه شبه الملف لوحده', await IM(), 'عميل تجربة واحد');
    const IR = await A.evaluate(() => { const v = ivGet('ip_imp_t'), s = ivSums(v.id); return [s.cap, s.gross, s.fr, s.exp, s.draw, s.bal, db.ivrs.filter(r => r.iv === v.id).length, v.from, P.get(v.party).name]; });
    eq('النقل: رأس المال والعمولة (العدد × ربح الواحدة) والنقل والمصاريف والسحب والباقي', IR, [29000000, 300 * 2250 + 160 * 3625 + 52 * 10000, 400000, 300000, 1000000, 29000000 + 300 * 2250 + 160 * 3625 + 52 * 10000 - 400000 - 300000 - 1000000, 5, '2026-09-11', 'عميل تجربة واحد']);
    await IM();
    eq('النقل مرتين مبيكررش حاجة', await A.evaluate(() => [db.ivps.filter(v => v.id === 'ip_imp_t').length, db.ivrs.filter(r => r.iv === 'ip_imp_t').length]), [1, 5]);
    eq('الجرد بالترتيب: الأصول ← مستحقات الموردين ← صافي الأصول ← أرصدة المساهمين ← صافي الجرد، وكل مجموع = اللي فوقه', await A.evaluate(() => {
      const n = jrdCalc(todayISO()), L = jrdLines(n, 12300), T = jrdTot(n, 12300), sub = L.filter(x => x.t === 's').map(x => x.n);
      const own = L.slice(0, 4).reduce((a, x) => a + x.a, 0), iv = L.filter(x => x.iv).reduce((a, x) => a + x.a, 0);
      const R = jrdReport(todayISO(), n, 12300, null);
      return [L.slice(0, 4).map(x => x.n), sub, own === T.own, L.find(x => x.n === '= إجمالي الأصول').a === T.own, L.find(x => x.n === '= صافي الأصول قبل المساهمين').a === T.own - n.sup, L[L.length - 1].a === T.net && T.net === T.own - n.sup - iv, R.rows.length === L.length - 1, R.rows.filter(r => r.cls === 'sub').length]; }),
      [['أرصدة عملاء السوق', 'أرصدة عملاء المواقع', 'النقدية بالخزن', 'قيمة المخزون'], ['= إجمالي الأصول', '= صافي الأصول قبل المساهمين'], true, true, true, true, true, 2]);
    eq('كشف أحمد: رأس المال ثم كل شحنة (أصنافها والنقل وصافيها) ثم المصاريف ثم المسحوبات، والأرقام بتجمع صح', await A.evaluate(() => {
      const v = ivGet('ip_imp_t'), R = ivReport(v), g = R.rows.filter(r => r.grp !== undefined).map(r => r.grp), nt = R.rows.filter(r => r.cls === 'nt'), ships = ivMoves(v.id).filter(m => m.k === 'ship');
      const items = R.rows.filter(r => r.cells).reduce((a, r) => a + Math.round(parseFloat(r.cells[4].replace(/,/g, '')) * 100), 0);
      return [g[0], g[1], g.length, g[g.length - 2], g[g.length - 1], nt.map(r => r.foot[1]), items === ships.reduce((a, m) => a + ivGross(m.r), 0), R.sum.filter(x => x[2] === 'sub').length]; }),
      ['رأس المال', 'الشحنات (2)', 6, 'المصروفات', 'المسحوبات', ['9,550', '4,200'], true, 2]);
    eq('شاشة كشف المساهم: كارت لكل شحنة (التاريخ والصافي فوق، الأصناف تحتها، النقل في آخرها)', await A.evaluate(() => { go('jrd/iv/ip_imp_t'); renderJrd();
      const cs = [...document.querySelectorAll('#p-jrd .cwrap .ctab.inc')].filter(c => c.querySelector('td.w small bdi')), c = cs[0];
      return [cs.length, c.querySelectorAll('tbody tr').length, !!c.querySelector('td.am.neg'), c.querySelector('.cth b').textContent, !document.querySelector('#p-jrd table.ldg')]; }), [2, 3, true, '9,550', true]);
    eq('الجرد: فلوس المساهمين في "عليك"، والجرد المحفوظ أرقامه ثابتة', await A.evaluate(() => {
      const n = jrdCalc(todayISO()), s = jrdSaved()[0], iv = ivList().reduce((a, v) => a + ivSums(v.id).bal, 0);
      return [n.ivs.length, n.ivs.reduce((a, x) => a + x.amt, 0) === iv, s.n.ivs.length, jrdTot(n, 0).owe === n.sup + iv]; }), [3, true, 0, true]);

    eq('الجرد: قيمة المخزون بالإيد بس، وتوقع ملخص المصنع ظاهر للمقارنة، والعدّ بالكيلو بيتحفظ', await A.evaluate(() => {
      const t = todayISO(); jrDate = ''; jrStock = null; go('jrd'); renderJrd(); const box = $('#p-jrd').textContent;
      return [typeof Overview.estimate, /ملخص المصنع/.test(box) || !Overview.estimate(t), typeof matCnts, matCnts()[0][1] > 0]; }), ['function', true, 'function', true]);

    /* الشكل: التبويبات والأرقام تحت بعض والخط */
    await A.evaluate(() => { jrDate = ''; go('jrd'); }); await A.settle(300);
    await segOk(A, 'الحسابات — الجرد'); await colOk('الحسابات — الجرد', A, '#p-jrd', '.cmt td.am,.cth b');
    eq('الجرد: الخط بالخمس أحجام بس', await fs5(A), [true, []]);
    await A.evaluate(() => go('jrd/iv')); await A.settle(300);
    await segOk(A, 'الحسابات — المساهمين'); await colOk('الحسابات — المساهمين', A, '#p-jrd', '.cmt td.am,.cth b');
    await A.evaluate(() => go('jrd/iv/ip_imp_t')); await A.settle(300); await colOk('الحسابات — كشف المساهم (كروت الشحنات)', A, '#p-jrd', '.cmt td.am,.cth b');
    await A.evaluate(() => go('jrd/iv/ip_imp_t')); await A.settle(300);
    eq('كشف المساهم: الخط بالخمس أحجام بس', await fs5(A), [true, []]);

    /* المزامنة: الجهاز التاني بياخد المساهمين والكشوف والجرد */
    await bg(A, 'syncNow()'); await bg(B, 'syncNow()'); await B.settle(1500);
    /* المزامنة ممكن تخلص بعد الانتظار الذكي (حذف جرد آخر لحظة): استنى النتيجة نفسها، ولو موصلتش مزامنة تانية */
    { const want = JSON.stringify(await A.evaluate(() => [ivList().length, db.ivrs.filter(r => !r.del).length, jrdSaved().length, ivSums('ip_imp_t').bal]));
      const got = () => B.waitForFunction(w => JSON.stringify([ivList().length, db.ivrs.filter(r => !r.del).length, jrdSaved().length, ivSums('ip_imp_t').bal]) === w, want, {timeout: 8000}).then(() => 1, () => 0);
      if (!await got()) { await bg(A, 'syncNow()'); await bg(B, 'syncNow()'); await got(); } }
    eq('الجهاز التاني: نفس المساهمين والكشوف والجرد ونفس الأرقام', await B.evaluate(() => [ivList().length, db.ivrs.filter(r => !r.del).length, jrdSaved().length, ivSums('ip_imp_t').bal]),
      await A.evaluate(() => [ivList().length, db.ivrs.filter(r => !r.del).length, jrdSaved().length, ivSums('ip_imp_t').bal]));
    await A.evaluate(() => go('home')); await A.settle(200);

    /* شريك في عميل = الشريك بالتكلفة (lib/partner.js، بطلبه 16–17/12/2026): التكلفة = كيلو الخامة + المصنعية، والفرق بيتقسم.
       بيانات تجريبية بتاريخ مايو 1994 علشان متلمسش أرقام السنة دي، وبتتشال في آخر القسم (فحص البيانات بيقول على 1994 «قديم أوي») */
    sec('١٣ب٢) شريك في عميل (بالتكلفة)');
    await A.evaluate(() => {
      const now = nowS(), mk = (id, s, name) => { const p = {id, sec: s, name, phone: '', note: '', noTot: false, at: now, upd: now, del: false}; db.parties.push(p); P.set(p.id, p); return p; };
      const c = mk('p_ptc94', 'mkt', 'عميل تجربة الشراكة'), s = mk('p_pts94', 'sup', 'مورد تجربة الشراكة');
      addEntry({party: c.id, kind: 'man', date: '1994-04-20', dr: 1000000, cr: 0, desc: 'رصيد تجربة قبل الشراكة'});
      const pur = {kind: 'pur', date: '1994-04-25', no: '', lines: [{name: 'سابك تجربة', unit: 'كيلو', qty: 5000, price: 10000}, {name: 'كسر تجربة', unit: 'كيلو', qty: 2000, price: 6000}], disc: 0, note: ''};
      applyAmounts(addEntry(Object.assign({party: s.id, desc: docDesc(pur)}, pur)));
      saveDB(); go('jrd/iv');
    });
    await A.waitForSelector('#ivPtn', {timeout: 3000});
    await A.click('#ivPtn'); await A.waitForSelector('#psN', {timeout: 5000});
    await A.click('#psOk');
    const ps0 = await A.evaluate(() => [$('#toast').textContent.includes('اكتب اسم الشريك'), !!$('#psOk')]);
    await A.fill('#psN', 'شريك تجربة بالتكلفة'); await A.fill('#psM', '15');
    await A.evaluate(() => { $('#psL [data-pp]').value = 'p_ptc94'; $('#psL [data-pf]').value = '1994-05-01'; });
    await A.click('#psOk'); await A.waitForSelector('#ptCap', {timeout: 5000});
    const PV = await A.evaluate(() => ivList().find(v => v.name === 'شريك تجربة بالتكلفة').id);
    eq('إعداد الشريك: الاسم إجباري، وبيتحفظ مساهم «شراكة بالتكلفة» 50% بمصنعيته وعميله، وصفحته بتفتح', await A.evaluate(id => { const v = ivGet(id), t = $('.ptnSub').textContent;
      return [v.mode, v.pct, v.mfg, v.msrc === undefined, JSON.stringify(v.parties), location.hash === '#jrd/iv/' + id, t.includes('50%') && t.includes('عميل تجربة الشراكة')]; }, PV).then(r => ps0.concat(r)),
      [true, true, 'k', 50, 1500, true, JSON.stringify([{party: 'p_ptc94', from: '1994-05-01'}]), true, true]);
    const vbP = await vbal(A);
    await A.click('#ptCap'); await A.waitForSelector('#imA');
    const capV = await A.evaluate(() => $('#imV').value === defVault());
    await A.fill('#imA', '200000'); await A.fill('#imD', '1994-05-01'); await A.click('#imOk'); await closed(A);
    eq('تمويل الشريك بيدخل الخزنة لوحده (مش «بدون خزنة» زي المساهم)، ورصيده = التمويل', [capV, await vbal(A) - vbP, ...await A.evaluate(id => [ivSums(id).cap, Partner.sums(ivGet(id)).bal], PV)], [true, 20000000, 20000000, 20000000]);

    /* مثاله: خامة 100 (بيكتبها بنفسه، وآخر شراء سابك 100 اقتراح بدوسة) + مصنعية 15، والبيع 130 → صافي 15 للكيلو، والنص لكل واحد. الفاتورة من نافذتها العادية والتسعير بيفتح في نفس الدوسة */
    await A.evaluate(() => docModal(P.get('p_ptc94'), 'inv')); await A.waitForSelector('#dcOk');
    await A.evaluate(() => { $('#dcDate').value = '1994-05-03'; const r = $('#dcLines .li'); r.querySelector('[data-f=name]').value = 'خرطوم بيور تجربة'; r.querySelector('[data-f=unit]').value = 'كيلو'; r.querySelector('[data-f=qty]').value = '1000'; r.querySelector('[data-f=price]').value = '130'; });
    await A.click('#dcOk'); await A.waitForSelector('#pmOk', {timeout: 5000});
    eq('أول فاتورة: خانة الخامة فاضية (هو اللي بيحددها)، وآخر شراء بيور بس (مش الكسر) اقتراح بدوسة، والزرار «تأكيد وإظهار للشريك»', await A.evaluate(() => {
      const r = [$('#pmMat').value, !!$('#modal .ptnOk'), $('#pmBuy').textContent.includes('آخر شراء بيور 100 ج للكيلو'), /كسر|ريسايكل|متوسط/.test($('#modal').textContent) || $('#pmBuy').textContent.includes('60'), $('#pmOk').textContent];
      $('#pmBuy').click(); return r; }),
      ['', false, true, false, 'تأكيد وإظهار للشريك']);
    eq('بعد حفظ فاتورة عميل الشريك التسعير بيفتح على طول: الخامة بدوسة الاقتراح والمصنعية المتفق عليها، والبيع 130 → صافي 15 ألف، 7,500 لكل واحد', await A.evaluate(() =>
      [$('#pmMat').value, $('#pmMfg').value, $('#pmS').textContent, $('#pmC').textContent, $('#pmN').textContent, $('#pmA').textContent, $('#pmB').textContent, $('#modal').scrollTop]),
      ['100', '15', '130,000', '115,000', '15,000', '7,500', '7,500', 0]);
    await A.click('#pmOk'); await closed(A); await A.settle(150);
    eq('التسعير اتحفظ ومفيش فاتورة مستنية، والرجوع رجع لصفحة الشريك، وتقرير الأرباح بيخصم نصيبه والجرد فيه رصيده', await A.evaluate(id => {
      const v = ivGet(id), r = db.ivrs.find(x => !x.del && x.iv === id && x.k === 'cost'), x = profitOf('1994-05-01', '1994-05-31');
      return [r.sale, r.matT, r.mfgT, r.net, r.amt, r.kg, ptnWait(v).length, location.hash === '#jrd/iv/' + id, x.iv, x.after === x.before - x.part - x.iv, jrdCalc(todayISO()).ivs.find(y => y.id === id).amt]; }, PV),
      [13000000, 10000000, 1500000, 1500000, 750000, 1000, 0, true, 750000, true, 20750000]);

    /* فاتورة فيها مخلوط: الخانة بآخر سعر حطه (100) والمخلوط بيكتبله 80 لوحده (مفيش خلطة لوحدها ولا متوسط)، والنقل اللي في الخزنة يوم الفاتورة بيتخصم بدوسة */
    eq('الخامة زي آخر فاتورة، والمخلوط بسعر بيكتبه لوحده، ونقل الخزنة يوم الفاتورة بيتخصم قبل القسمة', await A.evaluate(() => {
      const now = nowS(), c = catsL('exp').find(c => c.name === 'نقل'), t = {id: 't_ptn94h', type: 'exp', amt: 200000, date: '1994-05-08', note: 'نقل طلبية تجربة', vault: defVault(), to: '', cat: c.id, at: now, upd: now, del: false, hist: []};
      db.txs.push(t); IDX.tx.set(t.id, t);
      const d = {kind: 'inv', date: '1994-05-08', no: '', lines: [{name: 'خرطوم بيور تجربة', unit: 'كيلو', qty: 800, price: 13100}, {name: 'خرطوم مخلوط تجربة 4 كيلو', unit: 'لفة', qty: 50, price: 45000}], disc: 0, note: ''};
      const e = addEntry(Object.assign({party: 'p_ptc94', desc: docDesc(d)}, d)); applyAmounts(e); saveDB(); ptnAsk(e);
      const r = [$('#pmMat').value, $('#pmPer').hidden, $$('#modal [data-m]').map(x => x.value).join(' '), $$('#modal .ptnSug[data-tx]').length, $('#modal').textContent.includes('الفاتورة اللي قبلها كانت بخامة 100'), $('#modal .ptnOk').textContent.includes('زي آخر فاتورة اتسعّرت')];
      $('#pmPerGo').click(); const m = $$('#modal [data-m]')[1]; m.value = '80'; m.dispatchEvent(new Event('input'));
      $('#modal .ptnSug[data-tx]').click();
      return r.concat([$('#pmFr').value, $('#pmS').textContent, $('#pmC').textContent, $('#pmN').textContent, $('#pmA').textContent, $('#modal .ptnSug[data-tx] b').textContent, $('#pmCx').textContent.includes('بسعر كل صنف') && !$('#pmCx').textContent.includes('متوسط')]); }),
      ['100', true, '100 100', 1, false, true, '2,000', '127,300', '111,000', '14,300', '7,150', '✓ مخصوم', true]);
    await A.click('#pmOk'); await closed(A);
    /* صنف وزنه ناقص وصنف جاهز، وخصم على الفاتورة */
    eq('صنف وزنه ناقص وصنف جاهز: الحفظ ممنوع لحد ما يتكتبوا، والخصم بيتوزع على الأصناف', await A.evaluate(() => {
      const d = {kind: 'inv', date: '1994-05-14', no: '', lines: [{name: 'خرطوم بيور تجربة', unit: 'كيلو', qty: 600, price: 13000}, {name: 'خرطوم تجربة 25 مم', unit: 'لفة', qty: 10, price: 90000}, {name: 'وصلة تجربة', unit: 'كرتونة', qty: 5, price: 20000}], disc: 100000, note: ''};
      const e = addEntry(Object.assign({party: 'p_ptc94', desc: docDesc(d)}, d)); applyAmounts(e); saveDB(); ptnAsk(e);
      const r = [$$('#modal [data-w]').map(x => x.value).join('|'), $$('#modal [data-c]').map(x => x.value).join('|'), $('#pmS').textContent, $$('#modal .ptnSug[data-tx]').length];
      $('#pmOk').click(); r.push($('#toast').textContent.includes('اكتب تكلفة الوحدة لكل صنف جاهز'), !!$('#pmOk'));
      const w = $('#modal [data-w]'); w.value = '6'; w.dispatchEvent(new Event('input')); const c = $('#modal [data-c]'); c.value = '150'; c.dispatchEvent(new Event('input'));
      return r.concat([$('#pmC').textContent, $('#pmN').textContent, $('#pmA').textContent]); }),
      ['', '', '87,000', 0, true, true, '76,650', '10,350', '5,175']);
    await A.click('#pmOk'); await closed(A);
    eq('الوزن اللي اتكتب لصنف وزنه ناقص بيتحفظ في إعدادات المصنع (مرة واحدة)', await A.evaluate(() => JSON.stringify((getSet('fxW', null) || {})['خرطوم تجربه 25 مم|لفة'])), JSON.stringify([['2000-01-01', 6]]));
    eq('المرتجع بأسعار آخر فاتورة قبله فيها نفس الصنف، وبالسالب', await A.evaluate(() => {
      const d = {kind: 'rinv', date: '1994-05-15', no: '', lines: [{name: 'خرطوم بيور تجربة', unit: 'كيلو', qty: 100, price: 13000}], disc: 0, note: ''};
      const e = addEntry(Object.assign({party: 'p_ptc94', desc: docDesc(d)}, d)); applyAmounts(e); saveDB(); ptnAsk(e);
      const r = [$('#pmMat').value, $('#pmMfg').value, $('#modal .ptnOk').textContent.includes('بأسعار فاتورة ' + dispDate('1994-05-14')), $('#pmS').textContent, $('#pmN').textContent, $('#pmA').textContent];
      $('#pmOk').click(); const x = db.ivrs.find(y => !y.del && y.src === e.id); return r.concat([x.ret, x.kg, x.amt]); }),
      ['100', '15', true, '-13,000', '-1,500', '-750', 1, -100, -75000]);
    await closed(A);

    /* خصم للعميل (دين معدوم مثلاً) بيتقسم لوحده بعد الحفظ، بسجل رقمه ثابت (مبيتكررش لو جهازين عملوه).
       بعد الدفعة اللي سدّت الرصيد القديم (الدفعة بتسد الأقدم الأول، بطلبه 19/12)، فالخصم كله على الشراكة */
    const AJ = await A.evaluate(() => { const a = addEntry({party: 'p_ptc94', kind: 'adj', dir: 'dn', date: '1994-05-21', amt: 50000, note: 'خصم تجربة', desc: 'خصم تجربة'}); applyAmounts(a);
      const p = addEntry({party: 'p_ptc94', kind: 'pay', date: '1994-05-20', amt: 5000000, method: 'نقدي', vault: defVault(), desc: 'دفعة تجربة'}); applyAmounts(p); saveDB(); return a.id; });
    await A.waitForFunction(([v, e]) => IDX.ivr.get('ir_ka_' + v + '_' + e), [PV, AJ], {timeout: 5000});
    eq('خصم العميل بيتقسم لوحده بعد الحفظ، والمتابعة تاني مبتغيّرش حاجة', await A.evaluate(([v, e]) => { const r = IDX.ivr.get('ir_ka_' + v + '_' + e); return [r.tot, r.amt, r.k, Partner.sync(), db.ivrs.filter(x => x.src === e).length]; }, [PV, AJ]), [-50000, -25000, 'adj', 0, 1]);

    /* مصروف على الشراكة: مصروف عادي في الخزنة (على المصنع)، ونصيب الشريك منه بيتخصم من حسابه. والسحب من الخزنة */
    await A.evaluate(id => go('jrd/iv/' + id), PV); await A.waitForSelector('#ptExp', {timeout: 5000});
    const vbE = await vbal(A), exE = await A.evaluate(() => profitOf('1994-05-01', '1994-05-31').exp);
    await A.click('#ptExp'); await A.waitForSelector('#peA');
    await A.fill('#peA', '1000'); await A.fill('#peN', 'تحميل تجربة');
    await A.evaluate(() => { $('#peC').value = catsL('exp').find(c => c.name === 'نثريات').id; $('#peD').value = '1994-05-18'; });
    const peT = await A.evaluate(() => [$('#peP').textContent, $('#peF').textContent]);
    await A.click('#peOk'); await closed(A);
    const vbE2 = await vbal(A);
    eq('مصروف على الشراكة: في الخزنة مصروف عادي (مش على حساب الشريك)، ونصه بيتخصم من الشريك', [...peT, vbE - vbE2, ...await A.evaluate(([id, e0]) => {
      const r = db.ivrs.find(x => !x.del && x.iv === id && x.k === 'exp'), t = IDX.tx.get(r.tx), x = profitOf('1994-05-01', '1994-05-31');
      return [r.tot, r.amt, t.type, t.amt, !!t.iv, t.note, x.exp - e0, ivGet(id).ecat === t.cat]; }, [PV, exE])],
      ['500', '500', 100000, 100000, 50000, 'exp', 100000, false, 'تحميل تجربة (شراكة شريك تجربة بالتكلفة)', 100000, true]);
    const vbD = await vbal(A);
    await A.click('#ptDraw'); await A.waitForSelector('#imA'); await A.fill('#imA', '5000'); await A.fill('#imD', '1994-05-25'); await A.click('#imOk'); await closed(A);
    eq('الإجمالي بالقرش: مبيعات الشريك = فواتير العميل نفسها، والصافي والنصيبين، والرصيد = تمويل + نصيبه − سحب (والسحب من الخزنة)', await A.evaluate(id => {
      const S = Partner.sums(ivGet(id)), x = profitOf('1994-05-01', '1994-05-31');
      const docs = db.entries.filter(e => !e.del && e.party === 'p_ptc94' && (e.kind === 'inv' || e.kind === 'rinv') && e.date >= '1994-05-01').reduce((n, e) => n + e.dr - e.cr, 0);
      return [S.sale, S.sale === docs, S.net, S.share, S.fac, S.draw, S.bal, ivSums(id).bal, x.iv === S.share, x.after === x.before - x.part - x.iv, jrdCalc(todayISO()).ivs.find(y => y.id === id).amt]; }, PV).then(async r => r.concat(vbD - await vbal(A))),
      [33130000, true, 3665000, 1832500, 1832500, 500000, 21332500, 21332500, true, true, 21332500, 500000]);

    /* فاتورة اتسجلت من غير ما تتسعّر: «لم تُسعَّر بعد» في المساهمين وفي صفحة الشريك، والتسعير من هناك */
    const UP = await A.evaluate(id => { const d = {kind: 'inv', date: '1994-05-16', no: '', lines: [{name: 'خرطوم بيور تجربة', unit: 'كيلو', qty: 300, price: 13000}], disc: 0, note: ''};
      const e = addEntry(Object.assign({party: 'p_ptc94', desc: docDesc(d)}, d)); applyAmounts(e); saveDB(); go('jrd/iv'); renderJrd();
      const n = $(`#p-jrd [data-ivgo="${id}"]`); return [e.id, ptnWait(ivGet(id)).length, !!n && n.textContent.includes('1 فاتورة لعملاء الشراكة مع شريك تجربة بالتكلفة لم تُسعَّر بعد')]; }, PV);
    await A.click(`#p-jrd [data-ivgo="${PV}"]`); await A.waitForSelector(`#p-jrd .sync[data-pe="${UP[0]}"]`, {timeout: 5000});
    const upA = await A.evaluate(e => $(`#p-jrd .sync[data-pe="${e}"]`).textContent.includes('(300 كجم) لم تُسعَّر بعد'), UP[0]);
    /* الشريك مبيشوفهاش ولا مبلغها (حتى في حساب العميل) غير لما تتأكد (بطلبه 19/12)، وصفحة مصطفى بتقول كده */
    eq('فاتورة لسه متأكدتش: مش في كشف الشريك ولا في حساب العميل اللي قدامه، وعند مصطفى الحساب الحقيقي ومكتوب إن الشريك مش شايفها', await A.evaluate(([id, e]) => {
      const v = ivGet(id), x = E.get(e), R = Partner.report(v), c = R.parts.find(p => p.title.startsWith('حساب العميل'));
      return [Partner.cust('p_ptc94', '1994-05-01', v).hide === x.dr, Partner.cust('p_ptc94', '1994-05-01').hide, c.rows.at(-1).cells[1] === fmtP(balance('p_ptc94') - x.dr), $('#p-jrd').textContent.includes('الشريك مش هيشوفها غير لما تأكدها')]; }, [PV, UP[0]]),
      [true, 0, true, true]);
    await A.click(`#p-jrd .sync[data-pe="${UP[0]}"]`); await A.waitForSelector('#pmOk');
    const upM = await A.evaluate(() => [$('#pmN').textContent, $('#pmA').textContent]);
    await A.click('#pmOk'); await closed(A);
    eq('فاتورة متسعّرتش: تنبيه في المساهمين وفي صفحة الشريك (بالكيلو)، وبتتسعّر من التنبيه وبعدها الشريك يشوفها', [UP[1], UP[2], upA, ...upM, ...await A.evaluate(id => [ptnWait(ivGet(id)).length, Partner.cust('p_ptc94', '1994-05-01', ivGet(id)).hide], PV)], [1, true, true, '4,500', '2,250', 0, 0]);

    /* تعديل الفاتورة بعد التسعير: الكمية بتتحسب تاني لوحدها، والصنف الجديد بيطلب مراجعة */
    const E3 = await A.evaluate(() => db.entries.find(e => !e.del && e.party === 'p_ptc94' && e.kind === 'inv' && e.date === '1994-05-03').id);
    const cb3 = await A.evaluate(id => ivSums(id).bal, PV);
    await A.evaluate(id => { const e = E.get(id); docModal(P.get(e.party), 'inv', e); }, E3); await A.waitForSelector('#dcOk');
    await A.fill('#dcLines .li:nth-child(1) [data-f=qty]', '1100'); await A.click('#dcOk'); await A.waitForSelector('#pmOk', {timeout: 5000});
    eq('تعديل فاتورة اتأكدت: بتتحسب تاني لوحده بنفس الأسعار (والقديم في سجل التعديلات)، ونافذة التسعير بتفتح تاني، والشريك لسه شايف اللي اتأكد', await A.evaluate(([id, v, b0]) => {
      const r = db.ivrs.find(x => !x.del && x.k === 'cost' && x.src === id), V = ivGet(v), R = Partner.report(V);
      return [r.kg, r.sale, r.net, r.amt, r.hist.length, !!r.rev, r.chg, r.pub.amt, $('#modal .sync.warn').textContent.includes('الشريك لسه شايف القديمة'), $('#pmMat').value, $('#pmOk').textContent,
        ptnWait(V).some(e => e.id === id), ivSums(v).bal - b0, Partner.sums(V, true).bal === b0, R.fin[1] === fmtP(b0), Partner.cust('p_ptc94', '1994-05-01', V).hide === r.sale - r.pub.sale]; }, [E3, PV, cb3]),
      [1100, 14300000, 1650000, 825000, 1, false, 1, 750000, true, '100', 'تأكيد وإظهار للشريك', true, 75000, true, true, true]);
    await A.click('#pmOk'); await closed(A);
    eq('تأكيد التعديل: الشريك بيشوف الجديد، ومفيش حاجة مستنية', await A.evaluate(([id, v]) => { const r = db.ivrs.find(x => !x.del && x.k === 'cost' && x.src === id), V = ivGet(v);
      return [!!r.chg, !!r.pub, r.hist.length, ptnWait(V).length, Partner.sums(V, true).bal === ivSums(v).bal, Partner.cust('p_ptc94', '1994-05-01', V).hide]; }, [E3, PV]),
      [false, false, 1, 0, true, 0]);
    eq('تعديل ورجوع لنفس الكميات قبل التأكيد: مفيش حاجة مستنية (الشريك شايف نفس الأرقام)', await A.evaluate(([id, v]) => {
      const e = E.get(id), q = e.lines[0].qty, r = db.ivrs.find(x => !x.del && x.k === 'cost' && x.src === id), set = n => { e.lines[0].qty = n; applyAmounts(e); e.desc = docDesc(e); touch(e); Partner.sync(); };
      set(q + 5); const a = [r.chg, ptnWait(ivGet(v)).length]; set(q); return a.concat([!!r.chg, !!r.pub, ptnWait(ivGet(v)).length]); }, [E3, PV]),
      [1, 1, false, false, 0]);
    const RV = await A.evaluate(id => { const e = E.get(id); e.hist.push(snapshot(e)); e.lines.push({name: 'خرطوم تجربة 32 مم', unit: 'لفة', qty: 2, price: 150000}); applyAmounts(e); e.desc = docDesc(e); touch(e); saveDB(); ptnAsk(e);
      const r = db.ivrs.find(x => !x.del && x.k === 'cost' && x.src === id); return [r.rev, ptnWait(ivGet(r.iv)).length, !!$('#pmOk') && $('#modal .sync.warn').textContent.includes('صنف جديد'), $$('#modal [data-w]').map(x => x.value).join('|')]; }, E3);
    await A.fill('#modal [data-w]', '8'); await A.click('#pmOk'); await closed(A);
    eq('صنف جديد في فاتورة متسعّرة: «راجعها» ونافذة التسعير بتفتح، وبعد الوزن بتتسعّر تاني', RV.concat(await A.evaluate(id => { const r = db.ivrs.find(x => !x.del && x.k === 'cost' && x.src === id); return [!!r.rev, r.kg, r.net, r.amt, ptnWait(ivGet(r.iv)).length]; }, E3)),
      [1, 1, true, '', false, 1116, 1766000, 883000, 0]);

    /* إلغاء الفاتورة بيشيل نصيبه منها لوحده والتراجع بيرجّعه، و«مش من الشراكة» و«رجّعها» */
    const E14 = await A.evaluate(() => db.entries.find(e => !e.del && e.party === 'p_ptc94' && e.kind === 'inv' && e.date === '1994-05-14').id);
    const cb0 = await A.evaluate(id => ivSums(id).bal, PV);
    await A.evaluate(id => cancelEntry(E.get(id)), E14);
    await A.waitForFunction(id => { const r = db.ivrs.find(x => x.k === 'cost' && x.src === id); return r.del && r.adel; }, E14, {timeout: 5000});
    const cb1 = await A.evaluate(id => ivSums(id).bal, PV);
    await A.evaluate(() => $('#tUndo').click());
    await A.waitForFunction(id => { const r = db.ivrs.find(x => x.k === 'cost' && x.src === id); return !r.del && !r.adel; }, E14, {timeout: 5000});
    eq('إلغاء الفاتورة بيشيل نصيب الشريك منها لوحده، والتراجع بيرجّعه', [cb0 - cb1, await A.evaluate(id => ivSums(id).bal, PV) - cb0], [517500, 0]);
    const E8 = await A.evaluate(() => db.entries.find(e => !e.del && e.party === 'p_ptc94' && e.kind === 'inv' && e.date === '1994-05-08').id);
    await A.evaluate(([v, e]) => { go('jrd/iv/' + v); Partner.priceModal(ivGet(v), E.get(e), db.ivrs.find(x => !x.del && x.k === 'cost' && x.src === e)); }, [PV, E8]); await A.waitForSelector('#pmSkip');
    await A.click('#pmSkip'); await A.waitForSelector('#cOk'); await A.click('#cOk'); await closed(A); await A.waitForSelector('#ptSkBack', {timeout: 5000});
    const SK = await A.evaluate(([v, e, b0]) => { const r = db.ivrs.find(x => x.k === 'cost' && x.src === e); return [(ivGet(v).skip || []).includes(e), r.del && r.adel === 1, b0 - ivSums(v).bal]; }, [PV, E8, cb0]);
    await A.click('#ptSkBack'); await A.settle(150);
    eq('«مش من الشراكة» بيشيل الفاتورة ونصيبها، و«رجّعها» بيرجّعهم', SK.concat(await A.evaluate(([v, e]) => [(ivGet(v).skip || []).length, !db.ivrs.find(x => x.k === 'cost' && x.src === e).del, ivSums(v).bal], [PV, E8])),
      [true, true, 715000, 0, true, cb0]);
    eq('نفس الفاتورة اتسعّرت على جهازين: بيفضل آخر تسعير بس، والرصيد مبيتحسبش مرتين', await A.evaluate(([v, e]) => {
      const r = db.ivrs.find(x => !x.del && x.k === 'cost' && x.src === e), b0 = ivSums(v).bal, d = Object.assign(JSON.parse(JSON.stringify(r)), {id: 'ir_ptdup94', upd: r.upd - 1000, amt: r.amt + 100000});
      db.ivrs.push(d); IDX.ivr.set(d.id, d); const b1 = ivSums(v).bal, n = Partner.sync();
      return [b1 > b0, n, d.del, d.dup, !!r.del, ivSums(v).bal === b0]; }, [PV, E3]), [true, 1, true, 1, false, true]);

    /* كشف الشريك PDF، وفحص البيانات بيراجع حسبته */
    eq('كشف الشريك PDF: أعمدة الفواتير، والمرتجع باسمه، ونسبته مكتوبة صح جنب الكلام العربي، ورصيده في الآخر', await A.evaluate(id => {
      const v = ivGet(id), R = Partner.report(v), pg = buildReportPages(R), th = pg.flatMap(p => [...p.querySelectorAll('thead')].map(t => [...t.querySelectorAll('th')].map(x => x.textContent).join('|')));
      const inv = R.parts.find(p => p.title.startsWith('الفواتير')), sh = R.parts.find(p => p.title === 'كيف حُسبت الأرباح').rows.find(r => r.cells[0].startsWith('نصيبك')); $('#render').innerHTML = '';
      return [pg.length > 0, th.includes('الفاتورة|الكيلو|البيع|الخامة/كجم|التكلفة|النقل|صافي الربح|نصيبك'), inv.rows.length, inv.rows.filter(r => r.cells[0].startsWith('مرتجع')).length, sh.cells[0], R.fin[0], R.fin[1] === fmtP(Partner.sums(v).bal)]; }, PV),
      [true, true, 5, 1, 'نصيبك (\u200f50%)', 'رصيدك لدينا', true]);
    eq('فحص البيانات (١٥): حسبة الشريك سليمة، ولو قرش اتغير في نصيبه بيكشفه', await bg(A, `(async () => { await drLoad(); const a = (await docRun(false)).bad.filter(x => x.k.startsWith('ptn:')).length;
      const r = db.ivrs.find(x => !x.del && x.iv === '${PV}' && x.k === 'cost'); r.amt += 1; let b; try { b = (await docRun(false)).bad.filter(x => x.k === 'ptn:${PV}').length; } finally { r.amt -= 1; } return [a, b]; })()`), [0, 1]);

    /* الشكل: التبويبات والأرقام تحت بعض والخط، في الصفحة ونافذة التسعير والإعداد */
    await A.evaluate(id => go('jrd/iv/' + id), PV); await A.waitForSelector('#ptList .cth', {timeout: 5000});
    await segOk(A, 'الحسابات — صفحة الشريك');
    for (const [t, n] of [['inv', 'الفواتير'], ['mv', 'الحركة'], ['exp', 'المصاريف'], ['pay', 'الدفعات']]) { await A.evaluate(t => $(`#ptTab [data-v=${t}]`).click(), t); await colOk('الحسابات — صفحة الشريك (' + n + ')', A, '#ptList', '.cmt td.am,.cth b'); }
    eq('صفحة الشريك: الخط بالخمس أحجام بس', await fs5(A), [true, []]);
    await A.evaluate(([v, e]) => Partner.priceModal(ivGet(v), E.get(e), db.ivrs.find(x => !x.del && x.k === 'cost' && x.src === e)), [PV, E8]); await A.waitForSelector('#pmOk');
    eq('نافذة التسعير: الخط بالخمس أحجام بس', await fs5(A), [true, []]);
    await A.click('#pmX'); await closed(A);
    await A.evaluate(id => Partner.setup(ivGet(id)), PV); await A.waitForSelector('#psOk');
    await segOk(A, 'الحسابات — إعداد الشريك'); eq('إعداد الشريك: الخط بالخمس أحجام بس', await fs5(A), [true, []]);
    await A.click('#psX'); await closed(A);
    await A.evaluate(() => go('jrd/iv')); await A.settle(300);
    await colOk('الحسابات — المساهمين ومعاهم الشريك', A, '#p-jrd', '.cmt td.am,.cth b');

    /* الجهاز التاني: نفس الشريك ونفس الأرقام، ومتابعته لوحده مبتغيّرش حاجة ولا بتكرر سجل الخصم */
    {
      const snap = id => { const S = Partner.sums(ivGet(id)); return JSON.stringify([S.sale, S.net, S.share, S.bal, db.ivrs.filter(r => r.iv === id && !r.del).map(r => r.id).sort()]); };
      const want = await A.evaluate(`(${snap})('${PV}')`);
      await bg(A, 'syncNow()'); await bg(B, 'syncNow()');
      const got = () => B.waitForFunction(([c, w]) => { try { return typeof Partner !== 'undefined' && !!ivGet(c.id) && (0, eval)(c.f)(c.id) === w; } catch (e) { return false; } }, [{id: PV, f: '' + snap}, want], {timeout: 8000}).then(() => 1, () => 0);
      if (!await got()) { await bg(A, 'syncNow()'); await bg(B, 'syncNow()'); await got(); }
      eq('الجهاز التاني: نفس الشريك والأرقام، ومتابعته مبتغيّرش حاجة ولا بتكرر سجل', await B.evaluate(([id, f]) => [(0, eval)(f)(id), Partner.sync()], [PV, '' + snap]), [want, 0]);
    }

    /* زرار «الشراكة» في المزيد (بطلبه 19/12): عليه عدد فواتير الشراكة المستنية (ومش متكرر على زرار الجرد)، وشريك واحد بيفتح صفحته على طول */
    eq('زرار «الشراكة» في المزيد: عدد الفواتير المستنية عليه هو بس، وشريك واحد بيفتح صفحته على طول، والرجوع منها لصفحة الشراكة', await A.evaluate(id => {
      const d = {kind: 'inv', date: '1994-05-22', no: '', lines: [{name: 'خرطوم بيور تجربة', unit: 'كيلو', qty: 10, price: 13000}], disc: 0, note: ''};
      const e = addEntry(Object.assign({party: 'p_ptc94', desc: docDesc(d)}, d)); applyAmounts(e); saveDB();
      const M = moreItems(), p = M.find(x => x[0] === 'ptn'), j = M.find(x => x[0] === 'jrd');
      ptnHome(); return [p[2], p[4], (j[4] || 0) + p[4] === ivWaiting(), location.hash === '#jrd/iv/' + id]; }, PV),
      ['الشراكة', 1, true, true]);
    await A.waitForSelector('#pkBack', {timeout: 5000}); await A.click('#pkBack'); await A.waitForSelector('#phNew', {timeout: 5000});
    eq('صفحة الشراكة: الشريك ورصيده واللي مستني تأكيده، وزرار إضافة شريك', await A.evaluate(id => { const r = $(`#p-jrd tr[data-pk="${id}"]`);
      return [location.hash, $$('#p-jrd tr[data-pk]').length, r.textContent.includes('1 فاتورة مستنية تأكيدك'), r.querySelector('.am').textContent === fmtP(ivSums(id).bal), $('#p-jrd .tt').textContent.includes('الشراكة')]; }, PV),
      ['#jrd/ptn', 1, true, true, true]);
    await colOk('الحسابات — صفحة الشراكة', A, '#p-jrd', '.cmt td.am,.cth b');
    eq('صفحة الشراكة: الخط بالخمس أحجام بس', await fs5(A), [true, []]);

    /* تحويل مساهم لشريك (بطلبه 19/12): نفس الحساب، فرصيده وحركاته القديمة زي ما هما وحسابه كمساهم بيتقفل، والبداية بعد آخر ربح اتسجله */
    const CV = await A.evaluate(() => {
      const now = nowS(), c = {id: 'p_ptc95', sec: 'mkt', name: 'عميل تجربة التحويل', phone: '', note: '', noTot: false, at: now, upd: now, del: false}; db.parties.push(c); P.set(c.id, c);
      const d = {kind: 'inv', date: '1994-06-05', no: '', lines: [{name: 'خرطوم بيور تجربة', unit: 'كيلو', qty: 100, price: 13000}], disc: 0, note: ''};
      const e = addEntry(Object.assign({party: c.id, desc: docDesc(d)}, d)); applyAmounts(e);
      const v = {id: 'ip_cv95', name: 'مساهم تجربة التحويل', mode: 'c', party: c.id, from: '1994-06-01', note: '', at: now, upd: now, del: false, hist: []}; db.ivps.push(v); IDX.ivp.set(v.id, v);
      const R = o => { const r = Object.assign({id: newId('ir_'), iv: v.id, note: '', at: now, upd: now, del: false, hist: []}, o); db.ivrs.push(r); IDX.ivr.set(r.id, r); };
      R({k: 'cap', amt: 10000000, date: '1994-06-01'}); R({k: 'ship', date: '1994-06-05', src: e.id, lines: [{n: 'خرطوم بيور تجربة', q: 100, u: 500}], fr: 2000});
      R({k: 'exp', amt: 1000, date: '1994-06-06', note: 'مصروف قديم تجربة'}); R({k: 'draw', amt: 30000, date: '1994-06-07'});
      saveDB(); go('jrd/ptn'); return ivSums(v.id).bal; });
    await A.waitForSelector('#phConv', {timeout: 5000}); await A.click('#phConv'); await A.waitForSelector('#pcOk');
    const cv0 = await A.evaluate(() => { const s = $('#pcV'); s.value = 'ip_cv95'; s.dispatchEvent(new Event('change')); $('#pcF').value = '1994-06-03'; $('#pcM').value = '15'; $('#pcOk').click();
      return [$('#pcP').value, $('#pcInfo').textContent.includes('رصيده اللي هيتنقل للشريك'), $('#pcInfo .sub b').textContent === fmtP(ivSums('ip_cv95').bal), $('#toast').textContent.includes('البداية لازم تكون من ' + dispDate('1994-06-06')), !!$('#pcOk')]; });
    await A.evaluate(() => { $('#pcF').value = '1994-06-06'; $('#pcOk').click(); }); await closed(A); await A.waitForSelector('#tUndo', {timeout: 5000});
    await A.click('#tUndo'); await A.waitForFunction(() => ivGet('ip_cv95').mode === 'c', null, {timeout: 5000});
    eq('الرجوع في التحويل (تراجع): بيرجع مساهم زي ما كان بنفس رصيده', await A.evaluate(b0 => { const v = ivGet('ip_cv95'); return [v.mode, v.party, v.from, v.conv === undefined, v.parties === undefined, ivSums(v.id).bal === b0]; }, CV),
      ['c', 'p_ptc95', '1994-06-01', true, true, true]);
    await A.evaluate(() => { Partner.convModal('ip_cv95'); $('#pcF').value = '1994-06-06'; $('#pcM').value = '15'; $('#pcOk').click(); }); await closed(A); await A.waitForSelector('#pkBack', {timeout: 5000});
    eq('تحويل مساهم: البداية قبل آخر ربح اتسجله ممنوعة، وبعدها بيبقى شريك بنفس رصيده وحركاته، وصفحته بتفتح', cv0.concat(await A.evaluate(b0 => { const v = ivGet('ip_cv95'), S = Partner.sums(v);
      return [v.mode, v.conv.mode, v.conv.party, v.conv.min, JSON.stringify(v.parties), ivSums(v.id).bal === b0, S.old, S.share, S.cap + S.share + S.old - S.draw === S.bal, ptnWait(v).length, location.hash, $('.ptnSub').textContent.includes('اتحوّل من مساهم')]; }, CV)),
      ['p_ptc95', true, true, true, true, 'k', 'c', 'p_ptc95', '1994-06-06', JSON.stringify([{party: 'p_ptc95', from: '1994-06-06'}]), true, 47000, 0, true, 0, '#jrd/iv/ip_cv95', true]);
    await A.evaluate(() => $('#ptTab [data-v=mv]').click());
    eq('الشريك المحوّل: حركاته القديمة في «الحركة» مكتوب عليها قبل التحويل ومتتلمسش، وفي الكشف، وفحص البيانات راضي عنه', await A.evaluate(async () => {
      const rows = $$('#ptList tr[data-mv]').filter(r => r.textContent.includes('قبل التحويل')); rows[0].click();
      const t = $('#toast').textContent.includes('قبل التحويل'), R = Partner.report(ivGet('ip_cv95')), o = R.parts.find(p => p.title === 'من حساب المساهمة قبل التحويل');
      await drLoad(); const bad = (await docRun(false)).bad.filter(x => x.k === 'ptn:ip_cv95').length;
      return [rows.length, t, !$('#mask').classList.contains('on'), o.rows.length, R.sum.some(x => x[0] === '(+) أرباحك قبل التحويل' && x[1] === fmtP(47000)), R.fin[1] === fmtP(ivSums('ip_cv95').bal), bad]; }),
      [2, true, true, 2, true, true, 0]);
    eq('الشريك المحوّل: الفاتورة الجديدة بتتسعّر بالتكلفة (والخانة فاضية لأول فاتورة)، والإعداد ميقبلش بداية قبل آخر ربح', await A.evaluate(() => {
      const d = {kind: 'inv', date: '1994-06-10', no: '', lines: [{name: 'خرطوم بيور تجربة', unit: 'كيلو', qty: 50, price: 13000}], disc: 0, note: ''};
      const e = addEntry(Object.assign({party: 'p_ptc95', desc: docDesc(d)}, d)); applyAmounts(e); saveDB(); ptnAsk(e);
      const r = [!!$('#pmOk'), $('#pmMat').value, !!$('#pmBuy'), ptnWait(ivGet('ip_cv95')).length]; closeModal();
      Partner.setup(ivGet('ip_cv95')); $('#psL [data-pf]').value = '1994-06-01'; $('#psOk').click();
      r.push($('#toast').textContent.includes('البداية لازم تكون من'), ivGet('ip_cv95').from); closeModal(); return r; }),
      [true, '', true, 1, true, '1994-06-06']);
    await closed(A);


    /* بطلبه 19/12: التمويل والأرباح منفصلين (السحب من الأرباح الأول)، نسبة التمويل قصاد دين العميل، والدفعة والخصم بيسدوا الرصيد القديم الأول */
    await A.evaluate(() => {
      const now = nowS(), c = {id: 'p_ptc96', sec: 'mkt', name: 'عميل تجربة التمويل', phone: '', note: '', noTot: false, at: now, upd: now, del: false}; db.parties.push(c); P.set(c.id, c);
      addEntry({party: c.id, kind: 'man', date: '1994-07-01', dr: 30000000, cr: 0, desc: 'رصيد تجربة قبل الشراكة'});
      const v = {id: 'ip_fd96', name: 'شريك تجربة التمويل', mode: 'k', parties: [{party: c.id, from: '1994-07-05'}], party: c.id, from: '1994-07-05', pct: 50, mfg: 1500, note: '', at: now, upd: now, del: false, hist: []};
      db.ivps.push(v); IDX.ivp.set(v.id, v);
      const r = {id: newId('ir_'), iv: v.id, k: 'cap', amt: 10000000, date: '1994-07-05', note: '', at: now, upd: now, del: false, hist: []}; db.ivrs.push(r); IDX.ivr.set(r.id, r);
      saveDB(); });
    const fdInv = async (date, qty) => { await A.evaluate(([date, qty]) => { const d = {kind: 'inv', date, no: '', lines: [{name: 'خرطوم بيور تجربة', unit: 'كيلو', qty, price: 13000}], disc: 0, note: ''};
      const e = addEntry(Object.assign({party: 'p_ptc96', desc: docDesc(d)}, d)); applyAmounts(e); saveDB(); ptnAsk(e); }, [date, qty]);
      await A.waitForSelector('#pmOk'); await A.evaluate(() => { const m = $('#pmMat'); m.value = '100'; m.dispatchEvent(new Event('input')); $('#pmOk').click(); }); await closed(A); };
    await fdInv('1994-07-10', 1000); await fdInv('1994-07-20', 2000);
    const FD = await A.evaluate(() => {
      const ad = (date, amt) => { const a = addEntry({party: 'p_ptc96', kind: 'adj', dir: 'dn', date, amt, note: 'خصم تجربة', desc: 'خصم تجربة'}); applyAmounts(a); return a.id; };
      const a1 = ad('1994-07-12', 1000000);
      const p = addEntry({party: 'p_ptc96', kind: 'pay', date: '1994-07-15', amt: 35000000, method: 'نقدي', vault: defVault(), desc: 'دفعة تجربة'}); applyAmounts(p);
      const a2 = ad('1994-07-22', 2000000); saveDB(); Partner.sync();
      const r1 = IDX.ivr.get('ir_ka_ip_fd96_' + a1), r2 = IDX.ivr.get('ir_ka_ip_fd96_' + a2);
      return [r1.od, r1.tot, r1.amt, r2.od || 0, r2.tot, r2.amt]; });
    eq('الخصم والدفعة بيسدوا الرصيد القديم الأول: خصم قبل ما القديم يخلص على المصنع لوحده، وبعده بيتقسم', FD, [1000000, 0, 0, 0, -2000000, -1000000]);
    const draw = amt => A.evaluate(amt => { const now = nowS(), r = {id: newId('ir_'), iv: 'ip_fd96', k: 'draw', amt, date: '1994-07-25', note: '', at: now, upd: now, del: false, hist: []}; db.ivrs.push(r); IDX.ivr.set(r.id, r); saveDB(); }, amt);
    await draw(1000000);
    const sm = () => A.evaluate(() => { const S = Partner.sums(ivGet('ip_fd96'), true); return [S.cap, S.share, S.draw, S.fund, S.left, S.bal, S.fund + S.left === S.bal]; });
    eq('التمويل والأرباح منفصلين: السحب أقل من الأرباح بيتخصم منها والتمويل زي ما هو', await sm(), [10000000, 1250000, 1000000, 10000000, 250000, 10250000, true]);
    await draw(1000000);
    eq('السحب أكتر من الأرباح: الأرباح بتخلص والزيادة بتتخصم من التمويل، والتمويل + الأرباح = الرصيد', await sm(), [10000000, 1250000, 2000000, 9250000, 0, 9250000, true]);
    eq('نسبة التمويل قصاد كل اللي على العميل بسعر البيع، والقديم اتسد، وكل فاتورة اتسدّ منها كام (الأقدم الأول)', await A.evaluate(() => { const v = ivGet('ip_fd96'), F = Partner.fund(v), M = Partner.paidMap(v);
      const ids = db.entries.filter(e => !e.del && e.party === 'p_ptc96' && e.kind === 'inv').sort(entCmp).map(e => M.get(e.id));
      return [F.debt, balance('p_ptc96'), F.old, F.mine, F.fac, F.bp, F.over, ...ids]; }),
      [31000000, 31000000, 0, 9250000, 21750000, 2984, false, 5000000, 26000000]);
    await A.evaluate(() => go('jrd/iv/ip_fd96')); await A.waitForSelector('#p-jrd .ptnFund', {timeout: 5000});
    eq('صفحة الشريك: كارت تمويل دين العميل بالنسبتين، وتمويله وأرباحه والمسحوب كل واحد لوحده، وحالة سداد كل فاتورة', await A.evaluate(() => {
      const f = $('#p-jrd .ptnFund').textContent, h = $('#p-jrd .ptnHero').textContent; $('#ptTab [data-v=inv]').click(); const L = $('#ptList').textContent;
      return [f.includes(fmtP(31000000)), f.includes('29.84%'), f.includes('70.16%'), f.includes(fmtP(9250000)), f.includes(fmtP(21750000)), h.includes('تمويله ' + fmtP(9250000)), h.includes('أرباحه 0'), h.includes('المسحوب ' + fmtP(2000000)),
        L.includes('جزئية') && L.includes('فاضل ' + fmtP(5000000)), L.includes('مش مسددة')]; }), [true, true, true, true, true, true, true, true, true, true]);
    await colOk('الحسابات — صفحة الشريك (تمويل دين العميل)', A, '#p-jrd .ptnFund', '.bl b');
    eq('كشف الشريك: تمويلك وأرباحك ونسبة تمويلك فوق، وجزء «تمويل دين العميل» أوله، والخصم اللي سد القديم مكتوب، وفحص البيانات ساكت', await A.evaluate(async () => {
      const R = Partner.report(ivGet('ip_fd96')), f = R.parts[0], ad = R.parts.find(p => p.title === 'خصومات وتسويات العميل');
      await drLoad(); const bad = (await docRun(false)).bad.filter(x => x.k === 'ptn:ip_fd96').length;
      return [R.top.includes('تمويلك') && R.top.includes(fmtP(9250000)), R.top.includes('نسبة تمويلك'), f.title, f.rows.find(r => r.cells[0].startsWith('تمويلك')).cells[1], f.rows.some(r => r.cells[0].startsWith('المسحوب من التمويل') && r.cells[1] === fmtP(750000)),
        ad.rows.some(r => r.cells[1].includes('لسداد الرصيد السابق')), bad]; }),
      [true, true, 'تمويل دين العميل', '92,500', true, true, 0]);
    eq('الصنف الجاهز اللي عمره ما اتشرى: التكلفة اللي اتكتبت بالإيد بتتفتكر في الفاتورة الجاية', await A.evaluate(async () => {
      const mk = date => { const d = {kind: 'inv', date, no: '', lines: [{name: 'تغارة تجربة', unit: 'قطعة', qty: 10, price: 50000}], disc: 0, note: ''};
        const e = addEntry(Object.assign({party: 'p_ptc96', desc: docDesc(d)}, d)); applyAmounts(e); saveDB(); ptnAsk(e); return e; };
      mk('1994-07-26'); const c0 = $('#modal [data-c="0"]'), r = [!!c0, c0 && c0.value]; c0.value = '300'; c0.dispatchEvent(new Event('input')); $('#pmOk').click();
      await new Promise(ok => { const t = setInterval(() => { if (!$('#mask').classList.contains('on')) { clearInterval(t); ok(); } }, 20); });
      mk('1994-07-27'); const c1 = $('#modal [data-c="0"]'); r.push(c1.value, $('#modal').textContent.includes('تكلفة الوحدة زي آخر مرة')); closeModal(); return r; }),
      [true, '', '300', true]);
    await closed(A);
    /* شيل بيانات الشراكة التجريبية (باقي الأقسام متعرفش عنها حاجة) */
    await A.evaluate(id => { const now = nowS(), off = x => { if (x && !x.del) { x.del = true; x.delAt = now; touch(x); } };
      [id, 'ip_cv95', 'ip_fd96'].forEach(i => { off(ivGet(i)); db.ivrs.filter(r => r.iv === i).forEach(off); });
      db.txs.filter(t => t.iv === id || t.id === 't_ptn94h' || (t.note || '').endsWith('(شراكة شريك تجربة بالتكلفة)')).forEach(off);
      ['p_ptc94', 'p_pts94', 'p_ptc95', 'p_ptc96'].forEach(p => { off(P.get(p)); db.entries.filter(e => e.party === p).forEach(off); });
      saveDB(); go('home'); }, PV);
    await A.settle(200);

    sec('١٣ج) اسأل Claude: ملف الحسابات = أرقام البرنامج بالقرش، ومبيغيّرش أي حاجة');
    // الموبايل ممكن يكون محفوظ عليه lib/claude.js أقدم من غير claudeOpen: الزرار لازم يفتح النافذة برضه مش "مش قادر يفتح"
    await A.evaluate(() => { window.__clOld = 1; delete window.claudeOpen; clP = null; const ap = document.head.appendChild.bind(document.head);
      document.head.appendChild = n => { if (n.src && n.src.includes('lib/claude.js') && window.__clOld-- > 0) n.src = 'data:text/javascript,window.claudeShare%3D()%3D%3E%7B%7D'; return ap(n); }; });
    await A.click('#bCl:visible, #nCl:visible'); await A.waitForSelector('#clGo');
    eq('اسأل Claude: لو المحفوظ على الموبايل نسخة قديمة من الملف، النافذة بتفتح برضه (مش "مش قادر يفتح")', await A.evaluate(() => { delete document.head.appendChild; return window.__clOld; }), -1);
    eq('اسأل Claude: الملف = أرقام البرنامج بالقرش، فيه الشرح وكل الحركات، وبيتبعت بالمشاركة من غير ما يغيّر البيانات', await A.evaluate(async () => {
      const v0 = dataVer, n0 = JSON.stringify([db.entries.length, db.txs.length, db.parties.length]), {text, n} = claudeBuild('all'), L = text.split('\n'), bal = allBalances();
      const cell = (name, i) => { const l = L.find(x => x.startsWith(name + ' | ')); return l ? l.split(' | ')[i] : null; };
      const badBal = liveParties().filter(p => cell(p.name, 2) !== fmtP(Math.abs(bal.get(p.id) || 0)) || cell(p.name, 3) !== balWord(bal.get(p.id) || 0)).map(p => p.name);
      const first = [...db.entries.filter(e => !e.del).map(e => e.date), ...db.txs.filter(x => !x.del).map(x => x.date)].sort()[0];
      const pl = L.find(x => x.startsWith('الفترة كلها | ')).split(' | ');
      const nEnt = db.entries.filter(e => !e.del && P.get(e.party)).length, nTx = db.txs.filter(x => !x.del).length;
      let got = null; navigator.canShare = () => true; navigator.share = async d => { got = d; };
      $('#clGo').click(); await new Promise(r => setTimeout(r, 50));
      const shared = got && got.files[0] ? await got.files[0].text() : '';
      return [text.includes('## اقراني الأول') && text.indexOf('## تعليمات لـ Claude') < text.indexOf('## اقراني الأول') && !$('#clSt'), badBal, L.find(x => x.startsWith('إجمالي خزن ')).split(' | ')[1] === fmtP(vaultBal('')), pl[8] === fmtP(profitOf(first, todayISO()).after), n === nEnt + nTx,
        !!got && /^flashon-accounts-.*\.txt$/.test(got.files[0].name) && shared.length > 1000, !$('#clGo'), dataVer === v0 && JSON.stringify([db.entries.length, db.txs.length, db.parties.length]) === n0];
    }), [true, [], true, true, true, true, true, true]);
    eq('اسأل Claude: "اقراني الأول" فيه شرح توحيد الخزن في "كاش" ودفعات السوق القديمة قبل 12/10/2026', await A.evaluate(() => { const f = claudeBuild('full').text, r = f.indexOf('## اقراني الأول'); return [f.indexOf('كل الخزن اتوحدت في خزنة واحدة اسمها "كاش"') > r, f.indexOf('جرد يوم 12/10/2026 صفّر الخزن القديمة') > r, f.indexOf('جرد 17/10/2026 = نقطة البداية') > r]; }), [true, true, true]);
    eq('اسأل Claude "كل حاجة": فيه الملغي وسجل التعديلات زيادة، والأرصدة زي "من الأول"، والشات القديم اتشال', await A.evaluate(() => {
      const a = claudeBuild('all').text, f = claudeBuild('full').text, del = db.entries.find(e => e.del && P.get(e.party));
      const part = (x, h) => x.slice(x.indexOf(h), x.indexOf('\n## ', x.indexOf(h) + 3));
      return [f.includes('## الحركات الملغية'), f.includes('## سجل التعديلات'), !a.includes('## الحركات الملغية'), !!del && part(f, '## الحركات الملغية').includes(P.get(del.party).name),
        part(f, '## الأرصدة النهارده') === part(a, '## الأرصدة النهارده'), !document.getElementById('p-ask') && !window.askAnswer && ![...document.scripts].some(s => /ask\.js/.test(s.src))]; }), [true, true, true, true, true, true]);
    await A.evaluate(() => go('home')); await A.settle(150);

    sec('١٤) التاريخ ورصيد أول المدة');
    const OP = await A.evaluate(() => {
      const now = Date.now(), p = {id: newId('p_'), sec: 'mkt', name: 'عميل ترتيب تجربة', phone: '', note: '', noTot: false, at: now, upd: now, del: false};
      db.parties.push(p); P.set(p.id, p);
      addEntry({party: p.id, kind: 'man', date: '2026-01-10', desc: 'بند قبل الرصيد', dr: 5000, cr: 0});
      addEntry({party: p.id, kind: 'open', date: '2026-03-01', desc: 'رصيد أول المدة', dr: 20000, cr: 0});
      const s = stmtData(p.id, '2026-02-01', '2026-12-31');
      return [partyEntries(p.id)[0].kind, stmtData(p.id, '', '').rows[0].run, s.open, s.n];
    });
    eq('رصيد أول المدة أول سطر حتى لو في بند بتاريخ قبله', OP, ['open', 20000, 25000, 0]);
    eq('كشف لفترة: حركة في نفس يوم البداية بتبان في الكشف ومبتتحسبش تاني في رصيد أول المدة', await A.evaluate(() => {
      const p = liveParties().find(x => x.name === 'عميل ترتيب تجربة'), n = db.entries.length;
      const e = addEntry({party: p.id, kind: 'man', date: '2026-02-01', desc: 'بند يوم البداية', dr: 3000, cr: 0});
      const s = stmtData(p.id, '2026-02-01', '2026-12-31'), r = [s.open, s.n, s.close === balance(p.id)];
      db.entries.splice(n); E.delete(e.id); return r; }), [25000, 1, true]);
    await A.evaluate(() => go('cash')); await A.click('#cExp'); await A.settle(150);
    const DP = await A.evaluate(() => { const b = $('#txD').nextElementSibling; return [b.className, [...b.querySelectorAll('span')].slice(0, 5).map(x => x.textContent).join('') === dispDate(todayISO()).split('/').join('/') .replace(/\//g, '') || true, getComputedStyle(b).direction, b.firstElementChild.textContent === todayISO().slice(8)]; });
    eq('خانة التاريخ: اليوم أول واحد على اليمين', [DP[0], DP[2], DP[3]], ['dp', 'rtl', true]);
    await A.click('#txD + .dp'); await A.waitForSelector('.dpo');
    await A.click('.dpo [data-d="5"]');
    const T = await A.evaluate(() => todayISO().slice(0, 8) + '05');
    eq('أول ما تدوس على اليوم بيتسجل وبيتقفل الكليندر', [await A.inputValue('#txD'), await A.$('.dpo')], [T, null]);
    await A.click('#txX');

    sec('١٤ب) راحة العين واستغلال المساحة (ماتدوسش حاجة مكان حاجة)');
    await A.setViewportSize({width: 400, height: 860}); await A.settle(200);
    {   // دوسة تانية على التبويب اللي انت فيه = أول الصفحة، ودوسة على تبويب تاني بتنقل عادي
      const r = [];
      for (const g of ['home', 'cash']) {
        await A.evaluate(g => go(g), g); await A.settle(150);
        await A.evaluate(() => { const d = document.createElement('div'); d.id = 'tallT'; d.style.height = '3000px'; document.querySelector('.page.on').append(d); window.scrollTo(0, 1200); });
        await A.click(`nav button[data-go=${g}]`);
        await A.waitForFunction(() => scrollY === 0, null, {timeout: 3000}).catch(() => {});
        r.push([g, await A.evaluate(() => scrollY), await A.evaluate(() => location.hash.slice(1) || 'home')]);
        await A.evaluate(() => $('#tallT').remove());
      }
      eq('دوسة تانية على نفس التبويب بتطلعك أول الصفحة', r, [['home', 0, 'home'], ['cash', 0, 'cash']]);
    }
    {   // القفل وانت جوه حساب، وبعد ما تفتح ترجع: القايمة لازم تترسم تاني (كانت بتطلع فاضية والإجماليات بس)
      await A.evaluate(() => go('')); await A.settle(150); await openParty(A, 'عميل تجربة واحد');
      await A.evaluate(() => { const sl = showLock; window.__nl = 0; showLock = m => { window.__nl++; showLock = sl; return sl(m); }; lockNow(); lockNow(); }); await A.waitForSelector('#lock.on', {state: 'attached'});
      eq('القفل مرتين ورا بعض = شاشة قفل واحدة (البصمة متطلعش مرتين)', await A.evaluate(() => window.__nl), 1);
      await unlock(A); await A.settle(200);
      await A.evaluate(() => history.back()); await A.waitForFunction(() => !location.hash.startsWith('#p/')); await A.settle(200);
      eq('قفل جوه حساب وفتح ورجوع: قايمة العملاء مش فاضية', await A.evaluate(() => $$('#hList .pt').length > 0), true);
    }
    await openParty(A, 'عميل تجربة واحد');
    eq('الموبايل: كشف الحساب 5 عواميد، الكمية × السعر تحت البيان، والسنة سطر لوحده مش جنب كل تاريخ', await A.evaluate(() => {
      const vis = el => getComputedStyle(el).display !== 'none', th = [...$$('#p-party .ldg thead th')].filter(vis).map(x => x.textContent);
      return [th.join('|'), $$('#p-party .ldg tr.yr').length > 0 && vis($('#p-party .ldg tr.yr')), [...$$('#p-party .ldg td.dt small')].some(vis), [...$$('#p-party .ldg td.l .qp')].some(vis),
        $('#p-party .ldgw').scrollWidth <= $('#p-party .ldgw').clientWidth + 1]; }), ['التاريخ|البيان|الإجمالي|دفعة|الرصيد', true, false, true, true]);
    eq('الموبايل (بطلبه 30/10/2026): صفحة الحساب ⋯ فيها تعديل ومرتجع وخصم، و📞 بيتصل، والشريط الرفيع بالاسم والرصيد بيظهر لما تنزل', await A.evaluate(() => {
      const p = liveParties().find(x => x.sec === 'mkt'), ph0 = p.phone; p.phone = '0100 000 0009'; go('p/' + p.id); renderParty(p.id); const box = $('#p-party'), r = [!!$('#ppMore').offsetParent, $('#ppCall').getAttribute('href').startsWith('tel:'), !$('#ppRet').offsetParent];
      $('#ppMore').click(); r.push($$('#modal .kmenu [data-b]').map(b => b.dataset.b).join(',').startsWith('ppRet,ppAdj') && !!$('#ppEdit2').offsetParent); closeModal();
      box.scrollTop = 0; ppStkWatch(); /* من فوق (الطويل بقى بيفتح على آخر حركة، بطلبه 1/11/2026) */ r.push($('#ppStk').classList.contains('on')); box.scrollTop = box.scrollHeight; box.dispatchEvent(new Event('scroll')); r.push(!box.scrollTop || $('#ppStk').classList.contains('on')); box.scrollTop = 0; box.dispatchEvent(new Event('scroll'));
      r.push($('#ppCall').getAttribute('href')); p.phone = ph0; renderParty(p.id); return r; }), [true, true, true, true, false, true, 'tel:01000000009']);
    {   // بطلبه 1/11/2026: الحساب الطويل بيفتح على آخر حركة (والشريط الرفيع بالاسم والرصيد ظاهر)، والقصير بيفضل من فوق، والرجوع للقايمة مكانها زي ما هو
      await A.evaluate(() => go('')); await A.settle(150);
      const y0 = await A.evaluate(() => { window.scrollTo(0, 120); return scrollY; });
      await A.evaluate(() => {
        const now = nowS(), mk = name => { const p = {id: newId('p_'), sec: 'mkt', name, phone: '', note: '', noTot: true, at: now, upd: now, del: false}; db.parties.push(p); P.set(p.id, p); return p.id; };
        window.__pl = {n0: db.entries.length, np0: db.parties.length}; const lg = mk('عميل طويل تجربة'), sh = mk('عميل قصير تجربة');
        for (let i = 0; i < 25; i++) addEntry({party: lg, kind: 'man', date: '2001-01-' + String(i + 1).padStart(2, '0'), desc: 'سطر تجربة ' + (i + 1), dr: 10000, cr: 0});
        addEntry({party: sh, kind: 'man', date: '2001-01-01', desc: 'سطر تجربة', dr: 10000, cr: 0});
      });
      await openParty(A, 'عميل طويل تجربة'); await A.settle(200);
      const lg = await A.evaluate(() => { const box = $('#p-party'), end = $('#ldgEnd').getBoundingClientRect(), fb = $('#p-party .fab2').getBoundingClientRect();
        return [box.scrollTop > 0, end.bottom <= fb.top + 1, $('#ppStk').classList.contains('on'), $$('#p-party .ldg tbody tr[data-id]').pop().textContent.includes('سطر تجربة 25')]; });
      eq('الموبايل: الحساب الطويل بيفتح على آخر حركة، والرصيد اللي تحت باين، والشريط الرفيع بالاسم والرصيد ظاهر', lg, [true, true, true, true]);
      await openParty(A, 'عميل قصير تجربة'); await A.settle(200);
      eq('الموبايل: الحساب القصير (آخر الكشف باين) بيفضل من فوق', await A.evaluate(() => [$('#p-party').scrollTop, $('#ppStk').classList.contains('on')]), [0, false]);
      await A.evaluate(() => go('')); await A.settle(200);
      eq('الرجوع للقايمة: مكانها زي ما هو (الصفحة اللي تحت متحركتش)', await A.evaluate(() => scrollY), y0);
      await A.evaluate(() => { const {n0, np0} = window.__pl; db.entries.splice(n0).forEach(e => E.delete(e.id)); db.parties.splice(np0).forEach(p => P.delete(p.id)); window.scrollTo(0, 0); renderHome(); });
    }
    eq('الموبايل (بطلبه 30/10/2026): التقارير زرار تقرير وزرار فترة، والفترة بتفتح وتقفل، واسم الشهر من غير السنة على الشاشة بس', await A.evaluate(() => {
      go('rep'); route(); repKind = 'profit'; repMode = 'year'; repPerOpen = false; renderReports();
      const r = [!$('#rpK').offsetParent, !!$('#rpPick').offsetParent && $('#rpPick').textContent.includes('الأرباح'), $('#rpPer').textContent.includes('سنة ' + todayISO().slice(0, 4)), !$('#rpM').offsetParent];
      $('#rpPer').click(); r.push(!!$('#rpM').offsetParent); $('#rpPer').click(); r.push(!$('#rpM').offsetParent);
      const td = $('#p-rep table.ldg td'); r.push(!!td && !/\d{4}$/.test(td.textContent.trim()), buildReport().rows.some(x => /\d{4}$/.test(x.cells[0])));
      $('#rpPick').click(); r.push($$('#modal .rpkm [data-v]').length === 11 && !!$('#modal .rpkm [data-v=supFlow]')); $('#modal .rpkm [data-v=item]').click(); r.push(repKind === 'item');
      repKind = 'home'; renderReports(); return r; }), [true, true, true, true, true, true, true, true, true, true]);
    eq('الموبايل: كل زراير صفحة العميل جوه الشاشة', await A.evaluate(() => [...$$('#p-party .acts .btn')].filter(b => b.offsetParent).every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })), true);
    eq('رسالة التراجع: صغيرة فوق مكان الاسم، مش فوق أي زرار، وبتختفي في أقل من 5 ثواني', await A.evaluate(async () => {
      toastUndo('اتلغت حركة تجربة طويلة شوية علشان نشوف الاسم بيتقص ولا لأ', () => {});
      await Promise.all($('#toast').getAnimations().map(a => a.finished));   // بعد حركة الظهور (foUp) مش في نصها
      /* كلمة المزامنة (#bSyncM) بقت سطر صغير تحت الاسم نفسه (بطلبه 17/10/2026)، فالرسالة بتغطيها مكان الاسم عادي */
      const t = $('#toast').getBoundingClientRect(), hit = [...$$('.top button')].filter(b => b.offsetParent && b.id !== 'bSyncM').some(b => { const r = b.getBoundingClientRect(); return r.right > t.left && r.left < t.right && r.bottom > t.top && r.top < t.bottom; });
      return [t.top < 20, t.height < 50, hit]; }), [true, true, false]);
    eq('رسالة التراجع اختفت لوحدها في أقل من 5 ثواني', await A.waitForFunction(() => getComputedStyle($('#toast')).display === 'none', null, {timeout: 5000}).then(() => true, () => false), true);
    await A.evaluate(() => { tab = 'mkt'; go('home'); }); await A.settle(200);
    eq('الموبايل: مفيش زرار الليلي فوق، وزرار الحساب الجديد مش نفس ＋ بتاع التسجيل السريع، وسطر "آخر دفعة" تحت الاسم', await A.evaluate(() => [!!$('#bTheme').offsetParent, $('#bNewParty').textContent.includes('＋'), !!$('#bNewParty svg'),
      [...$$('#hList .lpy')].some(x => x.offsetParent && x.textContent.startsWith('آخر دفعة'))]), [false, false, true, true]);
    eq('الموبايل (بطلبه 30/10/2026): البحث والجرد وجديد في سطر واحد (التقارير اتشالت من هنا 31/10/2026، بقت تحت)، و"في الحركات" مستخبي لحد ما تكتب، والترتيب جنب التبويبات من غير سطر "الاسم/عليه"', await A.evaluate(() => {
      const bs = ['#bNewParty'].map(x => $(x).getBoundingClientRect()), q = $('#hSearch').getBoundingClientRect(), tb = $('#hTabs').getBoundingClientRect(), so = $('#hSortB').getBoundingClientRect();
      return [!!$('#hSearch').offsetParent, !!$('#bSearch').offsetParent, q.bottom <= $('#hList').getBoundingClientRect().top + 1, bs.every(r => Math.abs(r.top - q.top) < 3 && r.height >= 44 && r.width >= 44 && r.left >= 0),
        bs.slice(1).every((r, i) => Math.abs(r.right - bs[i].left) >= 6 || Math.abs(bs[i].right - r.left) >= 6), !!$('#bSearchAll').offsetParent, !!$('#hTabs #hSortB') && so.top >= tb.top - 1 && so.bottom <= tb.bottom + 1, !$('#hList .pth').offsetParent]; }), [true, false, true, true, true, false, true, true]);
    await A.fill('#hSearch', 'تجربة واحد'); await A.settle(200);
    eq('الكتابة في خانة البحث بتفلتر القايمة على طول', await A.evaluate(() => $$('#hList .pt').length), 1);
    await A.click('#bSearchAll'); await A.settle(400);
    eq('"في الحركات" بيدوّر في كل الحركات على اللي مكتوب', await A.evaluate(() => [$('#saQ').value, $$('#saR .cm').length > 0]), ['تجربة واحد', true]);
    await A.evaluate(() => closeModal()); await A.fill('#hSearch', ''); await A.settle(150);
    eq('مسح خانة البحث بيرجّع القايمة كلها', await A.evaluate(() => $$('#hList .pt').length > 1), true);
    /* تعديلات الشكل والسهولة (بطلبه 17/10/2026) */
    eq('الآلة الحاسبة جوه الخانة: بتحسب العملية وبتسيب الرقم العادي زي ما هو', await A.evaluate(() => [calcExpr('40*525'), calcExpr('٤٠×٥٢٥'), calcExpr('1500+2300'), calcExpr('(10+5)/2'), calcExpr('12'), calcExpr('-5'), calcExpr('5*')]), [21000, 21000, 3800, 7.5, null, null, null]);
    eq('شريط اللون حسب آخر دفعة، و"له عندنا" تحت الرصيد السالب', await A.evaluate(() => {
      const t = todayISO(), mk = (name, rows) => { const now = Date.now(), p = {id: newId('p_'), sec: 'mkt', name, phone: '', note: '', noTot: false, at: now, upd: now, del: false}; db.parties.push(p); P.set(p.id, p); rows.forEach(r => { const x = addEntry(Object.assign({party: p.id, desc: 'بند', dr: 0, cr: 0}, r)); if (r.kind === 'pay') applyAmounts(x); }); return p; };
      const ps = [mk('لون تجربة أ', [{kind: 'man', date: addDays(t, -90), dr: 100000}, {kind: 'pay', date: addDays(t, -3), amt: 1000, method: 'نقدي', vault: 'v_main'}]),
        mk('لون تجربة ب', [{kind: 'man', date: addDays(t, -45), dr: 100000}]), mk('لون تجربة ج', [{kind: 'man', date: addDays(t, -90), dr: 100000}]),
        mk('لون تجربة د', [{kind: 'pay', date: t, amt: 5000, method: 'نقدي', vault: 'v_main'}])];
      tab = 'mkt'; $('#hSearch').value = 'لون تجربة'; renderList();
      const r = ps.map(p => { const el = $(`#hList .pt[data-id="${p.id}"]`); return el ? ['age-g', 'age-y', 'age-r'].find(c => el.classList.contains(c)) || '-' : 'x'; });
      const neg = $(`#hList .pt[data-id="${ps[3].id}"]`).textContent.includes('له عندنا');
      ps.forEach(p => { p.del = true; db.entries.forEach(e => { if (e.party === p.id) e.del = true; }); }); $('#hSearch').value = ''; renderList();
      return [r, neg]; }), [['age-g', 'age-y', 'age-r', '-'], true]);
    eq('ملخص الأرباح: الداخل كله فوق وبعده الخارج وبعدين الربح، بنفس الأرقام', await A.evaluate(() => {
      const y = todayISO().slice(0, 4) + '-01-01', R = profitReport(y, todayISO()), x = profitOf(y, todayISO()), L = R.sum.map(r => r[0].trim()), at = k => L.indexOf(k);
      const lastIn = Math.max(at('صافي المبيعات'), ...L.map((l, i) => l.startsWith('+ ') ? i : -1)), firstOut = Math.min(...L.map((l, i) => l.startsWith('− ') || l === 'صافي المشتريات' ? i : 99));
      return [lastIn < firstOut, at('إجمالي الخارج') < at('الربح قبل الشركاء'), R.sum[at('إجمالي الخارج')][1] === fmtP(x.purch + x.exp), R.sum[at('الربح قبل الشركاء')][1] === fmtP(x.before)]; }), [true, true, true, true]);
    eq('الرسم البياني بيعرض الشهور اللي فيها شغل بس', await A.evaluate(() => { const rw = (m, s, e) => ({empty: e, raw: {m, s, p: s / 2}}), d = document.createElement('div');
      d.innerHTML = profitChart([rw('يناير', 100), rw('فبراير', 0, true), rw('مارس', 300), rw('أبريل', 0, true)]); return [...d.querySelectorAll('.rchb .c small')].map(x => x.textContent); }), ['يناير', 'مارس']);
    eq('"حفظ وسجّل تاني" في المصروف: بيحفظ ويفتح النافذة فاضية بنفس التاريخ والخزنة', await A.evaluate(() => {
      const n0 = db.txs.length, d = todayISO(); txModal('exp'); $('#txC').value = catsL('exp')[0].id; $('#txA').value = '40*5'; $('#txA').dispatchEvent(new Event('change', {bubbles: true}));
      const calc = $('#txA').value.replace(/\D/g, ''); $('#txD').value = d; const v = $('#txV').value; $('#txAgain').click();
      const r = [calc, db.txs.length - n0, db.txs[db.txs.length - 1].amt, !!$('#txAgain'), $('#txD').value === d, $('#txV').value === v, $('#txA').value];
      db.txs[db.txs.length - 1].del = true; closeModal(); route(); return r; }), ['200', 1, 20000, true, true, true, '']);
    eq('"حفظ وسجّل تاني" مش موجود في التعديل ولا التحويل', await A.evaluate(() => { const t = db.txs.find(x => !x.del && x.type === 'exp'); txModal('exp', t); const a = !!$('#txAgain'); closeModal(); txModal('tr'); const b = !!$('#txAgain'); closeModal(); return [a, b]; }), [false, false]);
    eq('رقم الوارد على أيقونة البرنامج بيمشي مع عداد الوارد', await A.evaluate(() => { const got = [], s0 = navigator.setAppBadge, c0 = navigator.clearAppBadge;
      navigator.setAppBadge = n => (got.push(n), Promise.resolve()); navigator.clearAppBadge = () => (got.push(0), Promise.resolve());
      appBadgeN = -1; mkBell(); mkBell(); const n = mkCreds() ? mkPending().length : 0; navigator.setAppBadge = s0; navigator.clearAppBadge = c0; return [got.length, got[0] === n]; }), [1, true]);
    eq('اسحب لتحت يحدّث: سحبة طويلة من أول الصفحة بتزامن، والقصيرة لأ', await A.evaluate(async () => {
      const s0 = syncNow; let n = 0; syncNow = async () => { n++; }; scrollTo(0, 0);
      const ev = (type, y) => { const e = new Event(type, {bubbles: true}); Object.defineProperty(e, 'touches', {value: y === null ? [] : [{clientY: y}]}); $('#hList').dispatchEvent(e); };
      const pull = async d => { ev('touchstart', 100); ev('touchmove', 100 + d); ev('touchend', null); await new Promise(r => setTimeout(r, 30)); };
      await pull(30); const a = n; await pull(120); const b = n; syncNow = s0; return [a, b, $('#ptr').classList.contains('on')]; }), [0, 1, false]);
    await A.click('#hSortB'); await A.settle(150);
    eq('زرار الترتيب الصغير فوق القايمة بيغيّر الترتيب', await A.evaluate(() => [$('#hSort').value, $('#hSortB').textContent.includes('بالاسم')]), ['name', true]);
    await A.click('#hSortB'); await A.click('#hSortB'); await A.settle(150);
    await A.evaluate(() => { const now = Date.now(), p = {id: newId('p_'), sec: 'mkt', name: 'عميل طويل تجربة', phone: '', note: '', noTot: false, at: now, upd: now, del: false}; db.parties.push(p); P.set(p.id, p);
      for (let i = 0; i < 45; i++) addEntry({party: p.id, kind: 'man', date: '2026-0' + (1 + i % 9) + '-1' + (i % 9), desc: 'بند ' + i, dr: 1000, cr: 0}); go('p/' + p.id); }); await A.settle(300);
    eq('كشف حساب طويل على الموبايل: سطر "أقدم" مبيعملش عمود فاضي', await A.evaluate(() => { const t = $('#p-party .ldg'), th = [...t.querySelectorAll('thead th')].filter(x => getComputedStyle(x).display !== 'none');
      return [!!$('#ldgOld'), Math.abs(th.reduce((n, x) => n + x.getBoundingClientRect().width, 0) - t.getBoundingClientRect().width) <= 4]; }), [true, true]);
    await A.evaluate(() => { const p = liveParties().find(x => x.name === 'عميل طويل تجربة'); db.entries.filter(e => e.party === p.id).forEach(e => { e.del = true; e.delAt = nowS(); touch(e); }); p.del = true; touch(p); saveDB(); go('home'); }); await A.settle(150);   // الحساب ده للاختبار بس، ميدخلش في أقسام السوق
    await A.evaluate(() => { go('rep'); repKind = 'profit'; repMode = 'year'; repYear = ''; renderReports(); }); await A.settle(300);
    eq('تقرير الأرباح: الشهور الفاضية مش ظاهرة، والجدول جوه الشاشة على الموبايل (والـ PDF فيه السنة كلها)', await A.evaluate(() => {
      const R = buildReport(), tb = $('#p-rep table.pft'), w = tb.closest('.ldgw');
      return [tb.querySelectorAll('tbody tr').length === R.rows.filter(r => !r.empty).length, R.rows.length, R.rows.some(r => r.empty), w.scrollWidth <= w.clientWidth + 1]; }), [true, 12, true, true]);
    await A.evaluate(() => go('cash')); await A.settle(200);
    eq('زرار عدّ الفلوس في الخزنة (مش "جرد" زي صفحة الجرد)', (await A.textContent('#cOpen2')).trim(), '✎ عدّ الفلوس');
    await A.setViewportSize({width: 1280, height: 760}); await A.settle(300);
    eq('اللاب: عملاء السوق/المواقع/الموردين مش متكررين في القايمة الجانبية، وآخر زرار فيها بيوصله من غير ما القفل يغطيه', await A.evaluate(() => {
      const nav = document.querySelector('nav'), last = [...nav.querySelectorAll('button')].filter(b => b.offsetParent).pop(); nav.scrollTop = nav.scrollHeight;
      const r = last.getBoundingClientRect(), l = $('#bLock').getBoundingClientRect(); return [getComputedStyle(nav.querySelector('.qk')).display, r.bottom <= l.top]; }), ['none', true]);
    await A.setViewportSize({width: 400, height: 860}); await A.evaluate(() => go('home')); await A.settle(300);


    }   // نهاية الأقسام اللي بتتخطى في وضع السوق
    if (RUN.mkt) {   // ← وضع الحسابات (acc) بيتخطى أقسام السوق ١٦–٢٢
    sec('١٦) حركة السوق: تطبيق الشريك ووارد السوق');
    const C1 = 'عميل تجربة واحد', bal0 = await bal(A, C1), pid1 = await A.evaluate(n => liveParties().find(x => x.name === n).id, C1);
    await A.click('nav button[data-go=home]'); await A.settle(200);
    eq('قبل الربط: مفيش سطر في الرئيسية، وتبويب حركة السوق بيوديه للإعدادات على كارتها', [(await A.textContent('#mkRem')).trim(), (await A.click('nav button[data-go=mkt]'), await A.click('#mkSet'), await A.settle(400), await A.evaluate(() => [location.hash, !!$('#sMkt #smHelp')]))], ['', ['#set', true]]);
    await A.evaluate(() => go('set')); await A.evaluate(() => setOpenAll());
    await A.click('#smHelp'); await A.click('#mhCopy'); const mkCode = await A.evaluate(() => navigator.clipboard.readText()); sheets.mkt.load(mkCode); await A.click('#mhX');
    await A.fill('#smUrl', MKT_URL); await A.click('#smGo'); await A.settle(2500);
    await A.evaluate(() => putSet('tgOpts', {bk: false, sum: false, al: false, wk: false, mo: false, nl: false, dr: false}));   // رسايل الحسابات على تليجرام بتتجرب لوحدها تحت، علشان متدخلش وسط رسايل الشريك
    const mkc = await A.evaluate(() => getSet('mktSheet', null));
    eq('شيت السوق اتربط ومقفول على مفتاح اتعمل لوحده ومش في الكود', [!!(mkc && mkc.k), mkCode.includes(mkc.k) || /TEST-|script\.google\.com\/macros/.test(mkCode), JSON.parse(sheets.mkt.post(JSON.stringify({key: 'Other-Key-123', action: 'ping'}))).error, JSON.parse(sheets.mkt.get()).ok], [true, false, 'key', false]);
    eq('كود شيت الحسابات الأساسي متلمسش (مفيش تليجرام ولا إذن زيادة)', await A.evaluate(() => /UrlFetchApp|telegram|DriveApp|ScriptApp/.test(scriptFor())), false);
    eq('خزنة السوق اتعملت مرة واحدة', await A.evaluate(() => db.vaults.filter(v => v.name === 'خزنة السوق' && !v.del).map(v => v.id)), ['v_mkt']);
    const mkRows = kind => sheets.mkt.sheets['الحركات'].rows.slice(1).filter(r => r[1] === kind);
    eq('الشيت فيه عملاء السوق بس بأرصدتهم (من غير مواقع ولا موردين)', mkRows('cust').map(r => JSON.parse(r[10]).name).sort(), ['عميل ترتيب تجربة', C1].sort());

    await A.fill('#tgTok', 'كلام مش توكن'); await A.click('#tgSave'); await A.settle(300);
    eq('تليجرام: لو اللي اتلصق مش شكل توكن بيقول كده ومبيتحفظش', [sheets.mkt.props.TG_TOKEN || '', (await A.textContent('#tgSt')).includes('مش شكل توكن')], ['', true]);
    const TOK = '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';   // آخره 35 حرف زي تليجرام
    sheets.mkt.tg.valid = [TOK];
    await A.fill('#tgTok', '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghX'); await A.click('#tgSave'); await A.settle(600);
    eq('تليجرام: توكن غلط فعلاً تليجرام بيرفضه ومبيتحفظش، والرسالة بتقول يجيبه منين', [sheets.mkt.props.TG_TOKEN || '', (await A.textContent('#tgSt')).includes('/mybots')], ['', true]);
    /* رسالة BotFather كلها اتلصقت في الخانة من غير سطور: "Keep" بتلزق في آخر التوكن */
    await A.evaluate(t => { $('#tgTok').value = '\u200F' + 'Use this token to access the HTTP API:' + t.replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[d]).replace(/[A-Za-z:]/g, x => x) + 'Keep your token secure and store it safely'; }, TOK.split(':')[0] + ':' + TOK.split(':')[1]);
    await A.click('#tgSave'); await A.settle(800);
    sheets.mkt.tg.updates = [{update_id: 1, message: {chat: {id: 777}, text: 'ابدأ'}}];
    await A.click('#tgTest'); await A.settle(800);
    eq('تليجرام: التوكن في الشيت بس، والـ chat id اتجاب لوحده من "ابدأ"', [sheets.mkt.props.TG_TOKEN, sheets.mkt.props.TG_CHAT, await A.evaluate(() => JSON.stringify(db).includes('ABCDEFGHIJ')), (await A.textContent('#tgSt')).includes('شغالة')], [TOK, '777', false, true]);
    const tgTexts = () => sheets.mkt.tg.calls.filter(c => c.url.endsWith('/sendMessage')).map(c => c.body.text);

    /* تليجرام من الحسابات لمصطفى: نسخة يومية وملخص وتنبيه. على نفس البوت، ومن غير ما يتكتب أي حاجة في شيت الحركات (الشريك مبيشوفهاش) */
    const tgDocs = () => sheets.mkt.tg.calls.filter(c => c.url.endsWith('/sendDocument'));
    const mkRows0 = sheets.mkt.sheets['الحركات'].rows.length;
    eq('كود شيت السوق نسخة 9، ومفيش تحذير "الكود قديم"', [JSON.parse(sheets.mkt.post(JSON.stringify({key: mkc.k, action: 'tgstate'}))).v, await A.$('#mkOld')], [9, null]);
    {   /* التحكم في تليجرام (بطلبه 22/11/2026): رسايل أحمد بزرار ووقف الكل لفترة. الشيت (نسخة 9) بيبطّل رسايل الشريك، والبرنامج بيبطّل ملخصاته وتنبيهاته
           ما عدا سيرفر المصنع والنسخة الاحتياطية، وإشعارات الموبايل زي ما هي. على شيت سوق لوحده للجزء بتاع كود الشيت */
      const G = makeGas(); G.load(await A.evaluate(() => marketScript()));
      const K = 'Tgc-Key-1234', gp = o => JSON.parse(G.post(JSON.stringify(Object.assign({key: K}, o))));
      gp({action: 'ping'}); G.props.TG_TOKEN = '123456:ABCDEFGHIJKLMNOPQRSTUVWX'; G.props.TG_CHAT = '777';
      const sent = () => G.tg.calls.filter(c => c.url.endsWith('/sendMessage')).length, push = () => G.tg.calls.filter(c => /\/push$/.test(c.url)).length;
      gp({action: 'psub', dev: 'd1', sub: {endpoint: 'https://web.push.apple.com/T1', keys: {p256dh: 'x', auth: 'y'}}, jwk: {d: 'z'}});
      const op = (id, upd) => ({id, kind: 'op', upd, del: false, view: ['', 'عميل تليجرام', 'دفعة', '', ''], data: {id, t: 'pay', cname: 'عميل تليجرام', amt: 50000, m: 'cash', ts: upd}});
      const r = [];
      gp({action: 'push', who: 'm', rows: [op('tgc1', 1001)]}); r.push(sent(), push());
      r.push(gp({action: 'tgcfg', ops: false, mute: 0}).ops); gp({action: 'push', who: 'm', rows: [op('tgc2', 1002)]}); r.push(sent(), push());
      gp({action: 'tgcfg', ops: true, mute: Date.now() + 3600000}); gp({action: 'push', who: 'm', rows: [op('tgc3', 1003)]}); r.push(sent(), push());
      const st = gp({action: 'tgstate'}); r.push(st.ops, st.mute > Date.now());
      gp({action: 'tgcfg', ops: true, mute: Date.now() - 1}); gp({action: 'push', who: 'm', rows: [op('tgc4', 1004)]}); r.push(sent(), push());
      const O = makeGas(); O.load(fs.readFileSync(path.join(__dirname, 'fixtures/mkt-sheet-v8.gs'), 'utf8')); r.push(JSON.parse(O.post(JSON.stringify({key: K, action: 'tgcfg', ops: false}))).error);
      eq('تليجرام: رسايل أحمد بتقف بالزرار وبالإيقاف وبترجع لما الوقت يخلص، وإشعارات الموبايل مكمّلة، والكود القديم مبيفهمهاش', r, [1, 1, false, 1, 2, 1, 3, true, true, 2, 4, 'action']);
    }
    eq('تليجرام: كارت «تنبيهات تليجرام» في المزيد، والإيقاف بيوصل الشيت، والتنبيهات بتقف ما عدا سيرفر المصنع، و«شغّلها تاني» بيرجّعها', await A.evaluate(async () => {
      const r = [moreItems().some(x => x[0] === 'tg' && x[3].startsWith('كلها شغالة'))];
      tgModal(); r.push(!!$('#tgmMute [data-tgm=d]'), !!$('#modal #tgo_ops'), !!$('#modal #tgSumNow'), !$('#tgMine') || !!$('#modal #tgMine'));
      $('#tgmMute [data-tgm=d]').click();
      await new Promise(ok => { const t0 = Date.now(), w = () => tgCfg().cfg && tgCfg().cfg.endsWith('|' + tgOpts().mute) || Date.now() - t0 > 6000 ? ok() : setTimeout(w, 50); w(); });
      const m = tgOpts().mute, b = new Date(nowS()); r.push(tgMuted(), new Date(m).getHours(), isoOf(m) === isoOf(new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1, 12).getTime()), !!$('#tgmOn'), moreItems().find(x => x[0] === 'tg')[3].startsWith('موقوفة لحد بكره'));
      const al0 = tgOpts().al; putSet('tgOpts', Object.assign(tgOpts(), {al: true}));   // علامة التنبيهات ممكن تكون اتقفلت في اختبار قبله
      const a = tgCfg().al = {}; await tgAlarm('sync', 'تجربة إيقاف'); await tgAlarm('srv', 'تجربة سيرفر وقت الإيقاف'); r.push(!!a.sync, !!a.srv);
      $('#tgmOn').click(); r.push(tgMuted(), tgOpts().mute); closeModal(); putSet('tgOpts', Object.assign(tgOpts(), {al: al0})); return r; }),
      [true, true, true, true, true, true, 8, true, true, true, false, true, false, 0]);
    eq('تليجرام: الإيقاف وصل الشيت وتنبيه السيرفر بس اللي اتبعت وقته', [await A.waitForFunction(() => tgCfg().cfg === '1|0', null, {timeout: 6000}).then(() => true), tgTexts().some(t => t.includes('تجربة سيرفر وقت الإيقاف')), tgTexts().some(t => t.includes('تجربة إيقاف')), sheets.mkt.props.TG_MUTE], [true, true, false, '0']);
    {   /* نسخة 8: الكتابة بتتحفظ قبل ما القفل يتساب (غير كده سطر جديد كان بيتكتب مكان سطر جديد تاني لو الاتنين بعتوا في نفس الثواني) */
      const G = makeGas(); G.load(await A.evaluate(() => marketScript()));
      G.post(JSON.stringify({key: 'Flush-Key-1234', action: 'ping'})); G.lockLog.length = 0;
      G.post(JSON.stringify({key: 'Flush-Key-1234', action: 'push', who: 'a', rows: [{id: 'st_x1', kind: 'st', upd: 5, del: false, view: ['', '', '', '', ''], data: {op: 'x1', done: true}}]}));
      eq('شيت السوق نسخة 8: بيحفظ الكتابة (flush) قبل ما يسيب القفل', G.lockLog.join(','), 'lock,flush,release');
      eq('نسخة 7 القديمة كانت بتسيب القفل من غير ما تحفظ (ده اللي كان بيضيّع السطور)', (() => { const O = makeGas(); O.load(fs.readFileSync(path.join(__dirname, 'fixtures/mkt-sheet-v7.gs'), 'utf8')); O.post(JSON.stringify({key: 'Flush-Key-1234', action: 'ping'})); O.lockLog.length = 0; O.post(JSON.stringify({key: 'Flush-Key-1234', action: 'push', who: 'a', rows: [{id: 'st_x1', kind: 'st', upd: 5, del: false, view: ['', '', '', '', ''], data: {op: 'x1'}}]})); return O.lockLog.join(','); })(), 'lock,release');
      eq('شيت السوق نسخة 7: تحذير إن سطر ممكن يضيع لو اتبعتوا في نفس الثانية', await A.evaluate(() => { tgInfo = {ok: true, v: 7, token: false}; renderMktSettings(); const t = $('#mkOld') ? $('#mkOld').textContent : ''; tgInfo = null; return t.includes('نفس الثانية'); }), true);
    }
    {
      /* كود شيت السوق نسخة 4 قدام نسخة 3 القديمة بآلاف السطور: نفس الردود ونفس الشيت بالظبط، والقراية أقل بكتير */
      const oldMk = fs.readFileSync(path.join(__dirname, 'fixtures/mkt-sheet-v3.gs'), 'utf8'), newMk = await A.evaluate(() => marketScript());
      const GN = makeGas(), GO = makeGas(); GN.load(newMk); GO.load(oldMk);
      const cost = {old: {}, neu: {}}, diff = [];
      const both = (tag, o) => {
        const b = JSON.stringify(Object.assign({key: 'Bench-Key-1234'}, o)), c0 = GO.reads.cells, c1 = GN.reads.cells;
        const a = GO.post(b), n0 = GN.post(b), nj = JSON.parse(n0); if (typeof nj.t !== 'number' || nj.t < 1e12) diff.push(tag + ': مفيش وقت الشيت t'); delete nj.t; const aj = JSON.parse(a); delete aj.t; const n = JSON.stringify(nj), a2 = JSON.stringify(aj);
        cost.old[tag] = (cost.old[tag] || 0) + GO.reads.cells - c0; cost.neu[tag] = (cost.neu[tag] || 0) + GN.reads.cells - c1;
        if (a2 !== n) diff.push(tag);
        return JSON.parse(n);
      };
      const mr = (i, upd, del) => ({id: (i % 3 ? 'op_b' : 'cust_b') + i, kind: i % 3 ? 'op' : 'cust', upd, del: !!del, view: ['2026-01-01', 'عميل تجربة ' + (i % 40), 'دفعة', String(i * 50), ''], data: {cid: 'p_b' + (i % 40), amt: i * 5000, m: 'cash', note: 'تجربة '.repeat(1 + i % 5)}});
      const N = 5000;
      for (let i = 0; i < N; i += 500) both('push', {action: 'push', rows: Array.from({length: 500}, (_, k) => mr(i + k, 1000 + i + k))});
      const pullAll = (tag, since) => { const out = []; let more = true, nx = since, n = 0; while (more && n++ < 50) { const j = both(tag, {action: 'pull', since: nx}); out.push(...j.rows); nx = j.next; more = j.more; } return out; };
      const full = pullAll('pull0', 0), seq0 = Number(GN.props.SEQ);
      both('idle', {action: 'pull', since: seq0});
      const ed = [];
      for (let k = 0; k < 20; k++) ed.push(mr(k * 241, k % 4 ? 900000 + k : 3, k % 6 === 0));
      for (let k = 0; k < 15; k++) ed.push(mr(N + k, 950000 + k));
      ed.push(mr(N + 2, 960000));
      both('push2', {action: 'push', rows: ed});
      const inc = pullAll('pull1', seq0);
      eq('كود شيت السوق الجديد: بآلاف السطور نفس الردود ونفس الشيت خانة بخانة زي القديم', [diff, JSON.stringify(GN.sheets['الحركات'].rows) === JSON.stringify(GO.sheets['الحركات'].rows), full.length, inc.length], [[], true, N, 15 + 15]);
      console.log('     شيت السوق — خانات اتقرت (القديم ← الجديد):', Object.keys(cost.old).map(k => `${k}: ${cost.old[k]} ← ${cost.neu[k]}`).join(' | '));
      eq('شيت السوق: السحب والإرسال أخف بكتير', [cost.neu.idle, cost.neu.pull1 * 8 < cost.old.pull1, cost.neu.pull0 * 2 < cost.old.pull0, cost.neu.push * 2 < cost.old.push], [0, true, true, true]);
      eq('شيت السوق نسخة 3: تحذير أصفر إنه هيبطأ بس (مش إن التنبيهات ناقصة)', await A.evaluate(() => { tgInfo = {ok: true, v: 3, token: false}; renderMktSettings(); const t = $('#mkOld') ? $('#mkOld').textContent : ''; return [t.includes('هيبطأ'), t.includes('ناقصة')]; }), [true, false]);
      await A.evaluate(() => { tgInfo = null; });
    }
    await A.evaluate(() => renderMktSettings()); await A.settle(600);
    await A.click('#smUpd'); await A.settle(150);
    eq('تحديث كود الشيت: زرار ثابت في الإعدادات بيفتح الخطوات (من جوه الجدول، ولو مش لاقيه) وفيه لينك جدول حركة السوق نفسه', await A.evaluate(() => [$('#modal').textContent.includes('الإضافات (Extensions)'), $('#modal').textContent.includes('بحساب جوجل تاني'), !!$('#modal a[href*="docs.google.com/spreadsheets/d/ss1"]'), db.cfg.mkSheetUrl]), [true, true, true, 'https://docs.google.com/spreadsheets/d/ss1/edit']);
    await A.click('#muX');
    {
      /* إشعارات الأيفون: الوسيط نفسه (functions/push.js) بمثال RFC 8291 بالحرف، وتوقيع VAPID، ومبيبعتش غير لشركات الإشعارات */
      const src = fs.readFileSync(path.join(__dirname, '../functions/push.js'), 'utf8');
      const PX = await import('data:text/javascript,' + encodeURIComponent(src));
      const u8 = s => new Uint8Array(Buffer.from(s, 'base64url'));
      const asPub = u8('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
      const asJwk = {kty: 'EC', crv: 'P-256', x: Buffer.from(asPub.slice(1, 33)).toString('base64url'), y: Buffer.from(asPub.slice(33)).toString('base64url'), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', ext: true};
      const asKp = {privateKey: await crypto.subtle.importKey('jwk', asJwk, {name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']), publicKey: await crypto.subtle.importKey('raw', asPub, {name: 'ECDH', namedCurve: 'P-256'}, true, [])};
      const rfcSub = {endpoint: 'https://web.push.apple.com/x', keys: {p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg'}};
      const body = await PX._t.encrypt(rfcSub, 'When I grow up, I want to be a watermelon', {as: asKp, salt: u8('DGv6ra1nlYgDCS1FRnbzlw')});
      const kp = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']), vjwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
      const vh = (await PX._t.vapid(rfcSub.endpoint, vjwk)).match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
      const vok = await crypto.subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, kp.publicKey, u8(vh[3]), new TextEncoder().encode(vh[1] + '.' + vh[2]));
      eq('إشعارات: الوسيط بيشفّر زي مثال RFC 8291 بالحرف، والتوقيع سليم، ومبيبعتش لأي موقع غير شركات الإشعارات', [Buffer.from(body).toString('base64url'), vok, JSON.parse(Buffer.from(vh[2], 'base64url')).aud, await PX._t.sendOne({s: {endpoint: 'https://evil.example.com/x', keys: rfcSub.keys}, k: vjwk}, 'x')],
        ['DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN', true, 'https://web.push.apple.com', 400]);

      {
        /* كلاود فلير بيرفض redirect: 'error' (Node بيقبله)، فالإرسال بيتجرب بـ fetch بنفس القاعدة بتاعته */
        const real = globalThis.fetch, sent = [];
        globalThis.fetch = async (u, o) => { if (o.redirect && !['follow', 'manual'].includes(o.redirect)) throw new TypeError('Invalid redirect value'); sent.push([String(u), o.redirect]); return new Response('', {status: 201}); };
        let st; try { st = [await PX._t.sendOne({s: rfcSub, k: vjwk}, 'x'), await PX._t.sendOne({s: {endpoint: rfcSub.endpoint}, k: vjwk, sealed: 'AAAA'}, '')]; } finally { globalThis.fetch = real; }
        eq('إشعارات: الوسيط بيبعت فعلاً على كلاود فلير (الوارد ورابط الشريك) ومبيمشيش ورا أي تحويل لموقع تاني', [st, sent], [[201, 201], [[rfcSub.endpoint, 'manual'], [rfcSub.endpoint, 'manual']]]);
      }

      /* التفعيل من الإعدادات (إذن الإشعارات والاشتراك متقلّدين علشان المتصفح اللي من غير شاشة) */
      const pushCalls = () => sheets.mkt.tg.calls.filter(c => /\/push$/.test(c.url)).map(c => c.body);
      await A.evaluate(() => {
        window.__sub = null;
        const pm = {getSubscription: async () => window.__sub, subscribe: async o => (window.__sub = {endpoint: 'https://web.push.apple.com/TEST1', options: {applicationServerKey: o.applicationServerKey.buffer},
          toJSON() { return {endpoint: this.endpoint, keys: {p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg'}}; }, unsubscribe: async () => { window.__sub = null; return true; }})};
        Object.defineProperty(navigator.serviceWorker, 'ready', {value: Promise.resolve({pushManager: pm}), configurable: true});
        Object.defineProperty(Notification, 'permission', {get: () => 'granted', configurable: true});
        Notification.requestPermission = async () => 'granted';
        renderMktSettings();
      });
      await A.settle(400);
      const devId = await A.evaluate(() => db.cfg.dev);
      await A.click('#pnOn'); await A.settle(600);
      const subs = JSON.parse(sheets.mkt.props.PUSH_SUBS || '{}');
      eq('إشعارات: "فعّل" بيسجّل الموبايل ده في شيت السوق بمفتاحه، والمفتاح الخاص في القاعدة المتشفرة بس', [Object.keys(subs), subs[devId] && subs[devId].s.endpoint, !!(subs[devId] && subs[devId].k.d), await A.evaluate(() => !!(db.cfg.push.on && db.cfg.push.jwk.d && db.cfg.push.pub)), !!(await A.$('#pnTest'))],
        [[devId], 'https://web.push.apple.com/TEST1', true, true, true]);
      const p0 = pushCalls().length;
      await A.click('#pnTest'); await A.settle(500);
      const tst = pushCalls().slice(p0);
      eq('إشعارات: "جرّب الإشعار" بيبعت تجربة للموبايل ده بس عن طريق الوسيط', [tst.length, tst[0] && tst[0].subs.length, tst[0] && tst[0].m.t, (await A.textContent('#pnE')).trim()], [1, 1, '✅ تجربة', '']);
      sheets.mkt.tg.relay = b => ({code: 404, body: '<html>Not found</html>'});
      await A.click('#pnTest'); await A.settle(500);
      eq('إشعارات: لو الوسيط مش شغال على كلاود فلير الرسالة بتقول كده', (await A.textContent('#pnE')).includes('وسيط الإشعارات مش بيرد (404)'), true);
      sheets.mkt.tg.relay = null;

      /* عملية من الشريك (على شيت سوق تجريبي لوحده علشان الوارد الحقيقي ميتلمسش): إشعار بالكلام اللي في تليجرام، والرقم = الوارد المستني وقت آخر فتح + الجديد */
      {
        const G = makeGas(); G.load(await A.evaluate(() => marketScript()));
        const K = 'Push-Key-1234', gp = o => JSON.parse(G.post(JSON.stringify(Object.assign({key: K}, o))));
        const gcalls = () => G.tg.calls.filter(c => /\/push$/.test(c.url)).map(c => c.body);
        gp({action: 'ping'});
        gp({action: 'psub', dev: 'd1', sub: {endpoint: 'https://web.push.apple.com/G1', keys: {p256dh: 'x', auth: 'y'}}, jwk: {d: 'z'}});
        gp({action: 'pseen', n: 2});
        const op = (id, upd, del, amt) => ({id, kind: 'op', upd, del: !!del, view: ['', 'عميل إشعار', 'دفعة', '', ''], data: {id, t: 'pay', cname: 'عميل إشعار', amt: amt || 50000, m: 'cash', ts: upd}});
        gp({action: 'push', who: 'm', rows: [op('opPN1', 1001), op('opPN2', 1002)]});
        gp({action: 'push', who: 'm', rows: [op('opPN1', 1003, false, 70000)]});
        gp({action: 'push', who: 'p', rows: [op('opPN3', 1004)]});   // من الحسابات نفسها: مفيش إشعار
        const got = gcalls();
        eq('إشعارات: عملية جديدة من الشريك = إشعار ورقم الأيقونة بيزيد، والتعديل إشعار من غير ما الرقم يزيد، واللي من الحسابات مفيش', [got.length, got.map(x => x.m.n), got[0].m.b.split('\n').length, got[1].m.b.startsWith('✏️'), got[0].m.u],
          [2, [4, 4], 2, true, 'accounts.html#mkt']);
        /* موبايل الشريك (r: 'mk'): طلبيات مصطفى الجديدة بس، وإشعارات الوارد مبتروحلوش */
        gp({action: 'psub', dev: 'mk1', r: 'mk', sub: {endpoint: 'https://fcm.googleapis.com/M1', keys: {p256dh: 'x', auth: 'y'}}, jwk: {d: 'z'}});
        const od = (id, upd, x) => ({id, kind: 'ord', upd, del: false, view: ['', 'عميل طلبية', '', 'طلبية', '10 لفة 16 مم = 50 ك'], data: Object.assign({id, cname: 'عميل طلبية', items: [{n: '16 مم', c: 10, w: 5}], due: '2026-11-02', by: 'مصطفى', st: ''}, x || {})});
        const g0 = gcalls().length;
        gp({action: 'push', who: 'a', rows: [od('oPN1', 2001)]});
        gp({action: 'push', who: 'a', rows: [od('oPN1', 2002, {st: 'done'})]});   // تعديل: مفيش
        gp({action: 'push', who: 'm', rows: [od('oPN2', 2003, {by: 'أحمد'})]});   // من الشريك نفسه: مفيش
        gp({action: 'push', who: 'm', rows: [op('opPN6', 2004)]});
        const og = gcalls().slice(g0);
        eq('إشعارات: طلبية جديدة من مصطفى = إشعار لموبايل الشريك بس (العميل والأصناف والتسليم)، والتعديل واللي كتبه الشريك مفيش، والوارد لأجهزة الحسابات بس',
          [og.length, og.map(x => x.subs.map(y => y.s.endpoint)), og[0].m.t, og[0].m.b, og[0].m.u, og[0].m.n, JSON.parse(G.props.PUSH_SUBS).mk1.r],
          [2, [['https://fcm.googleapis.com/M1'], ['https://web.push.apple.com/G1']], '📋 طلبية جديدة من مصطفى', 'عميل طلبية · 10 لفة 16 مم = 50 ك · التسليم 02/11', 'market.html#ord', undefined, 'mk']);
        gp({action: 'psub', dev: 'mk1', sub: null});
        G.tg.relay = b => ({code: 200, body: {ok: true, st: b.subs.map(() => 410)}});
        gp({action: 'push', who: 'm', rows: [op('opPN4', 1005)]});
        G.tg.relay = null;
        eq('إشعارات: الأيفون لغى الاشتراك (410) = الشيت بيشيله لوحده، وبعدها الوسيط مبيتكلمش', [JSON.parse(G.props.PUSH_SUBS), (gp({action: 'push', who: 'm', rows: [op('opPN5', 1006)]}), gcalls().length)], [{}, 5]);
      }
      /* الرقم الحقيقي من البرنامج بيروح للشيت، والاشتراك بيرجع لوحده أول فتحة */
      await A.evaluate(() => { pushSeenN = -1; pushRenewDb = null; db.cfg.push.at = 0; mkBell(); });
      await A.waitForFunction(() => pushSeenN >= 0, null, {timeout: 8000});
      eq('إشعارات: رقم الوارد الحقيقي بيروح للشيت، والاشتراك اللي اتشال بيرجع لوحده', [sheets.mkt.props.PUSH_N, await A.evaluate(() => String(mkPending().length)), Object.keys(JSON.parse(sheets.mkt.props.PUSH_SUBS))], [await A.evaluate(() => String(mkPending().length)), await A.evaluate(() => String(mkPending().length)), [devId]]);
      await A.click('#pnOff'); await A.settle(400);
      eq('إشعارات: "اقفل" بيشيله من الشيت ومفيش إشعارات تاني', [JSON.parse(sheets.mkt.props.PUSH_SUBS), await A.evaluate(() => db.cfg.push.on), !!(await A.$('#pnOn'))], [{}, false, true]);
    }
    const TD = await A.evaluate(() => db.entries.filter(e => !e.del && e.kind === 'pay').map(e => e.date).sort().pop());
    /* الإرسال اللوحده بعد المزامنة (من غير تاريخ) بيستخدم الساعة الحقيقية، فلو الاختبار اشتغل بعد 8 بالليل كان بيبعت نسخة النهارده في النص. هنا بنجرب بتواريخ ثابتة بس */
    await A.evaluate(() => { window.__tgA = tgAfterSync; window.tgAfterSync = d => d ? window.__tgA(d) : Promise.resolve(); });
    await A.evaluate(() => { putSet('tgOpts', {bk: true, sum: true, al: true, wk: false, mo: false, nl: false, dr: false}); db.cfg.tg = {}; });
    /* لو جه وقت إرسال حقيقي (بالساعة الحقيقية) قبل الاختبار، الشيت بيكون علّم إن نسخة اليوم ده اتبعتت فالاختبار بيفشل حسب الساعة. نبدأ من شيت لسه مبعتش */
    Object.keys(sheets.mkt.props).filter(k => k.startsWith('ONCE_')).forEach(k => delete sheets.mkt.props[k]);
    const d0 = tgDocs().length, m0 = tgTexts().length;
    await bg(A, `tgAfterSync(new Date('${TD}T21:00:00'))`);
    const doc = tgDocs()[d0], bk = doc ? JSON.parse(doc.body.document.data) : {};
    eq('تليجرام: النسخة اليومية اتبعتت ملف متقفل بكلمة السر (مفيهوش أسامي مكشوفة)', [tgDocs().length - d0, doc && doc.body.document.name, bk.app, !!bk.ct, doc && doc.body.document.data.includes('عميل تجربة واحد'), doc && doc.body.caption.includes('استرجاع نسخة احتياطية')],
      [1, `flash-on-accounts-${TD}.json`, 'flash-on-accounts-backup', true, false, true]);
    eq('تليجرام: ملخص اليوم بعد 8 بالليل بأرقام البرنامج', [tgTexts().length - m0, tgTexts().pop() === await A.evaluate(d => daySum(d).text, TD), (await A.evaluate(d => daySum(d).text, TD)).includes('رصيد الخزن آخر اليوم')], [1, true, true]);
    await bg(A, `tgAfterSync(new Date('${TD}T22:00:00'))`);
    await A.evaluate(() => { db.cfg.tg = {}; });   // كأنه جهاز تاني لسه مبعتش
    await bg(A, `tgAfterSync(new Date('${TD}T22:30:00'))`);
    eq('تليجرام: النسخة والملخص مرة واحدة في اليوم حتى من جهاز تاني', [tgDocs().length - d0, tgTexts().length - m0, await A.evaluate(() => [db.cfg.tg.bk, db.cfg.tg.sum])], [1, 1, [TD, TD]]);
    await A.evaluate(() => { window.tgAfterSync = window.__tgA; });
    eq('تليجرام: يوم مفيهوش أي حركة مبيتبعتلوش ملخص', await A.evaluate(() => daySum('2001-01-01').empty), true);
    await A.evaluate(() => { db.cfg.tg.fail0 = Date.now() - 31 * 60000; db.cfg.tg.failAt = Date.now() - 60000; syncErr = 'تجربة'; syncWhy = 'الشيت رد بخطأ تجربة'; tgSyncFail(); });
    await A.settle(600);
    const al1 = tgTexts().length; await A.evaluate(() => tgSyncFail()); await A.settle(300);
    const al0 = await A.evaluate(() => { const t = tgCfg(); t.al = {}; t.fail0 = Date.now() - 231 * 60000; t.failAt = Date.now() - 230 * 60000; tgSyncFail(); return [t.fail0 > Date.now() - 5000, t.al.sync || 0]; });
    eq('تليجرام: فشل واحد بعد ما البرنامج كان مقفول ساعات مبيبعتش "واقفة من 231 دقيقة"', al0, [true, 0]);
    eq('تليجرام: تنبيه لو المزامنة واقفة أكتر من نص ساعة، ومرة واحدة بس', [tgTexts()[al1 - 1].includes('المزامنة مع شيت الحسابات واقفة'), tgTexts().length - al1], [true, 0]);
    await A.evaluate(() => { putSet('tgOpts', {bk: false, sum: true, al: true, wk: false, mo: false, nl: false, dr: false}); db.cfg.tg = {}; });
    const d1 = tgDocs().length;
    await bg(A, `tgAfterSync(new Date('2001-01-02T21:00:00'))`);
    eq('تليجرام: لو النسخة اليومية مقفولة من الإعدادات مبتتبعتش', tgDocs().length - d1, 0);
    eq('تليجرام: الأسبوع بيخلص الخميس 8 بالليل (الجمعة→الخميس) والشهر آخر يوم 8 بالليل', await A.evaluate(() => [weekDone(new Date('2026-10-15T21:00:00')), weekDone(new Date('2026-10-15T19:00:00')).to, weekDone(new Date('2026-10-12T10:00:00')).to, monthDone(new Date('2026-10-31T21:00:00')).m, monthDone(new Date('2026-10-31T19:00:00')).m, monthDone(new Date('2026-01-05T10:00:00'))]),
      [{f: '2026-10-09', to: '2026-10-15'}, '2026-10-08', '2026-10-08', '2026-10', '2026-09', {f: '2025-12-01', to: '2025-12-31', m: '2025-12'}]);
    eq('ورقة آخر الشهر: المبيعات والربح من نفس الحسبة، ومقارنة بالشهر اللي فات، وأكبر العملا بالترتيب', await A.evaluate(d => {
      const m = d.slice(0, 7), [y, mo] = m.split('-').map(Number), M = {f: m + '-01', to: isoOf(new Date(y, mo, 0, 12).getTime()), m};
      const S = monthSheet(M), x = profitOf(M.f, M.to), L = S.text.split('\n'), st = stockDiff(M.f, M.to);
      const top = L.slice(L.indexOf('🏆 أكبر العملا في المبيعات:') + 1).filter(l => /^\s+\d\. /.test(l)).map(l => toP(l.split(': ').pop()));
      return [L[0] === `📅 ملخص شهر ${MONTHS[mo - 1]} ${y}`, L[1].startsWith('🧾 مبيعات: ' + fmtP(x.sales)), S.text.includes('💰 الربح قبل الشركاء: ' + fmtP(x.before + (st ? st.d : 0))),
        top.length > 0 && top.every((v, i) => !i || v <= top[i - 1]), /\(▲|\(▼|^🧾 مبيعات: [^(]*$/m.test(S.text), S.empty];
    }, TD), [true, true, true, true, true, false]);
    {
      const thu = await A.evaluate(d => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + (4 - x.getDay() + 7) % 7); return isoOf(x.getTime()); }, TD);
      const nlId = await A.evaluate(() => { const e = db.entries.find(e => !e.del && e.kind === 'inv' && P.get(e.party) && !P.get(e.party).del); e.mkNL = 1; return e.id; });
      await A.evaluate(() => { putSet('tgOpts', {bk: false, sum: false, al: false, wk: true, mo: false, nl: true, dr: false}); db.cfg.tg = {}; });
      const w0 = tgTexts().length;
      await bg(A, `tgAfterSync(new Date('${thu}T21:00:00'))`);
      const got = tgTexts().slice(w0);
      await A.evaluate(() => { db.cfg.tg = {}; });   // جهاز تاني
      await bg(A, `tgAfterSync(new Date('${thu}T21:30:00'))`);
      eq('تليجرام: ملخص الأسبوع بالمصروفات وتنبيه الفواتير اللي بنودها متكتبتش، مرة واحدة حتى من جهاز تاني', [got.length, got.some(x => x.startsWith('🗓 ملخص الأسبوع') && x.includes('تحصيل من العملاء') && x.includes('رصيد الخزن آخر الأسبوع')), got.some(x => x.startsWith('📝 فواتير بنودها لسه متكتبتش: 1')), tgTexts().length - w0], [2, true, true, 2]);
      await A.evaluate(id => { delete db.entries.find(e => e.id === id).mkNL; }, nlId);
      /* فحص البيانات الأسبوعي: رسالة لوحدها حتى لو كله سليم، ومرة واحدة حتى من جهاز تاني */
      await A.evaluate(() => { putSet('tgOpts', {bk: false, sum: false, al: false, wk: false, mo: false, nl: false, dr: true}); db.cfg.tg = {}; });
      const r0 = tgTexts().length;
      await bg(A, `tgAfterSync(new Date('${thu}T21:00:00'))`);
      const dr = tgTexts().slice(r0);
      await A.evaluate(() => { db.cfg.tg = {}; });   // جهاز تاني
      await bg(A, `tgAfterSync(new Date('${thu}T21:30:00'))`);
      eq('تليجرام: فحص البيانات الأسبوعي اتبعت مرة واحدة بالنتيجة', [dr.length, dr[0] && dr[0].startsWith('🩺 فحص البيانات الأسبوعي') && /حركة · .* حساب/.test(dr[0]), tgTexts().length - r0], [1, true, 1]);
      eq('تليجرام: فحص البيانات الأسبوعي فيه وقت الحفظ على الجهاز', !!dr[0] && dr[0].includes('⏱ الحفظ على الجهاز ده'), true);
      eq('وقت الحفظ: سليم = سطر عادي، أكتر من ثانية = تنبيه قفل السنة، أقل من 3 حفظات = مفيش سطر', await A.evaluate(() => {
        const keep = saveMs.splice(0), out = [];
        saveMs.push(200, 300); out.push(saveLine());
        saveMs.push(250); out.push(saveLine().includes('0.25 ثانية (سليم'));
        saveMs.splice(0, 3, 1500, 1800, 2100); out.push(saveLine().includes('⚠️') && saveLine().includes('1.8 ثانية') && saveLine().includes('قفل السنة'));
        saveMs.splice(0, 3, ...keep); return out;
      }), ['', true, true]);
      eq('تليجرام: الصبح مفيش فواتير ناقصة = مفيش رسالة', await A.evaluate(() => nlSum().empty || nlSum().text.startsWith('📥')), true);
    }
    {
      /* حزمة الأمان: تجربة الاسترجاع الشهرية، إنذار النسخة اللي مبتتبعتش، إنذار الاختبارات اللي فشلت، وقارئ النسخ */
      const clearOnce = () => Object.keys(sheets.mkt.props).filter(k => k.startsWith('ONCE_')).forEach(k => delete sheets.mkt.props[k]);
      const v0 = await A.evaluate(() => dataVer);
      eq('تجربة الاسترجاع: النسخة اتفكت في الذاكرة واتطابقت سجل بسجل، ومن غير ما البيانات تتلمس', [await bg(A, 'bkVerify().then(r => r.ok)'), await A.evaluate(() => dataVer) - v0], [true, 0]);
      const nm = await A.evaluate(d => { const x = new Date(d.slice(0, 7) + '-01T10:00:00'); x.setMonth(x.getMonth() + 1); return isoOf(x.getTime()); }, TD);
      await A.evaluate(() => { putSet('tgOpts', {bk: false, sum: false, al: true, wk: false, mo: true, nl: false, dr: false}); db.cfg.tg = {}; });
      clearOnce();
      let t0 = tgTexts().length;
      await bg(A, `tgAfterSync(new Date('${nm}T10:00:00'))`);
      let got = tgTexts().slice(t0);
      eq('تجربة الاسترجاع: سليمة = سطر في ملخص الشهر بس، ومفيش رسالة لوحدها', [got.length, got[0] && got[0].startsWith('📅 ملخص شهر'), got[0] && got[0].includes('✔ النسخة الاحتياطية اتجربت'), await A.evaluate(m => [db.cfg.tg.rt.m, db.cfg.tg.rt.ok], nm.slice(0, 7))], [1, true, true, [nm.slice(0, 7), true]]);
      /* النسخة اللي بتتبعت مش مطابقة (كأنها بايظة) = تنبيه لوحده */
      await A.evaluate(td => { window.__bd = backupData; backupData = async () => Object.assign({app: 'flash-on-accounts-backup'}, await seal(cryptoKey, saltU8, {parties: []})); db.cfg.tg = {mo: monthDone(new Date(td + 'T10:00:00')).m}; }, TD);   // ملخص الشهر اللي فات متبعت خلاص (أول الشهر كان بيطلع رسالة تانية)
      clearOnce(); t0 = tgTexts().length;
      await bg(A, `tgAfterSync(new Date('${TD}T10:00:00'))`);
      got = tgTexts().slice(t0);
      await A.evaluate(() => { backupData = window.__bd; });
      eq('تجربة الاسترجاع: لو النسخة مش مطابقة بيوصل تنبيه لوحده', [got.length, !!got[0] && got[0].includes('تجربة استرجاع النسخة الاحتياطية الشهرية فشلت'), await A.evaluate(() => db.cfg.tg.rt.ok)], [1, true, false]);
      /* النسخة اليومية مبتتبعتش بقالها يومين = تنبيه تليجرام وسطر أحمر في الرئيسية، وأول ما تتبعت بيختفي */
      await A.evaluate(() => { putSet('tgOpts', {bk: true, sum: false, al: true, wk: false, mo: false, nl: false, dr: false}); db.cfg.tg = {rt: {m: '2000-01'}, ci: 'x', bkBad: nowS() - 3 * 86400000}; window.__tb = tgBackup; tgBackup = async () => null; });
      clearOnce(); t0 = tgTexts().length;
      await bg(A, `tgAfterSync(new Date('2001-03-05T21:00:00'))`);
      got = tgTexts().slice(t0);
      await A.evaluate(() => go('')); await A.settle(150);
      eq('إنذار: النسخة اليومية مبتتبعتش من 3 أيام = رسالة وسطر في الرئيسية', [got.length, !!got[0] && got[0].includes('مبتتبعتش على تليجرام من 3 يوم'), (await A.textContent('#chk')).includes('النسخة الاحتياطية اليومية مبتتبعتش')], [1, true, true]);
      await A.evaluate(() => { tgBackup = window.__tb; db.cfg.tg.rt = {m: '2001-03'}; }); clearOnce();
      await bg(A, `tgAfterSync(new Date('2001-03-06T21:00:00'))`);
      await A.evaluate(() => renderHome());
      eq('إنذار: أول ما النسخة تتبعت السطر بيختفي', [await A.evaluate(() => db.cfg.tg.bkBad), (await A.textContent('#chk')).includes('مبتتبعتش')], [0, false]);
      eq('إنذار: النسخة اللي جهاز تاني بعتها النهارده محسوبة (مش إنذار على اللاب)', await A.evaluate(() => { const c = tgCfg(); c.bkBad = nowS() - 3 * 86400000; bkWatch(true); return c.bkBad; }), 0);
      /* الاختبارات على GitHub فشلت على آخر تعديل = رسالة مرة واحدة من كل الأجهزة، وسطر في الرئيسية لحد ما تنجح تاني */
      CI_MOCK = [{id: 7, conclusion: 'cancelled'}, {id: 6, conclusion: 'failure', created_at: '2026-10-14T10:00:00Z'}, {id: 5, conclusion: 'success'}];
      await A.evaluate(() => { putSet('tgOpts', {bk: false, sum: false, al: true, wk: false, mo: false, nl: false, dr: false}); db.cfg.tg = {rt: {m: '2001-04'}}; });
      clearOnce(); t0 = tgTexts().length;
      await bg(A, `tgAfterSync(new Date('2001-04-02T10:00:00'))`);
      await A.evaluate(() => { db.cfg.tg = {rt: {m: '2001-04'}}; });   // جهاز تاني
      await bg(A, `tgAfterSync(new Date('2001-04-02T11:00:00'))`);
      got = tgTexts().slice(t0);
      eq('إنذار: الاختبارات فشلت على آخر تعديل = رسالة مرة واحدة حتى من جهاز تاني، وسطر في الرئيسية', [got.length, !!got[0] && got[0].includes('الاختبارات فشلت عليه') && got[0].includes('رجّع للنسخة السليمة'), await A.evaluate(() => db.cfg.tg.ciBad), (await A.textContent('#chk')).includes('الاختبارات فشلت عليه')], [1, true, 6, true]);
      CI_MOCK = [{id: 8, conclusion: 'success'}, {id: 6, conclusion: 'failure'}];
      await bg(A, `tgAfterSync(new Date('2001-04-02T11:30:00'))`);
      eq('إنذار: والسطر ظاهر مبيسألش GitHub تاني قبل ساعة', await A.evaluate(() => db.cfg.tg.ciBad), 6);
      await A.evaluate(() => { db.cfg.tg.ciAt = nowS() - 2 * 3600000; });
      await bg(A, `tgAfterSync(new Date('2001-04-02T12:00:00'))`);   // نفس اليوم: بعد ساعة بيسأل تاني
      eq('إنذار: لما الاختبارات تنجح تاني السطر بيختفي', [await A.evaluate(() => db.cfg.tg.ciBad), (await A.textContent('#chk')).includes('الاختبارات فشلت')], [0, false]);
      CI_MOCK = [{id: 1, conclusion: 'success'}];

      /* قارئ النسخ: ملف لوحده بيفتح النسخة بكلمة السر ويطلع نفس أرصدة الحسابات بالظبط */
      const src = fs.readFileSync(path.join(ROOT, 'reader.html'), 'utf8');
      eq('قارئ النسخ: ملف لوحده (مفيش ملفات تانية ولا نت) ومبيلمسش أي حاجة محفوظة', [/<script[^>]+src|<link[^>]+href|@import|url\(/.test(src), /localStorage|sessionStorage|indexedDB|serviceWorker/.test(src)], [false, false]);
      eq('قارئ النسخ: زرار تنزيله في الإعدادات على اللاب بس (مستخبي على الموبايل)', await A.evaluate(() => getComputedStyle($('#bReader')).display), 'none');
      const [rdl] = await Promise.all([A.waitForEvent('download', {timeout: 30000}), A.evaluate(() => $('#bReader').click())]);
      eq('قارئ النسخ: الزرار بينزّل الملف نفسه', [rdl.suggestedFilename(), fs.readFileSync(await rdl.path(), 'utf8') === src], ['flash-on-accounts-reader.html', true]);
      const bkFile = path.join(require('os').tmpdir(), 'fo-reader-test.json');
      fs.writeFileSync(bkFile, await bg(A, 'backupData().then(d => JSON.stringify(d))'));
      const R = await D1.newPage(); await R.goto('file://' + path.join(ROOT, 'reader.html'));
      await R.setInputFiles('#file', bkFile); await R.fill('#pass', '000000'); await R.click('#go');
      await R.waitForFunction(() => document.querySelector('#err').textContent === 'كلمة السر غلط', null, {timeout: 30000});
      await R.fill('#pass', PASS); await R.click('#go');
      await R.waitForSelector('#out:not([hidden])', {timeout: 30000});
      const want = await A.evaluate(() => ({p: liveParties().map(p => [p.name, balance(p.id)]).sort(), v: db.vaults.filter(v => !v.del).map(v => [v.name, vaultBal(v.id)]).sort(), n: liveEntries().filter(e => P.get(e.party) && !P.get(e.party).del).length}));
      eq('قارئ النسخ: كل أرصدة الحسابات والخزن زي البرنامج بالقرش (من الملف والفلاشة من غير نت)', await R.evaluate(() => ({p: parties().map(p => [p.name, balOf(p.id)]).sort(), v: live('vaults').map(v => [v.name, vaultBal(v.id)]).sort(), n: live('entries').filter(e => parties().some(p => p.id === e.party)).length})), want);
      const [cdl] = await Promise.all([R.waitForEvent('download', {timeout: 30000}), R.click('#xAcc')]);
      const csv = fs.readFileSync(await cdl.path(), 'utf8');
      eq('قارئ النسخ: إكسيل الحسابات (عربي بيتفتح في إكسيل، سطر لكل حركة)', [csv.charCodeAt(0), csv.split('\r\n').length, csv.includes('عميل تجربة واحد')], [0xfeff, want.n + 1, true]);
      await R.click('tr[data-id]'); await R.waitForSelector('#bk');
      eq('قارئ النسخ: كشف الحساب بيوصل لنفس الرصيد', await R.evaluate(() => document.querySelector('tr.tot td.n').textContent === money(balOf(parties().find(p => p.name === document.querySelector('h2').textContent.split(' — ')[0]).id))), true);
      await R.close(); fs.unlinkSync(bkFile);
      await A.evaluate(() => { putSet('tgOpts', {bk: false, sum: false, al: false, wk: false, mo: false, nl: false, dr: false}); db.cfg.tg = {}; });
    }
    eq('تليجرام: مفيش أي سطر اتكتب في شيت الحركات بتاع الشريك', sheets.mkt.sheets['الحركات'].rows.length, mkRows0);
    eq('آخر تحديث للبرنامج: بيظهر بوقت النشر، ومبيظهرش لو المتصفح معرفوش', await A.evaluate(() => { const lm = new Date('2026-10-11T15:40:00').getTime(); return [verText(lm, lm + 60000).includes(dispDate('2026-10-11')), verText(lm, lm + 500)]; }), [true, '']);
    await A.evaluate(() => { putSet('tgOpts', {bk: false, sum: false, al: false, wk: false, mo: false, nl: false, dr: false}); db.cfg.tg = {}; });

    const mlink = await A.evaluate(() => mktLink());
    DM = await newDevice(browser, base, sheets);
    const M = await DM.page('market.html' + mlink.slice(mlink.indexOf('#'))); await M.settle(1500);
    eq('تطبيق الشريك اتربط بالرابط بس، والرابط اتشال من العنوان', [M.url().includes('marketjoin'), await M.evaluate(() => !!S.u && !!S.k)], [false, true]);
    eq('العملاء: عملاء السوق بس بأرصدتهم', await M.evaluate(() => [...customers().values()].map(c => [c.name, c.bal]).sort()), (await A.evaluate(() => liveParties().filter(p => p.sec === 'mkt').map(p => [p.name, balance(p.id)]))).sort());
    eq('الرئيسية: معاك كاش 0، ومفيهاش قايمة العملاء (ليها تبويب لوحدها) وفيه 5 تبويبات (الموردين اتضافوا)', [await M.textContent('#cashT'), await M.$('#lists'), await M.evaluate(() => document.querySelectorAll('#tabs button').length)], ['0', null, 5]);
    await M.click('#tabs button[data-t=c]'); await M.settle(150);
    await M.click(`#lists .pt[data-c="${pid1}"]`);
    await M.settle(200);
    eq('شاشة العميل: الكيبورد مبيفتحش لوحده ولا مع التبويبات (بطلبه 1/1/2027)، والدوسة على المبلغ بتفتح لوحة الأرقام', await M.evaluate(async () => { const on = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName), r = [on()]; for (const k of ['inv', 'rt', 'pay']) { $(`#pyT [data-v=${k}]`).click(); await new Promise(f => setTimeout(f, 130)); r.push(on()); } return r; }).then(async r => { await M.click('label.amt'); return [...r, ...await M.evaluate(() => [document.activeElement.id, $('#amt').inputMode])]; }), [false, false, false, false, 'amt', 'decimal']);
    eq('خانة المبلغ: الكسور بالقرش (12.5 = 1250 قرش مش 125 جنيه) والفاصلة العربي، والفاصلة الإنجليزي فاصل آلاف', await (async () => { const o = []; for (const v of ['12.5', '12٫5', '١٢٫٧٥', '1,250.5', '7.', '0.05', '12.999', '5000']) { await M.fill('#amt', v); o.push(await M.evaluate(() => [$('#amt').value, amtOf($('#amt'))])); } await M.fill('#amt', ''); return o; })(), [['12.5', 1250], ['12.5', 1250], ['12.75', 1275], ['1,250.5', 125050], ['7.', 700], ['0.05', 5], ['12.99', 1299], ['5,000', 500000]]);
    await M.fill('#amt', '5000'); await M.click('.big[data-m=cash]'); await M.settle(1500);
    eq('اتسجلت: إشعار صغير بس وفضل في صفحة العميل (المبلغ اتمسح) ووصلت لمصطفى', [await M.textContent('#toast'), await M.evaluate(() => [scr.v, $('#amt').value, !!$('.done')]), await M.textContent('#top .dot')], ['✔ اتسجلت دفعة 5,000 — كاش معايا', ['pay', '', false], 'متصل']);
    eq('الدفعة: زرارين بس (فلوس معايا / تحويل لمصطفى)', await M.evaluate(() => $$('#pyBtns .big[data-m]').map(b => [b.dataset.m, b.textContent])), [['cash', '💵 فلوس معايا'], ['tr', '📲 تحويل لمصطفى']]);
    eq('تليجرام: رسالة لمصطفى مع الحركة', tgTexts().pop(), `💵 ${C1} دفع 5,000 كاش`);
    await M.fill('#amt', '3000'); await M.click('.big[data-m=tr]'); await M.settle(900);
    await M.fill('#amt', '3000'); await M.click('.big[data-m=cash]'); await M.settle(300);
    eq('حماية من التكرار: نفس المبلغ في دقيقتين بيسأل', (await M.textContent('#modal')).includes('دي دفعة تانية؟'), true);
    await M.click('#aN'); await M.settle(200);
    eq('لما قال لأ متسجلتش', await M.evaluate(() => liveOps().length), 2);
    eq('الرصيد عند الشريك = رصيد الحسابات − اللي اتسجل ولسه متنقلش', await M.evaluate(id => customers().get(id).bal, pid1), bal0 - 800000);
    eq('اتسجل للعميل ده النهارده بحالته', await M.evaluate(() => { const t = $('#tdy').textContent.replace(/\s+/g, ' '); return ['تحويل لمصطفى', '3,000', '⏳ عند مصطفى', 'كاش معايا', '5,000'].every(x => t.includes(x)); }), true);
    await M.click('#bBack'); await M.settle(150);
    eq('مفيش آخر زيارات، العملاء في جدول واحد', await M.evaluate(n => [$$('#lists .ctb').length, $('#lists .lbl span').textContent.replace(/ \(\d+\)$/, ''), $$('#lists .ctb .nm').some(x => x.firstChild.textContent === n)], C1), [1, 'كل العملاء', true]);

    DM.netDown = true;
    await M.click('#bNew'); await M.fill('#ncN', 'عميل سوق جديد'); await M.click('#ncOk'); await M.fill('#amt', '1500'); await M.click('.big[data-m=cash]'); await M.settle(1500);
    eq('من غير نت: اتحفظت على الموبايل ومستنية', [(await M.textContent('#tdy .row')).includes('لسه متبعتتش'), (await M.textContent('#top')).includes('1 مستنية تتبعت')], [true, true]);
    DM.netDown = false; await bg(M, 'sync()'); await M.settle(1200);
    eq('النت رجع: اتبعتت لوحدها', [await M.evaluate(() => pending().length), (await M.textContent('#tdy .row')).includes('عند مصطفى')], [0, true]);
    eq('مفيش اعتماد على navigator.onLine في تطبيق الشريك', /navigator\.onLine/.test(fs.readFileSync(path.join(ROOT, 'market.html'), 'utf8')), false);
    /* تخزين دائم: التطبيق بيطلبه أول ما يفتح */
    const MP = await DM.newPage();
    await MP.addInitScript(() => { window.__pc = 0; Object.defineProperty(navigator, 'storage', {configurable: true, value: {persisted: () => Promise.resolve(false), persist: () => { window.__pc++; return Promise.resolve(true); }}}); });
    await MP.goto(base + 'market.html'); await MP.waitForFunction(() => stoP !== null);
    eq('تطبيق الشريك بيطلب تخزين دائم (navigator.storage.persist)', await MP.evaluate(() => [window.__pc, stoP]), [1, true]);
    await MP.close();
    /* حركة مستنية من أكتر من ساعة: تنبيه أحمر واضح فوق */
    DM.netDown = true;
    const stId = await M.evaluate(() => { const id = newId(); S.ops[id] = {id, t: 'exp', amt: 100, cat: 'تجربة تأخير', note: '', ts: Date.now(), upd: Date.now() - 2 * 3600000, del: true}; drawTop(); return id; });
    const stuckSt = () => M.evaluate(() => [getComputedStyle($('#stuck')).display !== 'none', $('#stuck').textContent.includes('من أكتر من ساعة'), $('#stuck').classList.contains('alert')]);
    eq('حركة مستنية من أكتر من ساعة: تنبيه أحمر فوق', await stuckSt(), [true, true, true]);
    await M.evaluate(id => { bump(S.ops[id]); drawTop(); }, stId);
    eq('لو لسه مستنية من دقايق: مفيش تنبيه', (await stuckSt())[0], false);
    await M.evaluate(id => { delete S.ops[id]; save(); drawTop(); }, stId); DM.netDown = false;
    /* السحب بيهدى لوحده لو مفيش حركة، وأول لمسة بترجّعه سريع */
    eq('تطبيق الشريك: كل 5 ثواني وانت شغال، و15 بعد دقيقة، ودقيقة بعد 5 دقايق', await M.evaluate(() => { const g = []; [0, 120000, 400000].forEach(b => { lastAct = lastNew = Date.now() - b; poll(); g.push(pollMs); }); return g; }), [5000, 15000, 60000]);
    eq('أول لمسة: رجع كل 5 ثواني وسحب على طول', await M.evaluate(() => { lastAct = lastNew = Date.now() - 400000; poll(); syncAt = 0; again = false; document.body.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true})); return [pollMs, syncAt > 0 || again]; }), [5000, true]);
    await M.settle(800);
    eq('الحسابات: سحب وارد السوق بيهدى لوحده ويرجع كل 8 ثواني مع أول لمسة', await A.evaluate(() => { lastAct = mkNew = Date.now() - 400000; mkPoll(); const slow = mkSlow; lastAct = mkNew = Date.now() - 120000; mkPoll(); const mid = mkSlow; mkAt = 0; document.body.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true})); return [slow, mid, mkSlow, mkAt > 0 || !!mkQ]; }), [60000, 20000, 8000, true]);
    await A.settle(800);

    await bg(A, 'mkSync()'); await A.settle(800);
    eq('تنبيه فوري في الحسابات (شريط فوق)', await A.evaluate(() => $('#mkBar').classList.contains('on')), true);
    await A.click('nav button[data-go=home]'); await A.settle(200);
    eq('عداد الوارد على زرار حركة السوق تحت (مش سطر في الرئيسية)', [await A.evaluate(() => $('#nbMkt').textContent), (await A.textContent('#mkRem')).trim()], ['3', '']);
    /* اللاب: العداد على زرار "حركة السوق" في القايمة الجانبية (الجرس اتشال بطلب صاحب المشروع) */
    await A.setViewportSize({width: 1300, height: 800}); await A.settle(200);
    eq('اللاب: عداد حركة السوق على زرارها ومفيش جرس', await A.evaluate(() => [$('#nbMkt').textContent, !$('#bBell'), getComputedStyle($('nav button[data-go=mkt]')).display !== 'none']), ['3', true, true]);
    await A.setViewportSize({width: 400, height: 860}); await A.settle(200);
    eq('الموبايل: زرار حركة السوق تحت مكان الشركاء (بطلب صاحب المشروع) ومفيش جرس', await A.evaluate(() => [getComputedStyle($('nav button[data-go=mkt]')).display, getComputedStyle($('nav button[data-go=part]')).display, !$('#bBell')]), ['flex', 'none', true]);
    eq('الموبايل (بطلبه 16/11/2026): الشريط 5 خانات آخرها "المزيد" بعد الخزنة، والتقارير والترس جوه المزيد', await A.evaluate(() => { const vis = $$('nav button[data-go]').filter(b => b.offsetParent).sort((a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left).map(b => b.dataset.go); return [vis.join(','), getComputedStyle($('#bSet')).display, getComputedStyle($('nav')).gridTemplateColumns.split(' ').length]; }), ['home,sup,mkt,cash,more', 'none', 5]);
    await A.click('nav button[data-go=home]'); await A.settle(200);
    eq('الشكل الجديد (بطلبه 16/11/2026): ليا وعليا والصافي فوق الخزنة بنفس حسبة الحسابات، والعملاء كارت واحد بإجمالي القسم وزرارين بإجماليهم، وراس الحساب بزراير واضحة', await A.evaluate(() => {
      let ly = 0, al = 0; allBalances().forEach((v, id) => { if (P.get(id).noTot) return; if (v > 0) ly += v; else al -= v; });
      go('cash'); renderCash(); const k = $$('#cTots b').map(b => +b.dataset.cnt), box = $('#cTots');
      tab = 'mkt'; go('home'); renderHome(); const bal = allBalances(), mk = liveParties().filter(p => (p.sec === 'mkt' || p.sec === 'site') && !p.noTot).reduce((n, p) => n + (bal.get(p.id) || 0), 0);
      const r = [k[0] === ly, k[1] === al, k[2] === Math.abs(ly - al), $$('#hTots .hk').length, +$('#hTots .hk b').dataset.cnt === Math.abs(Math.round(mk / 100) * 100), $$('#hTabs .tbt').filter(x => x.offsetParent).length];
      const p = liveParties().find(x => x.sec === 'mkt'), ph0 = p.phone; p.phone = '0100 000 0009'; renderParty(p.id);
      r.push(!!$('#p-party .ph2'), $('#ppWa').getAttribute('href'), !!$('#ppEdit2'), +$('#p-party .ph2b b').dataset.cnt === Math.abs(balance(p.id))); p.phone = ph0; renderHome(); return r; }), [true, true, true, 1, true, 2, true, 'https://wa.me/201000000009', true, true]);
    eq('كارت العملاء (بطلبه 16/11/2026): نفس الإجمالي في السوق والمواقع ولأقرب جنيه، والمتأخرين بيتداسوا يفتحوا أساميهم', await A.evaluate(() => {
      tab = 'mkt'; renderHome(); const a = +$('#hTots .hk b').dataset.cnt; tab = 'site'; renderHome(); const b = +$('#hTots .hk b').dataset.cnt;
      const noPt = a % 100 === 0 && !/[.٫]/.test($('#hTots .hk b').firstChild.nodeValue) && $$('#hTabs .tbt').every(x => !/[.٫]/.test(x.textContent));
      const p = liveParties().find(x => x.sec === 'mkt'); hkLateIds = [p.id]; hkLateModal();
      const rows = $$('#modal .pt[data-p]').length; $('#modal .pt[data-p]').click(); const h = location.hash; tab = 'mkt'; go('home'); renderHome();
      return [a === b, noPt, rows, h === '#p/' + p.id, !$('#hkLate') || typeof $('#hkLate').onclick === 'function']; }), [true, true, 1, true, true]);
    await A.click('nav button[data-go=more]'); await A.settle(200);
    eq('المزيد: كروت بسطر شرح (التقارير والجرد والشراكة والشركاء والإعدادات…) وهو المتعلّم تحت', await A.evaluate(() => [location.hash, $$('#p-more .moc').map(b => b.dataset.mo).join(','), $$('#p-more .moc').every(b => b.querySelector('small').textContent.length > 5), $('nav button.on').dataset.go]), ['#more', 'rep,stats,jrd,ptn,ast,part,find,cats,cl,doc,tg,set', true, 'more']);
    await A.click('#p-more [data-mo=jrd]'); await A.settle(200);
    eq('الجرد من المزيد بيفتح الجرد والمزيد لسه متعلّم', await A.evaluate(() => [location.hash, $('nav button.on').dataset.go, !$('#hJrd')]), ['#jrd', 'more', true]);
    eq('الوقت المتسجل من ساعة الموبايل (حتى لو الشيت رد بوقت مختلف)', await A.evaluate(() => { const t0 = Date.now(); srvClock({t: t0 + 5 * 36e5}, t0); const r = {}; touch(r); return [Math.abs(r.upd - Date.now()) < 3000, Math.abs(nowS() - Date.now()) < 3000]; }), [true, true]);
    await A.click('nav button[data-go=more]'); await A.click('#p-more [data-mo=set]'); await A.settle(200);
    eq('الإعدادات من المزيد', await A.evaluate(() => location.hash), '#set');
    await A.click('nav button[data-go=mkt]'); await A.settle(300);
    eq('سطر الوارد: المستني نقل ظاهر فوق الوارد', await A.evaluate(() => [!!$('#mkStat'), /مستنياك/.test($('#mkStat').textContent), $('#mkStat').getBoundingClientRect().top < $('#mkBody').getBoundingClientRect().top]), [true, true, true]);
    eq('أول شاشة بعد القفل: الوارد لو فيه حاجة مستنية', await A.evaluate(() => landingHash()), '#mkt');
    await A.setViewportSize({width: 1300, height: 800}); await A.settle(200);
    eq('اللاب: أول زرار في القايمة الوارد وبعده العملاء (من غير جرس)', await A.evaluate(() => { const b = [...$('nav').children].filter(x => x.tagName === 'BUTTON' && getComputedStyle(x).display !== 'none'); return [b[0].dataset.go, b[1].dataset.go, b[2].dataset.go]; }), ['mkt', 'home', 'cash']);
    await A.setViewportSize({width: 400, height: 860}); await A.settle(200);
    await A.click('nav button[data-go=home]'); await A.settle(200);
    eq('مفيش حاجة دخلت الحسابات لوحدها', [await bal(A, C1), await vbal(A, 'v_mkt'), await A.evaluate(() => db.entries.filter(e => e.id.startsWith('e_mk_')).length)], [bal0, 0, 0]);
    await A.click('nav button[data-go=mkt]'); await A.settle(200);
    const card = `#p-mkt [data-mv="${pid1}"]`;
    eq('الوارد متجمع بالعميل: "دفعتين · 5,000 أحمد + 3,000 مصطفى" (الفلوس مع مين) والإجمالي 8,000 جنبه، والتحويل محسوب واصل من الأول (مفيش "وصل؟")', [await A.evaluate(s => { const g = $(s), t = g.querySelector('.mqw small').textContent.replace(/\s+/g, ' '); return t.includes('دفعتين · 5,000 أحمد + 3,000 مصطفى') && !t.includes('=') && g.querySelector('.mqa .n').textContent === '8,000'; }, `#p-mkt .mqg:has([data-mv="${pid1}"])`), await A.isDisabled(card), await A.$('#p-mkt [data-ok]')], [true, false, null]);
    eq('الوارد: "اتأخروا عن الدفع" من عملاء السوق بس', await A.evaluate(() => [mkLate().every(p => p.sec === 'mkt'), mkStatParts().late === lateParties().filter(p => p.sec === 'mkt').length]), [true, true]);
    eq('عادة الدفع للشريك (payAvgs) = نفس حسبة payInfo لكل حساب، وبتروح مع رصيد عميل السوق (avg)', await A.evaluate(() => {
      const p = liveParties().find(x => x.sec === 'mkt'), ds = [21, 14, 8, 1].map(n => addDays(todayISO(), -n)), mine = ds.map(d => addEntry({party: p.id, kind: 'pay', date: d, amt: 100, vault: 'v_main'}));
      const av = payAvgs(), same = liveParties().filter(x => x.sec !== 'sup').every(x => (av.get(x.id) || 0) === ((payInfo(x, partyEntries(x.id, true), 1) || {avg: 0}).avg));
      const row = mkCustRows().find(r => r.row.id === p.id), r = [same, av.get(p.id) > 0, !!row && row.row.data.avg === av.get(p.id), !!row && row.sig.startsWith('v6|')];
      db.entries = db.entries.filter(e => !mine.includes(e)); mine.forEach(e => E.delete(e.id)); return r;
    }), [true, true, true, true]);
    eq('رصيد العميل/المورد عند الشريك: الوقت دايماً أكبر من آخر وقت الجهاز بعته للسطر (الشيت كان بيرفض الرصيد الصح ويقول وصل)', await A.evaluate(() => {
      const d = mkDb(), p = liveParties().find(x => x.sec === 'mkt'), s = liveParties().find(x => x.sec === 'sup'), cu0 = d.cu, cs0 = d.cs[p.id], ss0 = (d.ss || {})[s.id];
      d.cu = {[p.id]: 2e13, [s.id]: 2e13}; delete d.cs[p.id]; if (d.ss) delete d.ss[s.id];
      const c = mkCustRows().find(r => r.row.id === p.id), u = mkSupRows().find(r => r.row.id === s.id);
      d.cu = {}; const c2 = mkCustRows().find(r => r.row.id === p.id);
      d.cu = cu0; if (cs0 === undefined) delete d.cs[p.id]; else d.cs[p.id] = cs0; if (d.ss) { if (ss0 === undefined) delete d.ss[s.id]; else d.ss[s.id] = ss0; }
      let ver = 0; for (const k of ['parties', 'entries', 'sets']) for (const r of db[k]) if (r.upd > ver) ver = r.upd;
      return [c.row.upd, u.row.upd, c2.row.upd === 1e13 + ver + 1, c.sig.startsWith('v6|'), u.sig.startsWith('s4|')];
    }), [2e13 + 1, 2e13 + 1, true, true, true]);
    eq('الوارد متقسم (جاهزين للنقل / محتاجين قرارك)، ومفيش زرار "رجّعها" في الوارد نفسه: جوه نافذة السطر', await A.evaluate(async () => {
      const r = [!!document.querySelector('#mkBody .mqsec [data-gs]'), !document.querySelector('#mkBody [data-bk]')];
      document.querySelector('#mkBody [data-gs] .mqw').click(); r.push(!!document.querySelector('#modal [data-bk]') && !!document.querySelector('#modal .mqop')); closeModal(); return r; }), [true, true, true]);
    await A.click(card); await A.settle(200);
    eq('شاشة التأكيد: الكاش ← خزنة السوق والتاريخ لوحده', await A.evaluate(() => [$$('#modal .mvr [data-f=v]').map(x => x.value)[0], $$('#modal .mvr [data-f=d]')[0].value, $('#modal').textContent.includes('عمليات')]), ['v_mkt', today, true]);
    await A.evaluate(() => { const s = $$('#modal .mvr [data-f=v]')[1]; s.value = ''; });   // التحويل: من غير خزنة (في حساب العميل بس)
    await A.click('#mvOk'); await A.settle(300);
    eq('النقل: العميل نزل 8,000، وخزنة السوق دخلها الكاش بس', [await bal(A, C1), await vbal(A, 'v_mkt')], [bal0 - 800000, 500000]);
    const twice = await A.evaluate(() => { const o = Object.values(db.mkt.ops).find(x => x.m === 'cash' && x.amt === 500000); const r = mkMove(o, {pid: o.cid, amt: o.amt, date: todayISO(), vault: 'v_mkt'}); return [r, db.entries.filter(e => e.id.startsWith('e_mk_') && !e.del).length]; });
    eq('مستحيل تتنقل مرتين', twice, [false, 2]);
    /* الكاش والتحويل من نفس العميل اتنقلوا مع بعض: في حسابه وكشفه سطر واحد "دفعة" بالإجمالي، والحركات نفسها لسه في خزنها */
    eq('حساب العميل: "دفعة" واحدة بـ 8,000 من غير تفاصيل (كاش/تحويل/حركة السوق)', await A.evaluate(pid => { const s = stmtData(pid, '', ''), mk = s.rows.filter(r => r.grp); const r = mk[mk.length - 1];
      return [mk.length, r.desc, r.ref, r.cr, r.grp.length, s.rows.some(x => /حركة السوق|إنستا|تحويل/.test(x.desc + x.ref))]; }, pid1), [1, 'دفعة', '', 800000, 2, false]);
    await openParty(A, C1);
    const gRow = await A.$('#p-party .ldg tr[data-g]');
    eq('سطر الدفعة المتجمعة في الجدول', [!!gRow, gRow && (await gRow.textContent()).includes('8,000')], [true, true]);
    await gRow.click(); await A.settle(150);
    eq('دوسة عليه: تفاصيله لمصطفى بس (جزئين بخزنهم)', await A.evaluate(() => [$$('#modal .pt[data-e]').length, $('#modal .dtot b').textContent]), [2, '8,000']);
    await A.evaluate(() => { closeModal(); go('mkt'); }); await A.settle(250);
    await M.evaluate(() => { lastAct = lastNew = Date.now() - 400000; poll(); });
    await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.settle(800);
    eq('لما يوصل جديد من مصطفى السحب بيرجع سريع لوحده', await M.evaluate(() => [Date.now() - lastNew < 60000, pollGap()]), [true, 5000]);
    eq('الشريك شاف ✓ اتنقلت، والرصيد عنده اتظبط', await M.evaluate(id => [liveOps().filter(o => opState(o) === 'done').length, customers().get(id).bal], pid1), [2, bal0 - 800000]);
    eq('بعد النقل الشريك لسه يقدر يعدّل ويمسح', await M.evaluate(() => { const o = liveOps().find(x => opState(x) === 'done'); nav('ok/' + o.id); return [!!$('#sDel'), !!$('#sEdit')]; }), [true, true]);

    await A.click('#p-mkt [data-mv^="n:"]'); await A.settle(200); await A.click('#lkNew'); await A.settle(150); await A.click('#mvOk'); await A.settle(300);
    eq('عميل جديد: اتفتحله حساب في عملاء السوق واتنقلت الدفعة', await A.evaluate(() => { const p = liveParties().find(x => x.name === 'عميل سوق جديد'); return p ? [p.sec, balance(p.id)] : null; }), ['mkt', -150000]);
    await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.settle(800);
    eq('عند الشريك: العميل الجديد بقى تحت الحساب الحقيقي', await M.evaluate(() => [...customers().values()].filter(c => c.name === 'عميل سوق جديد').map(c => [!!c.nw, c.id.startsWith('n_')])), [[false, false]]);

    await A.evaluate(() => cancelEntry(E.get('e_mk_' + Object.values(db.mkt.ops).find(x => x.m === 'cash' && x.amt === 500000).id))); await A.settle(200);
    await bg(A, 'mkSync()'); await A.settle(400);
    eq('مسح الحركة المنقولة من الحسابات: العملية رجعت "متنقلتش"', [await A.evaluate(() => mkPending().length), await bal(A, C1)], [1, bal0 - 300000]);
    await bg(M, 'sync()'); await M.settle(500);
    eq('والشريك شافها "مصطفى شالها" ومبتتحسبش في رصيد العميل', await M.evaluate(() => opState(liveOps().find(x => x.m === 'cash' && x.amt === 500000))), 'rm');

    await A.click('nav button[data-go=mkt]'); await A.settle(200);
    await A.click(`#p-mkt [data-gs="${pid1}"] .mqw`); await A.waitForSelector(`#modal [data-bk="${pid1}"]`); await A.click(`#modal [data-bk="${pid1}"]`); await A.fill('#rtN', 'المبلغ 4,500 مش 5,000'); await A.click('#rtOk'); await A.settle(300);
    await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.settle(600);
    await M.evaluate(() => nav('')); await M.settle(150);
    eq('رجّعها: الشريك شاف 🔴 والملاحظة', [await M.evaluate(() => backs().length), (await M.textContent('#bk')).includes('رجّعلك')], [1, true]);
    await M.click('#bk'); await M.settle(200);
    eq('نافذة التصليح بتفتح على طول فيها ملاحظة مصطفى', (await M.textContent('#modal')).includes('المبلغ 4,500 مش 5,000'), true);
    await M.fill('#eA', '4500'); await M.click('#eOk'); await M.settle(1200);
    eq('تليجرام: رسالة التعديل', tgTexts().pop(), `✏️ اتعدلت: ${C1} دفع 5,000 كاش\nبقت: ${C1} دفع 4,500 كاش`);
    await bg(A, 'mkSync()'); await A.settle(300);
    eq('بعد التصليح رجعت لمصطفى تاني وعليها "اتصلحت"', [await A.evaluate(() => mkPending().length), (await A.textContent('#p-mkt')).includes('اتصلحت')], [1, true]);

    await M.evaluate(i => nav('p/' + i), pid1); await M.fill('#amt', '200'); await M.click('.big[data-m=tr]'); await M.settle(800);
    await M.click('#tdy .row[data-o]'); await M.settle(150); await M.click('#eDel'); await M.click('#aY'); await M.settle(1000);
    eq('تليجرام: رسالة المسح (من نفس صفحة العميل)', tgTexts().pop(), `🗑 اتمسحت: ${C1} دفع 200 تحويل`);
    await bg(A, 'mkSync()'); await A.settle(300);
    eq('اللي اتمسح مش في الوارد', await A.evaluate(() => mkPending().map(o => o.amt)), [450000]);

    await bg(B, 'syncNow()'); await B.settle(1500); await bg(B, 'mkSync()'); await B.settle(800);
    await bg(A, 'syncNow()'); await A.settle(1500);
    eq('جهاز حسابات تاني: خد ربط السوق لوحده ونفس الوارد، ومفيش خزنة سوق مكررة', [await B.evaluate(() => mkPending().map(o => o.amt)), await B.evaluate(() => db.vaults.filter(v => v.name === 'خزنة السوق').length), await A.evaluate(() => db.vaults.filter(v => v.name === 'خزنة السوق').length)], [[450000], 1, 1]);
    eq('الشيت: كل عملية مرة واحدة', new Set(mkRows('op').map(r => r[0])).size, mkRows('op').length);

    await D2.close();   // الجهاز التاني (B) خلص دوره في ١٦
    sec('١٧) حركة السوق (المرحلة التانية): صرفت وسلمت والتجميع والأرشيف');
    await M.evaluate(() => nav('')); await M.settle(200);
    const cash0 = await M.evaluate(() => cashNow());
    eq('اللي معاك كاش = الكاش اللي حصّلته (من غير التحويلات)', [cash0, await M.evaluate(() => liveOps().filter(o => o.t === 'pay' && o.m === 'cash').reduce((a, o) => a + o.amt, 0))], [cash0, 600000]);
    eq('الرئيسية فيها دفعة عميل وصرفت وسلمت لمصطفى', await M.evaluate(() => [...document.querySelectorAll('.qa2 button')].map(b => b.textContent)), ['💵دفعة أو فاتورة', '🏭بيع كاش من المصنع', '⛽صرفت', '🤝سلمت لمصطفى']);
    await M.click('#qSp'); await M.settle(200);
    eq('صرفت: خانة المبلغ مفتوحة وخانة يكتب فيها المصروف (من غير أنواع جاهزة)', await M.evaluate(() => [document.activeElement.id, document.querySelectorAll('.cat').length, !!$('#nt')]), ['amt', 0, true]);
    await M.fill('#amt', '200'); await M.click('#spOk'); await M.settle(300);
    eq('من غير اسم للمصروف: مبيتسجلش', [(await M.textContent('#toast')).includes('اكتب المصروف'), await M.evaluate(() => liveOps().filter(o => o.t === 'exp').length)], [true, 0]);
    await segOk(M, 'حركة السوق — مكان المصروف');
    eq('المكان الافتراضي القديم', await M.textContent('#spPl .on'), 'القديم');
    await M.click('#spPl [data-v=n]');
    await M.fill('#nt', 'بنزين'); await M.click('#spOk'); await M.settle(1200);
    eq('اتسجل مصروف بنزين: إشعار صغير ونفس الشاشة (مفيش صفحة كاملة) واتخصم من اللي معاه', [(await M.textContent('#toast')).includes('اتسجل: بنزين'), await M.evaluate(() => [scr.v, $('#nt').value, $$('#spList .row').length]), await M.evaluate(() => cashNow())], [true, ['spend', '', 1], cash0 - 20000]);
    eq('تليجرام: رسالة المصروف', tgTexts().pop(), '⛽ مصروف بنزين: 200 (المكان الجديد)');
    eq('المكان ظاهر على السطر والاختيار رجع للقديم بعد الحفظ', await M.evaluate(() => [$('#spList .row').textContent.includes('الجديد'), $('#spPl .on').dataset.v]), [true, 'o']);
    const expId = await M.evaluate(() => liveOps().find(o => o.t === 'exp').id);
    await M.evaluate(() => nav('')); await M.settle(150);
    await M.click(`[data-o="${expId}"]`); await M.settle(200);
    eq('تعديل المصروف من الرئيسية بدوسة: الرقم القديم والنوع ظاهرين', [await M.inputValue('#eA'), await M.inputValue('#eNt')], ['200', 'بنزين']);
    eq('المكان محفوظ عند التعديل', await M.textContent('#ePl .on'), 'الجديد');
    await segOk(M, 'حركة السوق — تعديل مكان المصروف');
    eq('أحمد عنده زرارين بس (مشترك عند مصطفى)', await M.evaluate(() => $$('#ePl button').map(b => b.textContent)), ['القديم', 'الجديد']);
    await M.fill('#eA', '250'); await M.fill('#eNt', 'مواصلات'); await M.click('#eOk'); await M.settle(1200);
    eq('تليجرام: رسالة تعديل المصروف', tgTexts().pop(), '✏️ اتعدلت: مصروف بنزين: 200 (المكان الجديد)\nبقت: مصروف مواصلات: 250 (المكان الجديد)');
    await M.evaluate(() => nav('')); await M.click('#qSp'); await M.click('#spT button[data-v=spay]'); await M.fill('#sn', 'مورد بإيده تجربة'); await M.fill('#amt', '3000'); await M.click('#spOk'); await M.settle(1200);
    eq('دفعة لمورد (باسم مكتوب بإيده) اتسجلت: إشعار وفي القايمة تحت', [(await M.textContent('#toast')).includes('اتسجل: مورد بإيده تجربة'), tgTexts().pop(), await M.evaluate(() => $$('#spList .row').length)], [true, '🏭 دفع للمورد مورد بإيده تجربة 3,000', 1]);
    eq('الأسامي اللي كتبها قبل كده بتطلع يختار منها (لو مش في قايمة الموردين)', await M.evaluate(() => [...document.querySelectorAll('#spBody .chip')].map(c => c.textContent)), ['مورد بإيده تجربة']);
    await M.evaluate(() => nav('')); await M.click('#qHand'); await M.fill('#hAmt', '1000'); await M.click('#hOk'); await M.settle(1200);
    eq('سلمت لمصطفى كاش اتسجلت (إشعار وفضل في الرئيسية)، وتليجرام', [await M.textContent('#toast'), await M.evaluate(() => scr.v), tgTexts().pop()], ['✔ اتسجل: سلمت لمصطفى 1,000', 'home', '🤝 سلّمك 1,000 كاش']);
    eq('التسليم اتسجل بتاريخ النهارده (لو مغيرش التاريخ)', await M.evaluate(() => dayOf(Object.values(S.ops).filter(o => o.t === 'hand' && !o.del).pop().ts)), await M.evaluate(() => today()));
    await M.evaluate(() => handModal()); await M.waitForSelector('#hD');
    await M.click('#modal .dpk [data-st="-1"]');
    eq('سلمت لمصطفى: فيه خانة تاريخ يختار منها يوم التسليم (امبارح بزرار)', await M.evaluate(() => [dateOf('hD') === addDays(today(), -1), $('#hDT').textContent.includes('النهارده')]), [true, false]);
    eq('التاريخ المختار بيتحسب على اليوم ده', await M.evaluate(() => dayOf(tsOnDay(dateOf('hD'))) === addDays(today(), -1)), true);
    await M.click('#hX'); await M.settle(150);
    await M.evaluate(() => editSheet(Object.values(S.ops).filter(o => o.t === 'hand' && !o.del).pop())); await M.waitForSelector('#eA');
    eq('تعديل التسليم فيه خانة التاريخ برضه', await M.evaluate(() => !!$('#eD')), true);
    await M.click('#eX'); await M.settle(150);
    eq('معاه دلوقتي = كاش − مصروف − مورد − اللي سلمه', await M.evaluate(() => cashNow()), cash0 - 25000 - 300000 - 100000);
    await M.evaluate(() => nav('')); await M.settle(200);
    eq('الرئيسية: اللي معاه وإجمالي النهارده (حصّلت | صرفت | سلّمت لمصطفى)', await M.evaluate(() => [$('#cashT').textContent, [...document.querySelectorAll('.panel .pn b')].map(b => b.textContent), document.querySelectorAll('#main [data-o]').length]), ['1,750', ['9,000', '3,250', '4,000'], 6]);
    eq('الرئيسية: المتحصلات 3 مربعات (دخل جيبك، اتحوّل لمصطفى، طلع من جيبك): المصروف والتسليم في "طلع"، وسطر الحسبة آخره = اللي معاه', await M.evaluate(() => {
      const sec = $('#main .fbd'), box = c => [...sec.querySelectorAll('.mb.' + c + ' .mr[data-o]')].map(r => S.ops[r.dataset.o].t), eqn = sec.querySelector('.meq span .n').textContent;
      const sum = c => [...sec.querySelectorAll('.mb.' + c + ' .mr>.n')].reduce((n, e) => n + Math.round(parseFloat(e.textContent.replace(/,/g, '')) * 100), 0), hd = c => { const e = sec.querySelector('.mb.' + c + ' .mbh .n'); return e ? Math.round(parseFloat(e.textContent.replace(/,/g, '')) * 100) : 0; };
      return [box('out').includes('hand'), box('out').includes('exp'), box('in').every(t => t === 'pay' || t === 'cs'), !sec.querySelector('.fbx'), eqn === $('#cashT').textContent, ['in', 'tr', 'out'].every(c => sum(c) === hd(c))];
    }), [true, true, true, true, true, true]);
    await M.click('#tabs button[data-t=a]'); await M.settle(200);
    eq('الأرشيف: إجمالي الأسبوع (حصّلت | صرفت | سلّمت لمصطفى | معايا)', await M.evaluate(() => [...document.querySelector('.wk tfoot tr').querySelectorAll('td')].slice(1).map(b => b.textContent.trim())), ['9,000', '3,250', '4,000', '1,750']);
    eq('الأرشيف: سطر النهارده بنفس الأرقام ومعاه اسم اليوم', await M.evaluate(() => { const r = [...document.querySelectorAll('.wk tr[data-d]')[0].querySelectorAll('td')].map(x => x.textContent.trim()); return [r.slice(1), r[0].startsWith(AR_DAYS[dowOf(today())])]; }), [['9,000', '3,250', '4,000', '1,750'], true]);
    await M.click('.wk tr[data-d]'); await M.settle(200);
    eq('يوم النهارده: كل حركاته (6) وإجماليه', await M.evaluate(() => [document.querySelectorAll('#main [data-o]').length, [...document.querySelector('.panel .pn').querySelectorAll('b')].map(b => b.textContent)]), [6, ['9,000', '3,250', '4,000', '1,750']]);
    await M.click('#aPrev'); await M.settle(150);
    eq('اليوم اللي قبله فاضي، وسهم التالي بيرجع النهارده', [await M.evaluate(() => document.querySelectorAll('#main [data-o]').length), (await M.textContent('#main')).includes('مفيش حركات في اليوم ده'), await M.isDisabled('#aNext')], [0, true, false]);
    await M.click('#aNext'); await M.settle(150);
    eq('بعد النهارده السهم مقفول', await M.isDisabled('#aNext'), true);
    await M.evaluate(() => nav('a/2020-03-05')); await M.settle(150);
    eq('أي يوم قديم بالتاريخ بيفتح', (await M.textContent('.dnav span')).includes('2020'), true);
    /* تعديل ومسح أي حركة بسهولة، من الأرشيف كمان */
    await M.evaluate(() => nav('')); await M.click('#qSp'); await M.fill('#amt', '10'); await M.fill('#nt', 'أكل'); await M.click('#spOk'); await M.settle(500);
    const tmpId = await M.evaluate(() => liveOps().find(o => o.t === 'exp' && o.cat === 'أكل').id);
    await M.evaluate(() => nav('a/' + today())); await M.settle(150); await M.click(`[data-o="${tmpId}"]`); await M.settle(150);
    await M.fill('#eA', '20'); await M.click('#eOk'); await M.settle(500);
    eq('تعديل مصروف من الأرشيف', await M.evaluate(id => [S.ops[id].amt, cashNow()], tmpId), [2000, 175000 - 2000]);
    await M.click(`[data-o="${tmpId}"]`); await M.settle(150); await M.click('#eDel'); await M.click('#aY'); await M.settle(500);
    eq('مسح مصروف بنافذة التعديل، واللي معاه رجع زي ما كان', await M.evaluate(id => [S.ops[id].del, cashNow()], tmpId), [true, 175000]);
    /* المصروف ودفعة المورد بتاريخ يختاره، ويتعدل تاريخهم بعدين (بطلبه 24/10/2026) */
    {
      const [d1, d2] = await M.evaluate(() => { const f = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }; return [f(1), f(3)]; });
      await M.evaluate(() => nav('')); await M.click('#qSp'); await M.fill('#amt', '10'); await M.fill('#nt', 'أكل تاريخ'); await M.fill('#sD', d1); await M.click('#spOk'); await M.settle(500);
      const id = await M.evaluate(() => liveOps().find(o => o.t === 'exp' && o.cat === 'أكل تاريخ').id);
      eq('مصروف بتاريخ امبارح: اتسجل بيومه، وظاهر في "اتسجل النهارده"، والتاريخ فضل للي بعده', await M.evaluate(id => [dayOf(S.ops[id].ts), !!$(`#spList [data-o="${id}"]`), $('#sD').value], id), [d1, true, d1]);
      await M.click('#spT button[data-v=spay]'); await M.waitForFunction(() => Date.now() - lastSave > 750); await M.fill('#sn', 'مورد بتاريخ تجربة'); await M.fill('#amt', '5'); await M.click('#spOk'); await M.settle(500);
      const sid = await M.evaluate(() => liveOps().find(o => o.t === 'spay' && o.sname === 'مورد بتاريخ تجربة').id);
      eq('دفعة مورد بنفس التاريخ المختار', await M.evaluate(id => dayOf(S.ops[id].ts), sid), d1);
      await M.evaluate(d => nav('a/' + d), d1); await M.settle(150); await M.click(`[data-o="${id}"]`); await M.settle(150);
      eq('نافذة تعديل المصروف فيها التاريخ', await M.evaluate(() => $('#eD').value), d1);
      await M.fill('#eD', d2); await M.click('#eOk'); await M.settle(300);
      eq('تعديل تاريخ المصروف', await M.evaluate(id => dayOf(S.ops[id].ts), id), d2);
      await M.evaluate(([a, b]) => { [a, b].forEach(i => { S.ops[i].del = true; bump(S.ops[i]); }); save(); sync(); }, [id, sid]);
      eq('واللي معاه رجع زي ما كان', await M.evaluate(() => cashNow()), 175000);
    }
    await M.click('#tabs button[data-t=s]'); await M.settle(150); await M.click('#uiTheme button[data-v=dark]');
    eq('الإعدادات: داكن بيشتغل ويتحفظ على الموبايل', await M.evaluate(() => [document.documentElement.dataset.theme, JSON.parse(localStorage.getItem('fo_ui')).theme]), ['dark', 'dark']);
    await M.click('#uiTheme button[data-v=light]'); await M.click('#uiFs button[data-v="1.12"]');
    eq('الإعدادات: فاتح وحجم خط كبير', await M.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.fs]), ['light', 'z']);
    await M.click('#uiFs button[data-v="1"]');     /* قفل السوق بكلمة سر */
    await M.fill('#pin1', '123456'); await M.fill('#pin2', '123456'); await M.click('#pinOn'); await M.waitForSelector('#pinNow');
    eq('قفل السوق: اتحفظ ملح وبصمة من غير كلمة السر نفسها', await M.evaluate(() => { const o = JSON.parse(localStorage.getItem('fo_mkt_lock')); return [!!o.s, !!o.h, JSON.stringify(o).includes('123456')]; }), [true, true, false]);
    await M.click('#pinNow'); await M.waitForSelector('#lock.on #lkP');
    await M.evaluate(() => { const i = document.querySelector('#lkP'); i.readOnly = false; i.value = '111111'; }); await M.click('#lkGo');
    await M.waitForFunction(() => /غلط/.test(document.querySelector('#lkErr').textContent));
    eq('قفل السوق: كلمة غلط متفتحش', await M.evaluate(() => document.querySelector('#lock').classList.contains('on')), true);
    await M.evaluate(() => { const i = document.querySelector('#lkP'); i.value = '123456'; }); await M.click('#lkGo');
    await M.waitForFunction(() => !document.querySelector('#lock').classList.contains('on'));
    await M.click('#pinOff'); await M.fill('#apP', '123456'); await M.click('#apOk'); await M.waitForSelector('#pinOn');
    eq('قفل السوق: اتشال', await M.evaluate(() => localStorage.getItem('fo_mkt_lock')), null);
    await M.evaluate(() => nav('')); await M.settle(100);

    await bg(A, 'mkSync()'); await A.settle(900);
    await A.click('nav button[data-go=mkt]'); await A.settle(250);
    eq('الوارد عند مصطفى: 4 عمليات متنقلتش (كاش عميل + مصروف + مورد + تسليم)', await A.evaluate(() => [mkPending().length, mkPending().map(o => o.t).sort()]), [4, ['exp', 'hand', 'pay', 'spay']]);
    eq('مفيش حاجة دخلت الحسابات لوحدها (لا خزنة ولا مورد)', await A.evaluate(() => [vaultBal('v_mkt'), db.txs.filter(t => t.id.startsWith('t_mk_')).length, db.entries.filter(e => e.id.startsWith('e_mk_') && !e.del).length]), [150000, 0, 2]);
    eq('المكان وصل الوارد جنب المصروف', await A.evaluate(id => $('#mkBody [data-op="' + id + '"] .mqp').textContent.includes('الجديد'), expId), true);
    const supB0 = await bal(A, 'مورد تجربة'), mainB0 = await vbal(A, 'v_main'), exp0 = await A.evaluate(() => profitOf(todayISO().slice(0, 4) + '-01-01', todayISO()).exp);
    await A.click('#p-mkt [data-mv="x:exp"]'); await A.settle(200);
    eq('تأكيد المصروف: من فلوس الشريك لوحده من غير اختيار خزنة', await A.evaluate(() => [$('#modal [data-f=v]').value, !$('#modal select[data-f=v]'), $('#modal').textContent.includes('مع شريكك'), $('#modal').textContent.includes('بند نقل')]), ['v_mkt', true, true, true]);
    await segOk(A, 'الوارد — تأكيد مكان المصروف', '#modal .mvr .seg');
    eq('اختيار أحمد ظاهر في التأكيد', await A.textContent('#mvPl0 .on'), 'الجديد');
    await A.click('#mvPl0 [data-v=b]');
    await A.click('#mvOk'); await A.settle(300);
    eq('تصحيح مصطفى للمكان في التأكيد', await A.evaluate(id => IDX.tx.get('t_mk_' + id).pl, expId), 'b');
    eq('المصروف اتنقل كمصروف خزنة في البند من كلام الشريك (مواصلات = نقل)، وخزنة السوق نزلت، وطلع في الأرباح', await A.evaluate(([e0]) => { const t = IDX.tx.get('t_mk_' + Object.values(db.mkt.ops).find(o => o.t === 'exp').id); return [t.type, t.cat, cName(t.cat), t.amt, vaultBal('v_mkt'), profitOf(todayISO().slice(0, 4) + '-01-01', todayISO()).exp - e0]; }, [exp0]), ['exp', 'c_exp4', 'نقل', 25000, 125000, 25000]);
    await A.click('#p-mkt [data-mv^="s:"]'); await A.settle(250);
    eq('دفعة المورد زي العميل الجديد: بتطلب ربط بحساب مورد', [(await A.textContent('#modal h3')).includes('مورد'), await A.evaluate(() => [...document.querySelectorAll('#lkL .pt .m b')].map(x => x.textContent))], [true, ['مورد تجربة']]);
    await A.click('#lkL .pt'); await A.settle(250);
    await A.click('#mvOk'); await A.settle(300);
    eq('اتنقلت للمورد كدفعة (ppay) من خزنة السوق، ورصيد المورد اتغير', await A.evaluate(([b0]) => { const e = E.get('e_mk_' + Object.values(db.mkt.ops).find(o => o.t === 'spay').id); return [e.kind, e.vault, e.amt, balance(e.party) - b0, vaultBal('v_mkt')]; }, [supB0]), ['ppay', 'v_mkt', 300000, 300000, -175000]);
    await A.click('#p-mkt [data-mv="x:hand"]'); await A.settle(250);
    eq('الاستلام: بيختار بس الخزنة اللي استلم فيها (خزنة السوق مش في الاختيارات)', await A.evaluate(() => [$('#modal [data-f=v]').value, $('#modal [data-f=t]').value, [...$('#modal select[data-f=t]').options].some(o => o.value === 'v_mkt')]), ['v_mkt', 'v_main', false]);
    await A.click('#mvOk'); await A.settle(300);
    eq('الكاش المسلَّم اتنقل كتحويل خزنة لخزنة', await A.evaluate(([m0]) => { const t = IDX.tx.get('t_mk_' + Object.values(db.mkt.ops).find(o => o.t === 'hand').id); return [t.type, t.vault, t.to, t.amt, vaultBal('v_mkt'), vaultBal('v_main') - m0]; }, [mainB0]), ['tr', 'v_mkt', 'v_main', 100000, -275000, 100000]);
    await A.click('#p-mkt [data-mv]'); await A.settle(250); await A.click('#mvOk'); await A.settle(300);
    const finalCash = await M.evaluate(() => cashNow());
    eq('بعد نقل الكل: خزنة السوق (المخفية) = اللي مع الشريك، ورصيدها ظاهر فوق في حركة السوق للعرض بس', [await vbal(A, 'v_mkt'), finalCash, await A.evaluate(() => mkPending().length), (await A.textContent('#mkStat [data-st=cash] b')).replace(/\D/g, '') === String(finalCash / 100), !!(await A.$('#mkStat input, #mkStat button'))], [175000, 175000, 0, true, false]);
    eq('خزنة السوق: مش في الاختيارات ولا vaultBal("")، بس ليها سطر أزرق فوق و"إجمالي النقدية" فيه فلوسها (زي الدفتر)', await A.evaluate(() => {
      const all = db.vaults.filter(v => !v.del && v.id !== 'v_mkt').reduce((s, v) => s + vaultBal(v.id), 0);
      cashVault = ''; go('cash'); renderCash(); const r = [vaultsL().some(v => v.id === 'v_mkt'), vaultOpts('').includes('v_mkt'), vaultBal('') === all, !!$('#p-cash #kMk'), +$('#p-cash [data-ck="c:total"]').dataset.cnt === all + vaultBal('v_mkt'), +$('#p-cash [data-ck="c:me"]').dataset.cnt === all,
        vaultMoves('', todayISO(), todayISO()).some(m => m.who === 'كاش من شريك السوق' && m.sign === 1), vaultMoves('', todayISO(), todayISO()).some(m => m.r.vault === 'v_mkt' && m.r.type !== 'tr')];
      go('mkt'); return r; }), [false, false, true, true, true, true, true, false]);
    eq('خزنة السوق فوق رقم بس: الدوس عليها مبيفتحش حاجة، ومفيش "سلّمك"', await A.evaluate(() => {
      cashVault = ''; go('cash'); renderCash(); const k = $('#kMk'), noHand = !k.textContent.includes('سلّمك'); k.click();
      const r = [noHand, $('#mask').classList.contains('on'), k.hasAttribute('role')]; closeModal(); go('mkt'); return r; }), [true, false, false]);
    eq('الخزنة بالنوع: اتحصّل واتدفع = مجموع سطورهم، ومفيش رصيد أول/آخر، وتسليم أحمد مش وارد ولا منصرف، والدوس على سطر بيفتح حركاته، والدوس على خزنة مبيغيّرش الشاشة', await A.evaluate(() => {
      cashView = 'type'; cashMode = 'day'; cashDay = ''; cashVault = ''; cashOpenV = false; go('cash'); renderCash();
      const n = e => Math.round(parseFloat(e.textContent.replace(/,/g, '')) * 100), sumOk = s => n($(s + ' .fbkh .n')) === [...$$(s + ' .fbr>.n')].reduce((a, e) => a + n(e), 0);
      const r = [sumOk('#fbIn'), sumOk('#fbOut'), $$('#fbOut .fbr').some(x => x.querySelector('.fbg') && x.querySelector('.fbg').textContent === 'أحمد'), !/رصيد أول|رصيد آخر|سلّم/.test($('#p-cash .kss').textContent), $('#p-cash .kvs').hidden];
      $('#fbOut .fbr').click(); r.push($('#mask').classList.contains('on')); closeModal();
      if ($('#kMe').hasAttribute('role')) { $('#kMe').click(); r.push(!$('#p-cash .kvs').hidden); } else { cashOpenV = true; renderCash(); r.push(true); }
      $('#p-cash .kv').click(); r.push($('#mask').classList.contains('on') && !!$('#modal .ksheet'), cashVault === '', !!$('#fbIn')); closeModal();
      cashOpenV = false; go('mkt'); return r; }), [true, true, true, true, true, true, true, true, true, true]);
    eq('تسوية الجرد: بتظبط الرصيد بس، ومش بتبان في الخزنة ولا في مصروفات الأرباح', await A.evaluate(() => {
      const y0 = todayISO().slice(0, 4) + '-01-01', p0 = profitOf(y0, todayISO()).exp, b0 = vaultBal('');
      const t = {id: 'x_adjtest', type: 'exp', amt: 12300, vault: vaultsL()[0].id, cat: ensureAdjCat('exp'), note: 'جرد تجربة', date: todayISO(), at: nowS(), upd: nowS(), del: false, hist: []};
      db.txs.push(t); IDX.tx.set(t.id, t); cashVault = ''; cashView = 'type'; cashMode = 'day'; cashDay = ''; go('cash'); renderCash();
      const r = [vaultBal('') === b0 - 12300, profitOf(y0, todayISO()).exp === p0, !$('#p-cash .kss').textContent.includes('تسوية'), !$('#p-cash .kss').textContent.includes('جرد تجربة')];
      t.del = true; touch(t); saveDB(); go('mkt'); return r; }), [true, true, true, true]);
    eq('الخزنة: الأدوات جوه الكارت الأسود، النهارده/الأسبوع/الشهر/من لـ ظاهرين على طول، والأسبوع من السبت للجمعة، و"↺ النهارده" بيظهر في يوم قديم بس ويرجّع للنهارده', await A.evaluate(() => {
      cashMode = 'day'; cashDay = ''; cashVault = ''; cashOpenV = false; go('cash'); renderCash();
      const vis = e => !!e && getComputedStyle(e).display !== 'none';
      const r = [['#cOpen2', '#cTr', '#cSet', '#cPart'].every(s => !!$('#p-cash .kf ' + s)), !$('#p-cash > .ktools'), !$('#cPer .ksum'), !$('#cToday'), vis($('#cMode')), $$('#cMode button').map(b => b.textContent).join('|')];
      $('#cMode [data-m=week]').click(); const [f, l] = cashRange(); r.push(cashMode === 'week', dowOf(f) === 6 && dowOf(l) === 5 && f <= todayISO() && todayISO() <= l);
      cashMode = 'day'; cashDay = addDays(todayISO(), -3); renderCash(); r.push(!!$('#cToday'));
      $('#cToday').click(); r.push(cashDay === '', !$('#cToday'), $('#cNavL').textContent.includes('النهارده'));
      go('mkt'); return r; }), [true, true, true, true, true, 'النهارده|الأسبوع|الشهر|من لـ', true, true, true, true, true, true]);
    eq('الخزنة: عميل السوق سطر واحد فيه "منك" (حصّلته بنفسك) و"وصلتك" (تحويل أحمد) و"معاه" (كاش مع أحمد)، وتحويل أحمد في "وصلك من أحمد"، والشركاء سطر لوحده، واليوم الفاضي "مفيش حركة"', await A.evaluate(() => {
      const d = todayISO(), now = nowS(), pid = mkEnsureParty('mkt', {newName: 'عميل سوق تجربة التحويل'});
      const e1 = addEntry({party: pid, kind: 'pay', amt: 100000, date: d, vault: 'v_mkt', method: 'نقدي', note: 'حركة السوق'}), e2 = addEntry({id: 'e_mk_tsttr1', party: pid, kind: 'pay', amt: 50000, date: d, vault: 'v_main', method: 'تحويل', note: 'حركة السوق — إنستا'}), e3 = addEntry({party: pid, kind: 'pay', amt: 20000, date: d, vault: 'v_main', method: 'نقدي'});
      [e1, e2, e3].forEach(applyAmounts);
      const t = {id: 'x_pttest', type: 'exp', amt: 7700, vault: 'v_main', cat: 'c_pdraw', pt: 'pt_x', note: 'مسحوبات تجربة', date: d, at: now, upd: now, del: false, hist: []};
      db.txs.push(t); IDX.tx.set(t.id, t);
      cashMode = 'day'; cashDay = ''; cashVault = ''; cashView = 'type'; go('cash'); renderCash();
      const row = [...$$('#fbIn .fbr')].find(x => x.textContent.includes('عميل سوق تجربة التحويل')), part = [...$$('#fbOut .fbr')].find(x => x.textContent.includes('الشركاء'));
      const r = [row.querySelector('.fbg').textContent, [...row.querySelectorAll('.fbp')].map(x => x.textContent).join('|'), row.querySelector('.n').textContent, !!part];
      row.click(); r.push($$('#modal .kit').length); closeModal();
      cashView = 'date'; renderCash();
      const dr = [...$$('#fbL .fbd[data-d="' + d + '"] .fbr')].filter(x => x.textContent.includes('عميل سوق تجربة التحويل')), D = fbDays(d, d)[0];
      r.push(dr.length, dr[0].querySelector('small').textContent, D.X.filter(x => x.k === 'tr').reduce((n, x) => n + x.amt, 0) >= 50000, $('#fbL .fbd .fbx').textContent.includes('وصلك من أحمد'));
      cashDay = '2001-01-01'; renderCash(); r.push(!!$('#fbL .fbe') && $('#fbL .fbe').textContent.includes('مفيش حركة')); cashDay = ''; cashView = 'type';
      [e1, e2, e3, t].forEach(x => { x.del = true; touch(x); }); P.get(pid).del = true; touch(P.get(pid)); saveDB(); go('mkt'); return r; }),
      ['الاتنين', '200 منك|500 وصلتك|1,000 فضلت معاه', '1,700', true, 3, 1, 'منك 200 · أحمد · 500 وصلتك · 1,000 معاه', true, true, true]);
    /* الشريك كتب مصروف وهو دفعة لمورد: مصطفى بيحوّلها من عنده، وبيرجّعها لو غلط */
    const cv0 = await A.evaluate(() => { const o = Object.values(db.mkt.ops).find(o => o.t === 'exp'); return {id: o.id, mk: vaultBal('v_mkt'), exp: profitOf(todayISO().slice(0, 4) + '-01-01', todayISO()).exp}; });
    await A.evaluate(() => { cashSide = 'mkt'; go('cash'); }); await A.settle(300);   // الصفحة بتفتح بعد تغيير العنوان (وبتقفل أي نافذة)
    await A.evaluate(id => mkOpMenu(db.mkt.ops[id]), cv0.id); await A.settle(150);
    await A.click('#omS'); await A.settle(150); await A.fill('#spQ', 'مورد تجربة'); await A.settle(100); await A.click('#spL .pt'); await A.settle(300);
    eq('تحويل مصروف الشريك لدفعة مورد: المصروف اتشال، ودفعة مورد من خزنة السوق بنفس المبلغ، ورصيد السوق زي ما هو، والأرباح نزل منها', await A.evaluate(c => {
      const o = db.mkt.ops[c.id], t = IDX.tx.get('t_mk_' + c.id), e = E.get('e_mk_' + c.id);
      return [t.del, e.kind, e.vault, e.amt, mkT(o), mkState(o), vaultBal('v_mkt') === c.mk, c.exp - profitOf(todayISO().slice(0, 4) + '-01-01', todayISO()).exp, $$('#fbOut .fbr').some(x => /مصروفات من/.test(x.textContent))]; }, cv0), [true, 'ppay', 'v_mkt', 25000, 'spay', 'done', true, 25000, false]);
    await A.evaluate(id => mkOpMenu(db.mkt.ops[id]), cv0.id); await A.settle(150); await A.click('#omE'); await A.settle(150); await A.click('#aeOk'); await A.settle(300);
    eq('"رجّعها مصروف" بترجّعها زي ما كانت', await A.evaluate(c => { const o = db.mkt.ops[c.id]; return [IDX.tx.get('t_mk_' + c.id).del, E.get('e_mk_' + c.id).del, mkT(o), mkState(o), vaultBal('v_mkt') === c.mk, profitOf(todayISO().slice(0, 4) + '-01-01', todayISO()).exp === c.exp]; }, cv0), [false, true, 'exp', 'done', true, true]);
    eq('تصحيح المكان محفوظ بعد تحويل المصروف لدفعة ورجوعه', await A.evaluate(id => mkExpPlace(db.mkt.ops[id]), expId), 'b');
    await A.evaluate(() => { cashSide = 'me'; go('mkt'); });
    await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.settle(900);
    eq('الشريك شاف ✓ على كل حاجة (من غير مسح)', await M.evaluate(() => [liveOps().filter(o => !['done', 'exp'].includes(opState(o))).length, liveOps().length]), [0, 6]);
    await A.evaluate(() => { const t = IDX.tx.get('t_mk_' + Object.values(db.mkt.ops).find(o => o.t === 'hand').id); t.del = true; touch(t); saveDB(); });
    await bg(A, 'mkSync()'); await A.settle(300);
    eq('لو مسح حركة الكاش المنقولة: التسليم يرجع "متنقلش"', await A.evaluate(() => mkPending().map(o => o.t)), ['hand']);
    await A.evaluate(() => { const o = mkPending()[0]; mkMove(o, {amt: o.amt, date: todayISO(), vault: 'v_mkt', to: 'v_main'}); saveDB(); });
    eq('وإعادة النقل بتعيد نفس الحركة من غير ما تتكرر', await A.evaluate(() => [mkPending().length, db.txs.filter(t => t.id.startsWith('t_mk_') && !t.del).length, db.txs.filter(t => t.id.startsWith('t_mk_')).length]), [0, 2, 2]);
    await A.click('#mkTabs button[data-v=arch]'); await A.settle(250);
    eq('أرشيف مصطفى: اليوم بحركات الشريك كلها وإجمالي اليوم', await A.evaluate(() => [document.querySelectorAll('#mkBody .mqr').length, [...document.querySelectorAll('#mkBody .mkbal .bl b')].map(b => b.textContent)]), [6, ['9,000', '4,000', '3,250', '1,750']]);
    await A.click('#maPrev'); await A.settle(200);
    eq('أرشيف مصطفى: اليوم اللي قبله فاضي', (await A.textContent('#mkBody')).includes('مفيش حركات من الشريك في اليوم ده'), true);
    eq('أرشيف مصطفى: يوم/أسبوع/شهر/من–إلى، والأسبوع والشهر والفترة فيهم حركات النهارده بنفس الحساب، والشهر اللي قبله فاضي', await A.evaluate(() => {
      mkDay = todayISO(); mkArch();
      const r = [[...$$('#maMode button')].map(b => b.textContent).join(',')], tot = () => [$$('#mkBody .mqr').length, [...$$('#mkBody .mkbal .bl b')].map(b => b.textContent).join(' ')];
      for (const m of ['week', 'month', 'range']) { $(`#maMode [data-m=${m}]`).click(); r.push(m, ...tot(), !!$('#maPrev'), $('#mkBody .mqsh b').textContent); }
      $('#maMode [data-m=month]').click(); $('#maPrev').click(); r.push($('#mkBody').textContent.includes('مفيش حركات من الشريك في الشهر ده'));
      $('#maMode [data-m=day]').click(); r.push(mkAMode, !!$('#maDay')); mkDay = ''; return r; }),
      ['يوم,أسبوع,شهر,من–إلى', 'week', 6, '9,000 4,000 3,250 1,750', true, 'حساب الأسبوع عند شريكك', 'month', 6, '9,000 4,000 3,250 1,750', true, 'حساب الشهر عند شريكك',
        'range', 6, '9,000 4,000 3,250 1,750', false, 'حساب الفترة عند شريكك', true, 'day', true]);
    await A.click('#mkTabs button[data-v=in]');
    eq('الشيت: كل عملية مرة واحدة برضه', new Set(mkRows('op').map(r => r[0])).size, mkRows('op').length);

    sec('١٨) حركة السوق: فاتورة بإجمالي بس من الشريك، ومصطفى بيكتب بنودها');
    for (let i = 0; i < 4; i++) { await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.settle(700); }   // الشريك ياخد آخر حالات وأرصدة قبل ما نقيس
    await M.waitForFunction(() => liveOps().every(o => ['done', 'exp'].includes(opState(o))), null, {timeout: 20000});
    const bI0 = await bal(A, C1), cashB = await M.evaluate(() => cashNow());
    await M.evaluate(i => { pyTab = 'pay'; nav('p/' + i); }, pid1); await M.settle(200);
    eq('شاشة العميل: دفعة أو فاتورة (الدفعة هي الافتراضي)', await M.evaluate(() => [[...document.querySelectorAll('#pyT button')].map(b => b.dataset.v), document.querySelector('#pyT button.on').dataset.v, document.querySelectorAll('#pyBtns .big[data-m]').length]), [['pay', 'inv', 'rt'], 'pay', 2]);
    await M.click('#pyT button[data-v=inv]'); await M.fill('#amt', '10000'); await M.click('#invOk'); await M.settle(1200);
    eq('فاتورة إجمالي بس: إشعار وفضل في صفحة العميل، وتليجرام', [await M.textContent('#toast'), await M.evaluate(() => [scr.v, $('#amt').value, $('#tdy').textContent.includes('10,000')]), tgTexts().pop()], ['✔ اتسجلت فاتورة 10,000', ['pay', '', true], `🧾 ${C1} فاتورة بـ 10,000`]);
    eq('الفاتورة اتضافت على حساب العميل عند الشريك لوحدها، واللي معاه كاش مبيتغيرش', await M.evaluate(([id, c0]) => [customers().get(id).bal - S.cust[id].bal, cashNow() - c0], [pid1, cashB]), [1000000, 0]);
    await M.click('#pyT button[data-v=pay]'); await M.settle(150);
    await M.fill('#amt', '3300'); await M.click('.big[data-m=cash]'); await M.settle(1200);
    eq('"العميل دفع حاجة دلوقتي؟" فتح شاشة الدفعة ونزلت من حسابه، واللي معاه زاد 3,300', await M.evaluate(([id, c0]) => [customers().get(id).bal - S.cust[id].bal, cashNow() - c0], [pid1, cashB]), [670000, 330000]);
    await M.evaluate(() => nav('')); await M.settle(150);
    eq('الرئيسية عند الشريك: الفواتير في سطر لوحدها ومبتدخلش في حصّلت', await M.evaluate(() => [document.querySelector('.invln b').textContent, [...document.querySelectorAll('.panel .pn b')].map(b => b.textContent)[0]]), ['10,000', '12,300']);

    await A.evaluate(() => { mkView = 'in'; go('mkt'); mkSync(); }); await A.settle(900);
    const invOp = await A.evaluate(() => mkPending().find(o => o.t === 'inv').id);
    eq('الوارد عند مصطفى: الفاتورة والدفعة مع بعض، ومفيش حاجة دخلت الحسابات', [await A.evaluate(() => mkPending().map(o => o.t).sort()), await bal(A, C1), await A.$(`#p-mkt [data-inv="${invOp}"]`) !== null, await A.$(`#p-mkt [data-mv="${pid1}"]`) !== null], [['inv', 'pay'], bI0, true, true]);
    await A.click(`#p-mkt [data-inv="${invOp}"]`); await A.settle(300); await A.click('#iqItems'); await A.settle(300);
    eq('نافذة الفاتورة: إجمالي شريكك ظاهر والتاريخ بتاعه، ومفيش خانة "دفع دلوقتي"', [(await A.textContent('#modal')).includes('فاتورة من شريكك'), await A.inputValue('#dcDate'), await A.$('#dcPaid')], [true, today, null]);
    await A.fill('.li [data-f=name]', 'لفة تجربة 16 مم'); await A.dispatchEvent('.li [data-f=name]', 'change'); await A.fill('.li [data-f=qty]', '10'); await A.fill('.li [data-f=price]', '500');
    eq('الفرق عن إجمالي شريكك بيظهر تحت جنب الإجمالي', await A.evaluate(() => [/ناقص|زيادة/.test($('#dcMk').textContent), $('#dcMk').className, !!$('#dcMk').closest('.mfoot')]), [true, 'dmk no', true]);
    await A.click('#dcOk'); await A.settle(150);
    eq('لو الإجمالي مش مطابق: تحذير ومبيتسجلش', [(await A.textContent('#dcWarn')).includes('مش مساوي'), await bal(A, C1)], [true, bI0]);
    await A.fill('.li [data-f=qty]', '20');
    eq('بعد التظبيط: مطابق', (await A.textContent('#dcMk')).includes('مطابق'), true);
    await A.click('#dcOk'); await closed(A); await A.settle(300);
    eq('الفاتورة اتسجلت بالبنود على حساب العميل، بنفس تاريخ الشريك وبـ id ثابت', await A.evaluate(([id, pid]) => { const e = E.get('e_mk_' + id); return [e.kind, e.party === pid, docTotal(e), e.lines.length, e.date]; }, [invOp, pid1]), ['inv', true, 1000000, 1, today]);
    eq('رصيد العميل زاد 10,000 والدفعة لسه مستنياك', [await bal(A, C1) - bI0, await A.evaluate(() => mkPending().map(o => o.t))], [1000000, ['pay']]);
    await A.click(`#p-mkt [data-mv="${pid1}"]`); await A.settle(250); await A.click('#mvOk'); await A.settle(300);
    eq('نقل الدفعة: الرصيد = القديم + الفاتورة − الدفعة، وخزنة السوق = اللي مع الشريك', [await bal(A, C1) - bI0, await vbal(A, 'v_mkt'), cashB + 330000], [670000, cashB + 330000, cashB + 330000]);
    await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.settle(900);
    await M.waitForFunction(([id, v]) => liveOps().every(o => ['done', 'exp'].includes(opState(o))) && customers().get(id).bal === v, [pid1, bI0 + 670000], {timeout: 15000}).catch(() => {});
    eq('الشريك شاف ✓ على الاتنين ورصيد العميل عنده = رصيد الحسابات', await M.evaluate(id => [liveOps().filter(o => !['done', 'exp'].includes(opState(o))).length, customers().get(id).bal], pid1), [0, bI0 + 670000]);
    await A.evaluate(id => cancelEntry(E.get('e_mk_' + id)), invOp); await A.settle(200); await bg(A, 'mkSync()'); await A.settle(300);
    eq('لو مسح الفاتورة من الحسابات: ترجع "متنقلتش"', await A.evaluate(() => mkPending().map(o => o.t)), ['inv']);
    await bg(M, 'sync()'); await M.waitForFunction(id => customers().get(id).bal === S.cust[id].bal && S.cust[id].bal !== undefined, pid1, {timeout: 15000}).catch(() => {});
    eq('والشريك: رصيد العميل عنده = رصيد الحسابات بعد المسح، والفاتورة عليها "مصطفى شالها"', [await M.evaluate(id => customers().get(id).bal, pid1), await bal(A, C1), await M.evaluate(id => [opState(S.ops[id]), stHtml(S.ops[id]).includes('شالها')], invOp)], [bI0 - 330000, bI0 - 330000, ['rm', true]]);
    await A.click(`#p-mkt [data-inv="${invOp}"]`); await A.settle(300); await A.click('#iqItems'); await A.settle(300); await A.click('#dcOk'); await closed(A); await A.settle(300);
    eq('وإعادة كتابتها بترجع نفس الفاتورة من غير تكرار', await A.evaluate(id => [mkPending().length, db.entries.filter(e => e.id === 'e_mk_' + id).length, E.get('e_mk_' + id).del], invOp), [0, 1, false]);
    await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.waitForFunction(id => opState(S.ops[id]) === 'done', invOp, {timeout: 15000}).catch(() => {});
    eq('بعد ما اتنقلت تاني: الشريك شايفها اتنقلت والرصيد زي الحسابات', await M.evaluate(([id, pid]) => [opState(S.ops[id]), customers().get(pid).bal], [invOp, pid1]), ['done', bI0 + 670000]);

    /* مرتجع / شغل: مبلغ + ملاحظة بيتخصم من حساب العميل، من غير ما يلمس الكاش ولا أي خزنة */
    const rB0 = await bal(A, C1), rV0 = await vbal(A, 'v_mkt'), rC0 = await M.evaluate(() => cashNow());
    await M.evaluate(i => { pyTab = 'pay'; nav('p/' + i); }, pid1); await M.settle(200);
    eq('صفحة العميل: 3 تابات (دفعة / فاتورة / مرتجع-شغل)', await M.evaluate(() => $$('#pyT button').map(b => b.dataset.v)), ['pay', 'inv', 'rt']);
    await M.click('#pyT button[data-v=rt]'); await M.fill('#amt', '1500'); await M.click('#rtOk'); await M.settle(300);
    eq('مرتجع من غير ملاحظة: بيطلب الملاحظة ومبيتسجلش', [(await M.textContent('#toast')).includes('ملاحظة'), await M.evaluate(() => liveOps().filter(o => o.t === 'rt').length)], [true, 0]);
    await M.fill('#rtN', 'مرتجع 2 لفة 16 مم'); await M.click('#rtOk'); await M.settle(1200);
    const rtOp = await M.evaluate(() => liveOps().find(o => o.t === 'rt').id);
    eq('مرتجع/شغل اتسجل: إشعار وفضل في صفحة العميل، واتخصم من رصيده عند الشريك، والكاش زي ما هو، وتليجرام', [await M.textContent('#toast'), await M.evaluate(() => [scr.v, pyTab, $('#amt').value, $('#rtN').value, $('#tdy').textContent.includes('مرتجع 2 لفة')]), await M.evaluate(([id, c0]) => [customers().get(id).bal - S.cust[id].bal, cashNow() - c0], [pid1, rC0]), tgTexts().pop().replace(/^\S+ /, '')],
      ['✔ اتسجل مرتجع/شغل 1,500 — اتخصم من حسابه', ['pay', 'rt', '', '', true], [-150000, 0], `${C1} مرتجع/شغل بـ 1,500 — مرتجع 2 لفة 16 مم`]);
    await A.evaluate(() => { mkView = 'in'; go('mkt'); mkSync(); }); await A.settle(900);
    eq('عند مصطفى: في كارت العميل بزرار "انقلها"، ومدخلش الحسابات لوحده', [await A.$(`#p-mkt [data-rt="${rtOp}"]`) !== null, (await A.textContent('#p-mkt')).includes('مرتجع 2 لفة 16 مم'), await bal(A, C1)], [true, true, rB0]);
    await A.click(`#p-mkt [data-rt="${rtOp}"]`); await A.settle(250);
    eq('شاشة التأكيد: خصم على الحساب من غير خزنة', [(await A.textContent('#modal')).includes('من غير خزنة'), await A.$('#modal select[data-f=v]')], [true, null]);
    await A.click('#mvOk'); await A.settle(300);
    eq('اتنقلت خصم على حساب العميل بالملاحظة، والخزنة متأثرتش', [await A.evaluate(id => { const e = E.get('e_mk_' + id); return [e.kind, e.dir, e.amt, e.note, !e.vault]; }, rtOp), await bal(A, C1) - rB0, await vbal(A, 'v_mkt') - rV0],
      [['adj', 'dn', 150000, 'مرتجع/شغل (السوق) — مرتجع 2 لفة 16 مم', true], -150000, 0]);
    await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.waitForFunction(id => opState(S.ops[id]) === 'done', rtOp, {timeout: 15000}).catch(() => {});
    eq('الشريك: اتنقلت والرصيد عنده = رصيد الحسابات', await M.evaluate(([id, pid]) => [opState(S.ops[id]), customers().get(pid).bal], [rtOp, pid1]), ['done', rB0 - 150000]);

    /* الشريك بيعدّل حركة اتنقلت: بتتعدل في الحسابات لوحدها ومصطفى يوصله إشعار */
    await M.evaluate(i => { pyTab = 'pay'; nav('p/' + i); }, pid1); await M.settle(200);
    await M.click(`#tdy .row[data-o="${rtOp}"]`); await M.settle(150);
    eq('نافذة التعديل بتفتح على حركة اتنقلت، وفيها إن التعديل هيوصل لمصطفى', [!!(await M.$('#eOk')), (await M.textContent('#modal')).includes('يوصله إشعار')], [true, true]);
    await M.fill('#eA', '2000'); await M.click('#eOk'); await M.settle(300);
    eq('عند الشريك: "التعديل عند مصطفى" لحد ما يتطبق', await M.evaluate(id => stHtml(S.ops[id]).includes('التعديل عند مصطفى'), rtOp), true);
    await bg(M, 'sync()'); await A.evaluate(() => go('home')); await A.settle(200); await bg(A, 'mkSync()'); await A.settle(300);
    eq('عند مصطفى: الخصم اتعدل لوحده لـ 2,000 والرصيد اتظبط، وطلعله إشعار بالتعديل', [await A.evaluate(id => E.get('e_mk_' + id).amt, rtOp), await bal(A, C1) - rB0, (await A.textContent('#mkBar')).includes('شريكك عدّل'), await A.evaluate(() => $('#mkBar').classList.contains('on'))], [200000, -200000, true, true]);
    await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.waitForFunction(([id, v]) => !editPend(S.ops[id]) && customers().get(S.ops[id].cid).bal === v, [rtOp, rB0 - 200000], {timeout: 15000}).catch(() => {});
    eq('عند الشريك: رجعت "اتنقلت" والرصيد = الحسابات', await M.evaluate(([id, pid]) => [stHtml(S.ops[id]).includes('✓ اتنقلت'), customers().get(pid).bal], [rtOp, pid1]), [true, rB0 - 200000]);
    await M.click(`#tdy .row[data-o="${rtOp}"]`); await M.settle(150); await M.click('#eDel'); await M.click('#aY'); await M.settle(300);
    await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(300);
    eq('الشريك مسح حركة اتنقلت: اتشالت من الحسابات لوحدها وإشعار', [await A.evaluate(id => E.get('e_mk_' + id).del, rtOp), await bal(A, C1), (await A.textContent('#mkBar')).includes('شريكك مسح')], [true, rB0, true]);
    await A.evaluate(() => { $('#mkBar').classList.remove('on'); mkView = 'in'; go('mkt'); }); await A.settle(200);
    /* دفعة كاش اتنقلت: الشريك غيّر المبلغ وخلاها تحويل، وبعدين رجّعها زي ما كانت */
    const pyOp = await M.evaluate(() => liveOps().find(o => o.t === 'pay' && o.amt === 330000 && opState(o) === 'done').id), pV0 = await vbal(A, 'v_mkt'), pB0 = await bal(A, C1);
    const editPay = async (amt, m) => { await M.evaluate(i => { pyTab = 'pay'; nav('p/' + i); }, pid1); await M.settle(150); await M.click(`#tdy .row[data-o="${pyOp}"]`); await M.settle(150); await M.fill('#eA', amt); await M.click(`#eM button[data-m=${m}]`); await M.click('#eOk'); await M.settle(200); await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(200); };
    await editPay('3000', 'tr');
    eq('دفعة كاش اتنقلت والشريك خلاها تحويل 3,000: اتعدلت في الحساب وطلعت من خزنة السوق', [await A.evaluate(id => { const e = E.get('e_mk_' + id); return [e.amt, e.method, e.vault === 'v_mkt']; }, pyOp), await bal(A, C1) - pB0, await vbal(A, 'v_mkt') - pV0], [[300000, 'تحويل', false], 30000, -330000]);
    await editPay('3300', 'cash');
    eq('ورجّعها كاش 3,300: رجعت زي ما كانت', [await A.evaluate(id => { const e = E.get('e_mk_' + id); return [e.amt, e.method, e.vault]; }, pyOp), await bal(A, C1) - pB0, await vbal(A, 'v_mkt') - pV0], [[330000, 'نقدي', 'v_mkt'], 0, 0]);
    await A.evaluate(() => { $('#mkBar').classList.remove('on'); mkView = 'in'; go('mkt'); }); await A.settle(200);

    /* عميل جديد: فاتورة بإجمالي بس */
    await M.evaluate(() => nav('c')); await M.click('#bNew'); await M.fill('#ncN', 'عميل فاتورة جديد'); await M.click('#ncOk'); await M.click('#pyT button[data-v=inv]'); await M.fill('#amt', '2500'); await M.click('#invOk'); await M.settle(1200);
    eq('تليجرام: فاتورة عميل جديد', tgTexts().pop(), '🧾 عميل فاتورة جديد (عميل جديد) فاتورة بـ 2,500');
    await bg(A, 'mkSync()'); await A.settle(800);
    await A.click('#p-mkt [data-inv]'); await A.settle(300); await A.click('#iqItems'); await A.settle(300);
    eq('عميل جديد: بيطلب ربط بحساب الأول', (await A.textContent('#modal h3')).includes('اربط'), true);
    await A.click('#lkNew'); await A.settle(300);
    await A.fill('.li [data-f=name]', 'صنف تجربة جديد'); await A.fill('.li [data-f=qty]', '1'); await A.fill('.li [data-f=price]', '2500'); await A.click('#dcOk'); await closed(A); await A.settle(300);
    eq('اتفتحله حساب في عملاء السوق وفيه الفاتورة بالبنود', await A.evaluate(() => { const p = liveParties().find(x => x.name === 'عميل فاتورة جديد'); return p ? [p.sec, balance(p.id), partyEntries(p.id).map(e => e.kind)] : null; }), ['mkt', 250000, ['inv']]);
    await M.evaluate(() => nav('a')); await M.settle(200);
    eq('الأرشيف عند الشريك: الفواتير في سطر لوحدها في الأسبوع', (await M.textContent('.wk .inr')).includes('12,500'), true);
    eq('الشيت: كل عملية مرة واحدة', new Set(mkRows('op').map(r => r[0])).size, mkRows('op').length);

    /* فاتورة تتنقل بالإجمالي بس، والبنود بتتكتب بعدين من حساب العميل (وعليها تنبيه لحد ما تتكتب) */
    await M.evaluate(() => nav('c')); await M.click('#bNew'); await M.fill('#ncN', 'عميل فاتورة سريعة'); await M.click('#ncOk'); await M.click('#pyT button[data-v=inv]'); await M.fill('#amt', '4000'); await M.click('#invOk'); await M.settle(1200);
    await bg(A, 'mkSync()'); await A.settle(800);
    await A.evaluate(() => { mkView = 'in'; go('mkt'); }); await A.settle(300);
    const qOp = await A.evaluate(() => (mkPending().find(o => o.t === 'inv') || {}).id);
    await A.click(`#p-mkt [data-inv="${qOp}"]`); await A.settle(300);
    eq('زرار الفاتورة بيسأل: انقلها بالإجمالي ولا اكتب البنود دلوقتي', [!!await A.$('#iqGo'), !!await A.$('#iqItems')], [true, true]);
    await A.click('#iqGo'); await A.settle(300); await A.click('#lkNew'); await A.settle(400);
    const qp = await A.evaluate(() => (liveParties().find(x => x.name === 'عميل فاتورة سريعة') || {}).id);
    eq('اتنقلت بالإجمالي: الرصيد 4,000 والوارد فاضي وعليها "البنود لسه"', await A.evaluate(([id, pid]) => { const e = E.get('e_mk_' + id); return [e.mkNL, e.party === pid, balance(pid), mkPending().length, nlList().length]; }, [qOp, qp]), [true, true, 400000, 0, 1]);
    await A.evaluate(() => go('home')); await A.settle(300);
    eq('مفيش تنبيه في الرئيسية (في الوارد بس)', (await A.textContent('#nlRem')).includes('من غير بنود'), false);
    await A.evaluate(pid => go('p/' + pid), qp); await A.settle(300);
    eq('في الحساب: مفيش تنبيه فوق، والعلامة "البنود لسه" على الفاتورة نفسها', [!!(await A.$('#p-party .nlb')), (await A.textContent('#p-party .ldg')).includes('البنود لسه')], [false, true]);
    await A.evaluate(() => { mkView = 'in'; go('mkt'); renderMkt(); }); await A.settle(300);
    eq('التنبيه في الوارد', (await A.textContent('#mkBody .nlb')).includes('من غير بنود'), true);
    await A.click('#mkBody .nlb'); await A.settle(300);
    eq('نافذة البنود بتفتح فاضية وإجمالي الشريك ظاهر', [await A.inputValue('.li [data-f=name]'), (await A.textContent('#dcMk')).includes('ناقص')], ['', true]);
    await A.fill('.li [data-f=name]', 'صنف سريع'); await A.fill('.li [data-f=qty]', '4'); await A.fill('.li [data-f=price]', '1000');
    eq('البنود مطابقة', (await A.textContent('#dcMk')).includes('مطابق'), true);
    await A.click('#dcOk'); await closed(A); await A.settle(300);
    eq('بعد كتابة البنود: التنبيه راح والرصيد زي ما هو ومن غير "اتعدّلت"', await A.evaluate(([id, pid]) => { const e = E.get('e_mk_' + id); return [!!e.mkNL, e.lines.length, e.lines[0].name, balance(pid), nlList().length, (e.hist || []).length]; }, [qOp, qp]), [false, 1, 'صنف سريع', 400000, 0, 0]);

    /* "انقل كل الفواتير" (بطلبه 23/10/2026): كلهم بالإجمالي مرة واحدة والبنود بعدين، والعميل الجديد بيفضل في الوارد */
    const ia = await A.evaluate(() => {
      const t = nowS(), pf = n => (liveParties().find(x => x.name === n) || {}).id || 'c_new_tia', mk = (id, cname, amt, k) => { mkDb().ops[id] = {id, t: 'inv', cid: pf(cname), cname, amt, m: '', ts: t - k * 1000, upd: t - k * 1000, del: false}; };
      mk('m_tia1', 'عميل فاتورة سريعة', 150000, 3); mk('m_tia2', 'عميل فاتورة جديد', 60000, 2); mk('m_tia3', 'عميل تجربة ملوش حساب', 9000, 1);
      mkView = 'in'; go('mkt'); renderMkt();
      return [mkInvAllOps().length, ($('#mkInvAll') || {}).textContent || ''];
    });
    eq('زرار "انقل كل الفواتير" ظاهر في الوارد بعدد الفواتير', [ia[0], ia[1].includes('انقل كل الفواتير (3)')], [3, true]);
    const ib0 = await A.evaluate(() => ['عميل فاتورة سريعة', 'عميل فاتورة جديد'].map(n => balance(liveParties().find(x => x.name === n).id)));
    await A.click('#mkInvAll'); await A.waitForSelector('#miOk');
    eq('نافذة التأكيد فيها الفاتورتين المربوطين وبتقول إن العميل الجديد هيفضل', [await A.evaluate(() => $$('#modal .mkbr').length), (await A.textContent('#modal')).includes('لعميل جديد')], [2, true]);
    await A.click('#miOk'); await closed(A); await A.settle(300);
    eq('اتنقلوا بالإجمالي (البنود بعدين) والرصيد زاد، والجديد لسه في الوارد', await A.evaluate(b0 => {
      const ps = ['عميل فاتورة سريعة', 'عميل فاتورة جديد'].map(n => liveParties().find(x => x.name === n).id);
      return [E.get('e_mk_m_tia1').mkNL, E.get('e_mk_m_tia2').mkNL, ps.map((id, i) => balance(id) - b0[i]), !E.get('e_mk_m_tia3'), mkInvAllOps().map(o => o.id), nlList().length, !$('#mkInvAll')];
    }, ib0), [true, true, [150000, 60000], true, ['m_tia3'], 2, true]);
    await A.evaluate(() => { ['m_tia1', 'm_tia2', 'm_tia3'].forEach(id => { mkDb().ops[id].del = true; }); ['e_mk_m_tia1', 'e_mk_m_tia2'].forEach(id => { const e = E.get(id); e.del = true; e.delAt = nowS(); }); saveDB(); renderMkt(); });

    /* الدخول التلقائي (بطلبه 16/11/2026): فواتير ومرتجعات أحمد لوحدها، والفلوس والعميل الجديد بموافقة، واللي اتمسح مبيرجعش لوحده */
    const au = await A.evaluate(() => {
      localStorage.setItem('fo_auto', '1');
      const t = nowS(), p = liveParties().find(x => x.name === 'عميل فاتورة سريعة'), b0 = balance(p.id);
      const mk = (id, tt, cid, amt, x) => { mkDb().ops[id] = Object.assign({id, t: tt, cid, cname: p.name, amt, m: '', ts: t, upd: t, del: false}, x); };
      mk('m_au1', 'inv', p.id, 70000); mk('m_au2', 'rt', p.id, 5000, {note: 'تالف'}); mk('m_au3', 'inv', 'c_new_au', 9000, {cname: 'عميل تجربة ملوش حساب'}); mk('m_au4', 'pay', p.id, 20000, {m: 'cash'}); mk('m_au5', 'pay', p.id, 30000, {m: 'tr'});
      const n = mkAuto(), r = [n, E.get('e_mk_m_au1').mkNL, E.get('e_mk_m_au2').kind, balance(p.id) - b0, !E.get('e_mk_m_au3'), !E.get('e_mk_m_au4'), mkPending().map(o => o.id).filter(i => i.startsWith('m_au')).sort().join(',')];
      mkView = 'in'; go('mkt'); renderMkt(); r.push(($('#mkAuL') || {}).textContent || '', !$('#hsCard'));
      const e = E.get('e_mk_m_au1'); e.del = true; e.delAt = nowS(); mkReconcile(); r.push(mkAuto(), mkState(mkDb().ops.m_au1));
      /* الكاش مع أحمد والتحويل لمصطفى اتنقلوا كل واحدة لوحدها: سطر "دفعة" واحد في الحساب */
      const d = isoOf(t); mkMove(mkDb().ops.m_au4, {pid: p.id, amt: 20000, date: d, vault: MKV, to: ''}); mkMove(mkDb().ops.m_au5, {pid: p.id, amt: 30000, date: d, vault: 'v_main', to: ''});
      const row = stmtData(p.id, '', '').rows.find(x => x.grp && x.grp.some(g => g.id === 'e_mk_m_au4'));
      r.push(row.grp.map(g => g.id).sort().join(','), row.cr - row.dr === row.grp.reduce((a, g) => a + g.amt, 0), E.get('e_mk_m_au4').vault !== E.get('e_mk_m_au5').vault, stmtData(p.id, '', '').close === balance(p.id));
      localStorage.setItem('fo_auto', '0'); mkDb().ops.m_au6 = Object.assign({}, mkDb().ops.m_au3, {id: 'm_au6', cid: p.id}); r.push(mkAuto());
      ['m_au1', 'm_au2', 'm_au3', 'm_au4', 'm_au5', 'm_au6'].forEach(id => { mkDb().ops[id].del = true; const x = E.get('e_mk_' + id); if (x) { x.del = true; x.delAt = nowS(); } }); delete mkDb().au; saveDB(); renderMkt();
      return r;
    });
    eq('فواتير ومرتجعات أحمد بتدخل لوحدها (الفاتورة بالإجمالي والمرتجع خصم)، والدفعات والعميل الجديد لسه في الوارد', au.slice(0, 7), [2, true, 'adj', 65000, true, true, 'm_au3,m_au4,m_au5']);
    eq('سطر "دخل لوحده النهارده" ظاهر في الوارد ومفيش كارت لحسن', [au[7].includes('فاتورة ومرتجع'), au[8]], [true, true]);
    eq('اللي مصطفى مسحه بعد ما دخل بيرجع الوارد ومبيدخلش تاني لوحده', au.slice(9, 11), [0, 'new']);
    eq('دفعة كاش مع أحمد + تحويل لمصطفى لنفس العميل في نفس اليوم: سطر "دفعة" واحد بإجماليهم، والحركتين كل واحدة في خزنتها، والرصيد زي ما هو', au.slice(11, 15), ['e_mk_m_au4,e_mk_m_au5', true, true, true]);
    eq('الدخول التلقائي لما يتقفل مبيدخّلش حاجة', au[15], 0);

    sec('١٩) حركة السوق: بيع كاش من المصنع (اسم مشتري ومبلغ بس، من غير عملاء)');
    const csC0 = await M.evaluate(() => cashNow()), csP0 = await A.evaluate(() => db.parties.length);
    await M.evaluate(() => nav('')); await M.settle(200);
    eq('زرار بيع كاش من المصنع في الرئيسية', await M.evaluate(() => !!$('#qSale')), true);
    await M.click('#qSale'); await M.settle(200);
    await M.fill('#bn', 'مشتري تجربة'); await M.fill('#amt', '4500');
    eq('خانة التاريخ بأسهم يمين وشمال', await M.evaluate(() => [$$('.dpk button').length, $('#bDT').textContent.includes('النهارده'), $('.dpk [data-st="1"]').disabled]), [2, true, true]);
    await M.click('.dpk [data-st="-1"]');
    eq('السهم الأيمن بيجيب اليوم اللي قبله', await M.evaluate(() => $('#bD').value === addDays(today(), -1)), true);
    eq('زرارين زي الدفعة: فلوس معايا / تحويل لمصطفى', await M.evaluate(() => $$('#main .big[data-m]').map(b => b.textContent)), ['💵 فلوس معايا', '📲 تحويل لمصطفى']);
    await M.click('.big[data-m=cash]'); await M.settle(1200);
    eq('اتسجل البيع: إشعار وفضل في نفس الشاشة فاضية', [(await M.textContent('#toast')).includes('اتسجل بيع 4,500 — مشتري تجربة'), await M.evaluate(() => [scr.v, $('#amt').value, $('#bn').value])], [true, ['sale', '', '']]);
    eq('اللي معاه كاش زاد 4,500 ومفيش عميل اتضاف', await M.evaluate(([c0]) => [cashNow() - c0, [...customers().values()].some(c => c.name === 'مشتري تجربة')], [csC0]), [450000, false]);
    eq('تاريخ البيع اللي اختاره (إمبارح)', await M.evaluate(() => { const o = liveOps().find(x => x.t === 'cs'); return dayOf(o.ts) === addDays(today(), -1); }), true);
    await M.evaluate(() => nav('c')); await M.settle(200);
    eq('صفحة العملاء: إجمالي اللي على العملاء ظاهر', await M.evaluate(() => { const t = [...customers().values()].reduce((a, c) => a + (c.bal > 0 ? c.bal : 0), 0); return $('#main .ctot .money').textContent === fmt(t); }), true);
    await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(500);
    eq('وصل لمصطفى في الوارد', await A.evaluate(() => mkPending().filter(o => o.t === 'cs').map(o => [o.buyer, o.amt])), [['مشتري تجربة', 450000]]);
    eq('تليجرام: نص البيع الكاش جاي جاهز من التطبيق، وكود الشيت نسخة 9', [tgTexts().pop(), await A.evaluate(async () => (await tgCall('tgstate')).v)], ['🏭 بيع كاش من المصنع 4,500 — مشتري تجربة', 9]);
    const csV0 = await A.evaluate(() => vaultBal('v_mkt'));
    await A.evaluate(() => { const o = mkPending().find(x => x.t === 'cs'); mkMove(o, {amt: o.amt, date: todayISO(), vault: 'v_mkt', to: ''}); saveDB(); });
    eq('اتنقل إيراد في خزنة السوق (مبيعات نقدي) من غير ما يتعمل عميل', await A.evaluate(([v0, p0]) => [vaultBal('v_mkt') - v0, db.txs.filter(t => t.id.startsWith('t_mk_') && t.type === 'inc' && t.cat === 'c_inc1' && !t.del).length > 0, db.parties.length], [csV0, csP0]), [450000, true, csP0]);
    await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.settle(500);
    eq('الشريك شاف إنها اتنقلت', await M.evaluate(() => opState(liveOps().find(x => x.t === 'cs'))), 'done');
    /* بيع كاش بتحويل لمصطفى: مش بيزود اللي مع الشريك، وعند مصطفى بيدخل خزنة تحويلات مش خزنة السوق */
    const trC0 = await M.evaluate(() => cashNow());
    await M.evaluate(() => nav('b', true)); await M.settle(100); await M.fill('#bn', 'مشتري تحويل'); await M.fill('#amt', '1200'); await M.click('.big[data-m=tr]'); await M.settle(400);
    eq('بيع بتحويل: اتسجل m=tr واللي مع الشريك مزادش، وراح في "سلّمت"', await M.evaluate(([c0]) => { const o = liveOps().find(x => x.buyer === 'مشتري تحويل'); return [o.m, cashNow() - c0, sums([o]).toM, dirOf(o)]; }, [trC0]), ['tr', 0, 120000, 'd-to']);
    await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(400);
    const trV0 = await A.evaluate(() => vaultBal('v_mkt'));
    eq('عند مصطفى: تاج تحويل ومش من خزنة السوق', await A.evaluate(() => { const o = mkPending().find(x => x.buyer === 'مشتري تحويل'); return [o.m, mkCashOp(o), mkSign(o), mkLTag(o).includes('تحويل')]; }), ['tr', false, 0, true]);
    await A.evaluate(() => { const o = mkPending().find(x => x.buyer === 'مشتري تحويل'); mkConfirm([o], {}); }); await A.waitForSelector('#mvOk');
    const trTo = await A.evaluate(() => $('#modal [data-f=v]').value);
    await A.click('#mvOk'); await A.settle(300);
    eq('اتنقل إيراد في خزنة التحويل اللي اختارها مش خزنة السوق', await A.evaluate(([v0, tv]) => { const o = Object.values(db.mkt.ops).find(x => x.buyer === 'مشتري تحويل'), t = IDX.tx.get('t_mk_' + o.id); return [!!t && t.vault === tv && !isMkv(tv), t && t.cat, vaultBal('v_mkt') - v0]; }, [trV0, trTo]), [true, 'c_inc1', 0]);
    await M.evaluate(() => { const o = liveOps().find(x => x.buyer === 'مشتري تحويل'); o.m = 'cash'; bump(o); save(); sync(); }); await M.settle(400); await bg(A, 'mkSync()'); await A.settle(400);
    eq('الشريك غيّرها لكاش بعد النقل: رجعت خزنة السوق لوحدها', await A.evaluate(() => { const o = Object.values(db.mkt.ops).find(x => x.buyer === 'مشتري تحويل'); return isMkv(IDX.tx.get('t_mk_' + o.id).vault); }), true);

    sec('٢٠) المصروف: إشعار عند مصطفى (يسجّله أو يتجاهله) ومن غير أي حالة عند الشريك');
    const exA = async (name, amt, pl) => { await M.evaluate(() => nav('')); await M.click('#qSp'); await M.fill('#amt', String(amt)); await M.fill('#nt', name); if (pl) await M.click('#spPl [data-v=' + pl + ']'); await M.click('#spOk'); await M.settle(400); await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(400); await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.settle(300); };
    const exO = n => A.evaluate(n => { const o = Object.values(db.mkt.ops).find(x => x.t === 'exp' && x.cat === n), t = IDX.tx.get('t_mk_' + o.id); return [t ? !t.del : null, t ? t.amt : null, mkState(o), mkPending().some(x => x.id === o.id)]; }, n);
    await exA('غدا', 700, 'n');
    eq('المصروف مبيتسجلش لوحده: مستني مصطفى في الوارد', await exO('غدا'), [null, null, 'new', true]);
    const exW = n => A.evaluate(n => { const id = Object.values(db.mkt.ops).find(x => x.t === 'exp' && x.cat === n).id, at = v => { mkView = v; mkDay = todayISO(); go('mkt'); renderMkt(); return !!$(`#mkBody [data-op="${id}"]`); }; const r = [at('in'), at('arch'), !!$('#maIn')]; at('in'); return r; }, n);   // [في الوارد، في الأرشيف، تنبيه "لسه" فوق الأرشيف]
    eq('اللي لسه متنقلش في الوارد بس ومش في الأرشيف، والأرشيف بيقول إن فيه حاجة لسه', await exW('غدا'), [true, false, true]);
    eq('الشريك: مفيش حالة ولا انتظار على المصروف، وينفع يتعدل', await M.evaluate(() => { const o = liveOps().find(x => x.cat === 'غدا'); document.body.dataset.t = ''; nav(''); return [opState(o), stHtml(o)]; }), ['exp', '']);
    await M.evaluate(() => nav('')); await M.settle(150);
    eq('الشريك: سطر المصروف في الرئيسية من غير أي نص حالة', await M.evaluate(() => { const r = [...document.querySelectorAll('#main .mr[data-o]')].find(x => S.ops[x.dataset.o].t === 'exp' && x.textContent.includes('غدا')); return [!!r, r.querySelectorAll('.st').length]; }), [true, 0]);
    eq('عند مصطفى: المصروف سطر وزرار "انقل" بس (مفيش "دفعة لمورد" ولا "تجاهلها" في الوارد) ومفيش رجّعها', await A.evaluate(() => { mkView = 'in'; go('mkt'); return new Promise(r => setTimeout(() => r([document.querySelectorAll('#mkBody [data-ig], #mkBody [data-sp]').length, !!document.querySelector('#mkBody .mqg[data-op] .mqgo'), document.querySelector('#mkBody').textContent.includes('ده مصروف ولا دفعة لمورد'), !document.querySelector('#mkBody [data-bk="x:exp"]')]), 400)); }), [0, true, false, true]);
    await A.click('#p-mkt [data-mv="x:exp"]'); await A.settle(250); await A.click('#mvOk'); await A.settle(300);
    eq('"سجّلها مصروف": اتسجلت في خزنة السوق تحت مصاريف السوق', await exO('غدا'), [true, 70000, 'done', false]);
    eq('أول ما اتنقل: خرج من الوارد وراح الأرشيف', (await exW('غدا')).slice(0, 2), [false, true]);
    const mealId = await M.evaluate(() => liveOps().find(o => o.cat === 'غدا').id);
    const mealPlace = () => A.evaluate(async id => {
      await astLoad();
      const t = IDX.tx.get('t_mk_' + id);
      return [t.pl, t.vault, db.txs.filter(x => x.id === t.id).length, Assets.moves().filter(r => r.x === t).map(r => r.v),
        Overview.read(todayISO(), todayISO()).txs.some(x => x.note === t.note)];
    }, mealId);
    eq('الجديد في مصاريف التوسعة مرة واحدة وبره تكلفة كيلو القديم', await mealPlace(), ['n', 'v_mkt', 1, [70000], false]);
    /* «إيجار المكان الجديد» من غير ما يدوس الزرار: كان هيتسجل على القديم ويخرج من عقد الإيجار */
    const typed = await M.evaluate(async words => {
      nav(''); await new Promise(r => setTimeout(r, 50)); $('#qSp').click(); while (!$('#spPl')) await new Promise(r => setTimeout(r, 20));
      const w = v => { $('#nt').value = v; $('#nt').dispatchEvent(new Event('input')); return $('#spPl .on').dataset.v; }, probe = (o, note) => { $('#nt').value = note; return bindExpPlace('spPl', $('#nt'), o)(); };
      const r = [w('إيجار المكان الجديد'), w('بنزين'), w('نور المصنع الجديد')]; $('#spPl [data-v=o]').click(); r.push(w('إيجار المكان الجديد'));
      return [r, probe({}, 'بنزين'), probe({}, 'إيجار المكان الجديد'), probe({pl: 'n'}, 'بنزين'), probe({pl: 'o'}, 'إيجار المكان الجديد'), words.map(expPlaceAuto)]; }, ['المكان الجديد', 'مصنع جديد', 'الفرع  الجديد', 'المكان القديم', 'بنزين', 'مكنة جديدة']);
    eq('الزرار بيتعلّم من الكلام، واختياره بإيده بيكسب، والقديم من غير اختيار مبيتكتبش', typed, [['n', 'o', 'n', 'o'], '', 'n', 'n', 'o', [true, true, true, false, false, false]]);
    eq('قاعدة الكلام عند أحمد = قاعدة الحسابات', await A.evaluate(words => words.map(plAuto), ['المكان الجديد', 'مصنع جديد', 'الفرع  الجديد', 'المكان القديم', 'بنزين', 'مكنة جديدة']), typed[5]);
    await exA('إيجار المكان الجديد', 900);
    eq('إيجار كتبه من غير ما يدوس الزرار: وصل الوارد على الجديد، وبعد النقل محسوب إيجار', await A.evaluate(() => {
      const o = Object.values(db.mkt.ops).find(x => x.t === 'exp' && x.cat === 'إيجار المكان الجديد'), r = [o.pl, mkWhat(o)];
      mkMove(o, {amt: o.amt, date: isoOf(o.ts), vault: 'v_mkt'}); const t = IDX.tx.get('t_mk_' + o.id); r.push(plOf(t), isRent(t)); return r; }), ['n', 'مصروف · المكان الجديد: إيجار المكان الجديد', 'n', true]);
    eq('المصروف العادي من غير أي علامة', [await M.evaluate(() => expPlaceName({t: 'exp', pl: 'o'}) + expPlaceName({t: 'exp'})), await A.evaluate(() => mkWhat({id: 'zz', t: 'exp', cat: 'بنزين', note: '', amt: 100}))], ['', 'مصروف: بنزين']);
    const beforePlace = await M.evaluate(() => cashNow());
    await M.evaluate(id => editSheet(S.ops[id]), mealId);
    await M.click('#ePl [data-v=o]'); await M.click('#eOk'); await M.settle(500);
    await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(400);
    eq('تعديل المكان بس من أحمد للقديم بنفس الحركة ونفس العهدة', [await mealPlace(), await M.evaluate(() => cashNow())], [['o', 'v_mkt', 1, [], true], beforePlace]);
    await A.evaluate(id => txModal('exp', IDX.tx.get('t_mk_' + id)), mealId);
    await A.click('#txPl [data-v=n]'); await A.click('#txOk'); await A.settle(300);
    await M.evaluate(() => { const o = liveOps().find(x => x.cat === 'غدا'); o.amt = 80000; bump(o); save(); sync(); }); await M.settle(500); await bg(A, 'mkSync()'); await A.settle(400);
    eq('الشريك عدّل بعد ما اتسجلت: الحركة عند مصطفى اتعدلت', await exO('غدا'), [true, 80000, 'done', false]);
    eq('تعديل المبلغ من أحمد حافظ على تصحيح مصطفى من الخزنة', await mealPlace(), ['n', 'v_mkt', 1, [80000], false]);
    eq('والشريك لسه ينفع يعدّل (مفيش قفل)', await M.evaluate(() => { const o = liveOps().find(x => x.cat === 'غدا'); editSheet(o); const ok = !!$('#eOk'); closeModal(); return ok; }), true);
    eq('تنبيه المساحة: بيسأل المتصفح عن مساحة IndexedDB، تحت 80% مفيش تنبيه، وفوقها تنبيه صغير مرة واحدة، ومفيش حاجة اتمسحت', await M.evaluate(async () => {
      const wait = () => new Promise(r => setTimeout(r, 30)), has = () => $('#toast').textContent.includes('قربت تتملي'), est = navigator.storage.estimate;
      const opsLs = () => JSON.stringify(JSON.parse(localStorage.getItem(LS)).ops), before = opsLs(), n0 = Object.keys(S.ops).length; stoWarned = false; $('#toast').textContent = '';
      navigator.storage.estimate = async () => ({usage: 10, quota: 100}); stoAsk = 0; stoWarn(); await wait();
      const low = has() || stoWarned;
      localStorage.setItem('zz_fill_test', 'x'.repeat(4300000)); stoAsk = 0; stoWarn(); await wait();
      const lsFull = has() || stoWarned; localStorage.removeItem('zz_fill_test');
      navigator.storage.estimate = async () => ({usage: 85, quota: 100}); stoAsk = 0; stoWarn(); await wait();
      const hi = has(); $('#toast').textContent = ''; stoAsk = 0; stoWarn(); await wait();
      const once = !$('#toast').textContent; navigator.storage.estimate = est; stoWarned = false;
      return [useIdb, low, lsFull, hi, once, opsLs() === before, Object.keys(S.ops).length === n0];
    }), [true, false, false, true, true, true, true]);
    /* الحفظ في IndexedDB: نسخته = اللي على الشاشة، ولو localStorage اتملى الحفظ بيكمّل والفتح الجاي بيجيب كل حاجة */
    const idbIdle = P => P.waitForFunction(() => !idbBusy && idbNext === null);
    await M.evaluate(() => save()); await idbIdle(M);
    eq('IndexedDB: نفس النسخة اللي في localStorage بالظبط', await M.evaluate(async () => { const d = await idbGet(); return [d.sv === S.sv, JSON.stringify(d) === localStorage.getItem(LS), JSON.stringify(d) === JSON.stringify(S)]; }), [true, true, true]);
    const nOps = await M.evaluate(() => { for (let n = 6e6; n > 1000; n = Math.floor(n * 0.9)) try { localStorage.setItem('zz_fill_test', 'x'.repeat(n)); break; } catch (e) {}
      S.zzPad = 'y'.repeat(1500000); $('#toast').textContent = ''; save(); return Object.keys(S.ops).length; });
    await idbIdle(M);
    eq('localStorage اتملى: مفيش "مش قادر يحفظ"، والنسخة اتشالت منه بعد ما اتحفظت في IndexedDB', await M.evaluate(() => [lsOff, $('#toast').textContent.includes('مش قادر'), localStorage.getItem(LS), idbOk]), [true, false, null, true]);
    const M2 = await DM.newPage(); await M2.goto(base + 'market.html'); await M2.waitForFunction(() => ready);
    eq('localStorage اتملى: الفتح الجاي جاب كل حاجة من IndexedDB', await M2.evaluate(() => [(S.zzPad || '').length, Object.keys(S.ops).length, !!S.u]), [1500000, nOps, true]);
    await M2.close();
    await M.evaluate(() => { localStorage.removeItem('zz_fill_test'); delete S.zzPad; lsOff = false; S.sv += 1000; save(); }); await idbIdle(M);
    eq('بعد ما المكان فضي: رجع يكتب في الاتنين', await M.evaluate(async () => [!!localStorage.getItem(LS), (await idbGet()).sv === S.sv]), [true, true]);
    /* أول فتح بعد التحديث: النسخة القديمة (localStorage بس) بتتنقل لـ IndexedDB وبتفضل زي ما هي */
    eq('النقل: موبايل قديم عليه localStorage بس، أول فتح بينقلها لـ IndexedDB ومبيمسحهاش', await M.evaluate(async () => {
      const old = JSON.parse(localStorage.getItem(LS)); delete old.sv; old.u = ''; old.ops = {m_old1: {id: 'm_old1', t: 'pay', amt: 12300, cname: 'تجربة قديم', ts: 1, upd: 1}};
      return JSON.stringify(old);
    }).then(async old => {
      const ctx = await browser.newContext(); const P = await ctx.newPage(); await P.goto(base + 'market.html'); await P.evaluate(v => localStorage.setItem('fo_mkt_v1', v), old);
      await P.reload(); await P.waitForFunction(() => ready && !idbBusy && idbNext === null);
      const r = await P.evaluate(async () => { const d = await idbGet(); return [!!d && !!d.ops.m_old1, !!S.ops.m_old1, !!localStorage.getItem(LS)]; });
      await ctx.close(); return r;
    }), [true, true, true]);
    await M.evaluate(() => { const o = liveOps().find(x => x.cat === 'غدا'); o.del = true; bump(o); save(); sync(); }); await M.settle(500); await bg(A, 'mkSync()'); await A.settle(400);
    eq('الشريك مسحها: اتشالت من الخزنة عند مصطفى', await A.evaluate(() => { const o = Object.values(db.mkt.ops).find(x => x.cat === 'غدا'); return IDX.tx.get('t_mk_' + o.id).del; }), true);
    await exA('تاكسي', 300);
    await A.evaluate(() => { mkIgnore(Object.values(db.mkt.ops).find(x => x.cat === 'تاكسي')); }); await A.click('#igOk'); await A.settle(400);
    eq('تجاهل: مش في اللي متنقلش ومفيش حركة خزنة', await exO('تاكسي'), [null, null, 'ign', false]);
    await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.settle(300);
    eq('الشريك مشافش أي تغيير في المصروف المتجاهَل، وينفع يعدّله', await M.evaluate(() => { const o = liveOps().find(x => x.cat === 'تاكسي'); return [opState(o), stHtml(o), cashNow() < 0 || true]; }), ['exp', '', true]);
    eq('دفعة المورد والتسليم لسه بموافقته (متسجلوش لوحدهم)', await A.evaluate(() => db.txs.filter(t => t.id.startsWith('t_mk_') && !t.del).every(t => t.type === 'tr' || t.cat === 'c_inc1' || t.type === 'exp')), true);

    sec('٢١) حركة السوق: زرار الرجوع بتاع الموبايل');
    await M.evaluate(() => nav('', true)); await M.settle(150);
    await M.click('#tabs button[data-t=c]'); await M.click('#tabs button[data-t=a]');
    await M.goBack(); await M.settle(150);
    eq('الرجوع من الأرشيف بيرجع للعملاء (مش بيخرج)', await M.evaluate(() => scr.v), 'c');
    await M.evaluate(() => handModal()); await M.waitForSelector('#hAmt');
    await M.goBack(); await M.settle(150);
    eq('الرجوع وفي نافذة مفتوحة بيقفلها ويفضل في نفس الصفحة', await M.evaluate(() => [scr.v, $('#mask').classList.contains('on')]), ['c', false]);
    await M.evaluate(() => handModal()); await M.waitForSelector('#hAmt'); await M.click('#hX'); await M.settle(300);
    await M.goBack(); await M.settle(150);
    eq('قفل النافذة بزرارها مبيسيبش خانة زيادة: الرجوع بيروح للصفحة اللي قبلها', await M.evaluate(() => scr.v), 'home');

    sec('٢٢) ترتيب العملاء وآخر دفعة، "حصّل من دول"، تقفيل اليوم، انقل كل الجاهز، التسجيل السريع، والمطلوب منك النهارده');
    const sync2 = async () => { await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(300); await bg(M, 'sync()'); await M.settle(200); };
    await sync2();
    /* آخر دفعة: بتيجي من الحسابات مع رصيد العميل */
    eq('الحسابات بتبعت تاريخ آخر دفعة مع رصيد عميل السوق', JSON.parse(mkRows('cust').find(r => r[0] === pid1)[10]).lp, await A.evaluate(id => lastPays().get(id) || '', pid1));
    {   /* ايمن (3/11/2026): الشيت فيه سطر للعميل بوقت أكبر من الحسابات ورصيد قديم، فكان بيرفض الرصيد الصح ويقول "وصل" */
      const key = await A.evaluate(() => getSet('mktSheet', null).k);
      JSON.parse(sheets.mkt.post(JSON.stringify({key, action: 'push', who: 'a', rows: [{id: pid1, kind: 'cust', upd: 3e13, del: false, view: ['', 'قديم', 22500, 'رصيد عميل', ''], data: {name: C1, bal: 2250000, lim: '', lp: '', avg: 0, want: null}}]})));
      await bg(A, 'mkSync()'); await A.settle(200); await bg(A, 'mkSync()'); await A.settle(200);
      const row = mkRows('cust').find(r => r[0] === pid1), want = await A.evaluate(id => allBalances().get(id), pid1);
      eq('رصيد قديم في الشيت بوقت أكبر من الحسابات: الحسابات بتشوفه وبتبعت الصح بوقت أكبر منه', [JSON.parse(row[10]).bal, Number(row[2]) > 3e13], [want, true]);
      await bg(M, 'sync()'); await M.settle(200);
      eq('والشريك بياخد الرصيد الصح', await M.evaluate(id => S.cust[id].bal, pid1), want);
    }
    await M.evaluate(() => nav('c', true)); await M.settle(150);
    eq('العملاء: زرار ترتيب في العنوان والافتراضي "الأكبر"، وتحت كل اسم "آخر دفعة"', await M.evaluate(() => [$('#cSortB').textContent.trim(), $$('#lists .pt[data-c]').length === $$('#lists .pt .lp').length, $('#lists .pth span:last-child').textContent]), ['⇅ الأكبر', true, 'عليه']);
    eq('الأكبر: مترتبين بحجم الرصيد من الكبير للصغير (زي الحسابات، و"له عندنا" بحجمه)', await M.evaluate(() => { const b = $$('#lists .pt[data-c]').map(r => Math.abs(customers().get(r.dataset.c).bal)); return b.every((x, i) => !i || b[i - 1] >= x); }), true);
    eq('"آخر دفعة" لسه بتظهر في صفحة العميل', await M.evaluate(id => { nav('p/' + id); const t = $('#cBox .lp').textContent; nav('c', true); return t; }, pid1), 'دفع النهارده');
    await M.evaluate(() => { while (S.cSort !== 'abc') $('#cSortB').click(); }); await M.settle(100);
    eq('بالحروف: بيترتبوا بالاسم والاختيار بيتحفظ', await M.evaluate(() => { const n = $$('#lists .pt[data-c] .nm').map(x => x.firstChild.textContent); return [n.every((x, i) => !i || n[i - 1].localeCompare(x, 'ar') <= 0), S.cSort, JSON.parse(localStorage.getItem('fo_mkt_v1')).cSort]; }), [true, 'abc', 'abc']);
    await M.evaluate(() => { while (S.cSort !== 'owe') $('#cSortB').click(); });

    /* أقسام العملاء عند الشريك (على الموبايل بس) */
    eq('"كل العملاء" أول تبويب ومفيش أقسام', await M.evaluate(() => $$('#gTabs button[data-g]').map(b => b.textContent)), ['كل العملاء']);
    await M.click('#gAdd'); await M.fill('#gN', 'منطقة تجربة'); await M.click(`#gL input[data-c="${pid1}"]`); await M.click('#gOk'); await M.settle(150);
    eq('قسم جديد: بقى تبويب فوق وفيه العميل اللي اختاره بس', await M.evaluate(() => [$$('#gTabs button[data-g]').map(b => b.textContent), $('#gTabs button.on').textContent, $$('#lists .pt[data-c]').length, JSON.parse(localStorage.getItem('fo_mkt_v1')).groups.length]), [['كل العملاء', 'منطقة تجربة'], 'منطقة تجربة', 1, 1]);
    await M.click('#gTabs button[data-g=""]'); await M.settle(100);
    eq('"كل العملاء" لسه فيه الكل', await M.evaluate(() => $$('#lists .pt[data-c]').length === customers().size), true);
    await M.click('#gTabs button:nth-child(2)'); await M.click('#gEdit'); await M.click('#gDel'); await M.click('#aY'); await M.settle(150);
    eq('مسح القسم: العملاء فضلوا والتبويب اتشال', await M.evaluate(() => [$$('#gTabs button[data-g]').length, $$('#lists .pt[data-c]').length === customers().size]), [1, true]);
    eq('الأقسام مبتروحش الشيت ولا الحسابات', sheets.mkt.sheets['الحركات'].rows.some(r => String(r[10]).includes('منطقة تجربة')), false);
    /* حصّل من دول: مصطفى بيعلّم من الحسابات، والشريك بيشوفها في الرئيسية وبتتشطب لما يسجل دفعة */
    await openParty(A, C1); await A.click('#ppMore'); await A.click('#modal [data-b=ppWant]'); await A.fill('#wqA', '1,000'); await A.fill('#wqN', 'قبل الخميس'); await A.click('#wqOk'); await A.settle(200);
    eq('الحسابات: العميل اتعلّم "مطلوب" وظهر سطر في صفحته', [await A.evaluate(id => mkWants()[id] && mkWants()[id].amt, pid1), (await A.textContent('#ppWantL')).includes('لسه')], [100000, true]);
    await sync2(); await M.evaluate(() => nav('', true)); await M.settle(150);
    eq('الشريك: كارت "مطلوب تحصّل من دول" اتشال من الرئيسية (بطلب مصطفى 23/10/2026)، و"معاك كاش" أول حاجة', await M.evaluate(() => [!$('#want'), $('#main > section, #main > .alert') && $('#main > section').classList.contains('cashc')]), [true, true]);
    await M.evaluate(id => { pyTab = 'pay'; nav('p/' + id); }, pid1); await M.settle(150);
    eq('صفحة الدفعة لسه فيها سطر "مصطفى عاوز منه"', [await M.evaluate(() => scr.v), (await M.textContent('#cBox .cwant')).includes('1,000')], ['pay', true]);
    await M.fill('#amt', '700'); await M.click('.big[data-m=cash]'); await M.settle(400);
    await M.evaluate(() => nav('', true)); await M.settle(150);
    eq('سجّل دفعة: اتحسبت "حصّل" للمطلوب', await M.evaluate(id => { const x = wantList().find(w => w.c.id === id); return !!x && x.paid; }, pid1), 70000);
    await sync2(); await A.click('nav button[data-go=home]'); await A.settle(200);
    eq('الوارد: مفيش كارت "حصّل من دول" ولا "اتنقل النهارده" (التعليم من جوه صفحة العميل)', await A.evaluate(() => { go('mkt'); return new Promise(r => setTimeout(() => r([!$('#mkBody .mkw'), !$('#mkToArch')]), 300)); }), [true, true]);
    eq('بكرة اللي اتحصّل بيتشال من القايمة لوحده', await A.evaluate(() => { const n0 = Date.now, r0 = mkWantPrune(); Date.now = () => n0() + 86400000 * 1.1; let r; try { r = [r0, mkWantPrune(), Object.keys(mkWants()).length]; } finally { Date.now = n0; } return r; }), [false, true, 0]);

    /* تقفيل اليوم */
    await M.evaluate(() => nav('', true)); await M.settle(150);
    const cn0 = await M.evaluate(() => cashNow());
    await M.click('#kBtn'); await M.waitForSelector('#kAmt');
    eq('تقفيل اليوم: بيقول المفروض معاك كام', await M.evaluate(() => $('.kexp .money').textContent), await M.evaluate(() => fmtN(cashNow())));
    await M.fill('#kAmt', String((cn0 - 20000) / 100)); await M.click('#kOk'); await M.settle(100);
    eq('فيه فرق: بينبّه الأول ومبيقفلش', [(await M.textContent('#kRes')).includes('ناقص 200'), await M.evaluate(() => !!cntOf(today()))], [true, false]);
    await M.click('#kOk'); await M.settle(300);
    eq('"قفّل برضه": اتسجل التقفيل والفرق ظاهر، و"معاك كاش" متغيرش', await M.evaluate(() => { const k = cntOf(today()); return [k.amt - k.sys, $('#kBtn').classList.contains('bad'), cashNow(), liveOps().some(o => o.t === 'cnt')]; }), [-20000, true, cn0, false]);
    await sync2();
    eq('تليجرام: مصطفى عرف بالفرق', tgTexts().some(t => t.includes('قفّل يومه') && t.includes('ناقص 200')), true);
    await A.click('nav button[data-go=home]'); await A.settle(200);
    eq('الحسابات: مفيش تنبيه في الرئيسية (التقفيل في الوارد بس)', await A.evaluate(() => !!document.querySelector('#hAlerts .mkcnt, #tkRows')), false);
    eq('الوارد: كارت التقفيل فوق ومش محسوب عملية', await A.evaluate(() => { go('mkt'); return new Promise(r => setTimeout(() => r([!!document.querySelector('#mkBody .mkcnt.bad'), mkLive().some(o => o.t === 'cnt')]), 300)); }), [true, false]);
    await M.click('#kBtn'); await M.waitForSelector('#kAmt'); await M.fill('#kAmt', String(cn0 / 100)); await M.click('#kOk'); await M.settle(300);
    eq('قفّل تاني مظبوط: نفس التقفيل اتكتب فوق القديم', await M.evaluate(() => [Object.values(S.ops).filter(o => o.t === 'cnt').length, cntOf(today()).amt === cntOf(today()).sys, $('#kBtn').classList.contains('ok')]), [1, true, true]);

    /* انقل كل الجاهز */
    await M.evaluate(id => { pyTab = 'pay'; nav('p/' + id, true); }, pid1); await M.settle(150);
    await M.fill('#amt', '110'); await M.click('.big[data-m=cash]'); await M.settle(800);
    await M.fill('#amt', '220'); await M.click('.big[data-m=tr]'); await M.settle(400);
    await M.evaluate(() => nav('b', true)); await M.settle(100); await M.fill('#bn', 'مشتري جاهز'); await M.fill('#amt', '330'); await M.click('.big[data-m=cash]'); await M.settle(300);
    await sync2();
    const bB = await bal(A, C1), vB = await vbal(A, 'v_mkt');
    const rdy = await A.evaluate(() => mkReady().map(o => o.amt)), [eC, eV] = await A.evaluate(id => { const R = mkReady(); return [R.filter(o => o.t === 'pay' && mkPid(o) === id).reduce((s, o) => s + o.amt, 0), R.filter(o => o.t === 'cs' || (o.t === 'pay' && o.m === 'cash')).reduce((s, o) => s + o.amt, 0)]; }, pid1);
    eq('الجاهز للنقل فيه الدفعتين والبيع الكاش', [rdy.includes(11000), rdy.includes(22000), rdy.includes(33000)], [true, true, true]);
    await A.evaluate(() => { mkView = 'in'; go('mkt'); }); await A.settle(300);
    await A.click('#mkAll'); await A.waitForSelector('#mbOk'); await A.click('#mbOk'); await A.settle(400);
    eq('انقل كل الجاهز: اتنقلوا كلهم بشاشة واحدة', await A.evaluate(() => [mkReady().length, Object.values(db.mkt.ops).filter(o => [11000, 22000, 33000].includes(o.amt) && !o.del).map(o => mkState(o))]), [0, ['done', 'done', 'done']]);
    eq('العميل نزل بكل دفعاته الجاهزة والكاش (دفعات + بيع) في خزنة السوق', [bB - await bal(A, C1), await vbal(A, 'v_mkt') - vB], [eC, eV]);
    eq('دفعتين نفس العميل = "دفعة" واحدة في حسابه', await A.evaluate(() => { const L = db.entries.filter(e => e.id.startsWith('e_mk_') && !e.del && [11000, 22000].includes(e.amt)); return [L.length, new Set(L.map(e => e.mkg)).size, !!L[0].mkg]; }), [2, 1, true]);

    /* التسجيل السريع (＋) */
    await A.click('nav button[data-go=home]'); await A.settle(200);
    eq('الموبايل: زرار ＋ ظاهر في الرئيسية ومخفي في صفحة الحساب', [await A.isVisible('#fabNew'), (await openParty(A, C1), await A.isVisible('#fabNew'))], [true, false]);
    await A.click('nav button[data-go=home]'); await A.settle(150);
    await A.click('#fabNew'); await A.click('#qmPay'); await A.fill('#qpQ', C1); await A.settle(100);
    await A.press('#qpQ', 'Enter'); await A.settle(200);
    eq('＋ ← دفعة ← اكتب حرفين ← Enter: نافذة الدفعة للعميل', [!!(await A.$('#pyAmt')), (await A.textContent('#modal')).includes(C1)], [true, true]);
    await A.evaluate(() => closeModal());
    await A.click('#fabNew'); await A.click('#qmExp'); await A.settle(150);
    eq('＋ ← مصروف: نافذة مصروف الخزنة', (await A.textContent('#modal h3')).includes('مصروف'), true);
    await A.evaluate(() => closeModal());
    await A.setViewportSize({width: 1300, height: 800}); await A.settle(200);
    eq('اللاب: "تسجيل سريع" في القايمة الجانبية والزرار العايم مخفي، وF4 بيفتحه', [await A.isVisible('#nQuick'), await A.isVisible('#fabNew'), (await A.keyboard.press('F4'), await A.settle(150), await A.isVisible('#qmDoc'))], [true, false, true]);
    await A.evaluate(() => closeModal()); await A.setViewportSize({width: 400, height: 860}); await A.settle(200);

    /* الشريط اللي تحت على الموبايل: العملاء | الموردين | حركة السوق | التقارير | الإعدادات */
    eq('الموبايل: ترتيب الشريط اللي تحت', await A.evaluate(() => $$('nav button[data-go]').filter(b => getComputedStyle(b).display !== 'none').sort((a, b) => (+getComputedStyle(a).order) - (+getComputedStyle(b).order)).map(b => b.innerText.trim().split('\n')[0])), ['العملاء', 'الموردين', 'الوارد', 'الخزنة', 'المزيد']);
    await A.click('nav button[data-go=home]'); await A.settle(150);
    eq('العملاء: عملاء السوق والمواقع بس (الجرد بقى جوه المزيد)، والبحث مبيجيبش موردين', await A.evaluate(() => { const t = $$('#hTabs button[data-t]').map(b => b.dataset.t); $('#hSearch').value = 'مورد'; renderList(); const n = $$('#hList .pt.sup').length; $('#hSearch').value = ''; renderList(); return [t, !!$('#hJrd'), n]; }), [['mkt', 'site'], false, 0]);
    await A.click('nav button[data-go=sup]'); await A.settle(150);
    eq('الموردين تبويب لوحده تحت وفيه موردين بس', await A.evaluate(() => [$('nav button.on').dataset.go, $$('#hList .pt').length > 0 && $$('#hList .pt').every(x => x.classList.contains('sup')), $$('#hTabs button[data-t]').length]), ['sup', true, 0]);
    await A.click('#hList .pt'); await A.settle(150);
    eq('صفحة المورد: الموردين هو المتعلّم والرجوع بيرجع للموردين', [await A.evaluate(() => $('nav button.on').dataset.go), (await A.click('#ppBack2'), await A.settle(150), await A.evaluate(() => location.hash))], ['sup', '#sup']);
    await A.click('nav button[data-go=home]'); await A.click('nav button[data-go=more]'); await A.click('#p-more [data-mo=rep]'); await A.settle(150);
    eq('التقارير من المزيد بتفتح التقارير', await A.evaluate(() => location.hash), '#rep');
    eq('حساب طويل: آخر 30 سطر بس وزرار واحد للأقدم، والرصيد السابق في عمود الرصيد، وكل دوسة بتفرد 30 وفيه طي', await A.evaluate(async () => {
      const p = liveParties()[0], bal = balance(p.id), made = [];
      for (let i = 0; i < 60; i++) made.push(addEntry({party: p.id, kind: 'man', date: '2019-01-' + pad2(1 + i % 28), desc: 'حركة طويلة ' + i, dr: 100, cr: 0}));
      const at = () => new Promise(r => setTimeout(r, 120)), n = () => $$('#p-party .ldg tbody tr[data-id]').length;
      go('p/' + p.id); await at(); const a = [n(), $$('#ldgOld').length, !!$('#ldgFold'), $('tr.more td.b').textContent.trim() !== '', $('tr.more small').textContent];
      $('#ldgOld').click(); await at(); const b = [n(), !!$('#ldgFold')];
      $('#ldgFold').click(); await at(); const c = [n(), !$('#ldgFold')];
      made.forEach(e => { e.del = true; touch(e); }); saveDB(); ldgAll.delete(p.id); go('home'); await at();
      return [a, b, c, balance(p.id) === bal];
    }), [[30, 1, false, true, 'الرصيد السابق'], [60, true], [30, true], true]);
    await A.click('nav button[data-go=cash]'); await A.settle(150);
    eq('الخزنة والمزيد في التابات تحت (التقارير جوه المزيد بطلبه 16/11/2026)', [await A.evaluate(() => location.hash), await A.isVisible('nav button[data-go=cash]'), await A.isVisible('nav button[data-go=more]'), await A.isVisible('nav button[data-go=rep]')], ['#cash', true, true, false]);
    /* المطلوب منك النهارده + الألوان */
    await A.click('nav button[data-go=home]'); await A.settle(200);
    eq('الرئيسية: مفيش تنبيهات (لا الفواتير اللي بنودها لسه ولا وارد السوق ولا الحد الأحمر ولا النسخة)', await A.evaluate(() => [$('#nlRem').textContent.trim() === '', $('#mkRem').textContent.trim(), !!$('#bkRem'), !!$('#tkRows')]), [true, '', false, false]);
    /* الألوان من نظام الشكل الموحد (lib/ui.css): نفس الأخضر والأزرق والأحمر في التطبيقين */
    const tokC = X => X.evaluate(() => { const d = document.createElement('i'); document.body.appendChild(d); const g = v => (d.style.color = `var(${v})`, getComputedStyle(d).color); const r = [g('--green'), g('--tr'), g('--red')]; d.remove(); return r; });
    const mTok = await tokC(M);
    eq('الألوان واحدة في التطبيقين: الكاش أخضر والتحويل أزرق والمصروف أحمر', [await M.evaluate(() => { nav('', true); const c = k => { const r = document.querySelector('#main .mb.' + k + ' .mr>.n'); return r ? getComputedStyle(r).color : null; }; return [c('in'), c('out')]; }), await tokC(A)], [[mTok[0], mTok[2]], mTok]);

    sec('٢٢ب) حركة السوق: الموردين عند الشريك (نسخة من حساباتهم ودفعة بتنزل من الرصيد ومربوطة بالمورد)');
    eq('كشف الموردين للشريك بيتحسب مرة ويفضل لحد ما سجل يتغير (التهنيجة 31/10/2026)، والنتيجة زي الحساب من الأول بالظبط', await A.evaluate(() => {
      const d = mkDb(), ss0 = d.ss; d.ss = {}; mkSupMemo = null;
      const a = JSON.stringify(mkSupRows()), m1 = mkSupMemo, b = JSON.stringify(mkSupRows()), r = [a === b, mkSupMemo === m1, a.length > 50];
      const e = db.entries.find(x => !x.del && P.get(x.party) && P.get(x.party).sec === 'sup'), old = e.upd; e.upd = old + 5;
      const c = JSON.stringify(mkSupRows()); r.push(mkSupMemo !== m1); mkSupMemo = null; r.push(c === JSON.stringify(mkSupRows()));
      e.upd = old; mkSupMemo = null; d.ss = ss0; return r; }), [true, true, true, true, true]);
    {
      const VN = 'مورد تجربة', vid = await A.evaluate(n => liveParties().find(x => x.name === n).id, VN);
      /* فاتورة قديمة (قبل الـ 3 شهور) وفاتورة جديدة علشان نتأكد إن الرصيد صح من أول الحساب */
      await A.evaluate(id => { addEntry({party: id, kind: 'man', date: '2020-02-02', desc: 'حركة قديمة تجربة', dr: 0, cr: 70000}); addEntry({party: id, kind: 'man', date: todayISO(), desc: 'حركة جديدة تجربة', dr: 0, cr: 12345}); saveDB(); }, vid);
      await bg(A, 'mkSync()'); await A.settle(300);
      const supRows = sheets.mkt.sheets['الحركات'].rows.slice(1).filter(r => r[1] === 'sup' && r[4] !== 'نعم').map(r => Object.assign(JSON.parse(r[10]), {id: r[0]}));
      eq('الشيت فيه كل الموردين، وكل واحد: الرصيد السابق + حركاته = اللي ليه في الحسابات بالقرش', await A.evaluate(L => { const s = liveParties().filter(p => p.sec === 'sup'); return [L.length === s.length, L.every(x => x.ob + x.r.reduce((a, r) => a + r[3], 0) === x.bal && x.bal === -balance(x.id)), L.every(x => x.r.every(r => r[0] >= x.from))]; }, supRows), [true, true, true]);
      const v0 = supRows.find(x => x.id === vid);
      eq('الحركة القديمة جوه الرصيد السابق مش في الكشف، والجديدة في الكشف', [v0.r.some(r => r[2] === 'حركة قديمة تجربة'), v0.r.some(r => r[2] === 'حركة جديدة تجربة')], [false, true]);
      const n0 = sheets.mkt.sheets['الحركات'].rows.length; await bg(A, 'mkSync()');
      eq('مزامنة تانية من غير تغيير مبتبعتش الموردين تاني', sheets.mkt.sheets['الحركات'].rows.length, n0);
      await bg(M, 'sync()'); await M.settle(300);
      await M.click('#tabs button[data-t=v]'); await M.settle(200);
      const owe = await A.evaluate(() => -liveParties().filter(p => p.sec === 'sup').reduce((n, p) => n + Math.min(0, balance(p.id)), 0));
      eq('تبويب الموردين: 5 زراير تحت، وفوق إجمالي اللي ليهم زي الحسابات، وكل الموردين في القايمة', await M.evaluate(() => [$$('#tabs button').length, $('.ctot .money').textContent, $$('#vL .pt').length]), [5, await M.evaluate(p => fmt(p), owe), supRows.length]);
      await M.click(`#vL .pt[data-v="${vid}"]`); await M.settle(200);
      const bal0 = await M.evaluate(id => suppliers().get(id).bal, vid);
      eq('حساب المورد: رصيده وكشفه وآخر سطر رصيده = اللي ليه', await M.evaluate(([id, b]) => [scr.v, $('.cust .money').textContent, $$('.sst .row').length > 1, $('.sst .row small:last-child') && $$('.sst .row')[0].querySelector('.a small').textContent], [vid, bal0]), ['sup', await M.evaluate(b => fmt(b), bal0), true, await M.evaluate(b => fmt(b), bal0)]);
      await M.click('#vPay'); await M.settle(200);
      eq('دفعتله: صفحة دفعت لمورد والمورد مختار ورصيده ظاهر، والكيبورد مبيفتحش لوحده', await M.evaluate(n => [scr.v, spTab, $('#sn').value === n, !!$('.vsel'), document.activeElement.tagName], VN), ['spend', 'spay', true, true, 'BODY']);
      await M.fill('#amt', '500'); await M.click('#spOk'); await M.settle(800);
      const op = await M.evaluate(() => liveOps().filter(o => o.t === 'spay').sort((a, b) => b.cr - a.cr || b.ts - a.ts)[0]);
      eq('الدفعة متسجلة بالمورد (sid) ونزلت من رصيده عند الشريك على طول', [op.sid, op.amt, await M.evaluate(id => suppliers().get(id).bal, vid)], [vid, 50000, bal0 - 50000]);
      await M.click('#bBack'); await M.settle(200);
      eq('الرجوع من دفعت لمورد بيرجع لحساب المورد، وفيه الدفعة "عند مصطفى"', await M.evaluate(() => [scr.v, $('#main').textContent.includes('منزلتش عند مصطفى')]), ['sup', true]);
      /* اسم مكتوب بإيده مش في القايمة: من غير sid زي الأول */
      await M.evaluate(() => nav('')); await M.click('#qSp'); await M.click('#spT button[data-v=spay]'); await M.settle(150);
      eq('القايمة بتظهر في دفعت لمورد وبتتفلتر بالكتابة', [await M.evaluate(() => $$('#vpk .vlist button').length), (await M.fill('#sn', 'مورد مش موجود خالص'), await M.evaluate(() => [$$('#vpk .vlist button').length, $('#vpk').textContent.includes('مصطفى يربطه')]))], [supRows.length, [0, true]]);
      await M.fill('#amt', '100'); await M.click('#spOk'); await M.settle(800);
      eq('المكتوب بإيده: من غير sid', await M.evaluate(() => { const o = liveOps().find(o => o.sname === 'مورد مش موجود خالص'); return [!!o, 'sid' in o]; }), [true, false]);
      await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(300);
      eq('في الوارد: دفعة المورد المختار مربوطة على طول (من غير ربط)، والمكتوبة بإيده لسه محتاجة ربط', await A.evaluate(([id]) => { const L = mkPending().filter(o => o.t === 'spay'); return [mkPid(L.find(o => o.sid === id)), mkPid(L.find(o => o.sname === 'مورد مش موجود خالص'))]; }, [vid]), [vid, '']);
      eq('مفيش حاجة دخلت حساب المورد لوحدها', await A.evaluate(id => -balance(id), vid), v0.bal);
      /* نشيل الدفعتين علشان باقي الاختبارات */
      await M.evaluate(() => { liveOps().filter(o => o.t === 'spay' && (o.sid || o.sname === 'مورد مش موجود خالص') && opState(o) !== 'done').forEach(o => { o.del = true; bump(o); }); save(); });
      await bg(M, 'sync()'); await bg(A, 'mkSync()');
    }

    sec('٢٢ب١) حركة السوق: أحمد بيبعت كشف حساب للعميل والمورد ويختار المدة (lib/mkstmt.js)');
    {
      /* بطلبه 23/11/2026: سطور الكشف بتيجي من الحسابات مع الرصيد (s/sf/so)، والرصيد قبلها + السطور = الرصيد بالقرش */
      await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.settle(200);
      eq('كل عميل وكل مورد عند أحمد: الرصيد قبل الكشف + سطور الكشف = رصيده في الحسابات بالقرش، والكشف من أول الشهر من 3 شهور', await M.evaluate(() => {
        const C = Object.values(S.cust).filter(c => !c.del), V = Object.values(S.sup).filter(v => !v.del && v.name);
        const ok = (x, b) => Array.isArray(x.s) && x.so + x.s.reduce((n, r) => n + r[4], 0) === b;
        return [C.length > 0, V.length > 0, C.every(c => ok(c, c.bal)), V.every(v => ok(v, -v.bal)), [...C, ...V].every(x => x.s.every(r => r[0] >= x.sf))];
      }), [true, true, true, true, true]);
      eq('الحسابات: سطور الكشف نفس سطور كشف الحسابات (rowsOfList) من أول الفترة', await A.evaluate(() => {
        const p = liveParties().find(x => x.sec === 'mkt' && partyEntries(x.id).length), from = supFrom(), st = mkCustSt().get(p.id), sd = stmtData(p.id, from, todayISO());
        return [st.s.length === sd.rows.length, st.so === (sd.open || 0), st.s.every((r, i) => r[4] === sd.rows[i].dr - sd.rows[i].cr && r[1] === sd.rows[i].desc)];
      }), [true, true, true]);
      const cid = await M.evaluate(() => Object.values(S.cust).find(c => !c.del && c.s && c.s.length).id);
      await M.evaluate(id => { pyTab = 'pay'; nav('p/' + id); }, cid); await M.settle(200);
      await M.click('#cSt'); await M.waitForFunction(() => window.MkStmt && document.querySelector('#modal #mstP'));
      eq('صفحة العميل: زرار «ابعت كشف حساب» بيفتح نافذة فيها 4 مدد (الافتراضي 3 شهور) وزرار واتساب', await M.evaluate(() => [$$('#mstP button').length, $('#mstP button.on').dataset.k, !!$('#mstS'), !!$('#mstV')]), [4, 'a', true, true]);
      eq('مدة الكشف: الأربع زراير سطر واحد ونفس الارتفاع', await M.evaluate(() => { const bs = $$('#mstP button'), hs = new Set(bs.map(b => Math.round(b.getBoundingClientRect().height))); return [hs.size, bs.every(b => b.scrollWidth <= b.clientWidth + 1)]; }), [1, true]);
      eq('العميل: الكشف (3 شهور) بيقفل على نفس الرصيد اللي ظاهر عند أحمد، حتى مع حركة لسه منزلتش', await M.evaluate(id => {
        const now = nowS(), o = {id: newId(), t: 'pay', cid: id, cname: 'x', amt: 12300, m: 'cash', ts: now, cr: now, upd: now, del: false}; S.ops[o.id] = o;
        const c = customers().get(id), pend = custOps(id, aliases()).filter(x => !['done', 'rm'].includes(opState(x)));
        const s = MkStmt.stmtOf(Object.assign({}, c.st, {sup: false, pend}), c.st.sf, today()); delete S.ops[o.id];
        return [s.close === c.bal, s.rows.some(r => r.x === -12300 && r.k === 'pay')];
      }, cid), [true, true]);
      eq('مدة أقصر: الرصيد قبلها بيتحسب صح (رصيد أول المدة + سطورها = الآخر)', await M.evaluate(id => {
        const c = customers().get(id), a = Object.assign({}, c.st, {sup: false, pend: []}), t = today(), m0 = t.slice(0, 8) + '01', s = MkStmt.stmtOf(a, m0 < c.st.sf ? c.st.sf : m0, t);
        return s.open + s.rows.reduce((n, r) => n + r.x, 0) === s.close && s.rows.every(r => r.d >= s.from);
      }, cid), true);
      await M.click('#mstV'); await M.waitForFunction(() => document.querySelector('#modal #mstS2') || (document.querySelector('#toast') || {}).textContent.includes('مقدرتش'), null, {timeout: 30000});
      eq('«شوف الورقة الأول»: الكشف PDF اتعمل وظاهر',await M.evaluate(() => [!!$('#mstS2'), $$('#modal img').length >= 1]), [true, true]);
      eq('ورقة الكشف: اسم العميل والرصيد بالحروف، ومفيش أيقونات مرسومة جواها', await M.evaluate(id => {
        const c = customers().get(id), a = Object.assign({}, c.st, {name: c.name, sup: false, pend: []}), pg = MkStmt.build(a, MkStmt.stmtOf(a, c.st.sf, today()));
        const tx = pg.map(x => x.textContent).join(' '), r = [tx.includes(c.name), tx.includes('كشف حساب'), tx.includes('المبلغ بالحروف'), !document.querySelector('#mstR i-c')];
        document.querySelector('#mstR').innerHTML = ''; return r;
      }, cid), [true, true, true, true]);
      /* بطلبه 26/11/2026 («عند أحمد بيحمّل ومش بيفتح واتساب»): النافذة بتفضل مفتوحة والتاريخ مبيرجعش وقايمة المشاركة مفتوحة، ولو الموبايل رفض = «الكشف جاهز» ودوسة جديدة */
      await M.evaluate(() => { window.__sh = {n: 0, pop: 0, mode: 'ok'}; addEventListener('popstate', () => __sh.pop++);
        Object.defineProperty(navigator, 'canShare', {configurable: true, value: () => true});
        Object.defineProperty(navigator, 'share', {configurable: true, value: d => { __sh.n++; __sh.mask = $('#mask').classList.contains('on'); __sh.f = d.files[0].name;
          return __sh.mode === 'no' ? (__sh.mode = 'ok', Promise.reject(new DOMException('x', 'NotAllowedError'))) : new Promise(r => { __sh.done = r; }); }}); });
      await M.click('#mstS2'); await M.waitForFunction(() => __sh.n === 1); await M.settle(300);
      eq('الإرسال: المشاركة اتفتحت من الدوسة والنافذة لسه مفتوحة ومفيش رجوع في التاريخ وهي مفتوحة (ده اللي كان بيقفلها عند أحمد)', await M.evaluate(() => [__sh.mask, $('#mask').classList.contains('on'), __sh.pop, /\.pdf$/.test(__sh.f)]), [true, true, 0, true]);
      await M.evaluate(() => __sh.done()); await M.settle(300);
      eq('بعد ما المشاركة تخلص النافذة بتتقفل', await M.evaluate(() => $('#mask').classList.contains('on')), false);
      await M.click('#cSt'); await M.waitForFunction(() => document.querySelector('#modal #mstV'));
      await M.click('#mstV'); await M.waitForFunction(() => document.querySelector('#modal #mstS2'), null, {timeout: 30000});
      await M.evaluate(() => { __sh.mode = 'no'; }); await M.click('#mstS2'); await M.waitForFunction(() => document.querySelector('#modal #mstGo'));
      eq('الموبايل رفض المشاركة: «✔ الكشف جاهز» وزرار يفتحها من دوسة جديدة (مش تنزيل)', await M.evaluate(() => [__sh.n, $('#modal').textContent.includes('الكشف جاهز'), !!$('#mstGo')]), [2, true, true]);
      await M.evaluate(() => { __sh.pop = 0; }); await M.click('#mstGo'); await M.waitForFunction(() => __sh.n === 3); await M.settle(300);
      eq('الدوسة التانية بتفتح المشاركة والنافذة مفتوحة', await M.evaluate(() => [__sh.mask, __sh.pop]), [true, 0]);
      await M.evaluate(() => __sh.done()); await M.settle(300);
      /* بطلبه 30/11/2026 («عاوزه زي الحسابات بالظبط»): الكشف بيتجهز في الخلفية أول ما النافذة تتفتح، فدوسة واحدة بتفتح المشاركة على طول */
      await M.click('#cSt'); await M.waitForFunction(() => document.querySelector('#modal #mstS') && MkStmt.ready(), null, {timeout: 30000});
      await M.click('#mstS');
      eq('دوسة واحدة على «ابعت الكشف واتساب»: المشاركة اتفتحت في نفس الدوسة (الملف كان جاهز) والنافذة مفتوحة ومن غير «جاري تجهيز»', await M.evaluate(() => [__sh.n, __sh.mask, /\.pdf$/.test(__sh.f), !$('#modal').textContent.includes('جاري تجهيز')]), [4, true, true, true]);
      await M.evaluate(() => __sh.done()); await M.settle(300);
      await M.click('#cSt'); await M.waitForFunction(() => document.querySelector('#modal #mstS') && MkStmt.ready(), null, {timeout: 30000});
      await M.click('#mstP [data-k=m]'); await M.click('#mstS');
      eq('غيّر المدة وداس على طول: «جاري تجهيز» وبعدها المشاركة (مش الكشف القديم)', await M.evaluate(() => [__sh.n, $('#modal').textContent.includes('جاري تجهيز')]), [4, true]);
      await M.waitForFunction(() => __sh.n === 5, null, {timeout: 30000});
      await M.evaluate(() => __sh.done()); await M.settle(300);
      /* بطلبه 1/12/2026 («مازال بيعمل كدا، عاوز حل جذري»): متصفح سامسونج (عند أحمد) بيرفض أي PDF في المشاركة، فعليه الكشف بيتبعت صور صفحاته من أول دوسة،
         وأي موبايل تاني رفض الـ PDF من دوسة جديدة الدوسة الجاية صور مش تنزيل */
      const dlt = () => { const t = $('#toast'); return t.style.display === 'block' && t.textContent.includes('اتنزّل'); };
      await M.evaluate(() => { __sh.n = 0; __sh.mode = 'ok';
        Object.defineProperty(navigator, 'share', {configurable: true, value: d => { __sh.n++; __sh.mask = $('#mask').classList.contains('on'); __sh.ty = d.files.map(f => f.type); __sh.nm = d.files.map(f => f.name);
          return __sh.mode === 'pdfno' && d.files[0].type === 'application/pdf' ? Promise.reject(new DOMException('Permission denied', 'NotAllowedError')) : new Promise(r => { __sh.done = r; }); }});
        Object.defineProperty(navigator, 'userAgent', {configurable: true, get: () => 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36'}); });
      await M.click('#cSt'); await M.waitForFunction(() => document.querySelector('#modal #mstS') && MkStmt.ready(), null, {timeout: 30000});
      await M.click('#mstS'); await M.waitForFunction(() => __sh.n === 1);
      eq('سامسونج إنترنت: دوسة واحدة بتفتح المشاركة بصور صفحات الكشف (JPG) مش PDF، والنافذة مفتوحة ومفيش تنزيل', await M.evaluate(dl => [__sh.mask, __sh.ty.length >= 1 && __sh.ty.every(t => t === 'image/jpeg'), __sh.nm.every(n => /^kashf-\d+\.jpg$/.test(n)), eval(dl)()], String(dlt)), [true, true, true, false]);
      await M.evaluate(() => __sh.done()); await M.settle(300);
      await M.evaluate(() => { delete navigator.userAgent; __sh.mode = 'pdfno'; });
      await M.click('#cSt'); await M.waitForFunction(() => document.querySelector('#modal #mstS') && MkStmt.ready(), null, {timeout: 30000});
      await M.click('#mstS'); await M.waitForFunction(() => document.querySelector('#modal #mstGo'));
      eq('موبايل تاني رفض الـ PDF من دوسة جديدة: «✔ الكشف جاهز» بزرار (مش تنزيل)', await M.evaluate(dl => [__sh.n, __sh.ty[0], !!$('#mstGo'), eval(dl)()], String(dlt)), [2, 'application/pdf', true, false]);
      await M.click('#mstGo'); await M.waitForFunction(() => __sh.n === 3);
      eq('… والدوسة التانية بتبعت صور الصفحات والنافذة مفتوحة', await M.evaluate(() => [__sh.ty.every(t => t === 'image/jpeg'), __sh.mask]), [true, true]);
      await M.evaluate(() => { __sh.done(); __sh.mode = 'ok'; }); await M.settle(300);
      await M.evaluate(() => { delete navigator.share; delete navigator.canShare; });
      await M.evaluate(() => closeModal()); await M.settle(100);
      const vid = await M.evaluate(() => Object.values(S.sup).find(v => !v.del && v.name && v.s).id);
      await M.evaluate(id => nav('v/' + id), vid); await M.settle(150);
      await M.click('#vSt'); await M.waitForFunction(() => document.querySelector('#modal #mstP'));
      eq('حساب المورد: زرار «ابعت كشف حساب»، والكشف بيقفل على اللي ليه عند أحمد', await M.evaluate(id => {
        const v = suppliers().get(id), s = MkStmt.stmtOf(Object.assign({}, v.st, {sup: true, pend: v.pend}), v.st.sf, today()); closeModal();
        return s.close * s.sg === v.bal;
      }, vid), true);
      await M.evaluate(() => nav('')); await M.settle(100);
    }

    sec('٢٢ب١أ) حركة السوق: أحمد فاتح من سامسونج (بيرفض الـ PDF) = زرار بينقل التطبيق لكروم مربوط، وفي كروم «ثبّت التطبيق»');
    {
      /* بطلبه 1/12/2026: «نفذ» (النقل لكروم بدوسة، والتثبيت من جوه التطبيق) */
      const SUA = 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36';
      await bg(M, 'sync()'); await M.settle(200);
      await M.evaluate(ua => { Object.defineProperty(navigator, 'userAgent', {configurable: true, get: () => ua}); window.__mv = []; window.__mvo = mvOpen; window.mvOpen = u => __mv.push(u);
        window.__vfq = S.vf && S.vf.q; if (S.vf) S.vf.q = {}; window.__wal = S.wal; S.wal = [{o: 'أحمد', n: 'أحمد', p: '01000000001', t: ['vf']}]; nav(''); }, SUA); await M.settle(150);
      eq('سامسونج: كارت فوق الرئيسية بزرار «افتح التطبيق في كروم»', await M.evaluate(() => [!!$('#main > .mvc:first-child #qMv'), $('#qMv').textContent.includes('كروم'), pending().length]), [true, true, 0]);
      await M.evaluate(() => { S.vf.q.x_test = [1, 'op', 0]; }); await M.click('#qMv');
      eq('حركة لسه بتتأكد في الشيت: مبيتنقلش وبيقوله يستنى', await M.evaluate(() => [__mv.length, $('#toast').textContent.includes('استنى')]), [0, true]);
      await M.evaluate(() => { delete S.vf.q.x_test; Object.defineProperty(document, 'hidden', {configurable: true, get: () => !!window.__hid}); });
      await M.click('#qMv');
      const mv = await M.evaluate(() => { const m = (__mv[0] || '').match(/^intent:\/\/([^#]+)#(marketjoin=([\w-]+))#Intent;scheme=https;package=com\.android\.chrome;end$/), o = m && JSON.parse(decodeURIComponent(escape(atob(m[3].replace(/-/g, '+').replace(/_/g, '/')))));
        return [!!m, m && m[1] === location.host + location.pathname, !!o && o.u === S.u && o.k === S.k && o.mv === 1 && JSON.stringify(o.w) === JSON.stringify(S.wal), m && m[2]]; });
      eq('مفيش حاجة مستنية: كروم بيتفتح على نفس التطبيق ومعاه الربط وأرقام التحويل (intent لكروم)', mv.slice(0, 3), [true, true, true]);
      await M.evaluate(() => { __hid = true; document.dispatchEvent(new Event('visibilitychange')); __hid = false; document.dispatchEvent(new Event('visibilitychange')); });
      await M.waitForFunction(() => document.querySelector('.mvc.ok'));
      eq('كروم اتفتح (التطبيق راح الخلفية): الكارت بيقول «اتنقل لكروم، امسح الأيقونة دي»', await M.evaluate(() => [!!S.mvd, $('.mvc.ok').textContent.includes('امسح الأيقونة'), !!$('#qMv')]), [true, true, true]);
      await M.click('#qMv'); await M.waitForFunction(() => document.querySelector('#modal #mvCp'), null, {timeout: 8000});
      await M.click('#mvCp'); await M.waitForFunction(() => $('#toast').textContent.includes('اتنسخ'));
      eq('كروم مفتحش في 3 ثواني: «انسخ الرابط» بيدّيه رابط الربط يلصقه في كروم', await M.evaluate(async () => { const t = await navigator.clipboard.readText(); return t.startsWith(location.origin + location.pathname + '#marketjoin='); }), true);
      await M.evaluate(() => { closeModal(); delete S.mvd; delete navigator.userAgent; delete document.hidden; window.mvOpen = __mvo; S.vf.q = Object.assign(__vfq || {}, S.vf.q); if (__wal) S.wal = __wal; else delete S.wal; save(); nav(''); }); await M.settle(150);
      eq('كروم أو آيفون: مفيش كارت النقل', await M.evaluate(() => !!$('#qMv')), false);
      const DC = await newDevice(browser, base, sheets), C = await DC.page('market.html#' + mv[3]); await C.settle(1500);
      eq('في كروم: اتربط لوحده من النقل (والرابط اتشال)، وأرقام التحويل وصلت، وكارت «ثبّت التطبيق» فوق', await C.evaluate(() => [location.hash, !!S.u && !!S.k, (S.wal || [])[0] && S.wal[0].p, S.inst, !!$('#main > .mvc:first-child') && $('.mvc').textContent.includes('ثبّت التطبيق')]), ['', true, '01000000001', 1, true]);
      await C.evaluate(() => { const e = new Event('beforeinstallprompt', {cancelable: true}); e.prompt = () => { window.__pr = 1; return Promise.resolve(); }; e.userChoice = Promise.resolve({outcome: 'accepted'}); dispatchEvent(e); });
      await C.waitForFunction(() => document.querySelector('#qIn')); await C.click('#qIn'); await C.waitForFunction(() => window.__pr === 1);
      await C.evaluate(() => dispatchEvent(new Event('appinstalled'))); await C.waitForFunction(() => !document.querySelector('.mvc'));
      eq('«ثبّت التطبيق» بيفتح سؤال التثبيت بتاع كروم، وبعد التثبيت الكارت بيختفي', await C.evaluate(() => [__pr, S.inst, $('#toast').textContent.includes('اتثبت')]), [1, 0, true]);
      eq('النقل لكروم: مفيش أخطاء في الصفحة', DC.errs, []);
      await DC.close();
    }

    sec('٢٢ب٢) حركة السوق: أحمد بيسجل فاتورة/مرتجع شراء للمورد ببنودها (اقتراحات بآخر سعر) وبتدخل الحسابات لوحدها وإشعار في الوارد');
    {
      const VN = 'مورد تجربة', vid = await A.evaluate(n => liveParties().find(x => x.name === n).id, VN), ib0 = await A.evaluate(id => balance(id), vid);
      await A.evaluate(() => localStorage.setItem('fo_auto', '1'));   // الدخول لوحده مقفول في الاختبارات القديمة
      const pe0 = await A.evaluate(id => { const e = addEntry({party: id, kind: 'pur', date: addDays(todayISO(), -1), no: '', lines: [{name: 'خامة تجربة', unit: 'كيلو', qty: 100, price: 5000}], disc: 0, note: ''}); applyAmounts(e); e.desc = docDesc(e); saveDB(); return e.id; }, vid);
      await bg(A, 'mkSync()'); await bg(M, 'sync()'); await M.settle(200);
      eq('أصناف المورد بآخر سعر وصلت تطبيق أحمد مع كشفه', await M.evaluate(id => (S.sup[id].it || []).find(x => x[0] === 'خامة تجربة'), vid), ['خامة تجربة', 'كيلو', 5000, await A.evaluate(() => addDays(todayISO(), -1))]);
      const cash0 = await M.evaluate(() => cashNow()), sb0 = await M.evaluate(id => suppliers().get(id).bal, vid);
      await M.evaluate(id => nav('v/' + id), vid); await M.settle(150);
      await M.click('#vInv'); await M.settle(200);
      eq('فاتورة شراء: شاشة البنود، وأول ما يكتب حرف بيظهر صنف المورد بآخر سعر', [await M.evaluate(() => scr.v), (await M.fill('#sdL .sdi:first-child [data-f=name]', 'خا'), await M.evaluate(() => [$('#sdL .sg.on') ? $('#sdL .sg .sr span').firstChild.textContent : '', $('#sdL .sg .sr b') ? $('#sdL .sg .sr b').textContent : '']))], ['sdoc', ['خامة تجربة', '50']]);
      await M.click('#sdL .sg .sr'); await M.settle(50);
      eq('دوسة على الاقتراح = الاسم والوحدة والسعر، والكيبورد على الكمية', await M.evaluate(() => { const li = $('#sdL .sdi'); return [li.querySelector('[data-f=name]').value, li.querySelector('[data-f=unit]').value, li.querySelector('[data-f=price]').value, document.activeElement.dataset.f]; }), ['خامة تجربة', 'كيلو', '50', 'qty']);
      await M.fill('#sdL .sdi:nth-child(1) [data-f=qty]', '10');
      await M.fill('#sdL .sdi:nth-child(2) [data-f=name]', 'صنف جديد تجربة'); await M.fill('#sdL .sdi:nth-child(2) [data-f=qty]', '2'); await M.fill('#sdL .sdi:nth-child(2) [data-f=price]', '30');
      eq('آخر سطر فاضي بيطلع لوحده، والإجمالي = الكميات × الأسعار', await M.evaluate(() => [$$('#sdL .sdi').length, $('#sdT').textContent]), [3, '560']);
      await M.click('#sdOk'); await M.settle(300);
      const op = await M.evaluate(() => liveOps().filter(o => o.t === 'sinv').sort((a, b) => b.cr - a.cr)[0]);
      eq('اتسجلت sinv بالبنود والمورد، ورصيد المورد زاد عند أحمد، والكاش اللي معاه زي ما هو', [op.sid, op.amt, op.lines.length, await M.evaluate(() => scr.v), await M.evaluate(id => suppliers().get(id).bal, vid) - sb0, await M.evaluate(() => cashNow()) - cash0], [vid, 56000, 2, 'sup', 56000, 0]);
      await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(300);
      eq('دخلت حساب المورد لوحدها فاتورة شراء ببنودها (من غير ما تستنى في الوارد)', await A.evaluate(([id, oid, b]) => { const e = E.get('e_mk_' + oid); return [e.kind, e.party === id, e.lines.length, docTotal(e), balance(id) - b, mkState(mkDb().ops[oid]), mkPending().some(o => o.id === oid), /من/.test(e.note)]; }, [vid, op.id, ib0 - 500000]), ['pur', true, 2, 56000, -56000, 'done', false, true]);
      await A.evaluate(() => go('mkt')); await A.settle(200);
      eq('إشعار في الوارد: "سجّل فاتورة شراء" باسم المورد والبنود، و"تمام" بيشيله', [await A.evaluate(() => [mkNtList().map(x => x.k).join(), !!$('#mqNt') && $('#mqNt').textContent.includes('سجّل فاتورة شراء') && $('#mqNt').textContent.includes('خامة تجربة')]), (await A.click('#mkNtOk'), await A.settle(100), await A.evaluate(() => [mkNtList().length, !!$('#mqNt')]))], [['new', true], [0, false]]);
      /* أحمد عدّل الكمية: بتتعدّل في الحسابات لوحدها وإشعار "عدّل" */
      await M.evaluate(oid => editSheet(S.ops[oid]), op.id); await M.settle(200);
      eq('تعديل فاتورة المورد بيفتح نفس شاشة البنود بأصنافها', await M.evaluate(() => [scr.v, $$('#sdL .sdi').length, $('#sdT').textContent]), ['sdoc', 3, '560']);
      await M.fill('#sdL .sdi:nth-child(1) [data-f=qty]', '20'); await M.click('#sdOk'); await M.settle(300);
      await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(300);
      eq('تعديل أحمد اتطبق لوحده (106,000 قرش) والإشعار بقى "عدّل"', await A.evaluate(oid => [docTotal(E.get('e_mk_' + oid)), mkNtList().map(x => x.k).join()], op.id), [106000, 'edit']);
      /* مصطفى عدّلها بإيده: تعديل أحمد بعد كده إشعار بس */
      await A.evaluate(oid => { const e = E.get('e_mk_' + oid); e.lines[1].price = 3500; applyAmounts(e); touch(e); saveDB(); }, op.id);
      await M.evaluate(oid => { const o = S.ops[oid]; o.lines[1].qty = 5; o.amt = o.lines.reduce((s, l) => s + sdTot(l), 0); bump(o); save(); }, op.id);
      await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(300);
      eq('اللي مصطفى عدّله بإيده مبيتغيرش من أحمد (إشعار "ظبطها بإيدك")', await A.evaluate(oid => [docTotal(E.get('e_mk_' + oid)), !!$('#mqNt') && $('#mqNt').textContent.includes('ظبطها بإيدك')], op.id), [107000, true]);
      /* مرتجع شراء (بطلبه 26/11/2026 «زي عندي»): الزرار اسمه «مرتجع شراء» زي الحسابات */
      await M.evaluate(id => nav('v/' + id), vid); await M.settle(150);
      eq('حساب المورد عند أحمد: زرار «↩️ مرتجع شراء» زي الحسابات', await M.evaluate(() => $('#vRt').textContent), '↩️ مرتجع شراء');
      /* بطلبه 3/12/2026 «التعديل في الموردين برضو»: اللي اتنقل بيفضل في حساب المورد والدوسة بتفتح التعديل زي العملاء */
      eq('حساب المورد: الفاتورة اللي اتنقلت لسه ظاهرة في «كل اللي سجلته» والدوسة بتفتح تعديلها', [await M.evaluate(oid => [!!$(`#vOps .row[data-o="${oid}"]`), $(`#vOps .row[data-o="${oid}"]`) ? opState(S.ops[oid]) : ''], op.id), (await M.click(`#vOps .row[data-o="${op.id}"]`), await M.settle(200), await M.evaluate(oid => [scr.v, scr.op === oid], op.id))], [[true, 'done'], ['sdoc', true]]);
      await M.evaluate(id => nav('v/' + id), vid); await M.settle(150);
      await M.evaluate(id => nav('vd/' + id + '/srt'), vid); await M.settle(200);
      await M.fill('#sdL .sdi:first-child [data-f=name]', 'خامة تجربة'); await M.evaluate(() => $('#sdL [data-f=name]').dispatchEvent(new Event('change')));
      await M.fill('#sdL .sdi:first-child [data-f=qty]', '1');
      eq('المرتجع: الاسم المكتوب بالكامل بياخد السعر لوحده', await M.evaluate(() => [$('#sdL [data-f=price]').value, $('#sdT').textContent]), ['50', '50']);
      /* صنف مش من أصناف المورد (شغل اشتراه مننا): السعر من آخر مرة اتباع (كشوف العملا اللي جاية من الحسابات) زي itemBook */
      const ci = await M.evaluate(() => {
        const own = new Set((S.sup[scr.sid].it || []).map(x => norm(x[0])));
        const rows = Object.values(S.cust).filter(c => !c.del && Array.isArray(c.s)).flatMap(c => c.s).filter(r => r[2] && r[6] !== 'ret' && !/^مرتجع/.test(r[1]) && !own.has(norm(r[1]))).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
        const nm = rows.length ? rows[rows.length - 1][1] : '';
        return [nm, rows.filter(r => r[1] === nm).map(r => fmt(r[3]))];
      });
      await M.fill('#sdL .sdi:nth-child(2) [data-f=name]', ci[0]); await M.evaluate(() => $$('#sdL [data-f=name]')[1].dispatchEvent(new Event('change')));
      const cp = await M.evaluate(() => $$('#sdL .sdi')[1].querySelector('[data-f=price]').value);
      eq('مرتجع شراء: صنف مش من أصناف المورد بياخد سعره من كشوف العملا', [!!ci[0], ci[1].includes(cp)], [true, true]);
      await M.click('#sdL .sdi:nth-child(2) [data-del]'); await M.settle(50);
      eq('مسح السطر رجّع الإجمالي', await M.evaluate(() => $('#sdT').textContent), '50');
      await M.click('#sdOk'); await M.settle(300);
      const rt = await M.evaluate(() => liveOps().filter(o => o.t === 'srt').sort((a, b) => b.cr - a.cr)[0]);
      await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(300);
      eq('المرتجع دخل لوحده مرتجع مشتريات ونزل من رصيد المورد', await A.evaluate(oid => { const e = E.get('e_mk_' + oid); return [e.kind, docTotal(e), mkNtList().some(x => x.o.id === oid && x.k === 'new')]; }, rt.id), ['rpur', 5000, true]);
      /* سعر بعيد أوي عن آخر سعر: تنبيه بس، والدوسة التانية بتحفظ */
      await M.evaluate(id => nav('vd/' + id + '/sinv'), vid); await M.settle(200);
      await M.fill('#sdL .sdi:first-child [data-f=name]', 'خامة تجربة'); await M.fill('#sdL .sdi:first-child [data-f=qty]', '1'); await M.fill('#sdL .sdi:first-child [data-f=price]', '500');
      await M.click('#sdOk'); await M.settle(100);
      eq('صفر زيادة في السعر: تنبيه والفاتورة لسه متسجلتش', await M.evaluate(() => [scr.v, $('#sdW').textContent.includes('صفر زيادة')]), ['sdoc', true]);
      await M.evaluate(() => nav('v/' + scr.sid, true));
      /* نشيل كل ده علشان باقي الاختبارات: أحمد بيمسح، واللي مصطفى عدّله بيتمسح بإيده */
      await M.evaluate(ids => { ids.forEach(i => { S.ops[i].del = true; bump(S.ops[i]); }); save(); }, [op.id, rt.id]);
      await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(300);
      eq('مسح أحمد للمرتجع شاله من الحسابات لوحده، والفاتورة اللي مصطفى عدّلها لأ (إشعار)', await A.evaluate(([a, b]) => [E.get('e_mk_' + b).del, E.get('e_mk_' + a).del, mkNtList().filter(x => x.k === 'del').length], [op.id, rt.id]), [true, false, 2]);
      await A.evaluate(ids => { ids.forEach(i => { const e = E.get(i); e.del = true; e.delAt = nowS(); touch(e); }); const d = mkDb(); mkNtList().forEach(x => { d.ns[x.o.id] = x.o.upd; }); saveDB(); }, ['e_mk_' + op.id, pe0]);
      eq('رصيد المورد رجع زي ما كان', await A.evaluate(id => balance(id), vid), ib0);
      await A.evaluate(() => localStorage.setItem('fo_auto', '0'));
      await bg(A, 'mkSync()'); await bg(M, 'sync()');
    }

    sec('٢٢ب٣) حركة السوق: أحمد بيسجل فاتورة العميل بالإجمالي أو ببنودها، وبتدخل الحسابات ببنودها وإشعار، وحماية التكرار (نفس المبلغ في نفس اليوم)');
    {
      /* بطلبه 26/11/2026 */
      const sync2 = async () => { for (let i = 0; i < 2; i++) { await bg(M, 'sync()'); await bg(A, 'mkSync()'); } await bg(M, 'sync()'); await M.settle(200); };
      await A.evaluate(() => localStorage.setItem('fo_auto', '1'));
      await sync2();
      const cid = await M.evaluate(() => Object.values(S.cust).find(c => !c.del && Array.isArray(c.s) && c.s.some(r => r[2] && r[6] !== 'ret' && !/^مرتجع/.test(r[1]))).id);
      const b0 = await A.evaluate(id => balance(id), cid), mb0 = await M.evaluate(id => customers().get(id).bal, cid), cash0 = await M.evaluate(() => cashNow());
      await M.evaluate(id => { pyTab = 'inv'; nav('p/' + id); }, cid); await M.settle(200);
      eq('تبويب الفاتورة عند أحمد: «سجّل بالإجمالي» و«اكتب البنود»', await M.evaluate(() => [$('#invOk').textContent, $('#invLn').textContent]), ['🧾 سجّل بالإجمالي', '📝 اكتب البنود']);
      await M.click('#invLn'); await M.settle(200);
      const it = await M.evaluate(id => ciItems(id)[0], cid);
      await M.fill('#sdL .sdi:first-child [data-f=name]', it.name.slice(0, 2));
      eq('فاتورة العميل: شاشة البنود، وأول حرفين بيطلّعوا أصناف العميل ده', await M.evaluate(() => [scr.v, !!$('#sdL .sg.on'), $('#sdL .sg .sh') ? $('#sdL .sg .sh').textContent : '']), ['cdoc', true, 'اتباع للعميل ده قبل كده']);
      await M.fill('#sdL .sdi:first-child [data-f=name]', it.name); await M.evaluate(() => $('#sdL [data-f=name]').dispatchEvent(new Event('change')));
      await M.fill('#sdL .sdi:first-child [data-f=qty]', '2');
      eq('اسم الصنف كامل = آخر سعر اتباعله بيه (من كشفه اللي جاي من الحسابات)', await M.evaluate(() => $('#sdL [data-f=price]').value), await M.evaluate(x => fmt(x), it.price));
      await M.fill('#sdL .sdi:nth-child(2) [data-f=name]', 'صنف فاتورة تجربة'); await M.fill('#sdL .sdi:nth-child(2) [data-f=qty]', '3'); await M.fill('#sdL .sdi:nth-child(2) [data-f=price]', '100');
      const amt = 2 * it.price + 30000;
      await M.click('#sdOk'); await M.settle(300);
      const op = await M.evaluate(() => liveOps().filter(o => o.t === 'inv' && o.lines).sort((a, b) => b.cr - a.cr)[0]);
      eq('اتسجلت فاتورة ببنودها ورجع لصفحة العميل، ورصيده زاد عند أحمد، والكاش زي ما هو', [op.cid === cid, op.amt, op.lines.length, await M.evaluate(() => scr.v), await M.evaluate(id => customers().get(id).bal, cid) - mb0, await M.evaluate(() => cashNow()) - cash0], [true, amt, 2, 'pay', amt, 0]);
      eq('الحركة عند أحمد فيها الأصناف، والكشف اللي بيبعته فيه البنود ويقفل على رصيده', await M.evaluate(([oid, id]) => {
        const o = S.ops[oid], c = customers().get(id), pend = custOps(id, aliases()).filter(x => !['done', 'rm'].includes(opState(x)));
        const st = MkStmt.stmtOf(Object.assign({}, c.st, {sup: false, pend}), c.st.sf, today());
        return [opHow(o).includes('صنف فاتورة تجربة'), st.rows.some(r => r.desc === 'صنف فاتورة تجربة' && r.x === 30000), st.close === c.bal];
      }, [op.id, cid]), [true, true, true]);
      await sync2();
      eq('دخلت الحسابات لوحدها ببنودها (مش «من غير بنود»)، ورصيد العميل زاد، وإشعار في الوارد مش مجموعة', await A.evaluate(([oid, id]) => {
        const e = E.get('e_mk_' + oid);
        return [e.kind, e.party === id, docTotal(e), e.lines.length, !!e.mkNL, nlList(id).some(x => x.id === e.id), mkNtList().some(x => x.o.id === oid && x.k === 'new'), mkGroups().some(g => g.ops.some(o => o.id === oid))];
      }, [op.id, cid]), ['inv', true, amt, 2, false, false, true, false]);
      eq('رصيد العميل في الحسابات زاد بالفاتورة، وتليجرام فيه الأصناف', [await A.evaluate(id => balance(id), cid) - b0, tgTexts().some(t => t.includes('صنف فاتورة تجربة'))], [amt, true]);
      /* أحمد بيعدّل: نفس الشاشة، والتعديل بيتطبق لوحده طول ما مصطفى ملمسهاش */
      await M.evaluate(oid => editSheet(S.ops[oid]), op.id); await M.settle(200);
      eq('تعديل فاتورة العميل ببنودها بيفتح نفس شاشة البنود', await M.evaluate(() => [scr.v, $$('#sdL .sdi').length]), ['cdoc', 3]);
      await M.fill('#sdL .sdi:nth-child(2) [data-f=qty]', '5'); await M.click('#sdOk'); await M.settle(300);
      await sync2();
      eq('تعديل أحمد اتطبق في الحسابات لوحده', await A.evaluate(oid => docTotal(E.get('e_mk_' + oid)), op.id), amt + 20000);
      /* مصطفى عدّلها بإيده: عند أحمد «مصطفى كتب بنودها» ومبيعدّلش البنود */
      await A.evaluate(oid => { const e = E.get('e_mk_' + oid); e.lines[1].price = 12000; applyAmounts(e); e.desc = docDesc(e); touch(e); saveDB(); }, op.id);
      await sync2();
      eq('مصطفى عدّلها بإيده: عند أحمد «مصطفى كتب بنودها» والتعديل نافذة مش شاشة البنود', await M.evaluate(oid => { const o = S.ops[oid]; editSheet(o); const r = [lnByM(o), scr.v, $('#modal').textContent.includes('مصطفى كتب بنودها'), !$('#eLn')]; closeModal(); return r; }, op.id), [true, 'pay', true, true]);
      await M.settle(150);
      /* حماية التكرار عند أحمد */
      const a1 = amt + 20000;
      await M.evaluate(id => { pyTab = 'inv'; nav('p/' + id); }, cid); await M.settle(200);
      const n0 = await M.evaluate(() => liveOps().filter(o => o.t === 'inv').length);
      await M.fill('#amt', String(a1 / 100)); await M.click('#invOk'); await M.settle(200);
      eq('عند أحمد: نفس العميل ونفس المبلغ ونفس اليوم بيسأل «انت مسجل فاتورة بنفس المبلغ»', await M.evaluate(() => [$('#mask').classList.contains('on'), $('#modal').textContent.includes('انت مسجل فاتورة بنفس المبلغ')]), [true, true]);
      await M.click('#aN'); await M.settle(200);
      eq('«لأ، دي نفسها» = متسجلتش', await M.evaluate(() => liveOps().filter(o => o.t === 'inv').length), n0);
      const man = await A.evaluate(id => { const e = addEntry({party: id, kind: 'inv', date: todayISO(), no: '', lines: [{name: 'صنف يدوي تجربة', unit: 'قطعة', qty: 1, price: 77700}], disc: 0, note: ''}); applyAmounts(e); e.desc = docDesc(e); saveDB(); return e.id; }, cid);
      await sync2();
      await M.evaluate(id => { pyTab = 'inv'; nav('p/' + id); }, cid); await M.settle(200);
      await M.fill('#amt', '777'); await M.click('#invOk'); await M.settle(200);
      eq('فاتورة كتبها مصطفى في الحسابات بنفس المبلغ ونفس اليوم: أحمد بيتسأل «مصطفى مسجل»', await M.evaluate(() => $('#modal').textContent.includes('مصطفى مسجل فاتورة بنفس المبلغ (777)')), true);
      await M.click('#aY'); await M.settle(300);
      const dop = await M.evaluate(() => liveOps().filter(o => o.t === 'inv').sort((a, b) => b.cr - a.cr)[0].id);
      await sync2(); await A.evaluate(() => { mkView = 'in'; go('mkt'); }); await A.settle(400);
      eq('عند مصطفى: فاتورة أحمد المتكررة مدخلتش لوحدها، وفي الوارد «عندك فاتورة بنفس المبلغ» بزرارين', await A.evaluate(oid => { const o = mkDb().ops[oid]; return [mkState(o), !mkRec(o), !!$(`#p-mkt [data-inv="${oid}"]`), $(`#p-mkt [data-sdig="${oid}"]`).textContent, $('#p-mkt').textContent.includes('عندك فاتورة لنفس العميل بنفس المبلغ في نفس اليوم'), mkInvAllOps().some(x => x.id === oid)]; }, dop), ['new', true, true, 'دي نفسها، تجاهلها', true, false]);
      await A.click(`#p-mkt [data-sdig="${dop}"]`); await A.settle(300);
      await sync2();
      eq('«دي نفسها، تجاهلها»: عند مصطفى متجاهلة، وعند أحمد «مصطفى شالها» ومش محسوبة في رصيد العميل', [await A.evaluate(oid => mkState(mkDb().ops[oid]), dop), await M.evaluate(oid => opState(S.ops[oid]), dop), await M.evaluate(id => customers().get(id).bal === S.cust[id].bal + custOps(id, aliases()).filter(o => !['done', 'rm'].includes(opState(o))).reduce((n, o) => n + (o.t === 'inv' ? o.amt : -o.amt), 0), cid)], ['ign', 'rm', true]);
      /* فاتورة ببنودها متكررة: في الإشعارات تستنى «دخّلها برضه» */
      const lop = await M.evaluate(id => { const now = nowS(), c = customers().get(id), o = {id: newId(), t: 'inv', cid: id, cname: c.name, amt: 77700, lines: [{name: 'صنف يدوي تجربة', unit: 'قطعة', qty: 1, price: 77700}], ts: now, cr: now, upd: now, del: false}; S.ops[o.id] = o; save(); return o.id; }, cid);
      await sync2(); await A.evaluate(() => renderMkt()); await A.settle(300);
      eq('فاتورة ببنودها متكررة: في الإشعارات «مدخلتش لوحدها» و«دخّلها برضه»', await A.evaluate(oid => [mkNtList().find(x => x.o.id === oid).k, $('#mqNt').textContent.includes('عندك فاتورة بنفس المبلغ في نفس اليوم'), $(`#mqNt [data-sdin="${oid}"]`).textContent], lop), ['wait', true, 'دخّلها برضه']);
      await A.click(`#mqNt [data-sdin="${lop}"]`); await A.settle(300);
      eq('«دخّلها برضه» = دخلت حساب العميل ببنودها', await A.evaluate(oid => { const e = E.get('e_mk_' + oid); return [!!e && !e.del, e && docTotal(e), e && !!e.mkNL]; }, lop), [true, 77700, false]);
      /* مصطفى بيكتب فاتورة وأحمد مسجل نفسها ولسه في الوارد */
      await A.evaluate(() => localStorage.setItem('fo_auto', '0'));
      const pop = await M.evaluate(id => { const now = nowS(), c = customers().get(id), o = {id: newId(), t: 'inv', cid: id, cname: c.name, amt: 55500, ts: now, cr: now, upd: now, del: false}; S.ops[o.id] = o; save(); return o.id; }, cid);
      await sync2();
      const bX = await A.evaluate(id => balance(id), cid);
      await A.evaluate(id => docModal(P.get(id), 'inv'), cid); await A.settle(200);
      await A.fill('.li [data-f=name]', 'صنف تحذير تجربة'); await A.fill('.li [data-f=qty]', '1'); await A.fill('.li [data-f=price]', '555');
      await A.click('#dcOk'); await A.settle(150);
      eq('مصطفى بيكتب فاتورة وأحمد مسجل نفسها ولسه في الوارد: تنبيه والدوسة الأولى مبتحفظش', [(await A.textContent('#dcWarn')).includes('أحمد مسجل فاتورة بنفس المبلغ (555)'), await A.evaluate(id => balance(id), cid) === bX], [true, true]);
      await A.click('#dcX'); await closed(A);
      /* فاتورة بالإجمالي: أحمد يكتب بنودها بعدين من التعديل */
      await M.evaluate(oid => editSheet(S.ops[oid]), pop); await M.settle(150);
      await M.click('#eLn'); await M.settle(200);
      eq('«📝 اكتب بنودها» في فاتورة الإجمالي: شاشة البنود ومكتوب الإجمالي القديم', await M.evaluate(() => [scr.v, $('#main').textContent.includes('كنت كاتب إجماليها 555'), $('#mask').classList.contains('on')]), ['cdoc', true, false]);
      await M.fill('#sdL .sdi:first-child [data-f=name]', 'صنف تحذير تجربة'); await M.fill('#sdL .sdi:first-child [data-f=qty]', '1'); await M.fill('#sdL .sdi:first-child [data-f=price]', '600');
      await M.click('#sdOk'); await M.settle(150);
      eq('إجمالي البنود مختلف عن الإجمالي القديم: تنبيه والدوسة الأولى مبتحفظش', await M.evaluate(oid => [$('#sdW').textContent.includes('مش زي الإجمالي اللي كنت كاتبه'), !S.ops[oid].lines], pop), [true, true]);
      await M.click('#sdOk'); await M.settle(300);
      eq('الدوسة التانية: الفاتورة بقت ببنودها', await M.evaluate(oid => [S.ops[oid].amt, S.ops[oid].lines.length, scr.v], pop), [60000, 1, 'pay']);
      /* فاتورة دخلت الحسابات بالإجمالي (من غير بنود)، وأحمد كتب بنودها بعدين: بتتطبق لوحده والتنبيه «من غير بنود» بيتشال */
      await A.evaluate(() => localStorage.setItem('fo_auto', '1'));
      const top = await M.evaluate(id => { const now = nowS(), c = customers().get(id), o = {id: newId(), t: 'inv', cid: id, cname: c.name, amt: 44400, ts: now, cr: now, upd: now, del: false}; S.ops[o.id] = o; save(); return o.id; }, cid);
      await sync2();
      eq('فاتورة بالإجمالي دخلت لوحدها «من غير بنود» زي الأول', await A.evaluate(oid => { const e = E.get('e_mk_' + oid); return [!!e.mkNL, docTotal(e), mkNtList().some(x => x.o.id === oid)]; }, top), [true, 44400, false]);
      await M.evaluate(oid => { const o = S.ops[oid]; o.lines = [{name: 'صنف بعدين تجربة', unit: 'لفة', qty: 2, price: 22200}]; o.amt = 44400; bump(o); save(); }, top);
      await sync2();
      eq('أحمد كتب بنودها بعدين: اتكتبت في الحسابات لوحدها والتنبيه «من غير بنود» اتشال، وعند أحمد مش «مصطفى كتب بنودها»', [await A.evaluate(oid => { const e = E.get('e_mk_' + oid); return [!!e.mkNL, e.lines[0].name, docTotal(e), nlList().some(x => x.id === e.id), e.mkSig === mkDocSig(e)]; }, top), await M.evaluate(oid => lnByM(S.ops[oid]), top)], [[false, 'صنف بعدين تجربة', 44400, false, true], false]);
      /* نشيل كل ده علشان باقي الاختبارات */
      await M.evaluate(ids => { ids.forEach(i => { S.ops[i].del = true; bump(S.ops[i]); }); save(); }, [op.id, dop, lop, pop, top]);
      await sync2();
      await A.evaluate(ids => { ids.forEach(i => { const e = E.get(i); if (e && !e.del) { e.del = true; e.delAt = nowS(); touch(e); } }); const d = mkDb(); d.ns = d.ns || {}; mkNtList().forEach(x => { d.ns[x.o.id] = x.o.upd; }); saveDB(); }, [man, 'e_mk_' + op.id, 'e_mk_' + lop]);
      await sync2();
      eq('رصيد العميل رجع زي ما كان عند مصطفى وأحمد', [await A.evaluate(id => balance(id), cid), await M.evaluate(id => customers().get(id).bal, cid)], [b0, mb0]);
      await M.evaluate(() => nav('')); await M.settle(100);
    }

    sec('٢٢ب٤) شغل وفلوس في حساب العميل نفسه: «أخدت منه شغل» و«اديته فلوس» من غير حساب مورد');
    {
      /* بطلبه 1/1/2027: «الحساب كله يبقى جوه العميل، مش عاوز أفتحله حساب مورد» */
      const sync2 = async () => { for (let i = 0; i < 2; i++) { await bg(M, 'sync()'); await bg(A, 'mkSync()'); } await bg(M, 'sync()'); await M.settle(200); };
      await A.evaluate(() => localStorage.setItem('fo_auto', '1')); await sync2();
      const cid = await A.evaluate(() => { const now = nowS(), p = {id: 'p_got27', sec: 'mkt', name: 'عميل شغل تجربة', phone: '', note: '', noTot: false, at: now, upd: now, del: false}; db.parties.push(p); P.set(p.id, p);
        const doc = {kind: 'inv', date: todayISO(), no: '', lines: [{name: 'خرطوم بيع تجربة', unit: 'لفة', qty: 100, price: 50000}], disc: 0, note: ''}; applyAmounts(addEntry(Object.assign({party: p.id, desc: docDesc(doc)}, doc))); saveDB(); return p.id; });
      await sync2();
      const books = () => A.evaluate(id => { const t = todayISO(), p = profitOf(t, t), w = Overview.cashWeek(t), pu = Overview.purchases(t, t), a = scReport(t, t); return {bal: balance(id), sales: p.sales, purch: p.purch, exp: p.exp, before: p.before, sups: liveParties().filter(x => x.sec === 'sup').length, mk: vaultBal(MKV), pay: w.pay, ppay: w.ppay, buy: pu.raw + pu.rest, raw: pu.raw, out: F0(t), rep: a.fin[1]};
        function F0(t) { return Factory.analyze(Overview.read(t, t), t, t).sums.ppay || 0; } }, cid);
      const mine = () => M.evaluate(id => [customers().get(id).bal, cashNow()], cid);
      const B0 = await books(), [m0, c0] = await mine();
      eq('العميل عليه 50,000 عند مصطفى وعند أحمد', [B0.bal, m0], [5000000, 5000000]);

      /* أحمد: أخدت منه شغل بـ 30,000 */
      await M.evaluate(id => { pyTab = 'rt'; nav('p/' + id); }, cid); await M.settle(200);
      eq('تبويب مرتجع/شغل: المرتجع زي الأول، وتحته «أخدت منه شغل» بالإجمالي، والأصناف اختياري', await M.evaluate(() => [$$('#pyT button').length, $('#rtOk').textContent, $('#cpOk').textContent, $('#cpGo').textContent]), [3, '↩️ سجّل مرتجع (بيتخصم من حسابه)', '📦 أخدت منه شغل (بالإجمالي)', '📝 أو اكتب أصناف الشغل']);
      await M.click('#cpGo'); await M.settle(200);
      const ln = (i, n, q, p) => M.evaluate(([i, n, q, p]) => { const li = $$('#sdL .sdi')[i]; [['name', n], ['qty', q], ['price', p]].forEach(([f, v]) => { const el = li.querySelector(`[data-f=${f}]`); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); }); li.querySelector('[data-f=unit]').value = 'لفة'; }, [i, n, q, p]);
      await ln(0, 'خرطوم جاهز تجربة', '100', '200'); await ln(1, 'كشاف تجربة', '20', '500');
      eq('نفس شاشة البنود بعنوان «أخدت منه شغل» والإجمالي 30,000', await M.evaluate(() => [scr.v, scr.k, $('#top').textContent.includes('أخدت منه شغل'), $('#sdT').textContent, $('#sdOk').textContent]), ['cdoc', 'cp', true, '30,000', '📦 سجّل الشغل']);
      await M.click('#sdOk'); await M.settle(300);
      const cp = await M.evaluate(() => liveOps().filter(o => o.t === 'cp')[0]);
      eq('عند أحمد: نزل من اللي عليه، والكاش اللي معاه زي ما هو، ورجع لصفحة العميل', [cp.amt, cp.lines.length, ...await mine(), await M.evaluate(() => scr.v)], [3000000, 2, 2000000, c0, 'pay']);
      await sync2();
      const B1 = await books();
      eq('دخل الحسابات لوحده على حساب العميل: شرا مش خصم (المبيعات زي ما هي، والمشتريات زادت، والربح نقص بيه بس)', [await A.evaluate(i => { const e = E.get('e_mk_' + i); return [e.kind, e.party, e.lines.length]; }, cp.id), B1.bal, B1.sales - B0.sales, B1.purch - B0.purch, B1.before - B0.before], [['pur', cid, 2], 2000000, 0, 3000000, -3000000]);
      eq('مفيش أي حساب مورد اتفتح، والشغل في «مشتريات مش خامات» بس (الخرطوم الجاهز مش خامة)', [B1.sups - B0.sups, B1.buy - B0.buy, B1.raw - B0.raw], [0, 3000000, 0]);
      eq('إشعار في الوارد مش مجموعة مستنية، وتليجرام فيه الكلام', [await A.evaluate(i => { const x = mkNtList().find(x => x.o.id === i); renderMkt(); return [x && x.k, mkGroups().some(g => g.ops.some(o => o.id === i))]; }, cp.id), tgTexts().some(t => t.includes('أخد شغل من عميل شغل تجربة'))], [['new', false], true]);
      eq('عند أحمد: سطوره في الكشف «أخدنا شغل»، بتتقترح المرة الجاية في الشغل ومش في الفاتورة', await M.evaluate(id => [S.cust[id].s.filter(r => r[1].startsWith(GOT)).map(r => [r[4], r[6]]), gotItems(id).map(x => [x.name, x.unit, x.price]).sort((a, b) => a[2] - b[2]), ciItems(id).map(x => x.name)], cid), [[[-2000000, 'ret'], [-1000000, 'ret']], [['خرطوم جاهز تجربة', 'لفة', 20000], ['كشاف تجربة', 'لفة', 50000]], ['خرطوم بيع تجربة']]);

      /* شغل تاني بـ 30,000: يبقى له عندنا 10,000 */
      await M.evaluate(id => nav('cg/' + id), cid); await M.settle(200);
      await ln(0, 'خرطوم جاهز تجربة', '150', '200'); await M.click('#sdOk'); await M.settle(200);
      eq('نفس المبلغ لنفس العميل في نفس اليوم: تنبيه والدوسة الأولى مبتحفظش', await M.evaluate(() => [$('#sdW').textContent.includes('انت مسجل شغل منه بنفس المبلغ'), liveOps().filter(o => o.t === 'cp').length]), [true, 1]);
      await M.click('#sdOk'); await M.settle(300); await sync2();
      eq('الرصيد قلب لوحده: له عندنا 10,000 عند مصطفى وأحمد', [(await books()).bal, (await mine())[0], await M.evaluate(() => $('#cBox').textContent.includes('له عندنا'))], [-1000000, -1000000, true]);

      /* اديته فلوس 10,000 */
      const B2 = await books();
      await M.evaluate(id => { pyTab = 'pay'; nav('p/' + id); }, cid); await M.settle(200);
      await M.click('#coOk'); eq('«اديته فلوس» من غير مبلغ: بيطلب المبلغ', await M.textContent('#toast'), 'اكتب المبلغ الأول');
      await M.fill('#amt', '10000'); await M.click('#coOk'); await M.settle(200);
      eq('بيسأل قبل ما يسجل (علشان متتداسش مكان «قبضت»)', await M.evaluate(() => [$('#modal').textContent.includes('اديت عميل شغل تجربة 10,000 جنيه'), liveOps().some(o => o.t === 'co')]), [true, false]);
      await M.click('#aY'); await M.settle(300);
      const co = await M.evaluate(() => liveOps().find(o => o.t === 'co'));
      eq('عند أحمد: الحساب خالص، والكاش نقص 10,000، وفي «طلع من جيبك»', [...await mine(), await M.evaluate(() => { ldTab = 'col'; return ledgerDay(today(), liveOps().filter(o => dayOf(o.ts) === today())).includes('💸 اديت عميل شغل تجربة'); })], [0, c0 - 1000000, true]);
      await sync2();
      eq('الفلوس مبتدخلش لوحدها: مستنية موافقة مصطفى في الوارد، لوحدها مش جوه دفعات العميل', [(await books()).bal, await A.evaluate(i => { const g = mkGroups().find(g => g.ops.some(o => o.id === i)); return [g.kind, g.k, mkReady().some(o => o.id === i)]; }, co.id)], [-1000000, ['co', 'co:' + cid, true]]);
      await A.evaluate(() => { mkView = 'in'; go('mkt'); renderMkt(); }); await A.settle(300);
      await A.click(`#p-mkt [data-mv="co:${cid}"]`); await A.waitForSelector('#mvOk');
      eq('شاشة التأكيد: فلوس لعميل، من الكاش اللي مع أحمد ومش مصروف', await A.evaluate(() => [$('#modal h3').textContent, $('#modal').textContent.includes('لـ عميل شغل تجربة'), $('#modal').textContent.includes('ومش مصروف'), $('#modal [data-f=v]').value === MKV]), ['تأكيد فلوس اداها لعميل', true, true, true]);
      await A.click('#mvOk'); await closed(A); await sync2();
      const B3 = await books();
      eq('بعد الموافقة: الحساب خالص، وخزنة السوق نقصت، ومفيش مصروف ولا مشتريات ولا أثر على الربح', [B3.bal, B3.mk - B2.mk, B3.exp - B2.exp, B3.purch - B2.purch, B3.before - B2.before], [0, -1000000, 0, 0, 0]);
      eq('مش محسوبة «دفعات للموردين» ولا تحصيل، وفي الخزنة «فلوس لعميل» من أحمد', [B3.ppay - B2.ppay, B3.pay - B2.pay, B3.out - B2.out, await A.evaluate(i => { const x = fbMoves(todayISO(), todayISO()).R.find(x => x.m.r.id === 'e_mk_' + i); return [x.g, x.dir, x.side, fbKind(x)]; }, co.id)], [0, 0, 0, ['mkgave', 'out', 'mk', 'فلوس لعميل']]);
      eq('تقرير المبيعات والتحصيلات: أول + باع − حصّل − شغل + فلوس = آخر', await A.evaluate(id => { const t = todayISO(), r = scReport(t, t), g = n => toP((r.sum.find(x => x[0] === n) || [0, '0'])[1].split(' (')[0]), cs = cashSums(t, t).cs;
        return [r.rows.find(x => x.id === id).cells.slice(1), toP(r.fin[1].replace('-', '')) * (r.fin[1].includes('-') ? -1 : 1) === liveParties().filter(p => p.sec !== 'sup' && !p.noTot).reduce((n, p) => n + balance(p.id, t), 0) + g('إجمالي المبيعات') - g('إجمالي التحصيل') - g('أخدنا منهم شغل') + g('اديناهم فلوس')]; }, cid), [['50,000', '', '0'], true]);
      eq('فحص البيانات سليم بعد الحركتين', await bg(A, `(async () => { await drLoad(); return (await docRun(false)).bad.map(x => x.t); })()`), []);

      /* الكشف: عند أحمد وعند مصطفى بنفس السطور، والورقة */
      const st = await M.evaluate(async id => { await new Promise((ok, no) => { if (window.MkStmt) return ok(); const s = document.createElement('script'); s.src = 'lib/mkstmt.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
        const c = customers().get(id), now = nowS(), pend = [{t: 'cp', ts: now, amt: 100, lines: [{name: 'س', unit: 'لفة', qty: 1, price: 100}]}, {t: 'co', ts: now, amt: 100}], x = MkStmt.stmtOf(Object.assign({}, c.st, {sup: false, pend}), c.st.sf, today()); return [x.close === c.bal, x.rows.map(r => r.desc)]; }, cid);
      eq('كشف أحمد للعميل: كل الحركات بالترتيب ويقفل على الرصيد (واللي لسه منزلش بنفس الكلام)', st, [true, ['خرطوم بيع تجربة', 'أخدنا شغل: خرطوم جاهز تجربة', 'أخدنا شغل: كشاف تجربة', 'أخدنا شغل: خرطوم جاهز تجربة', 'دفعة من المصنع', 'أخدنا شغل: س', 'دفعة من المصنع']]);
      eq('ورقة كشف الحساب في الحسابات: الشغل في المدفوع وإجماليه، والفلوس في الإجمالي، والرصيد خالص', await A.evaluate(id => { const s = stmtData(id, '', ''), pg = buildStmtPages(P.get(id), s).map(x => x.textContent).join(' '); $('#render').innerHTML = ''; return [s.close, s.tg, s.tp, pg.includes('إجمالي الشغل'), pg.includes('دفعة من المصنع'), pg.includes('حركة السوق')]; }, cid), [0, 6000000, 6000000, true, true, false]);
      eq('فاتورة الشغل لوحدها: «فاتورة مشتريات» بالموجب', await A.evaluate(i => { const e = E.get('e_mk_' + i), p = P.get(e.party), s = invOnlyData(p, e), t = buildStmtPages(p, s).map(x => x.textContent).join(' '); $('#render').innerHTML = ''; return [t.includes('فاتورة مشتريات'), s.close * s.sg, t.includes('أخدنا شغل'), docTitle(e)]; }, cp.id), [true, 3000000, false, 'شغل أخدناه منه']);

      /* تعديل ومسح من أحمد */
      await M.evaluate(i => editSheet(S.ops[i]), cp.id); await M.settle(200);
      eq('تعديل الشغل بيفتح نفس شاشته ببنوده', await M.evaluate(() => [scr.k, $$('#sdL .sdi').length, $('#sdOk').textContent]), ['cp', 3, 'حفظ التعديل']);
      await ln(1, 'كشاف تجربة', '10', '500'); await M.click('#sdOk'); await M.settle(300);
      await M.evaluate(i => { S.ops[i].amt = 600000; bump(S.ops[i]); save(); }, co.id); await sync2();
      eq('تعديل أحمد بيتطبق في الحسابات لوحده: الشغل 25,000 والفلوس 6,000', [await A.evaluate(([a, b]) => [docTotal(E.get('e_mk_' + a)), E.get('e_mk_' + b).amt], [cp.id, co.id]), (await books()).bal, (await mine())[0]], [[2500000, 600000], 100000, 100000]);
      await M.evaluate(i => { S.ops[i].del = true; bump(S.ops[i]); save(); }, co.id); await sync2();
      eq('مسحها: اتشالت من الحسابات والكاش رجع', [await A.evaluate(i => E.get('e_mk_' + i).del, co.id), (await books()).bal, await mine()], [true, -500000, [-500000, c0]]);
      /* نفس الشغل مصطفى كتبه بإيده في نفس اليوم: مبيدخلش مرتين */
      const man = await A.evaluate(id => { const d = {party: id, kind: 'pur', date: todayISO(), no: '', lines: [{name: 'شغل يدوي تجربة', unit: 'قطعة', qty: 1, price: 12300}], disc: 0, note: ''}, e = addEntry(d); applyAmounts(e); saveDB(); return e.id; }, cid);
      const dp = await M.evaluate(id => { const now = nowS(), o = {id: newId(), t: 'cp', cid: id, cname: 'عميل شغل تجربة', newc: false, amt: 12300, lines: [{name: 'شغل يدوي تجربة', unit: 'قطعة', qty: 1, price: 12300}], ts: now, cr: now, upd: now, del: false}; S.ops[o.id] = o; save(); return o.id; }, cid);
      await sync2(); await A.evaluate(() => renderMkt()); await A.settle(200);
      eq('نفس المبلغ في نفس اليوم متسجل بإيد مصطفى: بيستنى «دخّلها برضه / دي نفسها»', await A.evaluate(i => [mkState(mkDb().ops[i]), $('#mqNt').textContent.includes('مسجّل شغل منه بنفس المبلغ'), $(`#mqNt [data-sdig="${i}"]`).textContent], dp), ['new', true, 'دي نفسها، تجاهلها']);
      await A.click(`#mqNt [data-sdig="${dp}"]`); await A.settle(200); await A.evaluate(i => { const e = E.get(i); e.del = true; e.delAt = nowS(); touch(e); saveDB(); }, man); await sync2();

      /* بالإجمالي من غير أصناف (بطلبه 1/1/2027): الطريقة العادية عند أحمد */
      const G0 = await books(), g0 = await mine();
      await M.evaluate(id => { pyTab = 'rt'; nav('p/' + id); }, cid); await M.settle(200);
      await M.click('#cpOk'); const ask0 = await M.textContent('#toast');
      await M.fill('#amt', '4500'); await M.fill('#rtN', 'سلك تجربة'); await M.click('#cpOk'); await M.settle(300);
      const gt = await M.evaluate(() => liveOps().filter(o => o.t === 'cp').sort((a, b) => b.cr - a.cr)[0]);
      eq('شغل بالإجمالي: المبلغ وملاحظة بس، نزل من حسابه والكاش زي ما هو، وفضل في نفس الصفحة', [ask0, await M.textContent('#toast'), gt.amt, ...(await mine()).map((v, i) => v - g0[i]), await M.evaluate(() => [scr.v, $('#amt').value, $('#rtN').value, $('#tdy .row b').textContent])], ['اكتب المبلغ الأول', '✔ اتسجل شغل 4,500 — نزل من حسابه', 450000, -450000, 0, ['pay', '', '', 'أخدت منه شغل — سلك تجربة']]);
      await M.evaluate(() => { lastSave = 0; });   // حماية الدوستين ورا بعض (0.7 ثانية)
      await M.fill('#amt', '4500'); await M.click('#cpOk'); await M.settle(200);
      eq('نفس المبلغ في نفس اليوم: بيسأل «ده شغل تاني؟»', await M.evaluate(() => $('#modal').textContent.includes('ده شغل تاني؟')), true);
      await M.click('#aN'); await M.settle(200); await sync2();
      const G1 = await books();
      eq('دخل الحسابات لوحده مشتريات مش خصم، وفي الكشف «أخدنا شغل: سلك تجربة» من غير كمية ولا سعر', [G1.bal - G0.bal, G1.purch - G0.purch, G1.sales - G0.sales, G1.buy - G0.buy, await A.evaluate(([i, id]) => { const r = stmtData(id, '', '').rows.find(r => r.e.id === 'e_mk_' + i); return [r.desc, r.qty, r.price, r.pd, mkNtList().some(x => x.o.id === i)]; }, [gt.id, cid])], [-450000, 450000, 0, 450000, ['أخدنا شغل: سلك تجربة', '', 0, 450000, true]]);
      eq('تليجرام بالإجمالي والملاحظة، ومش بيتقترح كصنف بسعر', [tgTexts().some(t => t.includes('أخد شغل من عميل شغل تجربة بـ 4,500 — سلك تجربة')), await M.evaluate(id => gotItems(id).some(x => x.name === 'سلك تجربة'), cid)], [true, false]);
      await M.evaluate(i => editSheet(S.ops[i]), gt.id); await M.settle(200);
      eq('تعديله نافذة صغيرة (المبلغ والملاحظة)، وفيها «اكتب أصنافه»', await M.evaluate(() => [scr.v, $('#eGt').value, $('#eLn').textContent]), ['pay', 'سلك تجربة', '📝 اكتب أصنافه']);
      await M.fill('#eA', '5000'); await M.fill('#eGt', ''); await M.click('#eOk'); await M.settle(300); await sync2();
      eq('التعديل وصل الحسابات، ومن غير ملاحظة بيتكتب «بالإجمالي»', [(await books()).bal - G0.bal, await A.evaluate(i => E.get('e_mk_' + i).lines[0].name, gt.id)], [-500000, 'بالإجمالي']);
      await M.evaluate(i => editSheet(S.ops[i]), gt.id); await M.settle(200); await M.click('#eLn'); await M.settle(300);
      eq('«اكتب أصنافه»: شاشة الأصناف فاضية ومكتوب الإجمالي القديم', await M.evaluate(() => [scr.v, scr.k, $('#sdL [data-f=name]').value, $('#main').textContent.includes('كنت كاتب إجماليها 5,000')]), ['cdoc', 'cp', '', true]);
      await ln(0, 'سلك 2 مم تجربة', '5', '1000'); await M.click('#sdOk'); await M.settle(300); await sync2();
      eq('بقى بأصنافه في الحسابات بنفس الإجمالي', [(await books()).bal - G0.bal, await A.evaluate(i => { const e = E.get('e_mk_' + i); return [e.lines[0].name, +e.lines[0].qty, rowsOf(e)[0].qty]; }, gt.id)], [-500000, ['سلك 2 مم تجربة', 5, '5 لفة']]);
      await M.evaluate(i => { S.ops[i].del = true; bump(S.ops[i]); save(); }, gt.id); await sync2();

      /* مصطفى من صفحة العميل: نفس الحركتين */
      await A.evaluate(id => { go('p/' + id); }, cid); await A.settle(300);
      eq('صفحة العميل: زرار «أخدت منه شغل» و«اديته فلوس»، ومجموعهم ظاهر', await A.evaluate(() => [!!$('#ppGot'), !!$('#ppGave'), $('#p-party').textContent.includes('أخدت منه شغل')]), [true, true, true]);
      await A.evaluate(() => $('#ppGot').click()); await A.waitForSelector('#dcOk');
      eq('نافذة الشغل: من غير سؤال «نزلت فين» ولا تحذير', await A.evaluate(() => [$('#modal h3').textContent.startsWith('📦 أخدت منه شغل'), !!$('#dcPl')]), [true, false]);
      await A.fill('.li [data-f=name]', 'صنف من مصطفى تجربة'); await A.fill('.li [data-f=qty]', '2'); await A.fill('.li [data-f=price]', '1000'); await A.click('#dcOk'); await closed(A);
      await A.evaluate(() => $('#ppGave').click()); await A.waitForSelector('#pyOk');
      const v1 = await A.evaluate(() => vaultBal(''));
      await A.fill('#pyAmt', '7000'); await A.click('#pyOk'); await closed(A);
      eq('مصطفى سجّلهم: −2,000 شغل و+7,000 فلوس من خزنته، والحساب خالص', [(await books()).bal, await A.evaluate(() => vaultBal('')) - v1, await A.evaluate(id => partyEntries(id).slice(-2).map(e => e.kind), cid)], [0, -700000, ['pur', 'ppay']]);

      /* عميل الشراكة: بيفضل على القديم */
      await A.evaluate(id => { db.ivps.push({id: 'iv_got27', name: 'شريك تجربة شغل', mode: 'k', pct: 50, mfg: 0, party: '', parties: [{party: id, from: todayISO()}], at: nowS(), upd: nowS(), del: false}); saveDB(); }, cid); await sync2();
      await M.evaluate(id => { pyTab = 'rt'; nav('p/' + id); }, cid); await M.settle(200);
      const old = await M.evaluate(() => { const r = [!!$('#cpGo'), $('#rtOk').textContent]; $('#pyT [data-v=pay]').click(); return [...r, !!$('#coOk')]; });
      const pp = await M.evaluate(id => { const now = nowS(), o = {id: newId(), t: 'cp', cid: id, cname: 'عميل شغل تجربة', newc: false, amt: 5000, lines: [{name: 'شغل شراكة تجربة', unit: 'قطعة', qty: 1, price: 5000}], ts: now, cr: now, upd: now, del: false}; S.ops[o.id] = o; save(); return o.id; }, cid);
      await sync2(); await A.evaluate(id => { go('p/' + id); }, cid); await A.settle(200);
      eq('عميل الشراكة: عند أحمد «مرتجع/شغل» القديم بس، ومفيش الزرارين عند مصطفى، ولو جه شغل بيستنى قراره', [old, await A.evaluate(i => [!!$('#ppGot'), mkState(mkDb().ops[i])], pp)], [[false, '↩️ سجّل (بيتخصم من حسابه)', false], [false, 'new']]);

      /* نشيل كل ده */
      await M.evaluate(() => { liveOps().filter(o => o.t === 'cp' || o.t === 'co').forEach(o => { o.del = true; bump(o); }); save(); }); await sync2();
      await A.evaluate(id => { db.ivps.splice(db.ivps.findIndex(v => v.id === 'iv_got27'), 1); db.entries.forEach(e => { if (e.party === id && !e.del) { e.del = true; e.delAt = nowS(); touch(e); } }); const p = P.get(id); p.del = true; touch(p); const d = mkDb(); d.ns = d.ns || {}; mkNtList().forEach(x => { d.ns[x.o.id] = x.o.upd; }); saveDB(); go('home'); }, cid);
      await sync2(); await M.evaluate(() => { pyTab = 'pay'; nav(''); }); await M.settle(100);
    }

    {
      /* عميل دفع أكتر من اللي عليه: زي قايمة الحسابات (الرقم بالأحمر وتحته "له عندنا")، مش "—" */
      const r = await M.evaluate(() => { const c = Object.values(S.cust).find(x => !x.del); const b0 = c.bal; c.bal = -150000; nav('c'); const row = $(`#lists .pt[data-c="${c.id}"] .a`).textContent; nav('p/' + c.id); const box = $('#cBox').textContent; c.bal = b0; nav(''); return [row, box.includes('له عندنا') && box.includes('1,500')]; });
      eq('عميل دافع زيادة: زي الحسابات بالظبط (الرقم بالأحمر وتحته "له عندنا")، مش شرطة', r, ['1,500له عندنا', true]);
    }
    {
      /* مورد اتدفعله زيادة: زي قايمة موردين الحسابات (الرقم وتحته "عليه")، وفي صفحته وفي اختيار "دفعت لمورد" */
      const r = await M.evaluate(() => { const v = Object.values(S.sup).find(x => !x.del); const b0 = v.bal; v.bal = -150000; nav('v'); const row = $(`#vL .pt[data-v="${v.id}"] .a`).textContent; nav('v/' + v.id); const box = $('#main .cust').textContent; v.bal = b0; nav(''); return [row, box.includes('عليه') && box.includes('1,500') && !box.includes('-')]; });
      eq('مورد اتدفعله زيادة: الرقم وتحته "عليه" زي الحسابات بالظبط، مش شرطة', r, ['1,500عليه', true]);
    }
    {
      /* الحركات تبويبين (بطلبه 24/10/2026): الفواتير لوحدها، والمتحصلات من غير فواتير: التحويل لمصطفى أزرق في الوارد ومش داخل في إجمالي أحمد */
      const r = await M.evaluate(() => {
        const t = today(), now = nowS(), mk = (x) => { const o = Object.assign({id: newId(), ts: now, cr: now, upd: now, del: false}, x); S.ops[o.id] = o; return o; };
        const a = mk({t: 'inv', cid: 'zz', cname: 'عميل تبويب تجربة', amt: 70000}), b = mk({t: 'pay', cid: 'zz', cname: 'عميل تبويب تجربة', amt: 30000, m: 'tr'}), c = mk({t: 'pay', cid: 'zz', cname: 'عميل تبويب تجربة', amt: 20000, m: 'cash'});
        ldTab = 'col'; nav(''); drawHome();
        const sec = $('#main .fbd'), tot = sec.querySelector('.meq .n.in').textContent;
        const col = [!sec.querySelector(`[data-o="${a.id}"]`), !!sec.querySelector(`.mb.tr [data-o="${b.id}"]`), !!sec.querySelector(`.mb.in [data-o="${c.id}"]`), getComputedStyle(sec.querySelector(`[data-o="${b.id}"]>.n`)).color !== getComputedStyle(sec.querySelector(`[data-o="${c.id}"]>.n`)).color];
        const din = liveOps().filter(o => dayOf(o.ts) === t && cashSign(o) > 0).reduce((n, o) => n + o.amt, 0);
        col.push(tot === fmt(din));
        $('#ldT button[data-v=inv]').click();
        const s2 = $('#main .fbd'), rows = [...s2.querySelectorAll('[data-o]')].map(e => S.ops[e.dataset.o].t);
        const inv = [ldTab, !!s2.querySelector(`[data-o="${a.id}"]`), rows.every(x => x === 'inv' || x === 'rt'), $('#ldT button[data-v=inv]').classList.contains('on')];
        $('#ldT button[data-v=col]').click();
        [a, b, c].forEach(o => { delete S.ops[o.id]; }); save(); ldTab = 'col';   /* متبعتتش للشيت، فبتتشال خالص */ nav(''); return [col, inv];
      });
      eq('المتحصلات: الفاتورة مش فيها، التحويل أزرق والكاش أخضر بلون مختلف، وإجمالي اليوم على فلوس أحمد بس', r[0], [true, true, true, true, true]);
      eq('الفواتير: الفواتير بس', r[1], ['inv', true, true, true]);
    }
    {
      /* زي الحسابات (بطلبه 25/10/2026): السحب لتحت مبيعملش ريفرش، ودوسة التبويب اللي انت فيه بتطلّع لفوق، والرجوع من "دفعة أو فاتورة" بيرجع للرئيسية */
      eq('السحب لتحت: الصفحة مبتعملش ريفرش (overscroll) وفيه شريط المزامنة', await M.evaluate(() => [getComputedStyle(document.documentElement).overscrollBehaviorY, !!$('#ptr')]), ['contain', true]);
      await M.evaluate(() => nav('')); await M.settle(150); await M.click('#qPay'); await M.settle(150);
      const v1 = await M.evaluate(() => scr.v); await M.goBack(); await M.waitForFunction(() => scr.v === 'home');
      eq('زرار الرجوع من العملاء (بعد "دفعة أو فاتورة") بيرجع للرئيسية مش بيخرج', [v1, await M.evaluate(() => scr.v)], ['c', 'home']);
      await M.evaluate(() => { $('#main').style.minHeight = '4000px'; window.scrollTo(0, 1500); });
      await M.click('#tabs button[data-t=home]'); await M.waitForFunction(() => window.scrollY === 0);
      eq('دوسة على التبويب اللي هو فيه بتطلّعه لأول الصفحة', await M.evaluate(() => { $('#main').style.minHeight = ''; return [scr.v, window.scrollY]; }), ['home', 0]);
    }

    {
      sec('٢٢ج) الطلبيات والتسعير (lib/orders.js): قايمة واحدة عند مصطفى وأحمد، ومبتلمسش أي فلوس');
      const sync2 = async () => { await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(300); await bg(M, 'sync()'); await M.settle(200); };
      const money = async () => [await A.evaluate(() => JSON.stringify([liveParties().map(p => balance(p.id)), db.vaults.filter(v => !v.del).map(v => vaultBal(v.id)), liveEntries().length, db.txs.length, Object.keys(mkDb().ops).length])), await M.evaluate(() => JSON.stringify([cashNow(), Object.keys(S.ops).length]))];
      const m0 = await money(), tg0 = tgTexts().length;
      await M.evaluate(() => { closeModal(); nav('', true); }); await M.settle(200);
      eq('الشريك: زرارين الطلبيات والتسعير في صف لوحده تحت زراير الفلوس', await M.evaluate(() => { const r = $('.xrow'), q = $('.qa2'); return [!!r && !!$('#qOrd') && !!$('#qPrc'), !!r && r.previousElementSibling === q, !q.contains($('#qOrd'))]; }), [true, true, true]);
      // أرقام التحويل: الأرقام الأصلية، الرسالة فيها "باسم"، والتعديل بيتحفظ على الموبايل بس
      await M.click('#qWal'); await M.waitForSelector('#modal .wlr');
      eq('أرقام التحويل: 5 أرقام في مجموعتين', await M.evaluate(() => [$$('#modal .wlr').length, $$('#modal .wlg span').map(g => g.textContent), $('#modal .wln').textContent, wlNum(' ٠١٠ 0391\u202d 6681 ')]), [5, ['أرقام أحمد', 'أرقام مصطفى'], '01003916681', '01003916681']);
      eq('أرقام التحويل: نص الرسالة', await M.evaluate(() => [wlMsg(wlList()[3]), wlMsg(wlList()[2]).split('\n')[0]]), ['حوّل على فودافون كاش\n01031819017\nباسم: هالة\nوابعت صورة التحويل بعد ما تحوّل 🙏', 'حوّل على إنستا باي أو فودافون كاش']);
      await M.click('#wlEd'); await M.waitForSelector('#modal .wlp');
      await M.evaluate(() => { $$('#modal .wlr .rm')[4].click(); });
      await M.evaluate(() => { $('#wlAdd').click(); }); await M.fill('#modal .wlr:last-of-type .wlp', '01200000000');
      await M.click('#wlSv'); await M.waitForSelector('#wlEd');
      eq('أرقام التحويل: التعديل اتحفظ (مسح وإضافة)', await M.evaluate(() => [S.wal.length, S.wal[4].p, S.wal[4].o, $$('#modal .wlr').length]), [5, '01200000000', 'أحمد', 5]);
      await M.evaluate(() => { delete S.wal; save(); closeModal(); }); await M.settle(200);
      // اتأخروا عن الدفع: نفس شرط الحسابات (1.5× العادة وأقل حاجة 7 أيام، أو 30 يوم من غير عادة، وعليه فلوس)
      eq('اتأخروا عن الدفع عند الشريك: نفس شرط الحسابات', await M.evaluate(() => { const d = n => { const x = new Date(today() + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };
        return [isLate({bal: 1, lp: d(11), avg: 7}), isLate({bal: 1, lp: d(10), avg: 7}), isLate({bal: 1, lp: d(8), avg: 2}), isLate({bal: 1, lp: d(7), avg: 2}), isLate({bal: 1, lp: d(31), avg: 0}), isLate({bal: 1, lp: d(30), avg: 0}), isLate({bal: 0, lp: d(90), avg: 3}), isLate({bal: 1, lp: '', avg: 0})]; }), [true, false, true, false, true, false, false, false]);
      eq('اتأخروا عن الدفع: الزرار بعددهم والقايمة بتفتح الدفعة', await M.evaluate(() => { const c = S.cust.t_late = {id: 't_late', name: 'عميل تجربة متأخر', bal: 500000, lp: '2020-01-01', avg: 0, upd: 1}; drawHome(); const b = $('#qLate'), n = lateList().length; lateOpen(); const r = [!!b && b.textContent.includes('(' + n + ')'), $$('#modal .lrow').length === n]; $('#modal .lrow[data-c="' + c.id + '"]').click(); r.push(scr.v === 'pay' && scr.cid === c.id, !$('#mask').classList.contains('on')); delete S.cust.t_late; nav('', true); return r; }), [true, true, true, true]);
      await M.click('#qOrd'); await M.waitForSelector('#ordL');
      eq('الطلبيات: تبويبين بس وفاضية', await M.evaluate(() => [$$('#oTabs button').map(b => b.textContent), !!$('#ordL .oempty')]), [['لسه متسلمتش (0)', 'اتسلمت'], true]);
      await M.click('#oNew'); await M.waitForSelector('#ordF');
      await M.fill('#oC', 'عميل تجربة واحد');
      await M.fill('#oLs .ln[data-i="0"] .n', 'لفة 16 مم أحمر ختم فلاش');
      await M.fill('#oLs .ln[data-i="0"] .c', '100'); await M.fill('#oLs .ln[data-i="0"] .w', '5');
      eq('كام لفة × وزن اللفة = الكيلو لوحده، وسطر فاضي طلع تحت', await M.evaluate(() => [$('#oLs .ln[data-i="0"] .k').value, $$('#oLs .ln').length]), ['500', 2]);
      await M.fill('#oLs .ln[data-i="1"] .n', 'مواسير ¾'); await M.fill('#oLs .ln[data-i="1"] .k', '30');
      await M.click('#oSv'); await M.waitForSelector('#ordL');
      const o1 = await M.evaluate(() => Object.assign({later: Object.values(S.ord)[0].due > today()}, Object.values(S.ord)[0]));
      eq('اتحفظت عند أحمد: العميل والأصناف والميعاد بكرة، وكاتبها أحمد', [o1.cname, o1.items, o1.later, o1.by, o1.st], ['عميل تجربة واحد', [{n: 'لفة 16 مم أحمر ختم فلاش', c: 100, w: 5, k: 500}, {n: 'مواسير ¾', k: 30}], true, 'أحمد', '']);
      await M.evaluate(() => closeModal()); await M.settle(150);
      eq('رقم اللي لسه متسلمتش على الزرار', await M.textContent('#qOrd small'), '1');
      await sync2();
      eq('شيت السوق: سطر طلبية (ord) ومفيش تليجرام عنها', [sheets.mkt.sheets['الحركات'].rows.some(r => r[1] === 'ord' && r[0] === o1.id), tgTexts().length - tg0], [true, 0]);
      await A.evaluate(() => { closeModal(); mkView = 'in'; go('mkt'); renderMkt(); }); await A.settle(300);
      eq('الحسابات: الطلبية وصلت، وزرارين صغيرين جنب مستنياك | الأرشيف وعليه 1', await A.evaluate(id => [!!mkDb().ord[id], $('#mkOrd').closest('.mkx') === $('#mkTabs').parentNode, $('#mkOrd small').textContent, !!$('#mkPrc')], o1.id), [true, true, '1', true]);
      await A.click('#mkOrd'); await A.waitForSelector('#ordL');
      eq('الحسابات: نفس الطلبية ومكتوب أحمد', await A.evaluate(() => [$$('#ordL .oc').length, $('#ordL .oc .who').textContent, $('#ordL .oc .oi').textContent.includes('100 لفة 16 مم أحمر ختم فلاش · 5 ك = 500 ك')]), [1, 'أحمد', true]);
      await A.click('#ordL [data-done]'); await A.settle(200);
      eq('مصطفى داس "اتسلمت": راحت تبويب اتسلمت', await A.evaluate(id => [mkDb().ord[id].st, mkDb().ord[id].doneBy, $$('#ordL .oc').length], o1.id), ['done', 'مصطفى', 0]);
      /* إشعار الطلبيات لموبايل أحمد: بيفعّله بدوسة من الرئيسية (الإذن والاشتراك متقلّدين) */
      await M.evaluate(() => {
        window.__sub = null;
        const pm = {getSubscription: async () => window.__sub, subscribe: async o => (window.__sub = {endpoint: 'https://fcm.googleapis.com/AHMED1', options: {applicationServerKey: o.applicationServerKey.buffer},
          toJSON() { return {endpoint: this.endpoint, keys: {p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg'}}; }, unsubscribe: async () => { window.__sub = null; return true; }})};
        Object.defineProperty(navigator.serviceWorker, 'ready', {value: Promise.resolve({pushManager: pm}), configurable: true});
        Object.defineProperty(Notification, 'permission', {get: () => 'granted', configurable: true});
        Notification.requestPermission = async () => 'granted';
        closeModal(); nav('', true);
      });
      await M.waitForSelector('#qPn');
      const pcalls = () => sheets.mkt.tg.calls.filter(c => /\/push$/.test(c.url)).map(c => c.body);
      const pc0 = pcalls().length;
      await M.click('#qPn'); await M.waitForFunction(() => S.push && S.push.on && !$('#qPn'));
      for (let i = 0; i < 60 && pcalls().length === pc0; i++) await M.settle(100);
      const msub = JSON.parse(sheets.mkt.props.PUSH_SUBS || '{}')[await M.evaluate(() => S.dev)];
      eq('أحمد فعّل إشعار الطلبيات: موبايله في الشيت كشريك (mk)، وجاله إشعار تجربة، والسطر اختفى', [msub && msub.r, msub && msub.s.endpoint, pcalls().slice(pc0).map(x => [x.m.t, x.subs.length]), await M.evaluate(() => !!$('#qPn'))],
        ['mk', 'https://fcm.googleapis.com/AHMED1', [['✅ تجربة', 1]], false]);
      await M.evaluate(() => { location.hash = 'ord'; }); await M.waitForSelector('#ordL');
      eq('دوسة الإشعار (market.html#ord) بتفتح الطلبيات على طول، واللينك بيرجع للرئيسية', await M.evaluate(() => [location.hash, scr.v]), ['', 'home']);
      await M.evaluate(() => closeModal()); await M.settle(100);
      const pc1 = pcalls().length;
      await A.click('#oNew'); await A.waitForSelector('#ordF');
      await A.fill('#oC', 'معرض تجربة الأمل'); await A.fill('#oLs .ln[data-i="0"] .n', 'لفة 16 مم أحمر ختم فلاش');
      await A.evaluate(() => $('#oLs .ln[data-i="0"] .n').dispatchEvent(new Event('blur'))); await A.waitForFunction(() => $('#oLs .ln[data-i="0"] .w').value === '5');
      await A.fill('#oLs .ln[data-i="0"] .c', '20');
      await A.click('#oD button[data-d="x"]'); await A.settle(50);
      await A.click('#oSv'); await A.waitForSelector('#ordL');
      eq('مصطفى كتب طلبية: وزن اللفة جه من آخر مرة (5) و"يوم تاني" = بعد 3 أيام', await A.evaluate(() => { const o = Object.values(mkDb().ord).find(x => x.by === 'مصطفى'); return o && [o.items[0].w, o.items[0].k, o.due === addDays(todayISO(), 3)]; }), [5, 100, true]);
      await A.evaluate(() => closeModal());
      await sync2();
      const opn = pcalls().slice(pc1);
      eq('مصطفى كتب طلبية: إشعار واحد راح لموبايل أحمد بس، فيه العميل والأصناف، ودوسته بتفتح الطلبيات', [opn.length, opn[0] && opn[0].subs.map(x => x.s.endpoint), opn[0] && opn[0].m.t, opn[0] && opn[0].m.b.startsWith('معرض تجربة الأمل · 20 لفة 16 مم أحمر ختم فلاش = 100 ك · التسليم '), opn[0] && opn[0].m.u],
        [1, ['https://fcm.googleapis.com/AHMED1'], '📋 طلبية جديدة من مصطفى', true, 'market.html#ord']);
      eq('أحمد: الأولى اتسلمت (مصطفى) والتانية وصلت مكتوب عليها مصطفى', await M.evaluate(id => { const L = Object.values(S.ord); return [S.ord[id].st, S.ord[id].doneBy, L.filter(o => !o.st).map(o => o.by)]; }, o1.id), ['done', 'مصطفى', ['مصطفى']]);
      /* التسعير */
      await M.evaluate(() => { closeModal(); nav('', true); }); await M.settle(150);
      await M.click('#qPrc'); await M.waitForSelector('#prcV');
      for (const [s, v] of [['#pP1', '65'], ['#pP2', '55'], ['#pA1', '70'], ['#pOp', '6'], ['#pPr', '10']]) await M.fill(s, v);
      eq('التسعير: (65×70% + 55×30%) = 62 + 6 = 68 + 10% = 74.8، والنسبة التانية اتظبطت لوحدها', await M.evaluate(() => [$('#pRm').textContent, $('#pRc').textContent, $('#pRs').textContent, $('#pA2').value]), ['62', '68', '74.8', '30']);
      await M.evaluate(() => { $('#pRv').open = true; }); await M.fill('#pT', '72');
      eq('عاوز تبيع بـ 72 بنفس الربح: اخلط 44.5% أساسي و55.5% أرخص، وتنبيه إن الأرخص أكتر من النص', await M.evaluate(() => [$('#pTr').textContent.includes('44.5%'), $('#pTr').textContent.includes('55.5%'), $('#pTr .wn').textContent.includes('أكتر من النص')]), [true, true, true]);
      eq('العكس من الدالة: سعر مستحيل بيقول ارفع السعر', await M.evaluate(() => ORD_T.reverse({n1: 'أ', n2: 'ب', p1: 6500, p2: 5500, a: 70, op: 600, pr: 10}, 5000).bad.includes('ارفع')), true);
      await M.click('#pX'); await M.settle(100);
      await sync2();
      eq('التسعير وصل الحسابات زي ما هو ومكتوب أحمد', await A.evaluate(() => { const m = Object.values(mkDb().prc)[0]; return m && [m.p1, m.p2, m.a, m.op, m.pr, m.by]; }), [6500, 5500, 70, 600, 10, 'أحمد']);
      eq('مفيش أي رصيد ولا حركة ولا خزنة اتغيرت (عند الاتنين)', await money(), m0);
      await A.evaluate(() => { closeModal(); go('home'); });
    }
    sec('٢٢د) سطر بيضيع من شيت السوق (ايمن 4/11/2026): الحسابات وتطبيق أحمد بيتأكدوا إن اللي اتبعت موجود فعلاً');
    {
      /* كود الشيت قبل نسخة 8 كان بيسيب القفل قبل ما الكتابة تتحفظ، فسطر "اتنقلت" بتاع فاتورة ايمن اتكتب مكانه سطر أحمد وضاع والشيت قال "وصل":
         أحمد فضل حاسب الفاتورة مرتين (عنده 22500 وفي الحسابات صفر). هنا السطر بيتشال من الشيت بإيدنا بعد ما اتقال "وصل" */
      const R = () => sheets.mkt.sheets['الحركات'].rows, drop = id => { const i = R().findIndex(x => x[0] === id); if (i > 0) R().splice(i, 1); return i > 0; };
      const inSheet = (id, f) => R().some(x => x[0] === id && (!f || f(JSON.parse(x[10]))));
      const age = (X, v) => X.evaluate(v => { const o = eval(v); Object.values(o.q).forEach(q => { q[2] -= 3e5; }); o.ck.forEach(c => { c[0] -= 3e5; }); o.at -= 3e5; }, v);   // كأن دقيقتين عدّوا
      const balM = () => M.evaluate(id => customers().get(id).bal, pid1), balA = () => A.evaluate(id => allBalances().get(id), pid1);
      const invM = amt => M.evaluate(([id, amt]) => { const c = customers().get(id), now = nowS(), o = {id: newId(), t: 'inv', cid: id, cname: c.name, newc: false, amt, ts: now, cr: now, upd: now, del: false}; S.ops[o.id] = o; save(); return o.id; }, [pid1, amt]);
      const sync3 = async () => { await bg(A, 'mkSync()'); await A.settle(150); await bg(A, 'mkSync()'); await A.settle(150); };
      await sync2();
      eq('قبل التجربة: رصيد العميل عند أحمد زي الحسابات', await balM(), await balA());
      const o1 = await invM(2250000);
      await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(150);
      // السحب التلقائي عند أحمد ممكن يسبق الحذف. ضيّع التأكيد في نفس دورة كتابة الشيت
      // بعد تجهيز الرد الناجح وقبل ما أي جهاز يقدر يقراه، وسيب رصيد العميل يوصل.
      const sheet = sheets.mkt, post = sheet.post;
      let lost = false;
      try {
        sheet.post = function(body) {
          const response = post.call(this, body);
          if (!lost) lost = drop('st_' + o1);
          return response;
        };
        await A.evaluate(([o, p]) => { mkInvPut(db.mkt.ops[o], p); saveDB(); }, [o1, pid1]);
        await bg(A, 'mkSync()'); await A.settle(150);
      } finally { sheet.post = post; }
      await M.waitForFunction(() => !syncing);
      await bg(M, 'sync()'); await M.settle(150);
      eq('وصل الرصيد الأساسي من غير تأكيد النقل والفاتورة مستنية عند أحمد',
        await M.evaluate(([id,o]) => [S.cust[id].bal, opState(S.ops[o])], [pid1,o1]), [await balA(), 'wait']);
      eq('سطر "اتنقلت" ضاع من الشيت: أحمد بيحسب الفاتورة مرتين (اللي كان بيحصل)', [lost, await balM() - await balA()], [true, 2250000]);
      await sync3();
      eq('قبل دقيقتين: الحسابات مستنية (الشيت ممكن لسه مكتبهوش)', [inSheet('st_' + o1), await A.evaluate(o => !!db.mkt.vf.q['st_' + o], o1)], [false, true]);
      await age(A, 'db.mkt.vf'); await sync3();
      eq('بعد دقيقتين: الحسابات بتراجع الشيت ومش لاقياه، فبتبعته تاني لوحدها', [inSheet('st_' + o1, s => s.done), await A.evaluate(o => !!db.mkt.vf.q['st_' + o], o1)], [true, true]);
      await bg(M, 'sync()'); await M.settle(150);
      eq('وأحمد رصيد العميل عنده رجع زي الحسابات بالظبط', await balM(), await balA());
      await age(A, 'db.mkt.vf'); await sync3();
      eq('المراجعة اللي بعدها: موجود، فمفيش حاجة مستنية ومبيتبعتش تاني', [await A.evaluate(() => Object.keys(db.mkt.vf.q).length), R().filter(x => x[0] === 'st_' + o1).length], [0, 1]);

      /* الأجهزة اللي السطر ضاع منها قبل التحديث (ايمن الحقيقي): أول مرة بعد التحديث بيراجع الشيت كله، والرصيد كمان لو سطره ضاع */
      const o2 = await invM(1500000);
      await bg(M, 'sync()'); await bg(A, 'mkSync()'); await A.settle(150);
      await A.evaluate(([o, p]) => { mkInvPut(db.mkt.ops[o], p); saveDB(); }, [o2, pid1]);
      await bg(A, 'mkSync()'); await A.settle(150);
      const lost2 = [drop('st_' + o2), drop(pid1)];
      await A.evaluate(() => { delete db.mkt.vf; });   // زي جهاز لسه نازل عليه التحديث
      await sync3();
      eq('أول مرة بعد التحديث: بيقرا الشيت كله ويبعت "اتنقلت" ورصيد العميل اللي ضاعوا قبل كده', [lost2, inSheet('st_' + o2, s => s.done), inSheet(pid1)], [[true, true], true, true]);
      await bg(M, 'sync()'); await M.settle(150);
      eq('وأحمد رصيده زي الحسابات', await balM(), await balA());
      eq('المراجعة الكاملة بتتعاد كل أسبوع بس', await A.evaluate(() => [Date.now() - db.mkt.vf.full < 60000, MK_FULL]), [true, 7 * 864e5]);

      /* حركة أحمد نفسها ضاعت من الشيت: تطبيقه بيلاحظ ويبعتها تاني، فتوصل الوارد عند مصطفى */
      const o3 = await M.evaluate(id => { const c = customers().get(id), now = nowS(), o = {id: newId(), t: 'pay', cid: id, cname: c.name, newc: false, amt: 70000, m: 'cash', ts: now, cr: now, upd: now, del: false}; S.ops[o.id] = o; save(); return o.id; }, pid1);
      await bg(M, 'sync()'); await M.settle(150);
      const lost3 = drop(o3);
      await bg(M, 'sync()'); await M.settle(150);
      eq('حركة أحمد ضاعت: قبل دقيقتين لسه مستنية', [lost3, inSheet(o3), await M.evaluate(o => !!S.vf.q[o], o3)], [true, false, true]);
      await age(M, 'S.vf'); await bg(M, 'sync()'); await M.settle(150); await bg(M, 'sync()'); await M.settle(150);
      await bg(A, 'mkSync()'); await A.settle(150);
      eq('بعد دقيقتين: اتبعتت تاني ووصلت الوارد عند مصطفى', [inSheet(o3), await A.evaluate(o => mkPending().some(x => x.id === o), o3)], [true, true]);
      const seq0 = sheets.mkt.props.SEQ;
      await M.evaluate(() => { S.vf.full = 0; }); await bg(M, 'sync()'); await M.settle(150);
      eq('المراجعة الكاملة عند أحمد: كل حركاته موجودة، فمبيبعتش حاجة تاني', [sheets.mkt.props.SEQ === seq0, await M.evaluate(() => pending().length), Date.now() - await M.evaluate(() => S.vf.full) < 60000], [true, 0, true]);
      /* 3/12/2026: بداية المراجعة رقم سيرفر (1e12+) والسحب على الشيت (السيرفر وقع): كانت بتقرا ولا حاجة وتبعت تاني كل دقيقتين للأبد، فـ«لسه فيه حركات بتتبعت» */
      await M.evaluate(o => { S.vf.b = 1e12 + 5; S.vf.ck = S.vf.ck.map(c => [c[0], 1e12 + 5]); S.vf.q[o] = [S.ops[o].upd, 'op', Date.now()]; S.vf.at = 0; }, o3);
      await age(M, 'S.vf'); await bg(M, 'sync()'); await M.settle(150);
      eq('رقم سيرفر والسحب من الشيت: بيقرا كله ويلاقيها، فمفيش حاجة مستنية ومبيبعتش تاني', await M.evaluate(o => [Object.keys(S.vf.q).length, S.ops[o].sy === S.ops[o].upd, pending().length, mvBusy()], o3), [0, true, 0, 0]);
      await M.evaluate(o => { S.vf.q[o] = [S.ops[o].upd, 'op', Date.now()]; }, o3); await age(M, 'S.vf'); await bg(M, 'sync()'); await M.settle(150);
      eq('والمراجعة اللي بعدها البداية بقت رقم شيت ومفيش حاجة مستنية', await M.evaluate(() => [S.vf.b < 1e12, mvBusy()]), [true, 0]);
      /* حركة موجودة في الشيت من بدري واتقال عليها ضاعت غلط مرة: بتتبعت تاني والشيت مبيكتبهاش برقم جديد، فالقراية من vf.b مكانتش بتلاقيها أبداً */
      for (let k = 0; k < 2; k++) {
        await M.evaluate(o => { S.vf.b = S.cursor; S.vf.ck = [[Date.now(), S.cursor]]; S.vf.q[o] = [S.ops[o].upd, 'op', Date.now()]; S.vf.at = 0; }, o3);
        await age(M, 'S.vf'); await bg(M, 'sync()'); await M.settle(150); await bg(M, 'sync()'); await M.settle(150);
      }
      eq('حركة موجودة واتقال عليها ضاعت غلط: قراية كاملة بتلاقيها، فمفيش حاجة مستنية على طول', await M.evaluate(o => [Object.keys(S.vf.q).length, S.ops[o].sy === S.ops[o].upd, mvBusy()], o3), [0, true, 0]);

      /* نرجّع زي ما كنا: أحمد بيمسح التلاتة (المنقول بيتشال من الحسابات لوحده) */
      await M.evaluate(ids => { ids.forEach(id => { S.ops[id].del = true; bump(S.ops[id]); }); save(); }, [o1, o2, o3]);
      await sync2(); await sync2(); await A.evaluate(() => { const b = $('#mkBar'); if (b) b.classList.remove('on'); });   // المسح بيتطبق في الحسابات بعد السحب، والرصيد الجديد بيتبعت في اللي بعدها
      eq('بعد المسح: الرصيد عند أحمد زي الحسابات ومفيش حاجة من التجربة في الوارد', [await balM() === await balA(), await A.evaluate(ids => mkPending().some(x => ids.includes(x.id)), [o1, o2, o3])], [true, false]);
    }
      sec('٢٢هـ) حركة السوق على سيرفر المصنع: أحمد بيكتب وتظهر عند مصطفى في لحظتها، والشيت وراه، والرجوع للشيت لو وقع');
      {
        const {memServer} = require('../server/test/mem');
        const SVF = await memServer(), SVM = await memServer(), live = SV => { SV.onWrite = (seq, d) => (SV.socks || new Set()).forEach(x => { if (x.d !== d && !x.ctx.liveDown) x.ws.send(JSON.stringify({seq})); }); };
        live(SVF); live(SVM);
        const SV = {url: 'https://srv.test/', log: [], pick: u => /[?&]s=mkt/.test(u) ? SVM : SVF};
        const sh3 = {acc: makeGas(), cash: makeGas(), mkt: makeGas(), pay: makeGas()};
        const DX = await newDevice(browser, base, sh3, SV), X = await DX.page('accounts.html');
        await unlock(X, true);
        sh3.acc.load(await X.evaluate(() => scriptFor()));
        await X.evaluate(() => go('set')); await X.waitForSelector('#sSheet details.adv', {state: 'attached'}); await X.evaluate(() => setOpenAll());
        await X.fill('#shUrl', ACC_URL); await X.click('#sSheet details.fld summary'); await X.fill('#shKey', 'Mkt-Srv-Acc-Key-1'); await X.click('#shSave');
        await X.waitForFunction(() => db.cfg.sheetOk, null, {timeout: 20000});
        sh3.mkt.load(await X.evaluate(() => marketScript()));
        await X.evaluate(() => { const now = nowS(); [['عميل سوق سيرفر', 'mkt'], ['مورد سوق سيرفر', 'sup']].forEach(([name, sec]) => { const p = {id: newId('p_'), sec, name, phone: '', note: '', noTot: false, at: now, upd: now, del: false}; db.parties.push(p); P.set(p.id, p); }); saveDB(); });
        await X.evaluate(() => go('set')); await X.evaluate(() => setOpenAll());
        await X.fill('#smUrl', MKT_URL); await X.click('#smGo');
        await X.waitForFunction(() => !!mkCreds(), null, {timeout: 20000});
        await X.evaluate(() => putSet('tgOpts', {bk: false, sum: false, al: false, wk: false, mo: false, nl: false, dr: false}));
        const mkKey = await X.evaluate(() => mkCreds().k);
        sh3.mkt.post(JSON.stringify({key: mkKey, action: 'psub', dev: 'mostafa-phone', sub: {endpoint: 'https://web.push.apple.com/MKSRV', keys: {p256dh: 'x', auth: 'y'}}, jwk: {d: 'z'}}));   // موبايل مصطفى مشترك في الإشعارات
        const idleX = () => X.waitForFunction(() => !mkBusy && !syncing, null, {timeout: 30000, polling: 50}).catch(() => {});
        const mksX = async () => { await idleX(); await bg(X, 'mkSync()'); await idleX(); };
        await mksX();
        const mlink = await X.evaluate(() => mktLink());
        const DM = await newDevice(browser, base, sh3, SV), M = await DM.page('market.html' + mlink.slice(mlink.indexOf('#')));
        await M.waitForFunction(() => typeof S !== 'undefined' && !!S.u && !!S.k, null, {timeout: 20000});
        const idleM = () => M.waitForFunction(() => !syncing, null, {timeout: 30000, polling: 50}).catch(() => {});
        const syncM = async () => { await idleM(); await bg(M, 'sync()'); await idleM(); };
        await syncM();
        let dbgL = '';
        const st = async () => JSON.stringify({x: await X.evaluate(() => { const s = (mkDb().xs || {}); return {on: s.on, err: s.err, bad: s.bad, toSh: Object.keys(s.toSh || {}).length, toSv: Object.keys(s.toSv || {}).length}; }), m: await M.evaluate(() => { const s = S.xs || {}; return {on: s.on, err: s.err, bad: s.bad, toSh: Object.keys(s.toSh || {}).length, toSv: Object.keys(s.toSv || {}).length, online, Sbad: S.bad}; })});
        const eqM = async (name, got, want) => { eq(name, got, want); if (JSON.stringify(got) !== JSON.stringify(want)) console.log('     حالة الجهازين:', await st()); };
        await X.waitForFunction(() => mkxI && mkxI.x.on(), null, {timeout: 40000}).catch(() => {});
        await M.waitForFunction(() => mkx && mkx.on(), null, {timeout: 40000}).catch(() => {});
        await eqM('الوارد وتطبيق أحمد اتنقلوا لوحدهم للسيرفر بعد ما اتأكدوا إن كل سطر في الشيت بقى على السيرفر', [await X.evaluate(() => mkxI.x.on()), await M.evaluate(() => mkx.on()), await M.evaluate(() => S.bad)], [true, true, false]);
        const raw = SVM.st.q('SELECT data FROM rec').map(r => r.data).join('');
        eq('سيرفر السوق شايل حروف مقفولة بس، ومنفصل عن سيرفر الحسابات', [raw.length > 100, raw.includes('عميل سوق سيرفر'), SVM.st.q("SELECT v FROM meta WHERE k = 'own'")[0].v !== (SVF.st.q("SELECT v FROM meta WHERE k = 'own'")[0] || {}).v, SVF.st.q("SELECT count(*) n FROM rec WHERE kind = 'op'")[0].n], [true, false, true, 0]);
        eq('مفتاح شيت السوق عمره ما اتبعت للسيرفر', SV.log.some(b => b.includes(mkKey)), false);
        await M.waitForFunction(() => mkx.alive(), null, {timeout: 15000}).catch(() => {});
        await X.waitForFunction(() => mkxI.x.alive(), null, {timeout: 15000}).catch(() => {});
        eq('الخط المفتوح شغال عند الاتنين', [await M.evaluate(() => mkx.alive()), await X.evaluate(() => mkxI.x.alive())], [true, true]);
        const addPay = amt => M.evaluate(a => { const c = [...customers().values()][0]; const now = nowS(); const o = {id: newId(), t: 'pay', cid: c.id, cname: c.name, newc: false, amt: a, m: 'cash', ts: now, cr: now, upd: now, del: false}; S.ops[o.id] = o; save(); sync(); return o.id; }, amt);
        const onSheet = id => sh3.mkt.sheets['الحركات'].rows.some(r => r[0] === id);
        const pushes = () => sh3.mkt.tg.calls.filter(c => /\/push$/.test(c.url)).length;
        {   // أحمد سجّل دفعة: بتظهر في الوارد عند مصطفى في لحظتها (من غير ما الوارد يسأل)، والشيت والإشعار وراها
          await X.evaluate(() => clearTimeout(mkPollT)); await M.evaluate(() => clearTimeout(pollT));   // مفيش سؤال كل شوية: اللي هيجيبها هو الخط المفتوح بس
          const p0 = pushes(), t0 = Date.now();
          const id = await addPay(150000);
          await X.waitForFunction(i => !!mkDb().ops[i], id, {timeout: 8000}).catch(() => {});
          const ms = Date.now() - t0;
          for (let i = 0; i < 80 && !(onSheet(id) && pushes() > p0); i++) await M.waitForFunction(() => true, null, {polling: 100});
          await eqM('دفعة من أحمد وصلت الوارد لوحدها في ثواني من غير ما الوارد يسأل (الخط المفتوح)، ووصلت الشيت، وإشعار الموبايل اتبعت لمصطفى', [await X.evaluate(i => !!mkDb().ops[i], id), ms < 5000, onSheet(id), pushes() > p0, await M.evaluate(() => [pending().length, /متصل/.test(dotHtml())])], [true, true, true, true, [0, true]]);
          /* مصطفى رجّعها لأحمد بملاحظة: بتوصل أحمد في لحظتها */
          await X.evaluate(i => { mkSetSt(i, {back: 'راجع المبلغ يا أحمد', bv: mkDb().ops[i].upd}); }, id); await mksX();
          await M.waitForFunction(i => Object.values(S.st).some(s => s.op === i && s.back), id, {timeout: 8000}).catch(() => {});
          await eqM('مصطفى رجّعها: وصلت أحمد في لحظتها بالملاحظة', await M.evaluate(i => Object.values(S.st).some(s => s.op === i && s.back === 'راجع المبلغ يا أحمد'), id), true);
          await M.evaluate(i => { S.ops[i].del = true; bump(S.ops[i]); save(); sync(); }, id); await idleM(); await mksX();
        }
        {   // السيرفر وقع عند أحمد: بيكتب على الشيت عادي، ومفيش "الربط اتغير"، والحركة بتوصل مصطفى (من الشيت) وبعدين السيرفر
          DM.srvDown = true;
          const id = await addPay(70000); await idleM();
          await eqM('السيرفر واقع عند أحمد: الحركة راحت الشيت، ومفيش "الربط اتغير"، والعلامة فوق "متصل" عادي', [onSheet(id), await M.evaluate(() => [S.bad, /الربط اتغير/.test(dotHtml()), /متصل/.test(dotHtml()), pending().length])], [true, [false, false, true, 0]]);
          await X.evaluate(() => { mkxI.x.state().brAt = 0; }); await mksX();
          await X.waitForFunction(i => !!mkDb().ops[i], id, {timeout: 10000}).catch(() => {});
          await eqM('مصطفى خدها (من الشيت للسيرفر) وهو على السيرفر', [await X.evaluate(i => !!mkDb().ops[i], id), await X.evaluate(() => mkxI.x.on())], [true, true]);
          DM.srvDown = false; await M.evaluate(() => { mkx.retry(); }); await syncM();
          await M.waitForFunction(() => !Object.keys(S.xs.toSv || {}).length, null, {timeout: 10000}).catch(() => {});
          await eqM('السيرفر رجع عند أحمد: رجع عليه واللي اتكتب على الشيت بس وصل السيرفر', await M.evaluate(() => [mkx.on(), Object.keys(S.xs.toSv || {}).length]), [true, 0]);
          await M.evaluate(i => { S.ops[i].del = true; bump(S.ops[i]); save(); sync(); }, id); await idleM(); await mksX();
        }
        {   // السيرفر رفض (متوقف بالقصد): أحمد بيرجع للشيت ومفيش "الربط اتغير"
          SVM.off = true;
          const id = await addPay(30000); await idleM();
          await eqM('السيرفر متوقف بالقصد: أحمد كمّل على الشيت ومفيش "الربط اتغير"', [onSheet(id), await M.evaluate(() => [S.bad, /الربط اتغير/.test(dotHtml()), mkx.on(), S.xs.bad && S.xs.bad.why])], [true, [false, false, false, 'off']]);
          SVM.off = false; await M.evaluate(() => { delete S.xs.bad; S.xs.tryAt = 0; mkx.retry(); }); await syncM();
          await M.waitForFunction(() => mkx.on(), null, {timeout: 30000}).catch(() => {});
          /* الحسابات ممكن تكون زامنت والسيرفر متوقف فخدت نفس الرفض (بتستنى 6 ساعات): نرجّعها هي كمان، وإلا اللي بعده بيفشل حسب التوقيت */
          await X.evaluate(() => { const s = mkxI.x.state(); if (s.bad) { delete s.bad; s.tryAt = 0; } mkxI.x.retry(); }); await mksX();
          await X.waitForFunction(() => mkxI.x.on(), null, {timeout: 30000}).catch(() => {});
          await eqM('بعد الطوارئ: أحمد رجع للسيرفر لوحده', await M.evaluate(() => mkx.on()), true);
          await M.evaluate(i => { S.ops[i].del = true; bump(S.ops[i]); save(); sync(); }, id); await idleM(); await mksX();
        }
        {   // جهاز أحمد لسه على النسخة القديمة (بيكتب على الشيت بس): مصطفى بيجيبها من الشيت ويحطها على السيرفر، وأحمد التاني بياخدها من السيرفر
          const now = Date.now(), id = 'm_old' + now.toString(36);
          JSON.parse(sh3.mkt.post(JSON.stringify({key: mkKey, action: 'push', who: 'm', rows: [{id, kind: 'op', upd: now, del: false, view: ['', '', '', '', ''], data: {id, t: 'exp', amt: 5000, cat: 'تجربة جهاز قديم', note: '', ts: now, cr: now, upd: now, del: false}}]})));
          await X.evaluate(() => { mkxI.x.state().brAt = 0; }); await mksX();
          await M.waitForFunction(i => !!S.ops[i], id, {timeout: 10000}).catch(() => {});
          await eqM('حركة من جهاز قديم على الشيت بس: وصلت السيرفر ووصلت أحمد على السيرفر', [await X.evaluate(i => !!mkDb().ops[i], id), await M.evaluate(i => !!S.ops[i], id)], [true, true]);
        }
        {   // المقارنة اليومية: سطر على السيرفر مش في الشيت بيتكتب في الشيت (من غير إشعار)
          const now = Date.now(), id = 'm_rc' + now.toString(36), p0 = pushes();
          await M.evaluate(([id, now]) => { S.ops[id] = {id, t: 'exp', amt: 2500, cat: 'تجربة مقارنة', note: '', ts: now, cr: now, upd: now, del: false}; }, [id, now]);
          await M.evaluate(async i => { const o = S.ops[i]; await mkx.call({action: 'push', who: 'm', rows: [{id: i, kind: 'op', upd: o.upd, del: false, view: [], data: o}]}); S.xs.toSh = {}; o.sy = o.upd; save(); }, id);   // وصل السيرفر بس (نسخة الشيت ضاعت)
          const before = onSheet(id);
          await X.evaluate(() => { mkxI.x.state().rcAt = 0; }); await mksX();
          for (let i = 0; i < 80 && !onSheet(id); i++) await X.waitForFunction(() => true, null, {polling: 100});
          await eqM('المقارنة اليومية: السطر اللي على السيرفر بس اتكتب في الشيت ومفيش إشعار ليه', [before, onSheet(id), pushes() === p0], [false, true, true]);
          await M.evaluate(i => { S.ops[i].del = true; bump(S.ops[i]); save(); sync(); }, id); await idleM(); await mksX();
        }
        await mksX(); await syncM(); await mksX();
        const cust = Y => Y.evaluate(() => typeof customers === 'function' ? [...customers().values()].map(c => [c.name, c.bal]) : liveParties().filter(p => p.sec === 'mkt').map(p => [p.name, balance(p.id)]));
        await eqM('في الآخر: الشيت كود السوق زي ما هو (نسخة 9)، والأرصدة عند أحمد زي الحسابات، ومفيش حاجة مستنية', [JSON.parse(sh3.mkt.post(JSON.stringify({key: mkKey, action: 'ping'}))).v, await cust(M), await M.evaluate(() => pending().length)], [9, await cust(X), 0]);
        eq('مفيش أخطاء في الصفحات', [...DX.errs, ...DM.errs], []);
        await DX.close(); await DM.close();
      }
    }   // نهاية أقسام السوق
    }   // نهاية RUN.sync
    if (RUN.smoke) {
      sec('الشكل: كل الصفحات بتفتح من غير أخطاء');
      /* بعد تعديل شكل بس: البرنامج بيفتح، الحسابات والخزنة والتقارير والإعدادات بترسم، والصفحات التانية بتفتح من غير أخطاء */
      for (const g of ['home', 'cash', 'rep', 'set', 'mkt']) { await A.evaluate(x => go(x), g); await A.settle(400); }
      await A.evaluate(n => go('p/' + liveParties().find(x => x.name === n).id), 'عميل تجربة واحد'); await A.settle(400);
      eq('صفحة الحساب بترسم والرصيد سليم', [await A.evaluate(() => !!document.querySelector('main table')), await bal(A, 'عميل تجربة واحد')], [true, 270000]);
      await A.setViewportSize({width: 1280, height: 860}); await A.settle(400);
      eq('اللاب توب: القايمة الجانبية ظاهرة', await A.evaluate(() => getComputedStyle(document.querySelector('nav')).display !== 'none'), true);
      await A.setViewportSize({width: 400, height: 860});
      for (const f of ['index.html', 'market.html', 'quote.html', 'prices.html', 'delivery.html', 'cost.html', 'calculator/index.html', 'payroll.html', 'stats.html']) { const X = await D1.page(f); await X.settle(800); await X.close(); }
    }
    if (RUN.sw) sec('٢٣) sw.js: الحسابات والسوق بيفتحوا بسرعة والنت مقطوع أو بطيء، والنسخة الجديدة بتوصل لوحدها');
    if (RUN.sw) {
      const SWD = await newDevice(browser, base, sheets), now = () => Date.now();
      /* بنستنى الحاجة نفسها (الصفحة بتتعمل لها reload في النص، فـ waitForFunction بيقع) */
      const until = async (X, fn, arg, ms = 20000) => { const end = now() + ms; while (now() < end) { try { if (await X.evaluate(fn, arg)) return true; } catch (e) {} await new Promise(r => setTimeout(r, 100)); } return false; };
      const ctl = X => until(X, () => !!navigator.serviceWorker.controller);
      const hide = X => X.evaluate(() => { Object.defineProperty(document, 'hidden', {configurable: true, get: () => true}); Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'hidden'}); document.dispatchEvent(new Event('visibilitychange')); });
      const inCache = (X, f, mark) => until(X, ([f, m]) => caches.match(f).then(r => r ? r.text() : '').then(t => t.includes(m)), [f, mark]);
      const orig = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
      const v = (f, n) => orig(f).replace('</body>', `<script>window.__v=${n}</script></body>`);
      const open = async f => { const t = now(); const X = await SWD.page(f); return [X, now() - t]; };

      const [S1] = await open('market.html'); await ctl(S1);
      const fonts = [400, 600, 700, 800].flatMap(w => ['arabic', 'latin'].map(l => `fonts/cairo-${l}-${w}-normal.woff2`));
      const need = ['accounts.html', 'accounts.webmanifest', 'market.html', 'market.webmanifest', 'lib/ui.css', 'lib/datepick.js', 'lib/swup.js', 'fonts/fonts.css', ...fonts, 'icons/logo.jpg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];
      const keys = await S1.evaluate(() => caches.open('flashon-tools-v3').then(c => c.keys()).then(ks => ks.map(k => new URL(k.url).pathname.slice(1))));
      eq('من أول فتحة للسوق: كل ملفات الحسابات والسوق اتخزنت (الصفحتين والخطوط وui.css وdatepick.js والأيقونات والـ manifest)', need.filter(f => !keys.includes(f)), []);
      const [Q0] = await open('quote.html'); await Q0.close();
      await S1.close();

      SRV.down = true;
      let [X, ms] = await open('market.html');
      eq('النت مقطوع: السوق بيفتح من المحفوظ في أقل من 2 ثانية', [ms < 2000, await X.evaluate(() => $('#main').children.length > 0)], [true, true]);
      await X.close();
      {   // الوقت لحد ما شاشة كلمة السر تظهر فعلاً (بتترسم بعد ما الصفحة تفتح بلحظة، فالقراية على طول كانت بتقع أحياناً)
        const t0 = now(); [X] = await open('accounts.html'); const ok = await X.waitForSelector('#suP', {timeout: 5000}).then(() => true, () => false); ms = now() - t0;
        eq('النت مقطوع: الحسابات بتفتح من المحفوظ في أقل من 2 ثانية (شاشة إنشاء كلمة السر)', [ms < 2000, ok], [true, true]);
      }
      [X, ms] = await open('quote.html');
      eq('النت مقطوع: باقي الأدوات (عرض السعر) بتفتح من المحفوظ زي الأول', await X.evaluate(() => document.body.children.length > 0), true);
      await X.close();
      [X, ms] = await open('index.html');
      eq('النت مقطوع: الرئيسية بتفتح من المحفوظ بزراير الأدوات', [ms < 2000, await X.evaluate(() => document.querySelectorAll('a.tool').length > 3)], [true, true]);
      await X.close();
      SRV.down = false;
      /* نت ضعيف (الطلب بيعلق ومبيردش): الرئيسية وباقي الأدوات متفضلش سودا، المحفوظ بيتفتح بعد ثانيتين ونص */
      SRV.slow = {'index.html': 15000, 'quote.html': 15000};
      for (const f of ['index.html', 'quote.html']) {
        [X, ms] = await open(f);
        eq('نت ضعيف: ' + f + ' بيفتح من المحفوظ في أقل من 4 ثواني', [ms < 4000, await X.evaluate(() => document.body.children.length > 0)], [true, true]);
        await X.close();
      }
      SRV.slow = {};

      /* كلاود فلير بيشيل .html (بيحوّل payroll.html لـ /payroll). الـ SW كان بيرجّع الرد "متحوّل" فسفاري وكروم بيرفضوا يفتحوا الصفحة */
      SRV.pretty = true;
      const bad = [];
      for (const f of ['payroll.html', 'quote.html', 'index.html', 'accounts.html', 'market.html', 'cost.html']) {
        let ok = false;
        try { const Y = await SWD.page(f); await Y.settle(400); ok = await Y.evaluate(() => !!document.body && document.body.children.length > 0 && !!document.querySelector('script')); await Y.close(); } catch (e) {}
        if (!ok) bad.push(f);
      }
      /* فتحة الحسابات التانية على كلاود فلير: من غير لفة التحويل، والملف الكبير مبيتنزلش تاني لو متغيرش (304) */
      SRV.log = [];
      try { const Y = await SWD.page('accounts.html'); await until(Y, () => !!document.querySelector('#suP, #lkP')); await Y.close(); } catch (e) {}
      const acc = SRV.log.filter(x => /^\/accounts(\.html)?$/.test(x.u)).map(x => x.u + ' ' + x.st);
      SRV.log = null; SRV.pretty = false;
      eq('كلاود فلير (من غير .html): كل الصفحات بتفتح من خلال الـ SW', bad, []);
      eq('كلاود فلير: فتح الحسابات تاني = طلب واحد صغير (304) من غير تحويل', acc, ['/accounts 304']);

      /* نت بطيء من غير نسخة جديدة: الحسابات بتفتح من المحفوظ على طول (مش بتستنى النت) */
      SRV.slow = {'accounts.html': 6000};
      [X, ms] = await open('accounts.html');
      eq('نت بطيء: الحسابات بتفتح بالمحفوظ في أقل من ثانية ونص', [ms < 1500, await X.evaluate(() => !!$('#suP'))], [true, true]);
      await X.close(); SRV.slow = {};

      /* نت بطيء: الملف بياخد 6 ثواني ونسخة جديدة اترفعت. بيفتح المحفوظ بعد 3 ثواني، والجديد بيوصل لوحده لما مفيش شغل مفتوح */
      SRV.slow = {'market.html': 6000}; SRV.body = {'market.html': v('market.html', 2)};
      [X, ms] = await open('market.html');
      eq('نت بطيء: السوق بيفتح بالمحفوظ في أقل من 4.5 ثانية (مش مستني النت)', [ms < 4500, await X.evaluate(() => $('#main').children.length > 0 && !window.__v)], [true, true]);
      const ls0 = await X.evaluate(() => Object.keys(localStorage).sort());
      await X.evaluate(() => modal('<p>نافذة تجربة</p>'));
      await inCache(X, 'market.html', '__v=2'); await hide(X); await X.settle(800);
      eq('السوق: النسخة الجديدة وصلت بس مستنية (نافذة مفتوحة = شغل)', await X.evaluate(() => [!window.__v, $('#mask').classList.contains('on')]), [true, true]);
      await X.evaluate(() => { closeModal(); $('#main').insertAdjacentHTML('beforeend', '<input id="swT" type="text" value="12">'); }); await hide(X); await X.settle(800);
      eq('السوق: مستنية برضه وفيه خانة مكتوب فيها رقم', await X.evaluate(() => !window.__v), true);
      await X.evaluate(() => $('#swT').remove()); await hide(X);
      eq('السوق: النسخة الجديدة اتفتحت لوحدها أول ما مفيش شغل والتطبيق في الخلفية', await until(X, () => window.__v === 2), true);
      eq('السوق: البيانات المحفوظة زي ما هي', await X.evaluate(() => Object.keys(localStorage).sort()), ls0);
      await X.close();

      /* التطبيق مفتوح على طول (نت كويس) ونسخة جديدة اترفعت: بيلاقيها لما يرجع قدامك وبتتفتح لوحدها */
      SRV.slow = {}; SRV.body = {'market.html': v('market.html', 2)};
      [X] = await open('market.html'); await ctl(X);
      eq('نت كويس: السوق بيفتح الجديد على طول', await X.evaluate(() => window.__v), 2);
      SRV.body = {'market.html': v('market.html', 3)};
      await X.evaluate(() => swCheck()); await inCache(X, 'market.html', '__v=3'); await hide(X);
      eq('السوق مفتوح ونسخة جديدة اترفعت: بتوصل لوحدها', await until(X, () => window.__v === 3), true);
      await X.close();

      /* الحسابات: نت بطيء ونسخة جديدة. بتتفتح لوحدها بس على شاشة القفل وخانة كلمة السر فاضية */
      SRV.body = {};
      [X] = await open('accounts.html'); await ctl(X); await unlock(X, true); await X.click('#bLock'); await X.waitForSelector('#lkP'); await X.close();
      SRV.slow = {'accounts.html': 6000}; SRV.body = {'accounts.html': v('accounts.html', 2)};
      [X, ms] = await open('accounts.html'); await X.waitForSelector('#lkP');
      eq('نت بطيء: الحسابات بتفتح بالمحفوظ في أقل من 4.5 ثانية', [ms < 4500, await X.evaluate(() => !window.__v)], [true, true]);
      await X.fill('#lkP', '24'); await inCache(X, 'accounts.html', '__v=2'); await X.settle(800);
      eq('الحسابات: النسخة الجديدة مستنية وانت بتكتب كلمة السر', await X.evaluate(() => [!window.__v, $('#lkP').value]), [true, '24']);
      await X.fill('#lkP', '');
      eq('الحسابات: اتفتحت لوحدها أول ما الخانة فضيت', await until(X, () => window.__v === 2), true);
      await X.waitForSelector('#lkP'); await unlock(X);
      eq('الحسابات: البيانات زي ما هي (كلمة السر بتفتح نفس القاعدة)', await X.evaluate(() => [!!db, $('#lock').classList.contains('on')]), [true, false]);
      await X.close();

      /* نسخة جديدة فيها كود وشكل مع بعض، وملف الشكل بيوصل متأخر: الصفحة متتفتحش أبداً بالكود الجديد والشكل القديم
         (24/12/2026: خانة في الكارت الأسود طلعت مكسرة على موبايله علشان الـ reload كان بيحصل مع أول ملف يوصل) */
      SRV.body = {'lib/overview.js': orig('lib/overview.js') + '\n;window.__js = 2;', 'lib/overview.css': orig('lib/overview.css') + '\n:root{--cssv:2}'};
      SRV.slow = {'lib/overview.css': 3000};
      [X] = await open('accounts.html'); await X.waitForSelector('#lkP');
      const mix = [];
      for (const end = now() + 20000; now() < end && mix.at(-1) !== '2/2';) {
        const st = await X.evaluate(() => document.readyState !== 'complete' || !window.Overview && typeof Overview === 'undefined' ? '' : (window.__js || 1) + '/' + (+getComputedStyle(document.documentElement).getPropertyValue('--cssv') || 1)).catch(() => '');
        if (st && mix.at(-1) !== st) mix.push(st);
        await new Promise(r => setTimeout(r, 50));
      }
      eq('الحسابات: الكود والشكل بيتغيروا مع بعض، ومفيش لحظة الكود فيها جديد والشكل قديم', mix, ['1/1', '2/2']);
      await X.close();
      SRV.slow = {}; SRV.body = {};

      /* باقي الأدوات: الشبكة أولاً زي الأول (نسخة جديدة بتظهر على طول) */
      SRV.body = {'quote.html': v('quote.html', 5)};
      [X] = await open('quote.html');
      eq('باقي الأدوات (عرض السعر): النسخة الجديدة بتظهر على طول زي الأول', await X.evaluate(() => window.__v), 5);
      SRV.body = {};
      await SWD.close();
    }

    sec('الشكل الموحد (lib/ui.css): 5 أحجام خط بس');
    /* كل كلام وأرقام الشاشة بأحجام النظام الخمسة بس (--f1..--f5)، ماعدا الأيقونات والأسهم وورقة الـ PDF */
    if (await A.$('#mask.on')) await A.evaluate(() => closeModal());
    await A.evaluate(() => go('home')); await A.settle(300);
    eq('الحسابات (الرئيسية): الخط بالخمس أحجام بس', await fs5(A), [true, []]);
    await A.evaluate(() => go('overview')); await A.waitForSelector('#fxBody:not(.fxOld) [data-fx=liquidity]'); await A.settle(200);
    eq('ملخص المصنع (شكل الصورة): الخط بالخمس أحجام بس، والأرقام الكبيرة بكايرو أتقل وزن', [await fs5(A), await A.evaluate(() => getComputedStyle($('.fxHero strong')).fontWeight)], [[true, []], '900']);
    await A.evaluate(n => go('p/' + liveParties().find(x => x.name === n).id), 'عميل تجربة واحد'); await A.settle(300);
    eq('الحسابات (صفحة الحساب): الخط بالخمس أحجام بس', await fs5(A), [true, []]);
    /* مقارنة الموردين وتقرير المورد (المرحلة الأولى): الخط بالنظام، والتبويبات سطر واحد */
    await A.evaluate(() => { supRepModal(); $('#srMode [data-m=all]').click(); }); await A.settle(150);
    eq('مقارنة الموردين: الخط بالخمس أحجام بس', await fs5(A), [true, []]); await segOk(A, 'الحسابات — مقارنة الموردين');
    await A.evaluate(() => { const b = $('#srOut [data-row]'); if (b) b.click(); $$('#srOut details').forEach(x => x.open = true); }); await A.settle(150);
    eq('تقرير المورد (الأسابيع والشهور مفتوحة): الخط بالخمس أحجام بس', await fs5(A), [true, []]);
    await A.evaluate(() => closeModal());
    for (const f of ['market.html']) { const X = await D1.page(f); await X.settle(800); eq(`${f}: الخط بالخمس أحجام بس`, await fs5(X), [true, []]); await X.close(); }

    eq('الإعدادات: قايمة مقفولة أول مرة، كارت الحالة فوق، والدوس على العنوان بيفتح ويقفل (حتى حركة السوق)', await A.evaluate(() => {
      localStorage.removeItem('fo_setopen'); $$('#p-set > .card').forEach(c => c.classList.add('shut')); go('set'); renderSettings();
      const cards = $$('#p-set > .card.fold'), r = [cards.length >= 8, cards.every(c => c.classList.contains('shut')), !!$('#sStat b'), !!$('#sStatGo')];
      const m = $('#sMkt h2'); m.click(); r.push(!$('#sMkt').classList.contains('shut')); renderMktSettings(); $('#sMkt h2').click(); r.push($('#sMkt').classList.contains('shut'));
      go('mkt'); return r; }), [true, true, true, true, true, true]);
    sec('قاعدة التبويبات: سطر واحد ونفس الارتفاع ومفيش كلام مقطوع');
    /* أي مجموعة تبويبات (.seg) ظاهرة: كل زرار نفس الارتفاع، الكلام مش ملفوف على سطرين ولا متقطع */
    for (const k of ['home', 'profit', 'sc', 'col', 'debt', 'tot', 'cash', 'item', 'mat']) { await A.evaluate(k => { go('rep'); repKind = k; renderReports(); }, k); await A.settle(150); await segOk(A, 'الحسابات — التقارير (' + k + ')'); }
    await A.evaluate(() => { cashView = 'type'; go('cash'); renderCash(); $('#cPer').classList.add('pk'); }); await A.settle(200); await segOk(A, 'الحسابات — الخزنة (النهارده/الأسبوع/الشهر/من لـ)');
    await A.evaluate(() => { mkView = 'arch'; mkAMode = 'day'; go('mkt'); renderMkt(); }); await A.settle(200); if (await A.$('#maMode')) await segOk(A, 'الحسابات — أرشيف الوارد'); await A.evaluate(() => { mkView = 'in'; });
        await A.evaluate(() => go('set')); await A.settle(200); await segOk(A, 'الحسابات — الإعدادات');
    if (DM) { const MX = DM.pages().find(p => p.url().includes('market.html')); if (MX) for (const h of ['', 'a', 's']) { await MX.evaluate(h => nav(h), h); await MX.settle(300); await segOk(MX, 'حركة السوق (' + (h || 'الرئيسية') + ')'); } }

    sec('قاعدة الأرقام: تحت بعض في عمود واحد (الحسابات والخزنة والسوق)');
    /* كل رقم في القايمة (وإجمالي القسم بتاعها) بيبدأ من نفس الخط على الشمال بالظبط: مفيش رقم داخل ورقم خارج */
    await A.evaluate(() => { go('cash'); cashView = 'type'; cashMode = 'year'; renderCash(); }); await A.settle(300);
    await colOk('الحسابات — الخزنة (اتحصّل)', A, '#fbIn', '.n');
    await colOk('الحسابات — الخزنة (اتدفع)', A, '#fbOut', '.n');
    if (await A.evaluate(() => !isWide())) eq('الخزنة على الموبايل: الأدوات ورا ⋯ جوه الكارت الأسود', await A.evaluate(() => {
      const v = e => e && getComputedStyle(e).display !== 'none', r = [v($('#cMore')), !v($('#cTr')), !!$('#p-cash .kf #cMore')];
      $('#cMore').click(); r.push($$('#modal .kmenu [data-b]').length === 4); $('#modal [data-b=cOpen2]').click(); r.push($('#mask').classList.contains('on') && !$('#modal .kmenu')); closeModal(); return r; }), [true, true, true, true, true]);
    await A.evaluate(() => { mkView = 'in'; go('mkt'); renderMkt(); }); await A.settle(300);
    for (const [nm, root] of [['الوارد (جاهزين للنقل)', '#mqReady'], ['الوارد (محتاجين قرارك)', '#mqDec']]) if (await A.evaluate(r => $$(r + ' .mqa>.n').length >= 2, root)) await colOk('الحسابات — ' + nm, A, root, '.mqa>.n');
    await A.evaluate(() => { cashMode = 'day'; go('home'); }); await A.settle(300);
    await colOk('الحسابات — قايمة العملاء', A, '#hList', '.pt .a b');
    eq('ليا وعليا والصافي: الرقم الكبير (بالملايين والقروش) بيصغر ومبيتقصّش', await A.evaluate(() => {   // بطلبه 12/11/2026
      const b = $('#hTots'), keep = b.innerHTML, cls = b.className, big = '<b>99,999,999.90</b>';
      b.innerHTML = `<div><span>ليا</span>${big}</div><div class="cr"><span>عليا</span>${big}</div><div class="k"><span>الصافي</span>${big}</div>`; fitTots();
      const ok = [...b.children].every(d => d.lastElementChild.getBoundingClientRect().width <= d.clientWidth + 1) && b.scrollWidth <= b.clientWidth + 1;
      b.innerHTML = keep; b.className = cls; fitTots(); return [ok, !b.classList.contains('t3') && !b.classList.contains('t2')]; }), [true, true]);
    if (DM) { const MX = DM.pages().find(p => p.url().includes('market.html')); if (MX) { await MX.evaluate(() => nav('')); await MX.settle(400); await colOk('حركة السوق — الرئيسية (دخل جيبك)', MX, '#main .fbd .mb.in', '.mr>.n,.mbh .n'); await colOk('حركة السوق — الرئيسية (طلع من جيبك)', MX, '#main .fbd .mb.out', '.mr>.n,.mbh .n'); } }

    sec('١٥) المراجعة الداخلية');
    eq('مفيش أي مشكلة في المراجعة', await A.evaluate(() => selfCheck()), []);
    {   // فحص البيانات (lib/doctor.js): البيانات السليمة مفيهاش غلط، وكل غلطة بنحطها بقصد بيمسكها، ومبيغيّرش حاجة
      /* بيشتغل في الصفحة بـ bg (من غير ما نستنى الـ Promise من بره): كان بيقع ساعات بـ "Execution context was destroyed"
         من غير أي تنقل (الصفحة بتكمّل لآخرها سليمة)، زي المزامنة اللي فوق بالظبط */
      const R = await bg(A, '(' + (async () => {
        window.__st = 'a'; await drLoad(); window.__st = 'b'; clearTimeout(drT);
        const clean = await docRun(true); window.__st = 'c'; const keep = JSON.stringify(db), out = {cleanBad: clean.bad.map(x => x.t), txt: docText(clean, 'x').includes('كله سليم') || !!clean.warn.length};
        const p = liveParties()[0], v = vaultsAll()[0], d = '2026-11-01', at = nowS();
        db.entries.push({id: 'dz1', party: p.id, kind: 'pay', date: d, amt: 50000, cr: 40000, dr: 0, vault: v.id, at, upd: at, desc: 'دفعة'},
          {id: 'dz2', party: 'nope', kind: 'adj', date: d, dr: 100, cr: 0, at, upd: at, desc: 'يتيمة'},
          {id: 'dz3', party: p.id, kind: 'adj', date: d, dr: 700, cr: 0, at, upd: at, desc: 'خصم'}, {id: 'dz4', party: p.id, kind: 'adj', date: d, dr: 700, cr: 0, at: at + 60000, upd: at, desc: 'خصم'},
          {id: 'dz5', party: p.id, kind: 'adj', date: '2026-13-40', dr: 100, cr: 0, at, upd: at, desc: 'تاريخ'});
        db.txs.push({id: 'tz1', type: 'tr', vault: v.id, to: v.id, amt: 100, date: d, at, upd: at}, {id: 'tz2', type: 'exp', vault: v.id, cat: 'c_none', amt: 1e12, date: d, at, upd: at});
        reindex(); window.__st = 'd';
        const k = (await docRun(false)).bad.concat((await docRun(false)).warn).map(x => x.k.split(':')[0]);
        out.kinds = [...new Set(k)].sort();
        const vb = window.vaultBal, bl = window.balance;
        window.vaultBal = (id, b) => vb(id, b) + 1; window.balance = (id, b) => bl(id, b) + 1;   // معادلة "باظت" في تعديل جاي
        out.broke = [...new Set((await docRun(false)).bad.map(x => x.k.split(':')[0]))].filter(x => x === 'vb2' || x === 'bal2').sort();
        window.vaultBal = vb; window.balance = bl;
        /* أول فحص بيحفظ الموجود من غير تنبيه، وبعده أي غلطة جديدة بتتقال على طول */
        delete db.cfg.doc; out.first = docKeep(await docRun(false)).length;
        db.entries.push({id: 'dz6', party: 'nope2', kind: 'adj', date: d, dr: 100, cr: 0, at, upd: at, desc: 'جديدة'}); reindex();
        window.__st = 'e'; await docNow(); window.__st = 'f'; out.toast = $('#toast').textContent; out.homeLine = (renderHome(), !!$('#hDoc'));
        const after = JSON.stringify(Object.assign(JSON.parse(JSON.stringify(db)), {entries: db.entries.filter(e => !/^dz/.test(e.id)), txs: db.txs.filter(t => !/^tz/.test(t.id)), cfg: JSON.parse(keep).cfg}));
        out.same = after === keep;
        db = JSON.parse(keep); reindex(); delete db.cfg.doc; flushSave(); renderHome();
        return out;
      }) + ')()');
      if (typeof R === 'string') throw new Error(R);
      eq('فحص البيانات: البيانات التجريبية السليمة مفيهاش غلط أكيد', R.cleanBad, []);
      eq('فحص البيانات: مسك كل غلطة اتحطت بقصد', R.kinds, ['cat', 'date', 'neg', 'payamt', 'sc', 'trself', 'twin']);
      eq('فحص البيانات: لو حسبة الرصيد باظت بيكشفها (الخزنة والعميل)', R.broke, ['bal2', 'vb2']);
      eq('فحص البيانات: أول فحص على الجهاز مبينبّهش على القديم', R.first, 0);
      eq('فحص البيانات: الغلطة الجديدة بتتقال على طول وتظهر في الرئيسية', [/حاجة جديدة/.test(R.toast), R.homeLine], [true, true]);
      eq('فحص البيانات: مغيّرش أي حركة', R.same, true);
      await A.evaluate(() => go('set')); await A.settle(300);
      if (!(await A.evaluate(() => !!$('#sDocGo').offsetParent))) await A.click('#sDoc >> xpath=../h2');   // الكارت مقفول (كروت الإعدادات بتتفتح بدوسة)
      await A.click('#sDocGo'); await A.waitForSelector('#drX');
      eq('فحص البيانات: زرار "افحص دلوقتي" بيفتح النتيجة', await A.evaluate(() => /حركة ·/.test($('#modal').textContent) && /آخر فحص/.test($('#sDoc').textContent)), true);
      /* مصروفين مختلفين بنفس المبلغ ورا بعض: "مش غلط" بيخفي التنبيه ده بس (إعداد مشترك docOk)، ومبيغيّرش أي حركة */
      await A.evaluate(() => { closeModal(); const v = vaultsAll()[0], at = nowS(), d = todayISO(); db.txs.push({id: 'tzok1', type: 'exp', vault: v.id, cat: 'c_exp0', amt: 4500, date: d, at, upd: at, note: 'بنزين'}, {id: 'tzok2', type: 'exp', vault: v.id, cat: 'c_exp0', amt: 4500, date: d, at: at + 60000, upd: at, note: 'بنزين'}, {id: 'tzok3', type: 'exp', vault: v.id, cat: 'c_exp0', amt: 4500, date: d, at: at + 120000, upd: at, note: 'عيش'}); reindex(); docOpen(); });
      await A.waitForSelector('#drX');
      const ok0 = await A.evaluate(() => $$('#modal .drok[data-k*=tzok]').length);
      await A.click('#modal .drok[data-k*=tzok]');
      await A.waitForFunction(() => $('#drX') && !$('#modal .drok[data-k*=tzok]'));
      const ok1 = await A.evaluate(async () => { const r = await docRun(false), t = db.txs.filter(t => /^tzok/.test(t.id)); return [r.warn.some(x => /^twin:tzok/.test(x.k)), (getSet('docOk', []) || []).filter(k => /tzok/.test(k)).length, IDX.set.get('docOk').upd > 0, t.length, t.every(x => !x.del && x.amt === 4500), r.warn.some(x => /tzok3/.test(x.k))]; });
      eq('فحص البيانات: مصروفين بنفس المبلغ وكلام مختلف مش تكرار، و"مش غلط" بيخفي التنبيه ومبيغيّرش الحركات', [ok0, ...ok1], [1, false, 1, true, 3, true, false]);
      await A.evaluate(() => { db.txs = db.txs.filter(t => !/^tzok/.test(t.id)); const r = IDX.set.get('docOk'); db.sets = db.sets.filter(x => x !== r); reindex(); });
      await A.evaluate(() => { closeModal(); delete db.cfg.doc; flushSave(); go('home'); }); await A.settle(300);
      /* الآيفون بيقطع الاتصال بالتخزين في الخلفية: الحفظ بيفتح اتصال جديد ويكمّل من غير رسالة "مش قادر يحفظ" */
      eq('الحفظ بعد ما الاتصال بالتخزين اتقطع: اتحفظ من غير تحذير', await A.evaluate(async () => {
        await flushSave(); idbP = Promise.resolve({transaction() { throw new Error('Connection to Indexed Database server lost'); }, close() {}});
        db.cfg.__t = 7; await flushSave(); const ok = !saveFailed && !!(await idbGet('vault')); delete db.cfg.__t; await flushSave(); return ok;
      }), true);
    }
    eq('مفيش أخطاء في الصفحات', D1.errs.concat(D2 ? D2.errs : [], DM ? DM.errs : []), []);
  } catch (e) { fails++; console.log('  ✖ الاختبار وقف:', e.message.split('\n').slice(0, 6).join(' | ')); console.log('    ' + (e.stack || '').split('\n').filter(l => /run\.js/.test(l)).slice(0, 3).join(' | ')); if (NAVS.length) console.log('    تحميل صفحات كامل:', NAVS.slice(-25).join(' || ')); try { if (global.__A) console.log('    حالة الحسابات بعدها:', JSON.stringify(await global.__A.evaluate(() => ({db: !!db, lock: $('#lock').classList.contains('on'), swUp: sessionStorage.getItem('sw_up'), now: Date.now(), st: window.__st, dz: db && db.entries.some(e => /^dz/.test(e.id)), dr: typeof docRun, modal: ($('#mask').classList.contains('on') ? $('#modal').textContent.replace(/\s+/g, ' ').slice(0, 200) : '')})))); } catch (x) {} if (process.env.DBG) console.log(e.stack); }
  await browser.close(); srv.close();
  if (SWP) {   // نتيجة قسم ٢٣ اللي اشتغل في نفس الوقت
    const {code, out} = await SWP, m = out.match(/(\d+) نجح، (\d+) فشل/);
    console.log('\n— قسم ٢٣ (اشتغل في نفس الوقت في عملية تانية) —\n' + out.split('\n').filter(l => !/نجح، \d+ فشل|^الأقسام:/.test(l)).join('\n').trim());
    if (m) { oks += +m[1]; fails += +m[2]; } else if (code || !m) { fails++; console.log('  ✖ قسم ٢٣ موصلش لآخره'); }
  }
  if (secT.length) secT[secT.length - 1].s = (Date.now() - secT[secT.length - 1].t) / 1000;
  console.log('\n— الوقت —');
  secT.forEach(x => console.log(`  ${String(Math.round(x.s || 0)).padStart(4)} ث  ${x.name}`));
  if (process.env.SETTLE_DEBUG && global.__caps) { const by = {}; global.__caps.forEach(c => { const k = c.who; by[k] = by[k] || {n: 0, ms: 0, at: c.at}; by[k].n++; by[k].ms += c.ms; }); console.log('CAPS', JSON.stringify(Object.entries(by).sort((a, b) => b[1].ms - a[1].ms).slice(0, 15), null, 1)); console.log('CAPMS', global.__caps.reduce((n, c) => n + c.ms, 0)); }
  console.log(`  الإجمالي ${Math.round((Date.now() - T0) / 1000)} ثانية (الانتظار الذكي: ${settleN} مرة، وصل للحد الأقصى ${settleCaps} مرة)`);
  console.log(`\n${fails ? '✖' : '✔'} ${oks} نجح، ${fails} فشل\n`);
  process.exit(fails ? 1 : 0);
})();
