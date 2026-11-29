// Service Worker dédié aux notifications Push du téléphone (Firebase Cloud Messaging)
// À placer à la racine du dépôt GitHub (à côté de index.html et sw.js)
​importScripts("https://www.gstatic.com/firebasejs/11.6.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/11.6.1/firebase-messaging-compat.js");
​firebase.initializeApp({
apiKey: "AIzaSyA752U4Bz0ctEGfQewkJ2oQY9LgchXe7KQ",
authDomain: "calendrier-famille-035.firebaseapp.com",
projectId: "calendrier-famille-035",
storageBucket: "calendrier-famille-035.firebasestorage.app",
messagingSenderId: "1007862923432",
appId: "1:1007862923432:web:73c6ce7cded49e2c1a429d"
});
​const messaging = firebase.messaging();
​// Affiche une notification système sur le téléphone lorsque l'application est fermée ou en arrière-plan
messaging.onBackgroundMessage((payload) => {
const title = payload.notification?.title || payload.data?.title || "Calendrier Familial 🏡";
const options = {
body: payload.notification?.body || payload.data?.body || "Nouvelle mise à jour dans la famille.",
tag: payload.data?.tag || "famille-push",
renotify: true,
data: {
url: payload.data?.url || "./"
}
};
​self.registration.showNotification(title, options);
});
​self.addEventListener("notificationclick", (event) => {
event.notification.close();
const targetUrl = event.notification.data?.url || "./";
​event.waitUntil(
clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
for (const client of clientList) {
if ("focus" in client) {
return client.focus();
}
}
if (clients.openWindow) {
return clients.openWindow(targetUrl);
}
})
);
});
