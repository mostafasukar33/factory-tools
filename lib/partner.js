/* شريك في عميل = الشريك بالتكلفة (بطلبه 16/12/2026، والكود منفصل بطلبه 17/12، plans/partner-customer.md).
   بيتحمّل وقت الحاجة بس (ptnLoad في accounts.html)، والحسابات مبتتقلش بيه.
   - الشريك مساهم (ivp) بـ mode 'k'، عملاؤه في parties [{party, from}] (الأول كمان في party/from علشان شاشات المساهمين)، ونسبته pct (50 = 50%)،
     والمصنعية mfg بالقرش للكيلو. سعر الخامة بيكتبه مصطفى بنفسه (بطلبه 19/12: مفيش خلطة ولا متوسط): الخانة بآخر سعر حطه،
     وآخر شراء بيور (من غير مبلور ولا كسر) اقتراح بدوسة بس. msrc القديم فاضل في السجلات ومبقاش بيتقري.
   - كل فاتورة أو مرتجع لعميله من from بيتسعّر مرة (سجل ivr نوعه cost): الكيلو × (الخامة + المصنعية) = التكلفة،
     والبيع (بعد نصيبه من الخصم) − التكلفة − النقل = صافي الربح، ونصيب الشريك amt = الصافي × نسبته والقرش الفردي للمصنع (cut).
     السجل بيحفظ الأسعار والنتيجة، فـ ivSums/ivProfit/jrdCalc في الحسابات بيقروه زي ما هما (ivSign = amt).
   - الفاتورة لو اتعدّلت الحسبة بتتعاد لوحدها بنفس الأسعار (sync بعد كل حفظ ومزامنة)، ولو فيها صنف جديد مالوش وزن أو تكلفة بتتعلّم rev
     «راجع التسعير». الفاتورة لو اتلغت أو اتشالت من الشراكة التسعير بيتلغي لوحده (adel) ويرجع لو رجعت.
   - خصم/تسوية العميل (adj) بيتقسم لوحده: سجل adj برقم ثابت ir_ka_<الشريك>_<الحركة> علشان الجهازين ميكرروهوش.
   - مصروف الشراكة = مصروف خزنة عادي (txs من غير iv، فبيدخل مصروفات المصنع) + سجل exp بنصيب الشريك منه (tx = رقم المصروف).
   - الشريك مبيشوفش فاتورة غير بعد ما مصطفى يأكدها (بطلبه 19/12): الفاتورة اللي لسه متسعّرتش مش موجودة عنده خالص (ولا في حساب العميل)،
     واللي اتعدّلت بعد التأكيد بتتحسب تاني بنفس الأسعار بس الشريك بيفضل شايف اللي اتأكد (pub) لحد ما يأكد تاني (chg). seen/sums(v, true)/cust(.., v) = عين الشريك.
   - مساهم قديم (ربح شهري أو من حساب عميل) يتحول لشريك (conv، بطلبه 19/12): نفس السجل، وحركاته القديمة (ship/prof/exp من غير tx) بتفضل في رصيده (S.old)
     ومبتدخلش في حسبة الشراكة، والبداية بعد آخر ربح اتسجله كمساهم (conv.min) علشان مفيش فاتورة تتحسب مرتين.
   كل الفلوس بالقرش أرقام صحيحة، والكيلو لحد 3 أرقام عشرية، ومفيش حاجة بتتمسح (del + hist). */
