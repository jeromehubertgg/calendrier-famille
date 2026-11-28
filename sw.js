// Service Worker du Calendrier Familial
// 1. Stratégie Network-First pour toujours charger la dernière version déployée sur GitHub
// 2. Gestion des notifications locales et Push
​const CACHE_NAME = 'calendrier-famille-v2';
const APP_SHELL = ['./', './index.html', './manifest.json'];
​self.addEventListener('install', (event) => {
// Active immédiatement la nouvelle version du Service Worker sans attendre
self.skipWaiting();
event.waitUntil(
caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
);
});
​self.addEventListener('activate', (event) => {
// Supprime les anciens caches et prend immédiatement le contrôle des onglets ouverts
event.waitUntil(
caches.keys().then((keys) =>
Promise.all(
keys
.filter((key) => key !== CACHE_NAME)
.map((oldKey) => caches.delete(oldKey))
)
).then(() => self.clients.claim())
);
});
​self.addEventListener('fetch', (event) => {
const req = event.request;
if (req.method !== 'GET') return;
​const url = new URL(req.url);
​// Ne jamais intercepter les appels API Firebase / Google
if (
url.hostname.includes('googleapis.com') ||
url.hostname.includes('firebaseio.com') ||
url.hostname.includes('gstatic.com')
) {
return;
}
​// Pour les pages HTML et le manifeste : Réseau d'abord (avec bypass cache HTTP)
if (
req.mode === 'navigate' ||
url.pathname.endsWith('.html') ||
url.pathname.endsWith('manifest.json')
) {
event.respondWith(
fetch(req, { cache: 'no-store' })
.then((networkRes) => {
const copy = networkRes.clone();
caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
return networkRes;
})
.catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
);
return;
}
​// Pour les autres ressources statiques : réseau avec repli cache
event.respondWith(
fetch(req)
.then((networkRes) => {
const copy = networkRes.clone();
caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
return networkRes;
})
.catch(() => caches.match(req))
);
});
​// Réception d'une notification Push en arrière-plan
self.addEventListener('push', (event) => {
let payload = {
title: 'Calendrier Familial 🏡',
body: 'Nouvelle mise à jour dans le calendrier familial.',
url: './'
};
​if (event.data) {
try {
const data = event.data.json();
payload = {
title: data.notification?.title || data.title || payload.title,
body: data.notification?.body || data.body || payload.body,
url: data.data?.url || data.url || payload.url
};
} catch (e) {
payload.body = event.data.text() || payload.body;
}
}
​event.waitUntil(
self.registration.showNotification(payload.title, {
body: payload.body,
tag: 'calendrier-famille-update',
renotify: true,
data: { url: payload.url }
})
);
});
​// Ouverture de l'application au clic sur la notification
self.addEventListener('notificationclick', (event) => {
event.notification.close();
const targetUrl = event.notification.data?.url || './';
event.waitUntil(
self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
for (const client of clientList) {
if ('focus' in client) {
return client.focus();
}
}
if (self.clients.openWindow) {
return self.clients.openWindow(targetUrl);
}
})
);
});
