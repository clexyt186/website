/* EGGSACT service worker: the app's screens work offline. Data never goes through the cache. */
const CACHE = "eggsact-v3.1.1";
const SHELL = ["./", "index.html", "css/app.css", "js/clevita-client.js", "js/core.js", "js/charts.js",
  "config.js", "js/views.js", "js/admin.js", "js/graphs.js", "js/notes.js", "js/demo.js", "js/app.js", "manifest.webmanifest",
  "icons/icon.svg", "icons/icon-192.png"];   // demo/ files are cached the first time the demo opens them
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.includes("/api/") || url.pathname.includes("/clv/")) return; // live data only
  // network first (so updates show up), cache when offline
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then((m) => m || caches.match("index.html"))));
});
