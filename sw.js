// 웹버전 알림: 서버가 보낸 전화·채팅 소식을 띄우고, 누르면 앱을 엶
const FONT = 'namu-font-1';
self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => { if (e.request.method === 'GET' && /\/font\.woff2$/.test(new URL(e.request.url).pathname)) e.respondWith(caches.open(FONT).then(async c => { const h = await c.match(e.request); if (h) return h; const r = await fetch(e.request); if (r.ok && r.status === 200) c.put(e.request, r.clone()); return r; })); });
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch {} const ja = d.l === 'ja', who = String(d.who || 'namu').slice(0, 40);
  const [title, body] = d.k === 'ring' ? [ja ? `${who}さんから着信` : `${who}님의 전화`, ja ? 'タップして開いて出てください' : '눌러서 열고 받아 주세요'] : d.k === 'miss' ? [ja ? `${who}さんからの不在着信` : `${who}님의 부재중 전화`, ''] : [who, ja ? '新しいメッセージ' : '새 메시지가 왔어요'];
  e.waitUntil(self.registration.showNotification(title, { body, icon: 'icon-192.png', tag: d.k === 'ring' ? 'ring' : (d.k || 'msg') + who, renotify: true, data: { k: d.k, id: d.id, who, no: d.no, at: Date.now() } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const d = e.notification.data || {};
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { const c = l[0]; if (c) { c.postMessage({ note: d }); return c.focus(); } return self.clients.openWindow('./#note=' + encodeURIComponent(JSON.stringify(d))); }));
});