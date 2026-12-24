/* رابط الشريك من ناحية الحسابات (بيتحمّل وقت الحاجة بس، من «رابط الشريك» في صفحة الشريك وبعد كل مزامنة مع السيرفر).
   - manage(v): نافذة الرابط عند مصطفى: إنشاء، تجديد، إيقاف، نسخ/مشاركة، وآخر فتح.
   - afterSync(d): بعد كل srvSync ناجح بيشفّر Partner.summary(v) (بعين الشريك بس) ويرفعه لصندوق الشريك، ولو اتغير بيبعت إشعار.
   - المفتاح (secret) محفوظ ملفوف بتشفير الحسابات في v.portal، والسيرفر عمره ما بيشوفه ولا اسم الشريك ولا أرقامه.
   - stale = جهاز تاني زامن في نفس اللحظة: مبنقولش «تعذر»، المزامنة الجاية بترفعه. */
import {random, url64, channel, request, lookupOf, wrap} from '../partner/wire.js';

/* الرابط ثابت للكل (بطلبه 19/12): app.flashoneg.com/partner، وكل شريك ليه رقم سري ٦ أرقام. في الاختبار (localhost) نفس السيرفر المحلي */
const PORTAL = /^(localhost|127\.)/.test(location.hostname) ? new URL('partner/', location.href).href : 'https://app.flashoneg.com/partner';
const newPin = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
const pinned = new Set();   // الصناديق اللي رقمها السري اتحط على السيرفر في الفتحة دي

const last = new Map();
const call = (k, box, op, fields={}) => request({k,box,op,...fields}, SRV_URL);
async function unlock(v,K) {
  const {box,data} = v.portal;
  const {secret,pin} = await srvOpen(K,{kind:'portal',id:v.id,upd:1,data});
  return {box,secret,pin,wire:await channel(box,secret)};
}
/* الرقم السري بيتحط على السيرفر بعد أول رفع للصندوق (لازم الصندوق يكون موجود) */
async function setPin(K,key) {
  if (!key.pin || pinned.has(key.box)) return;
  await call(K.tok,key.box,'pin',{lookup:await lookupOf(key.pin),...await wrap(key.pin,key.secret)});
  pinned.add(key.box);
}

function message(old, next) {
  const money = n => (n/100).toLocaleString('ar-EG-u-nu-latn')+' ج.م';
  if (old.period && old.period < next.period) return 'كشف الشهر السابق متاح · رصيدك الحالي '+money(next.balance);
  const inv = next.invoices.find(x=>!old.invoices.some(y=>JSON.stringify(y)===JSON.stringify(x)));
  if (inv) return (inv.returned?'مرتجع':'فاتورة مؤكدة')+' · حصتك '+money(inv.share);
  for (const c of next.customers) {
    const before = old.customers.find(x=>x.name===c.name);
    if (before && c.payments.length>before.payments.length) return 'دفعة في حساب '+c.name+' · الرصيد '+money(c.balance);
  }
  if (next.movements.length>old.movements.length) {
    const m=next.movements[0];
    return (({draw:'سحب',cap:'تمويل',exp:'حصتك من مصروف',adj:'تسوية'})[m.kind]||'حركة')+' '+money(m.amount)+' · رصيدك '+money(next.balance);
  }
  return 'تم تحديث كشف حسابك · الرصيد '+money(next.balance);
}
async function notify(result,wire,s) {
  if (!result.previous || !result.devices.length) return;
  const {encrypt} = await import('./partner-push.js');
  const body = message(await wire.open(result.previous),s);
  const subs = [];
  for (const device of result.devices) {
    try {
      const {s:sub,k} = await wire.open(device.data,'device');
      const sealed = url64(await encrypt(sub,JSON.stringify({body})));
      subs.push({s:{endpoint:sub.endpoint},k,sealed});
    } catch {} // A damaged subscription must not prevent other deliveries.
  }
  if (subs.length) await fetch('https://app.flashoneg.com/push',{method:'POST',body:JSON.stringify({subs}),referrerPolicy:'no-referrer'});
}

async function publish(v,d,K,rev) {
  const link = v.portal;
  const key = await unlock(v,K), {box,wire} = key;
  const ready = () => db===d && !v.del && link===v.portal && rev===srvS().cur && !srvPend().length && !db.cfg.clash?.some(c=>!c.seen);
  if (!ready()) return;
  const s = {...Partner.summary(v),period:todayISO().slice(0,7)};
  const tag = await wire.tag(JSON.stringify(s));
  if (last.get(box)===tag) return setPin(K,key);
  const data = await wire.seal(s);
  if (!ready()) return;
  const result = await call(K.tok,box,'publish',{data,tag,rev});
  last.set(box,tag);
  await setPin(K,key);
  if (result.changed) await notify(result,wire,s);
}
export async function afterSync(d) {
  if (db!==d || !srvOn()) return;
  const rev = srvS().cur, K = await srvKeys();
  for (const v of d.ivps) {
    if (db!==d) break;
    if (!v.del && v.mode==='k' && v.portal) {
      try { await publish(v,d,K,rev); }
      catch (e) {
        // stale = جهاز تاني زامن في نفس اللحظة: مش مشكلة، المزامنة الجاية بترفعه تاني من غير ما نقلقه
        if (e.message==='stale') { schedSync(); continue; }
        if (db===d && e.message!=='gone') toast('تعذر تحديث رابط الشريك. هنعيد المحاولة مع المزامنة.');
      }
    }
  }
}

