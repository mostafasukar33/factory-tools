'use strict';
const $=s=>document.querySelector(s);
const icons={
 plus:'M12 5v14M5 12h14', x:'M6 6l12 12M6 18L18 6',reset:'M3 5v6h6M3 11a9 9 0 1 1 2.5 7',
 left:'M15 6l-6 6 6 6',cash:'M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h16v12H5a2 2 0 0 1-2-2V6M21 12h-5a2 2 0 0 0 0 4h5',
 shop:'M3 21V8l9-5 9 5v13H3Zm4 0V11h10v10M7 14h10M7 17h10',
 machine:'M3 21V4h4l1 9 6-4v4l7-4v12H3ZM7 17h1m3 0h1m3 0h1',
 tool:'M21 7a6 6 0 0 1-8 7L6 21a2.15 2.15 0 0 1-3-3l7-7a6 6 0 0 1 7-8l-4 4 4 4Z',
 file:'M6 2h8l5 5v15H5V2Zm7 0v6h6M9 12h6m-6 4h5',
 shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8 11l3 3 5-5',
 bolt:'M14 2 4 14h7l-1 8 10-12h-7Z',
 time:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
 team:'M15 21v-2q0-4-6-4t-6 4v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 4a4 4 0 0 1 0 7m1 4q4 0 4 5',
 chart:'M3 3v18h18M8 16V9m5 7V5m5 11v-4',calendar:'M4 5h16v16H4ZM8 3v4m8-4v4M4 10h16M9 15h1m4 0h1',
 check:'M4 12l5 5L20 6', back:'M3 10h12a5 5 0 0 1 0 10H9M9 4l-6 6 6 6'
};
const icon=(i,n=19)=>`<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[i]}"/></svg>`;
document.querySelectorAll('[data-i]').forEach(e=>e.outerHTML=icon(e.dataset.i,21));
const tile=(i,c='',big=false)=>`<span class="icon ${c} ${big?'big':''}">${icon(i,big?30:22)}</span>`;
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=n=>Math.round(n).toLocaleString('en-US');
const money=n=>`<bdi>${fmt(n)}</bdi> ج.م`;
const act=(op,title,cls='solid',i='')=>`<button type="button" data-do="${op}" class="${cls}">${i?icon(i,17):''}${title}</button>`;
const total=(name,v)=>`<div class="tot"><span>${name}</span><b>${v}</b></div>`;
const sum=rows=>rows.reduce((a,b)=>a+b.amount,0);
const months='يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر'.split(' ');
const month=n=>months[new Date(base.getFullYear(),base.getMonth()+n,1).getMonth()];
const year=n=>new Date(base.getFullYear(),base.getMonth()+n,1).getFullYear();
const shortDate=(n,d)=>d+' '+month(n)+' '+year(n);
const key='flash-demo-v3';
function sample(){
 const d=new Date(),dt=(m,day)=>new Date(d.getFullYear(),d.getMonth()+m,day).getTime();
 return {base:d.getTime(),rent:10000,owner:'أحمد منصور',assets:[
 {name:'ماكينة سحب ١',price:750000,kind:1,seller:'المتحدة للماكينات'},
 {name:'ماكينة لف ٢',price:480000,kind:1,seller:'النور للصناعة'},
 {name:'تجهيز كهرباء المخزن',price:270000,kind:2,seller:'الصفوة للكهرباء'}],
 rows:[
 {t:'capital',amount:100000,asset:0,desc:'دفعة ماكينة سحب ١',date:dt(-1,28)},
 {t:'expense',amount:4500,desc:'فاتورة كهرباء المخزن',i:'bolt',date:dt(-1,25)},
 {t:'capital',amount:150000,asset:2,desc:'تجهيز كهرباء المخزن',date:dt(-1,20)},
 {t:'expense',amount:15500,desc:'مرتبات العمال',i:'team',date:dt(-1,15)},
 {t:'rent',amount:10000,m:-1,desc:'إيجار المخزن',date:dt(-1,1)},
 {t:'capital',amount:300000,asset:1,desc:'دفعة ماكينة لف ٢',date:dt(-2,15)},
 {t:'capital',amount:350000,asset:0,desc:'مقدم ماكينة سحب ١',date:dt(-2,10)},
 {t:'rent',amount:10000,m:-2,desc:'إيجار المخزن',date:dt(-2,1)},
 {t:'deposit',amount:30000,desc:'تأمين المخزن',date:dt(-2,1)}]};
}
let db,tab=0,base,temporary=false;
try{db=JSON.parse(localStorage.getItem(key))}catch{temporary=true}
if(!db)db=sample();
const types=['المخزن والإيجار','المكن','التجهيزات','مصاريف التشغيل'],pics=['shop','machine','tool','cash'];
const ledger=t=>db.rows.filter(r=>r.t===t);
const deposit=()=>sum(ledger('deposit')),extras=id=>db.rows.filter(r=>r.asset===id&&r.t==='extra');
const cost=id=>db.assets[id].price+sum(extras(id)),paid=id=>sum(db.rows.filter(r=>r.asset===id&&['capital','extra'].includes(r.t)));
const due=id=>cost(id)-paid(id);
const stats=()=>({cap:sum(ledger('capital'))+sum(ledger('extra')),exp:sum(ledger('expense'))+sum(ledger('rent')),dep:deposit(),net:sum(db.rows),due:db.assets.reduce((s,a,id)=>s+due(id),0)});
const paidMonth=m=>ledger('rent').find(r=>r.m===m);
const badge=(s,ok=false)=>`<span class="tag ${ok?'green':''}">${s}</span>`;
function lines(list){
 return list.map(r=>{
  const [i,c]=({capital:db.assets[r.asset]?.kind===2?['tool','lilac']:['machine','blue'],extra:['tool','lilac'],rent:['shop',''],deposit:['shield',''],expense:[r.i||'cash',r.i==='team'?'gray':'amber']})[r.t];
  const d=new Date(r.date);
  return `<div class="line">${tile(i,c)}<div>${esc(r.desc)}<small>${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}</small></div><strong class="${r.amount<0?'plus':''}"><bdi>${r.amount<0?'+':'−'}${fmt(Math.abs(r.amount))}</bdi> ج.م</strong></div>`;
 }).join('');
}
function render(){
 base=new Date(db.base);
 const s=stats();
 $('#numbers').innerHTML=`<div class="mainlabel">صافي المدفوع للتوسعة ${act('report',icon('left',17),'report')}</div>
 <div class="money"><bdi>${fmt(s.net)}</bdi><small>ج.م</small></div>
 <div class="stats">${[['المكن والتجهيزات',s.cap],['مصاريف التشغيل',s.exp],['رصيد التأمين',s.dep]].map(([name,n])=>`<div><p>${name}</p><strong>${money(n)}</strong></div>`).join('')}</div>`;
 $('.report').setAttribute('aria-label','تقرير التوسعة');
 $('#tabs').innerHTML=types.map((label,id)=>`<button data-do="tab:${id}" aria-pressed="${tab===id}" class="${tab===id?'active':''}">${icon(pics[id],20)}${label}</button>`).join('');
 $('#recent').innerHTML=lines(db.rows.slice(0,5));
 $('#panel').innerHTML=tab===0?warehouse():tab===3?expenses():machines();
 $('#foot').innerHTML=act('report','تقرير التوسعة والباقي عليك','link','chart')+'<p>'+(temporary?'التجربة مؤقتة لحد ما تقفل الصفحة':'التجربة محفوظة على الجهاز ده بس')+' · منفصلة عن حسابات المصنع</p>';
}
function warehouse(){
 const p=paidMonth(0),dep=deposit(),ret=-sum(ledger('deposit').filter(r=>r.amount<0));
 return `<div class="subhead"><div class="right">${tile('shop','',true)}<div><h2>مخزن العبور</h2><p class="muted">المالك · ${esc(db.owner)}</p></div></div>${act('contract','بيانات العقد','link','file')}</div>
 <div class="item"><div class="row" style="margin:0;align-items:center"><div class="pair">${icon('calendar')}<h3>إيجار ${month(0)} ${year(0)}</h3></div>${badge(p?'مدفوع':'مطلوب الدفع',!!p)}</div>
 <div class="row"><div><div class="price">${money(p?p.amount:db.rent)}</div><p class="description">${p?'الدفعة الجاية أول '+month(1):'ميعاد الدفع أول كل شهر'}</p></div>
 ${p?act('contract','سجل الإيجار','outline','check'):act('rent','ادفع إيجار الشهر','solid','cash')}</div></div>
 <div class="item"><div class="row" style="margin:0;align-items:center"><div class="pair">${icon('shield')}<h3>تأمين المخزن</h3></div>${badge(dep?'عند المالك':'رجع بالكامل',true)}</div>
 <div class="row"><div><div class="price">${money(dep)}</div><p class="description">${ret?'استردّيت '+fmt(ret)+' ج.م':'فلوس هترجعلك في آخر العقد'}</p></div>
 ${dep?act('return','استرداد تأمين','outline','back'):act('deposit','دفع تأمين جديد','outline','plus')}</div></div>`;
}
function machines(){
 return `<div class="subhead"><h2>${types[tab]}</h2>${act('new:'+tab,tab===1?'إضافة ماكينة':'إضافة تجهيز','link','plus')}</div>`+
 db.assets.map((a,id)=>a.kind===tab?`<div class="block"><div class="subhead"><div class="right">${tile(pics[tab],tab===1?'blue':'lilac')}<div><h3>${esc(a.name)}</h3><small>${esc(a.seller)}</small></div></div>${act('detail:'+id,'التفاصيل','link','left')}</div>
 ${total('المدفوع',money(paid(id)))}${total('الباقي عليك',money(due(id)))}
 <div class="buttons">${due(id)?act('pay:'+id,'سجّل دفعة'):''}${act('extra:'+id,'إضافة تكلفة','outline','plus')}</div></div>`:'').join('');
}
function expenses(){
 return `<div class="subhead"><h2>مصاريف التشغيل</h2>${act('expense','سجّل مصروف','link','plus')}</div>`+total('إجمالي المصاريف',money(stats().exp))+lines(db.rows.filter(r=>['rent','expense'].includes(r.t)));
}
const modal=$('#modal');
function show(title,html){
 modal.innerHTML=`<div class="barTitle"><h2 id="title">${title}</h2><button aria-label="إغلاق" data-do="close">${icon('x')}</button></div>${html}`;
 if(!modal.open)modal.showModal();
 modal.scrollTop=0;
}
let timer;
function finish(message){
 try{localStorage.setItem(key,JSON.stringify(db))}catch{temporary=true}
 modal.close();render();clearTimeout(timer);$('#toast').textContent=message;$('#toast').className='show';timer=setTimeout(()=>$('#toast').className='',3100);
}
function form(title,html,submit,save){
 show(title,`<form>${html}<p id="error" role="alert"></p><div class="buttons"><button type="submit" class="solid">${submit}</button>${act('close','إلغاء','ghost')}</div></form>`);
 $('form').onsubmit=e=>{
 e.preventDefault();
 const f=Object.fromEntries(new FormData(e.target));
 const toNumber=s=>Number(s.replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632).replace(/[,٬ ]/g,''));
 if(f.amount!=null){f.amount=toNumber(f.amount);if(!Number.isSafeInteger(f.amount)||f.amount<1||f.amount>999999999)return $('#error').textContent='اكتب مبلغ صحيح بالجنيه من ١ إلى ٩٩٩٬٩٩٩٬٩٩٩'}
 const error=save(f);if(error)$('#error').textContent=error;
 };
}
const input=(label,name,placeholder='',val='')=>`<label>${label}<input name="${name}" placeholder="${placeholder}" value="${val}" maxlength="50" required pattern=".*\\S.*" ${name==='amount'?'inputmode="numeric"':''}></label>`;
const amount=(v='',t='المبلغ بالجنيه')=>input(t,'amount','0',v);
const note=s=>`<p class="note">${s}</p>`;
function record(r,msg){db.rows.unshift({...r,date:Date.now()});finish(msg)}
function menu(options){
 return options.map(([op,label,i])=>act(op,`<span class="pair">${tile(i)}${label}</span>${icon('left')}`,'menu')).join('');
}
function action(op){
 const [cmd,arg]=op.split(':'),id=Number(arg),a=db.assets[id],dep=deposit(),s=stats();
 switch(cmd){
 case 'close':return modal.close();
 case 'tab':tab=id;return render();
 case 'reset':return form('إعادة التجربة','<p>هنرجّع الأرقام التجريبية زي ما كانت ونشيل الحركات اللي جرّبتها هنا بس.</p>','إعادة التجربة',()=>{db=sample();tab=0;finish('رجّعنا بيانات المثال')});
 case 'all':return show('كل الحركات',total('صافي المدفوع',money(s.net))+lines(db.rows));
 case 'report':return show('تقرير التوسعة',total('تكلفة المكن والتجهيزات',money(s.cap+s.due))+total('المدفوع منها',money(s.cap))+total('الباقي عليك',money(s.due))+total('مصاريف التشغيل',money(s.exp))+total('التأمين عند المالك',money(s.dep))+note('صافي اللي خرج من الخزنة '+money(s.net)+' بعد خصم أي تأمين رجعلك.')+ '<div class="buttons">'+act('all','كل الحركات')+'</div>');
 case 'add':return show('تسجيل حركة',menu([['rent',paidMonth(0)?'إيجار الشهر مدفوع ✓':'دفع إيجار الشهر','calendar'],['deposit','دفع تأمين للمخزن','shield'],...(dep?[['return','استرداد تأمين','back']]:[]),['new:1','شراء ماكينة','machine'],['new:2','تجهيز جديد','tool'],['choose','دفعة أو مصاريف على المكن والتجهيزات','cash'],['expense','مصروف تشغيل','bolt']]));
 case 'choose':return show('اختار الماكينة أو التجهيز',menu(db.assets.map((x,i)=>['detail:'+i,esc(x.name),pics[x.kind]])));
 case 'contract':return show('عقد مخزن العبور',total('المالك',esc(db.owner))+total('تليفون المالك','<bdi>010 0000 0000</bdi>')+total('بداية العقد',shortDate(-2,1))+total('نهاية العقد',shortDate(9,new Date(base.getFullYear(),base.getMonth()+10,0).getDate()))+total('الإيجار الشهري',money(db.rent))+total('الزيادة عند التجديد','5%')+'<h3>سجل الإيجار</h3>'+[-2,-1,0].map(m=>total(month(m)+' '+year(m),paidMonth(m)?badge('مدفوع',true):act('rent','ادفع الإيجار','link'))).join('')+'<h3>حركات التأمين</h3>'+lines(ledger('deposit'))+'<div class="buttons">'+act('deposit','دفع تأمين','outline')+(dep?act('return','استرداد تأمين'):'')+'</div>');
 case 'rent':
 if(paidMonth(0))return show('إيجار الشهر مدفوع',note('إيجار '+month(0)+' متسجّل بالفعل. مش هنخصمه تاني.')+'<div class="buttons">'+act('contract','سجل الإيجار')+'</div>');
 return form('دفع إيجار '+month(0),total('المكان','مخزن العبور')+total('المالك',esc(db.owner))+total('قيمة الإيجار',money(db.rent))+note('الخزنة والربح هيقلّوا بقيمة الإيجار. هيتسجّل تلقائي في مصاريف المكان الجديد.'),'تأكيد الدفع',()=>{if(paidMonth(0))return 'الإيجار مدفوع بالفعل';record({t:'rent',m:0,amount:db.rent,desc:'إيجار '+month(0)+' · مخزن العبور'},'اتسجّل الإيجار في مصاريف المكان الجديد')});
 case 'return':case 'deposit':{
 const back=cmd==='return';
 return form(back?'استرداد تأمين':'دفع تأمين للمخزن',total('عند المالك دلوقتي',money(dep))+amount(back?dep:'',back?'رجعلك كام؟ بالجنيه':'هتدفع كام؟ بالجنيه')+note(back?'ينفع تسترد جزء أو المبلغ كله. الفلوس هترجع للخزنة والربح زي ما هو.':'التأمين المسترد بيقلّل الخزنة بس. مبيتحسبش مصروف.'),back?'تأكيد الاسترداد':'تأكيد الدفع',f=>{
 if(back&&f.amount>deposit())return 'المبلغ أكبر من التأمين اللي عند المالك';
 record({t:'deposit',amount:(back?-1:1)*f.amount,desc:back?'استرداد تأمين المخزن':'دفع تأمين المخزن'},back?'رجع للخزنة '+fmt(f.amount)+' ج.م':'اتسجّل التأمين عند المالك');
 });}
 case 'expense':return form('مصروف تشغيل',input('المصروف ده إيه؟','desc','مثلاً كهرباء المخزن')+amount()+note('المصروف هيتسجّل على المكان الجديد وينزل من الخزنة والربح.'),'حفظ المصروف',f=>record({t:'expense',...f},'اتسجّل المصروف'));
 case 'new':return form(id===1?'شراء ماكينة':'تجهيز جديد',input('الاسم','name',id===1?'مثلاً ماكينة خرطوم':'مثلاً تجهيز الأرضيات')+input('اسم المورد','seller')+amount('','السعر المتفق عليه بالجنيه')+note('بعد الإضافة دوس «سجّل دفعة» لما تدفع فعلاً. تسجيل الاتفاق لوحده مش بيخصم من الخزنة.'),'إضافة',f=>{db.assets.unshift({name:f.name,seller:f.seller,kind:id,price:f.amount});db.rows.forEach(r=>{if(r.asset!=null)r.asset++});tab=id;finish('اتسجّل الاتفاق');action('detail:0')});
 case 'detail':return show(esc(a.name),total('المورد',esc(a.seller))+total('السعر المتفق عليه',money(a.price))+total('نقل وتركيب وتجهيز',money(sum(extras(id))))+total('إجمالي التكلفة',money(cost(id)))+total('الباقي للمورد',money(due(id)))+total('صيانة بعد التشغيل',money(sum(db.rows.filter(r=>r.asset===id&&r.t==='expense'))))+'<div class="buttons">'+(due(id)?act('pay:'+id,'سجّل دفعة'):'')+act('extra:'+id,'إضافة تكلفة','outline')+'</div><h3>الحركات</h3>'+(lines(db.rows.filter(r=>r.asset===id))||'<p class="muted">لسه مفيش دفعات</p>'));
 case 'pay':return form('دفعة للمورد',total('عن',esc(a.name))+total('باقي عليك',money(due(id)))+amount()+note('الدفعة هتقلّل الخزنة والباقي للمورد. الربح زي ما هو.'),'تأكيد الدفع',f=>{
 if(f.amount>due(id))return 'الدفعة أكبر من الباقي للمورد';
 tab=a.kind;record({t:'capital',amount:f.amount,asset:id,desc:'دفعة '+a.name},'اتسجّلت الدفعة')});
 case 'extra':return form('إضافة تكلفة',total('على',esc(a.name))+'<label>نوع التكلفة<select name="kind"><option>نقل</option><option>تركيب</option><option>تجهيز قبل التشغيل</option><option>صيانة بعد التشغيل</option></select></label>'+amount()+note('النقل والتركيب قبل التشغيل بيزوّدوا التكلفة. الصيانة بعد التشغيل بتتحسب مصروف تشغيل.'),'حفظ المدفوع',f=>{tab=a.kind;record({t:f.kind.startsWith('صيانة')?'expense':'extra',asset:id,amount:f.amount,desc:f.kind+' · '+a.name},'اتسجّلت التكلفة');action('detail:'+id)});
 }
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-do]');if(b)action(b.dataset.do)});
render();
