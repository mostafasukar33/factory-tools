// Local fixtures only. Optional output directory for mobile visual review.
const assert = require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs'), path=require('node:path');
(async()=>{
 const browser=await chromium.launch(process.env.PW_CHROMIUM?{executablePath:process.env.PW_CHROMIUM}:{});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
  p.setDefaultTimeout(6000);
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await p.route('**/*',r=>{
    const u=new URL(r.request().url());
    const f=path.join(__dirname,'..',u.pathname);
    // Mobile browsers fire resize/focus while the page is still parsing: replay both between the first two inline scripts.
    if(u.hostname==='fixture.invalid' && u.pathname==='/accounts.html'){
      const html=fs.readFileSync(f,'utf8'), cut='\n</script>\n<script>\n';
      assert(html.includes(cut));
      return r.fulfill({contentType:'text/html; charset=utf-8',body:html.replace(cut,()=>'\n</script>\n<script>window.earlyEvents=1;visualViewport.dispatchEvent(new Event("resize"));document.body.dispatchEvent(new FocusEvent("focusin",{bubbles:true}))</script>\n<script>\n')});
    }
    return u.hostname==='fixture.invalid' && fs.existsSync(f) ? r.fulfill({path:f}) : r.abort();
  });
  await p.goto('https://fixture.invalid/accounts.html');
  assert.equal(await p.evaluate(()=>window.earlyEvents),1);assert.deepEqual(errors,[]);
  const pin=String(100000+Math.floor(Math.random()*900000));
  await p.fill('#suP',pin);await p.fill('#suP2',pin);await p.click('#suGo');
  await p.waitForSelector('#fxBody:not(.fxOld) [data-fx=liquidity]');
  await p.evaluate(()=>{
    ensureVaults();
    const now=todayISO();
    db.vaults[0].open=8450000;
    for(const [id,sec,name] of [['aa','mkt','تاجر تجريبي'],['bb','site','مشروع تجريبي'],['cc','sup','مورد تجريبي']]){
      db.parties.push({id,name,sec,del:false,upd:1});
    }
    for(const [party,kind,name,qty,price,unit] of [
      ['aa','inv','خرطوم 16 مم 3.750 ك بيور',100,37500,'لفة'],
      ['bb','inv','خرطوم 20 مم',20,60000,'لفة'],
      ['cc','pur','سابك',700,8000,'كيلو'],
      ['cc','pur','مبلور',250,5000,'كيلو'],
      ['cc','pur','حبر',1,60000,'وحدة']
    ]){
      const e={party,kind,date:now,id:newId('e_'),lines:[{name,qty,price,unit}],hist:[],at:nowS(),upd:1};
      applyAmounts(e);db.entries.push(e);
    }
    reindex();Overview.draw();
  });
  const snap=async n=>{if(process.argv[2])await p.screenshot({path:path.join(process.argv[2],n+'.png'),animations:'disabled'})};
  await p.waitForSelector('#fxBody:not(.fxOld) [data-fx=liquidity]');
  await p.evaluate(()=>document.fonts.ready);
  assert.equal(await p.locator('nav #fxHome').count(),1);
  // 4 أسئلة بس (24/12/2026): الفلوس وليه وعليه، 4 مربعات للأسبوع، والمتاح للموردين. ومفيش تفاصيل ولا تقارير ولا جرس على الرئيسية
  assert.deepEqual(await p.locator('#p-overview [data-fx]').evaluateAll(x=>x.map(b=>b.dataset.fx)),['set','cash','capital','sup','weekly:sales','weekly:pay','weekly:raw','weekly:ppay','liquidity','reports']);
  assert((await p.innerText('[data-fx="weekly:raw"]')).includes('68,500'));
  await p.waitForSelector('#toast',{state:'hidden',timeout:12000});
  const state=()=>p.evaluate(()=>JSON.stringify([db.entries,db.txs,db.sets]));
  const before=await state();
  for(const width of [320,375,390,430,1440]){
    await p.setViewportSize({width,height:844});
    await p.waitForSelector('#fxBody:not(.fxOld) [data-fx=liquidity]');
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(width<1000)assert.equal(await p.locator('nav :is(a,button):visible').count(),6);
    // الموبايل: كله في شاشة واحدة من غير نزول (الموبايل الصغير 320 بينزل سطر)، واللاب: الفلوس والأسبوع جنب بعض
    const fit=await p.evaluate(()=>{const r=s=>$(s).getBoundingClientRect();return {end:r('#p-overview .fxAll').bottom<=r('nav').top,side:Math.abs(r('.fxHero').top-r('.fxWeek').top)<2&&r('.fxWeek').right<=r('.fxHero').left}});
    if(width>=375&&width<1000)assert(fit.end);
    assert.equal(fit.side,width>=1000);
    if(width<1000)assert(await p.evaluate(()=>{
      const boxes=Array.from(document.querySelectorAll('nav :is(a,button)'),el=>el.getBoundingClientRect()).filter(x=>x.width).sort((a,b)=>a.x-b.x);
      return boxes.every((b,i)=>b.width>=44&&b.height>=44&&(!i||b.left>=boxes[i-1].right-1));
    }));
    if(width===390||width===1440)await snap('summary-'+width);
  }
  await p.setViewportSize({width:390,height:844});
  await p.click('[data-fx=liquidity]');
  await p.waitForSelector('#fxFloor');
  await snap('liquidity');
  await p.click('.fxDetail [data-fx=close]');
  const result=await p.evaluate(()=>{
    const sat='2027-01-02', rows=[];
    for(let i=-10;i<=4;i++){
      const d=addDays(sat,i*7);
      for(const [offset,kind,amt] of [[0,'exp',100],[1,'pay',300],[5,'ppay',500],[6,'exp',50]])
        rows.push({date:addDays(d,offset),kind,amt});
    }
    const q=Overview.forecast(rows,sat,1000), fri=Overview.forecast(rows,addDays(sat,-1),500);
    const key='جمعية|أ', cfg={floor:200,rules:[{key,since:sat,due:sat,end:sat,turn:sat,amount:80,cycle:'week'}]};
    const plan=(n)=>Overview.forecast([...rows,{date:sat,key,kind:'exp',amt:n},{date:sat,key,kind:'inc',amt:80}],sat,1000-n,cfg);
    const error=[];
    for(let i=0;i<28;i++){
      const t=addDays(sat,i), end=addDays(weekStart(t),6);
      const a=Overview.forecast(rows.filter(r=>r.date<=t),t,1000);
      const actual=rows.filter(r=>r.date>t&&r.date<=end&&r.kind!=='pay').reduce((n,r)=>n+r.amt,0);
      error.push(Math.abs(a.spend+a.need-actual));
    }
    const outlier=Overview.forecast([...rows,{date:addDays(sat,-2),kind:'ppay',amt:5000}],sat,100);
    return [[q.paid,q.collected,q.spend,q.reserve,q.available,q.need,q.balance,q.receipts],
      [fri.paid,fri.collected,fri.need,fri.spend], [plan(0).held,plan(20).held,plan(80).held,plan(0).available,plan(80).available,plan(0).turns.length],
      Math.max(...error),outlier.unusual,outlier.balance<0];
  });
  assert.deepEqual(result,[[0,0,50,100,850,500,350,300],[500,300,0,0],[80,60,0,670,670,1],0,true,true]);
  /* مراجعة 16/12/2026: الجمعية اللي لسه متأكدتش، والأسامي المكتوبة بأكتر من شكل، والبيع الكاش في الاحتياطي */
  const fixes=await p.evaluate(()=>{
    const sat='2027-01-02', wed=addDays(sat,4), base=[];
    for(let i=-9;i<=0;i++){const d=addDays(sat,i*7);base.push({date:addDays(d,1),kind:'pay',amt:300},{date:addDays(d,2),kind:'exp',amt:100},{date:addDays(d,5),kind:'ppay',amt:500})}
    // جمعية أسبوعية كل جمعة، مكتوبة مرة «قسط جمعية أم أحمد» ومرة «جمعيه ام  احمد»
    const jm=[];for(let i=-6;i<=-1;i++)jm.push({date:addDays(sat,i*7+6),kind:'exp',amt:70,key:'جمعية|'+Overview.nameKey(i%2?'قسط جمعية أم أحمد':'جمعيه ام  احمد'),label:'جمعية أم أحمد'});
    const k=jm[0].key, rule={key:k,name:'جمعية أم أحمد',amount:70,cycle:'week',due:addDays(sat,6),since:wed};
    const a=Overview.forecast([...base,...jm],wed,1000);
    const early=Overview.forecast([...base,...jm,{date:wed,kind:'exp',amt:70,key:k}],wed,930);
    const b=Overview.forecast([...base,...jm],wed,1000,{rules:[rule]});
    const back=Overview.forecast([...base,...jm],wed,1000,{rules:[{...rule,due:addDays(sat,-1)}]});
    const other={key:'جمعية|الحاج',name:'جمعية الحاج',amount:70,cycle:'week',due:addDays(sat,-1),since:wed};
    const lost=Overview.forecast([...base,...jm],wed,1000,{rules:[other]});
    const linked=Overview.forecast([...base,...jm],wed,1000,{rules:[{...other,alias:[{key:k,name:'جمعية أم أحمد'}]}]});
    const r2=[];for(let i=-9;i<=0;i++){const d=addDays(sat,i*7);r2.push({date:d,kind:'exp',amt:400},{date:addDays(d,1),kind:'cs',amt:300},{date:addDays(d,2),kind:'exp',amt:200},{date:addDays(d,3),kind:'pay',amt:500})}
    const cs=Overview.forecast(r2,wed,1000), noCs=Overview.forecast(r2.map(x=>x.kind==='cs'?{...x,kind:'inc'}:x),wed,1000);
    return {
      names:['قسط جمعية أم أحمد','جمعيه ام  احمد','دفع الجمعية: أمّ أحمد','جمعية ام محمد','جمعية الحاج','جمعية الحاج محمد','جمعية ٢','جمعية 2'].map(Overview.nameKey),
      unsure:[a.guess,a.unsure.length,a.suggestions.length,a.spend,a.available],
      early:[early.guess,early.suggestions[0].cycle,early.available],
      confirmed:[b.guess,b.held,b.suggestions.length,b.available],
      back:[back.held,back.late.length],
      lost:[lost.late.length,lost.late[0]?.amt,lost.held,lost.guess],
      linked:[linked.late.length,linked.held,linked.guess,linked.suggestions.length],
      cash:[cs.reserve,noCs.reserve,cs.collected,cs.receipts]
    };
  });
  // الأسامي: نفس الجمعية بأكتر من كتابة = اسم واحد، والجمعيات المختلفة (حتى لو اسم جوه اسم) بتفضل مختلفة
  assert.deepEqual(fixes.names,['اماحمد','اماحمد','اماحمد','اممحمد','الحاج','الحاجمحمد','2','2']);
  // مش متأكدة: قسط الجمعة محجوز مؤقت مرة واحدة (مش في متوسط الصرف كمان)، ولو اتدفعت بدري متتحجزش وتفضل أسبوعية
  assert.deepEqual(fixes.unsure,[70,1,1,0,930]);
  assert.deepEqual(fixes.early,[0,'week',930]);
  // بعد التأكيد: نفس المتاح بالظبط، محجوزة من الخطة بس من غير المؤقت (مفيش خصم مرتين)
  assert.deepEqual(fixes.confirmed,[0,70,0,930]);
  // أول قسط في الخطة ميعاده عدّى واتدفع: ميتحجزش تاني
  assert.deepEqual(fixes.back,[70,0]);
  // اسم مختلف = قسط متأخر بيبان، والربط بإيده بيحسب الدفعة وبيشيل الحجز المكرر
  assert.deepEqual(fixes.lost,[1,70,140,70]);
  assert.deepEqual(fixes.linked,[0,70,0,0]);
  // البيع الكاش الفعلي بيصغّر الاحتياطي، ومبيدخلش «التحصيل» ولا التحصيل المتوقع
  assert.deepEqual(fixes.cash,[400,600,500,0]);
  const validation=await p.evaluate(()=>{
    // Vary the weekly spend and add a single exceptional supplier payment.
    const rows=[], start='2026-09-05';
    for(let i=0;i<12;i++){
      const d=addDays(start,i*7);
      rows.push({date:d,kind:'pay',amt:10000},{date:addDays(d,3),kind:'exp',amt:1000+100*(i%3)},
        {date:addDays(d,5),kind:'ppay',amt:i===9?14000:6000});
    }
    let total=0,shortfalls=0;
    for(let i=56;i<84;i++){
      const date=addDays(start,i), end=addDays(weekStart(date),6);
      const past=rows.filter(r=>r.date<=date);
      const remaining=rows.filter(r=>r.date>date&&r.date<=end&&r.kind!=='pay').reduce((s,r)=>s+r.amt,0);
      const q=Overview.forecast(past,date,9000);
      total+=Math.abs(q.spend+q.need-remaining);
      if(remaining>9000)shortfalls++;
    }
    return {days:28,meanAbsoluteErrorPiasters:Math.round(total/28),shortfalls};
  });
  console.log('Synthetic rolling validation',validation);
  assert.equal(validation.shortfalls,5);
  assert(validation.meanAbsoluteErrorPiasters>0);
  // «كل التقارير» = صفحة التقارير: كل تقارير المصنع في 4 مجموعات (كل واحد مرة واحدة)، والإعدادات في صفحة الإعدادات
  await p.click('#p-overview [data-fx=reports]');
  await p.waitForSelector('#p-rep.on .fxReps');
  const reports=await p.locator('#p-rep .fxLinks button').evaluateAll(nodes=>nodes.map(n=>n.dataset.fx));
  assert.deepEqual([...reports].sort(),['accuracy','allocation','capital','clients','cost','flow','margin','missing','point','profitability','quote','raw','stock','supFlow','trend','truck']);
  assert.deepEqual(await p.locator('#p-rep .fxReps h3').allTextContents(),['الفلوس','العملاء','الموردين والخامات','المصنع']);
  // تنبيهات المصنع (زي فاتورة من غير وزن) بقت فوق مجموعته بدل الرئيسية
  await p.evaluate(()=>{const e={...db.entries.find(e=>e.party==='bb'),id:'no_kg',mkNL:true,lines:[]};db.entries.push(e);reindex();renderReports()});
  await p.waitForFunction(()=>$('#fxFac').textContent.includes('1 حركة من غير وزن'));
  await p.evaluate(()=>{db.entries=db.entries.filter(e=>e.id!=='no_kg');reindex();renderReports()});
  await snap('reports');
  for(const key of reports){
    await p.click('#p-rep .fxLinks [data-fx="'+key+'"]');
    if(key==='supFlow'){await p.waitForSelector('#srMode');await p.evaluate(()=>closeModal());continue}
    await p.waitForSelector('.fxDetail');
    if(key==='flow'){
      // اللي كان في «حركة الأسبوع» على الرئيسية، والدوس على المبيعات بيفتح فواتيرها
      const flow=await p.innerText('.fxDetail');
      for(const x of ['49,500','69,100','950','465'])assert(flow.includes(x),x);   // المبيعات والمشتريات وكيلو الوارد والخارج
      await p.click('.fxDetail [data-fx="moves:sales"]');
      assert((await p.innerText('.fxDetail')).includes('مشروع تجريبي'));
    }
    if(key==='raw'){await p.selectOption('#fxPeriod','week');assert.equal(await p.inputValue('#fxPeriod'),'week');await p.selectOption('#fxPeriod','60')}
    if(key==='quote'){await p.fill('#fxN2','400');assert((await p.innerText('#fxPrice')).includes('فرق الطلب'))}
    if(key==='profitability'){
      assert((await p.innerText('.fxDetail')).includes('تاجر تجريبي'));
      await p.locator('.fxDetail summary').first().click();
      await snap('profitability');
    }
    if(key==='cost'){assert((await p.innerText('.fxDetail')).includes('نصيب الكيلو من المصاريف'));await snap('cost')}
    await p.click('.fxDetail [data-fx=close]');
  }
  await p.evaluate(()=>go('set'));
  await p.waitForSelector('#p-set.on');
  await p.evaluate(()=>$('#sFxF').closest('.card').classList.remove('shut'));
  await p.click('#sFxF');assert.equal(await p.locator('.fxDetail [data-fx=saveFactory]').count(),1);await p.click('.fxDetail [data-fx=close]');
  await p.click('#sFxC');assert.equal(await p.locator('.fxDetail [data-fx=save]').count(),1);await p.click('.fxDetail [data-fx=close]');
  await p.click('#fxHome');
  await p.waitForSelector('#p-overview.on #fxBody:not(.fxOld) [data-fx=liquidity]');
  await p.evaluate(()=>{
    const sample=db.entries.find(e=>e.party==='aa'&&e.kind==='inv');
    const ret={...sample,id:'check_return',kind:'rinv',lines:[{...sample.lines[0],qty:10}],disc:5000};
    applyAmounts(ret);
    db.entries.push(ret,{...sample,id:'check_missing',party:'bb',mkNL:true,lines:[]});
    reindex();Overview.show('profitability');
  });
  const customers=p.locator('.fxDetail details');
  assert((await customers.last().innerText()).includes('تكلفة ناقصة'));
  await customers.first().locator('summary').click();
  assert((await customers.first().innerText()).includes('33,800'));
  await p.click('.fxDetail [data-fx=close]');
  await p.evaluate(()=>{db.entries=db.entries.filter(e=>!e.id.startsWith('check_'));reindex()});
  assert.deepEqual(await p.evaluate(()=>{
    const t='2027-01-16';
    const rows=[{kind:'pay',date:'2027-01-02',amt:200},{kind:'pay',date:'2027-01-09',amt:900}];
    const [w]=Overview.weeklyChecks(rows,t,{});
    return [w.expected.pay,w.actual.pay,Overview.distribute([200,100],150),
      Overview.distribute([1,1,1],2).reduce((a,b)=>a+b),Overview.distribute([20],-1),Overview.distribute([20],40)];
  }),[200,900,[100,50],2,[0],[20]]);
  await p.evaluate(()=>{
    const e={id:'test_prior',date:addDays(weekStart(todayISO()),-21),kind:'ppay',party:'cc',amt:30000,vault:db.vaults[0].id,hist:[],at:nowS(),upd:1};
    applyAmounts(e);db.entries.push(e);reindex();Overview.show('allocation');
  });
  const plan=p.locator('.fxDetail input[data-due]').first();
  assert.equal(await plan.inputValue(),'100');
  assert((await p.innerText('.fxDetail')).includes('صافي مسحوبات الأسبوع'));
  await snap('allocation');
  await plan.fill('٩٩٩٩٩٩');
  assert.equal(await plan.getAttribute('aria-invalid'),'true');
  await plan.fill('١٢٫٥');
  assert.equal(await plan.getAttribute('aria-invalid'),'false');
  assert((await p.innerText('#fxPlan')).includes('12.5'));
  await p.click('.fxDetail [data-fx=split]');
  assert.equal(await plan.inputValue(),'١٢٫٥');
  await p.uncheck('.fxDetail [data-pin]');
  await p.click('.fxDetail [data-fx=maximum]');
  assert.equal(await plan.inputValue(),'68800');
  await p.click('.fxDetail [data-fx=allocation]');
  assert.equal(await plan.inputValue(),'100');
  await p.click('.fxDetail [data-fx=close]');
  await p.evaluate(()=>Overview.show('accuracy'));
  assert((await p.innerText('.fxDetail')).includes('الفعلي'));
  await snap('accuracy');
  await p.click('.fxDetail [data-fx=close]');
  await p.evaluate(()=>{db.entries=db.entries.filter(e=>e.id!=='test_prior');reindex()});
  assert.equal(await state(),before);
  await p.evaluate(()=>{
    const date=todayISO(), vault=db.vaults[0].id;
    db.vaults.push({id:MKV,name:'اختبار',open:100000,del:false});
    for(const [kind,party,amt] of [['pay','aa',20000],['ppay','cc',7000]]){
      const e={id:newId('e_'),date,kind,party,amt,vault:MKV,hist:[],at:nowS(),upd:1};
      applyAmounts(e);db.entries.push(e);
    }
    for(const [type,amt,props] of [['tr',10000,{to:MKV}],['exp',5000,{note:'جمعية تجريبية'}],['exp',9000,{nv:1}],['exp',1000,{del:true}]]){
      db.txs.push({id:newId('t_'),date,type,amt,vault,cat:'c_exp1',hist:[],at:nowS(),upd:1,...props});
    }
    reindex(); Overview.draw();
  });
  await p.waitForSelector('#fxBody:not(.fxOld) [data-fx=liquidity]');
  assert((await p.innerText('.fxHero strong')).includes('85,580'));
  /* الكارت الأسود (بطلبه بالصورة 24/12/2026): المصنع كله، وقصاده مصطفى وأحمد كل واحد ومبلغه (ومجموعهم = المصنع كله)، والرقمين على خط واحد، وليا وعليا خانتين قد بعض وأكبر */
  const hero=await p.evaluate(()=>{
    const q=s=>[...document.querySelectorAll('.fxHero '+s)],r=e=>e.getBoundingClientRect(),n=e=>toP(e.textContent),a=q('.hcP b'),b=q('.hcB'),size=e=>getComputedStyle(e).fontSize;
    return {names:q('.hcP>span').map(e=>e.textContent),sum:n(a[0])+n(a[1])===n(q('strong b')[0]),me:n(a[0])===vaultBal(''),ah:n(a[1])===vaultBal(MKV),line:Math.abs(r(a[0]).left-r(a[1]).left)<1,
      side:r(a[0]).right<r(q('strong')[0]).left,same:Math.abs(r(b[0]).width-r(b[1]).width)<1&&r(b[0]).height===r(b[1]).height,big:size(b[0].querySelector('b'))===size(b[1].querySelector('b'))&&parseFloat(size(b[0].querySelector('b')))>=22};
  });
  assert.deepEqual(hero,{names:['مصطفى','أحمد'],sum:true,me:true,ah:true,line:true,side:true,same:true,big:true});
  // ملف شكل قديم (أو لسه موصلش) مبيكسرش الكارت: ترتيبه جاي مع كوده
  assert.deepEqual(await p.evaluate(()=>{const l=document.querySelector('link[href*="overview.css"]'),d=s=>getComputedStyle(document.querySelector('.fxHero '+s)).display;l.disabled=true;const x=[d('.hcT'),d('.hcP'),d('.hcW')];l.disabled=false;return x}),['flex','grid','grid']);
  const untouched=await state();
  for(const [key,amount,names,absent] of [
    ['sales','49,500',['تاجر تجريبي','مشروع تجريبي'],'مورد تجريبي'],
    ['pay','200',['تاجر تجريبي'],'مشروع تجريبي'],
    ['ppay','70',['مورد تجريبي'],'تاجر تجريبي'],
    ['raw','68,500',['مورد تجريبي','سابك','مبلور'],'حبر']
  ]){
    const link=p.locator('[data-fx="weekly:'+key+'"]');
    assert((await link.innerText()).includes(amount));
    await link.click();
    const detail=await p.innerText('.fxDetail');
    assert(names.every(n=>detail.includes(n))&&!detail.includes(absent),detail);
    assert((await p.locator('.fxDetail .fxRow b').first().innerText()).includes(amount));
    assert.equal(await p.locator('.fxDetail .fxRow').count(),key==='sales'?3:key==='raw'?7:2);   // الخامات: الإجمالي ونوعين وبندين، والحبر مقفول تحت، وكل المشتريات
    await snap('week-'+key);
    await p.click('.fxDetail [data-fx=close]');
  }
  assert.equal(await state(),untouched);
  /* 24/12/2026: مورد جديد وخامة اسمها فيه «بيور»، ونحاس، وشكارة من غير وزن، وفاتورة بالإجمالي: كله بيتحسب، والباقي بيبان لوحده */
  await p.evaluate(()=>{
    db.parties.push({id:'nw',name:'مورد جديد تجريبي',sec:'sup',del:false,upd:1});
    const add=(id,lines,o={})=>{const e={id,party:'nw',kind:'pur',date:todayISO(),lines,hist:[],at:nowS(),upd:1,...o};if(lines.length)applyAmounts(e);db.entries.push(e)}, L=(name,qty,unit,price)=>({name,qty,unit,price});
    add('nw1',[L('خامه 3000 بيور',900,'كيلو',7000),L('مبلور لوكس',100,'كيلو',5000),L('نحاس 0.5',10,'كيلو',60000)]);
    add('nw2',[L('شكاره بكر',1,'وحدة',300000),L('سوسته رصاصى',100,'كيلو',3000),L('ماجيك',2,'وحدة',30000)]);
    add('nw3',[],{cr:250000,dr:0,mkNL:1});reindex();dataVer++;Overview.draw();
  });
  await p.waitForFunction(()=>$('#fxBody:not(.fxOld) [data-fx="weekly:raw"] b')?.textContent==='148,000');   // 68,500 القديم + 63,000 + 5,000 + 6,000 + 3,000 + 2,500
  await p.click('[data-fx="weekly:raw"]');
  const raw=await p.innerText('.fxDetail');
  for(const x of ['148,000','مورد جديد تجريبي','خامه 3000 بيور','نحاس','فاتورة بالإجمالي','مشتريات مش خامات · 4,200','كل اللي اشتريته من الموردين','152,200'])assert(raw.includes(x),x);
  assert(!raw.includes('ماجيك 1')&&await p.locator('.fxDetail details .fxRow').count()===3);   // السوستة والماجيك والحبر
  await p.click('.fxDetail [data-fx=close]');
  assert.deepEqual(await p.evaluate(async()=>(await docRun(true)).bad.filter(x=>x.k==='raw:week').length),0);
  assert.equal(await p.evaluate(()=>{const f=Overview.purchases;Overview.purchases=(...a)=>({...f(...a),raw:1});return docRun(true).then(r=>{Overview.purchases=f;return r.bad.filter(x=>x.k==='raw:week').length})}),1);
  await p.evaluate(()=>{db.entries=db.entries.filter(e=>!/^nw\d/.test(e.id));db.parties=db.parties.filter(x=>x.id!=='nw');reindex();dataVer++;Overview.draw()});
  await p.waitForFunction(()=>$('#fxBody:not(.fxOld) [data-fx="weekly:raw"] b')?.textContent==='68,500');
  assert.equal(await p.locator('[data-fx=liquidity] .fxAlarm').count(),0);
  await p.click('[data-fx=liquidity]');
  const alarm=await p.innerText('.fxDetail .fxAlarm');
  assert(alarm.includes('مش متأكدة')&&alarm.includes('50'),alarm);
  await p.click('.fxPlan summary');
  await p.fill('.fxPlan [name=due]',await p.evaluate(()=>todayISO()));
  await p.click('.fxPlan [data-fx^="rule:"]');
  assert.equal(await p.evaluate(()=>getSet('fxLiquidity',{}).rules[0].amount),5000);
  // قسط النهارده اتدفع قبل التأكيد: ميتحجزش تاني، والتحذير راح
  assert.deepEqual(await p.evaluate(()=>{const {q}=Overview.liquidity();return [q.held,q.guess,q.suggestions.length]}),[0,0,0]);
  assert.equal(await p.locator('.fxDetail .fxAlarm').count(),0);
  await p.fill('#fxFloor','1200');
  await p.click('[data-fx=floor]');
  assert.equal(await p.evaluate(()=>getSet('fxLiquidity',{}).floor),120000);
  await p.click('.fxDetail [data-fx=close]');
  await p.waitForFunction(()=>!document.querySelector('#mask.on'));
  // الرسم التاني لوحده بيستنى الصباع يسيب الشاشة (قاعدة التهنيجة 31/10/2026) ومبيترسمش وهو ماسك
  assert.equal(await p.evaluate(()=>{touchN=1;dataVer++;Overview.tick();return $('#p-overview').dataset.version===String(dataVer)}),false);
  await p.evaluate(()=>{touchN=0});
  await p.waitForFunction(()=>$('#p-overview').dataset.version===String(dataVer));
  // الفائض كبير وأخضر والعجز كبير وأحمر
  const css=(prop,v)=>p.evaluate(([prop,v])=>{const s=document.createElement('b');s.style[prop]='var('+v+')';$('#p-overview').append(s);const c=getComputedStyle(s)[prop];s.remove();return c},[prop,v]);
  await p.evaluate(()=>{
    for(let w=1;w<=3;w++){const e={id:newId('e_'),date:addDays(weekStart(todayISO()),5-7*w),kind:'ppay',party:'cc',amt:5000,vault:db.vaults[0].id,hist:[],at:nowS(),upd:1};applyAmounts(e);db.entries.push(e)}
    reindex();Overview.draw();
  });
  await p.waitForSelector('#fxBody:not(.fxOld) .fxGap.pos');
  assert.equal(await p.$eval('.fxGap.pos b',b=>getComputedStyle(b).color),await css('color','--green'));
  assert.equal(await p.$eval('.fxGap.pos b',b=>getComputedStyle(b).fontSize),await css('fontSize','--f4'));
  await p.evaluate(()=>{
    const e={id:newId('e_'),date:addDays(weekStart(todayISO()),-2),kind:'ppay',party:'cc',amt:5e8,vault:db.vaults[0].id,hist:[],at:nowS(),upd:1};
    applyAmounts(e);db.entries.push(e);reindex();Overview.draw();
  });
  await p.waitForSelector('#fxBody:not(.fxOld) .fxRow.fxGap.neg');
  assert.equal(await p.$eval('.fxRow.fxGap.neg b',b=>getComputedStyle(b).color),await css('color','--red'));
  assert((await p.innerText('.fxRow.fxGap.neg')).includes('عجز متوقع'));
  // المحجوز أكتر من الفلوس: الكلام بيقول كده بدل «تقدر تدفع» برقم بالسالب
  assert((await p.innerText('.fxPayT')).includes('المحجوز أكتر من اللي معاك بـ')&&!(await p.innerText('.fxPayT')).includes('-'));
  // فحص البيانات: تحصيل ودفعات الأسبوع في السيولة = جمع الدفعات نفسها، والقسط المتأخر بيتقال في الفحص الأسبوعي
  assert.deepEqual(await p.evaluate(async()=>{const r=await docRun(true);return [r.bad.filter(x=>x.k.startsWith('liq:')).length,r.warn.filter(x=>x.k.startsWith('liq:')).length]}),[0,0]);
  const late=await p.evaluate(async()=>{
    const c=getSet('fxLiquidity',{});
    putSet('fxLiquidity',{...c,rules:[...c.rules,{key:'جمعية|غايبه',name:'جمعية غايبة',amount:3000,cycle:'week',due:addDays(todayISO(),-7),since:todayISO()}]});
    const r=await docRun(true);return r.warn.filter(x=>x.k.startsWith('liq:late')).map(x=>x.t);
  });
  assert.equal(late.length,1);assert(late[0].includes('جمعية غايبة'),late[0]);
  /* المتأخرين مش في الرئيسية خالص (شالهم مرتين بطلبه). مكانهم: كارت العملاء على الموبايل، ومجموعة «العملاء» في التقارير، والاتنين بيفتحوا أساميهم */
  assert.equal(await p.locator('#p-overview .fxAlert').count(),0);
  await p.evaluate(()=>{
    for(const [kind,ago,o] of [['open',90,{dr:900000,cr:0}],['pay',60,{amt:1000,vault:db.vaults[0].id}]]){const e={id:'late_'+kind,date:addDays(todayISO(),-ago),kind,party:'bb',hist:[],at:nowS(),upd:1,...o};applyAmounts(e);db.entries.push(e)}
    reindex();Overview.draw();
  });
  await p.waitForSelector('#fxBody:not(.fxOld) [data-fx=liquidity]');
  assert(!(await p.innerText('#p-overview')).includes('متأخر')&&await p.locator('#p-overview .fxAlert').count()===0);
  await p.evaluate(()=>go('home'));await p.waitForSelector('#p-home.on #hkLate');
  await p.click('#hkLate');assert.equal(await p.locator('#modal .pt[data-p]').count(),1);await p.evaluate(()=>closeModal());
  await p.evaluate(()=>{repKind='home';go('rep')});await p.waitForSelector('#fxCus [data-fx=late]');
  assert.equal(await p.innerText('#fxCus'),'متأخرين في الدفع · 1 ‹');
  await p.click('#fxCus [data-fx=late]');
  assert.deepEqual(await p.locator('#modal .pt[data-p]').evaluateAll(x=>x.map(e=>e.dataset.p)),await p.evaluate(()=>lateParties().map(x=>x.id)));
  await p.click('#modal .pt[data-p]');await p.waitForSelector('#p-party.on');
  await p.evaluate(()=>{db.entries=db.entries.filter(e=>!e.id.startsWith('late_'));reindex()});
  /* حالة المزامنة جنب التاريخ */
  assert.deepEqual(await p.evaluate(()=>{
    go('overview');route();const el=()=>[$('.fxStatus').dataset.s,$('.fxStatus').textContent], was=[syncErr,db.cfg.lastSync], out=[], top=$('#bSyncM'), cls=top.className;
    top.className='homebtn lockbtn ok';syncErr='';db.cfg.lastSync=Date.now();Overview.sync();out.push(el()[0],el()[1].startsWith('اتحدّث '));
    top.className='homebtn lockbtn bad';syncErr='x';Overview.sync();out.push(...el());[syncErr,db.cfg.lastSync]=was;top.className=cls;Overview.sync();return out;
  }),['ok',true,'bad','مش واصل دلوقتي']);
  /* الملايين بقروش على أصغر موبايل: مفيش رقم مقطوع ولا تمرير بالعرض */
  await p.setViewportSize({width:320,height:844});
  await p.evaluate(()=>{const e={id:'big_inv',date:todayISO(),kind:'inv',party:'aa',lines:[{name:'خرطوم مخلوط',qty:1,unit:'لفة',price:1234567825}],hist:[],at:nowS(),upd:1};applyAmounts(e);db.entries.push(e);reindex();Overview.draw()});
  await p.waitForFunction(()=>$('#fxBody:not(.fxOld) [data-fx="weekly:sales"] b')?.textContent.includes('.25'));
  assert.deepEqual(await p.evaluate(()=>[document.documentElement.scrollWidth<=innerWidth,...['weekly:sales','capital'].map(k=>{const b=$('#p-overview [data-fx="'+k+'"]'),n=b.querySelector('b').getBoundingClientRect(),r=b.getBoundingClientRect();return n.left>=r.left&&n.right<=r.right})]),[true,true,true]);
  await p.evaluate(()=>{db.entries=db.entries.filter(e=>e.id!=='big_inv');reindex()});
  await p.setViewportSize({width:390,height:844});
  await p.click('nav button[data-go=home]');
  await p.waitForSelector('#p-home.on');
  await p.click('#fxHome');await p.waitForSelector('#p-overview.on');
  await p.evaluate(()=>docModal(P.get('aa'),'inv'));
  await p.fill('#dcLines input[data-f=name]','خرطوم 16 مم 3.750 ك بيور');
  await p.keyboard.press('Enter');await p.keyboard.type('100');
  await p.keyboard.press('Enter');assert.equal(await p.evaluate(()=>document.activeElement.dataset.f),'price');
  assert.equal(await p.inputValue('#dcLines .li:first-child [data-f=price]'),'375');
  await p.fill('#dcLines .li:first-child [data-f=price]','380');
  await p.locator('#dcDate').focus();
  assert((await p.innerText('#dcLines .li:first-child .lt2')).includes('38,000'));
  await snap('invoice');
  assert(await p.evaluate(()=>document.querySelector('#dcLines [data-f=name]').offsetWidth>300));
  assert.deepEqual(errors,[]);
  console.log('Dashboard, drilldowns, read-only balances, navigation and invoice passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
