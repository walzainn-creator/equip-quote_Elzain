// يعمل التطبيق بدون إنترنت بعد أول فتح
const CACHE = 'equip-quote-v1';
const CORE = ['./', './index.html', './app.js', './pdfgen.js', './importer.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './lib/pdf.min.mjs', './lib/pdf.worker.min.mjs'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // الشبكة أولاً للتحديثات، ثم النسخة المحفوظة بدون إنترنت
  e.respondWith(fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return r; })
    .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});
