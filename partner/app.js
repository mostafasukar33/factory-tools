/* برنامج الشريك (صفحة لوحدها، مفصولة عن الحسابات): بيقرا الملخص المتشفر من صندوقه ويفكه على الموبايل ويرسمه.
   الكلام هنا عربي رسمي (للشريك)، والأرقام كلها بالقرش زي الحسابات. بيتحدث كل دقيقة لو الصفحة مفتوحة، ومفيش نسخة أوفلاين (علشان الإيقاف يقفل الرابط). */
import {channel, request, random, url64, lookupOf, unwrap} from './wire.js';
const el = selector => document.querySelector(selector);
const esc = s => String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const money = n => '<bdi class="'+(n<0?'negative':'')+'">'+(n/100).toLocaleString('en-US',{minimumFractionDigits:2})+'</bdi>';
const day = s => '<bdi dir="ltr">'+esc(s.split('-').reverse().join('/'))+'</bdi>';
const row = (title,n,css='') => '<div class="row '+css+'"><span>'+title+'</span>'+money(n)+'</div>';
const card = (title,html) => '<section><h2>'+title+'</h2>'+(html||'<small>لا توجد حركات حتى الآن</small>')+'</section>';
const detail = (title,n,html) => '<details><summary><span>'+title+'</span>'+money(n)+'</summary><article>'+html+'</article></details>';
const labels = {cap:'تمويل',draw:'سحب',exp:'نصيبك من مصروف',adj:'نصيبك من تسوية',old:'أرباح قبل الشراكة',open:'رصيد التحويل من المساهمة'};
function invoice(x) {
  const state = x.returned?'مرتجع':x.due==null?'فاتورة':x.due===0?'مسدّدة':x.due<x.sale?'جزئية':'غير مسدّدة';
  const age = Math.max(0,Math.floor((Date.now()-Date.parse(x.date))/86400000));
  const items = x.lines.map(l=>'<h3>'+esc(l.name)+' · '+esc(l.qty)+' '+esc(l.unit)+'</h3>'+row('بيع',l.sale)+row('تكلفة',l.cost)).join('');
  return detail(esc(x.customer)+' <mark>'+state+'</mark><small>'+day(x.date)+(x.due>0?' · منذ '+age+' يومًا':'')+'</small>',x.sale,
    // سطور الصفر متتكتبش، و«البيع بعد الخصم» بس لو فيه خصم فعلاً (غير كده نفس رقم البيع)
    items+(!x.lines.length?row('البيع',x.sale):x.lines.reduce((n,l)=>n+l.sale,0)!==x.sale?row('البيع بعد الخصم',x.sale):'')+row('الخامة',x.material)+row('المصنعية',x.production)+
    (x.goods?row('بضاعة جاهزة',x.goods):'')+(x.freight?row('النقل',x.freight):'')+row('صافي الربح',x.profit)+row('حصتك',x.share,'accent')+
    (x.due==null?'':row('المسدّد والمرتجع',x.sale-x.due)+row('المتبقي',x.due)));
}
function customer(c) {
  return '<h3>'+esc(c.name)+'</h3>'+row('الرصيد السابق',c.old)+row('المتبقي من السابق',c.oldLeft)+row('الرصيد الحالي',c.balance,'accent')+
    [...c.payments].reverse().map(p=>detail((p.bounced?'شيك مرتجع':'دفعة')+' '+day(p.date),p.amount,
      (p.bounced?'عكس قيمة الشيك':'')+(p.reversed?row('قيمة مرتجعة',p.reversed):'')+(p.old?row('سداد الرصيد السابق',p.old):'')+
      p.applied.map(i=>row('فاتورة '+day(i.date),i.amount)).join('')+(p.advance?row('دفعة مقدّمة',p.advance):''))).join('');
}
function render(s) {
  const metric = (t,v)=>'<div><span>'+t+'</span>'+money(v)+'</div>';
  const sum = k => s.invoices.reduce((n,x)=>n+x[k],0);
  const months = new Map();
  function add(date,profit,cash) {
    const m=date.slice(0,7);
    const n=months.get(m)||{profit:0,cash:0};
    n.profit+=profit; n.cash+=cash; months.set(m,n);
  }
  for(const x of s.invoices) add(x.date,x.share,0);
  for(const m of s.movements) {
    const cash=m.kind==='draw'||m.kind==='cap';
    add(m.date,cash?0:m.amount,cash?m.amount:0);
  }
  const statement=[...months.keys()].sort().reverse().map(m=>{
    const n=months.get(m);
    return detail('<bdi>'+esc(m)+'</bdi><small>صافي الحركة</small>',n.profit+n.cash,
      row('الأرباح بعد المصروفات والتسويات',n.profit)+row('صافي التمويل والسحب',n.cash));
  }).join('');
  const moves = s.movements.map(m=>row(labels[m.kind]+'<small>'+day(m.date)+'</small>',m.amount)).join('');
  el('main').innerHTML='<div class="hero"><h1>'+esc(s.name)+'</h1><small>إجمالي رصيدك بالجنيه المصري</small><div class="big">'+money(s.balance)+'</div>ج.م'+
    '<div class="split">'+metric('التمويل الحالي',s.fund)+metric('الأرباح المتبقية',s.profits)+metric('إجمالي المسحوبات',s.drawn)+metric('مستحقات لدى العملاء',s.debt)+'</div></div>'+
    '<div class="grid"><div>'+card('نسبة تمويلك',s.fundingRate==null?'لا توجد مديونية قائمة':
      '<bdi>'+s.fundingRate/100+'%</bdi><meter min="0" max="10000" value="'+Number(s.fundingRate)+'"></meter>'+row('من تمويلك',s.financed)+row('من المصنع',s.factory))+
    card('كيف حُسبت أرباحك؟',row('صافي المبيعات',sum('sale'))+row('الخامة والمصنعية والبضاعة',sum('material')+sum('production')+sum('goods'))+
      (sum('freight')?row('النقل',sum('freight')):'')+row('ربح الفواتير',sum('profit'))+row('حصتك من الفواتير',sum('share'),'accent')+
      '<small>نسبة الربح الحالية '+s.profitRate/100+'% • المصروفات والتسويات ضمن حركات الحساب.</small>')+
    card('حركات الحساب',moves)+card('الكشف الشهري',statement)+'</div><div>'+card('الفواتير والمرتجعات · '+s.invoices.length,[...s.invoices].reverse().map(invoice).join(''))+
    card('حسابات العملاء والدفعات',s.customers.map(customer).join(''))+'</div></div>';
  el('footer').hidden=false;
}

