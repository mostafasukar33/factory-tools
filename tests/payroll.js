/*
  اختبارات تطبيق المرتبات (payroll.html) — بيانات تجريبية بس (عمال وأسامي وهمية).
  التشغيل:  node tests/payroll.js
  1) قواعد الحساب لوحدها (من غير متصفح): يوم ونص، الجمعة شغل، سلفة أكبر من المرتب (مرحّل)، تغيير الأجر.
  2) كود شيت جوجل (gasmock): المفتاح، الإرسال والسحب، والسجل مبيتعدلش.
  3) التطبيق نفسه في متصفح من غير شاشة على 3 موبايلات: الدخول، العمال، النهارده، الأسبوع، القفل، القبض، السجل، القفل التلقائي.
  لازم يطلع في الآخر "0 فشل".
*/
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm');
const {makeGas} = require('./gasmock');
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/opt/node-tools/node_modules/playwright'); }
const ROOT = path.join(__dirname, '..');
const CHROME = process.env.PW_CHROMIUM || ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome'].find(f => fs.existsSync(f));
const PAY_URL = 'https://script.google.com/macros/s/TEST-PAY/exec';

let fails = 0, oks = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { oks++; console.log('  ✔', name); } else { fails++; console.log('  ✖', name, '\n     المتوقع:', JSON.stringify(want), '\n     اللي طلع:', JSON.stringify(got)); }
}

/* ====================== 1) قواعد الحساب ====================== */
const html = fs.readFileSync(path.join(ROOT, 'payroll.html'), 'utf8');
const eng = vm.createContext({console});
vm.runInContext(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1] + '\n;this.E = {ownerThursday, weekDates, settle, unitsText, buildIdx, calcWeek, missingDays, cuCalc, cuOrder, newPart, plUsed};', eng);
const E = eng.E;
const J = x => JSON.parse(JSON.stringify(x));
console.log('\n١) قواعد الحساب');
eq('الخميس بتاع السبت/الأربع/الخميس/الجمعة (الجمعة تبع الخميس الجاي)/السبت', ['2026-10-10', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17'].map(E.ownerThursday), ['2026-10-15', '2026-10-15', '2026-10-15', '2026-10-22', '2026-10-22']);
eq('أيام الأسبوع: السبت..الخميس وفي الآخر الجمعة اللي قبل السبت', J(E.weekDates('2026-10-15')), ['2026-10-10', '2026-10-11', '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-09']);
eq('الجمعة (نادرة) بتتحسب مع القبض الجاي بأجر الجمعة', (r => [r.units, r.daysPay])(J(E.calcWeek(E.buildIdx([{id: 'w1', k: 'wk', name: 'x', rate: 25000, fri: 30000, st: 'on', from: '2026-10-01'}, {id: 'd_w1_2026-10-16', k: 'day', w: 'w1', date: '2026-10-16', u: 1, rate: 30000}]), '2026-10-22').rows.w1)), [1, 30000]);
eq('الكلام عن عدد الأيام', [0, 0.5, 1, 1.5, 2, 2.5, 5, 5.5].map(E.unitsText), ['من غير أيام', 'نص يوم', 'يوم', 'يوم ونص', 'يومين', 'يومين ونص', '5 أيام', '5 أيام ونص']);
eq('settle: عادي', J(E.settle({daysPay: 150000, fridayPay: 25000, bonus: 5000, advances: 30000})), {wages: 180000, oldApplied: 0, net: 150000, carryOut: 0});
eq('settle: سلفة أكبر من المرتب = صافي 0 ومرحّل', J(E.settle({daysPay: 40000, advances: 70000})), {wages: 40000, oldApplied: 0, net: 0, carryOut: 30000});
eq('settle: المرحّل بيتخصم الأسبوع اللي بعده', J(E.settle({daysPay: 120000, carryIn: 30000})), {wages: 120000, oldApplied: 0, net: 90000, carryOut: 0});
eq('settle: القسط بيتخصم كامل حتى لو المرتب مش مكفي، والفرق عليه للأسبوع الجاي', J(E.settle({daysPay: 50000, advances: 10000, oldDeduct: 60000})), {wages: 50000, oldApplied: 60000, net: 0, carryOut: 20000});
eq('settle: أول الأسبوع من غير أيام: القسط ظاهر من الأول وعليه', J(E.settle({oldDeduct: 25000})), {wages: 0, oldApplied: 25000, net: 0, carryOut: 25000});

const W1 = {id: 'w1', k: 'wk', name: 'عامل تجربة أ', rate: 25000, fri: 30000, st: 'on', from: '2026-10-01', ord: 1};
const W2 = {id: 'w2', k: 'wk', name: 'عامل تجربة ب', rate: 20000, fri: 20000, st: 'on', from: '2026-10-01', ord: 2};
const day = (w, date, u, rate) => ({id: `d_${w}_${date}`, k: 'day', w, date, u, rate});
const wk1 = E.weekDates('2026-10-15').slice(0, 6), wk2 = E.weekDates('2026-10-22').slice(0, 6);
let recs = [W1, W2,
  ...[1, 1.5, 0.5, 0, 1, 1].map((u, i) => day('w1', wk1[i], u, 25000)),
  day('w2', wk1[0], 1, 20000), day('w2', wk1[1], 1, 20000), ...wk1.slice(2).map(d => day('w2', d, 0, 20000)),
  {id: 'ws_2026-10-15', k: 'wst', thu: '2026-10-15', fri: 'work'},
  {id: 'b1', k: 'bon', w: 'w1', thu: '2026-10-15', amt: 5000},
  {id: 'a1', k: 'adv', w: 'w1', date: '2026-10-12', amt: 20000},
  {id: 'a2', k: 'adv', w: 'w2', date: '2026-10-11', amt: 90000}];
let I = E.buildIdx(recs), c = E.calcWeek(I, '2026-10-15');
eq('يوم ونص + نص + غياب: 5 أيام = 1,250', [c.rows.w1.units, c.rows.w1.daysPay], [5, 125000]);
eq('الجمعة شغل: أجر الجمعة بيتزود مع الخميس', c.rows.w1.fridayPay, 30000);
eq('الصافي = الأيام + الجمعة + الحافز − السلف', c.rows.w1.net, 125000 + 30000 + 5000 - 20000);
eq('سلفة أكبر من المرتب: صافي 0 وعليه الفرق', [c.rows.w2.wages, c.rows.w2.net, c.rows.w2.carryOut], [60000, 0, 30000]);
eq('إجمالي اللي هيخرج', c.total, 140000);
/* الأسبوع اللي بعده: المرحّل بيتخصم، وتغيير اليومية بيأثر على الأيام الجديدة بس */
recs = recs.concat([...wk2.slice(0, 3).map(d => day('w2', d, 1, 20000)), ...wk2.slice(3).map(d => day('w2', d, 1, 30000)), ...wk2.map(d => day('w1', d, 1, 25000))]);
recs[1] = Object.assign({}, W2, {rate: 30000});
I = E.buildIdx(recs); c = E.calcWeek(I, '2026-10-22');
eq('تغيير الأجر: 3 أيام بالقديم (200) و3 بالجديد (300)', c.rows.w2.daysPay, 3 * 20000 + 3 * 30000);
eq('المرحّل من الأسبوع اللي فات اتخصم', [c.rows.w2.carryIn, c.rows.w2.net], [30000, 150000 - 30000]);
eq('الجمعة إجازة (الافتراضي): مفيش أجر جمعة', c.rows.w1.fridayPay, 0);
/* الأسبوع المقفول: الأرقام بتيجي من اللقطة حتى لو الحركات اتغيرت */
const snap = J(E.calcWeek(E.buildIdx(recs), '2026-10-15', true));
recs.push({id: 'lk_2026-10-15', k: 'lk', thu: '2026-10-15', snap: {fri: snap.fri, rows: snap.rows, total: snap.total}});
recs.push({id: 'a3', k: 'adv', w: 'w1', date: '2026-10-13', amt: 99900});
I = E.buildIdx(recs);
eq('الأسبوع المقفول ثابت على اللقطة', [E.calcWeek(I, '2026-10-15').closed, E.calcWeek(I, '2026-10-15').total], [true, 140000]);
eq('الأيام الناقصة: عامل جديد من الأربع ومتسجلوش حاجة', J(E.missingDays(E.buildIdx(recs.concat([{id: 'w3', k: 'wk', name: 'عامل تجربة ج', rate: 1, st: 'on', from: '2026-10-21', ord: 3}])), '2026-10-22')).map(m => m.w + ' ' + m.date), ['w3 2026-10-21', 'w3 2026-10-22']);
eq('العامل الواقف مبيتطلبش له أيام', E.missingDays(E.buildIdx([Object.assign({}, W1, {st: 'stop'})]), '2026-10-15').length, 0);


/* ---- المرحلة التانية: فرق الجمعة ---- */
console.log('\n١-هـ) النحاس: تكلفة لفة السلك');
{
  const r = J(E.cuCalc({d: 0.5, n: 7, len: 100, w100: 2800, labor: 1200, cp: 56000, pp: 6000, reel: 1000, sell: 115000, rolls: 50}));
  eq('وزن النحاس = القطر × نفسه × الطروف × 7 × المتر (0.5، 7، 100 = 1.225 ك)', r.cuG, 1225);
  eq('البلاستيك = وزن اللفة − النحاس', r.plG, 2800 - 1225);
  eq('التكلفة = نحاس + بلاستيك + بكرة + مصنعية (بالقرش)', [r.cuC, r.plC, r.cost], [68600, 9450, 68600 + 9450 + 1000 + 1200]);
  eq('المكسب وإجمالي الطلبية', [r.profit, r.tot.cost, r.tot.profit, r.tot.cuG, r.tot.reels], [115000 - 80250, 80250 * 50, (115000 - 80250) * 50, 1225 * 50, 50]);
  const h = J(E.cuCalc({d: 0.5, n: 7, len: 90, w100: 2800, labor: 1200}));
  const O = J(E.cuOrder([{d: 0.6, n: 7, len: 100, rolls: 50, w100: 2800, labor: 1200}, {d: 0.7, n: 7, len: 100, rolls: 20, w100: 3900, labor: 1500}, {d: 0.6, n: 7, len: 100, rolls: 10, w100: 1400, labor: 800}, {d: 0.5, n: 7, len: 100, rolls: 5, w100: null}], {cp: 56000, pp: 6000, reel: 1000}));
  eq('طلبية بكذا بند: نحاس كل شعرة لوحدها (نفس القطر بيتجمع، والبند الناقص مبيدخلش)', O.byD, [{d: 0.6, g: 1764 * 60}, {d: 0.7, g: 2401 * 20}]);
  eq('إجمالي الطلبية = مجموع البنود', [O.tot.rolls, O.tot.cuG, O.tot.cost], [80, 1764 * 60 + 2401 * 20, O.L.filter(x => x.ok).reduce((t, x) => t + x.r.tot.cost, 0)]);
  eq('المتر بيغيّر النحاس ووزن اللفة، والمصنعية ثابتة', [h.cuG, h.rollG, h.labor], [Math.round(0.25 * 7 * 7 * 90), 2520, 1200]);
}

console.log('\n١-و) المكان الجديد (علامة بس: القبض مبيتغيرش)');
{
  const thu = '2026-10-15', D = E.weekDates(thu).slice(0, 6), base = [{id: 'n1', k: 'wk', name: 'عامل تجربة ج', rate: 33333, fri: 20000, st: 'on', from: '2026-10-01', ord: 1}, ...D.map((d, i) => ({id: `d_n1_${d}`, k: 'day', w: 'n1', date: d, u: [1, 1.5, 0.5, 0, 1, 1][i], rate: 33333})),
    {id: 'nb', k: 'bon', w: 'n1', thu, amt: 5001}, {id: 'na', k: 'adv', w: 'n1', date: D[2], amt: 40000}, {id: 'ws_' + thu, k: 'wst', thu, fri: 'work'}];
  const put = f => base.map(r => Object.assign({}, r, f(r))), row = l => J(E.calcWeek(E.buildIdx(l), thu)).rows.n1, plain = row(base);
  const two = row(put(r => r.k === 'day' && [D[0], D[1], D[3]].includes(r.date) ? {pl: 'n'} : {})), all = row(put(r => r.k === 'day' || r.k === 'wk' ? {pl: 'n'} : {}));
  const bare = ({np, npl, ...r}) => r;
  eq('من غير مكان جديد السطر زي ما كان بالحرف (مفيش خانات زيادة)', ['np' in plain, 'npl' in plain, E.plUsed(E.buildIdx(base))], [false, false, false]);
  eq('القبض والسلف والمرتب والصافي زي ما هم مهما كان المكان', [bare(two), bare(all)], [plain, plain]);
  eq('أيام الجديد: اللي اشتغلها بس (الغياب لأ)، والعامل اللي مكانه الجديد معلّم', [two.np, two.npl, all.np.length, all.npl], [[D[0], D[1]], undefined, 5, 1]);
  /* نفس الرقم بطريقتين: تطبيق المرتبات، واللي الحسابات بتحسبه من اللقطة (lib/hsn.js) */
  const hs = {window: {}, addDays: (iso, n) => new Date(Date.UTC(...iso.split('-').map((x, i) => i === 1 ? x - 1 : +x)) + n * 864e5).toISOString().slice(0, 10)};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'lib/hsn.js'), 'utf8'), hs);
  const tot = o => Object.values(o).reduce((n, a) => n + a, 0), acc = r => [tot(hs.hsEarned(thu, [r], true)), tot(hs.hsEarned(thu, [r]))];
  eq('أجر الجديد في تطبيق حسن = اللي بيوصل الحسابات بالقرش، والكل = الأجر كله', [E.newPart(two) === acc(two)[0], E.newPart(all) === acc(all)[0], acc(all)[0] === acc(all)[1], acc(two)[1] === plain.wages, acc(plain)[0], E.newPart(two) > 0 && E.newPart(two) < plain.wages], [true, true, true, true, 0, true]);
  /* الأسبوع المقفول: العامل اتنقل بعد القفل، وإعادة الحساب مبتغيرش مكانه القديم */
  const moved = put(r => r.k === 'wk' ? {pl: 'n'} : {}).concat([{id: 'lk_' + thu, k: 'lk', thu, snap: {rows: {n1: plain}, total: 0, oldPaid: {}}}]);
  eq('نقل العامل بعد القفل مبيغيرش الأسبوع المقفول لما يتحسب تاني', 'npl' in J(E.calcWeek(E.buildIdx(moved), thu, true)).rows.n1, false);
}

