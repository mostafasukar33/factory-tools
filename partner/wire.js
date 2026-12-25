/* برنامج الشريك ↔ صندوقه على سيرفر المصنع (factory-sync، ?s=ptn).
   الرابط = partner/#<الصندوق>.<المفتاح>: الصندوق رقم عشوائي، والمفتاح بعد # فعمره ما بيوصل أي سيرفر.
   channel(): من المفتاح بيطلع مفتاح التشفير (AES-GCM) ومفتاح البصمة (علشان منرفعش نفس الملخص مرتين). */
// The box address is random. Only the fragment contains the AES key.
const utf = new TextEncoder();
export const random = () => crypto.getRandomValues(new Uint8Array(32));
function encode(bytes) {
  let s = '';
  for (let i=0;i<bytes.length;i+=8192) s += String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
}
export const url64 = bytes => encode(bytes).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode = s => Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
export async function channel(box, secret) {
  const master = await crypto.subtle.importKey('raw',decode(secret),'HKDF',false,['deriveKey']);
  const derive = (label,algorithm,usages) => crypto.subtle.deriveKey({
    name:'HKDF',hash:'SHA-256',salt:utf.encode(box),info:utf.encode('partner-v1/'+label)
  },master,algorithm,false,usages);
  const key = await derive('data',{name:'AES-GCM',length:256},['encrypt','decrypt']);
  const auth = await derive('fingerprint',{name:'HMAC',hash:'SHA-256',length:256},['sign']);
  const options = (iv, purpose) => ({name:'AES-GCM',iv,additionalData:utf.encode('partner-v1/'+box+'/'+purpose)});
  return {
    async tag(text) { return url64(new Uint8Array(await crypto.subtle.sign('HMAC',auth,utf.encode('tag/'+text)))); },
    async seal(value, purpose='summary') {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt(options(iv,purpose),key,utf.encode(JSON.stringify(value)));
      const out = new Uint8Array(12+data.byteLength);
      out.set(iv); out.set(new Uint8Array(data),12);
      return encode(out);
    },
    async open(data, purpose='summary') {
      const bytes = decode(data);
      return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(options(bytes.slice(0,12),purpose),key,bytes.slice(12))));
    },
    /* أداة الإحصائيات (lib/stats-link.js وstats.html): نفس التشفير بس مضغوط، علشان الأرقام كتير. أول بايت: 1 = مضغوط */
    async sealZ(value) {
      const raw = utf.encode(JSON.stringify(value)), zip = typeof CompressionStream !== 'undefined';
      const body = zip ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()) : raw;
      const plain = new Uint8Array(1+body.length); plain[0] = zip?1:0; plain.set(body,1);
      const iv = crypto.getRandomValues(new Uint8Array(12)), data = new Uint8Array(await crypto.subtle.encrypt(options(iv,'stats'),key,plain));
      const out = new Uint8Array(12+data.length); out.set(iv); out.set(data,12);
      return encode(out);
    },
    async openZ(data) {
      const bytes = decode(data), plain = new Uint8Array(await crypto.subtle.decrypt(options(bytes.slice(0,12),'stats'),key,bytes.slice(12))), body = plain.slice(1);
      return JSON.parse(plain[0] ? await new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream('gzip'))).text() : new TextDecoder().decode(body));
    }
  };
}
export async function request(body, base='https://factory-sync.mostafasukar33.workers.dev/') {
  const url = new URL(base);
  url.searchParams.set('s','ptn');
  const res = await fetch(url,{method:'POST',body:JSON.stringify(body),cache:'no-store',credentials:'omit',
    redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
  const j = await res.json();
  if (!res.ok || !j.ok) throw new Error(j.error || 'network');
  return j;
}

/* الرقم السري (٦ أرقام، بطلبه 19/12): lookupOf = بصمة الرقم اللي السيرفر بيدوّر بيها، وwrap/unwrap = مفتاح الكشف ملفوف بالرقم
   (PBKDF2 بـ 310 ألف لفة، فالتخمين بطيء حتى لو حد خد اللي على السيرفر). الرقم نفسه عمره ما بيتبعت. */
export async function lookupOf(pin) {
  return url64(new Uint8Array(await crypto.subtle.digest('SHA-256', utf.encode('partner-pin-v1/' + pin))));
}
async function pinKey(pin, salt) {
  const base = await crypto.subtle.importKey('raw', utf.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name: 'PBKDF2', hash: 'SHA-256', salt: decode(salt), iterations: 310000}, base, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
}
export async function wrap(pin, secret) {
  const salt = url64(crypto.getRandomValues(new Uint8Array(16))), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await pinKey(pin, salt), utf.encode(secret)));
  const out = new Uint8Array(12 + data.length); out.set(iv); out.set(data, 12);
  return {salt, wrapped: encode(out)};
}
export async function unwrap(pin, salt, wrapped) {
  const bytes = decode(wrapped);
  return new TextDecoder().decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: bytes.slice(0, 12)}, await pinKey(pin, salt), bytes.slice(12)));
}
