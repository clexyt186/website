/* Retired. The old FeedAlot worker app registered this service worker.
   The new FeedALot demo doesn't use one, so this version clears the old
   app's cached files and unregisters itself; the phone then loads the
   new demo straight from the site. Keep this file so old installs update. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("feedalot")).map((n) => caches.delete(n))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: "window" }))
      .then((clients) => clients.forEach((c) => c.navigate(c.url)))
  );
});
