'use strict';
// Derived UI only. Start with the last completed count, never write a forecast into a stocktake.
const Overview = (() => {
  const F=Factory;
  const button=(key,label,cls='')=>'<button type="button" class="'+cls+'" data-fx="'+key+'">'+label+'</button>';
  const money=v=>Number.isFinite(v)?fmtP(v):'—';
  const kg=v=>Number.isFinite(v)?fmtQ(v)+' كجم':'—';
  const pct=(v,total)=> total>0?Math.round(v/total*100)+'٪':'—';
  const row=(label,v,cls='')=>'<div class="fxRow '+cls+'"><span>'+label+'</span><b>'+v+'</b></div>';
  const note=s=>'<p class="fxNote">'+s+'</p>';
  const section=(title,html)=>'<section class="fxPanel"><h3>'+title+'</h3>'+html+'</section>';
  const sum=(list,fn)=>list.reduce((n,x)=>n+fn(x),0);
  const decisions={accuracy:'دقة توقع السيولة',allocation:'توزيع دفعات الموردين',profitability:'ربحية العملاء'};
  const keys={flow:'حركة الفترة',stock:'ميزان المصنع',raw:'الخامات والموردين',cost:'تكلفة الكيلو',truck:'النقل والعربية',margin:'مكسب الأصناف',clients:'السوق والمواقع',quote:'تسعير طلبية',trend:'تطور التكلفة',capital:'رأس المال والتحصيل',point:'نقطة التعادل',missing:'حركات للمراجعة',config:'بنود التكلفة',factory:'إعدادات المصنع'};
  /* صفحة «التقارير» (بطلبه 24/12/2026): تقارير المصنع في 4 مجموعات بدل ما كانت كلها على الرئيسية. أي تقرير جديد في keys/decisions لازم يتحط في مجموعة.
     config وfactory إعدادات، مكانهم صفحة الإعدادات (كارت «إعدادات المصنع») */
  const groups=[['الفلوس',['capital','accuracy','point']],['العملاء',['clients','profitability','quote']],['الموردين والخامات',['raw','allocation','supFlow']],['المصنع',['flow','stock','cost','margin','trend','truck','missing']]];
  let start='',end='',period='60',version=0;
  /* تصنيف الخامات اللي اختاره بإيده: fxMat الجديد بيكسب، والقديم (matMap) بيتنقل لوحده، و«بلاستيك» = خامة ونوعها بيتفهم من الاسم */
  function matRules() {
    const rules={}, old=getSet('matMap',null)||{};
    for(const [k,v] of Object.entries(old)) if(v==='color'||v==='copper'||v==='plastic'||v==='no') rules[F.clean(k)]=v;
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
      const p=P.get(e.party); if(!p||isGotTot(e))continue;   // وشغل أخدناه من عميل (isBuy): تكلفته آخر سعر أخدناه بيه
      for(const l of e.lines||[]) {
        const n=F.clean(l.name), u=F.clean(l.unit), q=+l.qty||0; if(!n||!q||!(l.price>0))continue;
        const k=n+'|'+(l.unit||''); if(!items.has(k))items.set(k,[]); items.get(k).push([e.date,l.price]);
        const g=F.material(n,rules), per=u==='طن'?1000:/^(كيلو|كجم|ك|kg|كيلوجرام)$/.test(u)&&l.price<500000?1:0;
        if((g==='pure'||g==='recycle')&&per&&p.sec==='sup'&&(!last[g]||last[g][0]<=e.date))last[g]=[e.date,l.price/per];
      }
    }
    for(const a of items.values())a.sort((x,y)=>x[0]<y[0]?-1:1);
    return {items,last:{pure:last.pure?.[1]??null,recycle:last.recycle?.[1]??null}};
  }
  /* المكن والتوسعة (30/12/2026): مصاريف المكان الجديد مش من تكلفة كيلو القديم، وفلوس المكن (دفعات البايعين ورد فلوس الشركا) مش من دفعات الموردين ولا مصاريف الأسبوع */
  const hasAst=()=>typeof astCalc==='function', newPart=x=>hasAst()&&x.type==='exp'?plAmt(x,'n'):0, isAst=x=>hasAst()&&isAstMv(x);
  function read(from,to,deep=false) {
    const docs=[],txs=[],closed=new Set(),wages=[],W=getSet('fxW',null)||{},old=icAll(),rules=matRules(),B=buys(to,rules);
    const cfg=F.config(getSet('fxCfg',null));
    /* فاتورة شرا بالإجمالي من غير بنود: خامة لو أغلب مشترياتنا من المورد ده خامات */
    const mostlyRaw=id=>{let n=0;for(const e of db.entries)if(!e.del&&e.kind==='pur'&&e.party===id)for(const l of e.lines||[])n+=(F.bought(F.clean(l.name),F.clean(l.unit),rules)?1:-1)*lineTot(l);return n>=0};
    for(const e of db.entries) {
      if(e.del||e.date>to||e.date<from||!['inv','rinv','pur','rpur','pay','ppay'].includes(e.kind))continue;
      const p=P.get(e.party);
      if(!p||p.noTot||isGave(e))continue;   // isGave: فلوس لعميل، مش دفعة مورد ولا تحصيل
      const [lines,discounts]=docShares(e), got=isGot(e);   // got: شغل أخدناه من عميل = مشتريات (side مورد)، وخامة بس لو اسمها خامة معروفة
      docs.push({id:e.id,date:e.date,side:got?'sup':p.sec,got,party:p.id,who:p.name,kind:e.kind,blank:e.mkNL,raw:p.sec==='sup'&&!lines.length&&e.kind==='pur'?mostlyRaw(p.id):undefined,value:Math.abs((e.dr||0)-(e.cr||0)),lines:lines.map((l,i)=>{
        const manual=weightOf(l.name,l.unit,e.date,W,old);
        let trade=null;
        if(deep&&p.sec!=='sup'&&!got&&!F.product(l,p.sec,manual,cfg)) {
          const h=(B.items.get(F.clean(l.name)+'|'+(l.unit||''))||[]).filter(x=>x[0]<=e.date).at(-1);
          if(h) trade=Math.round(h[1]*(+l.qty||0));
        }
        return {name:l.name,unit:l.unit,qty:l.qty,price:l.price,value:lineTot(l)-discounts[i],manual,trade};
      })});
    }
    for(const x of db.txs) {
      if(x.del||x.date>to||!(kwExp(x)||x.type==='inc'&&x.cat==='c_inc1'))continue;
      const there=newPart(x); if(there&&there===x.amt)continue;
      txs.push({date:x.date,cat:x.cat,catName:cName(x.cat),note:x.note,amt:x.amt-there,week:x.hs});
    }
    if(db.pay && payCreds()?.u===db.pay.u) for(const r of Object.values(db.pay.recs||{})) {
      if(r.k!=='lk'||r.del||!r.earned)continue;
      closed.add(r.thu);wages.push(...Object.entries(r.earned).map(([d,v])=>[d,v-((r.earnedN||{})[d]||0)]));   // أجور المكان الجديد (earnedN) بره كيلو القديم
    }
    return {docs,txs,closed,wages,labels:F.carriers(txs),overrides:getSet('fxCats',{}),cfg:getSet('fxCfg',null),matRules:rules,marks:getSet('fxMark',null)||{e:{},p:{}},last:B.last};
  }
  /* خامات فواتير معينة بالكيلو والنوع (صفحة «المكن والتوسعة»: اللي نزل المكان الجديد)، بنفس تصنيف ووزن ملخص المصنع */
  function rawsOf(list){
    const docs=list.map(e=>({id:e.id,date:e.date,side:'sup',party:e.party,who:P.get(e.party)?.name||'',kind:e.kind,raw:true,value:docTotal(e),lines:(e.lines||[]).map(l=>({name:l.name,unit:l.unit,qty:l.qty,price:l.price,value:lineTot(l)}))}));
    return F.analyze({docs,txs:[],closed:new Set(),wages:[],labels:[],overrides:{},cfg:getSet('fxCfg',null),matRules:matRules()},'1900-01-01','2999-12-31').raws;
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
      row('قيمة بمعدل شراء الخام فقط',r.scenario>=0&&r.scenario!==null&&s.incoming>0?money(r.scenario*((s.pureCost||0)+(s.recycleCost||0)+(s.plasticCost||0))/s.incoming):'—')+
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
    }).join('')+row('خروج غير محدد الخلطة',kg(s.noMix||0))+details(r.raws);
  }
  function costInfo(r) {
    const s=r.sums;
    const per=v=>r.load!=null?money(v/s.out)+' ج':'—', ink=s.ink||0, color=s.color||0;
    return section('نصيب الكيلو من المصاريف',row('تشغيل المصنع',per(r.total-r.freight-ink-color))+row('النقل والعربية',per(r.freight))+row('أحبار ومذيبات',per(ink))+row('الصبغات والماستر',per(color)))+
      Object.entries(F.costs).map(([k,label])=>row(label,money(s[k]||0))).join('')+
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
    return {me,partner,market,site,sup,ast:hasAst()?astCalc().owe:0,total:me+partner+market+site-sup};
  }
  function capitalInfo(c) {
    return row('معايا',money(c.me))+row('مع المندوب',money(c.partner))+row('السوق',money(c.market))+row('المواقع',money(c.site))+row('للموردين',money(c.sup))+row('قبل المخزون والمساهمين',money(c.total))+(c.ast?row('باقي للمكن (مش داخل فوق)',money(c.ast)):'')+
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
    const c=F.config(getSet('fxCfg',null)), rules=matRules(), names=new Map(), units=new Map(), auto=n=>F.bought(n,units.get(n)||'');
    for(const e of db.entries){ if(e.del||e.kind!=='pur')continue; const p=P.get(e.party); if(!p||p.sec!=='sup')continue;
      for(const l of e.lines||[]){const n=F.clean(l.name); if(n&&!(auto(n)&&names.has(n)))names.set(n,l.name),units.set(n,F.clean(l.unit))} }
    const list=[...names].filter(([n])=>rules[n]||auto(n)||F.byKg(units.get(n)))   // وأي حاجة بالكيلو حتى لو مش خامة، علشان يقدر يغيّرها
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
  function profitability(r){
    const balances=allBalances(), groups=new Map();
    function add(x,cost){
      if(x.side!=='mkt'&&x.side!=='site')return;
      if(!groups.has(x.party))groups.set(x.party,{id:x.party,name:x.who,sales:0,cost:0,margin:0,missing:0,returns:0});
      const g=groups.get(x.party);
      g.sales+=x.value;
      if(x.value<0)g.returns-=x.value;
      if(!Number.isFinite(cost))g.missing++;
      else {g.cost+=cost;g.margin+=x.value-cost}
    }
    for(const x of r.sold){
      const unit=r.recipes[x.type]?.unit;
      add(x,unit==null?null:x.kg*unit);
    }
    for(const x of r.trade)add(x,x.cost);
    for(const x of r.unknown)add(x,null);
    const list=[...groups.values()].sort((a,b)=>Number(!!a.missing)-Number(!!b.missing)||b.margin-a.margin);
    return note('بالترتيب حسب الربح التقديري بعد الخصومات والمرتجعات. الخراطيم بمتوسط تكلفة الفترة والتجارة بآخر شراء حتى البيع. لا يشمل التصنيع الخارجي والفواتير المستبعدة.')+
      (list.length?list.map(g=>{
        const partial=g.missing>0, info=settlement(g.id,r.from,r.to);
        return '<details><summary>'+esc(g.name)+' · '+(partial?'تكلفة ناقصة':(g.margin<0?'خسارة تقديرية ':'ربح تقديري ')+money(Math.abs(g.margin))+' ج')+'</summary>'+
          row('صافي البيع',money(g.sales))+row('قيمة المرتجعات',money(g.returns))+
          (partial?note('بنود أو فواتير من غير تكلفة معروفة: '+g.missing+'، خارج ترتيب الأرباح.') :
          row('التكلفة التقديرية',money(g.cost))+row('هامش الربح',pct(g.margin,g.sales)))+
          row('متوسط التحصيل',info.delay)+row('الرصيد الحالي',money(balances.get(g.id)||0))+
          button('party:'+esc(g.id),'كشف الحساب')+'</details>';
      }).join(''):note('مفيش مبيعات أو مرتجعات في الفترة دي.'));
  }

  // إعادة حساب صباح السبت قبل أي حركة. لا نستخدم الحركات اللاحقة في التوقع.
  function weeklyChecks(history,t,cfg){
    const checks=[];
    for(let i=1;i<=4;i++){
      const sat=addDays(weekStart(t),-7*i), fri=addDays(sat,6);
      const q=forecast(history.filter(x=>x.date<sat),sat,0,cfg);
      if(!q.weeks)continue;
      const actual={pay:0,exp:0,ppay:0};
      for(const x of history)if(x.date>=sat&&x.date<=fri&&Object.hasOwn(actual,x.kind))actual[x.kind]+=x.amt;
      checks.push({sat,fri,weeks:q.weeks,actual,expected:{pay:q.receipts,exp:q.spend+q.held+q.guess,ppay:q.need}});
    }
    return checks;
  }
  function accuracy(){
    const t=todayISO(), checks=weeklyChecks(cashHistory(t),t,liqCfg());
    if(!checks.length)return note('محتاجين أسبوعين كاملين على الأقل للمقارنة.');
    const labels={pay:'التحصيل',exp:'الصرف شامل الأقساط',ppay:'دفعات الموردين'};
    const fields=Object.keys(labels);
    return note('آخر ٤ أسابيع مكتملة. بنعيد تقدير صباح السبت بقواعد الالتزامات الحالية وبيانات ما قبل السبت. تعديل الدفاتر أو القواعد ممكن يغيّر النتيجة. الأسبوع اللي من غير حركات بيتحسب بصفر.')+
      section('متوسط حجم الخطأ بالجنيه · '+checks.length+' أسابيع',fields.map(k=>row(labels[k],money(sum(checks,w=>Math.abs(w.actual[k]-w.expected[k]))/checks.length))).join(''))+
      checks.map((w,i)=>'<details '+(i?'':'open')+'><summary>'+dispDate(w.sat)+' — '+dispDate(w.fri)+'</summary>'+
        note('مبني على '+w.weeks+' أسابيع سابقة'+(w.weeks<3?' · سجل قصير':''))+
        fields.map(k=>section(labels[k],row('المتوقع',money(w.expected[k]))+row('الفعلي',money(w.actual[k]))+
          row('الفعلي ناقص المتوقع',money(w.actual[k]-w.expected[k])))).join('')+'</details>').join('');
  }

  // التقسيم بالقروش على الرصيد المتبقي لتوزيع فروق التقريب بدون تجاوز الميزانية.
  function distribute(debts,budget){
    let total=sum(debts,x=>x), left=Math.min(total,Math.max(0,budget));
    return debts.map(d=>{
      const amount=total?Math.min(d,left,Math.round(left*(d/total))):0;
      total-=d;left-=amount;return amount;
    });
  }
  function allocation(){
    const {q}=liquidity(), t=todayISO();
    const suppliers=supplierComparison(weekStart(t),t)
      .map(({p,close,net,pay})=>({name:p.name,due:close,net,pay})).filter(x=>x.due>0).sort((a,b)=>b.due-a.due);
    if(!q.weeks)return note('السجل مش كفاية لتقدير المتاح للموردين.');
    if(!suppliers.length)return note('مفيش أرصدة مستحقة للموردين.');
    const target=Math.max(0,Math.min(q.need,q.available));
    const amounts=distribute(suppliers.map(x=>x.due),target);
    const total=sum(suppliers,x=>x.due);
    return note('تجربة مؤقتة من غير تسجيل دفعات. بنقسّم الأقل من المتاح واحتياج باقي الأسبوع بنسبة المديونية. راجع الأولويات والمواعيد قبل الدفع.')+
      row('المتاح بعد الحجوزات',money(q.available))+row('احتياج باقي الأسبوع',money(q.need))+
      (q.weeks<3?note('سجل قصير · التقدير ناقص'):'')+
      (q.unusual?note('فيه دفعات غير معتادة ممكن تغيّر التقدير.'):'')+
      '<div id="fxPlan" aria-live="polite"></div>'+button('allocation','استعادة الاقتراح')+
      note('عدّل المبلغ عشان تثبّته، وبعدها اختار توزيع الباقي. التعديلات بتتمسح لما تقفل.')+
      suppliers.map((p,i)=>'<div class="fxPanel"><label>'+esc(p.name)+' · '+pct(p.due,total)+' من الدين'+
        row('المستحق',money(p.due)+' ج')+row('صافي مسحوبات الأسبوع',money(p.net))+row('المدفوع الأسبوع ده',money(p.pay))+'الدفع بالجنيه<input class="inp" inputmode="decimal" data-due="'+p.due+'" value="'+amounts[i]/100+'"></label>'+
        '<label><input type="checkbox" data-pin> تثبيت المبلغ</label></div>').join('')+
      '<div id="fxRemaining" data-budget="'+q.available+'" data-target="'+target+'"></div>'+
      '<div class="fxLinks">'+button('split','توزيع باقي الخطة')+button('maximum','توزيع كل المتاح')+'</div>';
  }
  function updatePlan(e){
    const bottom=$('#fxRemaining');
    if(!bottom)return;
    let total=0,invalid=false,fixed=0;
    const free=[];
    for(const input of $$('.fxDetail [data-due]')){
      const pin=input.closest('.fxPanel').querySelector('[data-pin]');
      if(e?.target===input)pin.checked=true;
      const raw=input.value.trim();
      const s=normDigits(raw);
      const v=Math.round(Number(s)*100);
      const bad=/[٬,،]/.test(raw)||!/^\d+(\.\d{0,2})?$/.test(s)||!Number.isSafeInteger(v)||v>Number(input.dataset.due);
      input.setAttribute('aria-invalid',String(bad));
      if(bad)invalid=true;
      else {total+=v;if(pin.checked)fixed+=v;else free.push(input)}
    }
    const budget=Number(bottom.dataset.budget);
    if(!invalid&&(e==='split'||e==='maximum')){
      const goal=e==='split'?Number(bottom.dataset.target):Math.max(0,budget);
      const values=distribute(free.map(x=>Number(x.dataset.due)),goal-fixed);
      free.forEach((x,i)=>x.value=values[i]/100);
      if(fixed>goal)toast('المبالغ المثبتة أكبر من الهدف');
      return updatePlan();
    }
    const left=budget-total;
    const html=invalid?note('اكتب مبلغ من صفر لحد المستحق لكل مورد، من غير فواصل آلاف وبحد أقصى رقمين بعد العلامة العشرية.') :
      row('إجمالي الخطة',money(total))+row(left<0?'عجز بعد الخطة':'المتبقي بعد الخطة',money(Math.abs(left)),left<0?'fxRed':'');
    $('#fxPlan').innerHTML=bottom.innerHTML=html;
  }
  function show(key) {
    if(key==='accuracy'||key==='allocation'){
      modal('<div class="fxDetail"><div class="fxBar"><h2>'+(decisions[key]||keys[key])+'</h2>'+button('close','إغلاق')+'</div>'+(key==='accuracy'?accuracy():allocation())+'</div>',true);
      $('#modal').scrollTop=0;
      const box=$('.fxDetail');box.onclick=click;
      if(key==='allocation'){box.oninput=updatePlan;updatePlan()}
      return;
    }
    const t=todayISO(), c=count(t);
    const [a,b]=span(t,period), f=key==='stock'&&c?addDays(c[0],1):a, u=key==='stock'?t:b;
    const data=read(key==='trend'?addDays(f,-(dayNo(u)-dayNo(f)+1)):f,u,key==='margin'||key==='profitability');
    const r=key==='stock'?stock(data,t):F.analyze(data,f,u);
    const s=r.sums;
    const views={profitability:()=>profitability(r),flow:()=>{const p=profitOf(f,u);return button('moves:sales',row('المبيعات ‹',money(p.sales)),'fxTap')+button('moves:pay',row('التحصيل ‹',money(s.pay||0)),'fxTap')+row('المشتريات',money(p.purch))+row('دفعات الموردين',money(s.ppay||0))+row('خام وارد',kg(s.incoming||0))+row('خرج كله',kg(s.out||0))+row('خرج للسوق',kg(s.mktOut||0))+row('خرج للمواقع',kg(s.siteOut||0))+row('تسليم للموردين',kg(s.supOut||0))+row('قيمة تسليم الموردين',money(s.settled||0))+details(r.sold,'الخروج')+details(r.pay,'الدفعات والتحصيل')+details(r.unknown,'مبيعات بدون وزن')+details(r.raws,'الخامات')},stock:()=>stockInfo(r),cost:()=>costInfo(r),raw:()=>rawInfo(r),quote:()=>priceForm(r),margin:()=>margin(r),clients:()=>clientInfo(r),config,capital:()=>capitalInfo(capital()),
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
    modal('<div class="fxDetail"><div class="fxBar"><h2>'+(decisions[key]||keys[key])+'</h2>'+button('close','إغلاق')+'</div>'+filters+views[key]()+'</div>',true);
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
      period='custom';show(key);
    };
  }
  /* مشتريات فترة: raws = الخامات بالفلوس (حتى اللي وزنها مش معروف)، وothers = باقي المشتريات. raw + rest = كل فواتير الشرا بعد المرتجع (فحص البيانات ١٦) */
  function purchases(from,to,data=read(from,to)){
    const a=F.analyze(data,from,to), raws=a.raws||a.materials, others=a.others||[];
    return {raws,others,raw:sum(raws,x=>x.value),rest:sum(others,x=>x.value)};
  }
  /* «اشتريت خامات» من جوه (24/12/2026، «مش عارف مربع الخامات ده بناء على إيه»): كل بند خامة بمورده، وإجمالي كل نوع، وتحتهم باقي المشتريات،
     فأي فاتورة شرا لازم تبان هنا. الإجمالي = رقم المربع بالقرش، والخامات + الباقي = كل فواتير الشرا بعد المرتجع */
  function rawDetail(from,to){
    const a=purchases(from,to), {raw,rest}=a;
    const names={pure:'بيور',recycle:'مبلور وكسر ومخرز',copper:'نحاس',color:'صبغات وماستر',plastic:'خامات تانية'};
    const kinds=Object.keys(names).filter(k=>a.raws.some(x=>x.key===k));
    const rows=list=>list.slice().sort((x,y)=>y.date.localeCompare(x.date)).map(x=>
      row(esc(x.who)+'<small>'+dispDate(x.date)+' · '+esc(x.name)+(x.kg?' · '+kg(Math.abs(x.kg)):'')+(x.value<0?' · مرتجع':'')+'</small>',money(x.value)+' ج')).join('');
    modal('<div class="fxDetail"><div class="fxBar"><h2>اشتريت خامات</h2>'+button('close','إغلاق')+'</div>'+
      note(dispDate(from)+(from===to?'':' — '+dispDate(to)))+row('الإجمالي',money(raw)+' ج')+
      (kinds.length>1?kinds.map(k=>row(names[k],money(sum(a.raws.filter(x=>x.key===k),x=>x.value))+' ج','fxSub')).join(''):'')+
      (a.raws.length?section('الفواتير',rows(a.raws)):note('مفيش خامات في الفترة دي'))+
      (a.others.length?'<details><summary>مشتريات مش خامات · '+money(rest)+' ج</summary>'+rows(a.others)+'</details>'+row('كل اللي اشتريته',money(raw+rest)+' ج'):'')+
      note('محسوب من كل فواتير الشرا بعد المرتجع. أي حاجة بالكيلو أو الطن بتتحسب خامة، إلا بضاعة التجارة (سلك، كابلات، سوستة، مواسير) واللفف الجاهزة. لو صنف في مكان غلط غيّره من الإعدادات، «إعدادات المصنع»، «تصنيف الخامات».')+'</div>',true);
    $('.fxDetail').onclick=click;
  }
  // نفس حدود الكارت. كل فاتورة أو دفعة في سطر مستقل، من غير أرصدة الحسابات.
  function movementDetail(kind,from,to,weekly){
    if(kind==='raw')return rawDetail(from,to);
    const title={sales:'فواتير البيع',pay:'تحصيل العملاء',ppay:'دفعات الموردين'}[kind];
    const list=[],other=[];
    if(kind==='sales'){
      // نفس صافي tradeSums وcashSums. فرق الصافي يفضل مقفول لحد ما يطلبه.
      for(const e of db.entries){
        if(e.del||e.date<from||e.date>to||!SALE_K.has(e.kind))continue;
        const p=P.get(e.party);
        if(!p||p.noTot||p.sec==='sup')continue;   // شغل أخدناه من عميل (pur) مش في SALE_K
        const invoice=e.kind==='inv';
        (invoice?list:other).push({date:e.date,who:p.name,value:(e.dr||0)-(e.cr||0),
          label:invoice?'':e.kind==='rinv'?'مرتجع':'تسوية'});
      }
      for(const x of db.txs){
        if(x.del||x.date<from||x.date>to||x.cat!=='c_inc1'||x.type==='tr'||x.iv||x.pt||isJm(x))continue;
        other.push({date:x.date,who:x.note||'بيع كاش',label:x.note?'بيع كاش':'',value:x.amt});
      }
    }else if(!weekly){
      for(const x of F.analyze(read(from,to),from,to).pay)if(x.name===kind)list.push(x);
    }else{
      for(const x of fbMoves(from,to).R){
        if(x.m.src==='pay'&&x.m.r.kind===kind&&!isGave(x.m.r))
          list.push({date:x.date,who:P.get(x.party)?.name||'حساب بدون اسم',value:x.amt});
      }
    }
    const rows=items=>items.sort((a,b)=>b.date.localeCompare(a.date)).map(x=>
      row(esc(x.who)+'<small>'+dispDate(x.date)+(x.label?' · '+esc(x.label):'')+'</small>',money(x.value)+' ج')).join('');
    const total=sum(list,x=>x.value),delta=sum(other,x=>x.value);
    modal('<div class="fxDetail"><div class="fxBar"><h2>'+title+'</h2>'+button('close','إغلاق')+'</div>'+
      note(dispDate(from)+(from===to?'':' — '+dispDate(to)))+
      row(other.length?'صافي المبيعات':'الإجمالي',money(total+delta)+' ج')+
      (other.length?row('إجمالي الفواتير',money(total)+' ج'):'')+
      (list.length?rows(list):note(kind==='sales'?'مفيش فواتير بيع في الفترة دي':'مفيش حركات في الفترة دي'))+
      (other.length?'<details><summary>فرق الصافي · '+money(delta)+' ج</summary>'+rows(other)+'</details>':'')+'</div>',true);
    $('.fxDetail').onclick=click;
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
    if(id==='split'||id==='maximum')return updatePlan(id);
    if(id==='liquidity')return cashDetail();
    if(id.startsWith('weekly:')||id.startsWith('moves:')){
      const weekly=id.startsWith('weekly:');
      const [from,to]=span(todayISO(),weekly?'week':period);
      return movementDetail(id.split(':')[1],from,to,weekly);
    }
    if(id==='clash')return clashModal();
    if(id==='late'){const b=allBalances();hkLateIds=lateParties().map(p=>p.id).sort((x,y)=>(b.get(y)||0)-(b.get(x)||0));return hkLateModal()}   // نفس نافذة «متأخرين» اللي في كارت العملاء
    if(id==='supFlow')return supRepModal();
    if(id.startsWith('party:')){closeModal();go('p/'+id.slice(6));return}
    if(id==='market'||id==='site'){tab=id==='market'?'mkt':'site';$('#hSearch').value='';go('home');return}
    if(id==='reports'){repKind='home';go('rep');return}
    if(id==='profit'){repKind='profit';repMode='month';repMonth=todayISO().slice(0,7);go('rep');return}
    if(id==='summaryMargin'){period='60';return show('margin')}
    if(Object.hasOwn(keys,id)||Object.hasOwn(decisions,id))return show(id);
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
  /* حالة المزامنة جنب التاريخ: [لون النقطة، الكلام]، واللون نفس نقطة الشريط اللي فوق (syncDot) علشان ميقولوش حاجتين مختلفتين.
     sync() بيحدّثها من غير ما الصفحة تترسم (renderSyncBox) */
  function syncState(){
    const at=db.cfg.lastSync, d=$('#bSyncM')?.classList, st=d?.contains('ok')?'ok':d?.contains('bad')?'bad':'';
    return [st,syncing?'بيتحدّث…':syncErr?'مش واصل دلوقتي':at?'اتحدّث '+(isoOf(at)===todayISO()?dispTime(at):dispDate(isoOf(at))):'محفوظ على الجهاز'];
  }
  function sync(){const el=$('#p-overview .fxStatus');if(el&&db)[el.dataset.s,el.textContent]=syncState()}
  /* أيقونات مربعات الأسبوع (خط بلون الكلام) */
  const I={
    truck:'<path d="M2 6h11v10H2z"/><path d="M13 9h4l4 4v3h-8z"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    coins:'<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
    cart:'<path d="M3 4h2l2.4 11h11L21 7H6.2"/><circle cx="9" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>',
    raw:'<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'
  };
  const ic=k=>'<i class="fxI" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+I[k]+'</svg></i>';
  /* الرقم الكبير: بالقرش زي ما هو، ولو طويل (ملايين بقروش) خطه درجة أصغر علشان ميتقطعش */
  const big=(v,ok=true)=>{const x=ok?money(v):'—';return '<b'+(x.length>10?' class="fxLong"':'')+'>'+x+'</b>'};
  const dayName=t=>{try{return new Date(t+'T12:00:00').toLocaleDateString('ar-EG',{weekday:'long'})}catch(e){return ''}};
  /* ====== السيولة لحد الجمعة (بطلبه 16/12/2026): عرض بس، والإعداد الوحيد fxLiquidity (الالتزامات والحد الأدنى) ======
     النقد من الخزنتين (fbMoves: التحويلات وتسوية الجرد ومصاريف حسن اللي من غير خزنة برّه). متضيفش مرتبات مستحقة على الطلعات.
     اسم الالتزام بيتوحّد قبل المقارنة (أ/إ/آ = ا، ة = ه، ى = ي، من غير تشكيل ولا مدّ ولا مسافات ولا كلمات الدفع نفسها)،
     فـ«قسط جمعية أم أحمد» و«جمعيه ام  احمد» واحد. الأسامي المختلفة بتفضل مختلفة: مفيش تخمين، والربط بين اسمين بإيده بس (alias) */
  const FILL=new Set(['قسط','القسط','اقساط','دفع','دفعه','دفعنا','دفعت','قبض','قبضنا','قبضت','سداد','تسديد','بتاع','بتاعه','بتاعت']);
  const nameKey=s=>normDigits(s).toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g,'')
    .replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي')
    .split(/[^\p{L}\p{N}]+/u).filter(w=>w&&!FILL.has(w)&&!/^(و?ال|و)?جمعي/.test(w)).join('');
  const canon=k=>{const p=String(k||'').split('|');return p.length<2?String(k||''):p.slice(0,-1).join('|')+'|'+nameKey(p.at(-1))};
  const keysOf=r=>[canon(r.key),...(r.alias||[]).map(a=>canon(a.key))];
  const isJmKey=k=>String(k||'').startsWith('جمعية');
  const jmName=s=>/جمعي/.test(s)?s:'جمعية '+s;
  const nice=s=>String(s||'').replace(/^\s*(قسط|دفع[هة]?|سداد|تسديد)\s+/,'').trim()||String(s||'');
  const liqCfg=()=>{const c=getSet('fxLiquidity',{})||{};return {...c,rules:(c.rules||[]).map(r=>({...r,key:canon(r.key)}))}};
  /* القسط بيتحسب من أي دفعة بنفس الاسم من قبل ميعاده بشوية (اللي بيدفع بدري يوم أو اتنين) أو بعده، فالقسط اللي اتدفع عمره ما يتحجز تاني */
  const creditFrom=r=>addDays(r.due,r.cycle==='week'?-3:-14);
  function cashHistory(t,since){
    const rules=liqCfg().rules, known=new Set(rules.flatMap(keysOf));
    const from=since||rules.reduce((d,r)=>!r.off&&r.due&&creditFrom(r)<d?creditFrom(r):d,addDays(t,-126));
    const series=new Map();
    const rows=fbMoves(from,t).R.map(({m,date,amt})=>{
      const x=m.r, cat=cName(x.cat);
      let kind=m.src==='pay'?x.kind:x.type;
      if(m.src==='pay'&&isGave(x))kind='gave';   // فلوس اديناها لعميل: بتنزل من النقد بس، مش من دفعات الموردين ولا المصاريف
      if(isAst(x))kind='ast';   // المكن والتوسعة: بتنزل من النقد بس، والقسط الجاي بيتحجز لوحده (extra)
      if(kind==='inc'&&x.cat==='c_inc1'&&!isJm(x))kind='cs';   // البيع الكاش الفعلي: بيدخل حسبة الاحتياطي بس، مش «التحصيل»
      const label=String(x.note||cat||'').trim(), text=label+' '+cat;
      const group=isJm(x)?'جمعية':/إيجار|ايجار/.test(text)?'إيجار':/كهرب/.test(text)?'كهرباء':'';
      const key=group?group+'|'+nameKey(x.note||''):'';
      if(!key&&kind==='exp'&&x.note){
        const id='دوري|'+x.cat+'|'+nameKey(label);
        if(!series.has(id))series.set(id,[]);
        series.get(id).push({date,amt,id:x.id});
      }
      return {date,amt,kind,key,label,id:x.id};
    });
    // Suggest other regular bills only after three matching instalments.
    const byId=new Map();
    for(const [key,list] of series){
      list.sort((a,b)=>b.date.localeCompare(a.date));
      const [a,b,c]=list;
      const gaps=c?[dayNo(a.date)-dayNo(b.date),dayNo(b.date)-dayNo(c.date)]:[];
      const regular=c&&a.amt===b.amt&&b.amt===c.amt&&
        (gaps.every(n=>n>=6&&n<=8)||gaps.every(n=>n>=26&&n<=33));
      if(regular||known.has(key))for(const x of list)byId.set(x.id,key);
    }
    for(const x of rows)if(x.kind==='exp'&&byId.has(x.id))x.key=byId.get(x.id);
    return rows;
  }
  /* للفحص: تحصيل ودفعات وبيع كاش الأسبوع من نفس الطريق (lib/doctor.js بيقارنها بجمع الدفعات نفسها) */
  function cashWeek(t){const o={pay:0,ppay:0,cs:0};for(const x of cashHistory(t,weekStart(t)))if(x.kind in o)o[x.kind]+=x.amt;return o}
  function nextDue(d,cycle,anchor){
    if(cycle==='week')return addDays(d,7);
    const first=addDays(d.slice(0,7)+'-01',32).slice(0,7)+'-01';
    const last=addDays(addDays(first,32).slice(0,7)+'-01',-1);
    return addDays(first,Math.min(+anchor.slice(-2),+last.slice(-2))-1);
  }
  function forecast(history,t,cash,cfg={}){
    const start=weekStart(t), end=addDays(start,6), groups=new Map(), days=new Map(), ck=new Map();
    const rules=(cfg.rules||[]).map(r=>({...r,key:canon(r.key)})), suggestions=[], pending=[], turns=[], unsure=[];
    const known=new Set(rules.flatMap(keysOf)), active=new Set(rules.filter(r=>!r.off).flatMap(keysOf));
    const cn=k=>{if(!ck.has(k))ck.set(k,canon(k));return ck.get(k)};
    const empty=()=>({pay:0,ppay:0,exp:0,cs:0,all:0});
    const day=d=>days.get(d)||empty();
    let first=t;
    for(const x of history){
      if(x.date>t)continue;
      if(x.date<first)first=x.date;
      const b=day(x.date);days.set(x.date,b);
      if(x.kind==='exp')b.all+=x.amt;
      const key=x.key?cn(x.key):'';
      if(key&&x.kind==='exp'){
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(x);
        /* الجمعية مبتدخلش متوسط الصرف أبداً: متأكدة = قسطها محجوز، مش متأكدة = قسطها الجاي محجوز مؤقت (unsure)، فمفيش خصم مرتين */
        if(!active.has(key)&&!isJmKey(key))b.exp+=x.amt;
      }else if(x.kind==='exp'||x.kind==='pay'||x.kind==='ppay'||x.kind==='cs')b[x.kind]+=x.amt;
    }
    for(const [key,list] of groups){
      if(known.has(key)||!list.some(x=>x.date>=addDays(t,-65)))continue;
      list.sort((a,b)=>a.date.localeCompare(b.date));
      /* أسبوعي لو أغلب آخر 3 فروق أسبوع (قسط اتدفع بدري أو متأخر يوم أو اتنين مبيقلبهاش شهري) */
      const last=list.at(-1), gs=list.slice(-4).slice(1).map((x,i)=>dayNo(x.date)-dayNo(list.slice(-4)[i].date));
      const cycle=gs.length&&gs.filter(n=>n>=5&&n<=9).length*2>=gs.length?'week':'month', s={key,name:nice(last.label),amount:last.amt,cycle,due:nextDue(last.date,cycle,last.date)};
      suggestions.push(s);
      if(isJmKey(key))for(let d=s.due;d<=end;d=nextDue(d,cycle,s.due))if(d>=start)unsure.push({key,name:s.name,date:d,amt:s.amount});
    }
    const late=new Map();
    for(const r of rules){
      if(r.off||!r.due)continue;
      if(r.turn>=t&&r.turn<=end)turns.push({name:r.name,date:r.turn});
      const from=creditFrom(r), paid=keysOf(r).flatMap(k=>groups.get(k)||[]).filter(x=>x.date>=from&&!r.excluded?.includes(x.id));
      let credit=sum(paid,x=>x.amt);
      for(let d=r.due;d<=end&&(!r.end||d<=r.end);d=nextDue(d,r.cycle,r.due)){
        if(credit<r.amount){
          const x={key:r.key,name:r.name,date:d,amt:r.amount-credit,late:d<t};
          pending.push(x);
          if(x.late){const o=late.get(r.key)||{key:r.key,name:r.name,date:d,amt:0};o.amt+=x.amt;late.set(r.key,o)}
        }
        credit=Math.max(0,credit-r.amount);
      }
    }
    for(const x of cfg.extra||[])if(x.date<=end)pending.push({key:'مكن|'+x.id,name:x.name,date:x.date,amt:x.amt,late:x.date<t});   // أقساط المكن (astDue)
    pending.sort((a,b)=>a.date.localeCompare(b.date));unsure.sort((a,b)=>a.date.localeCompare(b.date));
    const weeks=[];
    for(let i=1;i<=8;i++){
      const sat=addDays(start,-7*i);
      if(sat<first)break;
      weeks.push(Array.from({length:7},(_,j)=>day(addDays(sat,j))));
    }
    const mean=fn=>weeks.length?Math.round(sum(weeks,fn)/weeks.length):0;
    const offset=dayNo(t)-dayNo(start), current=Array.from({length:offset+1},(_,i)=>day(addDays(start,i)));
    const paid=sum(current,x=>x.ppay), collected=sum(current,x=>x.pay);
    const daily=[];
    for(let i=offset;i<7;i++){
      const done=i===offset?day(t):empty();
      daily.push({date:addDays(start,i),exp:Math.max(0,mean(w=>w[i].exp)-done.exp),pay:Math.max(0,mean(w=>w[i].pay)-done.pay)});
    }
    const spend=sum(daily,x=>x.exp), receipts=sum(daily,x=>x.pay);
    /* الاحتياطي: أكبر عجز في أول الأسبوع قبل ما الداخل (تحصيل العملاء + البيع الكاش الفعلي) يغطي المصاريف */
    const gaps=weeks.map(w=>{
      let net=0,peak=0;
      for(const b of w){net+=b.all;peak=Math.max(peak,net);const got=b.pay+b.cs;net-=got;if(net<=0&&got)break}
      return peak;
    }).sort((a,b)=>a-b);
    const reserve=Math.max(cfg.floor||0,gaps[Math.floor(gaps.length*.75)]||0);
    const target=mean(w=>sum(w,x=>x.ppay)), need=Math.max(0,target-paid);
    const held=sum(pending,x=>x.amt), guess=sum(unsure,x=>x.amt), available=cash-spend-held-guess-reserve;
    const unusual=weeks.length>0&&(weeks.some(w=>sum(w,x=>x.ppay)>target*2)||paid>target*2);
    return {daily,weeks:weeks.length,paid,collected,spend,receipts,reserve,need,held,guess,available,
      balance:available-need,pending,unsure,late:[...late.values()],turns,suggestions,unusual};
  }
  const withAst=(cfg,t)=>hasAst()?{...cfg,extra:astDue(addDays(weekStart(t),6))}:cfg;
  const liquidity=()=>{
    const t=todayISO(), c=capital(), cfg=liqCfg();
    return {cfg,q:forecast(cashHistory(t),t,c.me+c.partner,withAst(cfg,t))};
  };
  /* للفحص الأسبوعي: أقساط متأكدة ميعادها عدّى ومتدفعتش (غالباً اتدفعت بوصف تاني) */
  function lateList(t){const cfg=liqCfg();return cfg.rules.some(r=>!r.off)?forecast(cashHistory(t),t,0,cfg).late:[]}
  const gapLabel=q=>!q.weeks?'الفرق المتوقع':q.balance<0?'عجز متوقع':q.balance>0?'فائض متوقع':'الفرق المتوقع';
  /* العجز كبير وأحمر والفائض كبير وأخضر (بطلبه 16/12/2026) */
  const gapRow=(q,unit='')=>q.weeks?'<div class="fxRow fxGap'+(q.balance<0?' neg':q.balance>0?' pos':'')+'"><span>'+gapLabel(q)+'</span><b>'+money(Math.abs(q.balance))+unit+'</b></div>':row(gapLabel(q),'—');
  /* تحذيرات بالأحمر: الجمعية اللي لسه متأكدتش (قيمتها وأثرها على المتاح) والقسط المتأخر */
  function liqWarn(q){
    const out=q.suggestions.filter(s=>isJmKey(s.key)).map(s=>{
      const h=sum(q.unsure.filter(x=>x.key===s.key),x=>x.amt);
      return '«'+esc(jmName(s.name))+'» مش متأكدة · '+(h?money(h)+' ج متخصومة من المتاح لحد ما تأكدها':'قسطها '+money(s.amount)+' ج مش مستحق الأسبوع ده');
    }).concat(q.late.map(x=>'قسط «'+esc(x.name)+'» متأخر من '+dispDate(x.date)+' · '+money(x.amt)+' ج محجوز. لو اتدفع بوصف تاني اربطه'));
    return out.length>3?out.slice(0,3).concat('و'+(out.length-3)+' كمان'):out;
  }
  function cashDetail(){
    const {cfg,q}=liquidity(), rules=[...cfg.rules,...q.suggestions], jm=cfg.rules.filter(r=>!r.off&&isJmKey(r.key));
    const tail=k=>k.slice(k.indexOf('|')+1);
    const form=(r,i)=>{
      const sug=!r.since&&!r.off, h=sug?sum(q.unsure.filter(x=>x.key===r.key),x=>x.amt):0;
      const like=sug&&isJmKey(r.key)?jm.filter(x=>keysOf(x).some(k=>{const a=tail(k),b=tail(r.key);return a&&b&&(a.includes(b)||b.includes(a))})):[];
      return '<details class="fxPlan"><summary>'+esc(r.name)+' · '+(r.off?'متوقف':!sug?'مؤكد':h?'للتأكيد · محجوز مؤقت '+money(h):'للتأكيد')+'</summary>'+
      (sug&&isJmKey(r.key)&&jm.length?'<label>دي نفس جمعية متأكدة؟ (اسمها اتكتب بشكل تاني)<select class="inp" name="link"><option value="">لا، جمعية لوحدها</option>'+jm.map(x=>'<option value="'+esc(x.key)+'">نفس «'+esc(x.name)+'»</option>').join('')+'</select></label>'+
        (like.length?note('ممكن تكون نفس «'+esc(like[0].name)+'». اختارها فوق لو هي، ومتختارش لو جمعية تانية.'):''):'')+
      '<label>الاسم<input class="inp" name="title" maxlength="80" value="'+esc(r.name)+'"></label>'+
      '<label>القسط بالجنيه<input class="inp" name="amt" inputmode="decimal" value="'+r.amount/100+'"></label>'+
      '<label>التكرار<select class="inp" name="cycle"><option value="month">شهري</option><option value="week" '+(r.cycle==='week'?'selected':'')+'>أسبوعي</option></select></label>'+
      '<label>أول قسط في الخطة<input class="inp" name="due" type="date" value="'+esc(r.due)+'"></label>'+
      '<label>آخر قسط<input class="inp" name="end" type="date" value="'+esc(r.end||'')+'"></label>'+
      (isJmKey(r.key)?'<label>دور القبض (للتذكير بس)<input class="inp" name="turn" type="date" value="'+esc(r.turn||'')+'"></label>':'')+
      (r.alias?.length?note('مربوط بيها: '+r.alias.map(a=>'«'+esc(a.name)+'»').join('، '))+button('unlink:'+i,'فك الربط'):'')+
      button('rule:'+i,'تأكيد وحفظ')+button('stop:'+i,'إيقاف الحجز')+'</details>';
    };
    const alarm=liqWarn(q), hints=[];
    if(q.weeks<3)hints.push('سجل قصير · التقدير ناقص');
    if(q.suggestions.some(x=>!isJmKey(x.key)))hints.push('التزامات محتاجة تأكيد');
    if(q.unusual)hints.push('دفعات غير معتادة راجع مواعيدها');
    modal('<div class="fxDetail"><div class="fxBar"><h2>السيولة لحد الجمعة</h2>'+button('close','إغلاق')+'</div>'+
      alarm.map(x=>'<p class="fxNote fxAlarm">'+x+'</p>').join('')+
      hints.map(x=>note(x)).join('')+row('النقد الحالي',money(q.available+q.spend+q.held+q.guess+q.reserve))+row('صرف متوقع باقي الأسبوع',money(q.spend))+
      row('أقساط محجوزة',money(q.held))+q.pending.map(x=>row(esc(x.name)+' · '+dispDate(x.date)+(x.late?' · متأخر':''),money(x.amt))).join('')+
      (q.unsure.length?row('جمعيات مش متأكدة (محجوزة مؤقت)',money(q.guess))+q.unsure.map(x=>row(esc(x.name)+' · '+dispDate(x.date),money(x.amt))).join(''):'')+
      row('احتياطي أول الأسبوع الجاي',money(q.reserve))+row('المتاح للموردين',q.weeks?money(q.available):'—')+
      row('المتبقي المتوقع للموردين',q.weeks?money(q.need):'—')+gapRow(q)+
      note('تقدير من '+q.weeks+' أسابيع كاملة. احتياج الموردين متوسط دفعات الأسبوع ناقص اللي اتدفع. التحصيل المتوقع مش داخل في المتاح، والاحتياطي محسوب على التحصيل والبيع الكاش الفعلي.')+
      q.turns.map(x=>row('دور قبض '+esc(x.name),dispDate(x.date))).join('')+row('تحصيل متوقع',money(q.receipts))+'<details><summary>توقع كل يوم</summary>'+q.daily.map(d=>row(dayName(d.date),'صرف '+money(d.exp)+' · تحصيل '+money(d.pay))).join('')+'</details>'+
      '<label>أقل احتياطي بالجنيه<input id="fxFloor" class="inp" inputmode="decimal" value="'+(cfg.floor||0)/100+'"></label>'+button('floor','حفظ الحد الأدنى')+
      section('الالتزامات الدورية',note('راجع المواعيد والمبالغ. الجمعية اللي لسه متأكدتش قسطها الجاي محجوز مؤقت لحد ما تأكدها. استخدم نفس وصف الحركة عند الدفع. القبض مش بيتحسب قسط.')+
      rules.map(form).join(''))+'</div>',true);
    $('.fxDetail').onclick=e=>{
      const id=e.target.closest('[data-fx]')?.dataset.fx;
      if(!id)return;
      if(id==='close'){closeModal();refresh();return}
      const base=liqCfg();
      if(id==='floor'){
        const value=$('#fxFloor').value.trim();
        if(!Number.isSafeInteger(toP(value))||!/^\d+(\.\d{1,2})?$/.test(normDigits(value)))return toast('راجع مبلغ الاحتياطي');
        putSet('fxLiquidity',{...base,floor:toP(value)});
      }else{
        const [act,i]=id.split(':'), r=rules[+i], box=e.target.closest('details');
        if(!r||!['rule','stop','unlink'].includes(act))return;
        const val=n=>box.querySelector('[name='+n+']')?.value.trim()||'';
        const keep=base.rules.filter(x=>x.key!==r.key);
        if(act==='unlink'){
          putSet('fxLiquidity',{...base,rules:[...keep,{...r,alias:[]}]});
        }else if(act==='rule'&&val('link')){
          const to=base.rules.find(x=>x.key===val('link'));
          if(!to)return toast('الجمعية دي مش موجودة');
          putSet('fxLiquidity',{...base,rules:[...base.rules.filter(x=>x.key!==to.key),{...to,alias:[...(to.alias||[]).filter(a=>a.key!==r.key),{key:r.key,name:r.name}]}]});
        }else{
          let next={...r,off:true};
          if(act==='rule'){
            const due=val('due'),end=val('end'),amount=toP(val('amt')),name=val('title');
            if(!name||!Number.isSafeInteger(amount)||!(amount>0)||!due||(end&&end<due)||due<'2000-01-01')return toast('راجع الاسم والقسط والتواريخ');
            next={key:r.key,name,amount,cycle:val('cycle'),due,end,turn:val('turn'),since:r.since&&!r.off?r.since:todayISO(),alias:r.alias||[]};
          }
          putSet('fxLiquidity',{...base,rules:[...keep,next]});
        }
      }
      closeModal();refresh();cashDetail();
    };
  }
  /* الرئيسية (شكل المربعات، بطلبه 24/12/2026): شاشة واحدة بتجاوب على 4 أسئلة بس، معاه كام، ليه وعليه كام، الأسبوع ده عمل إيه (وتحت كل رقم
     نفس الأيام من الأسبوع اللي فات)، ويقدر يدفع للموردين كام لحد الجمعة. وفوقهم سطر تنبيه لو فيه وارد مستني أو تعارض بس. المتأخرين في الدفع **مش في
     الرئيسية** (شالهم مرتين بطلبه): مكانهم كارت العملاء على الموبايل، ومجموعة «العملاء» في التقارير. أي حاجة تانية مكانها «التقارير» أو «الإعدادات».

     الكارت الأسود (بطلبه بالصورة 24/12/2026): المصنع كله على اليمين، وقصاده مصطفى وأحمد كل واحد ومبلغه، وتحتهم خانتين قد بعض ليا وعليا بأرقام أكبر.
     شكله هنا مع كوده بقصد مش في overview.css: لو الموبايل فتح كود جديد بملف شكل قديم الكارت يفضل مظبوط */
  const HERO=`
#p-overview .fxHero{padding:14px 16px 16px}
#p-overview .hcT{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 12px;width:100%}
.hcT .hcN{font-size:var(--f3);font-weight:800;color:var(--gold);line-height:1.4}
#p-overview .hcT strong{display:block;direction:rtl;font-size:var(--f5);line-height:1.25}
.hcT strong small{font-size:var(--f2);font-weight:800;color:var(--gold)}
.hcT .hcP{display:grid;grid-template-columns:auto auto;align-items:center;gap:6px 12px}
.hcP span{font-size:var(--f3);font-weight:800;color:var(--on-tr,var(--on-bar))}
.hcP span~span{color:var(--on-ah,var(--on-bar))}
.hcP b{justify-self:end;font-size:var(--f3)}
.hcW{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px}
#p-overview .hcB{padding:9px 4px 10px;border-radius:14px;text-align:center;background:color-mix(in srgb,var(--on-green) 13%,transparent)}
#p-overview .hcB+.hcB{background:color-mix(in srgb,var(--on-red) 13%,transparent)}
.hcB span{font-size:var(--f2);font-weight:800}
.hcB b{font-size:var(--f4);line-height:1.45;color:var(--on-green)}.hcB+.hcB b{color:var(--on-red)}
.hcP b small,.hcB b small{font-size:var(--f1);font-weight:800}
@media(max-width:359.98px){.hcB b{font-size:var(--f3)}}
@media(min-width:1000px){#p-overview .fxHero{padding:20px 24px 22px}.hcW{gap:14px;margin-top:16px}}`;
  document.head.insertAdjacentHTML('beforeend','<style id="fxHeroCss">'+HERO+'</style>');
  const egp=v=>'<b>'+money(v).replace(/\.\d+$/,'<small>$&</small>')+'</b>';   // القروش زي ما هي بس خطها أصغر، فالجنيهات تبان كبيرة
  function draw() {
    if(!db||document.body.dataset.pg!=='overview')return;
    const t=todayISO(), c=capital(), target=$('#p-overview'),id=++version;
    const wait=mkCreds()?mkPending().length:0, clash=(db.cfg.clash||[]).filter(x=>!x.seen).length;
    const old=$('#fxBody')?.innerHTML||'', oldAl=$('#fxAl')?.innerHTML||'', y=window.scrollY;   // الرسمة القديمة بتفضل لحد ما الجديدة تخلص، فالشاشة متنطش لفوق
    const strip=(id,text,cls='')=>button(id,'<span>'+text+'</span><i class="fxGo">‹</i>','fxAlert '+cls);
    target.onclick=click;
    target.dataset.day=t;
    target.dataset.version=String(dataVer);
    clearTimeout(midnight);
    midnight=setTimeout(checkDay,Math.max(100,new Date(addDays(t,1)+'T00:00:00').getTime()-Date.now()+50));
    target.innerHTML='<div class="fxHead"><h2>'+dayName(t)+' '+(+t.slice(8))+' '+MONTHS[+t.slice(5,7)-1]+'</h2>'+button('set','','fxStatus')+'</div>'+
      '<div id="fxAl">'+oldAl+'</div><div class="fxGrid"><section class="fxHero">'+
      button('cash','<span><span class="hcN">المصنع كله</span><strong>'+egp(c.me+c.partner)+' <small>جنيه</small></strong></span>'+
        '<span class="hcP"><span>'+MK_ME+'</span>'+egp(c.me)+'<span>'+MK_PN+'</span>'+egp(c.partner)+'</span>','hcT')+
      '<div class="hcW">'+button('capital','<span>ليا عند العملاء</span>'+egp(c.market+c.site),'hcB')+button('sup','<span>عليّا للموردين</span>'+egp(c.sup+c.ast),'hcB')+'</div></section>'+
      '<div id="fxBody" aria-live="polite"'+(old?' class="fxOld"':'')+'>'+(old||'<p class="fxNote">جاري تجميع الحركات…</p>')+'</div></div>'+
      button('reports','كل التقارير ‹','fxAll');
    sync();
    if(old)window.scrollTo(0,y);
    requestAnimationFrame(()=>{
      if(!db||id!==version||document.body.dataset.pg!=='overview')return;
      const y2=window.scrollY;
      const sat=weekStart(t),prev=addDays(sat,-7),last=addDays(t,-7), data=read(prev,t);
      const history=cashHistory(t), q=forecast(history,t,c.me+c.partner,withAst(liqCfg(),t));
      const past=kind=>sum(history.filter(x=>x.kind===kind&&x.date>=prev&&x.date<=last),x=>x.amt);
      const tile=(id,icon,label,v,b)=>button('weekly:'+id,'<span>'+label+'</span>'+ic(icon)+big(v)+'<small>اللي فات '+money(b)+'</small>','fxBox fx-'+id);
      const held=q.spend+q.held+q.guess+q.reserve, free=Math.max(0,q.available);
      $('#fxAl').innerHTML=(wait?strip('mkt','وارد مستني المراجعة · '+wait):'')+(clash?strip('clash','تعارض بين جهازين · '+clash,'fxBad'):'');
      $('#fxBody').classList.remove('fxOld');
      $('#fxBody').innerHTML='<section class="fxWeek"><div class="fxSec"><h3>الأسبوع ده</h3><small>من السبت '+fbSd(sat)+'</small></div><div class="fxTiles">'+
        tile('sales','cart','بعت',profitOf(sat,t).sales,profitOf(prev,last).sales)+
        tile('pay','coins','حصّلت',q.collected,past('pay'))+
        tile('raw','raw','اشتريت خامات',purchases(sat,t,data).raw,purchases(prev,last,data).raw)+
        tile('ppay','truck','دفعت للموردين',q.paid,past('ppay'))+'</div></section>'+
        /* الفائض: المتاح نفسه أخضر. العجز: سطر لوحده كبير وأحمر (بطلبه 16/12/2026) */
        button('liquidity','<span class="fxPayT'+(!q.weeks?'':q.balance>0?' fxGap pos':q.available<0?' fxGap neg':'')+'"><span>'+(q.weeks&&q.available<0?'المحجوز أكتر من اللي معاك بـ':'تقدر تدفع للموردين لحد الجمعة')+'</span>'+big(Math.abs(q.available),!!q.weeks)+'</span>'+
          (q.weeks?'<span class="fxBarL" aria-hidden="true"><i style="flex:'+free+'"></i><i style="flex:'+Math.max(0,held)+'"></i></span><span class="fxLg"><span>متاح</span><span>محجوز للمصاريف والأقساط '+money(held)+'</span></span>':'')+
          (q.weeks&&q.balance<0?gapRow(q,' ج'):''),'fxPay');
      if(window.scrollY!==y2)window.scrollTo(0,y2);
    });
  }
  /* صفحة «التقارير»: المجموعات الأربعة، والمتأخرين فوق مجموعة العملاء، وتنبيهات المصنع (وزن ناقص، مخزون قليل، بيع تحت التكلفة) فوق مجموعته بعد ما الصفحة تظهر */
  function reports(box){
    const names={...decisions,...keys,supFlow:'مقارنة الموردين'};
    box.className='fxReps';
    box.innerHTML=groups.map(([title,ids])=>'<section class="card"><h3>'+title+'</h3>'+(ids.includes('stock')?'<div id="fxFac"></div>':ids.includes('clients')?'<div id="fxCus"></div>':'')+'<div class="fxLinks">'+ids.map(id=>button(id,names[id]+'\u00a0‹')).join('')+'</div></section>').join('');
    box.onclick=click;
    requestAnimationFrame(()=>{const el=$('#fxFac');if(!el||!db)return;
      const late=lateParties().length;if(late)$('#fxCus').innerHTML=button('late','متأخرين في الدفع · '+late+' ‹','fxWarn');
      const t=todayISO(), c0=count(t), base=addDays(t,-59), data=read([base,c0?addDays(c0[0],1):'1900-01-01'].sort()[0],t), r=stock(data,t), cost=F.analyze(data,base,t), out=[];
      if(r.unknown.length)out.push(button('missing',r.unknown.length+' حركة من غير وزن · '+money(r.sums.unknown)+' ج ‹','fxWarn'));
      if(r.scenario!=null&&r.scenario<(r.sums.out||0)*7/Math.max(1,dayNo(t)-dayNo(r.from)+1))out.push(button('stock','المخزون التقديري أقل من أسبوع شغل ‹','fxWarn'));
      for(const [k,x] of Object.entries(cost.stats))if(x.kg>0&&cost.recipes[k]?.unit!=null&&x.value/x.kg<cost.recipes[k].unit)out.push(button('summaryMargin',F.types[k]+' · البيع أقل من التكلفة ‹','fxWarn'));
      el.innerHTML=out.join('');
    });
  }
  /* الرسم التاني لوحده (بعد مزامنة أو حفظ والنافذة كانت مفتوحة، أو اليوم اتغير) بيعدّي على whenStill زي أي شغل في الخلفية:
     بيستنى الصباع يسيب والتمرير يقف (قاعدة التهنيجة 31/10/2026)، ومرة واحدة بس مهما المؤقت دق */
  let midnight, waiting=false;
  const stale=()=>!document.hidden&&!!db&&document.body.dataset.pg==='overview'&&!$('#mask.on')&&
    ($('#p-overview')?.dataset.version!==String(dataVer)||$('#p-overview')?.dataset.day!==todayISO());
  function tick(){
    if(waiting||!stale())return;
    waiting=true;
    (typeof whenStill==='function'?whenStill:f=>f())(()=>{waiting=false;if(stale())draw()});
  }
  const checkDay=tick;
  setInterval(tick,5000);
  document.addEventListener('visibilitychange',checkDay);
  window.addEventListener('pageshow',checkDay);
  function refresh(){if(db&&document.body.dataset.pg==='overview'&&!$('#mask.on'))draw()}
  function clear(){version++;$('#p-overview').innerHTML='';period='60';start=end=''}
  return {draw,weeklyChecks,distribute,forecast,liquidity,cashWeek,lateList,nameKey,tick,show,read,stock,purchases,reports,refresh,clear,sync,margin:invMargin,estimate,weight:weightOf,matRules,rawsOf};   // weight/matRules: الشريك بالتكلفة (lib/partner.js) بيقرا بيهم
})();
