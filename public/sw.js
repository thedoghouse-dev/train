import { saved } from "./storage.js";
import { drainOutbox, isRetryable, workoutSyncTag } from "./offline.js";

const release = 133;
const CACHE = "lift-log-shell-v" + release;
const assets = ["nutrition.js", "rest-alerts.js", "styles.css", "app.js", "recovery.js", "backup.js", "views.js", "storage.js", "charts.js", "routines.js", "offline.js", "measurements.js"];
const shell = ["./", "./index.html", "./manifest.webmanifest?v=" + release, "./train-192.png", "./train-512.png", "./gym-hero.jpg", "./exercise-photos.jpg", "./exercise-photos-more.jpg",
  ...assets.map(asset => "./" + asset + "?v=" + release)];
const staticUrls = new Set(shell.map(path => new URL(path, self.registration.scope).href));

self.addEventListener("install", event => {
  const requests = shell.map(path => new Request(new URL(path, self.registration.scope), { cache: "reload" }));
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(key => key.startsWith("lift-log-shell-") && key !== CACHE)
      .map(key => caches.delete(key)))
  ).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" ||
    new URL(event.request.url).origin !== self.location.origin) return;
  const url = new URL(event.request.url);
  if (url.pathname.includes("/api/")) return;
  if (event.request.mode === "navigate" && new URL("./", self.registration.scope).pathname === url.pathname) {
    event.respondWith(fetch(event.request, { cache: "no-cache" }).catch(() => caches.match("./")));
  } else if (staticUrls.has(event.request.url)) {
    event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
  }
});

self.addEventListener("sync", event => {
  if (event.tag !== workoutSyncTag) return;
  event.waitUntil((async () => {
    const accountId = await saved("account");
    if (!accountId) return;
    const result = await drainOutbox(accountId);
    const windows = await self.clients.matchAll({ type: "window" });
    for (const client of windows) client.postMessage({ type: workoutSyncTag, accountId });
    if (result.issue && isRetryable(result.issue)) throw result.issue;
  })());
});

self.addEventListener("push", event => {
  event.waitUntil(self.registration.showNotification("Rest complete", {
    body: "Time for your next set.", icon: "./train-192.png", tag: "lift-log-rest"
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const workout = new URL("./#workout", self.registration.scope).href;
  event.waitUntil((async () => {
    for (const client of await self.clients.matchAll({ type: "window" })) {
      if (client.url.split("#")[0] === workout.split("#")[0]) {
        await client.focus();
        if (client.url !== workout) await client.navigate(workout);
        return;
      }
    }
    await self.clients.openWindow(workout);
  })());
});
