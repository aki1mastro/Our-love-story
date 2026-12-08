// Service worker: позволяет установить сайт как приложение и открывать его без интернета.
// Когда меняешь файлы сайта — увеличь номер версии ниже, чтобы телефоны подхватили обновление.
const CACHE = 'love-story-v2';
const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './codex.js',
  './movie.js',
  './movie.css',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Файлы самого сайта: сначала из интернета (чтобы всегда была свежая версия),
// без интернета — из кэша. Firebase, карта и шрифты идут напрямую, их не трогаем.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.status === 200) { // 200, а не res.ok: кусочки музыки (206) в кэш не кладём
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});