export async function manage(v) {
  if (!srvOn()) return toast('لازم سيرفر الحسابات يكون متصل عشان تدير الرابط');
  const d = db, K = await srvKeys(), link=v.portal;
  const active = () => db===d && !v.del && v.portal===link && IDX.ivp.get(v.id)===v;
  if (!active()) return;
  if (!link) {
    try { await call(K.tok,url64(random()),'status'); }
    catch (e) {
      if(e.message==='action') return toast('خدمة الرابط لسه مستنية تحديث سيرفر المصنع');
      if(e.message!=='gone') throw e;
    }
  }
  const status = link ? await call(K.tok,link.box,'status').catch(e=>{
    if(e.message!=='gone') throw e;
    return null;
  }) : null;
  const key = status && await unlock(v,K);
  if (!active()) return;
  const date = n => new Date(n).toLocaleString('ar-EG');
  const ok = status && key && key.pin && status.pin;
  const msg = 'كشف حسابك في الشراكة مع فلاش أون:\n'+PORTAL+'\n(الرقم السري هيوصلك لوحده)';
  modal('<h3>رابط '+esc(v.name)+'</h3><div class="stack">'+
    (ok ? '<p>الرابط (واحد لكل الشركاء)<br><b dir="ltr">'+esc(PORTAL.replace(/^https?:\/\//,''))+'</b></p>'+
      '<p>الرقم السري بتاع '+esc(v.name)+'<br><b class="plPin" id="plPin" dir="ltr">'+key.pin+'</b></p>'+
      '<p class="hint">ابعتله الرابط، وقوله الرقم في التليفون أو في رسالة لوحدها. بيكتبه مرة واحدة والموبايل بيفتكره.</p>'+
      '<p class="hint">آخر تحديث '+date(status.updated)+' · آخر فتح '+(status.opened?date(status.opened):'لسه متفتحش')+
      (status.wrong?' · <b class="neg">'+status.wrong+' محاولة برقم غلط آخر ٢٤ ساعة</b>':'')+'</p>'+
      '<button class="btn gold" id="plShare">ابعت الرابط</button><button class="btn line" id="plCopy">نسخ الرقم السري</button>'
      : '<p>'+(link?'الرابط مش جاهز. زامن الحسابات وحاول تاني، ولو فضل كده دوس «رقم جديد».':'الشريك هيفتح '+esc(PORTAL.replace(/^https?:\/\//,''))+' ويكتب رقم سري ٦ أرقام، ويشوف كشفه بالأرقام اللي إنت أكدتها بس.')+'</p>')+
    '<button class="btn line" id="plNew">'+(link?'رقم سري جديد':'اعمل رقم سري')+'</button>'+
    (link?'<button class="btn red" id="plStop">إيقاف الرابط</button>':'')+
    '<button class="btn line" id="plClose">رجوع</button></div>');
  $('#plClose').onclick=closeModal;
  if (ok) {
    $('#plCopy').onclick=async()=>{try{await navigator.clipboard.writeText(key.pin);toast('اتنسخ الرقم');}catch{toast('تعذر النسخ');}};
    $('#plShare').onclick=()=>navigator.share?navigator.share({text:msg}).catch(()=>{}):navigator.clipboard.writeText(msg).then(()=>toast('اتنسخ الرابط'),()=>{});
  }
  let changing=false;
  async function change(create) {
    if (changing) return;
    changing=true;
    try {
      if (link && !await confirmBox(create?'الرقم القديم هيقف على كل الموبايلات، والشريك هيحتاج يكتب الرقم الجديد.':'الشريك مش هيقدر يفتح كشفه تاني لحد ما تعمله رقم جديد.',create?'رقم جديد':'إيقاف',true)) return;
      if (!active()) return;
      let next;
      if (create) {
        const box=url64(random()), secret=url64(random());
        // Wrap before saving: the sheet backup also contains ivp rows.
        next={box,data:await srvSeal(K,'portal',{id:v.id,upd:1,secret,pin:newPin()})};
        await call(K.tok,box,'status').catch(e=>{if(e.message!=='gone') throw e;});
      }
      if (link) await call(K.tok,link.box,'stop');
      if (!active()) return;
      if (next) v.portal=next; else delete v.portal;
      touch(v); await saveDB(true); schedSync(); closeModal();
      if (!next) return toast('تم إيقاف الرابط');
      // لو فيه مزامنة شغالة syncNow بيرجع على طول: نستنى الشريك يوصل السيرفر قبل ما نرفع كشفه
      for (let i=0;i<40;i++) {
        await syncNow();
        if (db!==d || !srvOn() || !syncing && v.svy===v.upd) break;
        await new Promise(r=>setTimeout(r,250));
      }
      if (db===d && v.portal===next && srvOn()) {
        await publish(v,d,K,srvS().cur);
        await manage(v);
      }
    } catch {toast('تعذر إتمام العملية. اتأكد من الاتصال وراجع حالة الرابط.');} finally {changing=false;}
  }
  $('#plNew').onclick=()=>change(true);
  if (link) $('#plStop').onclick=()=>change(false);
}
