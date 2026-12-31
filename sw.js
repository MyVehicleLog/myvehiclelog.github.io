const CACHE = 'vehiclelog-v2027.01.02';
const OFFLINE_PAGE = './';
const NETWORK_WAIT_MS = 3500;   // longest we wait for the network when a saved copy exists
// Core files kept ready for offline use. The page itself is required; the rest are best-effort,
// so a missing file (for example the optional Excel library) can never stop the app from installing.
const EXTRA_PRECACHE = [
  './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable-192.png', './icon-maskable-512.png',
  './apple-touch-icon.png', './logo.png', './sscr.png', './privacy.html', './xlsx.full.min.js', './leaflet/leaflet.js', './leaflet/leaflet.css',
  './fonts/outfit-latin-600-normal.woff2', './fonts/inter-latin-400-normal.woff2',
  './fonts/inter-latin-500-normal.woff2', './fonts/great-vibes-latin-400-normal.woff2'
];

// Google login and the Google Drive API must always go straight to the network.
// They carry the user's data and must never be answered from the cache.
const isGoogleApi = url =>
  url.hostname === 'accounts.google.com' ||
  url.hostname === 'googleapis.com' ||
  url.hostname.endsWith('.googleapis.com') ||
  // The live state of the car, and the map pictures (the browser keeps those by itself).
  url.hostname.endsWith('.firebasedatabase.app') || url.hostname === 'tile.openstreetmap.org' ||
  // The photo reader (Tesseract.js) and its large data files are handled by the browser itself.
  url.hostname === 'cdn.jsdelivr.net';

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.add(OFFLINE_PAGE)
        .then(() => Promise.all(EXTRA_PRECACHE.map(u => cache.add(u).catch(() => {})))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== CACHE).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (isGoogleApi(new URL(request.url))) return;
  // A place shared to the app is in the address: show the page, but do not keep that address.
  if (request.mode === 'navigate' && new URL(request.url).search) {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_PAGE)));
    return;
  }

  // Network first so updates arrive quickly. On a weak connection we do not wait for ever:
  // after a few seconds the saved copy is shown, while the network request carries on and refreshes the saved copy.
  const net = fetch(request).then(response => {
    if (response && (response.ok || response.type === 'opaque')) {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {});
    }
    return response;
  });
  event.waitUntil(net.catch(() => {}));

  event.respondWith(
    caches.match(request).then(cached => {
      if (!cached) return net.catch(() => request.mode === 'navigate' ? caches.match(OFFLINE_PAGE) : Response.error());
      const slow = new Promise(resolve => setTimeout(() => resolve(cached), NETWORK_WAIT_MS));
      return Promise.race([net.catch(() => cached), slow]);
    })
  );
});
