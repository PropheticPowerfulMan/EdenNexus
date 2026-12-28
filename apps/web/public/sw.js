// This worker serves public files only. Explicit audio downloads live in IndexedDB.
const scope = new URL(self.registration.scope);
// The static export substitutes its verified release ID. The API-backed
// application never rewrites a navigation or its query string.
const pagesRelease = "__EDEN_PAGES_RELEASE__";
// A public custom domain and a connected installation can both use scope "/".
const staticPages = /^[a-f0-9]{64}$/.test(pagesRelease);
const cachePrefix = "eden-public:" + scope.pathname + ":";
const cacheName = cachePrefix + "v9";
const offline = new URL("offline.html", scope).href;
const manifest = new URL("manifest.webmanifest", scope).href;
const shell = [
  "offline.html",
  "offline.js",
  "scrollbars.css?v=6",
  "logo.svg",
  "icon.svg?v=ufalme-2",
  "favicon-32.png?v=ufalme-2",
  "apple-touch-icon.png?v=ufalme-2",
  "icon-192.png?v=ufalme-2",
  "icon-512.png?v=ufalme-2",
  "maskable-192.png?v=ufalme-2",
  "maskable-512.png?v=ufalme-2",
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

function navigate(request, url) {
  // Revalidate the network document on every connected navigation, including
  // app launches. Keep the original URL, credentials and offline fallback.
  if (!staticPages) return fetch(request, { cache: "no-cache" });
  // A CDN can still serve the preceding document at the canonical path,
  // even after the one-time confirmation URL loaded the new release.
  // Partition only public directory HTML by build, keeping history intact.
  if (!url.search && url.pathname.endsWith("/")) {
    url.searchParams.set("__eden_doc", pagesRelease);
    return fetch(url, {
      cache: "no-cache",
      mode: "same-origin",
      credentials: "omit",
      redirect: "error",
    });
  }
  return fetch(request, { cache: "no-cache" });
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
    staticPages &&
    request.destination === "script" &&
    /^_next\/static\/chunks\/[\w./%-]+\.js$/.test(url.pathname.slice(scope.pathname.length))
  ) {
    event.respondWith(publicChunk(request, url));
  } else if (url.href === manifest) {
    // Let installed apps discover changed icon URLs. The install-time copy
    // remains available offline and matches this worker's icon set.
    event.respondWith(
      fetch(request, { cache: "no-cache", credentials: "omit", redirect: "error" })
        .then((response) => response.ok ? response : Promise.reject())
        .catch(() => caches.match(manifest, { cacheName })),
    );
  } else if (shell.includes(url.href)) {
    event.respondWith(
      caches
        .match(url.href, { cacheName })
        .then((cached) => cached || fetch(request)),
    );
  } else if (request.mode === "navigate") {
    // Redirect on network failure so relative URLs work even from nested routes.
    event.respondWith(
      navigate(request, url).catch(() => Response.redirect(offline, 302)),
    );
  }
});
