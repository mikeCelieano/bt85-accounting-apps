/* Service worker for the exported app. Placeholders are filled in by build-sw.mjs after `next build`. */
const REVISION = "__BT85_REVISION__";
const ENTRIES = __BT85_ENTRIES__;
const CACHE = `bt85-${REVISION}`;
const MATCH = { ignoreSearch: true, ignoreVary: true };

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // A single failed file aborts the install, so a half-cached version never becomes active.
      Promise.all(ENTRIES.map((url) => cache.add(new Request(url, { cache: "reload" })))),
    ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith("bt85-") && name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

// A new version waits until the person agrees to the update, so a form is never replaced under their hands.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Supabase and every other origin go straight to the network: entry data is never cached.
  if (url.origin !== self.location.origin || url.pathname === "/sw.js") return;
  event.respondWith(request.mode === "navigate" ? navigate(url) : asset(request, url));
});

async function navigate(url) {
  const cache = await caches.open(CACHE);
  const path = url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`;
  const page = (await cache.match(path, MATCH)) || (await cache.match(url.pathname, MATCH));
  if (page) return page;
  try {
    return await fetch(url.href);
  } catch {
    return (await cache.match("/404.html", MATCH)) || Response.error();
  }
}

async function asset(request, url) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request, MATCH);
  if (hit) return hit;
  const response = await fetch(request);
  // Hashed build files never change, so large ones that were not precached are kept after the first use.
  if (response.ok && url.pathname.startsWith("/_next/static/")) await cache.put(request, response.clone());
  return response;
}
