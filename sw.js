"use strict";
const CACHE = "lnr-meter-v3";
const ASSETS = ["./", "index.html", "arcade.css", "powerworks.webp", "app.js", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "apple-touch-icon.png"];
const SCOPE = self.registration.scope;
const known = new Set(ASSETS.map(path => new URL(path, SCOPE).pathname));
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("lnr-meter-") && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || !url.href.startsWith(SCOPE) || !known.has(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(event.request);
      if (fresh.ok) {
        try { await cache.put(url.origin + url.pathname, fresh.clone()); } catch {}
        return fresh;
      }
      return (await cache.match(url.origin + url.pathname)) || fresh;
    } catch (error) {
      const cached = await cache.match(url.origin + url.pathname);
      if (cached) return cached;
      if (event.request.mode === "navigate") return (await cache.match(new URL("./",SCOPE))) || Response.error();
      return Response.error();
    }
  })());
});