console.log('\n١-ب) فرق الجمعة (اللي اتدفعلهم ومجوش)');
const wk3 = E.weekDates('2026-10-29').slice(0, 6);
const w1days = [wk1, wk2, wk3].flatMap(w => w.map(d => day('w1', d, 1, 25000)));
const lockOf = (rs, thu) => { const cc = E.calcWeek(E.buildIdx(rs), thu, true); return {id: 'lk_' + thu, k: 'lk', thu, snap: {fri: cc.fri, rows: cc.rows, total: cc.total, oldPaid: cc.oldPaid}}; };
const rowOf = (rs, thu, id = 'w1') => J(E.calcWeek(E.buildIdx(rs), thu).rows[id]);
let f0 = [W1, ...w1days, {id: 'ws_2026-10-15', k: 'wst', thu: '2026-10-15', fri: 'work'}];
f0 = f0.concat([lockOf(f0, '2026-10-15')]);
eq('الأسبوع اللي فيه جمعة شغل: 1,500 + 300', [rowOf(f0, '2026-10-15').wages, rowOf(f0, '2026-10-15').net], [180000, 180000]);
eq('من غير ما نعلّم حاجة: محسوب إنه جه، مفيش خصم', [rowOf(f0, '2026-10-22').prevFridayDelta, rowOf(f0, '2026-10-22').net], [0, 150000]);
const fdOf = done => ({id: 'fd_2026-10-22_w1', k: 'fdf', thu: '2026-10-22', w: 'w1', done});
eq('مجاش: أجر الجمعة بيتخصم من الخميس الجاي', [rowOf(f0.concat([fdOf(0)]), '2026-10-22').prevFridayDelta, rowOf(f0.concat([fdOf(0)]), '2026-10-22').net], [30000, 120000]);
eq('جه: مفيش خصم', rowOf(f0.concat([fdOf(1)]), '2026-10-22').prevFridayDelta, 0);
eq('مجاش وسلفة كبيرة: الفرق بيترحّل', J((({prevFridayDelta, net, carryOut}) => ({prevFridayDelta, net, carryOut}))(rowOf(f0.concat([fdOf(0), {id: 'a9', k: 'adv', w: 'w1', date: '2026-10-20', amt: 160000}]), '2026-10-22'))), {prevFridayDelta: 30000, net: 0, carryOut: 40000});
const fOff = [W1, ...w1days]; fOff.push(lockOf(fOff, '2026-10-15'));
eq('الجمعة إجازة: مفيش حاجة تتخصم حتى لو معلّم مجاش', rowOf(fOff.concat([fdOf(0)]), '2026-10-22').prevFridayDelta, 0);

/* ---- السلف القديمة ---- */
console.log('\n١-ج) السلف القديمة وطرق الخصم');
const o0 = [W1, ...w1days, {id: 'o1', k: 'old', w: 'w1', amt: 100000, eff: '2026-10-15', date: '2026-01-01'}];
const ruleOf = (mode, amt) => ({id: 'ru_w1', k: 'rule', w: 'w1', mode, amt: amt || 0, eff: '2026-10-15'});
const od = (rs, thu) => { const r = rowOf(rs, thu); return [r.oldApplied, r.oldLeft, r.net]; };
eq('مفيش خصم: السلف القديمة مبتتخصمش', od(o0.concat([ruleOf('none')]), '2026-10-15'), [0, 100000, 150000]);
eq('بدون قاعدة خالص: مفيش خصم برضه', od(o0, '2026-10-15'), [0, 100000, 150000]);
const fx = o0.concat([ruleOf('fixed', 40000)]);
eq('مبلغ ثابت: 400 كل أسبوع', [od(fx, '2026-10-15'), od(fx, '2026-10-22'), od(fx, '2026-10-29')], [[40000, 60000, 110000], [40000, 20000, 110000], [20000, 0, 130000]]);
const au = o0.concat([ruleOf('auto')]);
eq('تلقائي: كل الباقي من أول مرتب', [od(au, '2026-10-15'), od(au, '2026-10-22')], [[100000, 0, 50000], [0, 0, 150000]]);
eq('تلقائي ومرتب أقل من الباقي: بيخصم لحد المرتب وبيكمل بعدين', od(o0.concat([ruleOf('auto'), {id: 'a8', k: 'adv', w: 'w1', date: '2026-10-12', amt: 100000}]), '2026-10-15').concat(od(o0.concat([ruleOf('auto'), {id: 'a8', k: 'adv', w: 'w1', date: '2026-10-12', amt: 100000}]), '2026-10-22')), [50000, 50000, 0, 50000, 0, 100000]);
const wd = (mode, amt) => ({id: 'wd_2026-10-15_w1', k: 'wded', thu: '2026-10-15', w: 'w1', mode, amt: amt || 0});
eq('متخصمش الأسبوع ده بس: الأسبوع اللي بعده زي القاعدة', [od(fx.concat([wd('skip')]), '2026-10-15'), od(fx.concat([wd('skip')]), '2026-10-22')], [[0, 100000, 150000], [40000, 60000, 110000]]);
eq('رقم تاني للأسبوع ده بس', [od(fx.concat([wd('amt', 25000)]), '2026-10-15'), od(fx.concat([wd('amt', 25000)]), '2026-10-22')], [[25000, 75000, 125000], [40000, 35000, 110000]]);
eq('رقم تاني أكبر من الباقي: بيتقص للباقي', od(fx.concat([wd('amt', 999999)]), '2026-10-15'), [100000, 0, 50000]);
eq('السلف القديمة بتبدأ من eff: أسبوع قبلها مفيهوش خصم', od(o0.concat([ruleOf('auto')]).map(x => x.id === 'o1' ? Object.assign({}, x, {eff: '2026-10-22'}) : x), '2026-10-15'), [0, 0, 150000]);

/* ---- سلفة جديدة + خصم السلف القديمة، وسلفة على أقساط ---- */
console.log('\n١-د) السلف الجديدة والقديمة مع بعض');
const mixed = o0.concat([ruleOf('fixed', 25000), {id: 'a5', k: 'adv', w: 'w1', date: '2026-10-13', amt: 30000}]);
eq('سلفة جديدة 300 + خصم قديم 250 = 550 من مرتب الأسبوع', (r => [r.advances, r.oldApplied, r.net, r.oldLeft])(rowOf(mixed, '2026-10-15')), [30000, 25000, 95000, 75000]);
const instR = o0.concat([ruleOf('fixed', 40000), {id: 'a6', k: 'adv', w: 'w1', date: '2026-10-13', amt: 100000, inst: true}]);
eq('سلفة على أقساط: مبتنقّصش المرتب كله، بتتضاف للقديمة وتتخصم بالقسط', (r => [r.advances, r.instAdv, r.oldBefore, r.oldApplied, r.net, r.oldLeft])(rowOf(instR, '2026-10-15')), [0, 100000, 200000, 40000, 110000, 160000]);
eq('والقسط بيكمل الأسابيع اللي بعده', [od(instR, '2026-10-22'), od(instR, '2026-10-29')], [[40000, 120000, 110000], [40000, 80000, 110000]]);
eq('سلفة أقساط من غير قاعدة خصم: مفيش خصم والمبلغ فاضل عليه', (r => [r.oldApplied, r.oldLeft, r.net])(rowOf(o0.slice(0, o0.length - 1).concat([{id: 'a7', k: 'adv', w: 'w1', date: '2026-10-13', amt: 100000, inst: true}]), '2026-10-15')), [0, 100000, 150000]);

eq('القسط بيبان من أول الأسبوع حتى قبل ما يتسجل أيام', (r => [r.oldApplied, r.net, r.carryOut])(rowOf([W1, {id: 'o1', k: 'old', w: 'w1', amt: 100000, eff: '2026-10-15'}, ruleOf('fixed', 25000)], '2026-10-15')), [25000, 0, 25000]);
eq('تلقائي مبيحوّلش الدين كله لـ"عليه" لو مفيش مرتب', (r => [r.oldApplied, r.carryOut])(rowOf([W1, {id: 'o1', k: 'old', w: 'w1', amt: 100000, eff: '2026-10-15'}, ruleOf('auto')], '2026-10-15')), [0, 0]);

eq('يومين في يوم واحد: الأجر مرتين', (r => [r.units, r.daysPay])(J(E.calcWeek(E.buildIdx([{id: 'w1', k: 'wk', name: 'x', rate: 25000, st: 'on', from: '2026-10-01'}, {id: 'd_w1_2026-10-10', k: 'day', w: 'w1', date: '2026-10-10', u: 2, rate: 25000}, {id: 'd_w1_2026-10-11', k: 'day', w: 'w1', date: '2026-10-11', u: 1.5, rate: 25000}]), '2026-10-15').rows.w1)), [3.5, 87500]);

