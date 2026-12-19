// Green View service worker: makes the app installable and shows a friendly page when offline.
// Business data is never cached: every page and figure always comes live from the server.
const OFFLINE_HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Green View</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#161616;color:#fff;font-family:system-ui,sans-serif;text-align:center;padding:24px}
img{width:96px;height:96px;border-radius:50%;border:4px solid #fff}button{margin-top:16px;padding:12px 22px;border:0;border-radius:14px;font:inherit;font-weight:700;color:#161616;background:#fff}</style></head>
<body><div><img src="/logo-v4.png" alt=""><h1>No internet connection</h1><p>اتصال اینترنت برقرار نیست. پس از وصل شدن دوباره تلاش کنید.</p>
<button onclick="location.reload()">Try again</button></div></body></html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open('gv-shell-v6').then((c) => c.addAll(['/logo-v4.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== 'gv-shell-v6').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.mode !== 'navigate') return; // let the browser handle everything else normally
  event.respondWith(
    fetch(req).catch(async () => {
      return new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }),
  );
});
