// Read-only. Currency in piastres, weights in kg. Never move journal entries.
'use strict';
const Factory = (() => {
  const types = {pure:'بيور', blend:'مخلوط', lux:'لوكس', site:'مواقع', mid:'وسط', red:'دم الغزال', blue:'أزرق', other:'خلطة غير محددة'};
  const shares = {pure:1, blend:.5, lux:.5, site:.75, mid:0, red:0};
  const costs = {power:'كهرباء المصنع', labor:'أجور العمال', rent:'الإيجار', gas:'الجاز', car:'باقي مصاريف العربية', haul:'النقل والتحميل', ink:'الأحبار والمذيبات', service:'صيانة المصنع', pack:'التغليف', extra:'مصروف مضاف'};
  const clean = s => String(s || '').replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/٫/g,'.').replace(/[إأآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/\s+/g,' ').trim().toLowerCase();
  const wire = /نحاس|نحلس|سلك|كابل|كابلات|الموني|الومني/;
  const resale = /سوست|مواسير|كلبس|بواط|ماجيك|مخرج|اسبوط|سبوط|^وير|خابور|خايور|فلسكبل|فلكسبل|علبه/;
  const ink = /حبر|احبار|مذيب|مخفف حبر/;
  const hose = /خرطوم|خرطيم|بيور|مخلوط|لوكس|دم (?:ال)?غزال/;
  function material(s) {
    if (wire.test(s) || resale.test(s) || ink.test(s)) return '';
    if (hose.test(s) && !/كسر|مخرز|^خامه? بيور/.test(s)) return '';
    if (/مبلور|كسر|مخرز|ريسايكل|تدوير|ستريتش|استرتش|بقر|بكر (?:استر|لو)|^لو$/.test(s)) return 'recycle';
    return /سابك|لينير|ماسح|مسح|خام[هة]? |نقطه الصناعه|\bf1\b/.test(s) ? 'pure' : '';
  }
  const bySite = {16:4.5,20:4.5,23:6.5,25:6.5,50:10};
  const market = new Map([['خرطوم 16 مم فيلاش',4.5],['خرطوم 16 مم فلاش',4.5],['خرطوم ازرق',4],['خرطوم مخلوط',3.5],['خرطوم 23 مم',5],['لفه 16',4],['خرطوم 16 مم',3.5]]);
  function product(l,side,manual=0) {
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
    if (manual>0) return result(manual,'وزن الصنف المسجل');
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
    if((/كهرب/.test(cat)||/كهربا *المصنع/.test(note))&&!/مكتب|عربيه/.test(s)) return 'power';
    if(/ايجار/.test(s)) return 'rent';
    if(/تغليف|تعبئه|بكره شنبر/.test(s)) return 'pack';
    if(cat==='صيانه'||/صيانه (ماكين|مصنع)/.test(s)) return 'service';
    return '';
  }
  function analyze(data,from,to,options={}) {
    const rows=[], sums={}, stats={}, unknown=[], materials=[], sold=[], transport=[], expenses=[], trade=[], pay=[], recipes={};
    const add=(k,v)=>sums[k]=(sums[k]||0)+v;
    const inside=d=>d>=from&&d<=to;
    const excluded=new Set();
    for(const e of data.docs) if(e.date<=to && e.kind==='inv' && e.lines.some(l=>+l.qty===1 && clean(l.unit)==='كيلو' && l.price>=500000 && hose.test(clean(l.name)))) excluded.add(e.party);
    const miss=(row,why)=>{unknown.push({...row,why});add('unknown',row.value)};
    for(const e of data.docs) {
      if(!inside(e.date)) continue;
      const side=e.side;
      const row={date:e.date,party:e.party,who:e.who,side,name:e.kind,value:e.value};
      if(e.kind==='pay'||e.kind==='ppay') {pay.push(row);add(e.kind,e.value);continue}
      const sup=side==='sup', back=e.kind==='rpur'||e.kind==='rinv', sign=back?-1:1;
      add(sup?'purchases':'sales',sign*e.value);
      if(!sup) add(side+'Sales',sign*e.value);
      if(!sup && (excluded.has(e.party)||e.blank||!e.lines.length)) {
        miss({...row,value:sign*e.value},excluded.has(e.party)?'حساب بفواتير إجمالي فقط':'فاتورة بلا بنود');continue;
      }
      if(sup&&!e.lines.length) {rows.push({...row,why:'شراء بلا بنود'});continue}
      for(const l of e.lines) {
        const s=clean(l.name), item={...row,name:l.name,value:sign*l.value}, u=clean(l.unit);
        if(sup && ink.test(s)) {add('ink',item.value);expenses.push({...item,key:'ink'});continue}
        if(sup) {
          const k=material(s);
          if(k) {
            const kg=sign*l.qty*(u==='طن'?1000:/^(كيلو|كجم|ك|kg|كيلوجرام)$/.test(u) && l.price<500000?1:0);
            if(!kg) {rows.push({...item,why:'وزن شراء غير مؤكد'});continue}
            materials.push({...item,kg,key:k});add(k,kg);add(k+'Cost',item.value);add('incoming',kg);continue;
          }
          if(!back || !hose.test(s)) {if(!wire.test(s)&&!resale.test(s))rows.push({...item,why:'شراء غير مصنف'});continue}
        }
        if(sup) item.value=l.value;
        const prod=product(l,side,l.manual);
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
        if(t in shares){add('pureOut',kg*shares[t]);add('recycleOut',kg*(1-shares[t]))}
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
    for(const [key,p] of Object.entries(shares)) {
      const raw=(p&&prices.pure===null)||(p<1&&prices.recycle===null)?null:p*prices.pure+(1-p)*prices.recycle;
      recipes[key]={raw,unit:raw===null||load===null?null:raw+load};
    }
    const sales=Object.values(stats).reduce((n,x)=>n+x.value,0);
    const proxy=sums.out>0&&sales>0?sales/sums.out:null;
    const unresolved=unknown.reduce((n,x)=>n+x.value,0);
    const residual=options.start==null?null:options.start+(sums.incoming||0)-(sums.out||0);
    const scenario=residual===null||(!proxy&&unresolved)?null:residual-(proxy?unresolved/proxy:0);
    return {from,to,rows,sums,stats,unknown,materials,sold,transport,expenses,trade,pay,recipes,freight,total,load,prices,proxy,residual,scenario};
  }
  return {analyze,product,material,clean,carriers,expense,types,costs,shares};
})();
if(typeof module!=='undefined')module.exports=Factory;