const storage='partner-v1';
const code=location.hash ? location.hash.slice(1) : localStorage.getItem(storage)||'';
const [box,secret]=code.split('.');
const info = t=>el('#info').textContent=t;
let wire, tag, busy=false, updated, signedOut=false;
addEventListener('hashchange',()=>location.reload());
function clear() {
  el('main').replaceChildren(); el('footer').hidden=true;
  if(localStorage.getItem(storage)===code) localStorage.removeItem(storage);
  tag=null;
}
/* شاشة الرقم السري: الرابط واحد لكل الشركاء (app.flashoneg.com/partner)، والشريك بيكتب رقمه مرة واحدة والموبايل بيفتكره */
function ask(note) {
  el('footer').hidden=true;
  el('main').innerHTML='<form class="pin" id="pinForm"><h1>كشف حساب الشراكة</h1><label for="pinIn">اكتب الرقم السري الذي وصلك من المصنع</label>'+
    '<input id="pinIn" inputmode="numeric" autocomplete="one-time-code" maxlength="6" dir="ltr" placeholder="••••••">'+
    '<button id="pinGo">دخول</button><p id="pinMsg" role="alert">'+esc(note||'')+'</p></form>';
  info('');
  const input=el('#pinIn'), msg=t=>el('#pinMsg').textContent=t;
  input.oninput=()=>{input.value=input.value.replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g,'').slice(0,6);};
  el('#pinForm').onsubmit=async e=>{
    e.preventDefault();
    const pin=input.value;
    if(!/^\d{6}$/.test(pin)) return msg('الرقم السري ٦ أرقام.');
    el('#pinGo').disabled=true; msg('جارٍ التحقق…');
    try {
      const j=await request({op:'find',lookup:await lookupOf(pin)});
      localStorage.setItem(storage,j.box+'.'+await unwrap(pin,j.salt,j.wrapped));
      location.reload();
    } catch(err) {
      msg(err.message==='nopin'?'الرقم غير صحيح. تأكد منه وحاول مرة أخرى.':err.message==='wait'?'محاولات خاطئة كثيرة. حاول مرة أخرى بعد ساعة.':'تعذّر الاتصال. حاول مرة أخرى.');
      el('#pinGo').disabled=false;
    }
  };
  input.focus();
}
async function refresh() {
  if (busy || signedOut || el('#pinForm')) return;   // الشريك بيكتب الرقم: متلمسش الشاشة
  if (!/^[\w-]{43}\.[\w-]{43}$/.test(code)) { if(!el('#pinForm')) ask(); return; }
  busy=true;
  try {
    wire ||= await channel(box,secret);
    const j = await request({op:'read',box,tag});
    if (j.data) {
      const statement = await wire.open(j.data);
      if (signedOut) return;
      render(statement);
      tag=j.tag; updated=new Date(j.updated).toLocaleString('ar-EG');
      localStorage.setItem(storage,code);
      history.replaceState(null,'',location.pathname);
    }
    info('آخر تحديث • '+updated);
  } catch(e) {
    if(e.message==='gone'||e.name==='OperationError') {clear();ask('تم تغيير الرقم السري أو إيقاف الكشف. اكتب الرقم الجديد الذي وصلك من المصنع.');}
    else info('تعذّر الاتصال. '+(tag?'آخر تحديث • '+updated:'يرجى إعادة المحاولة.'));
  } finally {busy=false;}
}
el('#refresh').onclick=refresh;
addEventListener('storage',e=>{
  if (e.key===storage && e.oldValue===code && e.newValue!==code) {
    signedOut=true;
    clear();
    info('انتهت الجلسة على هذا الجهاز.');
  }
});
el('#forget').onclick=async()=>{
  signedOut=true;
  clear();
  history.replaceState(null,'',location.pathname);
  try {const r=await navigator.serviceWorker.getRegistration(); if(r?.scope===new URL('./',location.href).href) await (await r.pushManager.getSubscription())?.unsubscribe();} catch {}
  location.reload();
};
let closed=[];
addEventListener('beforeprint',()=>{closed=[...document.querySelectorAll('details:not([open])')];closed.forEach(d=>d.open=true);});
addEventListener('afterprint',()=>closed.forEach(d=>d.open=false));
el('#pdf').onclick=()=>print();
el('#push').onclick=async()=>{
  const notice=el('#notice');
  try {
    if (!('PushManager' in window)||!('Notification' in window)) throw Error();
    if(await Notification.requestPermission()!=='granted') return notice.textContent='يُرجى السماح بالإشعارات في إعدادات المتصفح.';
    const r=await navigator.serviceWorker.ready;
    if(r.scope!==new URL('./',location.href).href) throw Error();
    const old=await r.pushManager.getSubscription();
    if(old) await old.unsubscribe();
    const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    const k=await crypto.subtle.exportKey('jwk',pair.privateKey);
    const applicationServerKey=await crypto.subtle.exportKey('raw',pair.publicKey);
    const sub=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
    const device=localStorage.getItem('partner-device')||url64(random());
    localStorage.setItem('partner-device',device);
    await request({op:'subscribe',box,device,data:await wire.seal({s:sub.toJSON(),k},'device')});
    notice.textContent='تم تفعيل الإشعارات على هذا الجهاز.';
  } catch {notice.textContent='تعذّر التفعيل. على آيفون أضف الصفحة إلى الشاشة الرئيسية ثم افتحها منها.';}
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
refresh();
addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
setInterval(()=>{if(!document.hidden)refresh();},60000);
