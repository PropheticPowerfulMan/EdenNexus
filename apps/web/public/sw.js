// This worker serves public files only. Explicit audio downloads live in IndexedDB.
const scope = new URL(self.registration.scope);
const cachePrefix = "eden-public:" + scope.pathname + ":";
const cacheName = cachePrefix + "v6";
const offline = new URL("offline.html", scope).href;
const shell = [
  "offline.html",
  "offline.js",
  "scrollbars.css?v=6",
  "icon.svg",
  "icon-192.png",
  "icon-512.png",
  "manifest.webmanifest",
].map((file) => new URL(file, scope).href);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(
        shell.map(
          (url) =>
            new Request(url, {
              credentials: "omit",
              redirect: "error",
              cache: "reload",
            }),
        ),
      );
      // The installed app requests activation after its update dialog is accepted.
      if (!self.registration.active) await self.skipWaiting();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (
    event.data?.type === "EDEN_ACTIVATE" &&
    event.source?.url?.startsWith(scope.href)
  )
    event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        const legacy =
          scope.pathname === "/" && /^eden-public-v[12]$/.test(key);
        if (legacy || (key.startsWith(cachePrefix) && key !== cacheName))
          await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== scope.origin ||
    !url.pathname.startsWith(scope.pathname) ||
    url.pathname === scope.pathname + "app-version.json" ||
    /^api(?:\/|$)/.test(url.pathname.slice(scope.pathname.length))
  )
    return;

  if (shell.includes(url.href)) {
    event.respondWith(
      caches
        .match(url.href, { cacheName })
        .then((cached) => cached || fetch(request)),
    );
  } else if (request.mode === "navigate") {
    // Redirect on network failure so relative URLs work even from nested routes.
    // Never persist page HTML, authenticated responses or failed requests.
    event.respondWith(
      fetch(request).catch(() => Response.redirect(offline, 302)),
    );
  }
});
