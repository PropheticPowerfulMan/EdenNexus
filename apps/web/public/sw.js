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

// A cached compressed script may fail while reading the body, after the
// server has already returned 200. Verify decoding before handing a public
// chunk to the page. Never add it to the offline cache or touch API traffic.
async function publicChunk(request, url) {
  try {
    const response = await fetch(request, {
      credentials: "omit",
      redirect: "error",
    });
    if (!response.ok) return response;
    await response.clone().arrayBuffer();
    return response;
  } catch (error) {
    if (url.searchParams.has("eden_retry")) throw error;
    url.searchParams.set("eden_retry", String(Date.now()));
    return fetch(url, {
      cache: "reload",
      credentials: "omit",
      mode: "same-origin",
      redirect: "error",
    });
  }
}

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

  if (
    scope.pathname === "/EdenNexus/" &&
    request.destination === "script" &&
    /^\/EdenNexus\/_next\/static\/chunks\/[\w./%-]+\.js$/.test(url.pathname)
  ) {
    event.respondWith(publicChunk(request, url));
  } else if (shell.includes(url.href)) {
    event.respondWith(
      caches
        .match(url.href, { cacheName })
        .then((cached) => cached || fetch(request)),
    );
  } else if (request.mode === "navigate") {
    // Redirect on network failure so relative URLs work even from nested routes.
    // The confirmation reload has a one-time URL. A later launch uses the
    // original path, whose HTTP cache entry can still reference the old code.
    // Revalidate public Pages documents without touching hashed assets or APIs.
    const navigation =
      scope.pathname === "/EdenNexus/"
        ? fetch(request, { cache: "no-cache" })
        : fetch(request);
    event.respondWith(
      navigation.catch(() => Response.redirect(offline, 302)),
    );
  }
});
