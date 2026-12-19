'use strict';
// جهاز اختبار مستقل. تشغيل سريع: node tests/run.js --only=partner
module.exports = async function partnerLedger(A, eq) {
  await A.evaluate(async () => {
    await ptnLoad();
    const v = {id: 'ledger', name: 'اختبار الشراكة', mode: 'k', pct: 50, parties: []};
    db.ivps.push(v); IDX.ivp.set(v.id, v);
    for (const id of ['one', 'two']) {
      const p = {id, name: id, sec: 'mkt'};
      db.parties.push(p); P.set(id, p); v.parties.push({party: id, from: '2020-01-01'});
    }
    const entry = (id, party, kind, date, dr, cr, extra = {}) => {
      const e = {id, party, kind, date, dr, cr, at: Date.now(), ...extra};
      db.entries.push(e); E.set(id, e); return e;
    };
    const move = (id, k, amt, date, extra = {}) => {
      const r = {id, iv: v.id, k, amt, date, at: Date.now(), hist: [], ...extra};
      db.ivrs.push(r); IDX.ivr.set(id, r); return r;
    };
    const invoice = (id, date, qty, amt) => {
      const sale = qty * 10000;
      const e = entry(id, 'one', 'inv', date, sale, 0, {lines: [{name: 'اختبار', unit: 'كيلو', qty, price: 10000}]});
      return move('r' + id, 'cost', amt, date, {src: id, bp: 5000, sig: Partner.sigOf(e), sale,
        mat: 8000, matT: sale - 2 * amt, mfg: 0, mfgT: 0, fr: 0, net: 2 * amt, kg: qty,
        ls: [{n: 'اختبار', u: 'كيلو', m: 8000, w: 1, q: qty, s: sale}]});
    };
    move('cap', 'cap', 10000000, '2020-01-01');
    entry('old', 'one', 'man', '2019-12-31', 5000000, 0);
    entry('advance', 'two', 'pay', '2019-12-31', 0, 3000000);
    invoice('first', '2020-01-02', 1000, 1000000);
    window.ledgerTest = {v, entry, invoice, move};
    go('jrd/iv/ledger');
  });
  await A.waitForSelector('#ptDraw');
  eq('السحب من مجموع الأرباح: ربح جديد بعد السحب بيرجّع التمويل كامل', await A.evaluate(() => {
    const {v, invoice} = ledgerTest;
    $('#ptDraw').click(); $('#imA').value = '20000'; $('#imD').value = '2020-01-03'; $('#imV').value = ''; $('#imOk').click();
    const a = Partner.sums(v, true);
    invoice('second', '2020-01-04', 1500, 1500000);
    const b = Partner.sums(v, true), d = ivMoves(v.id).find(m => m.k === 'draw').r;
    return [a.fund, a.left, b.fund, b.left, b.bal, 'drawProfit' in d, !!$('#p-jrd').textContent.includes('بالحسبة السابقة')];
  }), [9000000, 0, 10000000, 500000, 10500000, false, false]);
  eq('تحويل أرباح لتمويل عندنا بس: مش في كشف الشريك ولا أرقامه، ومن غير خزنة ولا جرد', await A.evaluate(() => {
    const {v} = ledgerTest;
    const totals = () => JSON.stringify([jrdCalc(todayISO()), ivProfit('2019-01-01', todayISO()), db.txs.length]);
    const before = totals();
    $('#ptTransfer').click(); $('#ptAmount').value = '16000'; $('#ptPost').click();
    const rejected = !db.ivrs.some(r => r.k === 'reinvest');
    $('#ptAmount').value = '5000'; $('#ptPost').click();
    const s = Partner.sums(v), p = Partner.sums(v, true), R = Partner.report(v);
    return [rejected, totals() === before, s.fund, s.left, p.fund, p.left, s.bal === p.bal, JSON.stringify(R).includes('تحويل أرباح'), R.fin[1] === fmtP(p.bal)];
  }), [true, true, 10500000, 0, 10000000, 500000, true, false, true]);
  eq('المعاينة بالقرش من غير ملاحظات أو حركات شريك آخر أو فاتورة غير مؤكدة', await A.evaluate(() => {
    const {v, entry, move} = ledgerTest;
    const secret = 'مورد داخلي خاص';
    const a = move('hiddenExp', 'exp', 100, '2020-01-03', {tx: secret, note: secret, tot: 200});
    const b = move('ir_ka_private', 'adj', -50, '2020-01-03', {note: secret, tot: -100});
    const other = move('hiddenOther', 'cap', 913579, '2020-01-03', {iv: secret});
    const hidden = entry('pending', 'one', 'inv', '2020-01-05', 9876543, 0);
    const s = Partner.summary(v), r = Partner.report(v);
    const str = JSON.stringify([s, r]);
    [a,b,other,hidden].forEach(x => x.del = true);
    return [s.fund, s.profits, s.balance, s.debt, s.credit, s.fundingRate, s.invoices.length,
      s.invoices[0].due, s.movements.length, r.fin[1] === fmtP(s.balance),
      str.includes(secret), str.includes('913579'), str.includes('9876543'), str.includes('reinvest')];
  }), [10000000, 499850, 10499850, 30000000, 3000000, 3333, 2, 10000000, 4, true, false, false, false, false]);
  eq('التعديل المعلق لا يغير أي رقم في معاينة الشريك', await A.evaluate(() => {
    const {v} = ledgerTest, r = IDX.ivr.get('rfirst'), e = E.get('first');
    const before = JSON.stringify(Partner.summary(v));
    r.pub = {sale: r.sale, amt: r.amt, net: r.net};
    r.sale += 40000; e.dr += 40000; r.amt += 20000; r.net += 40000;
    const after = JSON.stringify(Partner.summary(v));
    e.dr -= 40000; Object.assign(r, r.pub); delete r.pub;
    return before === after;
  }), true);
  await A.click('#ptView');
  await A.waitForSelector('#ptViewClose');
  eq('معاينة الشريك للقراءة فقط وتعرض الرصيد العام', await A.evaluate(() => {
    const box = document.querySelector('.ptnView');
    return [box.querySelector('.ptnHero b').textContent, box.querySelectorAll('input,textarea,select').length,
      box.textContent.includes('تحويل أرباح'), box.scrollWidth <= box.clientWidth + 1,
      [...box.querySelectorAll('.bl')].find(x => x.textContent.includes('المسحوبات')).querySelector('b').textContent];
  }), ['105,000', 0, false, true, '20,000']);
  await A.click('#ptViewClose');
  await A.waitForSelector('#mask.on', {state: 'hidden'});
  eq('تنبيه التسعير على جهازين داخلي فقط والرصيد ثابت', await A.evaluate(() => {
    const {v} = ledgerTest, before = JSON.stringify(Partner.summary(v));
    const d = {...IDX.ivr.get('rfirst'), id: 'duplicatePrice', del: true, dup: 1};
    db.ivrs.push(d); IDX.ivr.set(d.id, d); $('#ptTab [data-v=inv]').click();
    const result = [$('#ptList').textContent.includes('سبق تسعيرها'), JSON.stringify(Partner.summary(v)) === before];
    db.ivrs.pop(); IDX.ivr.delete(d.id); $('#ptTab [data-v=inv]').click();
    return result;
  }), [true, true]);
  eq('مديونية مستقلة عن مقدم عميل آخر', await A.evaluate(() => {
    const f = Partner.fund(ledgerTest.v); return [f.debt, f.credit, f.net];
  }), [30000000, 3000000, 27000000]);
  eq('المرتجع ينقص فاتورته مع بقاء القديم والأقدم', await A.evaluate(() => {
    const {v, entry} = ledgerTest;
    const e = entry('ret', 'one', 'rinv', '2020-01-05', 0, 2000000, {lines: [{name: 'اختبار', unit: 'كيلو', qty: 200, price: 10000}]});
    Partner.priceModal(v, e); $('#pmOriginal').value = 'second'; $('#pmOriginal').dispatchEvent(new Event('change')); $('#pmOk').click();
    const c = Partner.cust('one', v.parties[0].from, v), m = Partner.paidMap(v);
    return [c.oldLeft, c.bal, m.get('first'), m.get('second'), Partner.sums(v).share];
  }), [5000000, 28000000, 10000000, 13000000, 2300000]);
  eq('تجاوز كمية الفاتورة ممنوع حتى لو سعر المرتجع أقل من سعر البيع', await A.evaluate(() => {
    const {v, entry} = ledgerTest;
    const e = entry('excess', 'one', 'rinv', '2020-01-06', 0, 130100, {lines: [{name: 'اختبار', unit: 'كيلو', qty: 1301, price: 100}]});
    Partner.priceModal(v, e); $('#pmOriginal').value = 'second'; $('#pmOriginal').dispatchEvent(new Event('change')); $('#pmOk').click();
    const rejected = !db.ivrs.some(r => r.src === e.id) && $('#toast').textContent.includes('الكمية');
    e.del = true; closeModal(); return rejected;
  }), true);
  eq('ترتيب الحركات مبيغيرش التمويل والأرباح', await A.evaluate(() => {
    const {v} = ledgerTest, a = JSON.stringify([Partner.sums(v).fund, Partner.sums(v, true).fund, Partner.sums(v, true).left]);
    db.ivrs.reverse(); db.txs.reverse();
    const b = JSON.stringify([Partner.sums(v).fund, Partner.sums(v, true).fund, Partner.sums(v, true).left]);
    db.ivrs.reverse(); db.txs.reverse(); return a === b;
  }), true);
  eq('مقدم سابق، شيك مرتجع، ثم رجوع شيك سابق للبداية', await A.evaluate(() => {
    const {v, entry} = ledgerTest, old = E.get('old');
    old.dr = 0; old.cr = 3000000;
    const first = () => Partner.paidMap(v).get('first');
    const a = first();
    entry('pay', 'one', 'pay', '2020-01-06', 0, 4000000);
    const b = first();
    entry('bounce', 'one', 'bnc', '2020-01-07', 4000000, 0, {ref: 'pay'});
    const c = first();
    old.kind = 'pay';
    entry('bounce2', 'one', 'bnc', '2020-01-08', 3000000, 0, {ref: 'old'});
    return [a,b,c,first()];
  }), [7000000, 3000000, 7000000, 10000000]);
  eq('إلغاء فاتورة يغيّر الداخلي فقط حتى الاعتماد والتراجع يرجعها مرة واحدة', await A.evaluate(() => {
    const {v} = ledgerTest, e = E.get('first'), before = Partner.sums(v, true).bal;
    e.del = true; Partner.sync();
    const a = [before - Partner.sums(v).bal, before - Partner.sums(v,true).bal, Partner.paidMap(v).get('first')];
    e.del = false; Partner.sync();
    return [...a, before - Partner.sums(v,true).bal, Partner.sync()];
  }), [1000000, 0, 10000000, 0, 0]);
  eq('سحب من الخزنة وتعديل ملاحظته من غير تقسيم متخزن', await A.evaluate(() => {
    const {v} = ledgerTest;
    ivMoveModal(v, 'draw'); $('#imA').value = '20000'; $('#imOk').click();
    const m = ivMoves(v.id).find(x => x.src === 'tx' && x.k === 'draw');
    ivMoveModal(v, 'draw', m); $('#imN').value = 'تأكيد'; $('#imOk').click();
    return ['drawProfit' in m.r, m.r.hist.length, m.r.pnote];
  }), [false, 1, 'تأكيد']);
  eq('بعد تأكيد الإلغاء يتطابق الكشف والجرد وتظهر التسعيرة الملغاة مرة واحدة', await A.evaluate(async () => {
    const {v} = ledgerTest;
    E.get('first').del = true; Partner.page(v.id);
    $('[data-confirm-cancel]').click(); $('#cOk').click(); await Promise.resolve();
    return [Partner.sums(v, true).bal === ivSums(v.id).bal, Partner.paidMap(v).has('first'),
      Partner.report(v).parts.find(p => p.title.includes('ملغاة')).rows.length];
  }), [true, false, 1]);
  eq('خصم قديم يتأثر بشيك قبل البداية لا يغير الجرد قبل الاعتماد', await A.evaluate(async () => {
    const {v, entry, move} = ledgerTest;
    entry('priorSale', 'one', 'man', '2019-11-01', 2000000, 0);
    entry('priorCheque', 'one', 'pay', '2019-12-11', 0, 2000000);
    entry('priorBounce', 'one', 'bnc', '2020-01-09', 2000000, 0, {ref:'priorCheque'});
    entry('discount', 'one', 'adj', '2020-01-10', 0, 3000000);
    const r = move('ir_ka_ledger_discount', 'adj', -1500000, '2020-01-10', {bp:5000, src:'discount', tot:-3000000});
    const before = ivSums(v.id).bal;
    Partner.page(v.id);
    const stable = before === ivSums(v.id).bal;
    $('[data-review-adj]').click(); $('#cOk').click(); await Promise.resolve();
    return [stable, r.od, r.amt, ivSums(v.id).bal - before, Partner.sync()];
  }), [true, 2000000, -500000, 1000000, 0]);
  eq('تحويل المساهمة بتقسيم متفق عليه لا يضيف ربحاً ولا يكرر الرصيد', await A.evaluate(() => {
    const v = {id: 'oldInvestor', mode: 'c', party: 'third', name: 'تحويل تجريبي', from: '2019-01-01'};
    const p = {id: 'third', name: 'تجربة', sec: 'mkt'};
    db.parties.push(p); P.set(p.id, p); db.ivps.push(v); IDX.ivp.set(v.id, v);
    for (const [k, amt] of [['cap', 100000], ['prof', 20000]]) {
      const r = {iv: v.id, k, date: '2019-12-10', id: 'opening_' + k, amt};
      db.ivrs.push(r); IDX.ivr.set(r.id, r);
    }
    const before = ivProfit('2019-01-01', todayISO());
    Partner.convModal(v.id); $('#pcFund').value = '1150'; $('#pcOk').click();
    const s = Partner.sums(v);
    return [v.mode, s.fund, s.left, s.bal, v.conv.opening.bal, before === ivProfit('2019-01-01', todayISO())];
  }), ['k', 115000, 5000, 120000, 120000, true]);
  eq('الكشف بالشهر في برنامج الشريك بيقفل على رصيده بالقرش (عادي ومتحوّل من مساهم)', await A.evaluate(() => [ledgerTest.v, IDX.ivp.get('oldInvestor')].map(v => {
    const s = Partner.summary(v);
    return s.invoices.reduce((n, x) => n + x.share, 0) + s.movements.reduce((n, m) => n + m.amount, 0) - s.balance;
  })), [0, 0]);
  eq('إلغاء التسعير وإعادته مش «ملغاة» في كشف الشريك، والفاتورة الملغية فعلاً سطر واحد', await A.evaluate(async () => {
    const {v} = ledgerTest, w = () => new Promise(z => setTimeout(z, 100));
    const rows = () => (Partner.report(v).parts.find(p => p.title.includes('ملغاة')) || {rows: []}).rows.length;
    const r = db.ivrs.find(x => !x.del && x.iv === v.id && x.k === 'cost' && x.src === 'second');
    const a = rows();
    Partner.priceModal(v, E.get('second'), r); $('#pmDel').click(); await w(); $('#cOk').click(); await w();
    const b = rows();
    const x = Object.assign({}, r, {id: 'r2second', del: false, hist: []}); delete x.delAt; db.ivrs.push(x); IDX.ivr.set(x.id, x);
    return [a, r.del, b, rows()];
  }), [1, true, 1, 1]);
  eq('مساهم اتحوّل: السحب بعد التحويل من مجموع الأرباح (رصيد التحويل + الجديد)', await A.evaluate(() => {
    const v = ivGet('oldInvestor'), t = Date.now() + 5;
    const add = (id, k, amt) => { const r = {id, iv: v.id, k, amt, date: todayISO(), at: t, upd: t, del: false, hist: []}; db.ivrs.push(r); IDX.ivr.set(id, r); };
    add('cvDraw', 'draw', 10000);
    const a = Partner.sums(v);
    add('cvProf', 'prof', 8000);
    const b = Partner.sums(v);
    return [a.fund, a.left, b.fund, b.left];
  }), [110000, 0, 115000, 3000]);
  eq('تنبيه «اتسعّرت على جهازين» بيختفي لما يأكد التسعير تاني', await A.evaluate(async () => {
    const {v} = ledgerTest, r = db.ivrs.find(x => !x.del && x.iv === v.id && x.k === 'cost' && x.src === 'r2second' ? false : !x.del && x.iv === v.id && x.k === 'cost' && !x.ret);
    const d = {...r, id: 'dupWarn', del: true, dup: 1}; db.ivrs.push(d); IDX.ivr.set(d.id, d);
    go('jrd/iv/' + v.id); await new Promise(z => setTimeout(z, 100)); $('#ptTab [data-v=inv]').click();
    const a = $('#ptList').textContent.includes('سبق تسعيرها');
    Partner.priceModal(v, E.get(r.src), r); $('#pmOk').click(); await new Promise(z => setTimeout(z, 100));
    $('#ptTab [data-v=inv]').click();
    return [a, d.dupOk, $('#ptList').textContent.includes('سبق تسعيرها')];
  }), [true, 1, false]);
  eq('سدّت إيه: كل دفعة بتسد القديم الأول وبعدين الأقدم، والمجموع = اللي فاضل من الفواتير، والشيك المرتجع بيلغي دفعته', await A.evaluate(() => {
    const p = {id: 'alc', name: 'تجربة السداد', sec: 'mkt'}; db.parties.push(p); P.set(p.id, p);
    const v = {id: 'alcV', name: 'شريك السداد', mode: 'k', pct: 50, parties: [{party: 'alc', from: '2021-01-01'}]}; db.ivps.push(v); IDX.ivp.set(v.id, v);
    const {entry} = ledgerTest, inv = (id, date, sale) => { const e = entry(id, 'alc', 'inv', date, sale, 0, {lines: [{name: 'صنف', unit: 'كيلو', qty: 1, price: sale}]});
      const r = {id: 'c_' + id, iv: v.id, k: 'cost', src: id, date, sale, amt: 0, net: 0, matT: 0, mfgT: 0, kg: 0, bp: 5000, sig: Partner.sigOf(e), ls: [], at: 1, hist: []}; db.ivrs.push(r); IDX.ivr.set(r.id, r); };
    entry('alcOld', 'alc', 'man', '2020-12-01', 100000, 0);
    inv('alcA', '2021-01-05', 300000); inv('alcB', '2021-01-10', 200000);
    entry('alcP1', 'alc', 'pay', '2021-01-12', 0, 250000);
    entry('alcP2', 'alc', 'pay', '2021-01-15', 0, 400000);
    entry('alcBn', 'alc', 'bnc', '2021-01-16', 400000, 0, {ref: 'alcP2'});
    entry('alcP3', 'alc', 'pay', '2021-01-20', 0, 450000);
    const c = Partner.cust('alc', '2021-01-01', v), A = c.alloc, inv2 = u => u.inv.map(([f, t]) => f.id + ':' + t).join(',');
    const toInv = new Map(); A.forEach(u => u.inv.forEach(([f, t]) => toInv.set(f.id, (toInv.get(f.id) || 0) + t)));
    const sameAsRemaining = [...c.remaining].every(([id, left]) => (toInv.get(id) || 0) + left === (id === 'alcA' ? 300000 : 200000));
    return [A.get('alcP1').old, inv2(A.get('alcP1')), A.get('alcP2').bnc, A.get('alcP2').amt, inv2(A.get('alcP3')), A.get('alcP3').left, sameAsRemaining];
  }), [100000, 'alcA:150000', 400000, 0, 'alcA:150000,alcB:200000', 100000, true]);
  eq('تبويب الدفعات بيكتب «سدّت» تحت كل دفعة، والفواتير عليها علامة', await A.evaluate(async () => {
    go('jrd/iv/alcV'); await new Promise(z => setTimeout(z, 150));
    $('#ptTab [data-v=pay]').click(); const pay = $('#ptList').textContent;
    $('#ptTab [data-v=inv]').click(); const inv = $('#ptList').textContent;
    return [pay.includes('سدّت: الرصيد القديم 1,000 · فاتورة 5' + RLM + '/' + RLM + '1 1,500'), pay.includes('الشيك اترفض'), pay.includes('لغى دفعة'), pay.includes('مقدم 1,000'), inv.includes('مسددة'), document.querySelectorAll('#ptList .ptnSt').length];
  }), [true, true, true, true, true, 2]);
  eq("ملخص الرابط يوزع الدفعة على القديم والفاتورة", await A.evaluate(()=>Partner.summary(IDX.ivp.get("alcV")).customers[0].payments[0].applied), [{date:"2021-01-05",amount:150000}]);
};
