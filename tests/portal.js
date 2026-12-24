'use strict';
const {memServer,memStore}=require('../server/test/mem');
module.exports=async function portal(device,unlock,eq) {
  const server=await memServer(), store=memStore();
  const {mailbox}=await import('../server/src/partner.js');
  server.url='https://factory-sync.mostafasukar33.workers.dev/';
  server.log=[];
  const ctx=await device(server);
  const A=await ctx.page('accounts.html');
  await unlock(A,true);
  const requests=[];
  await A.context().route(server.url+'?s=ptn',async route=>{
    const b=route.request().postDataJSON();
    requests.push(b);
    // زي server/src/index.js: التذكرة غلط = key، وجهاز تاني زامن في نفس اللحظة = stale
    const owner=!['read','subscribe','find'].includes(b.op);
    if(owner && !await server.core.auth(b.k)) return route.fulfill({status:403,headers:{'Access-Control-Allow-Origin':'*'},json:{ok:false,error:'key'}});
    if(owner && b.op==='publish' && b.rev!==server.core.seq()) return route.fulfill({status:409,headers:{'Access-Control-Allow-Origin':'*'},json:{ok:false,error:'stale'}});
    await route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:mailbox(store,b,owner)});
  });
  await A.evaluate(async()=>{
    await ptnLoad();
    const at=nowS();
    const v={id:'ip_test',mode:'k',name:'شريك تجريبي',parties:[{party:'c_test',from:'2020-01-01'}],at,upd:at,hist:[],del:false};
    db.ivps.push(v);
    db.parties.push({id:'c_test',sec:'mkt',name:'شركة النور',at,upd:at,del:false});
    db.ivrs.push({id:'ir_test',iv:v.id,k:'cap',amt:1234567,date:'2026-01-02',at,upd:at,del:false});
    reindex();
    Object.assign(db.cfg,{sheetKey:'portal-test-key',sheetOk:true,lastSync:at});
    await srvBoot();
    if(!srvOn()) throw Error(JSON.stringify(srvS()));
    go('jrd/iv/ip_test');
  });
  A.setDefaultTimeout(15000);
  await A.click('#ptLink');
  // مزامنة تانية شغالة وقت الدوسة: الرقم لازم يظهر برضه (كانت بتفشّل GitHub بالصدفة)
  await A.evaluate(()=>{ syncing=true; setTimeout(()=>{ syncing=false; },900); });
  await A.click('#plNew');
  await A.waitForSelector('#plPin');
  if(process.env.PORTAL_SHOTS){ await A.waitForFunction(()=>document.getAnimations().every(a=>a.playState!=='running')); await A.screenshot({path:process.env.PORTAL_SHOTS+'modal.png'}); }
  const pin=(await A.textContent('#plPin')).trim();
  eq('الرقم السري ٦ أرقام، والرابط ثابت من غير أكواد',[/^\d{6}$/.test(pin),await A.evaluate(()=>[...document.querySelectorAll('.stack b')].some(b=>/partner\/?$/.test(b.textContent)))],[true,true]);
  const url=new URL('partner/',A.url()).href;
  const B=await A.context().newPage();
  B.setDefaultTimeout(15000);
  await B.goto(url);
  await B.waitForSelector('#pinIn');
  if(process.env.PORTAL_SHOTS) await B.screenshot({path:process.env.PORTAL_SHOTS+'pin.png'});
  await B.fill('#pinIn','12345');
  await B.click('#pinGo');
  eq('رقم ناقص: بيقول ٦ أرقام ومبيدوّرش',await B.textContent('#pinMsg'),'الرقم السري ٦ أرقام.');
  await B.fill('#pinIn',pin==='000000'?'000001':'000000');
  await B.click('#pinGo');
  await B.waitForFunction(()=>document.querySelector('#pinMsg').textContent.includes('غير صحيح'));
  await B.fill('#pinIn',pin);
  await B.click('#pinGo');
  await B.waitForSelector('.hero');
  await B.reload();
  await B.waitForSelector('.hero');
  eq('الموبايل بيفتكر الرقم: الفتحة التانية من غير رقم',await B.evaluate(()=>!document.querySelector('#pinForm')),true);
  eq('الرابط يعرض نفس رصيد الشريك بالقرش',await B.textContent('.big'),'12,345.67');
  const saved=await B.evaluate(()=>localStorage.getItem('partner-v1'));
  eq('مفتاح الرابط والرقم السري والاسم لا يصلوا للصندوق',[saved.split('.')[1],pin,'شريك تجريبي'].some(x=>JSON.stringify(requests).includes(x)),false);
  const notifications=[];
  await A.route('https://app.flashoneg.com/push',route=>{
    notifications.push(route.request().postDataJSON());
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{ok:true,st:[201]}});
  });
  await B.evaluate(()=>{
    const s={endpoint:'https://web.push.apple.com/test',keys:{
      p256dh:'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',auth:'BTBZMqHH6r4Tts7J_aSIgg'}};
    const pushManager={getSubscription:async()=>null,subscribe:async()=>({toJSON:()=>s})};
    Object.defineProperty(navigator.serviceWorker,'ready',{value:Promise.resolve({scope:new URL('./',location.href).href,pushManager})});
    Notification.requestPermission=async()=>'granted';
  });
  await B.click('#push');
  await B.waitForFunction(()=>document.querySelector('#notice').textContent.includes('تم تفعيل'));
  await A.evaluate(async()=>{
    const at=nowS(),date='2026-01-06';
    const invoice={id:'inv_portal',party:'c_test',kind:'inv',date,at,upd:at,del:false,dr:2000000,cr:0,lines:[{name:'خامة اختبار',unit:'كيلو',qty:200,price:10000}]};
    db.entries.push(invoice,{id:'pay_portal',party:'c_test',kind:'pay',date:'2026-01-08',at,upd:at,del:false,dr:0,cr:750000});
    db.ivrs.push({id:'ir_cost',iv:'ip_test',k:'cost',src:invoice.id,date,at,upd:at,del:false,hist:[],bp:5000,mat:7000,mfg:1000,
      sale:2000000,kg:200,matT:1400000,mfgT:200000,fr:0,net:400000,amt:200000,sig:Partner.sigOf(invoice),
      ls:[{n:'خامة اختبار',q:200,u:'كيلو',w:1,m:7000,mt:1400000,ft:200000,s:2000000}]});
    reindex(); await syncNow();
  });
  await A.waitForFunction(()=>!syncing);
  await B.waitForFunction(()=>{
    document.querySelector('#refresh').click();
    return document.querySelector('.big')?.textContent==='14,345.67';
  },null,{polling:400});
  await B.locator('summary').filter({hasText:'جزئية'}).click();
  eq('الفاتورة المؤكدة والدفعة الجزئية وصلوا بعد المزامنة',await B.evaluate(()=>document.querySelector('details[open] article').innerText.includes('خامة اختبار')&&document.querySelector('details[open] article').innerText.includes('12,500.00')),true);
  eq('جهاز تاني زامن في نفس اللحظة: مفيش رسالة «تعذر»، والمزامنة الجاية بترفعه',await A.evaluate(async()=>{
    const S=srvS(), cur=S.cur; let msg='';
    const t0=window.toast; window.toast=m=>{msg=m;};
    const st=window.schedSync; let again=0; window.schedSync=()=>{again++;};
    const t=nowS(); db.ivrs.push({id:'ir_stale',iv:'ip_test',k:'cap',amt:100,date:'2026-01-03',at:t,upd:t,svy:t,del:false}); reindex();
    try { S.cur=cur-1; await (await import('./lib/partner-link.js')).afterSync(db); }
    finally { S.cur=cur; window.toast=t0; window.schedSync=st; db.ivrs.pop(); reindex(); }
    return [msg,again];
  }),['',1]);
  for(const width of [360,1280]){
    await B.setViewportSize({width,height:830});
    eq('بدون تمرير أفقي '+width,await B.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if(process.env.PORTAL_SHOTS) await B.screenshot({path:process.env.PORTAL_SHOTS+width+'.png',fullPage:true});
  }
  eq('إشعار واحد مشفر للوسيط بدون الأرقام أو مفاتيح فك التشفير',
    [notifications.length,!!notifications[0]?.subs[0].sealed,notifications[0]?.subs[0].s.keys,notifications[0]?.m],[1,true,undefined,undefined]);
  await B.reload();
  await B.waitForSelector('.hero');
  await A.click('#plNew');
  await A.click('#cOk');
  await A.waitForFunction(p=>document.querySelector('#plPin')&&document.querySelector('#plPin').textContent.trim()!==p,pin);
  const pin2=(await A.textContent('#plPin')).trim();
  await B.click('#refresh');
  await B.waitForSelector('#pinForm');
  eq('الرقم الجديد: الرقم القديم بيقف والشريك بيتسأل تاني',[await B.evaluate(()=>localStorage.getItem('partner-v1')),(await B.textContent('#pinMsg')).includes('الرقم الجديد')],[null,true]);
  await B.fill('#pinIn',pin);
  await B.click('#pinGo');
  await B.waitForFunction(()=>document.querySelector('#pinMsg').textContent.includes('غير صحيح'));
  await B.fill('#pinIn',pin2);
  await B.click('#pinGo');
  await B.waitForSelector('.hero');
  eq('الرقم الجديد يطابق الرصيد',await B.textContent('.big'),'14,345.67');
  await A.click('#plStop');
  await A.click('#cOk');
  await A.waitForFunction(()=>!db.ivps.find(v=>v.id==='ip_test').portal);
  await B.click('#refresh');
  await B.waitForSelector('#pinForm');
  eq('الإيقاف يمسح الكشف عند التحديث',await B.evaluate(()=>localStorage.getItem('partner-v1')),null);
  await ctx.close();
};
