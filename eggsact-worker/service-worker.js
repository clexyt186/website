/* The OLD EGGSACT worker app used this file as its service worker. Phones that installed the old app
 * still check it for updates: this version clears the old app's offline copy and removes itself, so the
 * next time the page opens it loads the new EGGSACT (which uses sw.js). Keep this file. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.startsWith("eggsact-v3")).map((k) => caches.delete(k)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: "window" });
    clients.forEach((c) => c.navigate(c.url));
  })());
});
