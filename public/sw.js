// DAAN IITG Service Worker
const STATIC_CACHE = "daan-iitg-v6";
const MEDIA_CACHE = "daan-media-v2";
const MAX_MEDIA_ENTRIES = 160;

const STATIC_ASSETS = [
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/branding/daan-iitg-badge.jpg",
];

// Install
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

// Activate - clean old caches
self.addEventListener("activate", (event) => {
  const keep = new Set([STATIC_CACHE, MEDIA_CACHE]);
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

async function trimCache(cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxItems) return;
  const toDelete = keys.slice(0, keys.length - maxItems);
  await Promise.all(toDelete.map((key) => cache.delete(key)));
}

async function cacheFirst(request, cacheName, maxItems, forceCors = false) {
  const cached = await caches.match(request);
  if (cached) return cached;

  // Cross-origin <img> tags default to mode: "no-cors", which returns an opaque
  // response where response.ok is FALSE (so it would never get cached!).
  // Supabase public buckets send Access-Control-Allow-Origin: *, so fetching
  // with mode: "cors" gives a real 200 OK response we can safely cache.
  let response;
  try {
    response = forceCors
      ? await fetch(request.url, { mode: "cors", credentials: "omit" })
      : await fetch(request);
  } catch {
    response = await fetch(request);
  }

  if (response.ok) {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
    if (maxItems) {
      void trimCache(cacheName, maxItems);
    }
  }
  return response;
}

// Fetch - cache-first only for immutable branding/icons and uploaded media.
// Leave navigations, /_next/, /api/, and auth/REST calls completely untouched.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  if (event.request.mode === "navigate") return;

  const url = new URL(event.request.url);
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_next/")) return;

  const isLocalStatic =
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/icons/") ||
      url.pathname.startsWith("/branding/") ||
      url.pathname === "/manifest.json");

  if (isLocalStatic) {
    event.respondWith(cacheFirst(event.request, STATIC_CACHE));
    return;
  }

  // Uploaded Supabase Storage filenames are unique and immutable, so cache-first
  // gives instant repeat loads and saves Storage egress.
  const isImmutableMedia = url.pathname.includes("/storage/v1/object/public/daan-media/");
  if (isImmutableMedia) {
    event.respondWith(cacheFirst(event.request, MEDIA_CACHE, MAX_MEDIA_ENTRIES, true));
  }
});

// Push notifications
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || "DAAN IITG";
  const options = {
    body: data.body || "New update from DAAN IITG",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url: data.url || "/" },
    vibrate: [200, 100, 200],
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// Notification click - open the URL
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/";
  event.waitUntil(
    clients.matchAll({ type: "window" }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          client.focus();
          client.navigate(url);
          return;
        }
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
