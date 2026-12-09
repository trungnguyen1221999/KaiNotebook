// Shows a friendly page when a page load fails offline. Notebook pages and API responses are
// never cached: they're private to the signed-in user. Bump CACHE when offline.html changes.
const CACHE = "offline-v1";
const PREFIX = "offline-";
const OFFLINE_URL = "/offline.html";
const ICON_URL = "/icons/icon-192.png";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, ICON_URL].map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(OFFLINE_URL)) ?? Response.error()),
    );
  } else if (new URL(request.url).pathname === ICON_URL) {
    event.respondWith(fetch(request).catch(async () => (await caches.match(ICON_URL)) ?? Response.error()));
  }
});
