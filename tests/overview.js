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
    return u.hostname==='fixture.invalid' && fs.existsSync(f) ? r.fulfill({path:f}) : r.abort();
  });
  await p.goto('https://fixture.invalid/accounts.html');
  const pin=String(100000+Math.floor(Math.random()*900000));
  await p.fill('#suP',pin);await p.fill('#suP2',pin);await p.click('#suGo');
  await p.waitForSelector('#fxBody:not(.fxOld) .fxStock');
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
  await p.waitForSelector('#fxBody:not(.fxOld) .fxStock');
  await p.evaluate(()=>document.fonts.ready);
  assert.equal(await p.locator('nav #fxHome').count(),1);
  assert((await p.innerText('#fxBody')).includes('465'));
  await p.waitForSelector('#toast',{state:'hidden',timeout:12000});
  const state=()=>p.evaluate(()=>JSON.stringify([db.entries,db.txs,db.sets]));
  const before=await state();
  for(const width of [320,375,390,430,1440]){
    await p.setViewportSize({width,height:844});
    await p.waitForSelector('#fxBody:not(.fxOld) .fxStock');
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(width<1000)assert.equal(await p.locator('nav :is(a,button):visible').count(),6);
    if(width<1000)assert(await p.evaluate(()=>{
      const boxes=Array.from(document.querySelectorAll('nav :is(a,button)'),el=>el.getBoundingClientRect()).filter(x=>x.width).sort((a,b)=>a.x-b.x);
      return boxes.every((b,i)=>b.width>=44&&b.height>=44&&(!i||b.left>=boxes[i-1].right-1));
    }));
    if(width===390||width===1440)await snap('summary-'+width);
  }
  await p.setViewportSize({width:390,height:844});
  await p.click('[data-fx="period:week"]');
  await p.click('[data-fx="intake"]');
  assert.equal(await p.inputValue('#fxPeriod'),'week');
  await p.selectOption('#fxPeriod','60');
  await p.click('.fxDetail [data-fx=close]');
  await p.click('[data-fx="period:today"]');
  for(const key of await p.locator('#p-overview .fxLinks button').evaluateAll(nodes=>nodes.map(n=>n.dataset.fx))){
    await p.click('#p-overview .fxLinks [data-fx="'+key+'"]');
    await p.waitForSelector('.fxDetail');
    if(key==='quote'){await p.fill('#fxN2','400');assert((await p.innerText('#fxPrice')).includes('فرق الطلب'))}
    if(key==='cost')await snap('cost');
    await p.click('.fxDetail [data-fx=close]');
  }
  assert.equal(await state(),before);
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
