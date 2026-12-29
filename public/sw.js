/* HabitFlow service worker — offline shell, Web Push, notification actions, update flow. */
const VERSION = "v6";
const STATIC_CACHE = `habitflow-static-${VERSION}`;
const PAGE_CACHE = `habitflow-pages-${VERSION}`;
const PRECACHE = [
  "/offline.html",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/badge-96.png",
];
const APP_ROUTES = ["/dashboard", "/tasks", "/ideas", "/habits", "/planner", "/goals", "/analytics", "/focus", "/journal"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE))
  );
  // No skipWaiting here: the page shows an "Update available" banner and
  // asks us to activate (SKIP_WAITING) so users never lose in-progress work.
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
  if (event.data && event.data.type === "WARM_ROUTES") {
    // Pre-cache the main app pages after login so they open offline.
    caches.open(PAGE_CACHE).then((cache) =>
      Promise.all(
        APP_ROUTES.map((r) =>
          fetch(r, { credentials: "same-origin" })
            .then((res) => (res.ok && !res.redirected ? cache.put(r, res) : null))
            .catch(() => null)
        )
      )
    );
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("habitflow-") && k !== STATIC_CACHE && k !== PAGE_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // data is cached by the app itself

  const isStatic =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/screenshots/") ||
    /\.(?:woff2?|png|svg|ico)$/.test(url.pathname);

  if (isStatic) {
    // Cache-first: these files are content-hashed or versioned.
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
    return;
  }

  if (request.mode === "navigate") {
    // Network-first for pages, falling back to the last copy, then offline.html.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !response.redirected) {
            const copy = response.clone();
            caches.open(PAGE_CACHE).then((cache) => cache.put(url.pathname, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = (await caches.match(url.pathname)) || (await caches.match(request));
          return cached || caches.match("/offline.html");
        })
    );
  }
});

// ---------- Web Push ----------
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "HabitFlow", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "HabitFlow";
  const actions = data.habitId
    ? [
        { action: "done", title: "✓ Mark done" },
        { action: "snooze", title: "In 1 hour" },
      ]
    : [];
  const options = {
    body: data.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: data.tag,
    renotify: !!data.tag,
    data: { url: data.url || "/dashboard", habitId: data.habitId, dateKey: data.dateKey },
    actions,
  };
  const tasks = [self.registration.showNotification(title, options)];
  if (typeof data.badgeCount === "number" && self.navigator.setAppBadge) {
    tasks.push(
      data.badgeCount > 0
        ? self.navigator.setAppBadge(data.badgeCount).catch(() => {})
        : self.navigator.clearAppBadge().catch(() => {})
    );
  }
  event.waitUntil(Promise.all(tasks));
});

self.addEventListener("notificationclick", (event) => {
  const { url, habitId, dateKey } = event.notification.data || {};
  event.notification.close();

  if (event.action === "done" && habitId && dateKey) {
    event.waitUntil(
      fetch("/api/quick-log", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ habitId, dateKey, status: "done" }),
      })
        .then((res) => res.json())
        .then((json) =>
          self.registration.showNotification(json.ok ? "Watered 💧" : "Couldn't log that", {
            body: json.ok
              ? `Streak: ${json.streak} day${json.streak === 1 ? "" : "s"}. Keep growing!`
              : "Open HabitFlow to log it.",
            icon: "/icons/icon-192.png",
            badge: "/icons/badge-96.png",
            tag: "quick-log",
          })
        )
        .then(() => broadcast({ type: "DATA_CHANGED" }))
        .catch(() => {})
    );
    return;
  }
  if (event.action === "snooze" && habitId && dateKey) {
    // Comes back in an hour, unless the habit is done by then
    event.waitUntil(
      fetch("/api/quick-log", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ habitId, dateKey, status: "later" }),
      }).catch(() => {})
    );
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.navigate && client.navigate(url || "/dashboard").catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(url || "/dashboard");
    })
  );
});

function broadcast(msg) {
  return self.clients.matchAll({ type: "window" }).then((clients) => clients.forEach((c) => c.postMessage(msg)));
}
