/* Smruti Planner — Offline Service Worker */
const CACHE_NAME = 'smruti-planner-v54';
const APP_ASSETS = [
  './',
  './index.html',
  './guide.html',
  './styles.css?v=27',
  './crypto.js?v=3',
  './storage.js?v=4',
  './dateParser.js?v=11',
  './searchEngine.js?v=1',
  './app.js?v=54',
  './manifest.json',
  './logo.jpg',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
