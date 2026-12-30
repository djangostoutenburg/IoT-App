// Laat de app openen zonder internet. scripts/firebase.js vult de lijst en de versie in; elke nieuwe versie wordt in één keer bewaard.
const VERSIE = '__VERSIE__', BESTANDEN = __BESTANDEN__, KAART = 'kaart-1', MAX = 700;
self.addEventListener('install', e => e.waitUntil(caches.open(VERSIE).then(c => c.addAll(BESTANDEN.map(b => new Request(b, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(n => n !== VERSIE && n !== KAART).map(n => caches.delete(n)))).then(() => self.clients.claim())));

const bewaard = async r => (await caches.open(VERSIE)).match(r.mode === 'navigate' ? './' : r, { ignoreSearch: true });
/** Eerst het internet, zodat je altijd de nieuwste versie hebt. Lukt dat niet, dan de bewaarde versie. */
async function vers(r) {
  if (!navigator.onLine) { const b = await bewaard(r); if (b) return b; }
  try { return await fetch(r); } catch (e) { const b = await bewaard(r); if (b) return b; throw e; }
}
/** De kaart verandert zelden: wat je al zag, komt uit het geheugen. */
async function kaart(e) {
  const c = await caches.open(KAART), b = await c.match(e.request); if (b) return b;
  const r = await fetch(e.request);
  if (r.ok) e.waitUntil(c.put(e.request, r.clone()).then(async () => { if (Math.random() < .05) { const l = await c.keys(); await Promise.all(l.slice(0, Math.max(0, l.length - MAX)).map(k => c.delete(k))); } }).catch(() => {}));
  return r;
}
// Pushberichten van functions/. Tikken opent het goede scherm.
self.addEventListener('push', e => { let b = {}; try { b = e.data.json(); } catch { /* leeg bericht */ } e.waitUntil(self.registration.showNotification(b.titel || 'BOR-IoT', { body: b.tekst || 'Er is een nieuwe melding', tag: b.tag, icon: 'icon-192.png', badge: 'icon-192.png', data: { naar: /^#[\w-]+$/.test(b.naar ?? '') ? b.naar : '#meldingen' } }).then(async () => { for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage({ push: b.tag ?? '' }); })); });
self.addEventListener('notificationclick', e => { e.notification.close(); const naar = './' + e.notification.data.naar; e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async l => { const c = l[0]; if (!c) return self.clients.openWindow(naar); await c.focus(); return c.navigate(naar); })); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.origin === location.origin && !u.pathname.startsWith('/__/')) e.respondWith(vers(e.request));
  else if (u.host === 'api.pdok.nl' && u.pathname.includes('/tiles/')) e.respondWith(kaart(e));
});
