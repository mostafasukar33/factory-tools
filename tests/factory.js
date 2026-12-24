'use strict';
const assert=require('node:assert/strict');
const F=require('../lib/factory');
const date='2026-12-05';
const line=(name,qty,price,unit='لفة')=>({name,qty,unit,price,value:qty*price});
const doc=(side,kind,x,party=side)=>({side,kind,party,date,value:x.value,lines:[x]});
const tx=(catName,amt,note='',cat='test')=>({catName,amt,note,cat,date,week:'fixture'});
const docs=[
 doc('sup','pur',line('سابك',100,8000,'كيلو')),
 doc('sup','pur',line('كسر',60,5000,'كيلو')),
 doc('sup','rpur',line('كسر',10,5000,'كيلو')),
 doc('sup','pur',line('مذيب تنظيف',2,1000,'وحدة')),
 doc('sup','pur',line('سوسته رصاصي',100,5000,'كيلو')),
 doc('sup','rpur',line('خرطوم مخلوط',100,8500)),
 doc('site','inv',line('خرطوم ٢٠ مم',2,60000)),
 doc('mkt','inv',line('خرطوم بيور 3.750 ك',4,40000)),
 doc('mkt','rinv',line('خرطوم بيور 3.750 ك',1,40000)),
 doc('mkt','inv',line('بيور',1,900000,'كيلو'),'summary'),
 doc('mkt','inv',line('سلك 16 مم',20,300))
];
const txs=[tx('نقل',2000,'سواق تجريبي'),tx('مصاريف',500,'تجريبي للنقل'),tx('صيانة العربية',400,'جاز للعربية'),tx('كهربا',600),tx('نقل',900,'شحن سلك'),tx('مصاريف',200,'','c_hadv'),tx('مصاريف',300,'','c_hwk')];
const data={docs,txs,closed:new Set(['fixture']),wages:[[date,700]],labels:F.carriers(txs),overrides:{}};
const read=()=>F.analyze(data,date,date,{start:500});
const before=JSON.stringify(data);
const r=read();
assert.equal(JSON.stringify(data),before);
assert.equal(r.sums.incoming,150);
assert.equal(r.sums.out,120.25);
assert.equal(r.sums.supOut,100);
assert.equal(r.sums.unknown,900000);
assert.equal(r.residual,529.75);
assert.equal(r.sums.labor,700);
assert.equal(r.sums.ink,2000);
assert.equal(r.freight,2900);
assert.equal(r.recipes.site.raw,7250);
assert.equal(r.recipes.blend.raw,6500);
assert.equal(r.recipes.pure.raw,8000);
assert.equal(r.recipes.red.raw,5000);
assert.equal(r.total,6200);
assert.equal(F.product(line('خرطوم ١٦ مم ٣ كيلو و٧٥٠ جرام',2,10),'mkt').kg,7.5);
assert.equal(F.product(line('خرطوم ١٦ مم ٣٫٥ك',2,10),'site').kg,7);
assert.equal(F.product(line('لفة مواسير 16 مم',1,10),'site'),null);
assert.equal(F.product(line('خرطوم 16 مم',10,100),'mkt').kg,35);
assert.equal(F.product(line('خرطوم مجهول',10,100),'mkt').kg,0);
for(const [dim,w] of [[16,4.5],[20,4.5],[23,6.5],[25,6.5],[50,10]]){
 const hidden=F.product(line('خرطوم '+dim+' مم',3,120),'site');
 assert.equal(hidden.kg,3*w);assert(hidden.guess);
}
data.closed.clear();data.wages=[];
assert.equal(read().sums.labor,500);
assert.equal(F.analyze(data,'2027-01-01','2027-01-10').load,null);
for(const name of ['بقر','كسر','ستريتش','بكر لو','مبلور'])assert.equal(F.material(F.clean(name)),'recycle');
assert.equal(F.material(F.clean('خامة بيور')),'pure');
/* 24/12/2026: كلمة الخامة بتكسب كلمة الجودة، والنحاس والبكر والصابغة خامات، والشغل الجاهز والتجارة لأ */
for(const [name,kind] of [['خامه 3000 بيور','pure'],['خامه','pure'],['معبأ 3000','pure'],['750 ك ناشف و 250 ك طرى 61','pure'],['مبلور لوكس','recycle'],['بكر متنوع','recycle'],['بكر استرش','recycle'],
  ['كسر الوان','recycle'],['كسر مواسير','recycle'],['نحاس مستورد 0.5','copper'],['نحلس 0.5','copper'],['صابغه اصفر','color'],['شكاره فسفوري','color'],['بولي ايثيلين','plastic'],
  ['خرطوم بيور',''],['لفه 25 مم ابيض 10 ك',''],['سلك نحاس 3 مم',''],['كابل 3*70 نحاس',''],['سوسته رصاصي',''],['بكره شنبر',''],['كرتونه ماجيك مجوز',''],['علبه الوان','']])assert.equal(F.material(F.clean(name)),kind,name);
