/* ====================== المكن والتوسعة: الصفحة والنوافذ (بطلبه 30/12/2026، plans/second-place.md) ======================
   بيتحمّل وقت الحاجة بس من accounts.html (astPage/astLoad). الحسبة كلها هناك (astCalc/astInst/astDep)، وهنا الشاشة والتسجيل:
   - page(): الصفحة (#ast) وصفحة كل مكنة (#ast/<id>).
   - الشكل (30/12/2026): تقسيم نموذج كودكس (plans/mockups/expansion-demo) بألوان البرنامج: كارت فوق، و4 أقسام (TAB)، وآخر الحركات. الأرقام كلها من الحركات الحقيقية (sums/moves).
   - الإيجار: rentCalc في الحسابات. التكلفة الزيادة (نقل وتركيب) سجل ast لوحده فيه on = المكنة، ودفعته على حساب ASX. الصيانة مصروف عادي فيه mac = المكنة.
   - الدفعات بنافذة الدفعة العادية (payModal) على حساب البايع، والاستلام فاتورة شرا على نفس الحساب (e_as_<id>)، فمفيش فلوس بتتسجل مرتين.
   - move(): نقل حاجة اتسجلت مصروف أو دفعة لمورد قبل كده. **الخزنة مبتتحركش**: نفس المبلغ والخزنة واليوم ووقت التسجيل (at)، وفي نفس الحفظة، والفترة المقفولة مبتتلمسش. */
