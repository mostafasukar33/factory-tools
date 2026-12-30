'use strict';
// المكن والتوسعة (lib/assets.js) على جهاز لوحده وببيانات تجريبية بس. تشغيل سريع: node tests/run.js --only=ast
module.exports = async function assets(A, eq, tools = {}) {
  const wait = sel => A.waitForSelector(sel);
  const fill = (id, v) => A.fill(id, String(v));
  const ev = (f, x) => A.evaluate(f, x);
  const tab = async k => { await A.waitForFunction(() => location.hash === '#ast' && $('#p-ast #asAdd')); await ev(k => Assets.tab(k), k); };   // أقسام الصفحة: p المكان، m المكن، f التجهيزات، x المصاريف
  /* كل الأرقام اللي ممكن تتأثر، بالقرش */
  await ev(async () => {
    ensureVaults(); partSet();
    const t = todayISO(), v = defVault(), now = nowS(), d = n => addDays(t, -n);
    const party = (id, sec, name) => { const p = {id, sec, name, phone: '', note: '', noTot: false, at: now, upd: now, del: false}; db.parties.push(p); P.set(id, p); return p; };
    const ent = o => { const e = addEntry(o); applyAmounts(e); e.desc = docDesc(e); return e; };
    const tx = o => { const r = Object.assign({id: newId('t_'), type: 'exp', vault: v, to: '', note: '', at: now, upd: now, del: false, hist: []}, o); db.txs.push(r); IDX.tx.set(r.id, r); return r; };
    party('c1', 'mkt', 'عميل تجربة'); party('s1', 'sup', 'مورد خامة تجربة'); party('g1', 'sup', 'المكان الجديد – مكن وتجهيز'); party('g2', 'sup', 'بايع مكنة تجربة');
    for (let w = 9; w >= 1; w--) {
      ent({party: 's1', kind: 'pur', date: d(w * 7), lines: [{name: 'سابك تجربة', unit: 'كيلو', qty: 1000, price: 5000}]});
      ent({party: 's1', kind: 'ppay', date: d(w * 7), amt: 4000000, vault: v, method: 'نقدي'});
      ent({party: 'c1', kind: 'inv', date: d(w * 7), lines: [{name: 'خرطوم بيور تجربة', unit: 'كيلو', qty: 1000, price: 9000}]});
      ent({party: 'c1', kind: 'pay', date: d(w * 7), amt: 8500000, vault: v, method: 'نقدي'});
    }
    ent({party: 'g1', kind: 'ppay', date: d(10), amt: 5000000, vault: v, method: 'نقدي', note: 'كابلات'});                                  // الطريقة المؤقتة: دفعات من غير فاتورة
    ent({party: 'g2', kind: 'pur', date: d(9), lines: [{name: 'مكنة بثق تجربة', unit: 'قطعة', qty: 1, price: 30000000}]});                    // فاتورة شرا غلط: محسوبة خسارة
    ent({party: 'g2', kind: 'ppay', date: d(9), amt: 10000000, vault: v, method: 'نقدي'});
    tx({id: 't_mach', cat: 'c_exp5', amt: 2000000, date: d(8), note: 'عربون مكنة سحب'}); tx({cat: 'c_exp6', amt: 1500000, date: d(6), note: 'إيجار المكان الجديد'}); tx({cat: 'c_exp2', amt: 700000, date: d(6), note: 'كهربا المصنع'});
    reindex(); await astLoad();
    window.M = () => {
      const p = profitOf('2000-01-01', '2100-01-01'), n = jrdCalc(todayISO()), J = jrdTot(n, 0).net, X = jrdAst(n, 0);
      const k = document.createElement('div'); k.innerHTML = k3Html(); const kv = s => +k.querySelector(s).dataset.cnt, q = Overview.liquidity().q, F = Factory.analyze(Overview.read(addDays(todayISO(), -80), todayISO()), addDays(todayISO(), -80), todayISO());
      return {vault: vaultBal(''), profit: p.before, net: p.net, exp: p.exp, purch: p.purch, jrd: J, all: X ? X.all : J, ly: kv('.ly .n'), al: kv('.al .n'), sup: Overview.liquidity().q.need, held: q.held, cost: F.total};
    };
    window.D = (a, b) => Object.fromEntries(Object.keys(b).filter(k => a[k] !== b[k]).map(k => [k, b[k] - a[k]]));
    saveDB(); go('ast');
  });
  await wait('#p-ast .asG');
  const m0 = await ev(() => M());
  eq('قبل أي حاجة: مفيش مكن، والجرد من غير قسم المكن، والحساب المؤقت مقترح لوحده (اللي عليه فاتورة مش مقترح)', await ev(() => [astOn(), !!jrdCalc(todayISO()).ast, astOwe(), $$('#p-ast [data-g]').map(b => b.dataset.g), !!$('#asNet')]), [false, false, 0, ['g1'], false]);

  /* ١) الحساب المؤقت بيبقى تجهيز بدوسة */
  await A.click('#p-ast [data-g=g1]'); await wait('#aiOk');
  eq('قبل التأكيد بيقول إيه هيحصل (الخزنة والربح زي ما هم)', await ev(() => [$('#aiW').textContent.includes('الخزنة: زي ما هي'), $('#aiW').textContent.includes('الربح: زي ما هو'), $('#aiW').textContent.includes('50,000'), $('#aiK .on').dataset.v]), [true, true, true, 'f']);
  await fill('#aiN', 'كهربا وتجهيز'); await A.click('#aiOk'); await wait('#aiL');
  const m1 = await ev(() => M());
  eq('الحساب المؤقت بقى تجهيز: الخزنة والربح والجرد الشامل زي ما هم، والمبلغ خرج من «ليا» ومن دفعات الموردين', await ev(([a, b]) => { const x = D(a, b); return [x.vault, x.profit, x.all, x.ly, x.jrd, x.sup < 0]; }, [m0, m1]), [undefined, undefined, undefined, -5000000, -5000000, true]);

  /* ٢) مورد عليه فاتورة مكنة: بتخرج من المشتريات وتبقى استلام، ومورد الخامات مرفوض */
  await ev(() => go('ast')); await tab('m'); await A.click('#asNew'); await wait('#aiOk');
  await A.selectOption('#aiP', 's1');
  eq('مورد الخامات ممنوع يبقى حساب مكن (مشترياته كانت هتختفي)', await ev(() => { const w = $('#aiW').textContent.includes('بتشتري منه خامات'); $('#aiN').value = 'x'; $('#aiOk').click(); return [w, !!P.get('s1').ast, db.asts.length]; }), [true, false, 1]);
  await A.selectOption('#aiP', 'g2'); await fill('#aiN', 'مكنة بثق');
  eq('الفاتورة الغلط: بيقول إن الربح هيزيد بقيمتها، والسعر بيتملي منها', await ev(() => [$('#aiW').textContent.includes('هيزيد 300,000'), $('#aiA').value]), [true, '300,000']);
  await A.click('#aiOk'); await wait('#aiSt');
  const m2 = await ev(() => M());
  eq('الفاتورة الغلط: الربح والجرد الشامل زادوا بتمنها، والخزنة زي ما هي، والباقي فضل في «عليا»', await ev(([a, b]) => { const x = D(a, b); return [x.vault, x.profit, x.purch, x.all, x.al]; }, [m1, m2]), [undefined, 30000000, -30000000, 30000000, undefined]);

  /* ٣) مكنة جديدة بالتقسيط من حساب جديد: مقدم من الخزنة، ودفعة من جيب شريك */
  await ev(() => go('ast')); await tab('m'); await A.click('#asNew'); await wait('#aiOk');
  if (tools.segOk) await tools.segOk(A, 'المكن والتوسعة — نافذة مكنة');
  await fill('#aiN', 'مكنة سحب'); await fill('#aiPN', 'شركة مكن تجربة'); await fill('#aiA', '120000'); await A.click('#aiIn summary');
  await fill('#aiDn', '20000'); await fill('#aiIa', '30000'); await ev(() => { $('#aiId').value = todayISO(); });
  await A.click('#aiOk'); await wait('#dnY');
  eq('بعد ما يكتب المقدم بيسأله على طول: دفعته؟', await ev(() => [$('#modal h3').textContent.includes('20,000'), !!$('#dnM'), !!$('#dnN')]), [true, true, true]);
  await A.click('#dnY'); await wait('#pyOk'); eq('«أيوه» بتفتح الدفعة بالمبلغ جاهز وبتسأل الفلوس منين', await ev(() => [$('#pyAmt').value, $('#pyV').innerHTML.includes('من جيب')]), ['20,000', true]);
  await ev(() => closeModal()); await wait('#aiPay');
  const m3 = await ev(() => { window.NEW = astL().at(-1).id; return M(); });
  eq('مكنة جديدة من غير دفع: مفيش فلوس اتحركت ولا دين، بس القسط الجاي محجوز في السيولة', await ev(([a, b]) => D(a, b), [m2, m3]), {held: 3000000});
  eq('الأقساط: الباقي بعد المقدم على 4 (الأخير بالباقي)، والحساب الجديد برا الإجماليات', await ev(() => { const x = astCalc().it.get(NEW), p = P.get(x.a.pid); return [astInst(x).map(i => i.amt), p.name, p.ast, p.noTot, p.sec]; }), [[3000000, 3000000, 3000000, 1000000], 'شركة مكن تجربة', 1, true, 'sup']);
  eq('المقدم اللي لسه متسجلش باين لوحده، ومجموع المقدم والأقساط = الباقي', await ev(() => [$('#aiDnW h2').textContent.includes('20,000'), $('#aiI .cth b').textContent, $$('#p-ast .asH b')[2].textContent]), [true, '120,000', '120,000']);
  await A.click('#aiDnP'); await wait('#pyOk'); eq('زرار «أيوه، دفعته» في الصفحة: المبلغ مكتوب جاهز', await ev(() => $('#pyAmt').value), '20,000'); await A.click('#pyOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  const m4 = await ev(() => M());
  eq('المقدم من الخزنة: الخزنة وجرد التشغيل نقصوا بس، والربح والشامل و«ليا» و«عليا» والقسط زي ما هم', await ev(([a, b]) => { const x = D(a, b); delete x.sup; return x; }, [m3, m4]), {vault: -2000000, jrd: -2000000});
  eq('بعد تسجيل المقدم التنبيه اختفى، والأقساط = الباقي', await ev(() => [!!$('#aiDnW'), $('#aiI .cth b').textContent, $$('#p-ast .asH b')[2].textContent]), [false, '100,000', '100,000']);
  await A.click('#aiPay'); await wait('#pyOk'); await fill('#pyAmt', '15000'); await A.selectOption('#pyV', 'by:pc:l'); await A.click('#pyOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  const m5 = await ev(() => M());
  eq('دفعة من جيب شريك وهترجعله: الخزنة زي ما هي، و«عليا» زادت، والقسط المحجوز قل، والشامل زي ما هو', await ev(([a, b]) => { const x = D(a, b); delete x.sup; return x; }, [m4, m5]), {al: 1500000, held: -1500000});
  await A.click('#aiPay'); await wait('#pyOk'); await fill('#pyAmt', '5000'); await A.selectOption('#pyV', 'by:pb:c'); await A.click('#pyOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  const m6 = await ev(() => M());
  eq('شريك زوّد نصيبه: الشامل بس اللي زاد', await ev(([a, b]) => { const x = D(a, b); delete x.sup; return x; }, [m5, m6]), {all: 500000, held: -500000});
  await A.click('#aiPay'); await wait('#pyOk'); await fill('#pyAmt', '900000'); await A.click('#pyOk'); await wait('#pyWarn .sync');
  eq('صفر زيادة في دفعة المكن: بينبّه إنها هتعدّي المتفق عليه ومحفظش', await ev(() => { const r = [$('#pyWarn').textContent.includes('هيعدّي التمن'), astCalc().it.get(NEW).paid]; closeModal(); return r; }), [true, 4000000]);

  /* ٤) الاستلام: الباقي بيدخل «عليا»، وبيرجع لو اتلغى */
  await A.click('#aiGot'); await wait('#agOk'); await A.click('#agOk'); await wait('#aiUn');
  const m7 = await ev(() => M());
  eq('استلمت المكنة: «عليا» زادت بالباقي بس، والمشتريات والربح والشامل زي ما هم', await ev(([a, b]) => D(a, b), [m6, m7]), {al: 8000000});
  eq('كشف حساب البايع مظبوط (رصيده = الباقي) و«عليا للموردين» في الرئيسية فيها الباقي للمكن بس', await ev(() => { const a = IDX.ast.get(NEW), h = document.createElement('div'); h.innerHTML = hkCard('sup', allBalances()); return [balance(a.pid), astCalc().owe, +h.querySelector('b').dataset.cnt - 9 * 1000000]; }), [-8000000, 28000000, 28000000]);

  /* ٥) اشتغلت: التمن بيتوزع، والربح والشامل بينقصوا بنفس النصيب */
  await A.click('#aiSt'); await wait('#atOk'); await fill('#atL', '10'); await A.click('#atOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  const m8 = await ev(() => M());
  eq('اشتغلت: نصيب أول شهر (120,000 ÷ 120 شهر) نزل من الربح والشامل، ومن غير خزنة ولا تكلفة كيلو القديم', await ev(([a, b]) => D(a, b), [m7, m8]), {profit: -100000, net: -100000, exp: 100000, all: -100000});
  eq('مجموع كل الأنصبة = التمن بالقرش حتى لو مبيتقسمش، وكل شهر نصيب واحد (31 يناير بيقف على آخر فبراير في الأقساط)', await ev(() => {
    const a = {start: '2020-01-31', life: 1, base: 1000001, own: 1}, r = astDepRows(a); return [r.length, r.reduce((n, x) => n + x.amt, 0), r[0].date, r[1].date, new Set(r.map(x => x.date.slice(0, 7))).size, monAdd('2027-01-31', 1), monAdd('2026-11-30', 3, true)]; }), [12, 1000001, '2020-01-31', '2020-02-01', 12, '2027-02-28', '2027-02-01']);
  eq('تقرير الأرباح فيه سطر «نصيب المكن من تمنه»، والإجمالي = profitOf', await ev(() => { const y = todayISO().slice(0, 4), R = profitReport(y + '-01-01', y + '-12-31'), x = profitOf(y + '-01-01', y + '-12-31'); return [R.sum.some(z => z[0].includes(AST_DEP) && z[1] === '1,000'), R.sum.find(z => z[0] === 'الربح قبل الشركاء')[1] === fmtP(x.before)]; }), [true, true]);

  /* ٦) نقل مصروف قديم: الخزنة مبتتحركش، والربح بيرجع، والرجوع بيرجّع كل حاجة */
  await ev(() => { go('ast'); }); await wait('#asMove'); await A.click('#asMove'); await wait('#amL .cm');
  eq('القايمة المقترحة فيها مصروف المكنة بس (مش الإيجار ولا الكهربا)', await ev(() => $$('#amL .cm').map(x => x.querySelector('b').textContent)), ['إيجار المكان الجديد', 'عربون مكنة سحب']);
  await ev(() => $$('#amL .cm')[1].click()); await wait('#mvOk'); await ev(() => { $('#mvA').value = NEW; });
  eq('النقل بيقول التأثير قبل التأكيد', await ev(() => ['الخزنة: زي ما هي', 'هيزيد 20,000'].every(s => $('#mvI').textContent.includes(s))), true);
  await A.click('#mvOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  const m9 = await ev(() => M());
  eq('مصروف المكنة اتنقل: الخزنة زي ما هي، والربح والشامل زادوا بيه، و«عليا» قلت، وتكلفة الكيلو نضفت', await ev(([a, b]) => { const x = D(a, b); return [x.vault, x.profit, x.all, x.al, x.cost, x.exp]; }, [m8, m9]), [undefined, 2000000, 2000000, -2000000, -2000000, -2000000]);
  eq('المصروف القديم ملغي مش ممسوح، والدفعة بنفس اليوم والخزنة ووقت التسجيل', await ev(() => { const t = IDX.tx.get('t_mach'), e = E.get('e_ax_t_mach'); return [t.del, t.hist.length, e.amt === t.amt, e.date === t.date, e.vault === t.vault, e.at === t.at, e.ast === NEW]; }), [true, 1, true, true, true, true, true]);
  eq('«رجّعها مصروف»: كله رجع زي ما كان بالقرش', await ev(b => { Assets.unmove(E.get('e_ax_t_mach'), IDX.tx.get('t_mach')); return D(b, M()); }, m8), {});
  eq('الفترة المقفولة: المصروف القديم مبيتنقلش وأرقامها زي ما هي', await ev(() => { putSet('lock', addDays(todayISO(), -7)); const a = M(), r = Assets.move(IDX.tx.get('t_mach'), IDX.ast.get(NEW)); const x = [r, D(a, M()), IDX.tx.get('t_mach').del]; putSet('lock', ''); return x; }), [null, {}, false]);

  /* ٧) المكان على المصروف: بيتفهم من الكلام، وبيخرج من تكلفة كيلو القديم بس */
  eq('إيجار المكان الجديد اتعلّم لوحده وخرج من تكلفة الكيلو، والكهربا القديمة فضلت', await ev(() => [placeN(), Overview.read(addDays(todayISO(), -20), todayISO()).txs.map(x => x.note).sort()]
    .map(x => x), await ev(() => { window.placeN = () => db.txs.filter(x => !x.del && plOf(x) === 'n').map(x => x.note); })), [['إيجار المكان الجديد'], ['عربون مكنة سحب', 'كهربا المصنع']]);
  await ev(() => txModal('exp')); await wait('#txPl');
  if (tools.segOk) await tools.segOk(A, 'المكن والتوسعة — المكان في المصروف');
  await fill('#txA', '300'); await fill('#txN', 'نور المكان الجديد');
  eq('كتب «المكان الجديد» فالعلامة اتحطت لوحدها، ولو غيّرها بإيده بتكسب', await ev(() => { const a = $('#txPl .on').dataset.v; $('#txPl [data-v=b]').click(); $('#txN').value = 'نور المكان الجديد والقديم'; $('#txN').dispatchEvent(new Event('input')); return [a, $('#txPl .on').dataset.v]; }), ['n', 'b']);
  await A.click('#txOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  eq('المصروف المشترك اتسجل بعلامته وفضل في تكلفة الكيلو', await ev(() => { const x = db.txs.at(-1); return [x.pl, plOf(x), Overview.read(todayISO(), todayISO()).txs.some(z => z.note === x.note)]; }), ['b', 'b', true]);

  /* ٨) رد فلوس الشريك، والمكنة القديمة، والتأمين */
  const b0 = await ev(() => M());
  await ev(() => { go('ast'); }); await wait('#asP tr[data-pt=pc]'); await A.click('#asP tr[data-pt=pc]'); await wait('#apB'); await A.click('#apB'); await wait('#apV'); await fill('#apA', '10000'); await A.click('#apOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  const b1 = await ev(() => M());
  eq('رجّعت للشريك جزء: الخزنة و«عليا» نقصوا، والربح زي ما هو', await ev(([a, b]) => D(a, b), [b0, b1]), {vault: -1000000, jrd: -1000000, al: -1000000});
  await tab('m'); await A.click('#asOwn'); await wait('#aoOk'); await fill('#aoN', 'مكنة قديمة تجربة'); await fill('#aoA', '400000'); await A.click('#aoOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  const b2 = await ev(() => M());
  eq('مكنة قديمة: الجرد الشامل بس اللي زاد بقيمتها', await ev(([a, b]) => D(a, b), [b1, b2]), {all: 40000000});
  await ev(() => { const p = P.get('g1'), now = nowS(), a = {id: 'as_dep', k: 'd', name: 'تأمين الإيجار', pid: 'g1', price: 0, pl: 'n', note: '', inst: null, date: todayISO(), at: now, upd: now, del: false, hist: []}; Assets.page(); db.entries.filter(e => e.party === 'g1').forEach(e => { e.ast = astL()[0].id; }); db.asts.push(a); IDX.ast.set(a.id, a); payModal(p, 'ppay', null, {ast: 'as_dep'}); });
  await wait('#pyAs'); await fill('#pyAmt', '6000'); await A.click('#pyOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  const b3 = await ev(() => M());
  eq('تأمين المكان: الخزنة نقصت والربح والشامل زي ما هم', await ev(([a, b]) => D(a, b), [b2, b3]), {vault: -600000, jrd: -600000});
  await ev(() => go('ast/as_dep')); await wait('#aiBk'); await A.click('#aiBk'); await wait('#pyOk'); await fill('#pyAmt', '6000'); await A.click('#pyOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  eq('التأمين رجع: كله زي ما كان، ومش محسوب تحصيل من العملاء', await ev(([a, w]) => [D(a, M()), Overview.cashWeek(todayISO()).pay === w], [b2, await ev(() => db.entries.filter(e => !e.del && e.kind === 'pay' && !isAstMv(e) && e.date >= weekStart(todayISO()) && e.date <= todayISO()).reduce((n, e) => n + e.amt, 0))]), [{}, true]);

  /* ٨ب) التأمين اللي رجع مبيبانش «باقي عليك» (كان غلط قبل كده) */
  eq('تأمين رجع كله: مفيش باقي عليك، وحالته «رجع بالكامل»، ولو رجع جزء الباقي عند المالك مش دين', await ev(() => {
    const a = IDX.ast.get('as_dep'), pr = a.price; a.price = 600000; const S = Assets.sums(), x = astCalc().it.get('as_dep'), r = [astAgreed(x)];
    const e = x.pays.find(q => q.kind === 'pay'), amt = e.amt; e.amt = 200000; applyAmounts(e); const y = astCalc().it.get('as_dep'); r.push(y.paid, astAgreed(y) - y.paid, Assets.sums().rest === S.rest, astPayHint('as_dep').includes('والباقي 0'));
    e.amt = amt; applyAmounts(e); a.price = pr; Assets.tab('p'); return r; }), [0, 400000, 0, true, true]);
  await ev(() => go('ast/as_dep')); await wait('#aiPay'); await A.click('#aiPay'); await wait('#pyOk'); await fill('#pyAmt', '6500'); await A.click('#pyOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  await ev(() => payModal(P.get(IDX.ast.get('as_dep').pid), 'pay', null, {ast: 'as_dep'})); await wait('#pyOk'); await fill('#pyAmt', '7000'); await A.click('#pyOk'); await wait('#pyWarn .sync');
  eq('استرداد أكتر من اللي عند المالك: بينبّه ومحفظش', await ev(() => { const r = [$('#pyWarn').textContent.includes('أكبر منه'), astCalc().it.get('as_dep').paid]; closeModal(); return r; }), [true, 650000]);
  await ev(() => go('ast')); await tab('p'); await A.click('#p-ast [data-bk=as_dep]'); await wait('#pyOk');
  eq('«رجعلي» من الكارت: المبلغ جاهز', await ev(() => $('#pyAmt').value), '6,500'); await A.click('#pyOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));

  /* ٨ج) عقد الإيجار: القديم بيتحسب لوحده من غير ما يتعدل، والشهر بيتخصم مرة واحدة */
  await tab('p');
  const oldR = await ev(() => { window.TXOLD = JSON.stringify(db.txs); return [rentCalc().L.map(x => x.note), rentCalc().total, !!$('#asConN')]; });
  eq('من غير عقد: الإيجار القديم متعرف عليه، والصفحة بتطلب بيانات العقد', oldR, [['إيجار المكان الجديد'], 1500000, true]);
  const c1 = await ev(() => M()); await A.click('#asConN'); await wait('#acOk');
  eq('نافذة العقد مليانة من الإيجار القديم', await ev(() => [$('#acA').value, $('#modal .sync').textContent.includes('15,000')]), ['15,000', true]);
  await ev(() => { $('#acS').value = monAdd(todayISO(), -2, true); $('#acD').value = monAdd(todayISO(), 10, true); }); await fill('#acO', 'مالك تجربة'); await A.click('#acOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  eq('حفظ العقد: مفيش أي رقم فلوس اتغير، ولا أي حركة قديمة اتعدلت', await ev(a => [D(a, M()), JSON.stringify(db.txs) === TXOLD], c1), [{}, true]);
  eq('القديم سد أول شهر، والشهرين اللي بعده مطلوبين، والعقد 12 شهر', await ev(() => { const R = rentCalc(); return [R.ms.length, R.ms.slice(0, 3).map(p => p.got), R.due.length, $('#asRn').textContent.includes('متأخر'), $('#asRn').textContent.includes('شهرين')]; }), [12, [1500000, 0, 0], 2, true, true]);
  await A.click('#asRent'); await wait('#rnOk'); await A.click('#rnOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  const c2 = await ev(() => M());
  eq('دفع شهر: الخزنة والربح نقصوا 15,000، وبره تكلفة كيلو القديم، و«ليا» و«عليا» والتكلفة زي ما هم', await ev(([a, b]) => { const x = D(a, b); return [x.vault, x.profit, x.cost, x.ly, x.al]; }, [c1, c2]), [-1500000, -1500000, undefined, undefined, undefined]);
  await A.click('#asRent'); await wait('#rnOk'); await fill('#rnA', '6000'); await A.click('#rnOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  eq('دفع جزء: الباقي بس هو المطلوب', await ev(() => [toP($('#asRn strong').textContent), $('#asRn .asTg').textContent, rentCalc().due.length]), [900000, 'باقي جزء', 1]);
  await A.click('#asRent'); await wait('#rnOk'); await fill('#rnA', '24000'); await A.click('#rnOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  eq('دفع بزيادة: الشهر كمل والزيادة راحت للي بعده، والكارت «مدفوع» ومفيش زرار دفع', await ev(() => { const R = rentCalc(); return [R.ms.slice(0, 5).map(p => p.got), R.due.length, !!$('#asRent'), $('#asRn .asTg').textContent.includes('مدفوع')]; }), [[1500000, 1500000, 1500000, 1500000, 0], 0, false, true]);
  eq('نفس الشهر مبيتخصمش مرتين: مش موجود في اختيارات الدفع، ورقم الحركة ثابت بالشهر', await ev(() => { Assets.tab('p'); $('#asRents').click(); $('#acP').click(); const m = todayISO().slice(0, 7), o = [...$('#rnM').options].map(x => x.value), n = db.txs.length; $('#rnM').add(new Option('x', m)); $('#rnM').value = m; $('#rnOk').click(); const r = [o.includes(m), db.txs.length === n, !!IDX.tx.get('t_rn_' + m)]; closeModal(); return r; }), [false, true, true]);
  eq('زيادة الإيجار من شهر معين: الشهور المدفوعة بتفضل بسعرها', await ev(() => { $('#asCon').click(); $('#acE').click(); $('#acA').value = '18000'; $('#acA').dispatchEvent(new Event('input')); const v = !$('#acFW').hidden; $('#acOk').click(); const R = rentCalc(); return [v, R.ms.slice(0, 5).map(p => p.need), R.due.length]; }), [true, [1500000, 1500000, 1500000, 1500000, 1800000], 0]);
  eq('إلغاء إيجار من الخزنة بيرجّع الشهر مطلوب، والرجوع بيرجّعه', await ev(() => { const x = IDX.tx.get('t_rn_' + monAdd(todayISO(), -1).slice(0, 7)); x.del = true; const a = rentCalc(), r = [a.total, a.ms.reduce((n, p) => n + p.got, 0) + a.rest]; x.del = false; return [r[0] === r[1], r[0], rentCalc().total]; }), [true, 4500000, 6000000]);
  await A.waitForFunction(() => !$('#mask').classList.contains('on'));

  /* ٨د) النقل والتركيب بيزوّدوا تمن المكنة، والصيانة مصروف */
  const e0 = await ev(() => M());
  await ev(() => go('ast')); await tab('m'); await ev(() => $(`#p-ast [data-ex=${NEW}]`).click()); await wait('#xtOk');
  if (tools.segOk) await tools.segOk(A, 'المكن والتوسعة — نقل أو تركيب أو صيانة');
  await A.click('#xtK [data-v="نقل"]'); await fill('#xtA', '12000'); await A.click('#xtOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  const e1 = await ev(() => { window.XT = astL().find(a => a.on === NEW); return M(); });
  eq('نقل المكنة: الخزنة نقصت، والربح نقص نصيب أول شهر بس (12,000 ÷ 120)، والباقي للبايع و«عليا» زي ما هم', await ev(([a, b]) => { const x = D(a, b); return [x.vault, x.profit, x.all, x.al, astCalc().it.get(NEW).owe]; }, [e0, e1]), [-1200000, -10000, -10000, undefined, 8000000]);
  eq('مش باين كتجهيز لوحده ولا في اختيارات الدفع، وباين في كارت المكنة', await ev(() => { Assets.tab('f'); const f = !$(`#asBody [data-a=${XT.id}]`); Assets.tab('m'); return [f, astPayItems(P.get(IDX.ast.get(NEW).pid), null, {}).L.some(a => a.on), $(`#p-ast [data-a=${NEW}]`).closest('.asI').textContent.includes('12,000')]; }), [true, false, true]);
  eq('التكلفة الزيادة بتتوزع على اللي فاضل من عمر المكنة ومجموعها = المدفوع بالقرش', await ev(() => { const m = IDX.ast.get(NEW), e = E.get(XT.xe), s = [m.start, m.life, e.date, e.amt]; m.start = '2020-01-10'; m.life = 1; e.date = '2020-04-20'; e.amt = 1000001; const r = astDepRows(XT); const o = [r.length, r[0].date, r[1].date, r.reduce((n, x) => n + x.amt, 0)]; [m.start, m.life, e.date, e.amt] = s; return o; }), [9, '2020-04-20', '2020-05-01', 1000001]);
  await ev(() => payModal(P.get(ASX), 'ppay', E.get(XT.xe))); await wait('#pyDel'); await A.click('#pyDel'); await A.waitForFunction(() => E.get(XT.xe).del && !$('#mask').classList.contains('on'));
  eq('إلغاء النقل بيرجّع كل حاجة زي ما كانت بالقرش', await ev(a => D(a, M()), e0), {});
  await ev(() => { const e = E.get(XT.xe); e.del = false; delete e.delAt; touch(e); saveDB(); closeModal(); Assets.extra(NEW); }); await wait('#xtOk');
  eq('المكنة شغالة: الاختيار الجاهز صيانة، ومن الخزنة بس', await ev(() => [$('#xtK .on').dataset.v, $('#xtV').innerHTML.includes('من جيب')]), ['صيانة', false]);
  await fill('#xtA', '700'); await A.click('#xtOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  eq('الصيانة مصروف: الخزنة والربح نقصوا بيها، وتمن المكنة زي ما هو، وباينة في صفحتها', await ev(a => { const x = D(a, M()); go('ast/' + NEW); Assets.page(); return [x.vault, x.profit, db.txs.at(-1).mac === NEW, cName(db.txs.at(-1).cat), toP($('#aiF .cth b').textContent), toP($('#aiX .cth b').textContent)]; }, e1), [-70000, -70000, true, 'صيانة', 70000, 1200000]);
  eq('مكنة عليها نقل مبتتشالش', await ev(async () => { $('#aiEd').click(); $('#aiDel').click(); const r = [$('#toast').textContent.includes('نقل أو تركيب'), !!IDX.ast.get(NEW).del]; closeModal(); return r; }), [true, false]);
  eq('مصروف نقل قديم اتنقل «نقل وتركيب»: زوّد التمن ومنقصش من الباقي للبايع، والرجوع سليم', await ev(async () => {
    const t = {id: 't_wn', type: 'exp', cat: catsL('exp')[0].id, amt: 300000, vault: defVault(), to: '', date: todayISO(), note: 'ونش مكنة سحب', at: nowS(), upd: nowS(), del: false, hist: []}; db.txs.push(t); IDX.tx.set(t.id, t); const a = M(), o = astCalc().it.get(NEW).paid; go('ast'); Assets.page();
    $('#asMove').click(); $$('#amL .cm').find(x => x.textContent.includes('ونش')).click(); $('#mvA').value = 'x:' + NEW; $('#mvOk').click(); const x = D(a, M()), n = Assets.sums(), r = [x.vault, x.profit, astCalc().it.get(NEW).paid === o, t.del];
    $('#tUndo').click(); r.push(JSON.stringify(D(a, M()))); t.del = true; return r; }), [undefined, 300000 - 2500, true, true, '{}']);
  eq('فحص البيانات بيمسك إيجار موزع غلط', await ev(async () => { await new Promise((ok, no) => { if (typeof docRun === 'function') return ok(); const s = document.createElement('script'); s.src = 'lib/doctor.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); const a = (await docRun(false)).bad.map(x => x.k), R = rentCalc; window.rentCalc = () => { const x = R(); x.rest += 1; return x; }; const b = (await docRun(false)).bad.map(x => x.k); window.rentCalc = R; return [a, b]; }), [[], ['ast:rent']]);
  await ev(() => { closeModal(); });

  /* ٩) الشاشات والجرد والفحص والإحصائيات */
  await ev(() => go('ast'));
  for (const [k, n] of [['p', 'المكان'], ['m', 'المكن'], ['f', 'التجهيزات'], ['x', 'المصاريف']]) {
    await tab(k);
    if (tools.colOk && k !== 'p') await tools.colOk(`المكن والتوسعة — ${n}`, A, '#p-ast', '.cmt td.am,.cth b,.asMv strong');
    if (tools.fs5) eq(`المكن والتوسعة — ${n}: أحجام الخط من الخمسة بس`, await tools.fs5(A), [true, []]);
  }
  eq('زراير الأقسام: سطر واحد ونفس الارتفاع، والصفحة مش أعرض من الموبايل', await ev(() => { const b = $$('#asT button'), h = b.map(x => Math.round(x.getBoundingClientRect().height)); return [b.length, new Set(h).size, b.some(x => x.scrollWidth > x.clientWidth + 1), document.documentElement.scrollWidth <= innerWidth]; }), [4, 1, false, true]);
  eq('الأرقام فوق: المكن + المصاريف + التأمين = صافي المدفوع = مجموع كل الحركات بالقرش، والباقي = جمع الباقي في الكروت', await ev(() => {
    const v = $$('#p-ast .asH2 .g b').map(x => toP(x.textContent)), net = toP($('#asNet').textContent), S = Assets.sums();
    let left = 0; ['m', 'f'].forEach(k => { Assets.tab(k); $$('#asBody .asI td.neg').forEach(x => { left += toP(x.textContent); }); });
    return [v[0] + v[1] + v[2] === net, Assets.moves().reduce((n, m) => n + m.v, 0) === net, net === S.net, left === toP($('#asRest').textContent)]; }), [true, true, true, true]);
  await ev(() => { jrDate = ''; jrStock = null; go('jrd'); }); await wait('#jrAst');
  if (tools.colOk) await tools.colOk('الجرد الشامل', A, '#p-jrd', '.cmt td.am');
  eq('الجرد: «صافي الجرد» زي ما هو، وتحته «الجرد الشامل» = الصافي + المكن', await ev(() => { const n = jrdCalc(todayISO()), J = jrdAst(n, 0), v = toP($('#jrAst .jfin .am').textContent); return [v === J.all, J.all === jrdTot(n, 0).net + J.net, J.L.reduce((s, x) => s + (x.neg ? -x.a : x.a), 0) === J.net]; }), [true, true, true]);
  await ev(() => { $('#jrS').value = '1000'; $('#jrS').dispatchEvent(new Event('input')); $('#jrSave').click(); }); await A.waitForFunction(() => jrdSaved().length === 1);
  eq('الجرد المحفوظ فيه أرقام المكن ثابتة، ومطلع في الورقة', await ev(() => { const s = jrdSaved()[0], a = JSON.stringify(s.n.ast); const e = addEntry({party: 'g1', kind: 'ppay', date: todayISO(), amt: 100, vault: defVault()}); applyAmounts(e); const r = [JSON.stringify(jrdSaved()[0].n.ast) === a, jrdReport(s.date, s.n, s.stock, null).sum.some(x => x[0].startsWith('الجرد الشامل'))]; e.del = true; return r; }), [true, true]);
  eq('فحص البيانات: مفيش غلط أكيد (وفيهم مراجعة المكن بطريقتين)', await ev(async () => { await loadDoc0(); return (await docRun(true)).bad.map(x => x.t); }, await ev(() => { window.loadDoc0 = () => typeof docRun === 'function' ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'lib/doctor.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); })), []);
  eq('الفحص بيمسك حساب مكن رجع جوه الإجماليات', await ev(async () => { const p = P.get('g1'); p.noTot = false; const r = (await docRun(false)).bad.some(x => x.k === 'ast:totg1'); p.noTot = true; return r; }), true);
  eq('الإحصائيات: مجموعها = الأرباح بالقرش ومعاها نصيب المكن (check)، و«عليا» زي الرئيسية', await ev(async () => { const m = await import('./lib/stats-link.js'), o = await m.build(), a = m.sums(o, '1990-01-01', '2100-01-01'), b = profitOf('1990-01-01', '2100-01-01'), c = o.S.indexOf(AST_DEP); return [a.exp === b.exp, a.net === b.net, o.x.filter(x => x[2] === c).reduce((n, x) => n + x[3], 0), o.now.sup === astCalc().owe + 9 * 1000000]; }), [true, true, 110000, true]);
  eq('ملف Claude فيه المكن، والشيت بيتكتب فيه سطر مفهوم', await ev(async () => { await new Promise((ok, no) => { if (typeof claudeText === 'function') return ok(); const s = document.createElement('script'); s.src = 'lib/claude.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); return viewOf('ast', IDX.ast.get(NEW)).slice(1, 3); }), ['مكنة سحب', 'مكن وتوسعة: مكنة']);
  eq('صفحة حساب البايع: زرار المكن بدل فاتورة شرا، والتعديل مفيهوش «حساب فرعي»', await ev(async () => { go('p/' + IDX.ast.get(NEW).pid); await new Promise(r => setTimeout(r)); for (let i = 0; i < 100 && !$('#ppDoc'); i++) await new Promise(r => setTimeout(r, 20)); const t = $('#fbDoc').textContent.includes('المكن'); partyModal(P.get(IDX.ast.get(NEW).pid)); const h = !$('#pmNoTot').getClientRects().length && !$('#pmSec').getClientRects().length; $('#pmOk').click(); return [t, h, P.get(IDX.ast.get(NEW).pid).noTot]; }), [true, true, true]);

  /* ١٠) إلغاء الاستلام بيرجّع الدين، وجهاز على نسخة قديمة بيسحب كله مرة واحدة */
  await ev(() => { const a = IDX.ast.get(NEW); a.start = ''; a.life = 0; a.base = 0; go('ast/' + NEW); Assets.page(); }); await A.waitForFunction(() => location.hash === '#ast/' + NEW && $('#aiUn'));
  const c0 = await ev(() => M()); await A.click('#aiUn'); await A.click('#cOk'); await A.waitForFunction(() => !astCalc().it.get(NEW).got);
  eq('«مستلمتهاش»: «عليا» نقصت بالباقي بس', await ev(([a, b]) => D(a, b), [c0, await ev(() => M())]), {al: -8000000});
  eq('أول فتحة بالنسخة الجديدة: سحب كامل مرة واحدة من الشيت والسيرفر (سجلات المكن اللي النسخة القديمة اتخطتها)', await ev(() => { delete db.cfg.astPull; db.cfg.cursor = 55; const s0 = db.cfg.srv; db.cfg.srv = {cur: 77}; route(); const r = [db.cfg.cursor, db.cfg.srv.cur, db.cfg.astPull]; db.cfg.cursor = 9; route(); r.push(db.cfg.cursor); db.cfg.srv = s0; return r; }), [0, 0, 1, 9]);

  /* ١١) المرحلة التانية: الخامة نزلت فين، والنقل بين المكانين، ومرتبات وعمال المكان الجديد من تطبيق حسن */
  const r0 = await ev(() => M());
  const onAst = async () => { await ev(() => go('ast')); await A.waitForFunction(() => location.hash === '#ast' && document.body.dataset.pg === 'ast' && $('#p-ast #asAdd')); await ev(() => Assets.tab('p')); };
  await onAst(); await ev(() => docModal(P.get('s1'), 'pur')); await wait('#dcPl');
  if (tools.segOk) await tools.segOk(A, 'الفاتورة — نزلت فين');
  await fill('#dcLines .li:nth-child(1) [data-f=name]', 'سابك تجربة'); await fill('#dcLines .li:nth-child(1) [data-f=qty]', '2000'); await fill('#dcLines .li:nth-child(1) [data-f=price]', '50');
  eq('فاتورة الشرا: العادي القديم', await ev(() => $('#dcPl .on').dataset.v), 'o');
  await A.click('#dcPl [data-v=n]'); await A.click('#dcOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  await ev(() => { window.INV = db.entries.filter(e => !e.del && e.party === 's1' && e.kind === 'pur').at(-1); }); await onAst(); await wait('#asR');
  eq('الفاتورة على المكان الجديد: نفس أثرها على المورد والأرباح زي أي فاتورة، والكيلو بان في المكان الجديد', await ev(a => { const x = D(a, M()); return [INV.pl, x.purch, x.al, x.vault, toP($('#asR .cth b').textContent) / 100]; }, r0), ['n', 10000000, 10000000, undefined, 2000]);
  const r1 = await ev(() => M());
  await A.click('#asRaw'); await wait('#rmOk'); if (tools.segOk) await tools.segOk(A, 'المكن والتوسعة — نقل خامة');
  await fill('#rmK', '500'); await A.selectOption('#rmN', 'recycle'); await A.click('#rmOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  await A.click('#asRaw'); await wait('#rmOk'); await A.click('#rmT [data-v=o]'); await fill('#rmK', '300'); await A.click('#rmOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  eq('النقل كيلو بس: مفيش أي رقم فلوس اتغير، والأنواع راكبة', await ev(a => [D(a, M()), $$('#asR tr[data-rk]').map(x => x.dataset.rk + ':' + toP(x.querySelector('.am').textContent) / 100)], r1), [{}, ['pure:1700', 'recycle:500']]);
  await A.click('#asRaw'); await wait('#rmOk'); await A.click('#rmT [data-v=o]'); await fill('#rmK', '9000'); await A.click('#rmOk');
  eq('مينفعش يرجع أكتر من اللي نزل هناك', await ev(() => { const r = [$('#mask').classList.contains('on'), $$('#asR tr').length]; closeModal(); return r; }), [true, 2]);
  await ev(() => { $('#asR tr[data-rk=recycle]').click(); }); await wait('#modal .cm'); await A.click('#modal .cm'); await wait('#rmDel'); await A.click('#rmDel'); await A.click('#cOk'); await A.waitForFunction(() => $$('#asR tr[data-rk]').length === 1);
  eq('إلغاء النقلة، وكل نقلة سجل إعداد لوحده (كل النسخ بتزامنه)', await ev(() => [db.sets.filter(r => r.id.startsWith('rmv_')).map(r => !!r.del).sort(), $$('#asR tr[data-rk]').map(x => x.dataset.rk)]), [[false, true], ['pure']]);
  await ev(() => docModal(P.get('s1'), 'pur', INV)); await wait('#dcPl'); await A.click('#dcPl [data-v=o]'); await A.click('#dcOk'); await A.waitForFunction(() => !$('#mask').classList.contains('on'));
  eq('تغيير مكان الفاتورة بس: بيتحفظ، والقديم في سجل التعديلات، ومفيش فلوس اتحركت', await ev(a => [INV.pl, INV.hist.length, INV.hist[0].pl, D(a, M())], r1), ['', 1, 'n', {}]);

  /* شيت المرتبات تجريبي في الذاكرة: عامل في الجديد، وعامل راح يومين، وأسبوع مقفول */
  await ev(async () => {
    const t = todayISO(); let th = thuOnOrAfter(addDays(t, -14)), d = n => addDays(th, n);
    const day = (a, np) => Object.assign({days: {[d(-5)]: 1, [d(-4)]: 1, [d(-3)]: 1, [d(-2)]: 0, [d(-1)]: 1, [th]: 1}, daysPay: 100001, fridayPay: 0, bonus: 0, prevFridayDelta: 0}, a, np ? {np} : {});
    const rows = {w1: day({w: 'w1'}), w2: day({w: 'w2', npl: 1, bonus: 5000}, [d(-5), d(-4), d(-3), d(-1), th]), w3: day({w: 'w3'}, [d(-5), d(-4)])};
    const R = (id, kind, data) => ({id, kind, upd: 1, del: false, data});
    window.ROWS = [R('w1', 'wk', {name: 'أ'}), R('w2', 'wk', {name: 'ب', pl: 'n'}), R('w3', 'wk', {name: 'ج'}), R('lk_' + th, 'lk', {thu: th, snap: {rows}}),
      ...['w1', 'w2', 'w3'].map((w, i) => R('pd_' + w, 'pd', {w, thu: th, amt: [100001, 95001, 80001][i], date: th})), R('ad2', 'adv', {w: 'w2', amt: 10000, date: th}), R('ad3', 'adv', {w: 'w3', amt: 20000, date: th}),
      R('x1', 'exp', {amt: 3000, date: th, note: 'شاي'}), R('x2', 'exp', {amt: 7000, date: th, note: 'لمض', pl: 'n'}), R('x3', 'exp', {amt: 900, date: th, note: 'مسامير للمكان الجديد'}), R('x4', 'exp', {amt: 500, date: th, note: 'نقل من المكان الجديد', pl: 'o'})];
    window.TH = th; window.callSheet0 = callSheet; window.callSheet = async (b, u) => u === 'https://script.google.com/macros/s/AST-PAY/exec' ? {ok: true, rows: ROWS.map(x => JSON.parse(JSON.stringify(x))), next: 99, more: false} : callSheet0(b, u);
    putSet('paySheet', {u: 'https://script.google.com/macros/s/AST-PAY/exec', k: 'Ast-Pay-Key-1'}); localStorage.setItem('fo_auto', '1');
    window.S0 = M(); await hsLoad('hsPull'); await hsPull(true);
  });
  eq('مصاريف حسن: سطر واحد لكل نوع بالإجمالي زي ما كان، وجواه نصيب المكان الجديد', await ev(() => ['wk', 'adv', 'oth'].map(k => { const t = IDX.tx.get(`t_hs_${TH}_${k}`); return [t.amt, t.np]; })), [[275003, 95001 + 32000], [30000, 10000 + 8000], [11400, 7900]]);
  eq('الأرباح نزلت بكل المصاريف (المكانين)، والخزنة زي ما هي', await ev(() => { const x = D(S0, M()); return [x.profit, x.vault]; }), [-(275003 + 30000 + 11400), undefined]);
  eq('تكلفة كيلو القديم فيها أجور القديم بس، والجديد + القديم = الأجور كلها بالقرش', await ev(() => { const l = db.pay.recs['lk_' + TH], s = o => Object.values(o).reduce((n, a) => n + a, 0), w = Overview.read(addDays(TH, -10), todayISO()).wages.reduce((n, x) => n + x[1], 0); return [w + s(l.earnedN) === s(l.earned), s(l.earned), s(l.earnedN)]; }), [true, 305003, 105001 + 40000]);
  await onAst(); await tab('x');
  eq('الصفحة: مرتبات وسلف ومصاريف المكان الجديد لوحدها، ومجموعها راكب', await ev(() => { const n = c => { const r = $(`#asX tr[data-xc="${c}"] .am`); return r ? toP(r.firstChild.textContent) : 0; }; const all = $$('#asX tr[data-xc] .am').reduce((s, x) => s + toP(x.firstChild.textContent), 0); return [n('c_hwk'), n('c_hadv'), n('c_hoth'), all === toP($('#asX .cth b').textContent)]; }), [127001, 18000, 7900, true]);
  eq('لو حسن نقل العامل للجديد والأسبوع لسه مفتوح: السلفة كلها على الجديد، ولما يتقفل بتتظبط لوحدها', await ev(async () => {
    const th2 = addDays(TH, 7); ROWS.push({id: 'ad9', kind: 'adv', upd: 1, del: false, data: {w: 'w2', amt: 4000, date: th2}}); await hsPull(true); const a = IDX.tx.get(`t_hs_${th2}_adv`).np;
    ROWS.push({id: 'lk_' + th2, kind: 'lk', upd: 1, del: false, data: {thu: th2, snap: {rows: {w2: {w: 'w2', npl: 1, days: {[addDays(th2, -5)]: 1, [addDays(th2, -4)]: 1}, daysPay: 50000, fridayPay: 0, bonus: 0, prevFridayDelta: 0, np: [addDays(th2, -5)]}}}}}); await hsPull(true);
    return [a, IDX.tx.get(`t_hs_${th2}_adv`).np, IDX.tx.get(`t_hs_${th2}_adv`).amt]; }), [4000, 2000, 4000]);
  eq('النسخة القديمة من الحسابات كانت هتعدّل السطر نفسه من غير تكرار، والسحب التاني مبيغيرش حاجة', await ev(async () => { const n = () => db.txs.filter(t => t.id.startsWith('t_hs_') && !t.del).length, a = n(), v = dataVer, P0 = hsPend().length; await hsPull(true); return [n() === a, P0, hsPend().length]; }), [true, 0, 0]);
  eq('فحص البيانات سليم بعد المرحلة التانية، والإحصائيات بتبني من غير فرق', await ev(async () => { const m = await import('./lib/stats-link.js'); await m.build(); return (await docRun(true)).bad.map(x => x.t); }), []);
  await ev(() => { window.callSheet = callSheet0; localStorage.setItem('fo_auto', '0'); });
};
