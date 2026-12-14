'use strict';
// Derived UI only. Start with the last completed count, never write a forecast into a stocktake.
const Overview = (() => {
  const F=Factory;
  const button=(key,label,cls='')=>'<button type="button" class="'+cls+'" data-fx="'+key+'">'+label+'</button>';
  const money=v=>Number.isFinite(v)?fmtP(v):'—';
  const kg=v=>Number.isFinite(v)?fmtQ(v)+' كجم':'—';
  const pct=(v,total)=> total>0?Math.round(v/total*100)+'٪':'—';
  const row=(label,v,cls='')=>'<div class="fxRow '+cls+'"><span>'+label+'</span><b>'+v+'</b></div>';
  const tile=(id,label,value,cls='')=>button(id,'<span>'+label+'</span><b>'+value+'</b>','fxTile '+cls);
  const note=s=>'<p class="fxNote">'+s+'</p>';
  const section=(title,html)=>'<section class="fxPanel"><h3>'+title+'</h3>'+html+'</section>';
  const sum=(list,fn)=>list.reduce((n,x)=>n+fn(x),0);
  const keys={flow:'حركة الفترة',stock:'ميزان المصنع',raw:'الخامات والموردين',cost:'تكلفة الكيلو',truck:'النقل والعربية',margin:'مكسب الأصناف',clients:'السوق والمواقع',quote:'تسعير طلبية',trend:'تطور التكلفة',capital:'رأس المال والتحصيل',point:'نقطة التعادل',missing:'حركات للمراجعة',config:'بنود التكلفة'};
  const links=()=>'<div class="fxLinks">'+Object.entries(keys).map(([id,label])=>button(id,label+' ‹')).join('')+'</div>';
  let mode='today',start='',end='',period='60',version=0;
  function read(from,to,deep=false) {
    const docs=[],txs=[],closed=new Set(),wages=[],manual=icAll();
    const cb=deep?costBook():null;
    for(const e of db.entries) {
      if(e.del||e.date>to||!['inv','rinv','pur','rpur','pay','ppay'].includes(e.kind))continue;
      const p=P.get(e.party);
      if(!p||p.noTot)continue;
      if(e.date<from && !(e.kind==='inv'&&e.lines?.some(l=>l.price>=500000&&+l.qty===1))) continue;
      const [lines,discounts]=docShares(e);
      docs.push({date:e.date,side:p.sec,party:p.id,who:p.name,kind:e.kind,blank:e.mkNL,value:Math.abs((e.dr||0)-(e.cr||0)),lines:lines.map((l,i)=>{
        const history=manual[icKey(l.name,l.unit)]?.r;
        const weight=history?.filter(h=>h[0]<=e.date).at(-1)?.[1];
        const match=cb&&p.sec!=='sup'&&!F.product(l,p.sec)&&cb(l.name,l.unit,e.date,l.price);
        return {name:l.name,unit:l.unit,qty:l.qty,price:l.price,value:lineTot(l)-discounts[i],manual:weight/1000,trade:match?.src==='p'?Math.round(match.c*l.qty):null};
      })});
    }
    for(const x of db.txs) {
      if(x.del||x.date>to||!(kwExp(x)||x.type==='inc'&&x.cat==='c_inc1'))continue;
      txs.push({date:x.date,cat:x.cat,catName:cName(x.cat),note:x.note,amt:x.amt,week:x.hs});
    }
    if(db.pay && payCreds()?.u===db.pay.u) for(const r of Object.values(db.pay.recs||{})) {
      if(r.k!=='lk'||r.del||!r.earned)continue;
      closed.add(r.thu);wages.push(...Object.entries(r.earned));
    }
    return {docs,txs,closed,wages,labels:F.carriers(txs),overrides:getSet('fxCats',{})};
  }
  function count(t){return matCnts().filter(c=>c[0]<=t).at(-1)}
  function stock(data,t) {
    const c=count(t);
    return F.analyze(data,c?addDays(c[0],1):'1900-01-01',t,{start:c?.[1]});
  }
  function span(t,kind) {
    const m=t.slice(0,7)+'-01';
    if(kind==='month')return [m,t];
    if(kind==="week")return [addDays(t,-((dowOf(t)+1)%7)),t];
    if(kind==='custom'&&start&&end)return [start,end];
    return [addDays(t,1-Number(kind==='today'?1:kind)),t];
  }
  const details=(list,title='الحركات')=>{
    if(!list.length)return note('مفيش حركات للفترة دي');
    return '<details><summary>'+title+' ('+list.length+')</summary>'+list.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(x=>
      row(esc(x.name||'')+'<small>'+esc(x.who||'')+' · '+dispDate(x.date)+(x.why?' · '+esc(x.why):'')+'</small>',money(x.value)+(x.kg?'<small>'+kg(x.kg)+'</small>':''))).join('')+'</details>';
  };
  function stockInfo(r) {
    const s=r.sums,c=count(r.to),days=dayNo(r.to)-dayNo(r.from)+1;
    const rate=days>0?(s.out||0)/days:0;
    return (c?row('بداية بعد جرد '+dispDate(c[0]),kg(c[1])):note('مفيش عدّ بالكيلو قبل التاريخ ده'))+
      row('صافي الخام الوارد',kg(s.incoming||0))+row('خرج للسوق',kg(s.mktOut||0))+row('خرج للمواقع',kg(s.siteOut||0))+row('خرج للموردين',kg(s.supOut||0))+
      row('من الخارج · بقواعد تقديرية',kg(s.estimated||0))+row('قبل الحركات الناقصة والفاقد',kg(r.residual))+
      row('قيمة مبيعات بلا وزن',money(s.unknown||0))+row('متوسط بيع الكيلو المحسوب',money(r.proxy))+
      row('المتبقي في السيناريو',kg(r.scenario))+note('بافتراض إن كل المبالغ الناقصة خراطيم بنفس متوسط البيع. ممكن تشمل تجارة أو تحصيل قديم. قبل أي فاقد نهائي ومن غير خصم الهالك اللي بيتطحن.')+
      row('قيمة بمعدل شراء الخام فقط',r.scenario>=0&&r.scenario!==null&&s.incoming>0?money(r.scenario*((s.pureCost||0)+(s.recycleCost||0))/s.incoming):'—')+
      row('متوسط الخارج المعروف يوميًا',kg(rate))+row('يكفي تقريبًا بالمعدل ده',rate&&r.scenario>0?Math.floor(r.scenario/rate)+' يوم':'—')+
      note('العدّ لازم يشمل الخام والمنتج التام. تقدير القيمة مش جرد مالي.')+details(r.sold,'الخروج')+details(r.unknown,'أوزان ناقصة')+details(r.rows,'مشتريات للمراجعة');
  }
  function rawInfo(r) {
    const s=r.sums;
    return ['pure','recycle'].map(k=>{
      const buys=r.materials.filter(x=>x.key===k&&x.kg>0).sort((a,b)=>b.date.localeCompare(a.date));
      const vendors=new Map();
      for(const x of buys){const v=vendors.get(x.party)||{name:x.who,q:0,a:0};v.q+=x.kg;v.a+=x.value;vendors.set(x.party,v)}
      return section(k==='pure'?'بيور':'ريسايكل',row('الوارد بعد المرتجع',kg(s[k]||0))+row('المحتوى في الخروج المصنف',kg(s[k+'Out']||0))+row('متوسط الكيلو',money(r.prices[k]))+
        row('آخر شراء',buys.length?money(buys[0].value/buys[0].kg)+' · '+dispDate(buys[0].date):'—')+
        note('متوسط شراء كل مورد قبل المرتجعات. قارن نفس الدرجة في تقرير المورد.')+
        [...vendors.values()].sort((a,b)=>a.a/a.q-b.a/b.q).map(x=>row(esc(x.name),money(x.a/x.q))).join(''));
    }).join('')+row('خروج غير محدد الخلطة',kg(s.noMix||0))+details(r.materials);
  }
  function costInfo(r) {
    const s=r.sums;
    return Object.entries(F.costs).map(([k,label])=>row(label,money(s[k]||0))).join('')+
      row('المصاريف المحمّلة',money(r.total))+row('الخروج المستخدم للتوزيع',kg(s.out||0))+row('نصيب الكيلو',money(r.load))+
      note('الأجور من الأسابيع المقفولة. الباقي من القبض والسلف المنصرفة ('+money(s.fallback||0)+' ج). الطباعة حسب المشتريات، والنقل بالكامل. ده تقدير على الخارج مش قياس إنتاج.')+
      Object.entries(r.recipes).map(([k,v])=>section(F.types[k]+' · '+Math.round(F.shares[k]*100)+'٪ بيور',row('الخامة',money(v.raw))+row('قبل النقل',v.unit==null?'—':money(v.unit-r.freight/s.out))+row('شامل النقل',money(v.unit)))).join('')+
      note('المتوسط العام للريسايكل قد يختلف عن خامة اللون. الشرطة معناها البيانات مش كفاية.')+details(r.expenses,'تفاصيل التحميل');
  }
  function margin(r) {
    return Object.entries(r.stats).map(([k,x])=>{
      const unit=r.recipes[k]?.unit, diff=unit!=null&&x.kg>0?x.value-unit*x.kg:null;
      return section(F.types[k],row('صافي الوزن',kg(x.kg))+row('قيمة البنود',money(x.value))+row('متوسط بيع الكيلو',x.kg>0?money(x.value/x.kg):'—')+
        row('الفرق في الكيلو',diff===null?'—':money(diff/x.kg))+row('الفرق التقديري',money(diff),diff<0?'fxRed':'')+
        details(r.sold.filter(l=>l.type===k)));
    }).join('')+['تجارة','سلك'].map(g=>{
      const items=r.trade.filter(x=>x.group===g),covered=items.filter(x=>x.cost!=null);
      return section(g,row('صافي بيع البنود',money(sum(items,x=>x.value)))+row('فرق البنود المعروفة بآخر شراء',covered.length?money(sum(covered,x=>x.value-x.cost)):'—')+
        note('من غير تكلفة التصنيع الخارجي. '+(items.length-covered.length)+' بند بلا تكلفة شراء مطابقة.')+details(items));
    }).join('')+note('تسليمات الموردين داخلة في تحليل المنتج فقط. الفرق تقديري بمتوسط الفترة، مش صافي ربح الدفاتر.');
  }
  function settlement(id,from,to) {
    const queue=[];let credit=0, days=0, amount=0;
    for(const e of partyEntries(id)){
      if(e.kind!=='open'&&e.date>to)continue;
      let due=(e.dr||0)-(e.cr||0);
      if(due>0){
        const offset=Math.min(credit,due);
        credit-=offset;due-=offset;
        if(due)queue.push({e,due});
      }else{
        let paid=-due;
        while(paid>0&&queue.length){
          const first=queue[0], v=Math.min(paid,first.due);
          if(first.e.kind==='inv'&&e.kind==='pay'&&first.e.date>=from){
            days+=v*Math.max(0,dayNo(e.date)-dayNo(first.e.date));amount+=v;
          }
          first.due-=v;paid-=v;
          if(!first.due)queue.shift();
        }
        credit+=paid;
      }
    }
    return {delay:amount?Math.round(days/amount)+' يوم':'—',open:queue.filter(h=>h.e.kind==='inv')};
  }
  function clientInfo(r) {
    const balances=allBalances();
    return ['mkt','site'].map(side=>{
      const people=liveParties().filter(p=>p.sec===side&&!p.noTot);
      const part=r.sold.filter(x=>x.side===side);
      const valued=part.filter(x=>r.recipes[x.type]?.unit!=null);
      const payments=r.pay.filter(x=>x.side===side);
      return section(side==='mkt'?'السوق':'المواقع',row('فواتير بعد المرتجعات',money(r.sums[side+'Sales']||0))+row('تحصيل',money(sum(payments,x=>x.value)))+
        row('خراطيم',kg(r.sums[side+'Out']||0))+row('فرق الخراطيم المسعرة',valued.length?money(sum(valued,x=>x.value-x.kg*r.recipes[x.type].unit)):'—')+
        people.sort((a,b)=>balances.get(b.id)-balances.get(a.id)).map(p=>{
          const items=part.filter(x=>x.party===p.id),paid=payments.filter(x=>x.party===p.id);
          const sales=sum(partyEntries(p.id).filter(e=>['inv','rinv'].includes(e.kind)&&e.date>=r.from&&e.date<=r.to),e=>(e.dr||0)-(e.cr||0));
          if(!sales&&!paid.length&&!balances.get(p.id))return '';
          const cover=items.filter(x=>r.recipes[x.type]?.unit!=null),weight=sum(items,x=>x.kg);
          const info=settlement(p.id,r.from,r.to);
          return '<details><summary>'+esc(p.name)+' · '+money(balances.get(p.id))+' ج</summary>'+row('فواتير',money(sales))+row('تحصيل',money(sum(paid,x=>x.value)))+
            row('خراطيم',kg(weight))+row('متوسط الكيلو',weight>0?money(sum(items,x=>x.value)/weight):'—')+
            row('تكلفة البنود المسعرة',cover.length?money(sum(cover,x=>x.kg*r.recipes[x.type].unit)):'—')+
            row('فرق البيع عن التكلفة',cover.length?money(sum(cover,x=>x.value-x.kg*r.recipes[x.type].unit)):'—')+
            row('متوسط التحصيل',info.delay)+row('فواتير مفتوحة لآخر الفترة',info.open.length)+
            info.open.map(x=>row(dispDate(x.e.date),money(x.due))).join('')+button('party:'+esc(p.id),'كشف الحساب')+'</details>';
        }).join(''));
    }).join('')+note('الرصيد جنب الاسم حالي. تسوية الأقدم أولاً حتى نهاية الفترة، ومتوسط التحصيل مرجح بقيمة المدفوع من فواتير الفترة.');
  }
  function capital() {
    const b=allBalances(), me=vaultBal(''), partner=hasMkv()?vaultBal(MKV):0;
    const total=sec=>sum(liveParties().filter(p=>p.sec===sec&&!p.noTot),p=>b.get(p.id)||0);
    const market=total('mkt'),site=total('site'),sup=-total('sup');
    return {me,partner,market,site,sup,total:me+partner+market+site-sup};
  }
  function capitalInfo(c) {
    return row('معايا',money(c.me))+row('مع المندوب',money(c.partner))+row('السوق',money(c.market))+row('المواقع',money(c.site))+row('للموردين',money(c.sup))+row('قبل المخزون والمساهمين',money(c.total))+
      row('نصيب المواقع من مستحقات العملاء',pct(c.site,c.site+c.market))+button('jrd','الجرد والمساهمين ‹');
  }
  function priceForm(r) {
    return '<label>نوع الخلطة<select class="inp" id="fxType">'+Object.keys(r.recipes).map(k=>'<option value="'+k+'">'+F.types[k]+'</option>').join('')+'</select></label>'+
      ['وزن اللفة بالكيلو','عدد اللفف','سعر بيع اللفة بالجنيه'].map((v,i)=>'<label>'+v+'<input class="inp num" inputmode="decimal" id="fxN'+i+'" value="'+[4,1,''][i]+'"></label>').join('')+'<div id="fxPrice"></div>';
  }
  function price(r) {
    const [w,q,v]=[0,1,2].map(i=>num($('#fxN'+i).value)), unit=r.recipes[$('#fxType').value].unit;
    $('#fxPrice').innerHTML=unit==null||!(q>0&&w>0)?note('راجع الأوزان وتوفر تكلفة الفترة'):row('تكلفة اللفة',money(w*unit))+row('تكلفة الطلب',money(w*q*unit))+
      (v>0?row('الفرق للفة',money(v*100-w*unit))+row('فرق الطلب',money((v*100-w*unit)*q),v*100<w*unit?'fxRed':''):'');
  }
  function config(){
    const rules=getSet('fxCats',{});
    return note('اختياري للتقرير فقط. الاختيار يسري على البند كله. المرتبات والسلف والعهد مستثناة من التعديل.')+
      catsL('exp').filter(x=>!NOT_PL.has(x.id)&&!['c_hwk','c_hadv','c_psal','c_pdraw','c_ivdraw'].includes(x.id)).map(c=>
        '<label>'+esc(c.name)+'<select class="inp" data-rule="'+esc(c.id)+'">'+Object.entries({auto:'تلقائي','':'استبعاد',...F.costs}).filter(([k])=>k!=='labor').map(([k,n])=>'<option value="'+k+'" '+((rules[c.id]??'auto')===k?'selected':'')+'>'+n+'</option>').join('')+'</select></label>').join('')+button('save','حفظ البنود','btn gold');
  }
  function show(key) {
    const t=todayISO(), c=count(t);
    const [a,b]=span(t,period), f=key==='stock'&&c?addDays(c[0],1):a, u=key==='stock'?t:b;
    const data=read(key==='trend'?addDays(f,-(dayNo(u)-dayNo(f)+1)):f,u,key==='margin');
    const r=key==='stock'?stock(data,t):F.analyze(data,f,u);
    const s=r.sums;
    const views={flow:()=>row('خرج للسوق',kg(s.mktOut||0))+row('خرج للمواقع',kg(s.siteOut||0))+row('تسليم للموردين',kg(s.supOut||0))+row('قيمة تسليم الموردين',money(s.settled||0))+details(r.sold,'الخروج')+details(r.pay,'الدفعات والتحصيل')+details(r.unknown,'مبيعات بدون وزن')+details(r.materials,'الخامات'),stock:()=>stockInfo(r),cost:()=>costInfo(r),raw:()=>rawInfo(r),quote:()=>priceForm(r),margin:()=>margin(r),clients:()=>clientInfo(r),config,capital:()=>capitalInfo(capital()),
      truck:()=>row('عربية المصنع',money((s.car||0)+(s.gas||0)))+row('منها وقود',money(s.gas||0))+row('نقل خارجي وتحميل',money(s.haul||0))+row('الإجمالي',money(r.freight))+row('نصيب الطن',s.out>0?money(r.freight*1000/s.out):'—')+details(r.transport),
      missing:()=>row('مبيعات بلا وزن',money(s.unknown||0))+details(r.unknown,'مبيعات للمراجعة')+details(r.rows,'مشتريات للمراجعة'),
      point:()=>{
        const known=r.sold.filter(x=>r.recipes[x.type]?.unit!=null),q=sum(known,x=>x.kg),fixed=(s.rent||0)+(s.labor||0);
        const contribution=q>0?sum(known,x=>x.value-x.kg*r.recipes[x.type].raw)/q-(r.total-fixed)/s.out:null;
        return note('سيناريو للفترة بافتراض ثبات الإيجار والأجور، وباقي التكاليف متغيرة مع الوزن. على الخلطات المسعرة فقط.')+row('ثابت',money(fixed))+row('مساهمة الكيلو',money(contribution))+row('الوزن اللازم لتغطية الثابت',fixed>0&&contribution>0?kg(Math.ceil(fixed/contribution)):'—');
      },
      trend:()=>{
        const prev=F.analyze(data,addDays(f,-(dayNo(u)-dayNo(f)+1)),addDays(f,-1));
        return note('السابق ← الحالي بنفس عدد الأيام')+Object.keys(r.recipes).map(k=>row(F.types[k],money(prev.recipes[k].unit)+' ← '+money(r.recipes[k].unit))).join('')+
          row('النقل',money(prev.freight)+' ← '+money(r.freight));
      }};
    const filters=['stock','capital','config'].includes(key)?'':'<select id="fxPeriod" aria-label="مدة التقرير" class="inp">'+Object.entries({'1':'اليوم','7':'٧ أيام','30':'٣٠ يوم','60':'٦٠ يوم','90':'٩٠ يوم',week:'الأسبوع الحالي',month:'الشهر',custom:'فترة محددة'}).map(([v,l])=>'<option value="'+v+'" '+(v===period?'selected':'')+'>'+l+'</option>').join('')+'</select>'+note(dispDate(f)+' — '+dispDate(u));
    modal('<div class="fxDetail"><div class="fxBar"><h2>'+keys[key]+'</h2>'+button('close','إغلاق')+'</div>'+filters+views[key]()+'</div>',true);
    const box=$('.fxDetail'); box.onclick=click;
    if($('#fxPeriod')) $('#fxPeriod').onchange=e=>{if(e.target.value==='custom')custom(key);else{period=e.target.value;show(key)}};
    if(key==='quote'){box.oninput=()=>price(r);price(r)}
  }
  function custom(key){
    modal('<h3>الفترة</h3><label>من<input class="inp" type="date" id="fxFrom" value="'+(start||todayISO().slice(0,7)+'-01')+'"></label><label>إلى<input class="inp" type="date" id="fxTo" value="'+(end||todayISO())+'"></label><button id="fxSet" class="btn gold">عرض</button>');
    $('#fxSet').onclick=()=>{
      const a=$('#fxFrom').value,b=$('#fxTo').value;
      if(!a||!b||a>b||b>todayISO())return toast('راجع التاريخ');
      start=a;end=b;closeModal();
      if(key){period='custom';show(key)}else{mode='custom';draw()}
    };
  }
  function click(e){
    const id=e.target.closest('[data-fx]')?.dataset.fx;
    if(!id)return;
    if(id==='close')return closeModal();
    if(id==='save'){
      const rules={};$$('[data-rule]').forEach(el=>{if(el.value!=='auto')rules[el.dataset.rule]=el.value});
      putSet('fxCats',rules);closeModal();refresh();return;
    }
    if(id.startsWith('period:')){
      const k=id.slice(7);if(k==='custom')return custom();
      mode=k;draw();return;
    }
    if(id.startsWith('party:')){closeModal();go('p/'+id.slice(6));return}
    if(id==='market'||id==='site'){tab=id==='market'?'mkt':'site';$('#hSearch').value='';go('home');return}
    if(id==='reports'){repKind='home';go('rep');return}
    if(id==='profit'){repKind='profit';repMode='month';repMonth=todayISO().slice(0,7);go('rep');return}
    if(id==='summaryCost'||id==='summaryTruck'||id==='summaryMargin'){period='60';return show({summaryCost:'cost',summaryTruck:'truck',summaryMargin:'margin'}[id])}
    if(id==='activity'){period=mode==="today"?"1":mode;return show('clients')}
    if(id==='flow'){period=mode==="today"?"1":mode;return show('flow')}
    if(id==='intake'){period=mode==="today"?"1":mode;return show('raw')}
    if(Object.hasOwn(keys,id))return show(id);
    closeModal();go(id);
  }
  function syncLabel(){
    return syncErr?'تعذرت المزامنة':syncing?'جاري التحديث':db.cfg.lastSync?'آخر مزامنة '+dispDate(isoOf(db.cfg.lastSync))+' '+dispTime(db.cfg.lastSync):'من البيانات المحفوظة';
  }
  function draw() {
    if(!db||document.body.dataset.pg!=='overview')return;
    const t=todayISO(),[f,u]=span(t,mode), c=capital(), target=$('#p-overview'),id=++version;
    const pending=(mkCreds()?mkPending().length:0)+(db.cfg.clash||[]).filter(x=>!x.seen).length;
    const title={today:'النهارده',week:'الأسبوع',month:'الشهر',custom:'فترة'};
    target.onclick=click;
    target.innerHTML='<div class="fxBar"><h2>ملخص المصنع</h2>'+button('set',syncLabel(),'fxStatus')+'</div>'+
      (pending?button(landingHash().slice(1),'وارد أو تعارض مستني المراجعة · '+pending,'fxWarn'):'')+
      '<section class="fxHero">'+button('cash','<span>إجمالي السيولة</span><strong>'+money(c.me+c.partner)+' <small>ج.م</small></strong>')+
      '<div class="fxPair">'+tile('cash','معايا',money(c.me))+tile('cash','مع المندوب',money(c.partner))+'</div></section>'+
      '<div class="fxPair fxTop">'+tile('capital','ليا عند العملاء',money(c.market+c.site),'fxGreen')+tile('sup','عليّا للموردين',money(c.sup),'fxRed')+'</div>'+
      '<div class="fxPair fxSplit">'+tile('market','السوق',money(c.market))+tile('site','المواقع',money(c.site))+'</div>'+
      '<div class="fxFilters">'+Object.keys(title).map(k=>button('period:'+k,title[k],k===mode?'fxOn':'')).join('')+'</div>'+
      '<div id="fxBody" aria-live="polite">جاري تجميع الحركات…</div>'+section('تقارير المصنع',links())+button('reports','كل التقارير ‹','btn line');
    requestAnimationFrame(()=>{
      if(!db||id!==version||document.body.dataset.pg!=='overview')return;
      const c0=count(t), base=addDays(t,-59);
      const data=read([f,base,c0?addDays(c0[0],1):'1900-01-01'].sort()[0],t);
      const act=F.analyze(data,f,u), s=act.sums, r=stock(data,t), cost=F.analyze(data,base,t);
      const p=profitOf(f,u),sd=stockDiff(f,u)?.d||0;
      const short=r.scenario==null?'غير متاح':r.scenario<0?'عجز محتمل': 'حوالي '+fmtQ(Math.round(r.scenario/100)/10)+' طن';
      const rates=cost.recipes, alerts=[];
      if(syncErr)alerts.push(button('set','راجع آخر مزامنة','fxWarn'));
      const late=lateParties().length;
      if(late)alerts.push(button('activity',late+' حساب متأخر في السداد','fxWarn'));
      if(r.unknown.length)alerts.push(button('stock',r.unknown.length+' حركة بلا وزن · '+money(r.sums.unknown)+' ج','fxWarn'));
      if(r.scenario!=null && r.scenario<(r.sums.out||0)*7/Math.max(1,dayNo(t)-dayNo(r.from)+1))alerts.push(button('stock','المتبقي التقديري أقل من أسبوع','fxWarn'));
      for(const [k,x] of Object.entries(cost.stats))if(x.kg>0&&rates[k]?.unit!=null&&x.value/x.kg<rates[k].unit)alerts.push(button('summaryMargin',F.types[k]+' · البيع أقل من متوسط التكلفة','fxWarn'));
      const per=v=>cost.load!=null?money(v/cost.sums.out)+' ج':'—';
      $('#fxBody').innerHTML=note(dispDate(f)+' — '+dispDate(u))+
        '<div class="fxPanel fxThree">'+tile('activity','التحصيل',money(s.pay||0))+tile('activity','المبيعات',money(p.sales))+tile('intake','صافي الخام',kg(s.incoming||0))+
        tile('intake','المشتريات',money(p.purch))+tile('flow','دفع موردين',money(s.ppay||0))+tile('flow','خرج محسوب',kg(s.out||0))+'</div>'+
        button('stock','<span>المخزون التقديري · النهارده<small>قبل الفاقد، بافتراض بيع الناقص كخرطوم</small></span><b>'+short+' ‹</b>','fxStock')+
        section('تكلفة الكيلو التقديرية · ٦٠ يوم','<div class="fxThree">'+['pure','blend','site'].map(k=>tile('summaryCost',F.types[k],money(rates[k].unit))).join('')+'</div>'+
        button('summaryCost',row('تشغيل المصنع',per(cost.total-cost.freight-(cost.sums.ink||0))))+
        button('summaryTruck',row('النقل والعربية',per(cost.freight)))+button('summaryCost',row('أحبار ومذيبات',per(cost.sums.ink||0))))+
        section('نتيجة الدفاتر · '+title[mode],button('reports',row('المصروفات',money(p.exp))+row('قبل الشركاء',money(p.before+sd))+row('بعد الشركاء والمساهمين',money(p.after+sd)))+
          note(sd?'تشمل فرق الجرد':'راجع الجرد لتأثير المخزون'))+alerts.join('');
    });
  }
  function refresh(){if(db&&document.body.dataset.pg==='overview'&&!$('#mask.on'))draw()}
  function clear(){version++;$('#p-overview').innerHTML='';mode='today';period='60';start=end=''}
  return {draw,show,read,stock,links,click,refresh,clear,syncLabel};
})();
