/* DARKSSS service worker: offline-first cache with network-first updates.
   NB: GitHub Pages serves assets with Cache-Control: max-age=600, so a plain fetch(req) can be
   answered from the browser HTTP cache with an OLD file. Always fetch with cache:'reload' so the
   network-first path really reaches the server (and refreshes the SW cache too). */
const VERSION = 'darksss-v6';
const PRECACHE = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './src/main.js',
  './src/render.js',
  './src/sprites.js',
  './src/fx.js',
  './src/ui.js',
  './src/input.js',
  './src/audio.js',
  './src/storage.js',
  './src/core/rng_core.js',
  './src/core/data_core.js',
  './src/core/gen_core.js',
  './src/core/combat_core.js',
  './src/core/player_core.js',
  './src/core/enemy_core.js',
  './src/core/run_core.js',
  './src/core/meta_core.js',
  './src/core/save_core.js',
  './assets/sprites/atlas.json',
  './assets/sprites/atlas.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()).catch((e) => {
      console.warn('[sw] precache failed', e);
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  event.respondWith(
    fetch(req, { cache: 'reload' })
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});
