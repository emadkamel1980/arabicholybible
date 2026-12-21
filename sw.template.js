/*
 * Keeps a copy of the program in the browser, so that it opens and works without the internet
 * after the first visit. tools/build_web.py writes sw.js from this file: the cache name changes
 * with every build, so a new version replaces the old copy.
 */
"use strict";

const CACHE = "__CACHE__";
const FILES = __FILES__;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("bible-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(cache =>
      cache.match(request, { ignoreSearch: true }).then(hit => {
        if (hit) return hit;
        return fetch(request).then(response => {
          if (response.ok && response.type === "basic") cache.put(request, response.clone());
          return response;
        }).catch(() => (request.mode === "navigate" ? cache.match("./") : Response.error()));
      })));
});
