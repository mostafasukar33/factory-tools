self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
// No cached statements. Revocation is checked online every time the page opens.
self.addEventListener('fetch',e=>{
  if(e.request.method==='GET' && e.request.url.startsWith(self.registration.scope))
    e.respondWith(fetch(e.request,{cache:'no-cache'}));
});
self.addEventListener('push',e=>e.waitUntil(self.registration.showNotification('فلاش أون • الشراكة',{
  body:e.data.json().body,icon:'./icon-192.png'
})));
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(self.clients.openWindow(self.registration.scope));
});