/* ====================== 2 و 3) الشيت والتطبيق ====================== */
function serve() {
  const types = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json'};
  return new Promise(res => {
    const srv = http.createServer((q, r) => {
      const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
      r.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(r);
    }).listen(0, () => res(srv));
  });
}
/* الوقت بتوقيت القاهرة (+03:00 في أكتوبر) */
const at = s => new Date(s + '+03:00');
async function device(browser, base, gas, url, when) {
  const ctx = await browser.newContext({viewport: {width: 380, height: 820}, permissions: ['clipboard-read', 'clipboard-write'], timezoneId: 'Africa/Cairo'});
  ctx.errs = [];
  await ctx.route('https://script.google.com/**', r => {
    if (ctx.netDown) return r.abort('failed');
    const q = r.request();
    if (!gas.ctx.doPost) return r.fulfill({status: 200, contentType: 'text/html', body: '<html>no script</html>'});
    r.fulfill({status: 200, contentType: 'application/json', body: q.method() === 'POST' ? gas.post(q.postData()) : gas.get()});
  });
  const p = await ctx.newPage();
  p.on('pageerror', e => { ctx.errs.push(e.message); if (process.env.DBG) console.log('PAGEERR', e.message); });
  await p.clock.setFixedTime(when);
  await p.goto(base + url);
  p.ctx = ctx;
  return p;
}
const settle_ = async P => { for (let i = 0; i < 40; i++) { const n = await P.evaluate(async () => { await sync(); return pending().length + (syncing ? 1 : 0); }); if (!n) return; await P.waitForTimeout(100); } };
const closed = P => P.waitForSelector('#mask', {state: 'hidden'});
const rowsOf = gas => (gas.sheets['الحركات'] ? gas.sheets['الحركات'].rows.slice(1) : []);