const Assets = (() => {
'use strict';
const $1 = s => $('#p-ast ' + s);
const cnt3 = (n, a, b, c, d) => n === 1 ? a : n === 2 ? b : n > 2 && n <= 10 ? fmtQ(n) + ' ' + c : fmtQ(n) + ' ' + d, yrs = n => cnt3(n, 'سنة', 'سنتين', 'سنين', 'سنة'), mons = n => cnt3(n, 'شهر واحد', 'شهرين', 'شهور', 'شهر');
const dSt = d => d ? dispDate(d) : '';
const seller = a => (P.get(a.pid) || {name: '؟'}).name;
const agreed = astAgreed;
const left = x => Math.max(0, agreed(x) - x.paid);
const srcOf = e => e.by ? `من جيب ${partName(e.by)} (${e.byk === 'c' ? 'زيادة في نصيبه' : 'هترجعله'})` : e.vault ? (isMkv(e.vault) ? 'من ' + MK_PN : 'من ' + vName(e.vault)) : 'من غير خزنة';
/* المقدم اللي اتكتب في الاتفاق ولسه متسجلش دفعة (الأقساط بتبدأ بعده). من غير السطر ده مجموع الأقساط مكانش بيساوي الباقي (بصورة منه) */
const refunded = x => x.pays.some(e => e.kind === 'pay');
const downDue = x => x.a.k === 'd' ? (x.a.price && !refunded(x) ? Math.max(0, x.a.price - x.paid) : 0) : x.a.inst && x.a.inst.a > 0 ? Math.max(0, agreed(x) - Math.min(x.a.inst.left, agreed(x)) - x.paid) : 0;
/* الحالة بكلمة: لسه ماستلمتهاش / استلمتها / شغالة */
function status(x) {
  const a = x.a;
  if (a.k === 'd') return x.paid > 0 ? 'عند المالك' : refunded(x) ? 'رجع بالكامل' : 'لسه متدفعش';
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

/* ---------- أجزاء الشكل ---------- */
/* رسمة المكان (من نموذج كودكس) */
const ART = `<svg class="asArt" viewBox="0 0 450 240" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="asv-tile" width="76" height="38" patternUnits="userSpaceOnUse"><path d="M0 19L38 0L76 19L38 38Z" fill="none" stroke="#a3e3c4" stroke-width=".65" opacity=".34"/></pattern><pattern id="asv-roof" width="8" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)"><path d="M1 0V20" stroke="#6a978a" stroke-width="1" opacity=".52"/></pattern><linearGradient id="asv-wall"><stop stop-color="#679f8b"/><stop offset="1" stop-color="#307365"/></linearGradient><linearGradient id="asv-light" x2="0" y2="1"><stop stop-color="#fff5ce"/><stop offset="1" stop-color="#b7d4ba"/></linearGradient><linearGradient id="asv-door" x2="0" y2="1"><stop stop-color="#ffe399"/><stop offset="1" stop-color="#f4a632"/></linearGradient><g id="asv-crate"><path fill="#a76f2e" d="M0 0L15 7V24L0 17Z"/><path fill="#e9a94d" d="M15 7L30 0V17L15 24Z"/><path fill="#ffdc88" d="M0 0L15 -7L30 0L15 7Z"/><path fill="#987648" d="M6 -3L21 4V11L24 9V3L9 -4Z"/></g><g id="asv-tree"><ellipse rx="15" ry="5" fill="#103d36"/><path d="M0 0V-27" stroke="#b8a263" stroke-width="3"/><path d="M0 -54Q-24 -10 0 -9Q24 -10 0 -54" fill="#67a582"/><path d="M0 -54Q24 -10 0 -9" fill="#307663"/></g><g id="asv-window"><path fill="#123e38" d="M0 0L27 -13V6L0 19Z"/><path stroke="#8cbca3" stroke-width="2" d="M9 -5V15M18 -10V10M0 9L27 -4"/></g><g id="asv-stack"><path d="M0 0V-81L13 -87L26 -81V0Z" fill="#a6c6ae"/><path d="M13 -75L26 -81V0H13" fill="#428573"/><path d="M0 -81L13 -87L26 -81L13 -75Z" fill="#dce2c5"/><path d="M4 -81L13 -85L22 -81L13 -77Z" fill="#204e41"/><path d="M0 -70L13 -64V-53L0 -59Z" fill="#ffc95c"/><path d="M13 -64L26 -70V-59L13 -53Z" fill="#bf8736"/></g></defs><path fill="url(#asv-tile)" d="M0 78H450V240H0Z"/><g fill="none" stroke="#b7debf" opacity=".42" stroke-width="1"><path stroke-dasharray="4 4" d="M22 146L286 14L414 78V150M43 122V182L190 254M307 216L437 151M88 115V46L151 15"/><path d="M39 122H47M43 118V126M310 28H322M316 22V34M381 49H389M385 45V53M62 46H70M66 42V50M404 188H416M410 182V194"/></g><path d="M32 159L228 61L404 149L208 247Z" fill="#0a332d"/><path d="M44 149L235 54L396 134V142L205 237L44 157Z" fill="#3e7666"/><path d="M44 149L235 54L396 134L205 229Z" fill="#86af97"/><path d="M44 149V157L205 237V229Z" fill="#b2cbb0"/><path d="M84 156L227 84L366 139L212 216Z" fill="#538a77"/><use href="#asv-stack" x="155" y="111"/><use href="#asv-stack" x="190" y="98"/><path fill="url(#asv-wall)" d="M197 109L336 41V128L197 197Z"/><path fill="url(#asv-light)" d="M94 145V82L140 49L197 109V197Z"/><path fill="#e2e8cc" d="M87 82L139 45L278 12L343 42L201 114L139 58L93 87Z"/><path fill="#aecfbc" d="M139 51L277 13L341 40L201 110Z"/><path fill="#6e9b8a" d="M87 82L87 88L140 55L201 116L343 45V39L201 110L140 46Z"/><path fill="#dde6cc" d="M85 82L137 46L277 8L344 39L201 110L137 53L92 85Z"/><path fill="#89b5a2" d="M85 82L228 11L277 8L137 46Z"/><path fill="url(#asv-roof)" d="M137 46L277 8L344 39L201 110Z"/><g fill="#427566"><path d="M170 47L207 35L224 46L188 61Z M229 26L260 17L279 27L247 39Z"/></g><g fill="#164c40"><path d="M187 60L224 45V50L187 65Z M247 38L279 26V31L247 43Z"/></g><path fill="#f0b24d" d="M98 90L194 138V144L98 96Z"/><path fill="#174c42" d="M107 151V106L159 132V178Z"/><path fill="url(#asv-door)" d="M111 143V110L156 132V166Z"/><path stroke="#c58430" d="M111 117L156 139M111 124L156 146M111 131L156 153M111 138L156 160"/><path fill="#275f51" d="M169 183V146L187 155V192Z"/><path fill="#9cc5ac" d="M172 163V152L184 158V169Z"/><use href="#asv-window" x="207" y="130"/><use href="#asv-window" x="239" y="114"/><use href="#asv-window" x="271" y="98"/><use href="#asv-window" x="303" y="82"/><path d="M201 183L336 116V127L201 194Z" fill="#205d50"/><path d="M201 119L336 52V58L201 125Z" fill="#ffbe4d"/><path d="M144 79L156 85L147 91L153 94L135 101L140 92L133 89Z" fill="#235444"/><use href="#asv-tree" x="66" y="144"/><use href="#asv-tree" x="356" y="132"/><use href="#asv-tree" x="376" y="135" transform="translate(94 34) scale(.75)"/><use href="#asv-crate" x="244" y="177"/><use href="#asv-crate" x="276" y="161"/><use href="#asv-crate" x="276" y="144"/><use href="#asv-crate" x="307" y="162"/><use href="#asv-crate" x="215" y="195"/><path stroke="#fff2bd" stroke-width="2" stroke-dasharray="10 8" d="M68 150L199 215M225 208L339 151"/></svg>`;
const IC = {shop: 'M3 21V8l9-5 9 5v13H3Zm4 0V11h10v10M7 14h10M7 17h10', machine: 'M3 21V4h4l1 9 6-4v4l7-4v12H3ZM7 17h1m3 0h1m3 0h1', tool: 'M21 7a6 6 0 0 1-8 7L6 21a2.15 2.15 0 0 1-3-3l7-7a6 6 0 0 1 7-8l-4 4 4 4Z',
  cash: 'M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h16v12H5a2 2 0 0 1-2-2V6M21 12h-5a2 2 0 0 0 0 4h5', shield: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8 11l3 3 5-5', bolt: 'M14 2 4 14h7l-1 8 10-12h-7Z',
  team: 'M15 21v-2q0-4-6-4t-6 4v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 4a4 4 0 0 1 0 7m1 4q4 0 4 5', cal: 'M4 5h16v16H4ZM8 3v4m8-4v4M4 10h16', truck: 'M2 6h12v11H2zM14 10h4l4 4v3h-8M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4', back: 'M3 10h12a5 5 0 0 1 0 10H9M9 4l-6 6 6 6'};
const ic = (n, c = '') => `<i class="asIc ${c}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${IC[n]}"/></svg></i>`;
const tag = (s, c = '') => `<em class="asTg ${c}">${s}</em>`;
const TABS = [['p', 'المكان', 'shop'], ['m', 'المكن', 'machine'], ['f', 'التجهيزات', 'tool'], ['x', 'المصاريف', 'cash']];
let TAB = 'p';
const catIc = n => /ايجار/.test(n) ? ['shop', 'gold'] : /كهرب|نور|ميه|مياه/.test(n) ? ['bolt', 'gold'] : /مرتب|سلف|اجور|يومي/.test(n) ? ['team', 'sub'] : /صيان/.test(n) ? ['tool', 'vi'] : /نقل/.test(n) ? ['truck', 'sub'] : ['cash', 'gold'];

/* ---------- الأرقام ----------
   صافي المدفوع = المكن والتجهيزات (ومعاها النقل والتركيب) + مصاريف المكان الجديد + التأمين اللي لسه عند المالك، ولازم = مجموع moves() بالقرش */
const extras = (id, A = astCalc()) => [...A.it.values()].filter(x => x.a.on === id && x.paid);
function sums(A = astCalc()) {
  const L = [...A.it.values()], live = L.filter(x => !x.a.own), add = (l, f) => l.reduce((n, x) => n + f(x), 0), exp = add(placeExp('n'), x => x.v);
  return {A, live, own: L.filter(x => x.a.own), exp, depo: A.depo, cap: A.paid - A.depo, net: A.paid + exp, rest: add(live, left) + add(A.odd, o => Math.max(0, o.cost - o.paid)), by: add([...A.loans.values(), ...A.caps.values()], v => v)};
}
/* كل حركات التوسعة، الأحدث فوق. v موجب = اتدفع، سالب = رجعلك */
function moves() {
  const L = [];
  for (const e of db.entries) {
    if (e.del || !(isPay(e) || e.kind === 'bnc') || !(P.get(e.party) || {}).ast) continue;
    const a = e.ast && IDX.ast.get(e.ast), v = (e.dr || 0) - (e.cr || 0), nm = a ? a.name : (P.get(e.party) || {name: '؟'}).name;
    L.push({e, v, date: e.date, at: e.at, n: v < 0 ? 'رجعلك: ' + nm : a && a.on ? nm : 'دفعة ' + nm, s: srcOf(e), i: a && a.k === 'd' ? ['shield', 'green'] : a && a.on ? ['truck', 'sub'] : a && a.k === 'f' ? ['tool', 'vi'] : ['machine', 'tr']});
  }
  placeExp('n').forEach(g => g.L.forEach(({x, v}) => L.push({x, v, date: x.date, at: x.at, n: x.hs ? g.n : x.note || g.n, s: x.hs ? 'من تطبيق حسن' : x.note ? g.n : '', i: catIc(norm(g.n))})));
  return L.sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
}
const mvRow = (m, i) => `<div class="asMv" data-mv="${i}">${ic(...m.i)}<div><b>${esc(m.n)}</b><small>${dSt(m.date)}${m.s ? ' · ' + esc(m.s) : ''}</small></div><strong class="${m.v < 0 ? 'in' : ''}">${m.v < 0 ? '+' : '−'}${fmtP(Math.abs(m.v))}</strong></div>`;
const mvBind = (root, L) => $$(root + ' [data-mv]').forEach(el => el.onclick = () => { const m = L[+el.dataset.mv]; if (m.e) return payTap(m.e); if (m.x.hs) return hsLoad('hsWin').catch(() => {}); txModal('exp', m.x); });
function allMoves() {
  const L = moves();
  modal(`<h3>كل حركات التوسعة<small class="mnm">صافي المدفوع ${fmtP(L.reduce((n, m) => n + m.v, 0))}</small></h3><div class="asLs">${L.map(mvRow).join('') || '<div class="empty">لسه مفيش حركات</div>'}</div><button class="btn line" id="axX" type="button" style="margin-top:10px">رجوع</button>`, true);
  $('#axX').onclick = closeModal; mvBind('#modal', L);
}
function report() {
  const S = sums(), row = (l, v, c = '') => `<div><span>${l}</span><b class="${c}">${v}</b></div>`;
  modal(`<h3>📊 تقرير التوسعة</h3><div class="card asK">${row('المكن والتجهيزات', fmtP(S.cap))}${row('مصاريف المكان الجديد', fmtP(S.exp))}${row('التأمين عند المالك', fmtP(S.depo))}${row('صافي المدفوع', fmtP(S.net), 'big')}</div>
    <div class="card asK">${row('الباقي عليك من الاتفاقات', fmtP(S.rest), 'r')}${row('منه لحاجة استلمتها (في «عليا»)', fmtP(S.A.owe))}${S.by ? row('من المدفوع: من جيب الشركا', fmtP(S.by)) : ''}${S.own.length ? row('المكن القديم، قيمته دلوقتي', fmtP(S.own.reduce((n, x) => n + x.val, 0))) : ''}</div>
    <p class="hint">الربح بيقل بمصاريف المكان الجديد، وبنصيب كل شهر من تمن المكن اللي اشتغل. التأمين ودفعات المكن مبيقللوش الربح.</p>
    <div class="mrow"><button class="btn gold" id="arA" type="button">كل الحركات</button><button class="btn line" id="axX" type="button">رجوع</button></div>`);
  $('#axX').onclick = closeModal; $('#arA').onclick = allMoves;
}
/* زرار «تسجيل حركة» */
function addMenu() {
  const S = sums(), R = rentCalc(), live = S.live.filter(x => !x.a.on), dep = live.filter(x => x.a.k === 'd' && x.paid > 0), can = live.some(x => x.a.k !== 'd');
  const L = [R.c ? R.next && ['rent', 'دفع إيجار ' + mName(R.next.m), 'cal', payRent] : ['con', 'عقد إيجار المكان', 'cal', contractForm],
    can && ['pay', 'دفعة على مكنة أو تجهيز', 'cash', payPick], ['m', 'شراء مكنة', 'machine', () => itemForm(null, {k: 'm'})], ['f', 'تجهيز جديد', 'tool', () => itemForm(null, {k: 'f'})],
    can && ['ex', 'نقل أو تركيب أو صيانة', 'truck', () => extraForm()], ['x', 'مصروف على المكان الجديد', 'bolt', () => txModal('exp', null, {pl: 'n'})],
    ['d', 'دفع تأمين', 'shield', payDepo], dep.length && ['bk', 'تأمين رجعلي', 'back', () => depoBack(dep)]].filter(Boolean);
  modal(`<h3>تسجيل حركة</h3><div class="asMn">${L.map(([k, n, i], q) => `<button type="button" data-q="${q}" data-k="${k}">${ic(i, 'gold')}<b>${n}</b><span>‹</span></button>`).join('')}</div><button class="btn line" id="axX" type="button" style="margin-top:10px">رجوع</button>`);
  $('#axX').onclick = closeModal; $$('#modal .asMn button').forEach(b => b.onclick = () => L[+b.dataset.q][3]());
}
function payDepo() {
  const d = astL().filter(a => a.k === 'd' && !a.own), c = getSet(RENT, null) || {};
  return d.length ? payModal(P.get(d[0].pid), 'ppay', null, {ast: d[0].id}) : itemForm(null, {k: 'd', name: 'تأمين المكان', pn: c.owner || ''});
}
function depoBack(L) {
  const go1 = x => { payModal(P.get(x.a.pid), 'pay', null, {ast: x.a.id}); $('#pyAmt').value = fmtP(x.paid); };
  if (L.length === 1) return go1(L[0]);
  modal(`<h3>أنهي تأمين رجعلك؟</h3><div class="asLs">${L.map((x, i) => `<div class="cm" data-i="${i}"><div class="m"><b>${esc(x.a.name)}</b><small>${esc(seller(x.a))}</small></div><div class="a">${fmtP(x.paid)}</div></div>`).join('')}</div><button class="btn line" id="axX" type="button" style="margin-top:10px">رجوع</button>`, true);
  $('#axX').onclick = closeModal; $$('#modal .cm[data-i]').forEach(el => el.onclick = () => go1(L[+el.dataset.i]));
}

/* ---------- الصفحة ---------- */
function home() {
  const pg = $('#p-ast'), S = sums(), {A, live} = S, t = todayISO(), odd = A.odd, guess = sellersGuess(), any = live.length || odd.length || S.exp || getSet(RENT, null);
  const d30 = astDue(addDays(t, 30)).reduce((n, d) => n + d.amt, 0), M = moves(), P1 = new Set([...A.loans.keys(), ...A.caps.keys()]);
  const cell = (l, v, c) => `<div class="${c}"><span>${l}</span><b>${fmtP(v)}</b></div>`;
  pg.innerHTML = `<div class="${isWide() ? 'asTop' : 'sech ppbar tb'}" style="margin-top:0">${isWide() ? '' : '<a id="asBack">→<em> المزيد</em></a>'}<b class="tt">🏭 المكن والتوسعة</b><button class="btn gold sm" id="asAdd" type="button">＋ تسجيل حركة</button></div>` +
    (any ? `<div class="asH2">${ART}<div class="n"><span>صافي المدفوع للتوسعة</span><b id="asNet">${fmtP(S.net)}</b></div><div class="g">${cell('المكن والتجهيزات', S.cap, 'c')}${cell('المصاريف', S.exp, 'x')}${cell('التأمين', S.depo, 'd')}</div>
        <button class="r" id="asRep" type="button"><span>الباقي عليك <b id="asRest">${fmtP(S.rest)}</b>${d30 && isWide() ? ` · أقساط 30 يوم <b>${fmtP(d30)}</b>` : ''}</span><i>التقرير ‹</i></button></div>`
      : `<div class="card"><h2>🏭 المكن والتوسعة</h2><p class="asIn">كل فلوس المكان الجديد هنا: الإيجار والتأمين والمكن والتجهيزات والمصاريف. دوس «تسجيل حركة» وابدأ بأول حاجة.</p><p class="hint" style="margin:8px 0 0">سجلت فلوس للمكن مصروف قبل كده؟ ضيف المكنة الأول، وبعدها دوس «انقل حاجة اتسجلت قبل كده».</p></div>`) +
    (guess.length ? `<div class="card asG"><h2>حسابات في الموردين شكلها للمكن</h2><p class="hint">دفعتلهم من غير فواتير. لو دي فلوس المكن أو المكان الجديد، ضيفهم هنا علشان يخرجوا من «ليا» ومن دفعات الموردين.</p>${guess.map(g => `<div class="asGr"><span>${esc(g.p.name)}<small>اتدفع ${fmtP(g.v)}</small></span><button class="btn line sm" data-g="${esc(g.p.id)}" type="button">ضيفه</button></div>`).join('')}</div>` : '') +
    odd.map((o, i) => `<button class="asW" data-odd="${i}" type="button">«${esc(o.p.name)}»: ${o.cost ? `فاتورة أو رصيد ${fmtP(o.cost)}` : `دفعات ${fmtP(o.paid)}`} لسه مش على مكنة. دوس تربطها ‹</button>`).join('') +
    `<div class="asLay"><div><div class="asT" id="asT" role="group" aria-label="الأقسام">${TABS.map(([k, n, i]) => `<button type="button" data-t="${k}" aria-pressed="${k === TAB}" class="${k === TAB ? 'on' : ''}">${ic(i)}<span>${n}</span></button>`).join('')}</div>
      <div id="asBody">${{p: tabPlace, m: () => tabItems('m', S), f: () => tabItems('f', S), x: tabExp}[TAB](S)}</div></div>
    <div>${M.length ? `<section class="ctab" id="asMvs"><div class="cth"><span>آخر الحركات</span><button class="asLn" id="asAll" type="button">كل الحركات ‹</button></div>${M.slice(0, 5).map(mvRow).join('')}</section>` : ''}` +
      box('فلوس الشركا', fmtP(S.by), [...P1].map(id => { const l = A.loans.get(id) || 0, c = A.caps.get(id) || 0; return tr(`pt="${esc(id)}"`, partName(id), [l ? 'هترجعله ' + fmtP(l) : '', c ? 'زيادة في نصيبه ' + fmtP(c) : ''].filter(Boolean).join(' · ') || 'رجعله كله ✔', fmtP(l + c)); }).join(''), 'asP') +
      `<div class="asL">${live.length ? '<button class="btn line sm" id="asMove" type="button">↩ انقل حاجة اتسجلت قبل كده</button>' : ''}</div></div></div>` +
    qh('<b>إيه اللي بيحصل للفلوس:</b> دفعة المكنة بتنزل من الخزنة، والربح زي ما هو. لما تستلمها الباقي بيدخل في «عليا». ولما تشتغل تمنها (ومعاه النقل والتركيب) بيتوزع على سنين عمرها وينزل نصيب كل شهر من الربح. الإيجار والمرتبات والصيانة مصروف عادي على المكان الجديد. التأمين بيرجعلك، فمش مصروف. وعمال المكان الجديد حسن بيحدد مكانهم من تطبيقه، ومرتباتهم بتبان في المصاريف لوحدها.');
  const on = (id, f) => { if ($1(id)) $1(id).onclick = f; };
  on('#asBack', () => go('more')); on('#asAdd', addMenu); on('#asRep', report); on('#asAll', allMoves); on('#asMove', () => move());
  $$('#asT button').forEach(b => b.onclick = () => { TAB = b.dataset.t; home(); });
  on('#asNew', () => itemForm(null, {k: TAB})); on('#asOwn', () => ownForm(null)); on('#asRaw', () => rawForm(null)); on('#asExp', () => txModal('exp', null, {pl: 'n'}));
  on('#asCon', contractView); on('#asConN', () => contractForm()); on('#asRent', () => payRent()); on('#asRents', contractView); on('#asDep', payDepo);
  mvBind('#asMvs', M);
  $$('#p-ast [data-bk]').forEach(b => b.onclick = () => depoBack([A.it.get(b.dataset.bk)]));
  $$('#p-ast [data-py]').forEach(b => b.onclick = () => { const a = IDX.ast.get(b.dataset.py); payModal(P.get(a.pid), 'ppay', null, {ast: a.id}); });
  $$('#p-ast [data-ex]').forEach(b => b.onclick = () => extraForm(b.dataset.ex));
  $$('#p-ast tr[data-rk]').forEach(el => el.onclick = () => rawSheet(el.dataset.rk));
  $$('#p-ast [data-g]').forEach(b => b.onclick = () => itemForm(null, {pid: b.dataset.g}));
  $$('#p-ast [data-odd]').forEach(b => b.onclick = () => itemForm(null, {pid: odd[+b.dataset.odd].p.id}));
  $$('#p-ast [data-a]').forEach(el => el.onclick = () => go('ast/' + el.dataset.a));
  $$('#p-ast tr[data-pt]').forEach(el => el.onclick = () => partnerSheet(el.dataset.pt));
  $$('#p-ast tr[data-xc]').forEach(el => el.onclick = () => expSheet(el.dataset.xc));
}
const sub = (i, t, s, btn) => `<div class="asS">${i}<div><b>${t}</b>${s ? `<small>${s}</small>` : ''}</div>${btn || ''}</div>`;
const mName = m => MONTHS[+m.slice(5) - 1] + ' ' + m.slice(0, 4);
/* المكان: الإيجار والتأمين والخامة */
function tabPlace(S) {
  const R = rentCalc(), c = R.c, t = todayISO(), n = R.next, late = R.due.length, cur = R.cur, raw = rawNew(), depo = S.live.filter(x => x.a.k === 'd');
  const card = (i, title, tg, v, s, btn, id) => `<section class="asC"${id ? ` id="${id}"` : ''}><div class="h">${ic(i, 'gold')}<b>${title}</b>${tg}</div><div class="v"><div>${v === null ? '' : `<strong>${fmtP(v)}</strong>`}<small>${s}</small></div>${btn}</div></section>`;
  let rent;
  if (!c) rent = card('cal', 'إيجار المكان الجديد', '', R.total || null, R.total ? 'إيجار متسجّل لحد دلوقتي. اكتب العقد، وهيتحسب على شهوره لوحده' : 'اكتب العقد مرة، وكل شهر هتلاقي الإيجار مستنيك هنا', '<button class="btn gold" id="asConN" type="button">بيانات العقد</button>', 'asRn');
  else if (late) rent = card('cal', 'إيجار ' + mName(n.m), tag(n.got ? 'باقي جزء' : n.m < t.slice(0, 7) ? 'متأخر' : 'مطلوب الدفع', n.m < t.slice(0, 7) ? 'r' : ''), n.need - n.got, late > 1 ? `${cnt3(late, '', 'شهرين', 'شهور', 'شهر')} عليك: ${fmtP(R.due.reduce((q, p) => q + p.need - p.got, 0))}` : `ميعاده ${dSt(n.due)}`, '<button class="btn green" id="asRent" type="button">ادفع الإيجار</button>', 'asRn');
  else if (!n) rent = card('cal', 'إيجار ' + mName(cur.m), tag('مدفوع ✔', 'g'), cur.need, 'العقد مدفوع كله لحد ' + dSt(c.end), '<button class="btn line" id="asRents" type="button">سجل الإيجار</button>', 'asRn');
  else if (cur.got >= cur.need) rent = card('cal', 'إيجار ' + mName(cur.m), tag('مدفوع ✔', 'g'), cur.need, 'الدفعة الجاية ' + dSt(n.due), '<button class="btn line" id="asRents" type="button">سجل الإيجار</button>', 'asRn');
  else rent = card('cal', 'إيجار ' + mName(n.m), tag('لسه ميعاده'), n.need - n.got, 'ميعاده ' + dSt(n.due), '<button class="btn line" id="asRent" type="button">ادفع بدري</button>', 'asRn');
  const over = c && c.end && c.end < t;
  return sub(ic('shop', 'gold'), esc((c && c.name) || 'المكان الجديد'), c && c.owner ? 'المالك: ' + esc(c.owner) : '', c ? '<button class="asLn" id="asCon" type="button">بيانات العقد ‹</button>' : '') +
    (over ? `<button class="asW" id="asConN" type="button">العقد خلص ${dSt(c.end)}. لو جددته دوس عدّل النهاية والإيجار ‹</button>` : '') + rent +
    (depo.map(x => card('shield', esc(x.a.name), x.paid > 0 ? tag('عند المالك', 'g') : tag(refunded(x) ? 'رجع بالكامل' : 'لسه متدفعش', refunded(x) ? 'g' : ''), x.paid > 0 || refunded(x) ? x.paid : x.a.price, (() => { const b = x.pays.filter(e => e.kind === 'pay').reduce((q, e) => q + (e.cr || 0), 0); return b ? 'رجعلك منه ' + fmtP(b) : 'فلوس هترجعلك آخر العقد'; })(),
      `<span class="bb"><button class="btn line" data-a="${esc(x.a.id)}" type="button">التفاصيل</button>${x.paid > 0 ? `<button class="btn line" data-bk="${esc(x.a.id)}" type="button">رجعلي</button>` : refunded(x) ? '' : `<button class="btn green" data-py="${esc(x.a.id)}" type="button">ادفعه</button>`}</span>`)).join('') ||
      card('shield', 'تأمين المكان', '', null, 'دفعت تأمين للمالك؟ سجّله هنا، مش مصروف', '<button class="btn line" id="asDep" type="button">سجّل التأمين</button>')) +
    box('خامة نزلت المكان الجديد', kgT(raw.kg), raw.rows.map(r => tr(`rk="${r.k}"`, r.n, r.sub, kgT(r.kg))).join(''), 'asR') +
    '<div class="asL"><button class="btn line sm" id="asRaw" type="button">⇄ نقل خامة بين المكانين</button></div>';
}
/* المكن أو التجهيزات: كل واحدة كارت بأرقامها وزرايرها */
function tabItems(k, S) {
  const L = S.live.filter(x => x.a.k === k && !x.a.on), dues = k === 'm' ? astDue(addDays(todayISO(), 60)) : [];
  const card = x => { const a = x.a, ex = extras(a.id, S.A).reduce((n, e) => n + e.paid, 0), r = left(x);
    return `<section class="ctab asI"><div class="asS in" data-a="${esc(a.id)}">${ic(k === 'm' ? 'machine' : 'tool', k === 'm' ? 'tr' : 'vi')}<div><b>${esc(a.name)}</b><small>${norm(seller(a)) === norm(a.name) ? '' : esc(seller(a)) + ' · '}${status(x)}</small></div><span class="asLn">التفاصيل ‹</span></div>
      <table class="cmt"><tbody>${tr('', 'المدفوع', '', fmtP(x.paid))}${ex ? tr('', 'نقل وتركيب', '', fmtP(ex)) : ''}${x.got || a.price ? tr('', 'الباقي عليك', '', r ? fmtP(r) : 'خالص ✔', '', r ? 'neg' : '') : ''}</tbody></table>
      <div class="asB2">${r || !(x.got || a.price) ? `<button class="btn green sm" data-py="${esc(a.id)}" type="button">💵 دفعة</button>` : ''}<button class="btn line sm" data-ex="${esc(a.id)}" type="button">+ نقل أو تركيب أو صيانة</button></div></section>`; };
  return sub('', k === 'm' ? 'المكن' : 'التجهيزات', L.length ? 'المدفوع ' + fmtP(L.reduce((n, x) => n + x.paid + extras(x.a.id, S.A).reduce((q, e) => q + e.paid, 0), 0)) : '', `<button class="btn gold sm" id="asNew" type="button">+ ${k === 'm' ? 'مكنة' : 'تجهيز'}</button>`) +
    (L.map(card).join('') || `<div class="empty">${k === 'm' ? 'لسه مفيش مكن' : 'لسه مفيش تجهيزات. زي الكهربا والأرضيات'}</div>`) +
    box('أقساط جاية (شهرين)', fmtP(dues.reduce((n, x) => n + x.amt, 0)), dues.map(x => tr(`a="${esc(x.id)}"`, x.name, dSt(x.date) + (x.date < todayISO() ? ' · <em class="late">متأخر</em>' : ''), fmtP(x.amt))).join(''), 'asI') +
    (k === 'm' ? box('المكن القديم (قيمته دلوقتي)', fmtP(S.own.reduce((n, x) => n + x.val, 0)), S.own.map(x => tr(`a="${esc(x.a.id)}"`, x.a.name, 'من ' + dSt(x.a.date), fmtP(x.val))).join(''), 'asO') + '<div class="asL"><button class="btn line sm" id="asOwn" type="button">+ مكنة قديمة عندك</button></div>' : '');
}
function tabExp(S) {
  const L = placeExp('n');
  return sub('', 'مصاريف المكان الجديد', 'بتنزل من الربح', '<button class="btn gold sm" id="asExp" type="button">+ مصروف</button>') +
    (box('كل المصاريف', fmtP(S.exp), L.map(x => tr(`xc="${esc(x.c)}"`, x.n, x.m ? 'الشهر ده ' + fmtP(x.m) : '', fmtP(x.v))).join(''), 'asX') || '<div class="empty">لسه مفيش مصاريف على المكان الجديد</div>');
}

/* ---------- عقد الإيجار ---------- */
function contractView() {
  const R = rentCalc(), c = R.c; if (!c) return contractForm();
  const t = todayISO(), last = R.ms.filter(p => p.got || p.due <= t).length + 1, row = (l, v) => v ? `<div><span>${l}</span><b>${v}</b></div>` : '';
  modal(`<h3>عقد ${esc(c.name || 'المكان الجديد')}</h3><div class="card asK">${row('المالك', esc(c.owner || ''))}${row('التليفون', c.phone ? `<a href="tel:${esc(c.phone)}"><bdi>${esc(c.phone)}</bdi></a>` : '')}${row('المدة', dSt(c.start) + (c.end ? ' ← ' + dSt(c.end) : ' (مفتوح)'))}${row('الإيجار دلوقتي', fmtP((R.cur || R.ms[0]).need))}${row('الدفع يوم', c.day + ' كل شهر')}${row('الزيادة عند التجديد', c.inc ? fmtQ(c.inc) + '%' : '')}</div>
    <div class="asLs">${box('سجل الإيجار', fmtP(R.total), R.ms.slice(0, last).map(p => tr(p.L.length ? `rm="${p.m}"` : p === R.next ? 'rn="1"' : '', mName(p.m), p.got >= p.need ? 'مدفوع ' + dSt(p.L[p.L.length - 1].x.date) : p.got ? 'باقي ' + fmtP(p.need - p.got) : p.due <= t ? '<em class="late">مطلوب</em>' : 'ميعاده ' + dSt(p.due), p.got ? fmtP(p.got) : '—')).join('') + (R.rest ? tr('', 'زيادة عن العقد', '', fmtP(R.rest)) : ''), 'acL')}</div>
    <div class="mfoot"><div class="msec"><button class="btn line sm" id="acE" type="button">✎ تعديل العقد</button></div><div class="mrow">${R.next ? '<button class="btn green" id="acP" type="button">ادفع الإيجار</button>' : ''}<button class="btn line" id="axX" type="button">رجوع</button></div></div>`, true);
  $('#axX').onclick = closeModal; $('#acE').onclick = contractForm; if ($('#acP')) $('#acP').onclick = () => payRent();
  $$('#acL tr[data-rn]').forEach(el => el.onclick = () => payRent());
  $$('#acL tr[data-rm]').forEach(el => el.onclick = () => { const p = R.ms.find(q => q.m === el.dataset.rm); txModal('exp', p.L[p.L.length - 1].x); });
}
function contractForm() {
  const R = rentCalc(), c = R.c, f = R.L[0], v = c || {name: 'المكان الجديد', owner: '', phone: '', start: f ? f.date.slice(0, 8) + '01' : todayISO().slice(0, 8) + '01', end: '', day: 1, inc: 0}, amt0 = c ? (R.next || R.cur).need : f ? f.amt : 0;
  modal(`<h3>${c ? 'تعديل العقد' : 'عقد إيجار المكان الجديد'}</h3>
    ${!c && R.total ? `<div class="sync">لقيت إيجار متسجّل قبل كده بـ ${fmtP(R.total)}. هيتحسب على شهور العقد من الأقدم، ومن غير ما الحركات نفسها تتغير.</div>` : ''}
    <div class="g2"><div class="fld"><label>اسم المكان</label><input class="inp" id="acN" autocomplete="off" value="${esc(v.name || '')}"></div><div class="fld"><label>المالك</label><input class="inp" id="acO" autocomplete="off" value="${esc(v.owner || '')}"></div></div>
    <div class="g2"><div class="fld"><label>الإيجار في الشهر</label><input class="inp num amt" id="acA" placeholder="0" value="${amt0 ? fmtP(amt0) : ''}"></div><div class="fld"><label>تليفون المالك</label><input class="inp num" id="acT" inputmode="tel" value="${esc(v.phone || '')}"></div></div>
    ${c ? `<div class="fld" id="acFW" hidden><label>الإيجار الجديد يمشي من شهر</label><select class="inp" id="acF">${R.ms.slice(0, 60).map(p => `<option value="${p.m}" ${p === (R.next || R.ms[R.ms.length - 1]) ? 'selected' : ''}>${mName(p.m)}</option>`).join('')}</select><small class="hint">الشهور اللي قبله بتفضل بسعرها. لو كنت كاتبه غلط من الأول اختار أول شهر.</small></div>` : ''}
    <div class="g2"><div class="fld"><label>بداية العقد</label><input class="inp" type="date" id="acS" value="${esc(v.start)}"></div><div class="fld"><label>نهايته (اختياري)</label><input class="inp" type="date" id="acD" value="${esc(v.end || '')}"></div></div>
    <div class="g2"><div class="fld"><label>الدفع يوم كام في الشهر</label><input class="inp num" id="acY" inputmode="numeric" value="${v.day || 1}"></div><div class="fld"><label>الزيادة عند التجديد %</label><input class="inp num" id="acI" inputmode="decimal" placeholder="اختياري" value="${v.inc || ''}"></div></div>
    <p class="hint">العقد نفسه مبيخصمش حاجة. الفلوس بتتحرك لما تدوس «ادفع الإيجار» بس.</p>
    <div class="mfoot">${c ? '<div class="msec"><button class="btn red sm" id="acDel" type="button">شيل العقد</button></div>' : ''}<div class="mrow"><button class="btn gold" id="acOk" type="button">حفظ</button><button class="btn line" id="axX" type="button">رجوع</button></div></div>`);
  bindMoney($('#acA')); $('#axX').onclick = closeModal;
  if (c) $('#acA').addEventListener('input', () => { $('#acFW').hidden = toP($('#acA').value) === amt0; });
  $('#acOk').onclick = () => {
    const amt = toP($('#acA').value), start = $('#acS').value, end = $('#acD').value, day = Math.round(num($('#acY').value)), inc = num($('#acI').value) || 0, D = /^\d{4}-\d{2}-\d{2}$/;
    if (amt <= 0) return toast('اكتب الإيجار'); if (!D.test(start)) return toast('اختار بداية العقد');
    if (end && (!D.test(end) || end <= start)) return toast('نهاية العقد لازم تبقى بعد بدايته'); if (!(day >= 1 && day <= 28)) return toast('يوم الدفع من 1 لـ 28');
    if (inc < 0 || inc > 100) return toast('راجع نسبة الزيادة');
    const m0 = start.slice(0, 7); let rates = c ? c.rates.map(r => r.slice()) : [[m0, amt]];
    if (c && amt !== amt0) { const from = $('#acF').value; rates = from <= R.ms[0].m ? [[m0, amt]] : rates.filter(r => r[0] < from).concat([[from, amt]]); }
    putSet(RENT, {name: $('#acN').value.trim(), owner: $('#acO').value.trim(), phone: normDigits($('#acT').value).trim(), start, end, day, inc, rates}); done('العقد اتحفظ ✔');
  };
  if (c) $('#acDel').onclick = async () => { if (!(await confirmBox('تشيل العقد؟ الإيجار اللي اتدفع بيفضل مصروف زي ما هو.', 'شيله', true))) return; putSet(RENT, null); done('العقد اتشال'); };
}
/* دفع الإيجار = مصروف عادي على المكان الجديد فيه rm. رقم الحركة ثابت بالشهر علشان جهازين يدفعوا نفس الشهر ميخصموش مرتين */
function payRent() {
  const R = rentCalc(); if (!R.c) return contractForm(); if (!R.next) return toast('العقد مدفوع كله ✔');
  const L = R.ms.filter(p => p.got < p.need).slice(0, 12), one = m => L.find(p => p.m === m), st = {a: null}; let warned = false;
  modal(`<h3>دفع الإيجار<small class="mnm">${esc(R.c.name || 'المكان الجديد')}${R.c.owner ? ' · ' + esc(R.c.owner) : ''}</small></h3>
    <div class="fld"><label>إيجار شهر</label><select class="inp" id="rnM">${L.map(p => `<option value="${p.m}">${mName(p.m)}${p.got ? ' (باقي ' + fmtP(p.need - p.got) + ')' : ''}</option>`).join('')}</select></div>
    <div class="fld"><label>المبلغ</label><input class="inp num amt" id="rnA" value="${fmtP(L[0].need - L[0].got)}"></div>
    <div class="g2"><div class="fld"><label>طلعت من خزنة</label><select class="inp" id="rnV">${vaultOpts(defVault())}</select></div><div class="fld"><label>التاريخ</label><input class="inp" type="date" id="rnD" value="${todayISO()}"></div></div>
    <p class="hint" id="rnH"></p><div id="rnW"></div><div class="mrow"><button class="btn green" id="rnOk" type="button">تأكيد الدفع</button><button class="btn line" id="axX" type="button">رجوع</button></div>`);
  bindMoney($('#rnA')); $('#axX').onclick = closeModal;
  const h = () => { const p = one($('#rnM').value), v = toP($('#rnA').value), r = p.need - p.got; $('#rnH').textContent = v > r ? `الزيادة ${fmtP(v - r)} هتتحسب على الشهور اللي بعده.` : v > 0 && v < r ? `هيفضل من الشهر ده ${fmtP(r - v)}.` : 'مصروف على المكان الجديد: بينزل من الخزنة ومن الربح.'; };
  $('#rnM').onchange = () => { const p = one($('#rnM').value); $('#rnA').value = fmtP(p.need - p.got); h(); }; $('#rnA').addEventListener('input', h); h();
  $('#rnOk').onclick = () => {
    const m = $('#rnM').value, amt = toP($('#rnA').value), vault = $('#rnV').value, date = $('#rnD').value, now = nowS(), p = rentCalc().ms.find(q => q.m === m);
    if (!p || p.got >= p.need) return toast('إيجار الشهر ده مدفوع خلاص');
    if (amt <= 0) return toast('اكتب المبلغ'); if (!vault) return toast('اختار الخزنة'); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast('اختار التاريخ'); if (isLocked(date)) return lockToast();
    const note = `إيجار ${mName(m)} · ${R.c.name || 'المكان الجديد'}`, b = vaultBal(vault);
    if (!warned && b >= 0 && b < amt) { warned = true; $('#rnW').innerHTML = `<div class="sync warn">${esc(`خزنة "${vName(vault)}" فيها ${fmtP(b)} بس، وهتبقى بالسالب. متأكد؟`)}</div>`; $('#rnOk').textContent = 'متأكد، احفظ برضه'; return; }
    const hits = cntHits([{v: vault, d: -amt}], date, now); if (cntGate($('#rnOk'), hits, st)) return; if (st.a) cntFix(hits, note);
    let id = 't_rn_' + m; for (let i = 2; IDX.tx.get(id); i++) id = `t_rn_${m}_${i}`;
    addTx({id, cat: catOf('إيجار'), amt, vault, date, note, rm: m}, now); done('اتسجل الإيجار ✔');
  };
}
const catOf = n => (catsL('exp').find(c => norm(c.name) === norm(n)) || {id: ''}).id || catMake('exp', n);
const addTx = (o, now) => { const r = Object.assign({type: 'exp', to: '', pl: 'n', at: now, upd: now, del: false, hist: []}, o); db.txs.push(r); IDX.tx.set(r.id, r); return r; };

/* ---------- تكلفة زيادة على مكنة ----------
   نقل/تركيب/تجهيز قبل التشغيل: بيزوّد تمن المكنة (سجل ast من غير سعر فيه on، ودفعة على حساب ASX)، والربح زي ما هو. صيانة: مصروف عادي على مكان المكنة */
const XK = ['نقل', 'تركيب', 'تجهيز', 'صيانة'];
function newExtra(a, kind, now) {
  let p = P.get(ASX);
  if (!p) { p = {id: ASX, sec: 'sup', name: 'نقل وتركيب المكن', phone: '', note: '', noTot: true, ast: 1, at: now, upd: now, del: false}; db.parties.push(p); P.set(p.id, p); }
  else if (p.del || !p.ast || !p.noTot) { p.del = false; p.ast = 1; p.noTot = true; touch(p); }
  const r = {id: newId('as_'), k: 'f', on: a.id, xe: '', name: `${kind} ${a.name}`, pid: ASX, price: 0, note: '', pl: a.pl || 'n', inst: null, date: todayISO(), at: now, upd: now, del: false, hist: []};
  db.asts.push(r); IDX.ast.set(r.id, r); return r;
}
function extraForm(id) {
  const L = astL().filter(a => !a.own && !a.on && a.k !== 'd'); if (!L.length) return toast('ضيف المكنة أو التجهيز الأول');
  let a = L.find(x => x.id === id) || L[0], k = a.start ? 'صيانة' : 'نقل', warned = false; const st = {a: null};
  modal(`<h3>نقل أو تركيب أو صيانة${id ? `<small class="mnm">${esc(a.name)}</small>` : ''}</h3>
    ${id || L.length < 2 ? '' : `<div class="fld"><label>على إيه؟</label><select class="inp" id="xtI">${L.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></div>`}
    <div class="fld"><div class="seg s4" id="xtK">${XK.map(n => `<button type="button" data-v="${n}">${n}</button>`).join('')}</div></div>
    <div class="fld"><label>المبلغ</label><input class="inp num amt" id="xtA" placeholder="0"></div>
    <div class="g2"><div class="fld"><label>الفلوس منين</label><select class="inp" id="xtV"></select></div><div class="fld"><label>التاريخ</label><input class="inp" type="date" id="xtD" value="${todayISO()}"></div></div>
    <div class="fld"><label>ملاحظة (اختياري)</label><input class="inp" id="xtN" autocomplete="off" placeholder="مثلاً: الونش أو اسم الفني"></div>
    <p class="hint" id="xtH"></p><div id="xtW"></div><div class="mrow"><button class="btn gold" id="xtOk" type="button">حفظ</button><button class="btn line" id="axX" type="button">رجوع</button></div>`);
  bindMoney($('#xtA')); $('#axX').onclick = closeModal; focusSoon('#xtA', 50);
  const show = () => { const v = $('#xtV').value, fix = k === 'صيانة'; $$('#xtK button').forEach(b => b.classList.toggle('on', b.dataset.v === k)); $('#xtV').innerHTML = vaultOpts(defVault()) + (fix ? '' : astByOpts(null)); if (v && [...$('#xtV').options].some(o => o.value === v)) $('#xtV').value = v;
    $('#xtH').textContent = fix ? 'الصيانة مصروف: بتنزل من الخزنة ومن الربح.' : 'بيزوّد تمن المكنة: بينزل من الخزنة، والربح زي ما هو. والباقي للبايع مبيتغيرش.'; };
  $$('#xtK button').forEach(b => b.onclick = () => { k = b.dataset.v; show(); }); show();
  if ($('#xtI')) $('#xtI').onchange = () => { a = IDX.ast.get($('#xtI').value); };
  $('#xtOk').onclick = () => {
    const amt = toP($('#xtA').value), date = $('#xtD').value, v0 = $('#xtV').value, by = v0.startsWith('by:') ? v0.split(':') : null, vault = by ? '' : v0, note = $('#xtN').value.trim(), now = nowS();
    if (amt <= 0) return toast('اكتب المبلغ'); if (!vault && !by) return toast('اختار الخزنة'); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast('اختار التاريخ'); if (isLocked(date)) return lockToast();
    const b = vault ? vaultBal(vault) : 0, w = [];
    if (vault && b >= 0 && b < amt) w.push(`خزنة "${vName(vault)}" فيها ${fmtP(b)} بس، وهتبقى بالسالب. متأكد؟`);
    if (k === 'صيانة' ? db.txs.some(x => !x.del && x.mac === a.id && x.amt === amt && x.date === date) : extras(a.id).some(x => x.pays.some(e => e.amt === amt && e.date === date))) w.push(`فيه ${fmtP(amt)} متسجلة على «${a.name}» في نفس اليوم. متأكد إنها مش متكررة؟`);
    if (w.length && !warned) { warned = true; $('#xtW').innerHTML = `<div class="sync warn">${w.map(esc).join('<br>')}</div>`; $('#xtOk').textContent = 'متأكد، احفظ برضه'; return; }
    const hits = vault ? cntHits([{v: vault, d: -amt}], date, now) : []; if (cntGate($('#xtOk'), hits, st)) return; if (st.a) cntFix(hits, `${k} ${a.name} ${fmtP(amt)}`);
    if (k === 'صيانة') addTx({id: newId('t_'), cat: catOf('صيانة'), amt, vault, date, note: `صيانة ${a.name}${note ? ' · ' + note : ''}`, mac: a.id, pl: a.pl || 'n'}, now);
    else { const r = newExtra(a, k, now), e = addEntry({party: ASX, kind: 'ppay', date, amt, method: 'نقدي', vault, note, ast: r.id, by: by ? by[1] : '', byk: by ? by[2] : ''}); r.xe = e.id; applyAmounts(e); e.desc = docDesc(e); }
    done('اتسجلت ✔');
  };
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
  if (!a || a.del) return go('ast'); if (a.on && IDX.ast.get(a.on)) return go('ast/' + a.on);
  if (!a.own) TAB = a.k === 'd' ? 'p' : a.k;
  const x = astCalc().it.get(id), t = todayISO(), dep = astDepRows(a), I = a.own ? [] : astInst(x), dn = a.own ? 0 : downDue(x), pays = x.pays.slice().sort((p, q) => q.date.localeCompare(p.date) || (q.at || 0) - (p.at || 0)), W = a.k === 'd' ? 'التأمين' : 'المقدم';
  const EX = extras(id), exP = EX.reduce((n, e) => n + e.paid, 0), exD = EX.reduce((n, e) => n + e.dep, 0), share = r => r.length ? r[0].amt : 0, fixes = db.txs.filter(t => !t.del && t.mac === id).sort((p, q) => q.date.localeCompare(p.date));
  const info = [
    ...(a.own ? [['قيمتها يوم ' + dSt(a.date), fmtP(a.val)]] : [[a.k === 'd' ? 'عند' : 'البايع', `<a data-p="${esc(a.pid)}">${esc(seller(a))} ‹</a>`]]),
    ['المكان', PLACES[a.pl || 'n']], ...(a.k === 'd' || a.own ? [] : [['الحالة', status(x)]]),
    ...(exP ? [['التمن مع النقل والتركيب', fmtP(agreed(x) + exP)]] : []),
    ...(a.start ? [['نصيب الشهر من تمنها', fmtP(Math.round(a.base / Math.max(1, Math.round(a.life * 12))) + EX.reduce((n, e) => n + share(astDepRows(e.a)), 0)) + ` <small>على ${yrs(a.life)}</small>`], ['اتوزع لحد دلوقتي', fmtP(x.dep + exD) + ` <small>${mons(dep.length)}</small>`], ['قيمتها دلوقتي', fmtP(x.val + exP - exD)]] : []),
    ...(a.note ? [['ملاحظة', esc(a.note)]] : [])];
  pg.innerHTML = head('المكن والتوسعة', esc(a.name)) + (a.own ? '' : hero(agreed(x), x.paid, left(x), x.owe ? 'الباقي داخل في «عليا»' : left(x) && a.k !== 'd' ? 'الباقي مش محسوب في «عليا» لحد ما تستلم' : '')) +
    (dn ? `<div class="card asG" id="aiDnW"><h2>${x.paid > 0 ? 'باقي من ' + W : W} ${fmtP(dn)}: دفعته؟</h2><p class="hint">لحد ما تقول إنك دفعته، مش هينزل من الباقي ولا من الخزنة.</p><div class="asB" style="margin:0"><button class="btn gold" id="aiDnP" type="button">أيوه، دفعته</button><button class="btn line" id="aiDnM" type="button">سجلته قبل كده</button></div></div>` : '') +
    `<div class="asB">${a.own ? '' : '<button class="btn green" id="aiPay" type="button">💵 دفعة</button>'}${
      a.k === 'd' ? (x.paid > 0 ? '<button class="btn gold" id="aiBk" type="button">↩ رجعلي</button>' : '') : a.own ? '' : !x.got && (a.k === 'm' || a.price) ? `<button class="btn gold" id="aiGot" type="button">📦 ${a.k === 'f' ? 'خلص' : 'استلمتها'}</button>` : !a.start ? '<button class="btn gold" id="aiSt" type="button">⚙ اشتغلت</button>' : '<button class="btn line" id="aiSt" type="button">⚙ مدة العمر</button>'}
      <button class="btn line" id="aiEd" type="button">✎ تعديل</button></div>
    <div class="card asK">${info.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>` +
    box('الدفعات', fmtP(pays.reduce((n, e) => n + (e.dr || 0) - (e.cr || 0), 0)), pays.map(e => tr(`e="${esc(e.id)}"`, e.note || (e.kind === 'pay' ? 'رجعلك' : 'دفعة'), `${dSt(e.date)} · ${esc(srcOf(e))}`, fmtP((e.dr || 0) - (e.cr || 0)), '', e.kind === 'pay' ? 'neg' : '')).join(''), 'aiL') +
    box('نقل وتركيب (على التمن)', fmtP(exP), EX.map(e => e.pays.map(p => tr(`e="${esc(p.id)}"`, e.a.name, `${dSt(p.date)} · ${esc(srcOf(p))}${p.note ? ' · ' + esc(p.note) : ''}`, fmtP((p.dr || 0) - (p.cr || 0)))).join('')).join(''), 'aiX') +
    box('صيانة (مصروف)', fmtP(fixes.reduce((n, t) => n + t.amt, 0)), fixes.map(t => tr(`tx="${esc(t.id)}"`, t.note || 'صيانة', dSt(t.date), fmtP(t.amt))).join(''), 'aiF') +
    box(dn && I.length ? 'المقدم والأقساط' : 'الأقساط الجاية', fmtP(I.reduce((n, i) => n + i.amt, dn)), I.length ? (dn ? tr('', 'المقدم', 'لسه مدفعتوش', fmtP(dn)) : '') + I.slice(0, 24).map(i => tr('', dSt(i.date), i.date < t ? '<em class="late">متأخر</em>' : '', fmtP(i.amt))).join('') : '', 'aiI') +
    (a.own || a.k === 'd' ? '' : `<div class="asL"><button class="btn line sm" id="aiEx" type="button">+ نقل أو تركيب أو صيانة</button>${x.got && !a.start ? '<button class="btn line sm" id="aiUn" type="button">مستلمتهاش (رجّعها)</button>' : ''}</div>`);
  if ($1('#aiEx')) $1('#aiEx').onclick = () => extraForm(a.id);
  $$('#p-ast tr[data-tx]').forEach(el => el.onclick = () => txModal('exp', IDX.tx.get(el.dataset.tx)));
  $1('#asBack').onclick = () => go('ast');
  if ($1('#aiPay')) $1('#aiPay').onclick = () => payModal(P.get(a.pid), 'ppay', null, {ast: a.id});
  if ($1('#aiDnP')) {
    $1('#aiDnP').onclick = () => payDown(a, dn);
    $1('#aiDnM').onclick = () => move();
  }
  if ($1('#aiBk')) $1('#aiBk').onclick = () => depoBack([x]);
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
  modal(`<h3>دفعت ${a.k === 'd' ? 'التأمين' : 'المقدم'} ${fmtP(v)}؟<small class="mnm">${esc(a.name)}</small></h3><div class="stack">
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
  const L = astL().filter(a => !a.own && !a.on), A = astCalc();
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
  const sup = liveParties().filter(p => p.sec === 'sup' && p.id !== ASX).sort((p, q) => !!q.ast - !!p.ast || p.name.localeCompare(q.name, 'ar'));
  let k = a ? a.k : pre.k || 'm', pl = a ? a.pl || 'n' : 'n';
  const fixed = a && (x.pays.length || x.got);   // عليها حركات: البايع مبيتغيرش من هنا (الدفعة الواحدة بتتنقل من نافذتها)
  modal(`<h3>${isNew ? 'مكنة أو تجهيز جديد' : 'تعديل'}</h3>
    <div class="fld"><div class="seg s3" id="aiK">${Object.entries(AST_K).map(([v, n]) => `<button type="button" data-v="${v}" class="${v === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    <div class="fld"><label>الاسم</label><input class="inp" id="aiN" autocomplete="off" value="${esc(a ? a.name : pre.name || '')}" placeholder="مثلاً: مكنة خرطوم 1"></div>
    ${fixed ? `<div class="fld"><label>البايع</label><b>${esc(seller(a))}</b></div>` : `<div class="fld"><label>البايع أو لمين</label><select class="inp" id="aiP"><option value="">حساب جديد…</option>${sup.map(p => `<option value="${esc(p.id)}" ${p.id === pid0 ? 'selected' : ''}>${esc(p.name)}${p.ast ? '' : ' (من الموردين)'}</option>`).join('')}</select>
      <input class="inp" id="aiPN" autocomplete="off" placeholder="الاسم" value="${esc(pre.pn || '')}" style="margin-top:8px"></div>`}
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
  let k0 = !isNew || !!pre.k;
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
      db.asts.push(r); IDX.ast.set(r.id, r); saveDB(); closeModal(); go('ast/' + r.id); route(); if (inst || (k === 'd' && price)) askDown(r); return toast('اتضافت ✔');
    }
    log(a, `${AST_K[a.k]} ${a.name}`, a.price);
    const e = astEnt(a); if (e && (a.price !== price || a.name !== name) && e.id === 'e_as_' + a.id && !isLocked(e.date)) { (e.hist = e.hist || []).push(snapshot(e)); e.lines = [{name, unit: 'قطعة', qty: 1, price: price || docTotal(e)}]; applyAmounts(e); e.desc = docDesc(e); touch(e); }
    if (a.pid !== o.pid) stamp(o.pid);
    const ask = inst && JSON.stringify(inst) !== JSON.stringify(a.inst || null);
    Object.assign(a, o); touch(a); done('اتحفظ ✔'); if (ask) askDown(a);
  };
  if (!isNew) $('#aiDel').onclick = async () => {
    if (extras(a.id).length) return toast('عليها نقل أو تركيب. الغيه من صفحتها الأول.', 5000);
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
  const L = astL().filter(a => !a.own && !a.on), X = L.filter(a => a.k !== 'd');
  modal(`<h3>انقل ${fmtP(x.v)}</h3><p style="margin:0 0 8px"><b>${esc(x.n)}</b><br><small>${dSt(x.date)} · ${esc(x.s)}</small></p>
    <div class="fld"><label>كانت لإيه؟</label><select class="inp" id="mvA">${L.map(a => `<option value="${esc(a.id)}">${esc(a.name)} — ${esc(seller(a))}</option>`).join('')}${X.length ? `<optgroup label="نقل وتركيب (بيزوّد التمن، مش من الباقي للبايع)">${X.map(a => `<option value="x:${esc(a.id)}">نقل وتركيب ${esc(a.name)}</option>`).join('')}</optgroup>` : ''}</select></div>
    <div class="sync" id="mvI"><b>اللي هيحصل:</b><br>الخزنة: زي ما هي<br>${x.t ? `الربح (${MONTHS[+x.date.slice(5, 7) - 1]}): هيزيد ${fmtP(x.v)}<br>المكن في الجرد الشامل: هيزيد ${fmtP(x.v)}` : `الربح: زي ما هو<br>حساب «${esc(x.n)}»: الدفعة هتتشال منه، والمكن في الجرد الشامل هيزيد ${fmtP(x.v)}`}</div>
    <div class="mrow"><button class="btn gold" id="mvOk" type="button">انقلها</button><button class="btn line" id="mvX" type="button">رجوع</button></div>`);
  $('#mvX').onclick = closeModal;
  $('#mvOk').onclick = () => {
    const id = $('#mvA').value, ex = id.startsWith('x:'), a0 = IDX.ast.get(ex ? id.slice(2) : id); if (!a0) return;
    if (x.t && x.t.id.startsWith('t_mk_') && !mkDb().ops[x.t.id.slice(5)]) return moveTx(x.t, a0);   // بيقول السبب من غير ما يعمل سجل زيادة
    const a = ex ? newExtra(a0, 'نقل وتركيب', nowS()) : a0, link = e => { if (ex) a.xe = e.id; };
    if (x.t) { const e = moveTx(x.t, a); if (!e) return; link(e); const mk = e.id.startsWith('e_mk_'); done(mk ? 'اتنقلت ✔' : ''); if (mk) { flushSave(); mkSync(); } else toastUndo('اتنقلت للمكن ✔', () => { unmove(e, x.t); saveDB(); route(); toast('رجعت مصروف ✔'); }); }
    else { const e = x.e, old = {party: e.party, ast: e.ast}; (e.hist = e.hist || []).push(snapshot(e)); to(e, a.pid, a.id); link(e); done(''); toastUndo('اتنقلت للمكن ✔', () => { to(e, old.party, old.ast || ''); saveDB(); route(); toast('رجعت ✔'); }); }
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

return {page, move: moveTx, unmove, extra: extraForm, sums, moves, tab: k => { TAB = k; page(); }};
})();
