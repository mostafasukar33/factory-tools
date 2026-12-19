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
  eq('سحب من غير خزنة ثم ربح جديد لا يغير تقسيمه', await A.evaluate(() => {
    const {v, invoice} = ledgerTest;
    $('#ptDraw').click(); $('#imA').value = '20000'; $('#imD').value = '2020-01-03'; $('#imV').value = ''; $('#imOk').click();
    invoice('second', '2020-01-04', 1500, 1500000);
    const s = Partner.sums(v, true);
    return [ivMoves(v.id).find(m => m.k === 'draw').r.drawProfit, s.fund, s.left, s.bal, s.previousFund];
  }), [1000000, 9000000, 1500000, 10500000, 10000000]);
  eq('تحويل داخلي بلا حركة خزنة أو تغيير جرد أو أرباح', await A.evaluate(() => {
    const {v} = ledgerTest;
    const totals = () => JSON.stringify([jrdCalc(todayISO()), ivProfit('2019-01-01', todayISO()), db.txs.length]);
    const before = totals();
    $('#ptTransfer').click(); $('#ptAmount').value = '16000'; $('#ptPost').click();
    const rejected = !db.ivrs.some(r => r.k === 'reinvest');
    $('#ptAmount').value = '5000'; $('#ptPost').click();
    const s = Partner.sums(v, true);
    return [rejected, totals() === before, s.fund, s.left, s.bal, Partner.report(v).fin[1] === fmtP(s.bal)];
  }), [true, true, 9500000, 1000000, 10500000, true]);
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
  eq('نفس نتيجة السحب القديم عند قراءة الحركات بترتيب مختلف من غير كتابة تقسيم بأثر رجعي', await A.evaluate(() => {
    const {v} = ledgerTest, draw = db.ivrs.find(r => r.iv === v.id && r.k === 'draw');
    const saved = draw.drawProfit;
    delete draw.drawProfit; db.ivrs.reverse();
    const s = Partner.sums(v, true), untouched = !('drawProfit' in draw);
    db.ivrs.reverse(); draw.drawProfit = saved;
    return [s.fund, s.left, untouched];
  }), [9500000, 800000, true]);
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
  eq('تثبيت السحب من الخزنة عند تعديل الملاحظة وحفظ أثر التصنيف', await A.evaluate(() => {
    const {v} = ledgerTest;
    ivMoveModal(v, 'draw'); $('#imA').value = '20000'; $('#imOk').click();
    const m = ivMoves(v.id).find(x => x.src === 'tx' && x.k === 'draw');
    const first = m.r.drawProfit;
    ivMoveModal(v, 'draw', m); $('#imN').value = 'تأكيد'; $('#imOk').click();
    return [first, m.r.drawProfit, m.r.hist.at(-1).drawProfit];
  }), [800000, 800000, 800000]);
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
};
