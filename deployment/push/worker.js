const sections = {test:'/push/',letter:'/correspondence/',operations:'/operations/',citizen:'/services/track',news:'/news',announcement:'/announcements'};
function notificationPath(kind, itemId) {
  const section = sections[kind];
  if (!itemId || !/^[a-zA-Z0-9_-]{1,160}$/.test(itemId)) return section;
  const id = encodeURIComponent(itemId);
  switch (kind) {
    case 'letter': return section + '?letter=' + id;
    case 'citizen': return section + '?reference=' + id;
    case 'operations': return section + 'incidents/' + id;
    case 'news': case 'announcement': return section + '/' + id;
    default: return section;
  }
}
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('push', event => {
  const data = event.data?.json()?.data;
  if (!data || !Object.hasOwn(sections, data.kind)) return;
  event.waitUntil(self.registration.showNotification(data.title, {
    icon:'/abyan-map-icon-180.png', tag:'abyan-' + data.event, lang:'ar', dir:'rtl', data:{path:notificationPath(data.kind, data.itemId)}
  }).then(() => fetch('/api/push/receipt', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({receipt:data.receipt})})));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL(event.notification.data.path,self.location.origin);
    if (url.origin !== self.location.origin) return;
    const windows = await clients.matchAll({type:'window',includeUncontrolled:true});
    const exact = windows.find(client => client.url === url.href);
    if (exact) return exact.focus();
    // Staff sessions are scoped to a tab. Reuse an open platform tab for protected detail views.
    const base = ['/correspondence/','/operations/'].find(prefix => url.pathname.startsWith(prefix));
    const platform = base && windows.find(client => new URL(client.url).pathname.startsWith(base));
    if (platform) {
      const target = await platform.navigate(url.href).catch(() => null);
      if (target) return target.focus();
    }
    return clients.openWindow(url.href);
  })());
});