(async () => {
  const srv = await serve(), base = `http://localhost:${srv.address().port}/`;
  const browser = await pw.chromium.launch(CHROME ? {executablePath: CHROME} : {});
  const gas = makeGas({noDrive: true});
  const pages = [];
  try {
    console.log('\n٢) الدخول وربط الشيت');
    const A = await device(browser, base, gas, 'payroll.html', at('2026-10-15T09:00:00'));
    pages.push(A);
    eq('أول مرة: شاشة الاسم', (await A.textContent('.gate')).includes('اكتب اسمك'), true);
    await A.click('#lgNew'); await A.fill('#lgN', 'مشرف تجربة 1'); await A.fill('#lgP', '1234'); await A.click('#lgGo');
    await A.waitForSelector('#tabs button');
    eq('دخل والتبويبات ظهرت', await A.$$eval('#tabs button', b => b.map(x => x.textContent.trim())), ['النهارده', 'الأسبوع', 'العمال', 'الأرشيف', 'مصاريف', 'السجل', 'النحاس']);
    eq('الرقم السري متخزن hash مش نص', await A.evaluate(() => { const s = me(); return [s.ph.length, s.ph.includes('1234')]; }), [64, false]);
    /* العمال */
    const addW = async (name, rate, fri, from) => {
      await A.evaluate(() => nav('k')); await A.click('#kNew'); await A.fill('#wkN', name); await A.fill('#wkR', rate); await A.fill('#wkF', fri);
      if (from) await A.fill('#wkD', from);
      await A.click('#wkOk'); await closed(A);
    };
    await addW('عامل تجربة أ', '250', '300', '2026-10-10');
    await addW('عامل تجربة ب', '200', '200', '2026-10-10');
    eq('العمال اتضافوا', await A.$$eval('#main .row .m b', b => b.map(x => x.textContent)), ['عامل تجربة أ', 'عامل تجربة ب']);
    /* ربط الشيت */
    await A.evaluate(() => nav('s'));
    eq('قبل الربط: كارت ربط الشيت ظاهر', !!(await A.$('#sheetCard')), true);
    await A.click('#sHelp'); await A.waitForSelector('#hpCopy');
    const code = await A.evaluate(() => payScript());
    gas.load(code);
    await A.click('#hpX');
    await A.fill('#sUrl', 'https://script.google.com/macros/s/TEST-PAY/exec?x=1 '); await A.click('#sLink');
    await A.waitForFunction(() => S.u && !$('#sheetCard'), null, {timeout: 15000});
    await settle_(A);
    eq('اتربط واتبعت كل حاجة للشيت', [await A.evaluate(() => S.u), rowsOf(gas).length > 0, await A.evaluate(() => pending().length)], [PAY_URL, true, 0]);
    eq('doGet بيرد locked', JSON.parse(gas.get()), {ok: false, error: 'locked'});
    eq('مفتاح غلط بيترفض', JSON.parse(gas.post(JSON.stringify({key: 'WRONG-KEY-XX', action: 'ping'}))).error, 'key');
    const KEY = await A.evaluate(() => S.k);
    eq('ping: الشيت بتاع المرتبات', JSON.parse(gas.post(JSON.stringify({key: KEY, action: 'ping'}))).app, 'fo-pay');
    const logRow = rowsOf(gas).find(r => r[1] === 'log');
    gas.post(JSON.stringify({key: KEY, action: 'push', rows: [{id: logRow[0], kind: 'log', upd: Date.now() + 99999, data: {txt: 'تلاعب'}}]}));
    eq('سطر السجل مبيتعدلش في الشيت', JSON.parse(rowsOf(gas).find(r => r[0] === logRow[0])[11]).txt.includes('تلاعب'), false);
    eq('الشيت بيتقري بالعين: النوع، العامل، التاريخ، المبلغ، مين', rowsOf(gas).find(r => r[1] === 'wk').slice(5, 10), ['عامل', 'عامل تجربة أ', '2026-10-10', 250, 'مشرف تجربة 1']);
    eq('الكود مفيهوش أي لينك أو مفتاح', [code.includes('script.google.com/macros'), code.includes(KEY)], [false, false]);

    console.log('\n٣) النهارده: الكل يوم + يوم ونص');
    const wk = ['2026-10-10', '2026-10-11', '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15'];
    for (const d of wk) { await A.evaluate(d => nav('t/' + d, true), d); await A.click('#allDay'); }
    eq('الكل يوم: اتسجل 12 يوم', await A.evaluate(() => Object.values(S.recs).filter(r => r.k === 'day').length), 12);
    eq('الزرار بيتقفل لما الكل يتسجل', await A.$eval('#allDay', b => b.disabled), true);
    await A.evaluate(() => nav('t/2026-10-11', true));
    await A.click('#main .wr:nth-child(2) .ub button[data-u="1.5"]');
    eq('يوم ونص لعامل ب يوم الأحد وجنبه اسم اللي سجّل', await A.textContent('#main .wr:nth-child(2) small'), 'يوم ونص · مشرف تجربة 1 9:00 ص');
    /* سلفة من النهارده */
    await A.click('#qAdv'); await A.click('#pkW .chip:nth-child(1)'); await A.fill('#avA', '200'); await A.click('#avOk'); await closed(A);
    await settle_(A);

    console.log('\n٤) شريك على موبايل تاني باللينك');
    const link = await A.evaluate(() => joinLink());
    eq('لينك الربط شكله صح', /payroll\.html#payjoin=[\w-]+$/.test(link), true);
    const B = await device(browser, base, gas, 'payroll.html' + link.slice(link.indexOf('#')), at('2026-10-15T09:30:00'));
    pages.push(B);
    await B.waitForSelector('.gate .chip', {timeout: 15000});
    eq('الشريك شايف اسم المشرف الأول', await B.$$eval('.gate .chip', b => b.map(x => x.textContent)), ['مشرف تجربة 1']);
    await B.click('#lgNew'); await B.fill('#lgN', 'مشرف تجربة 2'); await B.fill('#lgP', '5678'); await B.click('#lgGo');
    await B.waitForSelector('#tabs button');
    eq('الشريك شايف نفس العمال والأيام', await B.evaluate(() => [idx().W.size, idx().day.size, idx().adv.length]), [2, 12, 1]);
    await B.evaluate(() => nav('t/2026-10-12', true));
    await B.click('#main .wr:nth-child(1) .ub button[data-u="0.5"]');
    await settle_(B); await settle_(A);
    eq('التعديل وصل للموبايل الأول باسم الشريك', await A.evaluate(() => { const r = idx().day.get([...idx().W.keys()][0] + '|2026-10-12'); return [r.u, r.by, r.rate]; }), [0.5, 'مشرف تجربة 2', 25000]);
    await A.evaluate(() => nav('l', true));
    const logTxt = await A.textContent('#main');
    eq('السجل: مين غيّر إيه ومن كام لكام', logTxt.includes('مشرف تجربة 2 غيّر الاتنين') && logTxt.includes('من "يوم" لـ "نص"'), true);
    eq('السجل: الكل يوم وسلفة وإضافة عامل', ['علّم الكل "يوم"', 'سجّل سلفة لـ عامل تجربة أ 200', 'ضاف عامل جديد: عامل تجربة ب'].map(t => logTxt.includes(t)), [true, true, true]);
    /* تعديل السلفة من الشريك */
    await B.evaluate(() => nav('w', true)); await B.click('#main tr[data-w]:nth-child(1)'); await B.click('#modal [data-adv]');
    await B.fill('#avA', '300'); await B.click('#avOk'); await B.waitForTimeout(150);
    await settle_(B); await settle_(A); await A.evaluate(() => drawLog());
    eq('السجل: "غيّر سلفة من 200 لـ 300"', (await A.textContent('#main')).includes('مشرف تجربة 2 عدّل سلفة عامل تجربة أ') && (await A.textContent('#main')).includes('المبلغ من 200 لـ 300'), true);

    console.log('\n٥) الأسبوع والقفل والقبض');
    await addW('عامل تجربة ج', '100', '0', '2026-10-14');
    await A.evaluate(() => nav('w', true));
    eq('الجمعة نادرة: مفيش زرار جمعة في الأسبوع', await A.$('#friT'), null);
    /* أسبوع قديم كان متعلّم "الجمعة شغل" (قبل التعديل) بيفضل يتحسب ويبان */
    await A.evaluate(() => { put('wst', {id: 'ws_2026-10-15', thu: '2026-10-15', fri: 'work'}); commit(); drawWeek(); });
    eq('أسبوع متعلّم جمعة شغل قبل كده: بيبان علامته', (await A.textContent('#friT')).trim(), 'الجمعة شغل ✓');
    eq('زرار قفّل الأسبوع اتشال، وزرار قبض ظاهر والأسبوع مفتوح', [await A.$('#lockW'), (await A.$$('#main [data-pay]')).length > 0], [null, true]);
    await A.evaluate(() => nav('t/2026-10-14', true)); await A.click('#allDay');
    await A.evaluate(() => nav('t/2026-10-15', true)); await A.click('#main .wr:nth-child(3) .ub button[data-u="0"]');
    await A.evaluate(() => nav('w', true));
    /* أ: 5.5 يوم × 250 + جمعة 300 − سلفة 300 = 1,375؛ ب: 6.5 × 200 + 200 = 1,500؛ ج: يوم × 100 = 100 */
    const nets = await A.evaluate(() => { const c = calcWeek(idx(), '2026-10-15'); return Object.values(c.rows).map(r => [r.name, r.net]); });
    eq('الصافي لكل عامل', nets, [['عامل تجربة أ', 137500], ['عامل تجربة ب', 150000], ['عامل تجربة ج', 10000]]);
    eq('إجمالي "هيخرج من المصنع"', await A.textContent('.panel .p1 b'), '2,975');
    /* القبض في أسبوع مفتوح: بيسأل قبل ما يتسجل، و"✓ قبض" بتلغيه بدوسة */
    await A.click('#main [data-pay]'); await A.waitForSelector('#aN'); await A.click('#aN'); await closed(A);
    eq('قبض: "لأ" في السؤال مبيسجلش حاجة', await A.evaluate(() => idx().pd.size), 0);
    await A.click('#main [data-pay]'); await A.click('#aY');
    await A.waitForSelector('#main [data-unpay]');
    eq('أسبوع مفتوح: القبض اتسجل وبقى زرار يتلغي', await A.evaluate(() => idx().pd.size), 1);
    await A.click('#main [data-unpay]'); await A.click('#aY');
    await A.waitForFunction(() => idx().pd.size === 0);
    eq('أسبوع مفتوح: إلغاء القبض رجّع زرار قبض', [(await A.$$('#main [data-pay]')).length, await A.$('#main [data-unpay]')], [3, null]);
    await A.click('#main tr[data-w]:nth-child(3)'); await A.waitForSelector('#wsPay');
    eq('تفاصيل العامل في أسبوع مفتوح: زرار القبض موجود', (await A.textContent('#wsPay')).includes('قبض'), true);
    await A.click('#wsX'); await closed(A);
    await A.evaluate(() => { lockWeek('2026-10-15', false); commit(); nav('w/2026-10-15', true); });
    eq('بعد القفل: زرار قبض لكل عامل', (await A.$$('#main [data-pay]')).length, 3);
    await A.click('#main [data-pay]'); await A.click('#aY'); await A.waitForSelector('#main tr[data-w]:nth-child(1) .paid');
    /* الصافي اتغير بعد القبض: "⚠ كان" بيفتح التفاصيل وفيها "سلّمه الفرق" */
    await A.evaluate(() => { const id = [...idx().W.keys()][0]; put('bon', {id: 'b_tdiff', w: id, thu: '2026-10-15', amt: 5000}); touched('2026-10-15'); commit(); render(); });
    await A.click('#main [data-unpay]'); await A.waitForSelector('#wsDiff');
    eq('فرق بعد القبض: زرار سلّمه الفرق 50', (await A.textContent('#wsDiff')).includes('50'), true);
    await A.click('#wsDiff'); await A.click('#aY'); await A.waitForSelector('#wsPay');
    eq('بعد تسليم الفرق: القبض = الصافي الجديد', await A.evaluate(() => { const id = [...idx().W.keys()][0]; return idx().pd.get('2026-10-15|' + id).amt === calcWeek(idx(), '2026-10-15').rows[id].net; }), true);
    await A.click('#wsX'); await closed(A);
    await A.evaluate(() => { put('bon', {id: 'b_tdiff', del: true}); touched('2026-10-15'); commit(); render(); });
    await A.click('#main [data-unpay]'); await A.waitForSelector('#wsDiff');
    await A.click('#wsDiff'); await A.click('#aY'); await A.waitForSelector('#wsPay');
    eq('بعد رجوع الفرق: القبض رجع زي الصافي', await A.evaluate(() => { const id = [...idx().W.keys()][0]; return idx().pd.get('2026-10-15|' + id).amt; }), 137500);
    await A.click('#wsX'); await closed(A);
    eq('القبض اتعلّم باسم اللي سلّم', (await A.textContent('#main tr[data-w]:nth-child(1) .paid')).includes('مشرف تجربة 1'), true);
    await settle_(A); await settle_(B); await B.evaluate(() => nav('a', true));
    eq('الأرشيف عند الشريك: الأسبوع مقفول وقبض 1 من 3', [await B.textContent('#main .row .m b'), (await B.textContent('#main .row .a small')).trim()], ['أسبوع الخميس 15‏/‏10 · الحالي', 'قبض 1 من 3']);
    await B.evaluate(() => nav('t/2026-10-15', true));
    eq('النهارده بعد القفل: الأزرار مقفولة', await B.$eval('#main .ub button', b => b.disabled), true);

    console.log('\n٦) دخول على موبايل جديد بالرقم السري');
    const C = await device(browser, base, gas, 'payroll.html' + link.slice(link.indexOf('#')), at('2026-10-15T10:00:00'));
    pages.push(C);
    await C.waitForSelector('.gate .chip', {timeout: 15000});
    eq('الاسمين ظاهرين و"اسم جديد" لسه موجود (فيه مكان لتالت)', [await C.$$eval('.gate .chip', b => b.map(x => x.textContent)), !!(await C.$('#lgNew'))], [['مشرف تجربة 1', 'مشرف تجربة 2'], true]);
    await C.click('.gate .chip[data-s]'); await C.fill('#lgP', '9999'); await C.waitForTimeout(300);
    eq('رقم غلط بيترفض', await C.textContent('#lgErr'), 'الرقم ده غلط');
    await C.fill('#lgP', '1234'); await C.waitForSelector('#tabs button');
    eq('الرقم الصح بيدخل وعلى نفس الموبايل مبيطلبش تاني', await C.evaluate(() => { load(); return myName(); }), 'مشرف تجربة 1');

    console.log('\n٧) القفل التلقائي بعد الجمعة + المرحّل');
    /* الأسبوع الجاي: ب سلفة كبيرة، وأيام ناقصة */
    await A.clock.setFixedTime(at('2026-10-18T12:00:00'));
    await A.evaluate(() => nav('t/2026-10-17', true)); await A.click('#allDay');
    await A.click('#qAdv'); await A.click('#pkW .chip:nth-child(2)'); await A.fill('#avA', '700'); await A.click('#avOk'); await closed(A);
    await settle_(A);
    eq('قبل ما الجمعة تعدي: الأسبوع مفتوح', await A.evaluate(() => idx().lk.has('2026-10-22')), false);
    await A.clock.setFixedTime(at('2026-10-24T08:00:00'));
    await settle_(A); await A.waitForTimeout(200); await settle_(A);
    const auto = await A.evaluate(() => { const l = idx().lk.get('2026-10-22'), c = calcWeek(idx(), '2026-10-22'), b = Object.values(c.rows).find(r => r.name === 'عامل تجربة ب'); return [!!l, l && l.auto, l && l.by, b.wages, b.net, b.carryOut, idx().day.get(b.w + '|2026-10-19').u, idx().day.get(b.w + '|2026-10-19').by]; });
    eq('اتقفل تلقائي، والأيام الناقصة غياب باسم "تلقائي"، وب عليه مرحّل', auto, [true, true, 'تلقائي', 20000, 0, 50000, 0, 'تلقائي']);
    await settle_(B);
    eq('الشريك شاف القفل التلقائي', await B.evaluate(() => idx().lk.get('2026-10-22').auto), true);
    eq('المرحّل بيظهر في الأسبوع اللي بعده', await A.evaluate(() => { const c = calcWeek(idx(), '2026-10-29'), b = Object.values(c.rows).find(r => r.name === 'عامل تجربة ب'); return b.carryIn; }), 50000);
    eq('الشيت: كل حركة مرة واحدة', new Set(rowsOf(gas).map(r => r[0])).size, rowsOf(gas).length);

    console.log('\n٨) من غير نت');
    B.ctx.netDown = true;
    await B.clock.setFixedTime(at('2026-10-24T09:00:00'));
    await B.evaluate(() => nav('t/2026-10-24', true)); await B.click('#allDay');
    await B.evaluate(() => sync()); await B.waitForTimeout(300);
    eq('الحركة اتحفظت على الموبايل ومستنية', await B.evaluate(() => [pending().length > 0, online]), [true, false]);
    B.ctx.netDown = false; await settle_(B); await settle_(A);
    eq('أول ما النت رجع اتبعتت ووصلت', await A.evaluate(() => [...idx().day.values()].filter(d => d.date === '2026-10-24').length), 3);

    console.log('\n٩) التعديل بعد القفل وإعادة الحساب');
    await A.clock.setFixedTime(at('2026-10-24T11:00:00'));
    await A.evaluate(() => nav('w/2026-10-15', true));
    await A.click('#main tr[data-w]:nth-child(1)'); await A.waitForSelector('#modal .dr');
    eq('تفاصيل العامل: 6 أيام كل يوم ومين سجّله، وقسم السلف فيه "من مين"', await A.evaluate(() => [$$('#modal .dr').length, $('#modal .dr small').textContent.includes('مشرف تجربة'), $('#modal .ar small').textContent.includes('من مشرف تجربة')]), [6, true, true]);
    await A.click('#modal .dr[data-d="2026-10-10"] .ub button[data-u="0"]'); await A.waitForSelector('#modal .days');
    const aw = await A.evaluate(() => { const id = [...idx().W.values()].find(w => w.name === 'عامل تجربة أ').id, r = calcWeek(idx(), '2026-10-15').rows[id], p = idx().pd.get('2026-10-15|' + id); return [r.net, p.amt, idx().lk.get('2026-10-15').snap.rows[id].net, idx().lk.get('2026-10-15').closer]; });
    eq('تغيير يوم في أسبوع مقفول: الصافي اتحسب تاني (−250) واللقطة اتحدّثت واسم اللي قفل فضل', aw, [112500, 137500, 112500, 'مشرف تجربة 1']);
    eq('عامل اتعلّم إنه قبض والرقم اتغير: تحذير', (await A.textContent('#modal')).includes('اتعلّم إنه قبض 1,375 والصافي دلوقتي 1,125'), true);
    await A.click('#wsX');
    eq('الأسبوع في الأرشيف بيتحدّث: الإجمالي بقى 2,725', await A.evaluate(() => calcWeek(idx(), '2026-10-15').total), 297500 - 25000);
    /* سلفة كبيرة بعد القفل عند "ب": بتترحّل، والأسبوع المقفول اللي بعده بيتعدّل معاه */
    const bId = await A.evaluate(() => [...idx().W.values()].find(w => w.name === 'عامل تجربة ب').id);
    const c22 = await A.evaluate(id => { const r = calcWeek(idx(), '2026-10-22').rows[id]; return [r.carryIn, r.carryOut]; }, bId);
    await A.click('#main tr[data-w]:nth-child(2)'); await A.waitForSelector('#wsAdv');
    await A.click('#wsAdv'); await A.fill('#avA', '2000'); await A.click('#avOk');
    await A.waitForSelector('#modal .days');
    eq('قبل التعديل: ب ماكانش عليه مرحّل داخل الأسبوع التاني', c22, [0, 50000]);
    eq('بعد سلفة 2,000 في أسبوع مقفول: الأسبوع ده عليه 500، والأسبوع المقفول اللي بعده بيتعدل (المرحّل 500 دخل)', await A.evaluate(id => { const a = calcWeek(idx(), '2026-10-15').rows[id], b = calcWeek(idx(), '2026-10-22').rows[id]; return [a.net, a.carryOut, b.carryIn, b.carryOut]; }, bId), [0, 50000, 50000, 100000]);
    eq('السجل بيقول إنه بعد القفل', await A.evaluate(() => idx().log.some(l => l.txt.includes('سجّل سلفة لـ عامل تجربة ب 2,000') && l.txt.includes('بعد القفل'))), true);
    await A.click('#wsX');
    /* الجمعة في الأسبوع المقفول التاني: بتفتح كارت فرق الجمعة في الأسبوع الحالي */
    await A.evaluate(() => nav('w/2026-10-22', true));
    await A.evaluate(() => { put('wst', {id: 'ws_2026-10-22', thu: '2026-10-22', fri: 'work'}); touched('2026-10-22'); commit(); drawWeek(); }); await A.waitForTimeout(150);
    eq('تغيير الجمعة في أسبوع مقفول بيعيد حسابه (جمعة شغل بقت في اللقطة)', await A.evaluate(() => [idx().lk.get('2026-10-22').snap.fri, Object.values(idx().lk.get('2026-10-22').snap.rows).some(r => r.fridayPay > 0)]), ['work', true]);
    await A.evaluate(() => nav('w', true));
    eq('كارت فرق الجمعة ظهر في الأسبوع الحالي', (await A.textContent('#main')).includes('جمعة 23') || (await A.textContent('#main')).includes('اتدفعت مع الخميس اللي فات'), true);
    const aId = await A.evaluate(() => [...idx().W.values()].find(w => w.name === 'عامل تجربة أ').id);
    await A.click(`#main .ub button[data-fd="${aId}"][data-u="0"]`); await A.waitForTimeout(150);
    eq('علّمنا "أ" مجاش: أجر جمعته (300) اتخصم من الأسبوع الحالي (مرتبه يوم واحد بس فاتحول مرحّل 50)', await A.evaluate(id => { const r = calcWeek(idx(), '2026-10-29').rows[id]; return [r.prevFridayDelta, r.net, r.carryOut]; }, aId), [30000, 0, 5000]);
    eq('السجل: مجاش', await A.evaluate(() => idx().log.some(l => l.txt.includes('"مجاش"') && l.txt.includes('هيتخصم 300'))), true);

    console.log('\n١٠) السلف القديمة من شاشة العمال');
    await A.evaluate(id => { ['2026-10-25', '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29'].forEach(d => put('day', {id: 'd_' + id + '_' + d, w: id, date: d, u: 1, rate: 25000})); commit(); }, aId);
    await A.evaluate(id => oldModal(id), aId);
    await A.click('#olAdd'); await A.fill('#oeA', '1000'); await A.click('#oeOk'); await A.waitForSelector('#olMode');
    await A.click('#olMode button[data-v=fixed]'); await A.fill('#olA', '100'); await A.click('#olSave'); await A.waitForTimeout(150);
    eq('سلفة قديمة 1,000 وقاعدة 100 كل أسبوع', await A.evaluate(id => [oldLeftNow(id) > 0, idx().rule.get(id).mode, idx().rule.get(id).amt, idx().old.length], aId), [true, 'fixed', 10000, 1]);
    await A.evaluate(() => { closeModal(); nav('w', true); });
    const od1 = await A.evaluate(id => { const r = calcWeek(idx(), '2026-10-29').rows[id]; return [r.oldBefore, r.oldApplied, r.oldLeft]; }, aId);
    eq('الأسبوع الحالي: اتخصم 100 والباقي 900', od1, [100000, 10000, 90000]);
    await A.click(`#main tr[data-w="${aId}"]`); await A.click('#wsOld'); await A.click('#wdSkip'); await A.waitForSelector('#modal .days');
    eq('متخصمش الأسبوع ده: الخصم صفر والباقي زي ما هو', await A.evaluate(id => { const r = calcWeek(idx(), '2026-10-29').rows[id]; return [r.oldApplied, r.oldLeft, r.oldSkip]; }, aId), [0, 100000, true]);
    await A.click('#wsOld'); await A.fill('#wdA', '250'); await A.click('#wdAmt'); await A.waitForSelector('#modal .days');
    eq('رقم تاني للأسبوع ده: 250', await A.evaluate(id => calcWeek(idx(), '2026-10-29').rows[id].oldApplied, aId), 25000);
    await A.click('#wsOld'); await A.click('#wdRule'); await A.waitForSelector('#modal .days');
    eq('زي القاعدة: رجع 100', await A.evaluate(id => calcWeek(idx(), '2026-10-29').rows[id].oldApplied, aId), 10000);
    await A.click('#wsX');
    eq('السجل بيقول مين غيّر طريقة الخصم', await A.evaluate(() => idx().log.some(l => l.txt.includes('غيّر طريقة خصم السلف القديمة') && l.txt.includes('مبلغ ثابت 100'))), true);
    await settle_(A); await settle_(B);
    eq('الشريك شايف السلف القديمة والقاعدة', await B.evaluate(id => [idx().old.length, idx().rule.get(id).mode], aId), [1, 'fixed']);

    console.log('\n١١) الأرشيف: كل الأسابيع متجمعة في شهور بإجمالي كل أسبوع وشهر');
    eq('الشهور باليوم: كل يوم في شهره، والأسبوع اللي في شهرين بيتقسم، والسلف جزء من المرتبات', await A.evaluate(() => {
      const lk = (t, rows) => ({k: 'lk', id: 'lk_' + t, thu: t, snap: {total: 0, rows}});
      const r = {w: 'tw', name: 'تجريبي', days: {'2026-10-31': 1, '2026-11-01': 1, '2026-11-02': 1, '2026-11-03': 0.5}, units: 3.5, daysPay: 35000, fridayPay: 10000, bonus: 5000, advances: 2000, oldApplied: 1000, net: 47000};
      const m = archiveMonths(buildIdx([lk('2026-09-24', {}), lk('2026-11-05', {tw: r})]));
      return m.map(x => [x.ym, x.weeks.length, x.wages, x.adv, x.cash, x.days, x.weeks.map(w => [w.thu, w.inM, w.split])]); }),
      [['2026-09', 1, 0, 0, 0, 0, [['2026-09-24', 7, false]]], ['2026-10', 1, 10000, 0, 10000, 1, [['2026-11-05', 2, true]]], ['2026-11', 1, 40000, 3000, 37000, 3, [['2026-11-05', 5, true]]]]);
    await A.evaluate(() => nav('a', true));
    eq('شاشة الأرشيف: كل أسبوع ظاهر في شهره وقدامه المبلغ، وقدام كل شهر إجماليه', await A.evaluate(() => { const ms = archiveMonths(idx()); return [$$('#main .mo').length === ms.length, $$('#main .row[data-thu]').length === ms.reduce((s, m) => s + m.weeks.length, 0), $$('#main .mh .money').length === ms.length, $$('#main .row[data-thu] .money').length === $$('#main .row[data-thu]').length, $$('#main .mo')[0].classList.contains('shut')]; }), [true, true, true, true, false]);
    eq('إجمالي الشهر = مجموع نصيب أسابيعه، واتقبض = المرتبات − السلف', await A.evaluate(() => archiveMonths(idx()).every(m => m.wages === m.weeks.reduce((s, w) => s + w.part.wages, 0) && m.cash === m.wages - m.adv)), true);
    eq('مجموع الشهور = مجموع مرتبات كل الأسابيع (مفيش يوم ضاع ولا اتحسب مرتين)', await A.evaluate(() => { const I = idx(), ms = archiveMonths(I), th = new Set(ms.flatMap(m => m.weeks.map(w => w.thu))); let t = 0; th.forEach(x => Object.values(calcWeek(I, x).rows).forEach(r => { t += r.wages - (r.prevFridayDelta || 0); })); return ms.reduce((s, m) => s + m.wages, 0) === t; }), true);
    await A.evaluate(() => { document.querySelector('#main .mh').click(); });
    eq('دوسة على الشهر بتقفله، ودوسة تانية بتفتحه', await A.evaluate(() => { const s = document.querySelector('#main .mo'), a = s.classList.contains('shut'); document.querySelector('#main .mh').click(); return [a, s.classList.contains('shut')]; }), [true, false]);
    /* العامل اللي مشى يفضل ظاهر في الأرشيف وفي أسابيعه القديمة */
    const gone = await A.evaluate(() => { const I = idx(), l = [...I.lk.values()].filter(x => x.snap && Object.keys(x.snap.rows).length).sort((a, b) => a.thu.localeCompare(b.thu))[0], id = Object.keys(l.snap.rows)[0], name = l.snap.rows[id].name; put('wk', {id, st: 'gone'}); commit(); nav('a', true); return {id, name, thu: l.thu}; });
    eq('العامل اللي مشى: لسه بيظهر في أسبوعه القديم المقفول', await A.evaluate(g => { const c = calcWeek(idx(), g.thu); return [!!c.rows[g.id], idx().W.get(g.id).st]; }, gone), [true, 'gone']);
    await A.evaluate(() => { document.querySelector('#main .row[data-ms]').click(); });
    eq('"كل عامل خد كام في الشهر": اللي مشى ظاهر وعليه علامة مشى', await A.evaluate(g => { const t = $('#modal').textContent; return [t.includes(g.name), t.includes('مشى'), t.includes('الإجمالي')]; }, gone), [true, true, true]);
    await A.click('#msX');
    await A.evaluate(id => { put('wk', {id, st: 'on'}); commit(); }, gone.id);
    await settle_(A);

    console.log('\n١٢) تسهيلات التسجيل: زي امبارح، الأيام الناقصة، الأسابيع الفاضية، السجل');
    const D = await device(browser, base, makeGas({noDrive: true}), 'payroll.html', at('2026-10-21T09:00:00'));
    pages.push(D);
    await D.click('#lgNew'); await D.fill('#lgN', 'مشرف تجربة 4'); await D.fill('#lgP', '4321'); await D.click('#lgGo'); await D.waitForSelector('#tabs button');
    eq('قبل ربط الشيت: تنبيه أحمر في النهارده', !!(await D.$('#goLink')), true);
    for (const n of ['عامل د1', 'عامل د2', 'عامل د3']) {
      await D.evaluate(() => nav('k')); await D.click('#kNew'); await D.fill('#wkN', n); await D.fill('#wkR', '200'); await D.fill('#wkF', '0'); await D.fill('#wkD', '2026-09-20'); await D.click('#wkOk'); await closed(D);
    }
    await D.evaluate(() => { if (autoClose()) { save(); } });
    eq('عامل بتاريخ قديم: الأسابيع الفاضية اللي فاتت متقفلتش بأصفار', await D.evaluate(() => [idx().lk.size, idx().log.some(l => l.by === 'تلقائي')]), [0, false]);
    await D.evaluate(() => nav('t/2026-10-17', true)); await D.click('#allDay');
    await D.evaluate(() => nav('t/2026-10-18', true)); await D.click('#allDay'); await D.click('#main .wr:nth-child(2) .ub button[data-u="0"]');
    await D.evaluate(() => nav('t/2026-10-19', true));
    eq('زرار "زي امبارح" اتشال وبداله "الجمعة ▾"', [!!(await D.$('#sameY')), (await D.$eval('#friB', b => b.textContent)).trim()], [false, 'الجمعة ▾']);
    await D.click('#allDay');
    await D.click('#main .wr:nth-child(1) .ub button[data-u="1"]');
    eq('دوسة تانية على "يوم" المتعلم بتلغيه (العامل يرجع "لسه")', await D.evaluate(() => { const id = [...idx().W.keys()][0]; return [idx().day.has(id + '|2026-10-19'), $('#main .wr:nth-child(1)').classList.contains('todo'), $$('#main .wr:nth-child(1) .ub button.on').length, idx().log.some(l => l.txt.includes('لغى تسجيل'))]; }), [false, true, 0, true]);
    await D.click('#main .wr:nth-child(1) .ub button[data-u="1"]');
    eq('دوسة تالتة بترجّعه "يوم"', await D.evaluate(() => idx().day.get([...idx().W.keys()][0] + '|2026-10-19').u), 1);
    await D.evaluate(() => nav('t/2026-10-21', true));
    eq('شريط الأيام: السبت/الأحد/الاتنين اتسجلوا (أخضر)، التلات لسه (أحمر)', await D.$$eval('#main .wk button', b => b.map(x => x.className.replace(/ on/, ''))), ['s-ok', 's-ok', 's-ok', 's-e', 's-e', 's-f']);
    await D.click('#main .wk button[data-go="2026-10-20"]');
    eq('دوسة على اليوم الناقص بتفتحه', await D.evaluate(() => location.hash), '#t/2026-10-20');
    await D.click('#allDay');
    eq('الرسالة بتظهر تحت ومش بتغطي التاريخ', await D.evaluate(() => $('#toast').getBoundingClientRect().top > $('.wk').getBoundingClientRect().bottom + 200), true);
    await D.click('#friB'); await D.waitForSelector('#frW');
    eq('الجمعة: النافذة فيها كل العمال وعلى جمعة بعد الخميس (مقدّم)', await D.evaluate(() => [$$('#frW .chip').length, $$('#frW .chip.on').length, $('#modal h3 small').textContent.includes(dayFull('2026-10-23'))]), [3, 0, true]);
    await D.click('#frW .chip:nth-child(1)'); await D.click('#frW .chip:nth-child(3)'); await D.click('#frOk'); await closed(D);
    eq('الجمعة: أجرة الجمعة اتضافت على قبض الخميس ده للي اتعلموا بس، والزرار عليه العدد', await D.evaluate(() => { const c = calcWeek(idx(), '2026-10-22'), ids = [...idx().W.keys()]; return [ids.map(id => c.rows[id].fridayPay), $('#friB').textContent.trim(), [...idx().day.values()].some(d => d.date === '2026-10-23')]; }), [[20000, 0, 20000], 'الجمعة (2) ▾', false]);
    eq('الجمعة المقدّمة: مفيش "جه/مجاش" ولا فرق الأسبوع الجاي', await D.evaluate(() => { const n = calcWeek(idx(), '2026-10-29'); return [friCard(idx(), '2026-10-29', calcWeek(idx(), '2026-10-29')), Object.values(n.rows).every(r => !r.prevFridayDelta)]; }), ['', true]);
    await D.click('#friB'); await D.waitForSelector('#frW');
    eq('الجمعة: اللي اتعلموا ظاهرين متعلمين', await D.evaluate(() => $$('#frW .chip.on').length), 2);
    await D.click('#frW .chip:nth-child(1)'); await D.click('#frOk'); await closed(D);
    eq('الجمعة: شيل العلامة بيشيل أجرتها', await D.evaluate(() => { const c = calcWeek(idx(), '2026-10-22'); return [...idx().W.keys()].map(id => c.rows[id].fridayPay); }), [0, 0, 20000]);
    await D.evaluate(() => nav('l', true));
    eq('السجل: الأسامي الكتير بتتلم في "(3 عمال ▾)" والوقت لوحده', await D.evaluate(() => [!!$('#main button[data-x]'), $('#main button[data-x]').textContent, !!$('#main .lg .tm'), $('#main .lg .who').textContent]), [true, '3 عمال ▾', true, 'مشرف تجربة 4']);
    await D.click('#lgF button[data-c]');
    eq('فلتر "التعديلات والمسح بس" بيعرض التغيير بس', await D.evaluate(() => $$('#main .lg').length > 0 && $$('#main .lg').every(x => x.classList.contains('chg') || x.classList.contains('del'))), true);
    await D.evaluate(() => nav('w', true));
    eq('الأسبوع: صف الإجمالي تحت الجدول', await D.evaluate(() => [!!$('#main tfoot'), $('#main tfoot td.net').textContent]), [true, await D.evaluate(() => fmt(calcWeek(idx(), '2026-10-22').total))]);

    await D.evaluate(() => nav('w', true));
    eq('"ابدأ الأسبوع الجديد" مقفول لحد ما الكل يقبض', [await D.$eval('#nextW', b => b.disabled), (await D.textContent('#nextW')).includes('السبت 24')], [true, true]);
    for (let i = 0; i < 3; i++) { await D.click('#main [data-pay]'); await D.click('#aY'); await D.waitForFunction(n => document.querySelectorAll('#main [data-pay]').length === n, 2 - i); }
    eq('بعد ما الكل قبض: الزرار اشتغل', await D.$eval('#nextW', b => b.disabled), false);
    await D.click('#nextW'); await D.waitForSelector('#aY'); await D.click('#aY');
    await D.waitForFunction(() => idx().lk.has('2026-10-22'));
    eq('الأسبوع اتقفل وراح الأرشيف والأسبوع الشغال بقى اللي بعده', await D.evaluate(() => [liveThu(), $('.dnav span').textContent.includes('29'), calcWeek(idx(), '2026-10-22').closed]), ['2026-10-29', true, true]);
    await D.evaluate(() => nav('t', true));
    eq('بعد النقل: النهارده بيفتح على سبت الأسبوع الجديد والأيام مفتوحة', await D.evaluate(() => [$('#main .lbl b').textContent.includes(dm('2026-10-24')), $$('#main .wk button').filter(b => !b.disabled).length, !!$('#allDay'), !$('#main .ub button').disabled]), [true, 6, true, true]);
    await D.click('#main .wr:nth-child(1) .ub button[data-u="1"]');
    eq('بعد النقل: يوم في الأسبوع الجديد اتسجل عليه', await D.evaluate(() => { const r = idx().day.get([...idx().W.keys()][0] + '|2026-10-24'); return [!!r, ownerThursday(r.date)]; }), [true, '2026-10-29']);
    await D.click('#qAdv'); await D.click('#pkW .chip:nth-child(2)'); await D.fill('#avA', '150'); await D.click('#avOk'); await closed(D);
    eq('بعد النقل: السلفة بتتسجل على الأسبوع الجديد مش المقفول', await D.evaluate(() => { const a = idx().adv.find(x => x.amt === 15000); return [a.date, calcWeek(idx(), '2026-10-29', true).rows[a.w].advances, calcWeek(idx(), '2026-10-22').rows[a.w].advances]; }), ['2026-10-24', 15000, 0]);
    await D.evaluate(() => nav('a', true));
    eq('الأرشيف فيه الأسبوع المقفول والكل قبض', await D.evaluate(() => $$('#main .row[data-thu="2026-10-22"] .a small')[0].textContent.trim()), 'قبض 3 من 3');

    console.log('\n١٢) مسح الأسبوع الحالي');
    await A.evaluate(() => nav('w', true));
    const before = await A.evaluate(() => [idx().dayBy.size > 0, idx().adv.filter(a => ownerThursday(a.date) === '2026-10-29').length, idx().W.size]);
    eq('زرار "امسح الأسبوع" اتشال من الشاشة (مكانه "ابدأ الأسبوع الجديد")', [await A.$('#wipeW'), !!(await A.$('#nextW'))], [null, true]);
    await A.evaluate(() => { wipeWeek(curThu()); }); await A.waitForSelector('#aY'); await A.click('#aY'); await A.waitForTimeout(200);
    eq('بعد المسح: مفيش أيام ولا سلف في الأسبوع ده، والعمال لسه موجودين', await A.evaluate(() => { const c = calcWeek(idx(), '2026-10-29'); return [Object.values(c.rows).every(r => r.units === 0 && r.advances === 0 && r.fridayPay === 0), idx().adv.filter(a => ownerThursday(a.date) === '2026-10-29').length, [...idx().day.values()].filter(d => d.date >= '2026-10-24').length, idx().W.size]; }), [true, 0, 0, before[2]]);
    eq('الأسبوع المقفول مبيتمسحش (مفيش زرار)', await A.evaluate(() => { nav('w/2026-10-22', true); return !$('#wipeW'); }), true);
    await settle_(A); await settle_(B);
    eq('المسح وصل للشريك والسجل فيه سطر المسح', await B.evaluate(() => [[...idx().day.values()].filter(d => d.date >= '2026-10-24').length, idx().log.some(l => l.txt.includes('مسح كل حركات أسبوع'))]), [0, true]);

    console.log('\n١٣) مسح السجل');
    await A.evaluate(() => nav('l', true));
    const nLog = await A.$$eval('#main .lg', x => x.length);
    await A.clock.setFixedTime(at('2026-10-24T11:30:00'));
    await A.click('#lgClr'); await A.waitForSelector('#aY'); await A.click('#aY'); await A.waitForTimeout(200);
    eq('بعد مسح السجل: مفيش غير سطر "مسح السجل"', [nLog > 3, await A.$$eval('#main .lg', x => x.map(e => e.textContent.includes('مسح السجل')))], [true, [true]]);
    await settle_(A); await settle_(B);
    await B.evaluate(() => nav('l', true));
    eq('الشريك السجل عنده اتمسح كمان', await B.$$eval('#main .lg', x => x.length), 1);
    const C2 = await device(browser, base, gas, 'payroll.html' + (await A.evaluate(() => joinLink())).replace(/^[^#]*/, ''), at('2026-10-24T12:00:00')); pages.push(C2);
    await C2.waitForSelector('.gate .chip', {timeout: 15000});
    eq('موبايل جديد بيتربط لوحده من اللينك والسجل القديم مش ظاهر', await C2.evaluate(async () => { await sync(); return [!!S.u, idx().log.filter(l => l.at > ((idx().lgclr || {}).cut || 0)).length]; }), [true, 1]);

    console.log('\n١٤) تبويب مصاريف: عهدة ومصروفات وسلف والصافي');
    await A.evaluate(() => nav('e', true));
    const advSum = await A.evaluate(() => idx().adv.filter(a => idx().W.has(a.w)).reduce((s, a) => s + a.amt, 0) / 100), advN = await A.evaluate(() => idx().adv.filter(a => idx().W.has(a.w)).length);
    const money = n => n.toLocaleString('en-US', {maximumFractionDigits: 2});
    const pd0 = await A.evaluate(() => [...idx().pd.values()].map(p => ({id: p.id, w: p.w, thu: p.thu, amt: p.amt})));
    eq('القبض بينزل من العهدة سطر لوحده ("قبض · الاسم") وفي إجمالي المرتبات', await A.evaluate(p => [!!document.querySelector(`#main .row[data-e="${p.id}"]`), document.querySelector(`#main .row[data-e="${p.id}"] b`).textContent.startsWith('－ قبض · '), $('#eTot b').textContent], pd0[0]), [true, true, money(pd0.reduce((s, p) => s + p.amt, 0) / 100)]);
    eq('إجمالي السلف فوق', await A.evaluate(() => $$('#eTot b')[1].textContent), money(advSum));
    await A.evaluate(ps => { ps.forEach(p => put('pd', {id: p.id, del: true})); commit(); drawExp(); }, pd0);
    eq('السلف اللي اتسجلت على العمال بتتخصم من العهدة لوحدها (الصافي بالسالب لسه مفيش عهدة)', [advN > 0, await A.textContent('.panel .p1 b')], [true, '-' + money(advSum)]);
    await A.click('#eCus'); await A.fill('#exA', '9000'); await A.fill('#exD', '2026-10-20'); await A.fill('#exN', 'عهدة تجربة'); await A.click('#exOk'); await A.waitForTimeout(150);
    await A.click('#eCus'); await A.fill('#exA', '3000'); await A.fill('#exD', '2026-11-02'); await A.click('#exOk'); await A.waitForTimeout(150);
    await A.click('#eExp'); await A.fill('#exA', '1250'); await A.fill('#exD', '2026-10-21'); await A.fill('#exN', 'بند تجربة'); await A.fill('#exT', 'مورد تجربة');
    eq('خانة "مين دفعها" فيها اسمي وأسماء المشرفين', [await A.inputValue('#exP'), await A.$$eval('#exC .chip', x => x.length)], ['مشرف تجربة 1', 2]);
    await A.click('#exC .chip:nth-child(2)'); await A.click('#exOk'); await A.waitForTimeout(150);
    eq('الصافي = العهدة − المصروفات − السلف', await A.textContent('.panel .p1 b'), money(12000 - 1250 - advSum));
    const row = await A.evaluate(() => { const r = [...document.querySelectorAll('#main .row')].find(x => x.textContent.includes('بند تجربة')); return r.textContent.replace(/\s+/g, ' '); });
    eq('سطر المصروف: البند ولمين ومين دفعه', [row.includes('مصروف · بند تجربة'), row.includes('لـ مورد تجربة'), row.includes('دفعه مشرف تجربة 2')], [true, true, true]);
    eq('سطر السلفة: اسم العامل ومين سجّلها', await A.evaluate(() => { const r = [...document.querySelectorAll('#main .row')].filter(x => x.textContent.includes('سلفة · ')); return [r.length, r[0].textContent.includes('دفعه مشرف')]; }), [advN, true]);
    await A.click('#eF button[data-v=cus]');
    eq('فلتر العهدة', await A.$$eval('#main .row', x => x.length), 2);
    await A.click('#eF button[data-v=exp]');
    eq('فلتر المصروفات فيه المصروف والسلف', await A.$$eval('#main .row', x => x.length), 1 + advN);
    await A.click('#eF button[data-v=all]');
    await A.evaluate(() => { [...document.querySelectorAll('#main .row')].find(x => x.textContent.includes('بند تجربة')).click(); });
    await A.fill('#exA', '2000'); await A.click('#exOk'); await A.waitForTimeout(150);
    eq('تعديل المصروف بيغيّر الصافي', await A.textContent('.panel .p1 b'), money(12000 - 2000 - advSum));
    /* تعديل سلفة من هنا بيغيّر العهدة */
    await A.evaluate(() => { [...document.querySelectorAll('#main .row')].find(x => x.textContent.includes('سلفة · ')).click(); });
    await A.waitForSelector('#avA'); const a0 = await A.inputValue('#avA'); await A.fill('#avA', '1'); await A.click('#avOk'); await A.waitForTimeout(250);
    eq('تعديل سلفة بيتعكس على الصافي', (await A.textContent('.panel .p1 b')) !== money(12000 - 2000 - advSum), true);
    await A.evaluate(() => { [...document.querySelectorAll('#main .row')].find(x => x.textContent.includes('سلفة · ')).click(); });
    await A.waitForSelector('#avA'); await A.fill('#avA', a0); await A.click('#avOk'); await A.waitForTimeout(250);
    eq('وبعد ما رجّعناها رجع زي ما كان', await A.textContent('.panel .p1 b'), money(12000 - 2000 - advSum));
    /* تعديل سلفة بالكامل (عامل وتاريخ ومبلغ) ومسحها من المصاريف */
    await A.evaluate(() => { [...document.querySelectorAll('#main .row')].find(x => x.textContent.includes('سلفة · ')).click(); });
    await A.waitForSelector('#avD');
    const adv0 = await A.evaluate(() => { const r = [...document.querySelectorAll('#main .row')].find(x => x.textContent.includes('سلفة · ')); const a = S.recs[r.dataset.e]; return {id: a.id, w: a.w, date: a.date, amt: a.amt}; });
    const other = await A.evaluate(w => [...idx().W.values()].find(x => x.id !== w && x.st === 'on').id, adv0.w);
    await A.click(`#pkW .chip[data-w="${other}"]`); await A.fill('#avA', '777'); await A.fill('#avD', '2026-10-21'); await A.click('#avOk'); await A.waitForTimeout(250);
    eq('تعديل سلفة كاملة: عامل جديد ومبلغ وتاريخ، والصافي اتغيّر', await A.evaluate(id => { const a = S.recs[id]; return [a.w !== undefined, a.amt, a.date]; }, adv0.id), [true, 77700, '2026-10-21']);
    eq('سطر التعديل في السجل بيقول إيه اتغيّر', await A.evaluate(() => idx().log.some(l => l.txt.includes('عدّل سلفة') && l.txt.includes('المبلغ من') && l.txt.includes('التاريخ من'))), true);
    const netBefore = await A.textContent('.panel .p1 b');
    await A.evaluate(id => { document.querySelector(`#main .row[data-e="${id}"]`).click(); }, adv0.id);
    await A.waitForSelector('#avDel'); await A.click('#avDel'); await A.waitForSelector('#aY'); await A.click('#aY'); await A.waitForTimeout(250);
    eq('مسح سلفة من المصاريف: السطر اختفى والصافي زاد بقيمتها', await A.evaluate(([id, nb]) => [!document.querySelector(`#main .row[data-e="${id}"]`), $('.panel .p1 b').textContent !== nb], [adv0.id, netBefore]), [true, true]);
    await A.click('#eF button[data-v=all]');
    await A.evaluate(o => { put('adv', {id: o.id, del: false, w: o.w, date: o.date, amt: o.amt}); commit(); drawExp(); }, adv0);
    await A.evaluate(() => { const w = [...idx().W.keys()][0]; put('pd', {id: 'pd_2026-10-22_' + w, w, thu: '2026-10-22', amt: 50000, date: '2026-10-22'}); commit(); drawExp(); });
    eq('قبض عامل بينزّل الصافي بمبلغه', await A.textContent('.panel .p1 b'), money(12000 - 2000 - advSum - 500));
    await A.evaluate(() => { put('exp', {id: 'x_wk_2026-10-22', amt: 300000, note: 'قبض أسبوع', to: 'العمال', paidBy: 'x', date: '2026-10-23', wk: '2026-10-22'}); commit(); drawExp(); });
    const wkTot = 300000;
    eq('أسبوع اتنزل بالزرار القديم: القبض بتاعه مبيتخصمش تاني', await A.textContent('.panel .p1 b'), money(12000 - 2000 - advSum - wkTot / 100));
    eq('زرار "نزّل قبض أسبوع" اتشال', await A.$('#eWk'), null);
    await A.evaluate(() => { put('pd', {id: 'pd_2026-10-22_' + [...idx().W.keys()][0], del: true}); commit(); drawExp(); });
    await settle_(A); await settle_(B);
    eq('الشريك شايف العهدة والمصروفات', await B.evaluate(() => [idx().cus.length, idx().exp.length]), [2, 2]);
    await A.click('#main .row[data-e="x_wk_2026-10-22"]'); await A.click('#exDel'); await A.waitForSelector('#aY'); await A.click('#aY'); await A.waitForTimeout(150);
    eq('مسح مصروف بيرجّع الصافي', await A.textContent('.panel .p1 b'), money(12000 - 2000 - advSum));

    console.log('\n١٥) زرار الرجوع بتاع الموبايل');
    const Z = await device(browser, base, gas, 'payroll.html' + (await A.evaluate(() => joinLink())).replace(/^[^#]*/, ''), at('2026-10-24T13:00:00')); pages.push(Z);
    await Z.waitForSelector('.gate .chip', {timeout: 15000});
    await Z.click('.gate .chip[data-s]'); await Z.fill('#lgP', '1234'); await Z.waitForSelector('#tabs button');
    await Z.click('#tabs button[data-t=k]'); await Z.click('#tabs button[data-t=e]');
    await Z.goBack(); await Z.waitForTimeout(150);
    eq('الرجوع من مصاريف بيرجع للعمال (مش بيخرج)', await Z.evaluate(() => scr.v), 'k');
    await Z.click('#kNew'); await Z.waitForSelector('#wkN');
    await Z.goBack(); await Z.waitForTimeout(150);
    eq('الرجوع وفي نافذة مفتوحة بيقفلها ويفضل في نفس الصفحة', await Z.evaluate(() => [scr.v, $('#mask').classList.contains('on')]), ['k', false]);
    await Z.click('#kNew'); await Z.waitForSelector('#wkN'); await Z.click('#wkX'); await Z.waitForTimeout(300);
    await Z.goBack(); await Z.waitForTimeout(150);
    eq('قفل النافذة بزرارها مبيسيبش خانة زيادة: الرجوع بيروح للصفحة اللي قبلها', await Z.evaluate(() => scr.v), 't');

    console.log('\n١٦) سلفة على أقساط من الشاشة');
    await A.evaluate(id => { closeModal(); nav('w', true); advModal(null, '2026-10-24', id); }, aId);
    await A.waitForSelector('#avI'); await A.fill('#avA', '500');
    eq('الشرح وهو بيكتب: كلها الأسبوع ده مع خصم القديم', (await A.textContent('#avIH')).includes('هتتخصم كلها من مرتب الأسبوع ده'), true);
    await A.click('#avI button[data-v="1"]');
    eq('على أقساط: بيقول بتتضاف للقديمة', (await A.textContent('#avIH')).includes('بتتضاف على السلف القديمة'), true);
    const oldB = await A.evaluate(id => calcWeek(idx(), '2026-10-29').rows[id] ? calcWeek(idx(), '2026-10-29').rows[id].oldBefore : 0, aId);
    await A.click('#avOk'); await A.waitForTimeout(250);
    eq('اتسجلت على أقساط واتضافت للسلف القديمة (500 زيادة)', await A.evaluate(id => { const a = idx().adv.find(x => x.inst); const r = calcWeek(idx(), '2026-10-29').rows[id]; return [!!a, a.amt, r.instAdv, r.advances]; }, aId), [true, 50000, 50000, 0]);
    eq('الباقي على العامل زاد 500', (await A.evaluate(id => calcWeek(idx(), '2026-10-29').rows[id].oldBefore, aId)) - oldB, 50000);
    eq('في المصاريف السلفة دي بتنزل من العهدة مرة واحدة بس (مش القسط)', await A.evaluate(() => { nav('e', true); return [...document.querySelectorAll('#main .row')].filter(x => x.textContent.includes('على أقساط')).length; }), 1);

    console.log('\n١٧) كشف العامل الكامل');
    await A.evaluate(() => nav('k', true));
    await A.click(`#main .row[data-w="${aId}"] [data-u]`); await A.waitForSelector('#uBack');
    const st = await A.textContent('#main');
    eq('الكشف فيه الملخص وحساب السلف القديمة وأسبوع بأسبوع', ['إجمالي المرتبات', 'اللي قبضه فعلاً', 'الباقي عليه من السلف القديمة', 'حساب السلف القديمة', 'أسبوع بأسبوع', 'كل السلف الجديدة', 'خصم من السلف القديمة', 'سلفة على أقساط'].map(t => st.includes(t)), [true, true, true, true, true, true, true, true]);
    eq('الباقي في آخر سطر الحساب = الباقي عليه', await A.evaluate(id => { const rows = [...document.querySelectorAll('#main .ar small.money')].map(x => x.textContent.replace(/[^\d.,]/g, '')); return [rows.length > 1, document.querySelector('.kv.tot b').textContent.trim() === (oldLeftNow(id) / 100).toLocaleString('en-US', {maximumFractionDigits: 2})]; }, aId), [true, true]);
    eq('الأسابيع المقفولة والمفتوحة ظاهرة وتحتها حالة القبض', await A.evaluate(() => [document.querySelectorAll('#main section[data-thu]').length >= 2, document.body.textContent.includes('✓ قبض'), document.body.textContent.includes('لسه الأسبوع مفتوح')]), [true, true, true]);
    await A.click('#main section[data-thu]'); await A.waitForSelector('#wsStmt');
    eq('دوسة على أسبوع بتفتح تفاصيله وفيها رجوع للكشف', await A.evaluate(() => !!document.querySelector('#wsStmt')), true);
    await A.click('#wsX'); await A.waitForTimeout(150);
    eq('ورجوع الموبايل من الكشف بيرجع للعمال', await A.evaluate(() => { history.back(); return true; }), true);
    await A.waitForTimeout(250);
    eq('الرجوع من كشف العامل للعمال', await A.evaluate(() => scr.v), 'k');

    console.log('\n١٨) الجمعة نادرة: لو حد اشتغلها بتتحسب مع الخميس الجاي');
    await A.clock.setFixedTime(at('2026-10-30T10:00:00'));
    await A.evaluate(() => { closeModal(); nav('', true); });
    eq('يوم الجمعة: بيفتح على الخميس اللي قبلها (الجمعة بتتعلّم مقدّم من زرار الجمعة)', await A.evaluate(() => [document.querySelector('#main .lbl b').textContent.includes('الخميس'), [...document.querySelectorAll('.wk button')].some(b => b.textContent.includes('الجمعة'))]), [true, false]);
    await A.evaluate(() => nav('t/2026-10-30', true));
    await A.click('#main .wr:nth-child(1) .ub button[data-u="1"]'); await A.waitForTimeout(150);
    eq('الجمعة اتسجلت في أسبوع الخميس الجاي (مش الأسبوع اللي اتقبض)', await A.evaluate(() => { const r = [...idx().day.values()].find(x => x.date === '2026-10-30'); return [ownerThursday(r.date), calcWeek(idx(), '2026-11-05').rows[r.w].units, calcWeek(idx(), '2026-10-29').rows[r.w] ? calcWeek(idx(), '2026-10-29').rows[r.w].days['2026-10-30'] : undefined]; }), ['2026-11-05', 1, undefined]);

    console.log('\n١٩) خانة "يومين"');
    eq('الأزرار بالترتيب: غاب، نص، يوم، يوم ونص، يومين', await A.$$eval('#main .wr:nth-child(1) .ub button', b => b.map(x => x.textContent)), ['غاب', 'نص', 'يوم', 'يوم ونص', 'يومين']);
    await A.click('#main .wr:nth-child(1) .ub button[data-u="2"]'); await A.waitForTimeout(150);
    eq('يومين اتسجلت والأجر اتحسب مرتين', await A.evaluate(() => { const r = [...idx().day.values()].find(x => x.date === '2026-10-30'); return [r.u, calcWeek(idx(), '2026-11-05').rows[r.w].daysPay === 2 * r.rate]; }), [2, true]);

    console.log('\n٢٠) النحاس (على الموبايل بس)');
    await A.evaluate(() => { closeModal(); S.cu = {sz: {'2': {w: 2800, l: 1200}}, dr: {}, list: [{id: 'cu_old', name: 'حسبة قديمة', date: '2026-10-29', at: 1, size: '2', d: 0.5, n: 7, len: 100, rolls: 10, cp: 56000, pp: 6000, reel: 1000, sell: 115000}]}; save(); nav('c/z'); });
    await A.waitForSelector('.cut');
    eq('المقاسات من 1 لـ 35 من غير 2.5', await A.$$eval('.cut [data-rm]', b => b.map(x => x.dataset.rm)), ['1', '1.5', '2', '3', '4', '6', '10', '16', '25', '35']);
    await A.click('#cuSeg button[data-v="s"]'); await A.waitForSelector('.cusv[data-cu]');
    eq('الحسبة القديمة (بند واحد) بتتفتح عادي بالتكلفة والمكسب', await A.evaluate(() => [cuS().list[0].lines.length, [...document.querySelectorAll('.cusv .n3 b')].map(b => b.textContent)]), [1, ['8,025', '11,500', '3,475']]);
    await A.click('#cuSeg button[data-v=""]'); await A.waitForSelector('#cuAddLn');
    await A.click('#cuAddLn'); await A.waitForSelector('#cuP_cp');
    eq('ضيف بند من غير أسعار = بيطلب الأسعار الأول', true, true);
    await A.fill('#cuP_cp', '560'); await A.fill('#cuP_pp', '60'); await A.fill('#cuP_reel', '10'); await A.click('#cuPOk');
    await A.waitForSelector('#cuL_d');
    await A.click('#cuLz .chip[data-z="2"]'); await A.fill('#cuL_d', '0.5'); await A.fill('#cuL_rolls', '50'); await A.fill('#cuL_sell', '1150');
    eq('النافذة بتوري تكلفة اللفة ومكسبها وهو بيكتب', await A.evaluate(() => { const t = document.querySelector('#cuLp').textContent; return [t.includes('802.5'), t.includes('347.5'), t.includes('17,375')]; }), [true, true, true]);
    await A.click('#cuLOk'); await A.waitForSelector('.cuit');
    await A.click('#cuAddLn'); await A.waitForSelector('#cuL_d');
    await A.click('#cuLz .chip[data-z="3"]'); await A.waitForSelector('#cuL_w');
    await A.fill('#cuL_w', '3.9'); await A.fill('#cuL_l', '15');
    eq('المقاس اللي وزنه مش مكتوب بيتكتب من النافذة نفسها', await A.evaluate(() => cuS().sz['3']), {w: 3900, l: 1500});
    await A.fill('#cuL_d', '0.7'); await A.click('#cuLnlB'); await A.fill('#cuL_len', '100'); await A.fill('#cuL_rolls', '20'); await A.click('#cuLOk');
    await A.waitForFunction(() => document.querySelectorAll('.cuit').length === 2);
    await A.click('#cuAddLn'); await A.waitForSelector('#cuL_d');
    await A.click('#cuLz .chip[data-z="2"]'); await A.fill('#cuL_d', '0.5'); await A.fill('#cuL_rolls', '10'); await A.click('#cuLOk');
    await A.waitForFunction(() => document.querySelectorAll('.cuit').length === 3);
    eq('هتطلب إيه: نحاس كل شعرة (0.5 بتتجمع من البندين) والبلاستيك والبكر', await A.$$eval('#cuByD .kv', r => r.map(x => x.textContent.replace(/\s+/g, ' ').trim())), ['نحاس شعرة 0.5 مم73.5 ك', 'نحاس شعرة 0.7 مم48.02 ك', 'بلاستيك124.48 ك', 'بكر80 بكرة']);
    eq('المكسب فوق كبير', await A.evaluate(() => document.querySelector('#cuHero').textContent.includes('مكسبك')), true);
    await A.click('.cuit[data-li="0"]'); await A.waitForSelector('.cuhow');
    eq('دوسة على البند = الحسبة خطوة خطوة', await A.evaluate(() => [...document.querySelectorAll('.cuhow .r')].map(x => x.textContent.trim())), ['= 1.225 كيلو', '= 1.575 كيلو', '= 802.5 جنيه', '= 17,375 جنيه', '= 61.25 كيلو شعرة 0.5']);
    await A.click('#cuHX');
    await A.fill('#cu_name', 'طلبية تجريبية'); await A.click('#cuSave'); await A.click('#cuSeg button[data-v="s"]'); await A.waitForSelector('.cusv[data-cu]');
    eq('الطلبية والقديمة والمقاسات بقوا سجلات بتروح شيت المرتبات', await A.evaluate(() => { const R = Object.values(S.recs); return [R.filter(r => r.k === 'cuo' && !r.del).length, R.find(r => r.k === 'cuo' && r.name === 'طلبية تجريبية').lines.length, !!(S.recs.cuz_2 && S.recs.cuz_3), 'list' in S.cu || 'sz' in S.cu]; }), [2, 3, true, false]);
    await A.evaluate(() => sync()); await A.waitForFunction(() => !pending().length, null, {timeout: 20000});
    await B.evaluate(() => sync()); await B.waitForFunction(() => Object.values(S.recs).filter(r => r.k === 'cuo').length === 2, null, {timeout: 20000});
    eq('موبايل تاني بيشوف الطلبيات والمقاسات', await B.evaluate(() => { const c = cuS(); return [c.list.map(o => o.name).sort(), c.sz['3']]; }), [['حسبة قديمة', 'طلبية تجريبية'], {w: 3900, l: 1500}]);
    eq('المحفوظ مكتوب فيه نحاس كل بند', await A.$$eval('.cusv:has(.h b:text-is("طلبية تجريبية")) .cul span', r => r.map(x => x.textContent.replace(/\s+/g, ' ').trim())), ['2 مم · شعرة 0.5 = 61.25 ك', '3 مم · شعرة 0.7 = 48.02 ك', '2 مم · شعرة 0.5 = 12.25 ك']);
    await A.click('.cusv:has-text("طلبية تجريبية") >> nth=0'); await A.waitForSelector('#cuDel');
    eq('فتح المحفوظ بيرجّع البنود والأسعار', await A.evaluate(() => [document.querySelectorAll('.cuit').length, S.cu.dr.cp]), [3, 56000]);

    console.log('\n٢١) المكان الجديد');
    for (const X of [A, B]) await X.clock.setFixedTime(at('2026-11-03T09:00:00'));   // يوم شغل في نص الأسبوع (النهارده كان جمعة)
    await A.evaluate(() => { closeModal(); nav('t/' + defDay(), true); }); await A.waitForSelector('#main .wr');
    eq('قبل أي عامل في الجديد: الشاشة زي ما هي (قايمة واحدة ومفيش مكان في المصروف ولا في تفاصيل العامل)', await A.evaluate(() => { const r = [document.querySelectorAll('#main [data-pl]').length, document.querySelectorAll('#main .list').length]; expModal('exp', null); r.push(!!$('#exPl')); closeModal(); workerSheet($('#main .wr').dataset.w, ownerThursday(defDay())); r.push(document.querySelectorAll('.plb').length); closeModal(); return r; }), [0, 1, false, 0]);
    const pw = await A.evaluate(() => { const w = workersOn(idx(), defDay()).filter(x => x.st === 'on').at(-1); workerModal(w); return {id: w.id, n: Object.values(S.recs).filter(r => r.k === 'day' && r.w === w.id && !r.del).length}; });
    await A.waitForSelector('#wkPl'); await A.click('#wkPl [data-v="n"]'); await A.click('#wkOk'); await A.waitForSelector('#main .tag.pln');
    eq('العامل بقى مكانه الجديد، والأيام اللي اتسجلت قبل كده في مكانها، ومكتوب في السجل', await A.evaluate(p => [S.recs[p.id].pl, Object.values(S.recs).filter(r => r.k === 'day' && r.w === p.id && r.pl === 'n').length, Object.values(S.recs).some(r => r.k === 'log' && /المكان من القديم للجديد/.test(r.txt))], pw), ['n', 0, true]);
    const nd = await A.evaluate(() => { const d = weekDates(liveThu()).slice(0, 6).filter(x => x <= maxDay()).at(-1); nav('t/' + d, true); return d; });
    await A.waitForSelector('#main [data-pl="القديم"]');
    await A.evaluate(([id, d]) => { const c = idx().day.get(id + '|' + d); if (c) { clearDay(S.recs[id], d); commit(); drawToday(); } }, [pw.id, nd]); await A.waitForSelector('#main [data-pl="الجديد"]');
    eq('النهارده مجموعتين، والعامل تحت الجديد', await A.evaluate(id => { const L = [...document.querySelectorAll('#main .list')]; return [[...document.querySelectorAll('#main [data-pl]')].map(x => x.dataset.pl), !!L.at(-1).querySelector(`[data-w="${id}"]`), L.length]; }, pw.id), [['القديم', 'الجديد'], true, 2]);
    await A.click(`#main .wr[data-w="${pw.id}"] .ub button[data-u="1"]`); await A.waitForFunction(([id, d]) => idx().day.has(id + '|' + d), [pw.id, nd]);
    eq('اليوم اتسجل في الجديد', await A.evaluate(([id, d]) => idx().day.get(id + '|' + d).pl, [pw.id, nd]), 'n');
    const w0 = await A.evaluate(([id, d]) => { const r = calcWeek(idx(), ownerThursday(d)).rows[id]; workerSheet(id, ownerThursday(d)); return [r.net, r.wages, newPart(r) > 0]; }, [pw.id, nd]);
    await A.click(`.plb[data-pd="${nd}"]`); await A.waitForFunction(([id, d]) => idx().day.get(id + '|' + d).pl === '', [pw.id, nd]);
    eq('⇄ نقله للقديم اليوم ده بس: مكان العامل زي ما هو، والصافي والمرتب زي ما هم', await A.evaluate(([id, d]) => { const r = calcWeek(idx(), ownerThursday(d)).rows[id]; return [[r.net, r.wages], (r.np || []).includes(d), S.recs[id].pl]; }, [pw.id, nd]), [w0.slice(0, 2), false, 'n']);
    await A.click(`.plb[data-pd="${nd}"]`); await A.waitForFunction(([id, d]) => idx().day.get(id + '|' + d).pl === 'n', [pw.id, nd]);
    eq('شاشة الأسبوع: منها المكان الجديد + القديم = المرتبات', await A.evaluate(d => { closeModal(); nav('w/' + ownerThursday(d), true); drawWeek(); const b = [...document.querySelectorAll('#wNew b')].map(x => amtOf({value: x.textContent})), c = calcWeek(idx(), ownerThursday(d)); return [b.length, b[0] > 0, Math.abs(b[0] + b[1] - Object.values(c.rows).reduce((n, r) => n + r.wages, 0)) < 100]; }, nd), [2, true, true]);
    await A.evaluate(() => { nav('x', true); expModal('exp', null); }); await A.waitForSelector('#exPl');
    await A.fill('#exA', '150'); await A.fill('#exN', 'لمض للمكان الجديد');
    eq('المصروف: كلمة «المكان الجديد» بتختار الجديد لوحدها، واختياره بإيده بيكسب', await A.evaluate(() => { const a = document.querySelector('#exPl .on').dataset.v; document.querySelector('#exPl [data-v=o]').click(); $('#exN').dispatchEvent(new Event('input')); const b = document.querySelector('#exPl .on').dataset.v; document.querySelector('#exPl [data-v=n]').click(); return [a, b]; }), ['n', 'o']);
    const e0 = await A.evaluate(() => idx().cus.reduce((n, r) => n + r.amt, 0) - idx().exp.reduce((n, r) => n + r.amt, 0));
    await A.click('#exOk'); await A.waitForFunction(() => idx().exp.some(x => x.pl === 'n'));
    eq('اتسجل على الجديد ونزل من العهدة عادي', await A.evaluate(e0 => [idx().cus.reduce((n, r) => n + r.amt, 0) - idx().exp.reduce((n, r) => n + r.amt, 0) - e0, idx().exp.find(x => x.pl === 'n').amt], e0), [-15000, 15000]);
    await A.evaluate(() => sync()); await A.waitForFunction(() => !pending().length, null, {timeout: 20000});
    await B.evaluate(() => sync()); await B.waitForFunction(id => (S.recs[id] || {}).pl === 'n', pw.id, {timeout: 20000});
    eq('الموبايل التاني شايف نفس المكان ونفس الأرقام (من غير أي تغيير في كود الشيت)', await B.evaluate(([id, d]) => [idx().day.get(id + '|' + d).pl, idx().exp.some(x => x.pl === 'n')], [pw.id, nd]), ['n', true]);

    eq('مفيش أخطاء في الصفحات', pages.flatMap(p => p.ctx.errs), []);
  } catch (e) { fails++; console.log('  ✖ الاختبار وقف:', e.message.split('\n').slice(0, 6).join(' | ')); if (process.env.DBG) console.log(e.stack); }
  await browser.close(); srv.close();
  console.log(`\n${fails ? '✖' : '✔'} ${oks} نجح، ${fails} فشل\n`);
  process.exit(fails ? 1 : 0);
})();
