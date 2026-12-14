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
  const keys={flow:'حركة الفترة',stock:'ميزان المصنع',raw:'الخامات والموردين',cost:'تكلفة الكيلو',truck:'النقل والعربية',margin:'مكسب الأصناف',clients:'السوق والمواقع',quote:'تسعير طلبية',trend:'تطور التكلفة',capital:'رأس المال والتحصيل',point:'نقطة التعادل',missing:'حركات للمراجعة',config:'بنود التكلفة',factory:'إعدادات المصنع'};
  const links=()=>'<div class="fxLinks">'+Object.entries(keys).map(([id,label])=>button(id,label+' ‹')).join('')+'</div>';
  let mode='today',start='',end='',period='60',version=0;
  /* تصنيف الخامات اللي اختاره بإيده: fxMat الجديد بيكسب، والقديم (matMap: ألوان/نحاس/مش خامة) بيتنقل لوحده، و«بلاستيك» بيتفهم من الاسم */
  function matRules() {
    const rules={}, old=getSet('matMap',null)||{};
    for(const [k,v] of Object.entries(old)) if(v==='color'||v==='copper'||v==='no') rules[F.clean(k)]=v==='color'?'color':'no';
    return Object.assign(rules,getSet('fxMat',null)||{});
  }
  /* وزن الوحدة اللي كتبه بإيده (fxW: {اسم|وحدة: [[من يوم, كيلو]]})، ولو مفيش: كيلو الخامة القديم من تكلفة الأصناف (itemCost، قراية بس) */
  function weightOf(name,unit,date,W=getSet('fxW',null)||{},old=icAll()) {
    const k=F.clean(name)+'|'+(unit||''), own=(W[k]||[]).filter(h=>h[0]<=date).at(-1);
    if(own) return +own[1]||0;
    const r=(old[icKey(name,unit)]?.r||[]).filter(h=>h[0]<=date).at(-1);
    return r?(+r[1]||0)/1000:0;
  }
  /* مشتريات الموردين: آخر سعر لنفس الصنف (للتجارة) وآخر سعر كيلو بيور وريسايكل (تكلفة النهارده) */
  function buys(to,rules) {
    const items=new Map(), last={};
    for(const e of db.entries) {
      if(e.del||e.kind!=='pur'||e.date>to)continue;
      const p=P.get(e.party); if(!p||p.sec!=='sup')continue;
      for(const l of e.lines||[]) {
        const n=F.clean(l.name), u=F.clean(l.unit), q=+l.qty||0; if(!n||!q||!(l.price>0))continue;
        const k=n+'|'+(l.unit||''); if(!items.has(k))items.set(k,[]); items.get(k).push([e.date,l.price]);
        const g=F.material(n,rules), per=u==='طن'?1000:/^(كيلو|كجم|ك|kg|كيلوجرام)$/.test(u)&&l.price<500000?1:0;
        if((g==='pure'||g==='recycle')&&per&&(!last[g]||last[g][0]<=e.date))last[g]=[e.date,l.price/per];
      }
    }
    for(const a of items.values())a.sort((x,y)=>x[0]<y[0]?-1:1);
    return {items,last:{pure:last.pure?.[1]??null,recycle:last.recycle?.[1]??null}};
  }
  function read(from,to,deep=false) {
    const docs=[],txs=[],closed=new Set(),wages=[],W=getSet('fxW',null)||{},old=icAll(),rules=matRules(),B=buys(to,rules);
    const cfg=F.config(getSet('fxCfg',null));
    for(const e of db.entries) {
      if(e.del||e.date>to||e.date<from||!['inv','rinv','pur','rpur','pay','ppay'].includes(e.kind))continue;
      const p=P.get(e.party);
      if(!p||p.noTot)continue;
      const [lines,discounts]=docShares(e);
      docs.push({id:e.id,date:e.date,side:p.sec,party:p.id,who:p.name,kind:e.kind,blank:e.mkNL,value:Math.abs((e.dr||0)-(e.cr||0)),lines:lines.map((l,i)=>{
        const manual=weightOf(l.name,l.unit,e.date,W,old);
        let trade=null;
        if(deep&&p.sec!=='sup'&&!F.product(l,p.sec,manual,cfg)) {
          const h=(B.items.get(F.clean(l.name)+'|'+(l.unit||''))||[]).filter(x=>x[0]<=e.date).at(-1);
          if(h) trade=Math.round(h[1]*(+l.qty||0));
        }
        return {name:l.name,unit:l.unit,qty:l.qty,price:l.price,value:lineTot(l)-discounts[i],manual,trade};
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
    return {docs,txs,closed,wages,labels:F.carriers(txs),overrides:getSet('fxCats',{}),cfg:getSet('fxCfg',null),matRules:rules,marks:getSet('fxMark',null)||{e:{},p:{}},last:B.last};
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
    const lo=r.scenario, hi=r.residual;
    return section('المتوقع موجود النهارده',row('بين',lo==null||hi==null?'—':kg(Math.max(0,Math.min(lo,hi)))+' و '+kg(Math.max(lo,hi)))+
        row('وزن مؤكد من الخروج',r.cover.pct==null?'—':Math.round(r.cover.pct*100)+'٪')+
        note('الرقم الصغير بيعتبر كل بيع من غير وزن خرطوم، والكبير بيعتبره مش خرطوم. الهالك المطحون مش متخصم لأنه بيرجع للتصنيع.'))+
      losses()+button('count','سجّل عدّ بالكيلو (خامات ومنتج مع بعض)','btn gold')+
      (c?row('بداية بعد عدّ '+dispDate(c[0]),kg(c[1])):note('مفيش عدّ بالكيلو قبل التاريخ ده'))+
      row('صافي الخام الوارد',kg(s.incoming||0))+row('خرج للسوق',kg(s.mktOut||0))+row('خرج للمواقع',kg(s.siteOut||0))+row('خرج للموردين',kg(s.supOut||0))+
      row('من الخارج · بقواعد تقديرية',kg(s.estimated||0))+row('قبل الحركات الناقصة والفاقد',kg(r.residual))+
      row('قيمة مبيعات بلا وزن',money(s.unknown||0))+row('متوسط بيع الكيلو المحسوب',money(r.proxy))+
      row('المتبقي في السيناريو',kg(r.scenario))+note('بافتراض إن كل المبالغ الناقصة خراطيم بنفس متوسط البيع. ممكن تشمل تجارة أو تحصيل قديم. قبل أي فاقد نهائي ومن غير خصم الهالك اللي بيتطحن.')+
      row('قيمة بمعدل شراء الخام فقط',r.scenario>=0&&r.scenario!==null&&s.incoming>0?money(r.scenario*((s.pureCost||0)+(s.recycleCost||0))/s.incoming):'—')+
      row('متوسط الخارج المعروف يوميًا',kg(rate))+row('يكفي تقريبًا بالمعدل ده',rate&&r.scenario>0?Math.floor(r.scenario/rate)+' يوم':'—')+
      note('العدّ لازم يشمل الخام والمنتج التام. تقدير القيمة مش جرد مالي.')+details(r.sold,'الخروج')+details(r.unknown,'أوزان ناقصة')+details(r.rows,'مشتريات للمراجعة');
  }
  /* الفاقد الحقيقي (بطلبه): بين كل عدّين، المفروض يكون موجود (العدّ الأول + الداخل − الخارج) ناقص العدّ التاني. عرض بس، مبيتخصمش */
  function losses() {
    const C=matCnts(); if(C.length<2)return note('الفاقد الحقيقي بيبان لما تسجّل عدّ تاني بعد عدّ '+(C[0]?dispDate(C[0][0]):'البداية')+'.');
    const out=[];
    for(let i=1;i<C.length;i++){
      const a=C[i-1],b=C[i],f=addDays(a[0],1),r=F.analyze(read(f,b[0]),f,b[0],{start:a[1]});
      const exp=r.scenario??r.residual; if(exp==null)continue;
      const lost=exp-b[1];
      out.push(row('من '+dispDate(a[0])+' لـ '+dispDate(b[0]),kg(Math.round(lost))+(r.sums.out>0?'<small>'+Math.round(lost/r.sums.out*1000)/10+'٪ من الخارج</small>':'')));
    }
    return section('الفاقد الحقيقي بين كل عدّين',out.join('')||note('البيانات مش كفاية'));
  }
  function countForm() {
    modal('<h3>عدّ بالكيلو</h3>'+note('كل اللي في المصنع: خامات ومنتج متصنع مع بعض.')+'<label>اليوم<input class="inp" type="date" id="fxCd" value="'+todayISO()+'"></label><label>الكيلو<input class="inp num" inputmode="decimal" id="fxCk"></label><button id="fxCs" class="btn gold">حفظ</button>');
    $('#fxCs').onclick=()=>{
      const d=$('#fxCd').value,k=num($('#fxCk').value);
      if(!d||d>todayISO()||!(k>0))return toast('راجع اليوم والكيلو');
      putSet('matCnt',matCnts().filter(x=>x[0]!==d).concat([[d,Math.round(k*1000)/1000]]));closeModal();toast('اتحفظ العدّ');show('stock');
    };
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
      note('تلات أرقام: «بأسعار النهارده» للتسعير (آخر سعر شراء للخامة)، و«متوسط الفترة» للمتابعة، وتكلفة اللي اتباع في «مكسب الأصناف».')+
      Object.entries(r.recipes).map(([k,v])=>section(F.types[k]+' · '+Math.round(r.shares[k]*100)+'٪ بيور',row('بأسعار النهارده',money(v.now))+row('متوسط الفترة',money(v.unit))+row('منها الخامة (المتوسط)',money(v.raw))+row('منها التشغيل والنقل',money(r.load)))).join('')+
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
  /* إعدادات المصنع: نسب الخلطات وأوزان المواقع والسوق وتصنيف الخامات، كلها بتتغير من هنا (fxCfg/fxMat) */
  function factory(){
    const c=F.config(getSet('fxCfg',null)), rules=matRules(), names=new Map();
    for(const e of db.entries){ if(e.del||e.kind!=='pur')continue; const p=P.get(e.party); if(!p||p.sec!=='sup')continue;
      for(const l of e.lines||[]){const n=F.clean(l.name); if(n&&!names.has(n))names.set(n,l.name)} }
    const auto=n=>F.material(n), list=[...names].filter(([n])=>rules[n]||auto(n)||/خام|بلاستيك|بولي|حبيبات|فرز|محبب|معاد/.test(n))
      .sort((a,b)=>(!!(rules[a[0]]||auto(a[0])))-(!!(rules[b[0]]||auto(b[0])))||a[1].localeCompare(b[1],'ar'));
    const opt=(v,cur)=>Object.entries({'':'تلقائي',...F.mats}).map(([k,n])=>'<option value="'+k+'" '+(k===cur?'selected':'')+'>'+n+(k===''&&v?' ('+F.mats[v]+')':'')+'</option>').join('');
    const num=(id,v)=>'<input class="inp num" inputmode="decimal" data-cfg="'+id+'" value="'+v+'">';
    return section('نسبة البيور في كل خلطة ٪',Object.keys(F.shares).map(k=>'<label class="fxIn">'+F.types[k]+num('s:'+k,Math.round(c.shares[k]*100))+'</label>').join(''))+
      section('وزن لفة المواقع بالكيلو',Object.keys(c.site).map(m=>'<label class="fxIn">'+m+' مم'+num('w:'+m,c.site[m])+'</label>').join(''))+
      section('وزن لفف السوق المعتاد',note('سطر لكل صنف: الاسم = الوزن. ده تقدير، والوزن المكتوب في الاسم بيكسبه.')+'<textarea class="inp" id="fxMk" rows="6">'+esc([...c.market].map(([n,w])=>n+' = '+w).join('\n'))+'</textarea>')+
      section('تصنيف الخامات',note('اللي مكتوب جنبه «تلقائي» البرنامج فهمه من الاسم. غيّره لو غلط.')+(list.map(([n,name])=>'<label class="fxIn">'+esc(name)+'<select class="inp" data-mat="'+esc(n)+'">'+opt(auto(n),rules[n]||'')+'</select></label>').join('')||note('مفيش خامات متسجلة')))+
      button('saveFactory','حفظ','btn gold');
  }
  /* الحركات اللي محتاجة رأيه: وزن الصنف مرة واحدة (fxW) وعلامة على الفاتورة (fxMark) */
  function review(r){
    const s=r.sums, M=getSet('fxMark',null)||{e:{},p:{}}, need=new Map();
    for(const x of r.unknown) if(x.unit!=null&&/وزن ناقص|وحدة غير معروفة|صنف غير مصنف/.test(x.why||'')){
      const k=F.clean(x.name)+'|'+x.unit, g=need.get(k)||{name:x.name,unit:x.unit,q:0,v:0}; g.q+=x.qty||0;g.v+=x.value;need.set(k,g);
    }
    const docs=new Map(); for(const x of r.unknown.concat(r.skipped)) if(x.id&&!docs.has(x.id))docs.set(x.id,x);
    const mk=x=>'<select class="inp" data-mark="'+esc(x.id)+'">'+[['','عادي'],['skip','متحسبهاش في الوزن'],['value','بيع بالقيمة بس']].map(([k,n])=>'<option value="'+k+'" '+(((M.e||{})[x.id]||'')===k?'selected':'')+'>'+n+'</option>').join('')+'</select>';
    return row('مبيعات وزنها مش معروف',money(s.unknown||0))+row('وزن مؤكد من الخروج',r.cover.pct==null?'—':Math.round(r.cover.pct*100)+'٪')+
      section('ناقص وزنها · اكتب وزن الوحدة مرة واحدة',need.size?[...need.values()].sort((a,b)=>b.v-a.v).map(g=>'<label class="fxIn">'+esc(g.name)+'<small>'+esc(g.unit||'')+' · '+fmtQ(g.q)+' · '+money(g.v)+' ج</small><input class="inp num" inputmode="decimal" placeholder="كيلو" data-w="'+esc(F.clean(g.name)+'|'+g.unit)+'"></label>').join(''):note('كل الأصناف ليها وزن'))+
      section('فواتير محتاجة علامة',docs.size?[...docs.values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,60).map(x=>'<label class="fxIn">'+esc(x.who||'')+'<small>'+dispDate(x.date)+' · '+money(x.value)+' ج · '+esc(x.why||'متحسبهاش')+'</small>'+mk(x)+'</label>').join(''):note('مفيش'))+
      button('saveReview','حفظ','btn gold')+details(r.rows,'مشتريات للمراجعة');
  }
  function show(key) {
    const t=todayISO(), c=count(t);
    const [a,b]=span(t,period), f=key==='stock'&&c?addDays(c[0],1):a, u=key==='stock'?t:b;
    const data=read(key==='trend'?addDays(f,-(dayNo(u)-dayNo(f)+1)):f,u,key==='margin');
    const r=key==='stock'?stock(data,t):F.analyze(data,f,u);
    const s=r.sums;
    const views={flow:()=>row('خرج للسوق',kg(s.mktOut||0))+row('خرج للمواقع',kg(s.siteOut||0))+row('تسليم للموردين',kg(s.supOut||0))+row('قيمة تسليم الموردين',money(s.settled||0))+details(r.sold,'الخروج')+details(r.pay,'الدفعات والتحصيل')+details(r.unknown,'مبيعات بدون وزن')+details(r.materials,'الخامات'),stock:()=>stockInfo(r),cost:()=>costInfo(r),raw:()=>rawInfo(r),quote:()=>priceForm(r),margin:()=>margin(r),clients:()=>clientInfo(r),config,capital:()=>capitalInfo(capital()),
      truck:()=>row('عربية المصنع',money((s.car||0)+(s.gas||0)))+row('منها وقود',money(s.gas||0))+row('نقل خارجي وتحميل',money(s.haul||0))+row('الإجمالي',money(r.freight))+row('نصيب الطن',s.out>0?money(r.freight*1000/s.out):'—')+details(r.transport),
      missing:()=>review(r),factory,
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
    const filters=['stock','capital','config','factory'].includes(key)?'':'<select id="fxPeriod" aria-label="مدة التقرير" class="inp">'+Object.entries({'1':'اليوم','7':'٧ أيام','30':'٣٠ يوم','60':'٦٠ يوم','90':'٩٠ يوم',week:'الأسبوع الحالي',month:'الشهر',custom:'فترة محددة'}).map(([v,l])=>'<option value="'+v+'" '+(v===period?'selected':'')+'>'+l+'</option>').join('')+'</select>'+note(dispDate(f)+' — '+dispDate(u));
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
    if(id==='count')return countForm();
    if(id==='saveFactory'){
      const c={shares:{},site:{},market:[]}, m={};
      $$('[data-cfg]').forEach(el=>{const [t,k]=el.dataset.cfg.split(':'),v=num(el.value);if(!(v>=0))return;if(t==='s')c.shares[k]=Math.min(100,v)/100;else c.site[k]=v});
      for(const line of $('#fxMk').value.split('\n')){const [n,w]=line.split('=');if(n&&n.trim()&&num(w||'')>0)c.market.push([n.trim(),num(w)])}
      $$('[data-mat]').forEach(el=>{if(el.value)m[el.dataset.mat]=el.value});
      putSet('fxCfg',c);putSet('fxMat',m);closeModal();toast('اتحفظت');refresh();return;
    }
    if(id==='saveReview'){
      const W=getSet('fxW',null)||{}, M=getSet('fxMark',null)||{e:{},p:{}}, E={};
      $$('[data-w]').forEach(el=>{const v=num(el.value);if(v>0)W[el.dataset.w]=[['2000-01-01',v]]});
      const shown=new Set($$('[data-mark]').map(el=>el.dataset.mark));
      for(const [k,v] of Object.entries(M.e||{})) if(!shown.has(k))E[k]=v;
      $$('[data-mark]').forEach(el=>{if(el.value)E[el.dataset.mark]=el.value});
      M.e=E;putSet('fxW',W);putSet('fxMark',M);closeModal();toast('اتحفظت');refresh();return;
    }
    if(id.startsWith('period:')){
      const k=id.slice(7);if(k==='custom')return custom();
      mode=k;draw();return;
    }
    if(id==='clash')return clashModal();
    if(id==='bell'){
      if(mkCreds()&&mkPending().length)return go('mkt');
      if((db.cfg.clash||[]).some(x=>!x.seen))return clashModal();
      const a=$('#fxAl'); if(a)a.scrollIntoView({behavior:'smooth',block:'center'}); else toast('مفيش تنبيهات دلوقتي'); return;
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
  /* مكسب فاتورة البيع وهي بتتكتب (سطر #dcGm على الشاشة بس): الخرطوم = وزنه × تكلفة الكيلو لنوعه (متوسط آخر ٦٠ يوم لحد يوم الفاتورة)،
     والتجارة = آخر سعر شراء لنفس الصنف والوحدة. الحسبة التقيلة متخزنة لحد ما البيانات تتغير */
  const mCache=new Map();
  function invMargin(side,date,lines,disc=0){
    const key=dataVer+'|'+date;
    if(!mCache.has(key)){
      if(mCache.size>8)mCache.clear();
      const f=addDays(date,-59), data=read(f,date), r=F.analyze(data,f,date);
      mCache.set(key,{rec:r.recipes,cfg:F.config(data.cfg),B:buys(date,data.matRules)});
    }
    const {rec,cfg,B}=mCache.get(key), W=getSet('fxW',null)||{}, old=icAll();
    let m=0,cov=0,tot=0,miss=0;
    for(const l of lines){
      const v=lineTot(l); if(!l.name||!v)continue; tot+=v;
      const pr=F.product(l,side,weightOf(l.name,l.unit,date,W,old),cfg);
      let c=null;
      if(pr&&pr.kg&&rec[pr.type]?.unit!=null)c=pr.kg*rec[pr.type].unit;
      else if(!pr){const h=(B.items.get(F.clean(l.name)+'|'+(l.unit||''))||[]).filter(x=>x[0]<=date).at(-1);if(h)c=h[1]*(+l.qty||0)}
      if(c==null){miss++;continue}
      cov+=v;m+=v-c;
    }
    if(disc&&tot)m-=disc*cov/tot;
    return {m:Math.round(m),cov,miss};
  }
  /* المخزون المتوقع بالكيلو يوم d (للجرد، مقارنة بس): {lo, hi} أو null */
  function estimate(d){
    const c=count(d); if(!c)return null;
    const f=addDays(c[0],1), r=F.analyze(read(f,d),f,d,{start:c[1]});
    if(r.residual==null)return null;
    const a=r.scenario??r.residual, b=r.residual;
    return {lo:Math.max(0,Math.round(Math.min(a,b))),hi:Math.max(0,Math.round(Math.max(a,b)))};
  }
  function syncLabel(){
    return syncErr?'تعذرت المزامنة':syncing?'جاري التحديث':db.cfg.lastSync?'آخر مزامنة '+dispDate(isoOf(db.cfg.lastSync))+' '+dispTime(db.cfg.lastSync):'من البيانات المحفوظة';
  }
  /* أيقونات الملخص (خط بلون الكلام، زي شكل الصورة اللي اختارها 14/12/2026) */
  const I={
    wallet:'<path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z"/><circle cx="16" cy="14.5" r="1.3"/>',
    users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
    truck:'<path d="M2 6h11v10H2z"/><path d="M13 9h4l4 4v3h-8z"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    coins:'<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
    cart:'<path d="M3 4h2l2.4 11h11L21 7H6.2"/><circle cx="9" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>',
    raw:'<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    store:'<path d="M3 21V9l9-5 9 5v12"/><path d="M7 21v-8h10v8M7 17h10"/>',
    factory:'<path d="M3 21V9l6 4V9l6 4V5h6v16z"/><path d="M7 17h2M12 17h2M17 17h2"/>',
    drop:'<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    color:'<path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.6-.2-1-.5-1.4-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.3A4.7 4.7 0 0 0 21 9.6C21 5.9 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
    bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    book:'<path d="M4 19V5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2zM20 19v2H6"/>',
    chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'
  };
  const ic=k=>'<i class="fxI" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+I[k]+'</svg></i>';
  const card=(id,icon,label,value,sub,cls='')=>button(id,ic(icon)+'<span>'+label+'</span><b>'+value+'</b>'+(sub?'<small>'+sub+'</small>':''),'fxCard '+cls);
  const box=(id,icon,label,value)=>button(id,ic(icon)+'<span>'+label+'</span><b>'+value+'</b>','fxBox');
  const line=(id,icon,label,value)=>button(id,ic(icon)+'<span>'+label+'</span><b>'+value+'</b>','fxLine');
  const dayName=t=>{try{return new Date(t+'T12:00:00').toLocaleDateString('ar-EG',{weekday:'long'})}catch(e){return ''}};
  function draw() {
    if(!db||document.body.dataset.pg!=='overview')return;
    const t=todayISO(),[f,u]=span(t,mode), c=capital(), target=$('#p-overview'),id=++version;
    const wait=mkCreds()?mkPending().length:0, clash=(db.cfg.clash||[]).filter(x=>!x.seen).length;
    const title={today:'النهارده',week:'الأسبوع',month:'الشهر',custom:'فترة'};
    const old=$('#fxBody')?.innerHTML||'', y=window.scrollY;   // الرسمة القديمة بتفضل لحد ما الجديدة تخلص، فالشاشة متنطش لفوق
    target.onclick=click;
    target.innerHTML='<div class="fxHead"><div><h2>ملخص المصنع</h2><small>'+dayName(t)+' '+dispDate(t)+' · '+button('set',syncLabel(),'fxStatus')+'</small></div>'+
      button('bell',ic('bell')+(wait+clash?'<b>'+(wait+clash>99?'99+':wait+clash)+'</b>':''),'fxBell'+(wait+clash?' has':''))+'</div>'+
      (wait?button('mkt','وارد مستني المراجعة · '+wait+' ‹','fxWarn'):'')+(clash?button('clash','تعارض بين جهازين · '+clash+' ‹','fxWarn'):'')+
      '<section class="fxHero">'+button('cash','<span class="fxHt">'+ic('wallet')+'إجمالي السيولة</span><strong>'+money(c.me+c.partner)+' <small>ج.م</small></strong>')+
      '<div class="fxPair">'+tile('cash','معايا',money(c.me))+tile('cash','مع '+MK_PN,money(c.partner))+'</div></section>'+
      '<div class="fxPair fxTop">'+card('capital','users','ليا عند العملاء',money(c.market+c.site),'السوق '+money(c.market)+' · المواقع '+money(c.site),'fxGreen')+
        card('sup','truck','عليّا للموردين',money(c.sup),'','fxRed')+'</div>'+
      '<div class="fxSec"><h3>حركة '+title[mode]+'</h3><div class="fxFilters">'+Object.keys(title).map(k=>button('period:'+k,title[k],k===mode?'fxOn':'')).join('')+'</div></div>'+
      '<div id="fxBody" aria-live="polite"'+(old?' class="fxOld"':'')+'>'+(old||'<p class="fxNote">جاري تجميع الحركات…</p>')+'</div>';
    if(old)window.scrollTo(0,y);
    requestAnimationFrame(()=>{
      if(!db||id!==version||document.body.dataset.pg!=='overview')return;
      const y2=window.scrollY;
      const c0=count(t), base=addDays(t,-59);
      const data=read([f,base,c0?addDays(c0[0],1):'1900-01-01'].sort()[0],t);
      const act=F.analyze(data,f,u), s=act.sums, r=stock(data,t), cost=F.analyze(data,base,t);
      const p=profitOf(f,u),sd=stockDiff(f,u)?.d||0;
      const short=r.scenario==null?'غير متاح':r.scenario<0?'عجز محتمل':'حوالي '+fmtQ(Math.round(r.scenario/100)/10)+' طن';
      const rates=cost.recipes, alerts=[];
      if(syncErr)alerts.push(button('set','راجع آخر مزامنة ‹','fxWarn'));
      const late=lateParties().length;
      if(late)alerts.push(button('activity',late+' حساب متأخر في السداد ‹','fxWarn'));
      if(r.unknown.length)alerts.push(button('missing',r.unknown.length+' حركة من غير وزن · '+money(r.sums.unknown)+' ج ‹','fxWarn'));
      if(r.scenario!=null && r.scenario<(r.sums.out||0)*7/Math.max(1,dayNo(t)-dayNo(r.from)+1))alerts.push(button('stock','المخزون التقديري أقل من أسبوع شغل ‹','fxWarn'));
      for(const [k,x] of Object.entries(cost.stats))if(x.kg>0&&rates[k]?.unit!=null&&x.value/x.kg<rates[k].unit)alerts.push(button('summaryMargin',F.types[k]+' · البيع أقل من التكلفة ‹','fxWarn'));
      const per=v=>cost.load!=null?money(v/cost.sums.out)+' ج':'—', ink=cost.sums.ink||0, color=cost.sums.color||0;
      $('#fxBody').classList.remove('fxOld');
      $('#fxBody').innerHTML=note(dispDate(f)+(f===u?'':' — '+dispDate(u)))+
        '<div class="fxThree">'+box('activity','coins','التحصيل',money(s.pay||0))+box('activity','cart','المبيعات',money(p.sales))+box('intake','raw','خام وارد كجم',fmtQ(s.incoming||0))+'</div>'+
        button('flow','باقي الحركة: المشتريات '+money(p.purch)+' · دفع موردين '+money(s.ppay||0)+' · خرج '+kg(s.out||0)+' ‹','fxMore')+
        button('stock',ic('store')+'<span>المخزون التقديري<b>'+short+'</b><small>النهارده، قبل الفاقد</small></span><i class="fxGo">‹</i>','fxStock')+
        '<section class="fxPanel fxCost"><h3>تكلفة الكيلو التقديرية <small>جنيه للكيلو · آخر ٦٠ يوم</small></h3><div class="fxThree">'+['pure','blend','site'].map(k=>tile('summaryCost',F.types[k],money(rates[k].unit))).join('')+'</div>'+
          line('summaryCost','factory','تشغيل المصنع',per(cost.total-cost.freight-ink-color))+line('summaryTruck','truck','النقل والعربية',per(cost.freight))+
          line('summaryCost','drop','أحبار ومذيبات',per(ink))+line('summaryCost','color','الصبغات والماستر',per(color))+'</section>'+
        '<section class="fxPanel"><h3>نتيجة الدفاتر · '+title[mode]+'</h3>'+button('reports',row('المصروفات',money(p.exp))+row('قبل الشركاء',money(p.before+sd))+row('بعد الشركاء والمساهمين',money(p.after+sd)))+
          note(sd?'تشمل فرق الجرد':'راجع الجرد لتأثير المخزون')+'</section>'+
        (alerts.length?'<div id="fxAl">'+alerts.join('')+'</div>':'')+
        '<section class="fxPanel"><h3>'+ic('chart')+' تقارير المصنع</h3>'+links()+button('reports','كل التقارير ‹','fxAll')+'</section>';
      if(window.scrollY!==y2)window.scrollTo(0,y2);
    });
  }
  function refresh(){if(db&&document.body.dataset.pg==='overview'&&!$('#mask.on'))draw()}
  function clear(){version++;$('#p-overview').innerHTML='';mode='today';period='60';start=end=''}
  return {draw,show,read,stock,links,click,refresh,clear,syncLabel,margin:invMargin,estimate};
})();