assert.equal(F.material(F.clean('جلوكوز'),{'جلوكوز':'plastic'}),'plastic');assert.equal(F.material(F.clean('سابك'),{'سابك':'plastic'}),'pure');
// اسم خامة جديد عمره ما اتكتب: بالكيلو أو الطن = خامة، وبأي وحدة تانية لأ، والمصاريف والتجارة لأ حتى لو بالكيلو
assert.deepEqual([['خامس جديد','كيلو'],['خامس جديد','طن'],['خامس جديد','وحده'],['سوسته','كيلو'],['لفه 30 متر','كيلو'],['نقل','كيلو']].map(([n,u])=>F.bought(F.clean(n),u)),['plastic','plastic','','','','']);
assert.equal(F.bought('خامس جديد','كيلو',{'خامس جديد':'no'}),'');
{ // كل فلوس الشرا بتبان: خامات (حتى من غير وزن) + باقي المشتريات = المشتريات بعد المرتجع
  const buy=(id,kind,...lines)=>({...doc('sup',kind,line('x',1,1)),id,value:lines.reduce((n,l)=>n+l.value,0),lines}), blank=(id,value,raw)=>({...buy(id,'pur'),value,raw});
  const d={...data,docs:[buy('b1','pur',line('خامه 3000 بيور',900,7000,'كيلو'),line('نحاس 0.5',10,60000,'كيلو'),line('سوسته',50,3000,'كيلو'),line('صابغه',2,250000,'وحدة'),line('بكر متنوع',1,600000,'كيلو')),
    buy('b2','rpur',line('كسر وسط',10,4500,'كيلو'),line('خرطوم مخلوط',3,30000,'لفة')),blank('b3',500000,true),blank('b4',90000,false)]};
  const a=F.analyze(d,'2026-12-01','2026-12-14'), t=l=>l.reduce((n,x)=>n+x.value,0);
  assert.equal(t(a.raws),900*7000+10*60000+2*250000+600000-10*4500+500000);
  assert.equal(t(a.raws)+t(a.others),a.sums.purchases);
  assert.equal(a.sums.incoming,890);   // النحاس مش من وزن الخراطيم، والسعر المكتوب إجمالي وزنه مش معروف
  assert.equal(a.prices.pure,7000);
}
assert.equal(F.product(line('خرطوم الواسط',1,100,'كيلو'),'mkt').type,'mid');
const vm=require('node:vm');
const hs={window:{},addDays:()=> '2026-12-04'};
vm.runInNewContext(require('node:fs').readFileSync(require.resolve('../lib/hsn.js'),'utf8'),hs);
const earned=hs.hsEarned('2026-12-03',[{days:{'2026-11-30':1,'2026-12-01':2},daysPay:1001,fridayPay:200,bonus:10,prevFridayDelta:3,adv:500}]);
assert.equal(earned['2026-11-30'],334);
assert.equal(earned['2026-12-04'],200);
assert.equal(Object.values(earned).reduce((a,b)=>a+b),1208);
// الصبغات تكلفة على الكيلو، والعلامات بإيده، والإعدادات من الشاشة، وسعر النهارده، ونسبة المؤكد
{
 const d2={docs:[
  {...doc('sup','pur',line('ماستر ازرق',10,20000,'كيلو')),id:'p1'},
  {...doc('sup','pur',line('سابك',100,8000,'كيلو')),id:'p2'},
  {...doc('mkt','inv',line('خرطوم بيور 4 ك',10,40000)),id:'i1'},
  {...doc('mkt','inv',line('خرطوم مجهول',5,10000)),id:'i2'},
  {...doc('mkt','inv',line('خرطوم بيور 4 ك',100,1)),id:'bad'},
  {...doc('site','inv',line('خرطوم 16 مم',2,50000)),id:'s1'}],
  txs:[tx('مصاريف',300,'صبغة للخرطوم')],closed:new Set(),wages:[],labels:[],overrides:{},
  cfg:{site:{16:5}},marks:{e:{bad:'skip',i2:'value'},p:{}},last:{pure:9000,recycle:null}};
 const r2=F.analyze(d2,date,date);
 assert.equal(r2.sums.color,200000+300);
 assert.equal(r2.sums.incoming,110);
 assert.equal(r2.sums.out,40+10);
 assert.equal(r2.sums.skipped,100);
 assert.equal(r2.unknown.find(x=>x.id==='i2').why,'بيع بالقيمة (علامة منك)');
 assert.equal(r2.recipes.pure.rawNow,9000);
 assert.equal(r2.recipes.pure.raw,8000);
 assert.equal(r2.recipes.mid.rawNow,null);
 assert.equal(Math.round(r2.cover.pct*100),Math.round(40/(50+50000/(r2.proxy))*100));
 assert.equal(F.material(F.clean('سابك'),{'سابك':'recycle'}),'recycle');
 assert.equal(F.material(F.clean('سابك'),{'سابك':'no'}),'');
 assert.equal(F.config({shares:{site:.8}}).shares.site,.8);
}
console.log('Factory flows, mixes, unit inference, returns, payroll and expenses passed');
