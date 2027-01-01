/* حسبة ملخص المصنع (بطلبه 14/12/2026، plans/factory-summary.md): قراية بس، الفلوس بالقرش والوزن بالكيلو، ومبتغيّرش أي حركة.
   الأرقام الافتراضية (الخلطات وأوزان المواقع والسوق) بتتغير من «إعدادات المصنع» (set اسمه fxCfg) */
'use strict';
const Factory = (() => {
  const types = {pure:'بيور', blend:'مخلوط', lux:'لوكس', site:'مواقع', mid:'وسط', red:'دم الغزال', blue:'أزرق', other:'خلطة غير محددة'};
  const shares = {pure:1, blend:.5, lux:.5, site:.75, mid:0, red:0};
  const costs = {power:'كهرباء المصنع', labor:'أجور العمال', rent:'الإيجار', gas:'الجاز', car:'باقي مصاريف العربية', haul:'النقل والتحميل', ink:'الأحبار والمذيبات', color:'الصبغات والماستر', service:'صيانة المصنع', pack:'التغليف', extra:'مصروف مضاف'};
  const mats = {pure:'بيور', recycle:'ريسايكل', copper:'نحاس', color:'صبغات وماستر', plastic:'خامة تانية', no:'مش خامة'};
  const clean = s => String(s || '').replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/٫/g,'.').replace(/[إأآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/\s+/g,' ').trim().toLowerCase();
  const wire = /نحاس|نحلس|سلك|كابل|كابلات|الموني|الومني/;
  const resale = /سوست|مواسير|كلبس|بواط|ماجيك|مخرج|اسبوط|سبوط|^وير|خابور|خايور|فلسكبل|فلكسبل|علبه/;
  const ink = /حبر|احبار|مذيب|مخفف حبر/;
  const dye = /ماستر|صا?بغ|الوان|باتش|فسفور/;
  const hose = /خرطوم|خرطيم|بيور|مخلوط|لوكس|دم (?:ال)?غزال/;
  /* نوع الخامة من اسمها. **تصنيف واحد للبرنامج كله** (24/12/2026): مربع «اشتريت خامات» وتكلفة الكيلو والمخزون وتقرير الخامات (matOf) والشراكة.
     الترتيب مهم: كلمة الخامة (خامة/سابك/مبلور/كسر/نحاس) بتكسب كلمة الجودة (بيور/لوكس/مخلوط)، فـ«خامة 3000 بيور» و«مبلور لوكس» خامات مش خراطيم.
     rules = اللي اختاره بإيده {اسم: pure|recycle|copper|color|plastic|no} وبيكسب. plastic = خامة بس نوعها من الاسم، ولو مش باين بتفضل «خامة تانية» */
  const scrap = /مبلور|كسر|مخرز|ريسايكل|تدوير|ستريتش|استرتش|استرش|بقر|فرز|(?:^|\s)معاد(?=\s|$)|(?:^|\s)بكر(?=\s|$)|^لو$/;
  const virgin = /سابك|لينير|لينر|ماسح|مسح|(?:^|\s)خام(?:ه|ات)?(?=\s|$)|معبا|ناشف|نقطه الصناعه|\bf1\b/;
  const goods = /خرطوم|خرطيم|^لف[هف]|كرتون/;                                             // شغل جاهز، مش خامة
  const fees = /نقل|شحن|توصيل|تحميل|مشال|تحويل|فرق|تسوي|اكرامي/;                         // سطر مصاريف جوه فاتورة شرا
  function material(s, rules) {
    const own = rules && rules[s];
    if (own && own !== 'plastic') return own === 'no' ? '' : own;
    if (/نحاس|نحلس/.test(s) && !/سلك|كابل|وير/.test(s)) return 'copper';
    if (scrap.test(s)) return 'recycle';
    const other = own ? 'plastic' : '';
    if (wire.test(s) || resale.test(s) || ink.test(s)) return other;
    if (dye.test(s)) return 'color';
    if (goods.test(s)) return other;
    if (virgin.test(s)) return 'pure';
    return /بولي|ايثيلين|بلاستيك|محبب|حبيبات|\b(?:lldpe|ldpe|hdpe|pe|pp|pvc)\b/.test(s) ? 'plastic' : other;
  }
  const byKg = u => u==='طن'||/^(كيلو|كجم|ك|kg|كيلوجرام)$/.test(u);
  /* بند في فاتورة شرا: أي حاجة بالكيلو أو الطن اسمها مش معروف = خامة (بيشتري الخامات كده دايماً)، إلا بضاعة التجارة والشغل الجاهز والمصاريف.
     من غير كده أي خامة باسم جديد كانت بتقع من الحسبة من غير ما حد ياخد باله */
  function bought(s, u, rules) {
    return material(s,rules) || (!(rules&&rules[s]) && byKg(u) && ![wire,resale,ink,goods,fees].some(r=>r.test(s)) ? 'plastic' : '');
  }
  const defaults = () => ({shares:{...shares}, site:{16:4.5,20:4.5,23:6.5,25:6.5,50:10},
    market:[['خرطوم 16 مم فيلاش',4.5],['خرطوم 16 مم فلاش',4.5],['خرطوم ازرق',4],['خرطوم مخلوط',3.5],['خرطوم 23 مم',5],['لفه 16',4],['خرطوم 16 مم',3.5]]});
  /* الإعدادات اللي اتحفظت فوق الافتراضي */
  function config(saved) {
    const d=defaults(), c=saved||{};
    return {shares:{...d.shares,...(c.shares||{})}, site:{...d.site,...(c.site||{})}, market:new Map((c.market||d.market).map(([n,w])=>[clean(n),+w]))};
  }
  function product(l,side,manual=0,cfg=config()) {
    const bySite=cfg.site, market=cfg.market;
    const s=clean(l.name), unit=clean(l.unit), q=+l.qty, price=l.price/100;
    if (wire.test(s) || resale.test(s) || ink.test(s)) return null;
    const explicit=s.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*(?:كيلو(?:جرام)?|كجم|ك)(?=\s|$)/);
    if (!explicit && !hose.test(s) && !market.has(s)) return null;
    const size=+(s.match(/(\d+)\s*(?:مم|مل[يل])/)||[])[1];
    const type=side==='site'?'site':/مخلوط/.test(s)?'blend':/لوكس/.test(s)?'lux':/بيور/.test(s)?'pure':/دم (ال)?غزال/.test(s)?'red':/وسط|واسط/.test(s)?'mid':/ازرق/.test(s)?'blue':'other';
    const result=(kg,why,guess=false)=>({kg:kg*q,why,guess,type});
    if (/^(كيلو|كجم|ك|kg|كيلوجرام)$/.test(unit)) return price>=5000 ? result(0,'إجمالي بدل الكيلو') : result(1,'بالكيلو');
    if (unit==='طن') return result(1000,'طن');
    if (!/^لف/.test(unit)) return result(0,'وحدة غير معروفة');
    if (explicit) {
      const grams=s.slice(explicit.index+explicit[0].length).match(/^\s*و?\s*(\d{1,3})\s*(?:جم|جرام)/);
      return result(+explicit[1]+(grams?+grams[1]/1000:0),'وزن في الاسم');
    }
    if (manual>0) return result(manual,'وزن الصنف المكتوب');
    if (side==='site' && bySite[size]) return result(bySite[size],'وزن المقاس للمواقع',true);
    if (side==='sup' && /^خرطوم (بيور|مخلوط)$/.test(s) && q>=100 && price>=50 && price<=130) return result(1,'تسوية مورد بالكيلو رغم وحدة اللفة',true);
    if (side==='mkt' && market.has(s)) return result(market.get(s),'وزن السوق المعتاد',true);
    if (/\b3\.75(?:0)?\b/.test(s)) return result(3.75,'وزن مرجح من الاسم',true);
    return result(0,'وزن ناقص');
  }
  // Learn carrier labels locally from transport entries. No customer or driver list in source.
  function carriers(txs) {
    const labels=new Set();
    for(const x of txs) if(clean(x.catName)==='نقل') {
      const n=clean(x.note).replace(/^.*سواق /,'');
      if(n && !/تروسيكل|تحميل|شحن/.test(n)) labels.add(n);
    }
    return [...labels];
  }
  function expense(x,labels,overrides) {
    const cat=clean(x.catName), note=clean(x.note), s=cat+' '+note;
    if(x.cat==='c_hwk'||x.cat==='c_hadv') return 'labor';
    if (Object.hasOwn(overrides,x.cat)) return overrides[x.cat];
    if(wire.test(s)) return '';
    if(/جاز|سولار|بنزين/.test(s)) return 'gas';
    if(/صيانه العربيه|صيانه السياره/.test(s)) return 'car';
    if(/نقل|سواق|تحميل|تروسيكل|ايجار عربي/.test(s)||labels.some(v=>note===v||note.startsWith(v+' '))) return 'haul';
    if(ink.test(s)) return 'ink';
    if(dye.test(s)) return 'color';
    if((/كهرب/.test(cat)||/كهربا *المصنع/.test(note))&&!/مكتب|عربيه/.test(s)) return 'power';
    if(/ايجار/.test(s)) return 'rent';
    if(/تغليف|تعبئه|بكره شنبر/.test(s)) return 'pack';
    if(cat==='صيانه'||/صيانه (ماكين|مصنع)/.test(s)) return 'service';
    return '';
  }
  function analyze(data,from,to,options={}) {
    const rows=[], sums={}, stats={}, unknown=[], materials=[], raws=[], others=[], sold=[], transport=[], expenses=[], trade=[], pay=[], recipes={}, skipped=[];
    const add=(k,v)=>sums[k]=(sums[k]||0)+v;
    const inside=d=>d>=from&&d<=to;
    const cfg=config(data.cfg), share=cfg.shares, marks=data.marks||{e:{},p:{}};
    /* العلامات اللي حطها بإيده: الحساب «بيع بالقيمة بس» أو الفاتورة «متحسبهاش في الوزن» (skip) أو «بالقيمة بس» (value) */
    const markOf=e=>(marks.e||{})[e.id]||((marks.p||{})[e.party]==='value'?'value':'');
    const miss=(row,why)=>{unknown.push({...row,why});add('unknown',row.value)};
    for(const e of data.docs) {
      if(!inside(e.date)) continue;
      const side=e.side;
      const row={date:e.date,party:e.party,who:e.who,side,name:e.kind,value:e.value,id:e.id};
      if(e.kind==='pay'||e.kind==='ppay') {pay.push(row);add(e.kind,e.value);continue}
      const sup=side==='sup', back=e.kind==='rpur'||e.kind==='rinv', sign=back?-1:1;
      add(sup?'purchases':'sales',sign*e.value);
      if(!sup) add(side+'Sales',sign*e.value);
      const mark=sup?'':markOf(e);
      if(mark==='skip') {skipped.push({...row,value:sign*e.value});add('skipped',sign*e.value);continue}
      if(!sup && (mark==='value'||e.blank||!e.lines.length)) {
        miss({...row,value:sign*e.value,mark},mark==='value'?'بيع بالقيمة (علامة منك)':'فاتورة بلا بنود');continue;
      }
      if(sup&&!e.lines.length) {const x={...row,value:sign*e.value,why:'شراء بلا بنود'};rows.push(x);(back||e.raw===false?others:raws).push({...x,name:'فاتورة بالإجمالي',kg:0,key:'plastic'});continue}
      for(const l of e.lines) {
        const s=clean(l.name), item={...row,name:l.name,unit:l.unit||'',qty:sign*(+l.qty||0),value:sign*l.value}, u=clean(l.unit);
        if(sup && ink.test(s)) {add('ink',item.value);expenses.push({...item,key:'ink'});others.push({...item});continue}
        if(sup) {
          /* raws = كل فلوس الخامات حتى لو الوزن مش معروف (شكارة، أو سعر مكتوب إجمالي)، وothers = باقي المشتريات. الاتنين مع بعض = كل الفواتير */
          const k=back||e.got?material(s,data.matRules):bought(s,u,data.matRules);   // got = شغل أخدناه من عميل: بضاعة، إلا لو الاسم خامة معروفة
          if(!k) others.push({...item});
          if(k) {
            const kg=sign*l.qty*(u==='طن'?1000:byKg(u) && l.price<500000?1:0);
            raws.push({...item,kg,key:k});
            if(k==='copper') {if(kg)materials.push({...item,kg,key:k});continue}   // خامة السلك: مش من وزن الخراطيم ولا تكلفتها
            /* الصبغات والماستر (بطلبه): فلوسها تكلفة على كل الكيلو زي الأحبار، ووزنها لو معروف بيدخل الخامات */
            if(k==='color') {add('color',item.value);expenses.push({...item,key:'color'});if(kg){materials.push({...item,kg,key:k});add('incoming',kg)}continue}
            if(!kg) {rows.push({...item,why:'وزن شراء غير مؤكد'});continue}
            materials.push({...item,kg,key:k});add(k,kg);add(k+'Cost',item.value);add('incoming',kg);continue;
          }
          if(!back || !hose.test(s)) {if(!e.got&&!wire.test(s)&&!resale.test(s))rows.push({...item,why:'شراء غير مصنف'});continue}
        }
        if(sup) item.value=l.value;
        const prod=product(l,side,l.manual,cfg);
        if(!prod) {
          if(wire.test(s)||resale.test(s)||l.trade) trade.push({...item,group:wire.test(s)?'سلك':'تجارة',cost:l.trade?sign*l.trade:null});
          else miss(item,'صنف غير مصنف');
          continue;
        }
        if(!prod.kg) {miss(item,prod.why);continue}
        const kg=prod.kg*(sup?1:sign), t=prod.type;
        sold.push({...item,...prod,kg});
        add('out',kg);add(side+'Out',kg);add(prod.guess?'estimated':'direct',kg);
        if(sup) add('settled',item.value);
        const st=stats[t] ||= {kg:0,value:0};st.kg+=kg;st.value+=item.value;
        if(t in share){add('pureOut',kg*share[t]);add('recycleOut',kg*(1-share[t]))}
        else add('noMix',kg);
      }
    }
    const rent=new Map();
    for(const x of data.txs) {
      if(x.date>to)continue;
      const ok=inside(x.date), row={date:x.date,name:x.note||x.catName,value:x.amt,who:x.catName};
      if(x.cat==='c_inc1'){if(ok){miss(row,'بيع نقدي بدون وزن');add('sales',x.amt)}continue}
      const key=expense(x,data.labels,data.overrides);
      if(!key)continue;
      if(key==='rent'){const m=x.date.slice(0,7);rent.set(m,(rent.get(m)||0)+x.amt);continue}
      if(!ok||key==='labor'&&data.closed.has(x.week))continue;
      add(key,x.amt);expenses.push({...row,key});
      if(key==='labor') add('fallback',x.amt);
      if(['car','gas','haul'].includes(key))transport.push({...row,key});
    }
    for(const [d,v] of data.wages) if(inside(d)) {add('labor',v);add('gross',v);expenses.push({date:d,key:'labor',name:'أجر مستحق من أسبوع مقفول',value:v})}
    for(const [m,v] of rent) {
      const days=new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).getUTCDate();
      const start=Math.max(1,from.slice(0,7)===m?+from.slice(8):1), end=to.slice(0,7)===m?+to.slice(8):days;
      if(m<from.slice(0,7)||m>to.slice(0,7))continue;
      const value=Math.round(v*end/days)-Math.round(v*(start-1)/days);
      add('rent',value);expenses.push({date:m+'-01',name:'نصيب الفترة من إيجار الشهر',value,key:'rent'});
    }
    const freight=transport.reduce((n,x)=>n+x.value,0);
    const total=Object.keys(costs).reduce((n,k)=>n+(sums[k]||0),0);
    const load=sums.out>0?total/sums.out:null;
    const prices={};
    for(const k of ['pure','recycle']) prices[k]=sums[k]>0&&sums[k+'Cost']>0?sums[k+'Cost']/sums[k]:null;
    /* سعر الخامة النهارده = آخر شراء لحد آخر الفترة (data.last)، ولو مفيش = متوسط الفترة */
    const now={pure:data.last?.pure??prices.pure, recycle:data.last?.recycle??prices.recycle};
    const mix=(p,P)=>(p&&P.pure==null)||(p<1&&P.recycle==null)?null:(p?p*P.pure:0)+(p<1?(1-p)*P.recycle:0);
    for(const [key,p] of Object.entries(share)) {
      const raw=mix(p,prices), rawNow=mix(p,now);
      recipes[key]={raw,unit:raw===null||load===null?null:raw+load,rawNow,now:rawNow===null||load===null?null:rawNow+load};
    }
    const sales=Object.values(stats).reduce((n,x)=>n+x.value,0);
    const proxy=sums.out>0&&sales>0?sales/sums.out:null;
    const unresolved=unknown.reduce((n,x)=>n+x.value,0);
    const residual=options.start==null?null:options.start+(sums.incoming||0)-(sums.out||0);
    const scenario=residual===null||(!proxy&&unresolved)?null:residual-(proxy?unresolved/proxy:0);
    /* قد إيه من الخروج وزنه مؤكد / تقديري / مجهول (المجهول بالكيلو = قيمته ÷ متوسط بيع الكيلو) */
    const guessKg=proxy&&unresolved>0?unresolved/proxy:0, known=(sums.direct||0)+(sums.estimated||0)+guessKg;
    const cover={direct:sums.direct||0,estimated:sums.estimated||0,unknown:guessKg,pct:known>0?(sums.direct||0)/known:null};
    return {from,to,rows,sums,stats,unknown,materials,raws,others,sold,transport,expenses,trade,pay,recipes,freight,total,load,prices,now,proxy,residual,scenario,cover,skipped,shares:share};
  }
  return {analyze,product,material,bought,byKg,clean,carriers,expense,types,costs,shares,mats,config,defaults};
})();
if(typeof module!=='undefined')module.exports=Factory;