'use strict';
const Partner = (() => {
  const F = Factory;
  const isK = v => !!v && !v.del && v.mode === 'k';
  const list = () => db.ivps.filter(isK);
  const bpOf = v => Math.round((v.pct === undefined || v.pct === null || v.pct === '' ? 50 : +v.pct) * 100);   // 50% = 5000
  /* نصيب الشريك من مبلغ: ناحية الصفر، فالقرش الفردي دايماً على المصنع (في المكسب والخسارة والمصروف) */
  const cut = (n, bp) => { const x = n * bp; return x >= 0 ? Math.floor(x / 10000) : -Math.floor(-x / 10000); };
  const pctN = bp => (bp / 100).toLocaleString('en-US', {maximumFractionDigits: 2}) + '%';
  const pctTxt = bp => RLM + pctN(bp);   // ورقة الـ PDF: من غيرها «(50%)» بتطلع «(%50)» جنب الكلام العربي
  const pctB = bp => `<bdi dir="ltr">${pctN(bp)}</bdi>`;
  const has = x => typeof x === 'number' && x >= 0;
  const parties = v => (v.parties && v.parties.length ? v.parties : v.party ? [{party: v.party, from: v.from || ''}] : []).filter(x => x && x.party);
  const fromOf = (v, pid) => { const x = parties(v).find(x => x.party === pid); return x ? x.from || '' : null; };
  /* الحركة من الشراكة: لعميل من عملائه، من يوم بدايته معاه، ومش متشالة بإيده (skip) */
  const inPt = (v, e) => { const f = fromOf(v, e.party); return f !== null && e.date >= f && !(v.skip || []).includes(e.id); };
  const ownerOf = e => list().find(v => inPt(v, e)) || null;
  const isDoc = e => e.kind === 'inv' || e.kind === 'rinv';
  const costOf = (v, id) => db.ivrs.find(r => !r.del && r.iv === v.id && r.k === 'cost' && r.src === id) || null;
  const lkL = l => F.clean(l.name) + '|' + (l.unit || '');   // نفس مفتاح وزن الصنف في إعدادات المصنع (fxW)
  const lkX = x => F.clean(x.n) + '|' + (x.u || '');
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  /* بصمة الفاتورة: الأصناف والكميات والأسعار والخصم والتاريخ. لو اتغيرت الحسبة بتتعاد */
  const sigOf = e => hash(JSON.stringify([e.kind, e.party, e.date, (e.lines || []).map(l => [l.name, l.unit || '', +l.qty || 0, l.price || 0]), e.disc || 0]));
  const kgTxt = k => fmtQ(Math.abs(Math.round(k * 1000) / 1000)) + ' كجم';
  const dm = iso => { const [, m, d] = (iso || '').split('-'); return d ? `${+d}${RLM}/${RLM}${+m}` : ''; };
  const docName = e => e.kind === 'rinv' ? 'مرتجع' : 'فاتورة';
  const cfgOf = () => F.config(getSet('fxCfg', null));
  /* حركة من حساب المساهمة قبل التحويل (عمولة شحنة أو ربح أو مصروف اتكتب بإيده): بتفضل في رصيده بس مش من حسبة الشراكة */
  const isOld = r => r.k === 'ship' || r.k === 'prof' || (r.k === 'exp' && !r.tx) || (r.k === 'adj' && !String(r.id).startsWith('ir_ka_'));
  /* اللي الشريك شايفه من التسعير: الأرقام اللي اتأكدت آخر مرة (pub) لو الفاتورة اتعدّلت بعدها ولسه متأكدتش */
  const PUB = ['bp', 'original', 'date', 'kg', 'sale', 'matT', 'mfgT', 'ucT', 'fr', 'net', 'amt', 'mat', 'mfg', 'frTx', 'ls', 'sig'];
  const pubOf = r => { const o = {}; PUB.forEach(k => { if (r[k] !== undefined) o[k] = r[k]; }); if (r.ret) o.ret = 1; return o; };
  const seen = r => r.pub ? Object.assign({}, r, r.pub, {ret: r.pub.ret}) : r;
  const fixedWhy = new Set(['بالكيلو', 'طن', 'وزن في الاسم', 'وزن الصنف المكتوب']);

  /* ---------- الكيلو والتكلفة ---------- */
  /* وزن الوحدة: الكيلو والطن والوزن المكتوب في الاسم أو في إعدادات المصنع ثابت، وغيره تقديري أو ناقص. الصنف اللي مش خرطوم = صنف جاهز (trade) */
  function unit(l, side, date, cfg, W) {
    const pr = F.product(l, side, Overview.weight(l.name, l.unit, date, W), cfg), q = +l.qty || 0;
    if (!pr) return {trade: true, per: 0, fixed: false};
    const per = q ? Math.round(pr.kg / q * 1000) / 1000 : 0;
    return {trade: false, per, type: pr.type, guess: !!pr.guess, why: pr.why, fixed: per > 0 && fixedWhy.has(pr.why)};
  }
  /* حسبة فاتورة أو مرتجع: o = {mat, mfg, fr, bp} بالقرش، ولكل سطر لو اتغير: lm (سعر كيلو خامته)، lw (كيلو الوحدة)، uc (تكلفة الوحدة للصنف الجاهز) */
  function calc(e, side, o, cfg, W) {
    const L = e.lines || [], tot = L.map(lineTot), rev = tot.reduce((a, b) => a + b, 0), d = e.disc || 0;
    const sh = tot.map(t => rev && d && t ? Math.round(d * t / rev) : 0), i0 = tot.findIndex(t => t);   // نفس docShares بالظبط
    if (i0 >= 0 && d) sh[i0] += d - sh.reduce((a, b) => a + b, 0);
    const sg = e.kind === 'rinv' ? -1 : 1, ls = [], miss = [];
    let kg = 0, sale = 0, matT = 0, mfgT = 0, ucT = 0;
    L.forEach((l, i) => {
      const q = +l.qty || 0, u = unit(l, side, e.date, cfg, W), x = {n: l.name, u: l.unit || '', q, s: sg * (tot[i] - sh[i])};
      const lw = o.lw && o.lw[i] > 0 ? o.lw[i] : 0, uc = o.uc && o.uc[i];
      if (has(uc) || (u.trade && !lw)) {
        if (!has(uc)) miss.push(i);
        x.c = has(uc) ? uc : 0; x.t = sg * Math.round(q * x.c); ucT += x.t;
      } else {
        const w = lw || u.per; if (!(w > 0)) miss.push(i);
        const k = Math.round(q * (w || 0) * 1000) / 1000, m = o.lm && o.lm[i] != null ? o.lm[i] : o.mat || 0;
        Object.assign(x, {w: w || 0, kg: sg * k, m, mt: sg * Math.round(k * m), ft: sg * Math.round(k * (o.mfg || 0))});
        kg += x.kg; matT += x.mt; mfgT += x.ft;
      }
      sale += x.s; ls.push(x);
    });
    const fr = o.fr || 0, net = sale - matT - mfgT - ucT - fr;
    return {ls, miss, kg: Math.round(kg * 1000) / 1000, sale, matT, mfgT, ucT, fr, net, amt: cut(net, o.bp)};
  }
  /* نفس الأسعار على الفاتورة بعد ما اتعدّلت: كل صنف بسعره ووزنه القديم، والجديد بوزن إعدادات المصنع. صنف جديد مالوش وزن أو تكلفة = null (راجعها) */
  function redo(e, r) {
    const p = P.get(e.party); if (!p) return null;
    const old = new Map(); (r.ls || []).forEach(x => { const k = lkX(x); if (!old.has(k)) old.set(k, x); });
    const o = {mat: r.mat || 0, mfg: r.mfg || 0, fr: r.fr || 0, bp: r.bp, lm: [], lw: [], uc: []};
    (e.lines || []).forEach((l, i) => { const x = old.get(lkL(l)); if (!x) return; if (has(x.c)) o.uc[i] = x.c; else { if (x.w > 0) o.lw[i] = x.w; if (x.m !== o.mat) o.lm[i] = x.m; } });
    const c = calc(e, p.sec, o, cfgOf(), getSet('fxW', null) || {});
    return c.miss.length ? null : c;
  }
  const snapOf = (e, c) => ({date: e.date, kg: c.kg, sale: c.sale, matT: c.matT, mfgT: c.mfgT, ucT: c.ucT, fr: c.fr, net: c.net, amt: c.amt, ls: c.ls, sig: sigOf(e)});
  const histOf = (r, why) => ({t: nowS(), date: r.date, desc: `${why}: صافي ${fmtP(r.net || r.tot || 0)}، نصيب الشريك ${fmtP(r.amt)}`, dr: Math.max(0, r.amt), cr: Math.max(0, -r.amt)});

  /* ---------- المتابعة لوحدها (بعد كل حفظ ومزامنة) ---------- */
  /* الدفعة بتسد الأقدم الأول (بطلبه 19/12): الرصيد اللي كان على العميل قبل الشراكة بيتسد الأول بالدفعات والخصومات،
     فاللي فاضل منه = القديم − اللي اتدفع واتخصم من يوم الشراكة (والشيك المرتجع بيرجّعه). before = لحد قبل الحركة دي */
  const credOf = x => x.kind === 'pay' ? (x.cr || 0) - (x.dr || 0) : x.kind === 'bnc' ? -((x.dr || 0) - (x.cr || 0)) : x.kind === 'adj' ? Math.max(0, (x.cr || 0) - (x.dr || 0)) : 0;
  const openingOf = (pid, from) => from ? balance(pid, from) : db.entries.reduce((n, e) =>
    !e.del && e.party === pid && e.kind === 'open' ? n + (e.dr || 0) - (e.cr || 0) : n, 0);
  // رد شيك سابق للبداية يعيد الدين السابق حتى لو كان رصيد الافتتاح صفراً.
  const priorBounce = (e, from) => e.kind === 'bnc' && E.get(e.ref)?.date < from;
  const remainingOld = (old, credits) => Math.max(0, old - Math.max(0, credits));
  function oldAt(v, before) {
    const pid = before.party, from = fromOf(v, pid) || '';
    let old = openingOf(pid, from), credits = 0;
    for (const e of db.entries) {
      if (e.del || e.party !== pid || e.kind === 'open' || e.date < from || entCmp(e, before) >= 0) continue;
      if (priorBounce(e, from)) old -= credOf(e);
      else if (e.kind === 'rinv' && v.priorReturns?.includes(e.id) && v.skip?.includes(e.id)) credits += e.cr || 0;
      else credits += credOf(e);
    }
    return remainingOld(old, credits);
  }
  // فرق خصم تاريخي بسبب إعادة توزيع القديم: اعرضه أولاً من غير كتابة تلقائية.
  function sync(reviews, accepted) {
    if (typeof db === 'undefined' || !db || !db.ivps.length) return 0;
    const L = list(); if (!L.length) return 0;
    const now = nowS(); let n = 0;
    const off = r => {
      if (r.del) return;
      if (r.k === 'cost') (r.hist ||= []).push(histOf(seen(r), 'إلغاء أو استبعاد بعد التأكيد'));
      r.del = true; r.delAt = now; r.adel = 1; touch(r); n++;
    };
    const on = r => { if (!r.del) return; r.del = false; delete r.delAt; delete r.adel; delete r.pendingCancel; touch(r); n++; };
    for (const v of L) {
      const bp = bpOf(v), one = new Map();
      /* نفس الفاتورة اتسعّرت على جهازين قبل ما يتزامنوا: بيفضل آخر تسعير بس (نفس القرار على الجهازين) */
      for (const r of db.ivrs) {
        if (r.del || r.iv !== v.id || r.k !== 'cost') continue;
        const o = one.get(r.src); if (!o) { one.set(r.src, r); continue; }
        const [keep, drop] = (o.upd || 0) > (r.upd || 0) || ((o.upd || 0) === (r.upd || 0) && o.id > r.id) ? [o, r] : [r, o];
        one.set(r.src, keep); drop.del = true; drop.delAt = now; drop.dup = 1; touch(drop); n++;
      }
      for (const r of db.ivrs) {
        if (r.iv !== v.id || (r.del && !r.adel) || isLocked(r.date)) continue;   // الفترة المقفولة أرقامها متتغيرش
        if (r.k === 'cost') {
          const e = E.get(r.src);
          if (!e || !P.get(e.party)) continue;   // الفاتورة لسه موصلتش الجهاز ده (المزامنة جت على أجزاء): متلمسش التسعير
          if (e.del || !isDoc(e) || !inPt(v, e)) {
            if (!r.del && e.del && inPt(v, e)) r.pendingCancel = e.party;
            off(r); continue;
          }
          if (r.del) {
            if (costOf(v, r.src)) {
              if (r.pendingCancel) { delete r.pendingCancel; touch(r); n++; }
              continue;
            }
            on(r);
          }
          if (r.sig === sigOf(e)) {
            if (r.rev) { delete r.rev; touch(r); n++; }
            continue;
          }
          const c = redo(e, r);
          if (!c) { if (!r.rev) { r.rev = 1; touch(r); n++; } continue; }
          (r.hist = r.hist || []).push(histOf(r, 'قبل تعديل الفاتورة'));
          if (!r.pub) r.pub = pubOf(r);   // الشريك بيفضل شايف اللي اتأكد لحد ما مصطفى يأكد التعديل
          Object.assign(r, snapOf(e, c)); if (e.kind === 'rinv') r.ret = 1; else delete r.ret; delete r.rev;
          if (r.pub.sig === r.sig) { delete r.pub; delete r.chg; } else r.chg = 1;   // رجعت زي ما اتأكدت بالظبط
          touch(r); n++;
        } else if (r.k === 'exp' && r.tx) {
          const t = IDX.tx.get(r.tx);
          if (!t) continue;   // نفس الكلام: المصروف لسه موصلش
          if (t.del || t.type !== 'exp') { off(r); continue; }
          on(r);
          const amt = cut(t.amt, r.bp || bp);
          if (amt !== r.amt || t.amt !== r.tot || t.date !== r.date) { (r.hist = r.hist || []).push(histOf(r, 'قبل تعديل المصروف')); Object.assign(r, {amt, tot: t.amt, date: t.date}); touch(r); n++; }
        }
      }
      const ps = new Set(parties(v).map(x => x.party));
      for (const e of db.entries) {
        if (e.kind !== 'adj' || !ps.has(e.party) || isLocked(e.date)) continue;
        const id = 'ir_ka_' + v.id + '_' + e.id, r = IDX.ivr.get(id), live = !e.del && inPt(v, e), full = (e.dr || 0) - (e.cr || 0);
        const od = live && full < 0 ? Math.min(-full, oldAt(v, e)) : 0, tot = full + od;   // od = اللي راح للرصيد القديم (على المصنع لوحده)
        if (!r) { if (!live) continue; const x = {id, iv: v.id, k: 'adj', allocationVersion: 2, src: e.id, date: e.date, tot, bp, amt: cut(tot, bp), note: e.note || '', at: now, upd: now, del: false, hist: []}; if (od) x.od = od; db.ivrs.push(x); IDX.ivr.set(id, x); n++; continue; }
        if (!live) { off(r); continue; }
        if (r.del && !r.adel) continue;
        on(r);
        const amt = cut(tot, r.bp || bp);
        if (!r.allocationVersion && (r.od || 0) !== od && r.date === e.date && r.tot - (r.od || 0) === full) {
          const key = JSON.stringify([id, r.amt, amt, r.od || 0, od, e.date, full]);
          if (accepted !== key) {
            if (Array.isArray(reviews)) reviews.push({key, iv: v.id, date: e.date, previous: r.amt, next: amt, od});
            continue;
          }
        }
        if (amt !== r.amt || tot !== r.tot || e.date !== r.date || (e.note || '') !== (r.note || '') || (r.od || 0) !== od) { if (amt !== r.amt) (r.hist = r.hist || []).push(histOf(r, 'قبل تعديل الخصم')); Object.assign(r, {amt, tot, allocationVersion: 2, date: e.date, note: e.note || ''}); if (od) r.od = od; else delete r.od; touch(r); n++; }
      }
    }
    if (n) saveDB();
    return n;
  }

  /* ---------- الاقتراحات ---------- */
  /* آخر سعر كيلو بيور وريسايكل اتشرى لحد يوم الفاتورة (نفس buys في ملخص المصنع، ومعاه التاريخ). الاقتراح بياخد البيور بس */
  function lastBuys(to) {
    const rules = Overview.matRules(), last = {};
    for (const e of db.entries) {
      if (e.del || e.kind !== 'pur' || e.date > to) continue;
      const p = P.get(e.party); if (!p || p.sec !== 'sup') continue;
      for (const l of e.lines || []) {
        const n = F.clean(l.name), u = F.clean(l.unit); if (!n || !(+l.qty) || !(l.price > 0)) continue;
        const g = F.material(n, rules), per = u === 'طن' ? 1000 : /^(كيلو|كجم|ك|kg|كيلوجرام)$/.test(u) && l.price < 500000 ? 1 : 0;
        if ((g === 'pure' || g === 'recycle') && per && (!last[g] || last[g][0] <= e.date)) last[g] = [e.date, Math.round(l.price / per)];
      }
    }
    return last;
  }
  /* آخر سعر شراء لنفس الصنف الجاهز (نفس الاسم والوحدة) لحد يوم الفاتورة */
  function lastItem(l, to) {
    const k = lkL(l); let best = null;
    for (const e of db.entries) {
      if (e.del || e.kind !== 'pur' || e.date > to) continue;
      const p = P.get(e.party); if (!p || p.sec !== 'sup') continue;
      for (const x of e.lines || []) if (x.price > 0 && lkL(x) === k && (!best || best[0] <= e.date)) best = [e.date, x.price];
    }
    return best ? best[1] : null;
  }
  /* آخر تكلفة اتكتبت بالإيد لنفس الصنف الجاهز في أي تسعير (لو الصنف عمره ما اتشرى عندنا، بطلبه 19/12) */
  function lastCostC(l, skipSrc) {
    const k = lkL(l); let best = null;
    for (const r of db.ivrs) { if (r.del || r.k !== 'cost' || r.src === skipSrc) continue;
      const x = (r.ls || []).find(y => lkX(y) === k && y.c > 0); if (x && (!best || best[0] < (r.upd || r.at || 0))) best = [r.upd || r.at || 0, x.c]; }
    return best ? best[1] : null;
  }
  /* الأسعار المقترحة لفاتورة جديدة (بطلبه 19/12: سعر الخامة بيحدده مصطفى، مفيش خلطة ولا متوسط):
     المرتجع بأسعار آخر فاتورة قبله فيها نفس الصنف. وغيره الخامة زي آخر فاتورة اتسعّرت، والصنف اللي كان ليه سعر لوحده بآخر سعر اتحطله،
     وأول فاتورة الخانة فاضية. والمصنعية المتفق عليها. وآخر شراء بيور لحد يوم الفاتورة (buy) اقتراح بدوسة بس */
  function suggest(v, e, U) {
    const L = e.lines || [], out = {mat: null, mfg: v.mfg || 0, lm: [], lw: [], uc: [], why: '', last: null, buy: lastBuys(e.date).pure || null};
    const recs = db.ivrs.filter(r => !r.del && r.iv === v.id && r.k === 'cost' && !r.ret && r.src !== e.id).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at || 0) - (b.at || 0));
    const before = recs.filter(r => r.date <= e.date);
    out.last = before.at(-1) || recs.at(-1) || null; out.prev = before.at(-1) || null;
    if (e.kind === 'rinv') {
      let src = null;
      L.forEach((l, i) => { const k = lkL(l); for (let j = before.length - 1; j >= 0; j--) { const x = (before[j].ls || []).find(y => lkX(y) === k); if (!x) continue;
        if (has(x.c)) out.uc[i] = x.c; else { out.lm[i] = x.m; if (x.w > 0) out.lw[i] = x.w; } src = src || before[j]; break; } });
      if (src) { out.mat = out.lm.find(m => m != null) ?? src.mat; out.mfg = src.mfg; out.why = `بأسعار فاتورة ${dispDate(src.date)} لنفس الصنف`; }
    }
    if (out.mat === null && out.last) {
      out.mat = out.last.mat; out.why = `زي آخر فاتورة اتسعّرت (${dispDate(out.last.date)})`;
      L.forEach((l, i) => { if (U[i].trade) return; const k = lkL(l);
        for (let j = before.length - 1; j >= 0; j--) { const x = (before[j].ls || []).find(y => lkX(y) === k && !has(y.c)); if (!x) continue; if (x.m !== before[j].mat && x.m !== out.mat) out.lm[i] = x.m; break; } });
    }
    out.ucw = [];
    U.forEach((u, i) => { if (!u.trade || out.uc[i] !== undefined) return;
      const pr = lastItem(L[i], e.date); if (pr !== null) { out.uc[i] = pr; out.ucw[i] = 'آخر شراء'; return; }
      const m = lastCostC(L[i], e.id); if (m !== null) { out.uc[i] = m; out.ucw[i] = 'زي آخر مرة'; } });
    return out;
  }
  /* النقل المتسجل في الخزنة يوم الفاتورة ومش مخصوم من فاتورة تانية */
  function hauls(e, r) {
    const used = new Set(), mine = new Set(r && r.frTx || []), ov = getSet('fxCats', null) || {};
    db.ivrs.forEach(x => { if (!x.del && x !== r) { (x.frTx || []).forEach(id => used.add(id)); if (x.tx) used.add(x.tx); } });
    return db.txs.filter(t => !t.del && (mine.has(t.id) || (t.date === e.date && !used.has(t.id) && kwExp(t) && F.expense({cat: t.cat, catName: cName(t.cat), note: t.note || ''}, [], ov) === 'haul')));
  }

  /* ---------- نافذة التسعير ---------- */
  function priceModal(v, e, r) {
    if (!v || !e) return;
    if (r && isLocked(r.date)) return ivLockedModal(`تسعير ${docName(e)} ${dispDate(r.date)}`, r.date);
    const p = P.get(e.party) || {}, ret = e.kind === 'rinv', cfg = cfgOf(), W = getSet('fxW', null) || {};
    const L = e.lines || [], U = L.map(l => unit(l, p.sec, e.date, cfg, W)), bp = r ? r.bp : bpOf(v);
    const old = new Map(); (r && r.ls || []).forEach(x => { const k = lkX(x); if (!old.has(k)) old.set(k, x); });
    const sg = suggest(v, e, U), mat = r ? r.mat : sg.mat, mfg = r ? r.mfg : sg.mfg, lm = [], lw = [], uc = [];
    L.forEach((l, i) => {
      const x = r ? old.get(lkL(l)) : null;
      if (x) { if (has(x.c)) uc[i] = x.c; else { if (x.w > 0 && x.w !== U[i].per) lw[i] = x.w; if (x.m !== mat) lm[i] = x.m; } }
      else { if (sg.uc[i] !== undefined) uc[i] = sg.uc[i]; if (sg.lw[i] > 0 && sg.lw[i] !== U[i].per) lw[i] = sg.lw[i]; if (sg.lm[i] != null && sg.lm[i] !== mat) lm[i] = sg.lm[i]; }
    });
    const H = hauls(e, r), on0 = new Set(r && r.frTx || []);
    const tradeAt = i => uc[i] !== undefined || (U[i].trade && !(lw[i] > 0));
    const lineHtml = (l, i) => {
      const u = U[i], q = +l.qty || 0, unitN = esc(l.unit || '');
      if (tradeAt(i)) return `<div class="ptnIt"><div><b>${esc(l.name)}</b><small>${fmtQ(q)} ${unitN} · ${!r && sg.ucw && sg.ucw[i] && has(uc[i]) ? `تكلفة الوحدة ${sg.ucw[i]}` : 'صنف جاهز: اكتب تكلفة الوحدة'}</small><input class="inp num" data-c="${i}" inputmode="decimal" placeholder="تكلفة الوحدة" value="${has(uc[i]) ? fmtP(uc[i]) : ''}"></div><bdi>${fmtP(lineTot(l))}</bdi></div>`;
      const w = lw[i] > 0 ? lw[i] : u.per, ask = !u.fixed || lw[i] > 0;
      const how = u.why === 'بالكيلو' ? `${fmtQ(q)} ${unitN}` : `${fmtQ(q)} ${unitN} × ${w > 0 ? fmtQ(w) + ' كجم' : '؟'} = <span data-kg="${i}">${w > 0 ? kgTxt(q * w) : '؟'}</span>`;
      return `<div class="ptnIt"><div><b>${esc(l.name)}</b><small>${how}</small>${ask ? `<div class="ptnW"><input class="inp num" data-w="${i}" inputmode="decimal" placeholder="وزن الوحدة" value="${w > 0 ? fmtQ(w) : ''}"><span>كجم لكل ${unitN || 'وحدة'}${u.guess && !(lw[i] > 0) ? ' (تقديري)' : ''}</span></div>` : ''}</div><bdi>${fmtP(lineTot(l))}</bdi></div>`;
    };
    const kgLines = L.map((l, i) => i).filter(i => !tradeAt(i));
    const perHtml = kgLines.map(i => `<div class="fld"><label>${esc(L[i].name)}</label><input class="inp num" data-m="${i}" inputmode="decimal" value="${fmtP(lm[i] ?? mat ?? 0)}"></div>`).join('');
    const lastTxt = sg.prev && !ret && (r || mat !== sg.prev.mat) ? `الفاتورة اللي قبلها كانت بخامة ${fmtP(sg.prev.mat)} (${dm(sg.prev.date)})` : '';
    modal(`<h3>تسعير ${docName(e)} ${dispDate(e.date)}<small class="mnm">${esc(p.name || '')} · ${esc(v.name)}</small></h3>
      ${r && r.rev ? '<div class="sync warn">⚠ الفاتورة اتعدّلت بعد التسعير وفيها صنف جديد. راجع الأسعار وأكّد.</div>'
        : r && r.chg ? '<div class="sync warn">⚠ الفاتورة اتعدّلت بعد التأكيد واتحسبت تاني بنفس الأسعار. الشريك لسه شايف القديمة لحد ما تأكد.</div>' : ''}
      ${ret ? `<label>الفاتورة الأصلية لتوزيع المرتجع<select class="inp" id="pmOriginal"><option value="">بدون ربط · أقدم فاتورة بعد البداية</option>
        ${db.ivrs.filter(x => !x.del && x.iv === v.id && x.k === 'cost' && !seen(x).ret && E.get(x.src)?.party === e.party && seen(x).date <= e.date)
          .map(seen).sort(entCmp).map(x => `<option value="${esc(x.src)}"${(r?.original || e.ref) === x.src ? ' selected' : ''}>${dispDate(x.date)} · ${esc(x.ls?.[0]?.n || '')} · ${fmtP(x.sale)}</option>`).join('')}</select></label>
          <p class="hint">راجع تكلفة المرتجع مع الأصل. لو قبل الشراكة اختار «مش من الشراكة».</p>` : ''}
      <div class="card ptnLines">${L.map(lineHtml).join('')}</div>
      ${kgLines.length ? `<div class="g2 ptnIn"><div class="fld"><label>سعر كيلو الخامة</label><input class="inp num" id="pmMat" inputmode="decimal" placeholder="ج للكيلو" value="${mat ? fmtP(mat) : ''}"></div>
        <div class="fld"><label>المصنعية للكيلو</label><input class="inp num" id="pmMfg" inputmode="decimal" value="${fmtP(mfg || 0)}"></div></div>
      ${!r && sg.why ? `<p class="hint ptnOk">✓ ${esc(sg.why)}${!ret && mfg === v.mfg ? ' · والمصنعية المتفق عليها' : ''}</p>` : ''}
      ${sg.buy ? `<div class="ptnSug" id="pmBuy">🧾 <span>آخر شراء بيور ${fmtP(sg.buy[1])} ج للكيلو يوم ${dm(sg.buy[0])}</span><b>استخدمه</b></div>` : ''}
      <p class="hint">${lastTxt}${lastTxt && kgLines.length > 1 ? ' · ' : ''}${kgLines.length > 1 ? '<a id="pmPerGo">سعر مختلف لكل صنف</a>' : ''}</p>
      <div id="pmPer" ${lm.some(x => x != null) ? '' : 'hidden'}>${perHtml}</div>` : ''}
      <div class="fld" style="margin-top:8px"><label>النقل (يُخصم من الربح قبل القسمة)</label><input class="inp num amt" id="pmFr" placeholder="0" value="${r && r.fr ? fmtP(r.fr) : ''}"></div>
      ${H.map(t => `<div class="ptnSug ${on0.has(t.id) ? 'on' : ''}" data-tx="${esc(t.id)}">🚚 <span>في الخزنة ${esc(cName(t.cat))} ${fmtP(t.amt)} يوم ${dm(t.date)}${t.note ? ' — ' + esc(t.note) : ''}</span><b>${on0.has(t.id) ? '✓ مخصوم' : 'اخصمه'}</b></div>`).join('')}
      <div class="card ptnBk">
        <div class="bl"><span>${ret ? 'قيمة المرتجع' : 'البيع'}${e.disc ? `<small>بعد خصم ${fmtP(e.disc)}</small>` : ''}</span><b id="pmS"></b></div>
        <div class="bl"><span>(−) التكلفة<small id="pmCx"></small></span><b class="neg" id="pmC"></b></div>
        <div class="bl"><span>(−) النقل</span><b class="neg" id="pmF"></b></div>
        <div class="bl sub"><span>= صافي الربح</span><b id="pmN"></b></div>
      </div>
      <div class="ptnTiles"><div class="p"><small>حصة الشريك <span id="pmRate">(${pctB(bp)})</span></small><b id="pmA"></b></div><div class="f"><small>حصة المصنع</small><b id="pmB"></b></div></div>
      ${r ? histHtml(r) : ''}
      <div class="stack" style="margin-top:8px"><button class="btn gold" id="pmOk" type="button">تأكيد وإظهار للشريك</button>${r ? '<button class="btn red sm" id="pmDel" type="button">إلغاء التسعير</button>' : ''}<button class="btn line" id="pmX" type="button">${r && !r.rev && !r.chg ? 'رجوع' : 'لاحقاً'}</button></div>
      <a class="ptnSkip" id="pmSkip">${ret ? 'المرتجع ده هيتخصم من الرصيد القديم أولاً وحركته' : 'الفاتورة دي'} مش من الشراكة</a>`, true);
    $('#modal').scrollTop = 0;   // بتفتح مكان الفاتورة اللي كانت متمررة لتحت
    const read = () => {
      const source = ret && costOf(v, $('#pmOriginal').value);
      const o = {mat: $('#pmMat') ? toP($('#pmMat').value) : 0, mfg: $('#pmMfg') ? toP($('#pmMfg').value) : 0, fr: toP($('#pmFr').value), bp: source ? seen(source).bp : bp, lm: [], lw: [], uc: []};
      if ($('#pmPer') && !$('#pmPer').hidden) $$('#modal [data-m]').forEach(el => { const x = toP(el.value); if (el.value.trim() !== '' && x !== o.mat) o.lm[+el.dataset.m] = x; });
      $$('#modal [data-w]').forEach(el => { const x = num(el.value); if (x > 0) o.lw[+el.dataset.w] = Math.round(x * 1000) / 1000; });
      $$('#modal [data-c]').forEach(el => { if (el.value.trim() !== '') o.uc[+el.dataset.c] = toP(el.value); });
      return o;
    };
    const draw = () => {
      const o = read(), c = calc(e, p.sec, o, cfg, W), cost = c.matT + c.mfgT + c.ucT, one = !o.lm.some(x => x != null);
      $('#pmS').textContent = fmtP(c.sale); $('#pmC').textContent = fmtP(cost); $('#pmF').textContent = fmtP(c.fr); $('#pmN').textContent = fmtP(c.net);
      $('#pmRate').innerHTML = '(' + pctB(o.bp) + ')';
      $('#pmA').textContent = fmtP(c.amt); $('#pmB').textContent = fmtP(c.net - c.amt);
      $('#pmCx').textContent = (c.kg ? (one ? `${kgTxt(c.kg)} × (${fmtP(o.mat)} + ${fmtP(o.mfg)})` : `خامة ${fmtP(Math.abs(c.matT))} بسعر كل صنف + مصنعية ${kgTxt(c.kg)} × ${fmtP(o.mfg)}`) : '') + (c.ucT ? (c.kg ? ' + ' : '') + 'أصناف جاهزة ' + fmtP(Math.abs(c.ucT)) : '');
      $$('#modal [data-kg]').forEach(el => { const i = +el.dataset.kg, w = o.lw[i] > 0 ? o.lw[i] : U[i].per; el.textContent = w > 0 ? kgTxt((+L[i].qty || 0) * w) : '؟'; });
      return {o, c};
    };
    /* سعر الخامة اتغير: الأصناف اللي كانت بنفس السعر بتمشي معاه (اللي متغير لوحده بيفضل زي ما هو) */
    let mat0 = $('#pmMat') ? toP($('#pmMat').value) : 0;
    if ($('#pmMat')) $('#pmMat').addEventListener('input', () => { const m = toP($('#pmMat').value); $$('#modal [data-m]').forEach(el => { if (toP(el.value) === mat0) el.value = fmtP(m); }); mat0 = m; });
    $$('#modal .ptnLines input, #modal .ptnIn input, #pmPer input').forEach(el => el.addEventListener('input', draw));
    bindMoney($('#pmFr')); $('#pmFr').addEventListener('input', draw);
    if ($('#pmPerGo')) $('#pmPerGo').onclick = () => { $('#pmPer').hidden = !$('#pmPer').hidden; draw(); };
    if (ret) $('#pmOriginal').onchange = () => {
      const source = costOf(v, $('#pmOriginal').value);
      if (!source) return draw();
      const invoice = seen(source);
      const matches = L.map(l => invoice.ls.find(x => lkX(x) === lkL(l)));
      if (matches.some((x, i) => !x || has(x.c) !== tradeAt(i))) {
        $('#pmOriginal').value = ''; return toast('اختار فاتورة فيها نفس الأصناف والوحدات');
      }
      if ($('#pmMat')) {
        mat0 = matches.find(x => !has(x.c))?.m ?? invoice.mat;
        $('#pmMat').value = fmtP(mat0); $('#pmMfg').value = fmtP(invoice.mfg);
        $('#pmPer').hidden = !matches.some(x => !has(x.c) && x.m !== mat0);
      }
      for (const [key, field] of [['m','m'], ['w','w'], ['c','c']]) {
        for (const el of $$('#modal [data-' + key + ']')) {
          const value = matches[+el.dataset[key]][field];
          if (value != null) el.value = key === 'w' ? fmtQ(value) : fmtP(value);
        }
      }
      draw();
    };
    /* آخر شراء بيور: اقتراح بس، مبيتكتبش غير بدوسته */
    if ($('#pmBuy')) $('#pmBuy').onclick = () => { if (!$('#pmMat')) return; $('#pmMat').value = fmtP(sg.buy[1]); $('#pmMat').dispatchEvent(new Event('input')); };
    $$('#modal .ptnSug[data-tx]').forEach(el => el.onclick = () => {
      const t = IDX.tx.get(el.dataset.tx), on = !el.classList.contains('on'), f = toP($('#pmFr').value) + (on ? t.amt : -t.amt);
      el.classList.toggle('on', on); el.querySelector('b').textContent = on ? '✓ مخصوم' : 'اخصمه';
      $('#pmFr').value = f > 0 ? fmtP(f) : ''; draw();
    });
    draw();
    $('#pmX').onclick = closeModal;
    $('#pmOk').onclick = () => {
      const {o, c} = draw();
      if (c.miss.length) return toast(c.miss.some(i => tradeAt(i) && !(o.lw[i] > 0)) ? 'اكتب تكلفة الوحدة لكل صنف جاهز' : 'اكتب وزن الوحدة بالكيلو لكل صنف', 4500);
      if (c.ls.some(x => x.kg) && !(o.mat > 0)) return toast('اكتب سعر كيلو الخامة');
      if (o.mfg < 0 || o.fr < 0) return toast('مينفعش رقم بالسالب');
      if (isLocked(e.date)) return lockToast();
      const original = ret ? $('#pmOriginal').value : '';
      if (original) {
        const invoice = costOf(v, original), source = E.get(original);
        if (!invoice || !source || source.del || source.party !== e.party || seen(invoice).date > e.date)
          return toast('راجع الفاتورة الأصلية وتاريخ المرتجع');
        const prior = db.ivrs.filter(x => (!x.del || x.pendingCancel) && x !== r && x.iv === v.id && x.k === 'cost')
          .map(seen).filter(x => x.ret && x.original === original);
        const originalCost = seen(invoice);
        if (prior.reduce((n, x) => n - x.sale, -c.sale) > originalCost.sale)
          return toast('المرتجع أكبر من المتبقي من الفاتورة الأصلية');
        const quantities = new Map();
        const applyLines = (lines, sign) => lines.forEach(x => {
          const key = lkX(x);
          quantities.set(key, (quantities.get(key) || 0) + sign * Math.round(x.q * 1000));
        });
        applyLines(originalCost.ls, 1);
        for (const x of prior) applyLines(x.ls, -1);
        applyLines(c.ls, -1);
        if ([...quantities.values()].some(q => q < 0)) return toast('الكمية أكبر من المتبقي للصنف في الفاتورة الأصلية');
      }
      /* الوزن اللي كتبه لصنف وزنه ناقص أو تقديري بيتحفظ في إعدادات المصنع (مرة واحدة)، فالمرة الجاية بيتعرف لوحده وملخص المصنع بيستخدمه */
      let wch = false;
      L.forEach((l, i) => { const k = lkL(l), u = U[i]; if (o.lw[i] > 0 && !u.trade && !u.fixed && o.lw[i] !== u.per && !(W[k] && W[k].length)) { W[k] = [['2000-01-01', o.lw[i]]]; wch = true; } });
      if (wch) putSet('fxW', W);
      const frTx = $$('#modal .ptnSug.on[data-tx]').map(el => el.dataset.tx), now = nowS();
      const snap = Object.assign({original, mat: o.mat, mfg: o.mfg, bp: o.bp, frTx}, snapOf(e, c));
      if (r) {
        const same = r.bp === snap.bp && (r.original || '') === original && JSON.stringify([r.mat, r.mfg, r.fr || 0, r.frTx || [], r.ls]) === JSON.stringify([snap.mat, snap.mfg, snap.fr, snap.frTx, snap.ls]);
        if (same && !r.rev && !r.chg) return closeModal();
        if (!same || r.rev) { (r.hist = r.hist || []).push(histOf(r, `تسعير ${docName(e)} ${dispDate(r.date)}`)); Object.assign(r, snap); }
        if (ret) r.ret = 1; else delete r.ret; delete r.rev; delete r.chg; delete r.pub; touch(r);   // اتأكدت: الشريك بيشوفها دلوقتي
      } else {
        const x = Object.assign({id: newId('ir_'), iv: v.id, k: 'cost', src: e.id, note: '', at: now, upd: now, del: false, hist: []}, snap, ret ? {ret: 1} : {});
        db.ivrs.push(x); IDX.ivr.set(x.id, x);
      }
      saveDB(); closeModal(); route(); toast(`اتأكدت ✔ وظهرت للشريك، نصيبه ${fmtP(c.amt)}`, 3500);
    };
    if (r) $('#pmDel').onclick = async () => {
      if (!(await confirmBox(`تلغي تسعير ${docName(e)} ${dispDate(r.date)}؟ هترجع «لم تُسعَّر بعد»، ونصيب الشريك منها (${fmtP(r.amt)}) هيتشال لحد ما تسعّرها تاني.`, 'إلغاء التسعير', true))) return;
      (r.hist ||= []).push(histOf(seen(r), 'إلغاء التسعير'));
      r.del = true; r.delAt = nowS(); touch(r); saveDB(); route(); toast('اتلغى التسعير');
    };
    $('#pmSkip').onclick = async () => {
      if (!(await confirmBox(`${ret ? 'المرتجع ده هيتخصم من الرصيد القديم أولاً وحركته' : 'الفاتورة دي'} مش هتدخل في الشراكة${r ? `، ونصيب الشريك منها (${fmtP(r.amt)}) هيتشال` : ''}. تقدر ترجّعها من صفحة الشريك.`, 'مش من الشراكة', true))) return;
      if (isLocked(e.date)) return lockToast();
      if (ret && !v.priorReturns?.includes(e.id)) (v.priorReturns ||= []).push(e.id);
      skip(v, e.id, true);
    };
  }
  function skip(v, id, add) {
    const L = (v.skip || []).filter(x => x !== id); v.skip = add ? L.concat(id) : L; touch(v);
    sync(); saveDB(); route();
    toast(add ? 'اتشالت من الشراكة' : 'رجعت للشراكة');
  }

  /* بعد حفظ فاتورة أو مرتجع لعميل الشريك: نافذة التسعير على طول لو لسه متسعّرتش أو محتاجة مراجعة */
  function ask(e) {
    if (!e || e.del || !isDoc(e)) return;
    sync();
    const v = ownerOf(e); if (!v) return;
    const r = costOf(v, e.id);
    if (!r || r.rev || r.chg) priceModal(v, e, r);
  }

  /* ---------- مصروف على الشراكة ---------- */
  function expModal(v) {
    ensureVaults();
    const bp = bpOf(v), cats = catsL('exp'), c0 = cats.some(c => c.id === v.ecat) ? v.ecat : '';
    modal(`<h3 class="exp">− مصروف على الشراكة<small class="mnm">${esc(v.name)}</small></h3>
      <div class="fld"><label>المبلغ كله</label><input class="inp num amt" id="peA" placeholder="0"></div>
      <div class="fld"><label>البيان</label><input class="inp" id="peN" autocomplete="off" placeholder="مثلاً: تحميل وعمالة للموقع"></div>
      <div class="fld"><label>البند في الخزنة</label><select class="inp" id="peC"><option value="" ${c0 ? '' : 'selected'}>— اختار البند —</option>${cats.map(c => `<option value="${esc(c.id)}" ${c.id === c0 ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="fld"><label>صُرف من خزنة</label><select class="inp" id="peV">${vaultOpts(defVault())}</select></div>
      <div class="fld"><label>التاريخ</label><input class="inp" type="date" id="peD" value="${todayISO()}"></div>
      <div class="ptnTiles"><div class="p"><small>نصيب الشريك (${pctB(bp)})</small><b id="peP">0</b></div><div class="f"><small>نصيب المصنع</small><b id="peF">0</b></div></div>
      <p class="hint">يُسجَّل في الخزنة مصروفاً عادياً، ويُخصم نصيب الشريك منه من حسابه.</p>
      <div class="stack" style="margin-top:8px"><button class="btn redf" id="peOk" type="button">حفظ</button><button class="btn line" id="peX" type="button">رجوع</button></div>`);
    bindMoney($('#peA'));
    const upd = () => { const a = toP($('#peA').value), s = cut(a, bp); $('#peP').textContent = fmtP(s); $('#peF').textContent = fmtP(a - s); };
    $('#peA').addEventListener('input', upd);
    $('#peX').onclick = closeModal; focusSoon('#peA', 50);
    $('#peOk').onclick = () => {
      const amt = toP($('#peA').value), note = $('#peN').value.trim(), cat = $('#peC').value, vault = $('#peV').value, date = $('#peD').value;
      if (!(amt > 0)) return toast('اكتب المبلغ');
      if (!note) return toast('اكتب البيان');
      if (!cat) return toast('اختار البند');
      if (!vault) return toast('اختار الخزنة');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast('اختار التاريخ');
      if (isLocked(date)) return lockToast();
      const now = nowS(), t = {id: newId('t_'), type: 'exp', amt, date, note: `${note} (شراكة ${v.name})`, vault, to: '', cat, at: now, upd: now, del: false, hist: []};
      db.txs.push(t); IDX.tx.set(t.id, t);
      const r = {id: newId('ir_'), iv: v.id, k: 'exp', tx: t.id, tot: amt, bp, amt: cut(amt, bp), note, date, at: now, upd: now, del: false, hist: []};
      db.ivrs.push(r); IDX.ivr.set(r.id, r);
      if (v.ecat !== cat) { v.ecat = cat; touch(v); }
      saveDB(); closeModal(); route(); toast(`اتسجل ✔ نصيب الشريك ${fmtP(r.amt)}`, 3500);
    };
  }
  /* مصروف أو خصم عميل اتسجل على الشريك: تفاصيله، وفتحه في مكانه، أو شيله من الشراكة */
  function moveModal(v, r) {
    const t = r.k === 'exp' && r.tx ? IDX.tx.get(r.tx) : null, e = r.k === 'adj' ? E.get(r.src) : null;
    modal(`<h3 class="${r.amt < 0 || r.k === 'exp' ? 'exp' : 'inc'}">${r.k === 'exp' ? 'مصروف على الشراكة' : (r.tot < 0 ? 'خصم' : 'تسوية') + ' على العميل'}<small class="mnm">${dispDate(r.date)}</small></h3>
      <div class="card ptnBk"><div class="bl"><span>${esc(r.note || (r.k === 'exp' ? 'مصروف' : ''))}</span><b>${fmtP(Math.abs(r.tot ?? r.amt))}</b></div>
        <div class="bl ptp"><span>نصيب الشريك (${pctB(r.bp || bpOf(v))})</span><b>${fmtP(Math.abs(r.amt))}</b></div></div>
      <p class="hint">${r.k === 'exp' ? 'المصروف مسجل في الخزنة، ونصيب الشريك منه بيتخصم من حسابه. تعديل المبلغ أو التاريخ أو إلغاؤه من الخزنة بيتغير هنا لوحده.' : 'الخصم أو التسوية على حساب العميل بيتقسم بنفس نسبة الربح لوحده، وأي تعديل فيه بيتغير هنا لوحده.'}</p>
      ${histHtml(r)}
      <div class="stack" style="margin-top:8px">${t || e ? `<button class="btn gold" id="mvOpen" type="button">${t ? 'افتح المصروف في الخزنة' : 'افتح الحركة في حساب العميل'}</button>` : ''}
        <button class="btn red sm" id="mvOff" type="button">مش على الشراكة</button><button class="btn line" id="mvX" type="button">رجوع</button></div>`);
    $('#mvX').onclick = closeModal;
    if ($('#mvOpen')) $('#mvOpen').onclick = () => { closeModal(); if (t) txModal('exp', t); else docOpen(e); };
    $('#mvOff').onclick = async () => {
      if (isLocked(r.date)) return lockToast();
      if (r.k === 'adj') return skip(v, r.src, true);
      if (!(await confirmBox('المصروف هيفضل في الخزنة على المصنع بس، ونصيب الشريك منه هيتشال.', 'مش على الشراكة', true))) return;
      r.del = true; r.delAt = nowS(); touch(r); saveDB(); route(); toast('اتشال من الشراكة');
    };
  }
  const docOpen = e => { const p = P.get(e.party); if (!p) return; if (e.kind === 'adj') adjModal(p, e); else docModal(p, e.kind, e); };

  /* ---------- الأرقام ---------- */
  /* pub = بعين الشريك: الفاتورة اللي اتعدّلت ولسه متأكدتش بأرقامها اللي اتأكدت (seen)، والرصيد بالفرق */
  // الحركات القديمة بلا تقسيم تُقرأ زمنياً فقط. التقسيم المحفوظ له الأولوية حتى لو اتعدلت الأرباح بعد السحب.
  const pendingCancellations = v => db.ivrs.filter(r => r.iv === v.id && r.del && r.pendingCancel && r.k === 'cost');
  function orderedMoves(v, pub, omit) {
    const active = ivMoves(v.id);
    if (pub) for (const r of pendingCancellations(v)) active.push({r, k: 'cost', amt: r.amt});
    return active.filter(m => m.r !== omit).map(m => {
      const r = pub && m.k === 'cost' ? seen(m.r) : m.r;
      return {...r, signed: m.k === 'cost' ? r.amt : m.amt, typeKey: m.k};
    }).sort(entCmp);
  }
  function capital(v, pub, until, omit) {
    const adjustment = v.conv?.opening?.adjustment || 0;
    let profit = -adjustment, dC = 0, converted = adjustment;
    const splits = new Map();
    const moves = orderedMoves(v, pub, omit);
    for (const r of moves) {
      if (until && entCmp(r, until) > 0) break;
      if (r.typeKey === 'cap') continue;
      if (r.typeKey === 'reinvest') {
        converted += r.value; profit -= r.value; continue;
      }
      if (r.typeKey !== 'draw') { profit += r.signed; continue; }
      const saved = r.drawProfit ?? v.conv?.splits?.[r.id];
      const part = Math.min(r.amt, saved ?? Math.max(0, profit));
      splits.set(r.id, part); profit -= part; dC += r.amt - part;
    }
    return {profit, dC, converted, splits};
  }
  function drawProfit(v, date, amt, at, id, omit) {
    const available = capital(v, true, {date, at, id}, omit).profit;
    return Math.min(amt, Math.max(0, available));
  }
  function transferModal(v) {
    modal(`<h3>تحويل أرباح لتمويل</h3><p class="hint">من الأرباح المؤكدة فقط، من غير حركة خزنة أو تغيير إجمالي الرصيد.</p>
      <label>المبلغ بالجنيه<input class="inp num" inputmode="decimal" id="ptAmount"></label>
      <button class="btn" id="ptPost">تأكيد التحويل</button><button class="btn line" id="ptClose">رجوع</button>`);
    $('#ptClose').onclick = closeModal;
    $('#ptPost').onclick = () => {
      const value = toP($('#ptAmount').value), date = todayISO(), at = nowS(), id = newId('ir_');
      if (isLocked(date)) return lockToast();
      const available = Math.min(sums(v).left, sums(v, true).left, capital(v, true, {date, at, id}).profit);
      if (!(value > 0 && value <= available)) return toast('راجع المبلغ، المتاح ' + fmtP(Math.max(0, available)));
      // amt صفر عمداً: لا يتغير الجرد ولا ivProfit ولا الخزنة.
      const r = {id, iv: v.id, k: 'reinvest', amt: 0, value, date, at, upd: at, del: false, hist: []};
      db.ivrs.push(r); IDX.ivr.set(id, r); saveDB(); closeModal(); route();
    };
  }
  function sums(v, pub) {
    const S = {sale: 0, retS: 0, matT: 0, mfgT: 0, ucT: 0, fr: 0, kg: 0, adj: 0, exp: 0, share: 0, n: 0, old: 0, costs: [], adjs: [], exps: [], olds: []};
    let hid = 0;
    for (const r0 of db.ivrs) {
      if (r0.iv !== v.id || (r0.del && !(pub && r0.pendingCancel))) continue;
      const r = pub ? seen(r0) : r0;
      if (r0.del) hid -= r.amt;
      else if (r !== r0) hid += r0.amt - r.amt;
      if (isOld(r)) { S.olds.push(r); S.old += ivSign(r); }   // من حساب المساهمة قبل التحويل: في الرصيد بس
      else if (r.k === 'cost') { S.costs.push(r); S.sale += r.sale; if (r.ret) S.retS += r.sale; else S.n++; S.matT += r.matT; S.mfgT += r.mfgT; S.ucT += r.ucT || 0; S.fr += r.fr || 0; S.kg += r.kg; S.share += r.amt; }
      else if (r.k === 'adj') { S.adjs.push(r); S.adj += r.tot || 0; S.share += r.amt; }
      else if (r.k === 'exp') { S.exps.push(r); S.exp += r.tot ?? r.amt; S.share -= r.amt; }
    }
    const byDate = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at || 0) - (b.at || 0);
    S.costs.sort(byDate); S.adjs.sort(byDate); S.exps.sort(byDate); S.olds.sort(byDate);
    S.kg = Math.round(S.kg * 1000) / 1000;
    S.net = S.sale + S.adj - S.matT - S.mfgT - S.ucT - S.fr - S.exp; S.fac = S.net - S.share;
    const s = ivSums(v.id); S.cap = s.cap; S.draw = s.draw; S.bal = s.bal - hid;
    /* بطلبه 19/12: التمويل والأرباح كل واحد لوحده (التمويل مبيكبرش بالأرباح)، والسحب بيتخصم من الأرباح الأول ولو زاد من التمويل.
       fund + left = bal دايماً */
    S.prof = S.share + S.old;
    const ledger = capital(v, pub);
    S.dC = ledger.dC; S.dP = S.draw - S.dC; S.converted = ledger.converted; S.splits = ledger.splits;
    S.previousFund = S.cap - Math.max(0, S.draw - Math.max(0, S.prof));
    S.fund = S.cap + S.converted - S.dC; S.left = S.bal - S.fund;
    return S;
  }
  /* حساب العميل من يوم الشراكة: الرصيد اللي قبلها، والفواتير والمرتجعات والخصومات، والدفعات، والرصيد دلوقتي.
     v = بعين الشريك: فاتورة الشراكة اللي لسه متسعّرتش مش موجودة، واللي اتعدّلت بعد التأكيد بمبلغها اللي اتأكد (hide = الفرق) */
  // مصدر واحد للباقي والسداد. المرتجع يخفض البيع، والشيك المرتجع يلغي أثر التحصيل.
  // تتبع مصادر السداد للعرض فقط. لا نعيد تسجيل أو تغيير أي قيد في الحسابات.
  function tracePayments(opening, invoices, due, returns, sources, pays, from) {
    const reversed = new Map(), byPayment = new Map(), byInvoice = new Map();
    for (const e of pays) {
      if (e.kind === 'bnc' && !priorBounce(e, from)) reversed.set(e.ref, (reversed.get(e.ref) || 0) - credOf(e));
    }
    const pool = [];
    let old = Math.max(0, opening);
    if (opening < 0) pool.push({label: 'رصيد دائن سابق', value: -opening});
    for (const e of sources.sort(entCmp)) {
      const payment = e.kind === 'pay', pending = e.chk && e.chk.st !== 'c';
      const amount = payment ? credOf(e) - (reversed.get(e.id) || 0) : (e.cr || 0) - (e.dr || 0);
      const value = Math.max(0, amount), first = Math.min(value, old);
      old -= first;
      if (payment) byPayment.set(e.id, {first, pending, reversed: reversed.get(e.id) || 0, parts: [], extra: value - first});
      if (value > first) pool.push({id:e.id, value:value-first, payment, pending, label:(payment ? (pending ? 'شيك غير محصل ' : 'دفعة ') : e.kind === 'rinv' ? 'مرتجع سابق ' : 'خصم أو تسوية ') + dispDate(e.date)});
    }
    for (const ret of returns) if (ret.rest) pool.push({label:'مرتجع غير مخصص', value:ret.rest});
    let i = 0;
    for (const e of invoices) {
      let left = due.get(e.id), cash = 0;
      const parts = [];
      while (left && i < pool.length) {
        const src = pool[i], amount = Math.min(left, src.value);
        parts.push([src.label, amount]);
        if (src.payment) {
          if (!src.pending) cash += amount;
          const p = byPayment.get(src.id);
          p.parts.push([(e.shared ? 'فاتورة ' : 'حركة أخرى ') + dispDate(e.date), amount]);
          p.extra -= amount;
        }
        left -= amount;
        src.value -= amount;
        if (!src.value) i++;
      }
      if (e.shared) byInvoice.set(e.id, {cash, parts, net:due.get(e.id)});
    }
    return {byPayment, byInvoice};
  }
  function cust(pid, from, v, detailed = false) {
    const old = openingOf(pid, from);
    let openingDebt = old;
    const costs = new Map(), invoices = [], returns = [], pays = [], due = new Map(), sources = [];
    if (v) for (const r of db.ivrs) {
      if (!r.del && r.iv === v.id && r.k === 'cost') costs.set(r.src, seen(r));
    }
    let billed = 0, hide = 0, receipts = 0;
    for (const e of db.entries) {
      if (e.del || e.party !== pid || e.kind === 'open' || e.date < from) continue;
      let amount = (e.dr || 0) - (e.cr || 0);
      if (e.kind === 'pay' || e.kind === 'bnc') {
        pays.push(e);
        if (priorBounce(e, from)) openingDebt -= credOf(e);
        else { receipts += credOf(e); if (e.kind === 'pay') sources.push(e); }
        continue;
      }
      if (isDoc(e)) {
        const r = costs.get(e.id);
        if (v && inPt(v, e)) {
          hide += amount - (r?.sale || 0);
          if (!r) continue;
          amount = r.sale;
        }
        if (amount < 0 && v?.priorReturns?.includes(e.id) && v?.skip?.includes(e.id)) { receipts -= amount; sources.push(e); }
        else if (amount < 0) returns.push({value: -amount, target: r?.original ?? e.ref});
        else {
          invoices.push({date: r?.date || e.date, at: e.at, id: e.id, shared: !!r});
          due.set(e.id, amount);
        }
      } else if (amount < 0) { receipts -= amount; sources.push(e); }
      else if (amount > 0) {
        invoices.push(e); due.set(e.id, amount);
      }
      billed += amount;
    }
    if (v) for (const cancelled of pendingCancellations(v)) {
      if (cancelled.pendingCancel !== pid || !E.get(cancelled.src)?.del) continue;
      const r = seen(cancelled);
      billed += r.sale; hide -= r.sale;
      if (r.ret) returns.push({value: -r.sale, target: r.original});
      else {
        invoices.push({date: r.date, at: E.get(r.src).at, id: r.src, shared: true});
        due.set(r.src, r.sale);
      }
    }
    let general = 0;
    for (const ret of returns) {
      const {target, value} = ret;
      const used = Math.min(value, due.get(target) || 0);
      if (used) due.set(target, due.get(target) - used);
      ret.rest = value - used; general += ret.rest;
    }
    const bal = old + billed - pays.reduce((n, e) => n + credOf(e), 0);
    const oldLeft = Math.min(Math.max(0, bal), remainingOld(openingDebt, receipts));
    let pool = general + Math.max(0, receipts - openingDebt);
    const remaining = new Map();
    for (const e of invoices.sort(entCmp)) {
      const a = due.get(e.id), used = Math.min(pool, a);
      pool -= used;
      if (e.shared) remaining.set(e.id, a - used);
    }
    const trace = detailed ? tracePayments(openingDebt, invoices, due, returns, sources, pays, from) : null;
    return {old, billed, bal, pays: pays.sort(entCmp), hide, oldLeft, remaining, trace};
  }
  function paidMap(v) {
    const out = new Map();
    for (const x of parties(v)) {
      for (const [id, amount] of cust(x.party, x.from || '', v).remaining) out.set(id, amount);
    }
    return out;
  }
  /* نسبة التمويل (بطلبه 19/12): تمويل الشريك قصاد كل اللي على العميل بعين الشريك بسعر البيع، والأرباح مش داخلة فيها */
  function fund(v, S) {
    S = S || sums(v, true);
    let debt = 0, old = 0, credit = 0;
    for (const x of parties(v)) { if (!P.get(x.party)) continue; const c = cust(x.party, x.from || '', v); debt += Math.max(0, c.bal); credit += Math.max(0, -c.bal); old += c.oldLeft; }
    const mine = Math.max(0, Math.min(S.fund, debt)), fac = Math.max(0, debt - mine);
    const bp = debt > 0 ? Math.round(mine * 10000 / debt) : 0;
    return {debt, credit, net: debt - credit, old, mine, fac, bp, over: S.fund > debt, extra: Math.max(0, S.fund - Math.max(0, debt))};
  }
  /* فواتير الشراكة كلها (المسعّرة واللي مستنية)، الأحدث الأول */
  function docsOf(v) {
    const ps = new Map(parties(v).map(x => [x.party, x.from || ''])), sk = new Set(v.skip || []);
    return db.entries.filter(e => !e.del && isDoc(e) && ps.has(e.party) && e.date >= ps.get(e.party) && !sk.has(e.id)).sort(entCmp).reverse();
  }
  function estKg(e, cfg, W) { const p = P.get(e.party) || {}; let kg = 0, unk = false; (e.lines || []).forEach(l => { const u = unit(l, p.sec, e.date, cfg, W); if (u.trade) return; if (u.per > 0) kg += (+l.qty || 0) * u.per; else unk = true; }); return kg > 0 && !unk ? kgTxt(kg) : ''; }

  /* ---------- صفحة الشريك (عند مصطفى) ---------- */
  // شاشة المراجعة تعيد بناء المحتوى من النسخة المؤكدة، من غير إخفاء عناصر الإدارة بالـ CSS.
  const money = n => `<bdi class="num">${fmtP(n)}</bdi>`;
  const lines = rows => rows.map(([label, n, hint]) => `<div class="bl"><span>${esc(label)}${hint ? `<small>${esc(hint)}</small>` : ''}</span><b class="${n < 0 ? 'neg' : ''}">${money(n)}</b></div>`).join('');
  const panel = (title, html, target) => `<section class="ptPane"><div class="ptHead"><b>${title}</b>${target ? `<button data-pt-view="${target}">كل التفاصيل ←</button>` : ''}</div>${html || '<p class="hint">لا توجد حركات بعد</p>'}</section>`;
  function detail(title, rows, note = '') {
    modal(`<h3>${esc(title)}</h3><div class="card ptnBk">${lines(rows)}</div><p class="hint">${esc(note)}</p><button class="btn line" id="ptCloseDetail">رجوع</button>`);
    $('#ptCloseDetail').onclick = closeModal;
  }
  function timeline(v, S, pub) {
    let total = 0;
    const names = {cap:'تمويل', draw:'سحب', cost:'نصيب فاتورة', ship:'عمولة شحنة', exp:'مصروف', prof:'أرباح', adj:'تسوية', reinvest:'تحويل أرباح لتمويل'};
    return orderedMoves(v, pub).map(r => {
      const k = r.typeKey, before = total;
      total += r.signed;
      const title = k === 'cost' && r.ret ? 'مرتجع' : names[k] || 'تسوية';
      const rows = [['الرصيد قبل الحركة', before]];
      if (k === 'draw') {
        const part = S.splits.get(r.id);
        rows.push(['من الأرباح', -part], ['من التمويل', part - r.amt]);
      } else if (k === 'reinvest') rows.push(['من الأرباح', -r.value], ['إلى التمويل', r.value]);
      else rows.push([title, r.signed]);
      rows.push(['الرصيد بعد الحركة', total]);
      return {title, date:r.date, total, rows, amount:k === 'reinvest' ? r.value : r.signed};
    }).reverse();
  }
  function spark(moves) {
    if (moves.length < 2) return '';
    const values = moves.slice(0, 30).reverse().map(m => m.total);
    const low = Math.min(...values), range = Math.max(...values) - low || 1;
    const path = values.map((n,i) => (i ? 'H' + (196*i/(values.length-1)) + 'V' : 'M0 ') + (54 - 49*(n-low)/range)).join(' ');
    return `<svg viewBox="0 0 200 60" class="ptSpark" aria-label="تطور الرصيد بعد آخر ${values.length} حركة"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>`;
  }
  function dashboard(v, S, pub, view, chosen, count, bk, fcard) {
    const moves = view === 'home' || view === 'capital' ? timeline(v, S, pub) : [];
    const accounts = view === 'review' || view === 'capital' ? [] : parties(v).filter(x => P.get(x.party)).map(x => ({
      id:x.party, name:P.get(x.party).name, c:cust(x.party, x.from || '', v, true)
    }));
    const active = view === 'customer' && accounts.some(a => a.id === chosen) ? accounts.filter(a => a.id === chosen) : accounts;
    // التحصيل محسوب من الفواتير المنشورة فقط، حتى في شاشة الإدارة.
    const confirmed = pub || !accounts.length ? S : sums(v, true);
    const invoices = [], payments = [], profits = [];
    let collected = 0, outstanding = 0;
    const linked = new Map();
    for (const r of confirmed.costs) if (r.ret && r.original) linked.set(r.original, (linked.get(r.original) || 0) + r.amt);
    const costs = new Map(confirmed.costs.map(r => [r.src, r]));
    for (const {c,name} of active) {
      for (const [id, remaining] of c.remaining) {
        const r = costs.get(id);
        if (!r) continue;
        const t = c.trace.byInvoice.get(id), share = r.amt + (linked.get(id) || 0);
        const cash = t.net ? Math.round(share * (t.cash / t.net)) : 0;
        const unpaid = t.net ? Math.round(share * (remaining / t.net)) : 0;
        collected += cash;
        outstanding += unpaid;
        const age = Math.floor((Date.parse(todayISO()) - Date.parse(r.date)) / 86400000);
        const title = 'فاتورة ' + dispDate(r.date);
        const rows = [['البيع', r.sale], ['الخامة', r.matT], ['المصنعية', r.mfgT], ['أصناف جاهزة', r.ucT || 0], ['النقل', r.fr || 0],
          ['الصافي', r.net], ['نصيب الشريك', r.amt], ['مرتجعات مرتبطة', t.net - r.sale], ...t.parts, ['المتبقي', remaining]];
        invoices.push({title, name, date:r.date, rows, age, remaining, cash:t.cash, net:t.net, sale:r.sale});
        profits.push([title, cash, name + ' · تحصيل ' + fmtP(t.cash)]);
      }
      for (const e of c.pays) {
        const p = c.trace.byPayment.get(e.id), amount = credOf(e);
        const rows = p ? [['قيمة الدفعة', amount], ['شيك مرتجع', -p.reversed], ['سداد الرصيد السابق', p.first], ...p.parts, ['مقدم', p.extra]] : [['أثر الشيك المرتجع', amount]];
        payments.push({title:(p ? p.pending && !p.reversed ? 'شيك غير محصل ' : 'دفعة ' : 'شيك مرتجع ') + dispDate(e.date), name, date:e.date, amount, rows});
      }
    }
    for (const r of confirmed.costs) if (r.ret) {
      const customer = active.find(a => a.id === E.get(r.src)?.party);
      if (customer) invoices.push({title:'مرتجع ' + dispDate(r.date), name:customer.name, date:r.date, sale:r.sale, ret:true,
        rows:[['قيمة المرتجع', r.sale], ['التكلفة', r.matT+r.mfgT+(r.ucT||0)], ['النقل',r.fr||0], ['أثر الربح',r.net], ['نصيب الشريك',r.amt]]});
    }
    const newest = (a,b) => b.date.localeCompare(a.date);
    invoices.sort(newest); payments.sort(newest);
    const details = [];
    const row = (x, subtitle, n, badge = '') => `<button class="ptRow" data-pt-open="${details.push(x)-1}"><span>${esc(x.title)}<small>${esc(subtitle)}</small></span>${badge}${money(n)}</button>`;
    const mini = list => view === 'home' ? list.slice(0,3) : list;
    const inv = () => panel('الفواتير والمرتجعات المؤكدة', mini(invoices).map(x =>
      row(x, x.name + (x.ret ? '' : ' · متبقي ' + fmtP(x.remaining) + (view === 'customer' && x.age >= 0 ? ' · '+x.age+' يوم' : '')), x.sale, x.ret ? '' : `<span class="ptStatus ${x.remaining ? '' : 'paid'}">${!x.net ? 'مرتجعة' : !x.remaining ? (x.cash === x.net ? 'مسددة' : 'مسوّاة') : x.remaining < x.net ? 'جزئية' : 'غير مسددة'}</span>`)).join(''),view === 'home' && 'customer');
    const ledger = () => panel('حركة الحساب', mini(moves).map(x => row(x, dispDate(x.date)+' · الرصيد '+fmtP(x.total), x.amount)).join(''),view === 'home' && 'capital');
    const split = [['تمويل وارد',S.cap],['تحويلات وإعادة تصنيف',S.converted],['مسحوب من التمويل',-S.dC],['التمويل المتبقي',S.fund],['أرباح قبل التحويل',S.old],['نصيب الشراكة',S.share],['تحويلات من الأرباح',-S.converted],['مسحوب من الأرباح',-S.dP],['الأرباح المتبقية',S.left],['الرصيد',S.bal]];
    const summary = {title:'تفصيل الرصيد',rows:split};
    const tabs = [['home','الملخص'],['customer','العميل'],['capital','التمويل'],['profit','الأرباح']];
    if (!pub) tabs.push(['review','المراجعة'+(count ? ' '+count : '')]);
    const nav = `<div class="ptTools"><button class="btn line" id="ptEye">${pub ? 'رجوع للإدارة' : 'بعين الشريك'}</button>${pub ? '' : '<button class="btn gold" id="ptLink">رابط الشريك</button>'}</div>
      <div class="ptMenu">${tabs.map(([k,label])=>`<button class="${view === k ? 'active' : ''}" data-pt-view="${k}">${label}</button>`).join('')}</div>`;
    let html = '';
    if (view === 'home') {
      html = `<div class="ptnHero ptBalance"><button data-pt-open="${details.push(summary)-1}"><span>${pub ? 'رصيدك لدى المصنع' : 'المستحق للشريك'}<b>${money(S.bal)} ج</b></span>${spark(moves)}</button>
        <div class="ptMetrics">${[['تمويله','تمويلك',S.fund,'capital'],['أرباحه','أرباحك',S.left,'profit'],['المسحوب','المسحوب',S.draw,'capital']].map(([label,own,n,key])=>`<button data-pt-view="${key}">${pub ? own : label} ${money(n)}</button>`).join('')}</div>
        ${pub ? '' : `<button data-pt-view="profit">دخل المصنع من الشراكة · ${money(S.mfgT+S.fac)}</button>`}</div>
        <div class="ptDebt" role="button" tabindex="0" aria-label="تفاصيل حساب العميل" data-pt-view="customer">${fcard}</div>${inv()}${ledger()}`;
    } else if (view === 'capital') html = panel('تفصيل الرصيد', lines(split)) + ledger();
    else if (view === 'customer') {
      const select = accounts.length < 2 ? '' : `<select aria-label="اختيار العميل" class="inp" id="ptCustomer"><option value="">كل العملاء</option>${accounts.map(a=>`<option value="${esc(a.id)}" ${chosen===a.id?'selected':''}>${esc(a.name)}</option>`).join('')}</select>`;
      html = select + active.map(({c,name})=>panel(esc(name),lines([['رصيد سابق',c.old],['صافي الفواتير والتسويات',c.billed],['صافي التحصيل',c.old+c.billed-c.bal],['رصيد العميل',c.bal],['منه رصيد سابق',c.oldLeft]]))).join('') + inv() +
        panel('توزيع الدفعات',payments.map(x=>row(x,x.name,x.amount)).join(''));
    } else if (view === 'profit') {
      const other = confirmed.share-collected-outstanding;
      html = bk + panel('نصيب الشريك المؤكد حسب التحصيل',lines([['مرتبط بتحصيل نقدي',collected],['مرتبط بدين قائم',outstanding],['مصاريف وتسويات وباقي الفروق',other],['الإجمالي المؤكد',confirmed.share]]) +
        `<p class="hint">تقدير بنسبة التحصيل النقدي من كل فاتورة بعد المرتجع المرتبط. الخصومات والمقدمات السابقة والشيكات غير المصروفة ليست تحصيلًا نقديًا جديدًا. التقدير لا يغيّر رصيد الشريك أو حق السحب.</p><details><summary>التحصيل لكل فاتورة</summary>${lines(profits)}</details>`);
    }
    const warning = !pub && view === 'home' && count ? `<button class="ptNotice" data-pt-view="review">تحتاج مراجعتك · ${count} <span>عرض التفاصيل ←</span></button>` : '';
    return {nav,html:`${warning}<div class="ptGrid">${html}</div>`,details};
  }
  let tab = 'inv';
  const TABS = [['mv', 'الحركة'], ['inv', 'الفواتير'], ['exp', 'المصاريف'], ['pay', 'الدفعات']];
  function page(id, next) {
    const v = ivGet(id), pg = $('#p-jrd');
    if (!pg || decodeURIComponent(location.hash.slice(1)) !== 'jrd/iv/' + id) return;
    if (!isK(v)) return go('jrd/iv');
    const prev = pg.querySelector('#ptDashboard');
    const state = next || (prev?.dataset.id === id && prev.ptState) || {view:'home',pub:false,chosen:''};
    const {view,pub,chosen} = state;
    const reviews = [];
    if (!pub) sync(reviews);
    const S = sums(v, pub), bp = bpOf(v), PS = parties(v), pend = ivPending(v), cfg = cfgOf(), W = getSet('fxW', null) || {};
    const cname = PS.map(x => (P.get(x.party) || {}).name).filter(Boolean).join(' و'), sb = pendingCancellations(v).length || S.costs.some(r => r.pub) ? sums(v, true).bal : null;
    const alerts = pub ? '' : pend.slice(0, view === 'review' ? pend.length : 3).map(e => { const r = costOf(v, e.id), k = r ? '' : estKg(e, cfg, W);
      return `<div class="sync warn" data-pe="${esc(e.id)}">⚠ ${docName(e)} ${dm(e.date)} ${r && r.rev ? 'اتعدّلت وفيها صنف جديد، راجع تسعيرها' : r ? 'اتعدّلت بعد التأكيد' : `${k ? '(' + k + ') ' : ''}لم تُسعَّر بعد`}<a class="lnk">${r && r.rev ? 'راجعها' : r ? 'أكّدها' : 'سعّرها'}</a></div>`; }).join('')
      + (view !== 'review' && pend.length > 3 ? `<p class="hint">و${pend.length - 3} كمان في «الفواتير» تحت.</p>` : '')
      + (pend.length ? `<p class="hint" style="margin:4px 2px 12px">الشريك مش هيشوف${pend.length === 1 ? 'ها غير لما تأكدها' : 'هم غير لما تأكدهم'}.</p>` : '');
    const cards = pub || view !== 'customer' ? '' : PS.filter(x=>!chosen || x.party===chosen).map(x => { const p = P.get(x.party); if (!p) return ''; const c = cust(p.id, x.from || ''), tot = c.old + c.billed, got = tot - c.bal, w = tot > 0 ? Math.max(0, Math.min(100, got / tot * 100)) : 0;
      return `<div><h2 class="rph">${esc(p.name)}<small>من ${dispDate(x.from)}</small></h2><div class="card ptnCust" data-pp="${esc(p.id)}">
        <div class="ptnDue"><span>المتبقي على العميل</span><b>${fmtP(c.bal)}</b></div><div class="ptnMeter"><i style="width:${w.toFixed(1)}%"></i></div>
        <div class="ptnMr"><span>تم تحصيل <b class="g">${fmtP(got)}</b></span><span>من <b>${fmtP(tot)}</b></span></div>${c.old ? `<div class="ptnOld">شامل رصيد سابق قبل الشراكة ${fmtP(c.old)}</div>` : ''}</div></div>`; }).join('');
    const bk = `<div><h2 class="rph">الشراكة حتى اليوم<small>${S.n} ${S.n === 1 ? 'فاتورة مسعّرة' : 'فواتير مسعّرة'} · ${kgTxt(S.kg)}</small></h2><div class="card ptnBk">
      <div class="bl"><span>المبيعات${S.retS ? `<small>بعد مرتجع ${fmtP(-S.retS)}</small>` : ''}</span><b>${fmtP(S.sale)}</b></div>
      ${S.adj ? `<div class="bl"><span>${S.adj < 0 ? '(−) خصومات العميل' : '(+) تسويات على العميل'}</span><b class="${S.adj < 0 ? 'neg' : ''}">${fmtP(Math.abs(S.adj))}</b></div>` : ''}
      <div class="bl"><span>(−) الخامة${S.kg ? `<small>${kgTxt(S.kg)} بسعر كل فاتورة</small>` : ''}</span><b class="neg">${fmtP(S.matT)}</b></div>
      <div class="bl"><span>(−) المصنعية<small>حسب تسعير كل فاتورة · للمصنع</small></span><b class="neg">${fmtP(S.mfgT)}</b></div>
      ${S.ucT ? `<div class="bl"><span>(−) تكلفة الأصناف الجاهزة</span><b class="neg">${fmtP(S.ucT)}</b></div>` : ''}
      <div class="bl"><span>(−) النقل والمصروفات${S.fr && S.exp ? `<small>نقل ${fmtP(S.fr)} · مصروفات ${fmtP(S.exp)}</small>` : ''}</span><b class="neg">${fmtP(S.fr + S.exp)}</b></div>
      <div class="bl sub"><span>= صافي الربح</span><b>${fmtP(S.net)}</b></div>
      <div class="bl ptp"><span>نصيب الشريك (${pctB(bp)})</span><b>${fmtP(S.share)}</b></div>
      <div class="bl ptf"><span>نصيب المصنع (${pctB(10000 - bp)})</span><b>${fmtP(S.fac)}</b></div></div>
      ${S.old ? `<p class="hint">ورصيده فيه كمان ${fmtP(S.old)} أرباح من حساب المساهمة قبل التحويل (في «الحركة»).</p>` : ''}</div>`;
    const Fd = fund(v), fcard = `<div><h2 class="rph">تمويل دين العميل<small>${pub ? 'بالأسعار المؤكدة' : 'اللي الشريك شايفه'}</small></h2><div class="card ptnBk ptnFund">
      <div class="bl"><span>اللي على العميل${Fd.old ? `<small>منها ${fmtP(Fd.old)} رصيد قبل الشراكة</small>` : ''}</span><b>${fmtP(Fd.debt)}</b></div>
      ${Fd.credit ? `<div class="bl"><span>مقدمات العملاء ${fmtP(Fd.credit)} · الصافي</span><b>${fmtP(Fd.net)}</b></div>` : ''}
      ${Fd.debt > 0 ? `<div class="ptnSplit"><i class="p" style="flex:${Fd.bp}"></i><i class="f" style="flex:${10000 - Fd.bp}"></i></div>` : ''}
      <div class="bl ptp"><span>تمويل الشريك (${Fd.debt ? pctB(Fd.bp) : '—'})${Fd.over ? `<small>تمويله أكبر من اللي على العميل بـ ${fmtP(Fd.extra)}</small>` : ''}</span><b>${fmtP(Fd.mine)}</b></div>
      <div class="bl ptf"><span>تمويل المصنع (${Fd.debt ? pctB(10000 - Fd.bp) : '—'})</span><b>${fmtP(Fd.fac)}</b></div>
      <div class="bl"><span>الأرباح<small>بتتقسم بالنسبة المتفق عليها مهما كان التمويل</small></span><b>${pctB(bp)}</b></div></div></div>`;
    const count = pend.length + reviews.filter(x=>x.iv===id).length + pendingCancellations(v).length + Number(Fd.over);
    const dash = dashboard(v,S,pub,view,chosen,count,bk,fcard);
    const title = pub ? `<h2 class="rph">بعين الشريك · ${esc(v.name)}</h2><p class="hint">الأرقام المؤكدة فقط</p>` : `<div class="sech ppbar tb" style="margin-top:0"><a id="pkBack">→<em> الشراكة</em></a><b class="tt">${esc(v.name)}</b><a id="pkSet">⚙ الإعداد</a></div>
      <p class="ptnSub">شراكة بالتكلفة · ${pctB(bp)} من صافي الربح${cname ? ' · ' + esc(cname) : ''}${v.conv ? ` · اتحوّل من مساهم ${dm(v.conv.at)}` : ''}</p>
      `;
    const review = pub ? '' : `
      ${Fd.over ? `<div class="sync warn">تمويل زائد عن مديونية العملاء · ${fmtP(Fd.extra)}</div>` : ''}
      ${view === 'review' && !count ? '<div class="empty">لا توجد حركات تحتاج مراجعة</div>' : ''}
      ${alerts}
      ${reviews.map((x,i) => x.iv !== v.id ? '' : `<button class="btn line" data-review-adj="${i}">مراجعة خصم ${dispDate(x.date)} · نصيب الشريك من ${fmtP(x.previous)} إلى ${fmtP(x.next)} · للقديم ${fmtP(x.od)}</button>`).join('')}
      ${pendingCancellations(v).map(r => `<button class="btn line" data-confirm-cancel="${esc(r.id)}">تأكيد إلغاء ${seen(r).ret ? 'مرتجع' : 'فاتورة'} ${dispDate(seen(r).date)} بقيمة ${fmtP(seen(r).sale)} عند الشريك</button>`).join('')}
    `;
    const controls = pub ? '' : `
      ${sb !== null ? `<p class="hint">الشريك شايف ${fmtP(sb)} لحد ما تأكد</p>` : ''}
      ${S.previousFund !== S.fund && !S.converted ? `<p class="hint">التمويل بالحسبة السابقة ${fmtP(S.previousFund)} · حسب توقيت السحب ${fmtP(S.fund)} · الرصيد الإجمالي ثابت</p>` : ''}
      <div class="ptnActs"><button class="btn line" id="ptTransfer" type="button">تحويل أرباح لتمويل</button><button class="btn line" id="ptCap" type="button">💰 + تمويل</button><button class="btn line" id="ptDraw" type="button">📤 + سحب</button><button class="btn line" id="ptExp" type="button">💸 + مصروف</button>
        <button class="btn line w" id="ptWa" type="button">📲 واتساب</button><button class="btn line w" id="ptPdf" type="button">📄 PDF</button></div>
      ${view === 'customer' ? `<h2 class="rph">الحساب الداخلي قبل التأكيد</h2><div class="cwrap">${cards}</div>` : ''}
      <h2 class="rph">إدارة الحركات · كل العملاء</h2>
      <div class="seg s4" id="ptTab">${TABS.map(([k, t]) => `<button type="button" data-v="${k}" class="${tab === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div id="ptList"></div>
      ${(v.skip || []).length ? `<p class="hint">${(v.skip || []).length} حركة مستبعدة من الشراكة · <a class="lnk" id="ptSkBack">رجّعها</a></p>` : ''}`;
    pg.innerHTML = `<div id="ptDashboard" data-id="${esc(id)}">${title}${dash.nav}${dash.html}
      ${view === 'home' || view === 'review' ? review : ''}${controls}</div>`;
    const root = $('#ptDashboard');
    root.ptState = state;
    const navigate = updates => {
      page(id, {...state,...updates});
      if (updates.view && updates.view !== view && root !== $('#ptDashboard') && $('#ptDashboard').getBoundingClientRect().top < 0) {
        $('#ptDashboard').scrollIntoView({block:'start'});
      }
    };
    root.querySelectorAll('[data-pt-view]').forEach(el=>el.onclick=()=>navigate({view:el.dataset.ptView}));
    root.querySelectorAll('[data-pt-open]').forEach(el=>el.onclick=()=>{
      const item=dash.details[+el.dataset.ptOpen];
      const age = Number.isFinite(item.age) && item.age >= 0 ? 'عمر الفاتورة '+item.age+' يوم' : '';
      detail(item.title,item.rows,[item.name,age].filter(Boolean).join(' · '));
    });
    if ($('#ptCustomer')) $('#ptCustomer').onchange = e=>navigate({chosen:e.target.value});
    $('#ptEye').onclick = () => navigate({pub:!pub, view:pub ? state.previous || 'home' : 'home',previous:view});
    const debt = root.querySelector('.ptDebt');
    if (debt) debt.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); debt.click(); }
    };
    if (pub) return;
    $('#ptLink').onclick = () => {
      modal(`<h3>رابط الشريك</h3><p class="hint">الرابط الخاص غير مفعّل حاليًا. تقدر تراجع الأرقام المعتمدة قبل مشاركة كشف الحساب.</p><button class="btn gold" id="ptLinkView">بعين الشريك</button><button class="btn line" id="ptLinkClose">رجوع</button>`);
      $('#ptLinkView').onclick = () => { closeModal(); $('#ptEye').click(); };
      $('#ptLinkClose').onclick = closeModal;
    };
    $('#pkBack').onclick = () => go('jrd/ptn'); $('#pkSet').onclick = () => setup(v);   // pt* بتاع صفحة الشركا (#p-part) قبلها في الصفحة
    $$('#p-jrd [data-review-adj]').forEach(el => el.onclick = async () => {
      const change = reviews[+el.dataset.reviewAdj];
      if (!await confirmBox('اعتماد فرق الخصم وتحديث رصيد الشريك والجرد؟', 'اعتماد')) return;
      if (isLocked(change.date)) return lockToast();
      sync(null, change.key); route();
    });
    $$('#p-jrd [data-confirm-cancel]').forEach(el => el.onclick = async () => {
      const r = IDX.ivr.get(el.dataset.confirmCancel);
      if (!r || !await confirmBox('إظهار الإلغاء في كشف الشريك؟', 'تأكيد الإلغاء', true)) return;
      if (!r.del || !r.pendingCancel || !E.get(r.src)?.del) return;
      (r.hist ||= []).push(histOf(seen(r), 'تأكيد الإلغاء للشريك'));
      delete r.pendingCancel; touch(r); saveDB(); route();
    });
    $('#ptTransfer').onclick = () => transferModal(v);
    $('#ptCap').onclick = () => ivMoveModal(v, 'cap'); $('#ptDraw').onclick = () => ivMoveModal(v, 'draw'); $('#ptExp').onclick = () => expModal(v);
    $('#ptWa').onclick = () => exportReport(report(v), 'share', v.name); $('#ptPdf').onclick = () => exportReport(report(v), 'preview', v.name);
    $$('#p-jrd .sync[data-pe]').forEach(el => el.onclick = () => { const e = E.get(el.dataset.pe); if (e) priceModal(v, e, costOf(v, e.id)); });
    $$('#p-jrd .ptnCust[data-pp]').forEach(el => el.onclick = () => go('p/' + el.dataset.pp));
    $$('#ptTab button').forEach(b => b.onclick = () => { tab = b.dataset.v; $$('#ptTab button').forEach(x => x.classList.toggle('on', x === b)); drawList(v, S); });
    if ($('#ptSkBack')) $('#ptSkBack').onclick = () => { const old = (v.skip || []).slice(), prior = v.priorReturns; v.skip = []; delete v.priorReturns; touch(v); sync(); saveDB(); route(); toastUndo('رجعت للشراكة', () => { v.skip = old; if (prior) v.priorReturns = prior; touch(v); sync(); saveDB(); route(); }); };
    drawList(v, S);
  }
  function drawList(v, S) {
    const box = $('#ptList'); if (!box) return;
    const sec = (title, tot, rows, cls = '') => `<section class="ctab ${cls}"><div class="cth"><span>${title}</span><b>${tot}</b></div><table class="cmt"><tbody>${rows || '<tr><td class="e">لا توجد حركات بعد</td></tr>'}</tbody></table></section>`;
    const cfg = cfgOf(), W = getSet('fxW', null) || {};
    let html = '';
    if (tab === 'inv') {
      const D = docsOf(v), PM = paidMap(v), C = new Map(S.costs.map(r => [r.src, r])), rev = new Map(db.ivrs.filter(r => !r.del && r.iv === v.id && r.k === 'cost' && r.rev).map(r => [r.src, r]));
      html = sec(`الفواتير (${D.length})`, fmtP(S.costs.reduce((n, r) => n + r.net, 0)), D.map(e => {
        const r = C.get(e.id) || rev.get(e.id);
        if (!r) { const k = estKg(e, cfg, W); return `<tr class="ptnPend" data-pe="${esc(e.id)}"><td class="d">${shortDate(e.date)}</td><td class="w"><b>${docName(e)}${k ? ' · ' + k : ''}</b><small>${fmtP(e.dr || e.cr || 0)} · لم تُسعَّر بعد</small></td><td class="am"><span class="ptnGo">سعّرها</span></td></tr>`; }
        return `<tr class="${r.rev || r.chg ? 'ptnRev' : ''}" data-pe="${esc(e.id)}"><td class="d">${shortDate(e.date)}</td><td class="w"><b>${r.ret ? 'مرتجع · ' : ''}${kgTxt(r.kg)} · ${fmtP(Math.abs(r.sale))}</b><small>${r.rev ? '⚠ راجع التسعير · ' : r.chg ? '⚠ اتعدّلت، أكّدها · ' : ''}خامة ${fmtP(r.mat)}${r.fr ? ' · نقل ' + fmtP(r.fr) : ''}${payTxt(PM, e.id, Math.abs(r.sale))}</small></td><td class="am">${fmtP(r.net)}<small>للشريك <bdi>${fmtP(r.amt)}</bdi></small></td></tr>`;
      }).join(''));
    } else if (tab === 'mv') {
      let b = 0;
      const ms = ivMoves(v.id).map(m => { b += m.amt; return [m, b]; }).reverse();
      html = sec('حركة حساب الشريك', fmtP(S.bal), ms.map(([m, bal], i) => {
        const r = m.r, old = m.src === 'ivr' && isOld(r);
        const what = m.k === 'reinvest' ? 'تحويل أرباح لتمويل ' + fmtP(r.value) : old ? (m.k === 'ship' ? (r.ret ? 'مرتجع شحنة' : 'عمولة شحنة') : m.k === 'prof' ? (r.m ? 'ربح ' + monthName(r.m) : 'ربح') : m.k === 'exp' ? 'مصروف: ' + (r.note || '') : 'تسوية')
          : m.k === 'cost' ? `${r.ret ? 'مرتجع' : 'نصيب فاتورة'} ${dm(r.date)}` : m.k === 'adj' ? (r.tot < 0 || r.od ? 'خصم للعميل' : 'تسوية على العميل') : m.k === 'exp' ? 'مصروف: ' + (r.note || '') : m.k === 'cap' ? 'تمويل' : m.k === 'draw' ? 'سحب' : 'ربح';
        const sub = old ? ['قبل التحويل (حساب المساهمة)', r.note && m.k !== 'exp' ? r.note : ''].filter(Boolean).join(' · ')
          : m.k === 'cost' ? `${kgTxt(r.kg)} · صافي ${fmtP(r.net)}` : m.k === 'adj' ? `${r.note ? r.note + ' · ' : ''}${fmtP(Math.abs(r.tot || 0))}${r.od ? ` (و${fmtP(r.od)} سدّت الرصيد القديم، على المصنع)` : ''}` : m.k === 'exp' ? `المصروف كله ${fmtP(r.tot ?? r.amt)}` : m.src === 'tx' ? (m.k === 'cap' ? 'أُودع في ' : 'من ') + vName(r.vault) : (r.note || '');
        return `<tr data-mv="${ms.length - 1 - i}"><td class="d">${shortDate(m.date)}</td><td class="w"><b>${esc(what)}</b><small>${esc(sub)}${m.k === 'draw' ? ' · أرباح ' + fmtP(S.splits.get(r.id)) + ' · تمويل ' + fmtP(r.amt - S.splits.get(r.id)) + ' · ' : ''}${sub ? ' · ' : ''}الرصيد ${fmtP(bal)}</small></td><td class="am ${m.amt < 0 ? 'neg' : 'pos'}">${m.amt > 0 ? '+' : ''}${fmtP(m.amt)}</td></tr>`;
      }).join(''));
    } else if (tab === 'exp') {
      const L = [...S.costs.filter(r => r.fr).map(r => ({date: r.date, at: r.at, what: `نقل ${docName({kind: r.ret ? 'rinv' : 'inv'})} ${dm(r.date)}`, sub: 'بيتخصم من ربح الفاتورة قبل القسمة', amt: r.fr, pe: r.src})),
        ...S.exps.map(r => ({date: r.date, at: r.at, what: r.note || 'مصروف', sub: `نصيب الشريك ${fmtP(r.amt)}${r.tx && IDX.tx.get(r.tx) ? ' · ' + vName(IDX.tx.get(r.tx).vault) : ''}`, amt: r.tot ?? r.amt, ir: r.id}))]
        .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.at || 0) - (a.at || 0));
      html = sec(`النقل والمصروفات (${L.length})`, fmtP(S.fr + S.exp), L.map(x => `<tr ${x.pe ? `data-pe="${esc(x.pe)}"` : `data-ir="${esc(x.ir)}"`}><td class="d">${shortDate(x.date)}</td><td class="w"><b>${esc(x.what)}</b><small>${esc(x.sub)}</small></td><td class="am">${fmtP(x.amt)}</td></tr>`).join(''), 'exp');
    } else {
      const L = parties(v).flatMap(x => { const p = P.get(x.party); return p ? cust(p.id, x.from || '').pays.map(e => [e, p]) : []; }).sort((a, b) => entCmp(b[0], a[0]));
      const tot = L.reduce((n, [e]) => n + (e.cr || 0) - (e.dr || 0), 0);
      html = sec(`دفعات العميل (${L.length})`, fmtP(tot), L.map(([e, p]) => `<tr data-pay="${esc(e.id)}"><td class="d">${shortDate(e.date)}</td><td class="w"><b>${e.kind === 'bnc' ? 'شيك مرتجع' : 'دفعة'}${parties(v).length > 1 ? ' · ' + esc(p.name) : ''}</b>${e.vault || e.note ? `<small>${esc([e.vault ? vName(e.vault) : '', e.note || ''].filter(Boolean).join(' · '))}</small>` : ''}</td><td class="am ${e.kind === 'bnc' ? 'neg' : 'pos'}">${fmtP((e.cr || 0) - (e.dr || 0))}</td></tr>`).join(''), 'inc');
    }
    box.innerHTML = html;
    $$('#ptList tr[data-pe]').forEach(el => el.onclick = () => { const e = E.get(el.dataset.pe); if (e) priceModal(v, e, costOf(v, e.id) || db.ivrs.find(r => !r.del && r.iv === v.id && r.k === 'cost' && r.src === e.id)); });
    $$('#ptList tr[data-ir]').forEach(el => el.onclick = () => { const r = IDX.ivr.get(el.dataset.ir); if (r) moveModal(v, r); });
    $$('#ptList tr[data-pay]').forEach(el => el.onclick = () => { const e = E.get(el.dataset.pay); if (e) { const p = P.get(e.party); if (p && e.kind === 'pay') payModal(p, 'pay', e); } });
    const ms = tab === 'mv' ? ivMoves(v.id) : [];
    $$('#ptList tr[data-mv]').forEach(el => el.onclick = () => { const m = ms[+el.dataset.mv]; if (!m) return;
      if (m.k === 'reinvest') {
        if (isLocked(m.date)) return lockToast();
        return confirmBox('إلغاء تحويل ' + fmtP(m.r.value) + ' وإعادته للأرباح؟', 'إلغاء التحويل', true).then(ok => {
          if (!ok || m.r.del || isLocked(m.date)) return;
          m.r.del = true; m.r.delAt = nowS(); touch(m.r); saveDB(); route();
        });
      }
      if (m.src === 'ivr' && isOld(m.r)) return toast('دي حركة من حساب المساهمة قبل التحويل، وبتفضل زي ما هي');
      if (m.k === 'cost') { const e = E.get(m.r.src); if (e) priceModal(v, e, m.r); } else if (m.k === 'adj' || m.k === 'exp') moveModal(v, m.r); else if (m.k === 'cap' || m.k === 'draw') ivMoveModal(v, m.k, m); });
  }

  const payTxt = (PM, id, a) => { if (!PM.has(id)) return ''; const l = PM.get(id); return ' · ' + (l <= 0 ? 'مسددة' : l < a ? `مسددة جزئياً، فاضل ${fmtP(l)}` : 'لسه متدفعتش'); };

  /* ---------- إعداد الشراكة ---------- */
  function setup(v) {
    const isNew = !v;
    let PS = v ? parties(v).map(x => ({party: x.party, from: x.from || todayISO()})) : [{party: '', from: todayISO()}];
    const row = (x, i) => `<div class="ptnPr" data-i="${i}"><select class="inp" data-pp="${i}"><option value="">اختار العميل</option>${ivCustOpts(x.party)}</select><input class="inp" type="date" data-pf="${i}" value="${esc(x.from)}">${PS.length > 1 ? `<button class="btn red sm" type="button" data-rm="${i}">✕</button>` : '<span></span>'}</div>`;
    modal(`<h3>💰 ${isNew ? 'شريك بالتكلفة جديد' : 'إعداد الشراكة'}</h3>
      <div class="fld"><label>اسم الشريك</label><input class="inp" id="psN" value="${esc(v ? v.name : '')}" autocomplete="off"></div>
      <div class="fld"><label>العملاء المشتركون (ومن أي تاريخ)</label><div id="psL">${PS.map(row).join('')}</div><button class="btn line sm" id="psAdd" type="button">+ إضافة عميل آخر للشراكة</button></div>
      <div class="g2"><div class="fld"><label>نسبة الشريك من الربح %</label><input class="inp num" id="psP" inputmode="decimal" value="${v ? bpOf(v) / 100 : 50}"></div>
        <div class="fld"><label>المصنعية للكيلو (ج)</label><input class="inp num" id="psM" inputmode="decimal" placeholder="0" value="${v && v.mfg ? fmtP(v.mfg) : ''}"></div></div>
      <p class="hint">أي فاتورة أو مرتجع لعملاء الشراكة من التاريخ المحدد يُطلب تسعيره فور حفظه، وسعر الخامة بتكتبه بنفسك في كل فاتورة (وآخر شراء بيور اقتراح). تغيير النسبة أو المصنعية يسري على ما يُسعَّر بعد ذلك فقط.</p>
      <div class="stack" style="margin-top:8px"><button class="btn gold" id="psOk" type="button">حفظ</button>${isNew ? '' : '<button class="btn red sm" id="psDel" type="button">حذف الشريك</button>'}<button class="btn line" id="psX" type="button">رجوع</button></div>`);
    const read = () => $$('#psL [data-i]').map(d => ({party: d.querySelector('[data-pp]').value, from: d.querySelector('[data-pf]').value}));
    const redraw = L => { PS = L; $('#psL').innerHTML = PS.map(row).join(''); bind(); };
    const bind = () => $$('#psL [data-rm]').forEach(b => b.onclick = () => { const L = read(); L.splice(+b.dataset.rm, 1); redraw(L); });
    bind();
    $('#psAdd').onclick = () => redraw(read().concat([{party: '', from: todayISO()}]));
    $('#psX').onclick = closeModal;
    if (isNew) focusSoon('#psN', 50);
    $('#psOk').onclick = () => {
      const name = $('#psN').value.trim().replace(/\s+/g, ' '), L = read(), pct = num($('#psP').value), mfg = toP($('#psM').value);
      if (!name) return toast('اكتب اسم الشريك');
      if (ivList().some(x => x !== v && norm(x.name) === norm(name))) return toast('فيه مساهم بنفس الاسم');
      if (!L.length || L.some(x => !x.party)) return toast('اختار العميل');
      if (new Set(L.map(x => x.party)).size !== L.length) return toast('العميل متكرر');
      if (L.some(x => !/^\d{4}-\d{2}-\d{2}$/.test(x.from))) return toast('اختار تاريخ البداية لكل عميل');
      if (!(pct > 0 && pct <= 100)) return toast('النسبة لازم تكون أكبر من صفر ولحد 100');
      if (mfg < 0) return toast('المصنعية مينفعش تبقى بالسالب');
      const taken = L.map(x => [x, list().find(y => y !== v && parties(y).some(z => z.party === x.party))]).find(x => x[1]);
      if (taken) return toast(`${(P.get(taken[0].party) || {}).name || 'العميل'} عليه شراكة مع ${taken[1].name}`, 4000);
      if (v && v.conv && v.conv.min && L.some(x => x.from < v.conv.min)) return toast(`البداية لازم تكون من ${dispDate(v.conv.min)} أو بعده (بعد آخر ربح اتسجله كمساهم)`, 5000);
      const o = {name, mode: 'k', parties: L, party: L[0].party, from: L[0].from, pct: Math.round(pct * 100) / 100, mfg};
      if (v) {
        if (JSON.stringify(Object.keys(o).map(k => v[k])) === JSON.stringify(Object.values(o))) return closeModal();
        Object.assign(v, o); touch(v);
      } else { const now = nowS(); v = Object.assign({id: newId('ip_'), note: '', at: now, upd: now, del: false, hist: []}, o); db.ivps.push(v); IDX.ivp.set(v.id, v); }
      sync(); saveDB(); closeModal(); go('jrd/iv/' + v.id); route(); toast('اتحفظ ✔');
    };
    if (!isNew) $('#psDel').onclick = async () => {
      const b = ivSums(v.id).bal;
      if (b) return toast(`رصيده دلوقتي ${fmtP(b)}. سجّل السحب لحد ما الرصيد يبقى صفر وبعدين احذفه.`, 5000);
      if (!(await confirmBox(`تحذف ${v.name} من الشركاء؟ كشفه هيفضل محفوظ.`, 'حذف', true))) return;
      v.del = true; touch(v); saveDB(); go('jrd/iv');
    };
  }

  /* ---------- صفحة الشراكة (زرار «الشراكة» في المزيد، بطلبه 19/12/2026): الشركا وأرصدتهم واللي مستني تأكيد، وإضافة شريك وتحويل مساهم ---------- */
  function home() {
    const pg = $('#p-jrd');
    if (!pg || decodeURIComponent(location.hash.slice(1)) !== 'jrd/ptn') return;
    sync();
    const L = list().sort((a, b) => (a.at || 0) - (b.at || 0)), B = new Map(L.map(v => [v.id, ivSums(v.id).bal])), tot = L.reduce((n, v) => n + B.get(v.id), 0);
    const cv = ivList().some(v => v.mode === 'm' || v.mode === 'c');
    pg.innerHTML = `<div class="sech ppbar tb" style="margin-top:0"><a id="phBack">→<em> ${isWide() ? 'المساهمين' : 'المزيد'}</em></a><b class="tt">🤝 الشراكة</b><span></span></div>
      ${L.length ? `<section class="ctab"><div class="cth"><span>الشركاء في عملاء (${L.length})</span><b>${fmtP(tot)}</b></div><table class="cmt"><tbody>${L.map(v => {
        const w = ptnWait(v).length + pendingCancellations(v).length, cs = parties(v).map(x => (P.get(x.party) || {}).name).filter(Boolean).join(' و');
        return `<tr data-pk="${esc(v.id)}"><td class="w"><b>${esc(v.name)}</b><small>${pctB(bpOf(v))} من صافي الربح${cs ? ' · ' + esc(cs) : ''}${w ? ` · ${w} ${w === 1 ? 'فاتورة مستنية' : 'فواتير مستنية'} تأكيدك` : ''}</small></td><td class="am">${fmtP(B.get(v.id))}</td></tr>`; }).join('')}</tbody></table></section>`
      : `<div class="card"><p style="font-weight:700;margin:0">الشريك في عميل بيحط فلوس، وبياخد نسبة من صافي ربح البيع لعميل معين: البيع ناقص الخامة والمصنعية والنقل والمصاريف. كل فاتورة للعميل بتتسعّر بالتكلفة، ومبتظهرش للشريك غير لما تأكدها.</p></div>`}
      <div class="tstrip" style="margin-top:10px"><button class="btn line sm" id="phNew" type="button">+ شريك في عميل</button>${cv ? '<button class="btn line sm" id="phConv" type="button">🔄 حوّل مساهم لشريك</button>' : ''}</div>`;
    $('#phBack').onclick = () => go(isWide() ? 'jrd/iv' : 'more');
    $$('#p-jrd tr[data-pk]').forEach(el => el.onclick = () => go('jrd/iv/' + el.dataset.pk));
    $('#phNew').onclick = () => setup(null);
    if ($('#phConv')) $('#phConv').onclick = () => convModal();
  }

  /* ---------- تحويل مساهم لشريك في عميل (بطلبه 19/12/2026) ----------
     نفس سجل المساهم بيبقى شريك (mode k): رأس ماله ومسحوباته وأرباحه القديمة وكشفه بيفضلوا زي ما هما في رصيده، وحسابه كمساهم بيتقفل.
     البداية بعد آخر ربح اتسجله كمساهم (min) علشان مفيش فاتورة ولا شهر يتحسبوا مرتين. conv = اللي كان عليه قبل التحويل */
  function minFrom(v) {
    let m = '';
    for (const r of db.ivrs) {
      if (r.del || r.iv !== v.id) continue;
      const d = r.k === 'prof' && r.m ? nextMonth(r.m) + '-01' : r.k === 'ship' || r.k === 'prof' ? addDays(r.date, 1) : '';
      if (d > m) m = d;
    }
    return m;
  }
  function convModal(id) {
    const C = ivList().filter(x => x.mode === 'm' || x.mode === 'c');
    if (!C.length) return toast('مفيش مساهمين يتحولوا');
    let v = C.find(x => x.id === id) || (C.length === 1 ? C[0] : null);
    modal(`<h3>🔄 تحويل مساهم لشريك في عميل</h3>
      <div class="fld"><label>المساهم</label><select class="inp" id="pcV"><option value="">اختار المساهم</option>${C.map(x => `<option value="${esc(x.id)}" ${x === v ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="fld"><label>العميل</label><select class="inp" id="pcP"></select></div>
      <div class="g2"><div class="fld"><label>بداية الشراكة</label><input class="inp" type="date" id="pcF" value="${todayISO()}"></div>
        <div class="fld"><label>نسبته من الربح %</label><input class="inp num" id="pcPct" inputmode="decimal" value="50"></div></div>
      <div class="fld"><label>المصنعية للكيلو (ج)</label><input class="inp num" id="pcM" inputmode="decimal" placeholder="0"></div>
      <div id="pcInfo"></div>
      <div class="stack" style="margin-top:8px"><button class="btn gold" id="pcOk" type="button">حوّله لشريك</button><button class="btn line" id="pcX" type="button">رجوع</button></div>`);
    const info = () => {
      v = C.find(x => x.id === $('#pcV').value) || null;
      const cur = $('#pcP').value;
      $('#pcP').innerHTML = '<option value="">اختار العميل</option>' + ivCustOpts(cur || (v && v.mode === 'c' ? v.party : ''));
      if (!v) { $('#pcInfo').innerHTML = ''; return; }
      const s = ivSums(v.id), min = minFrom(v), due = ivDue(v), pend = v.mode === 'c' ? ivPending(v) : [];
      if (min && $('#pcF').value < min) $('#pcF').value = min;
      const initial = s.cap - capital(v, false).dC;
      $('#pcInfo').innerHTML = `<div class="card ptnBk"><div class="bl"><span>رأس المال</span><b>${fmtP(s.cap)}</b></div>
          <div class="bl"><span>(+) أرباحه كمساهم</span><b>${fmtP(s.prof)}</b></div><div class="bl"><span>(−) المسحوبات</span><b class="neg">${fmtP(s.draw)}</b></div>
          <div class="bl sub"><span>رصيده اللي هيتنقل للشريك</span><b>${fmtP(s.bal)}</b></div><label>التمويل المتفق عليه من الرصيد<input id="pcFund" class="inp num" inputmode="decimal" value="${fmtP(initial)}"></label>
          <p>الباقي أرباح أو خسارة <b id="pcProfit">${fmtP(s.bal - initial)}</b></p></div>
        <p class="hint">كل حركاته وكشفه القديم بيفضلوا زي ما هما في رصيده، وحسابه كمساهم بيتقفل.${min ? ` والبداية من ${dispDate(min)} أو بعده (بعد آخر ربح اتسجله)، علشان مفيش فاتورة تتحسب مرتين.` : ''}</p>
        ${due.length ? `<div class="sync warn">⚠ ربح ${due.length === 1 ? 'شهر ' + monthName(due[0]) : due.length + ' شهور'} لسه متسجلش في حسابه. سجّله الأول من صفحته لو ليه ربح فيه.</div>` : ''}
        ${pend.length ? `<div class="sync warn">⚠ ${pend.length} ${pend.length === 1 ? 'فاتورة' : 'فواتير'} لسه ربحها متسجلش في حسابه. اللي قبل يوم البداية مش هتدخل الشراكة، فسجّل ربحها الأول لو ليه فيها.</div>` : ''}`;
      $('#pcFund').oninput = () => { $('#pcProfit').textContent = fmtP(s.bal - toP($('#pcFund').value)); };
    };
    info();
    $('#pcV').onchange = info;
    $('#pcX').onclick = closeModal;
    $('#pcOk').onclick = () => {
      const party = $('#pcP').value, from = $('#pcF').value, pct = num($('#pcPct').value), mfg = toP($('#pcM').value);
      if (!v) return toast('اختار المساهم');
      if (!party) return toast('اختار العميل');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return toast('اختار تاريخ البداية');
      const min = minFrom(v);
      if (min && from < min) return toast(`البداية لازم تكون من ${dispDate(min)} أو بعده (بعد آخر ربح اتسجله كمساهم)`, 5000);
      if (!(pct > 0 && pct <= 100)) return toast('النسبة لازم تكون أكبر من صفر ولحد 100');
      if (mfg < 0) return toast('المصنعية مينفعش تبقى بالسالب');
      const t = list().find(y => parties(y).some(z => z.party === party));
      if (t) return toast(`${(P.get(party) || {}).name || 'العميل'} عليه شراكة مع ${t.name}`, 4000);
      const opening = ivSums(v.id), ledger = capital(v, false), splits = Object.fromEntries(ledger.splits);
      const fund = toP($('#pcFund').value), initial = opening.cap - ledger.dC;
      if (!$('#pcFund').value.trim() || (fund !== initial && (fund < 0 || fund > Math.max(0, initial, opening.bal)))) return toast('راجع مبلغ التمويل من الرصيد المنقول');
      const x = v, was = {mode: x.mode, party: x.party || '', from: x.from || ''}, now = nowS();
      Object.assign(x, {mode: 'k', parties: [{party, from}], party, from, pct: Math.round(pct * 100) / 100, mfg, conv: Object.assign({at: todayISO(), t: now, min, splits, opening: {bal: opening.bal, fund, adjustment: fund - initial}}, was)}); touch(x);
      sync(); saveDB(); closeModal(); go('jrd/iv/' + x.id); route();
      toastUndo(`اتحوّل ${x.name} لشريك في ${(P.get(party) || {}).name || 'العميل'} ✔`, () => {
        db.ivrs.forEach(r => { if (!r.del && r.iv === x.id && (r.k === 'cost' || r.k === 'adj') && (r.at || 0) >= now) { r.del = true; r.delAt = nowS(); touch(r); } });
        ['parties', 'pct', 'mfg', 'conv'].forEach(k => delete x[k]); Object.assign(x, was); touch(x); saveDB(); go('jrd/iv/' + x.id); route();
      }, 6000);
    };
  }

  /* ---------- كشف الشريك PDF (ورقة .pg زي باقي التقارير، بيتبعت للشريك) ----------
     بعين الشريك: اللي اتأكد بس (sums(v, true) وcust(.., v)) */
  function report(v) {
    const S = sums(v, true), bp = bpOf(v), PS = parties(v), f0 = PS.map(x => x.from || '').sort()[0] || '';
    const box = (l, x, c) => `<div${c ? ` class="${c}"` : ''}><span>${esc(l)}</span><b>${esc(x)}</b></div>`;
    const Fd = fund(v, S);
    const top = `<div class="sbox srs">${box('تمويلك', fmtP(S.fund))}${box('أرباحك', fmtP(S.left))}${box('المسحوبات', fmtP(S.draw))}${box('نسبة تمويلك', Fd.debt > 0 ? pctTxt(Fd.bp) : '—')}</div>`
      + `<div class="sbox srk">${box('رصيدك لدينا', fmtP(S.bal) + ' ' + CUR, 'k')}</div>`;
    const two = [{h: 'البيان', w: 70, c: 'l'}, {h: 'المبلغ', w: 30, c: 'b'}];
    const parts = [{title: 'كيف حُسبت الأرباح', cols: two, rows: [
      {cells: [S.retS ? `المبيعات (بعد مرتجع ${fmtP(-S.retS)})` : 'المبيعات', fmtP(S.sale)]},
      ...(S.adj ? [{cells: [S.adj < 0 ? '(−) خصومات العميل' : '(+) تسويات على العميل', fmtP(Math.abs(S.adj))]}] : []),
      {cells: [`(−) الخامة${S.kg ? ` (${kgTxt(S.kg)} بسعر كل فاتورة)` : ''}`, fmtP(S.matT)]},
      {cells: ['(−) المصنعية', fmtP(S.mfgT)]}, ...(S.ucT ? [{cells: ['(−) تكلفة الأصناف الجاهزة', fmtP(S.ucT)]}] : []),
      {cells: ['(−) النقل', fmtP(S.fr)]}, {cells: ['(−) مصروفات أخرى', fmtP(S.exp)]},
      {cells: ['= صافي الربح', fmtP(S.net)], cls: 'nt'}, {cells: [`نصيبك (${pctTxt(bp)})`, fmtP(S.share)], cls: 'nt'}, {cells: [`نصيب المصنع (${pctTxt(10000 - bp)})`, fmtP(S.fac)]}]}];
    /* تمويل دين العميل (بطلبه 19/12): تمويله قصاد اللي على العميل، والأرباح منفصلة ومش داخلة في التمويل */
    if (Fd.debt > 0 || Fd.credit > 0 || S.fund > 0) parts.unshift({title: 'تمويل دين العميل', cols: two, rows: [
      ...(Fd.credit ? [{cells: ['مقدمات العملاء', fmtP(Fd.credit)]}, {cells: ['صافي الأرصدة', fmtP(Fd.net)]}] : []),
      {cells: ['المتبقي على العميل', fmtP(Fd.debt)]}, ...(Fd.old ? [{cells: ['منها رصيد سابق قبل الشراكة', fmtP(Fd.old)]}] : []),
      {cells: [`تمويلك (${Fd.debt ? pctTxt(Fd.bp) : '—'})`, fmtP(Fd.mine)], cls: 'nt'}, {cells: [`تمويل المصنع (${Fd.debt ? pctTxt(10000 - Fd.bp) : '—'})`, fmtP(Fd.fac)]},
      ...(Fd.over ? [{cells: ['تمويلك الزايد عن المتبقي على العميل', fmtP(Fd.extra)]}] : []),
      ...(S.dC ? [{cells: ['اتسحب من التمويل (بعد ما الأرباح خلصت)', fmtP(S.dC)]}] : []),
      {cells: ['نسبة الأرباح', pctTxt(bp)]}]});
    if (S.costs.length) parts.push({title: `الفواتير (${S.costs.length})`,
      cols: [{h: 'الفاتورة', w: 16, c: 'dt'}, {h: 'الكيلو', w: 10, c: 'q'}, {h: 'البيع', w: 14, c: 'n'}, {h: 'الخامة/كجم', w: 10, c: 'n'}, {h: 'التكلفة', w: 12, c: 'n'}, {h: 'النقل', w: 10, c: 'n'}, {h: 'صافي الربح', w: 14, c: 'n'}, {h: 'نصيبك', w: 14, c: 'b'}],
      rows: S.costs.map(r => ({cells: [`${r.ret ? 'مرتجع' : 'فاتورة'} ${dm(r.date)}`, fmtQ(r.kg), fmtP(r.sale), fmtP(r.mat), fmtP(r.matT + r.mfgT + (r.ucT || 0)), r.fr ? fmtP(r.fr) : '', fmtP(r.net), fmtP(r.amt)], cls: r.ret ? 'ret' : ''}))});
    PS.forEach(x => { const p = P.get(x.party); if (!p) return; const c = cust(p.id, x.from || '', v);
      parts.push({title: `حساب العميل: ${p.name}`, cols: two, rows: [...(c.old ? [{cells: ['رصيد سابق قبل الشراكة', fmtP(c.old)]}] : []),
        {cells: [`الفواتير والمرتجعات والخصومات منذ ${dispDate(x.from)}`, fmtP(c.billed)]}, {cells: ['المحصّل', fmtP(c.old + c.billed - c.bal)]}, {cells: ['المتبقي على العميل', fmtP(c.bal)], cls: 'nt'}]});
      if (c.pays.length) parts.push({title: `دفعات ${p.name} (${c.pays.length})`, cols: [{h: 'التاريخ', w: 30, c: 'dt'}, {h: 'البيان', w: 40, c: 'l'}, {h: 'المبلغ', w: 30, c: 'b'}],
        rows: c.pays.map(e => ({cells: [dispDate(e.date), e.kind === 'bnc' ? 'شيك مرتجع' : 'دفعة', fmtP((e.cr || 0) - (e.dr || 0))], cls: e.kind === 'bnc' ? 'ret' : ''}))});
    });
    if (S.exps.length) parts.push({title: 'المصروفات على الشراكة', cols: [{h: 'التاريخ', w: 18, c: 'dt'}, {h: 'البيان', w: 42, c: 'l'}, {h: 'المبلغ', w: 20, c: 'n'}, {h: 'نصيبك', w: 20, c: 'b'}],
      rows: S.exps.map(r => ({cells: [dispDate(r.date), r.note || 'مصروف', fmtP(r.tot ?? r.amt), fmtP(r.amt)]}))});
    if (S.adjs.length) parts.push({title: 'خصومات وتسويات العميل', cols: [{h: 'التاريخ', w: 18, c: 'dt'}, {h: 'البيان', w: 42, c: 'l'}, {h: 'المبلغ', w: 20, c: 'n'}, {h: 'نصيبك', w: 20, c: 'b'}],
      rows: S.adjs.map(r => ({cells: [dispDate(r.date), (r.tot < 0 || r.od ? 'خصم' : 'تسوية') + (r.note ? ' — ' + r.note : '') + (r.od ? ` (و${fmtP(r.od)} سدّت الرصيد القديم)` : ''), fmtP(r.tot || 0), fmtP(r.amt)], cls: r.amt < 0 ? 'ret' : ''}))});
    if (v.conv?.opening) {
      const {bal, fund} = v.conv.opening;
      parts.push({title: 'رصيد التحويل من المساهمة (للتوضيح فقط)', cols: two, rows: [
        {cells: ['التمويل عند التحويل', fmtP(fund)]}, {cells: ['الأرباح عند التحويل', fmtP(bal - fund)]}, {cells: ['الإجمالي المنقول', fmtP(bal)]}]});
    }
    if (S.olds.length) parts.push({title: 'من حساب المساهمة قبل التحويل', cols: [{h: 'التاريخ', w: 30, c: 'dt'}, {h: 'البيان', w: 40, c: 'l'}, {h: 'المبلغ', w: 30, c: 'b'}],
      rows: S.olds.map(r => { const a = ivSign(r); return {cells: [dispDate(r.date), r.k === 'ship' ? (r.ret ? 'مرتجع شحنة' : 'عمولة شحنة') : r.k === 'prof' ? (r.m ? 'ربح ' + monthName(r.m) : 'ربح') : r.k === 'exp' ? 'مصروف' + (r.note ? ' — ' + r.note : '') : 'تسوية', fmtP(a)], cls: a < 0 ? 'ret' : ''}; })});
    const cancelled = db.ivrs.filter(r => r.iv === v.id && r.k === 'cost' && r.del && !r.pendingCancel && !r.dup && r.hist?.some(h => h.desc?.startsWith('إلغاء')));
    if (cancelled.length) parts.push({title: 'تسعيرات ملغاة خارج الإجمالي', cols: two, rows: cancelled.map(seen).map(r =>
      ({cells: [(r.ret ? 'مرتجع ' : 'فاتورة ') + dispDate(r.date) + ' · النصيب السابق', fmtP(r.amt)]}))});
    const fm = ivMoves(v.id).filter(m => m.k === 'cap' || m.k === 'draw' || m.k === 'reinvest');
    if (fm.length) parts.push({title: 'التمويل والمسحوبات', cols: [{h: 'التاريخ', w: 30, c: 'dt'}, {h: 'البيان', w: 40, c: 'l'}, {h: 'المبلغ', w: 30, c: 'b'}],
      rows: fm.map(m => ({cells: [dispDate(m.date), m.k === 'reinvest' ? 'تحويل أرباح لتمويل' : m.k === 'cap' ? 'تمويل' : 'سحب من الأرباح ' + fmtP(S.splits.get(m.r.id)) + ' ومن التمويل ' + fmtP(m.r.amt - S.splits.get(m.r.id)), fmtP(m.k === 'reinvest' ? m.r.value : Math.abs(m.amt))], cls: m.k === 'draw' ? 'ret' : ''}))});
    return {title: `كشف شراكة ${v.name}`, period: `من ${dispDate(f0)} حتى ${dispDate(todayISO())}`, top, parts,
      sum: [['التمويل المدفوع', fmtP(S.cap)], ['(+) نصيبك من الأرباح', fmtP(S.share)], ...(S.old ? [['(+) أرباحك قبل التحويل', fmtP(S.old)]] : []), ['(−) المسحوبات', fmtP(S.draw)]], fin: ['رصيدك لدينا', fmtP(S.bal)]};
  }

  return {drawProfit, sync, ask, page, home, setup, convModal, priceModal, expModal, calc, cut, sums, cust, fund, paidMap, report, sigOf, unit, seen};
})();
