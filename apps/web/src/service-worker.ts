/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { build, files, version } from "$service-worker";

const sw = self as unknown as ServiceWorkerGlobalScope;

const CACHE_NAME = `apoteku-shell-${version}`;
const MEDIA_CACHE_NAME = "apoteku-media-v1";
const VALID_FILES = files.filter((f) => !f.split("/").some((seg) => seg.startsWith(".")));
const STATIC_ASSETS = new Set([...build, ...VALID_FILES]);
const SHELL_ROUTES = ["/", "/login", "/store", "/store/pos", "/store/penjualan", "/store/stok"];

sw.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const urlsToCache = Array.from(new Set([...STATIC_ASSETS, ...SHELL_ROUTES]));

      // Cache per-URL secara toleran agar 1 file 404/gagal tidak menggagalkan seluruh instalasi SW
      await Promise.allSettled(
        urlsToCache.map(async (route) => {
          try {
            const req = new Request(route, { credentials: "same-origin" });
            const res = await fetch(req);
            if (res.ok) {
              await cache.put(req, res);
            }
          } catch {
            // Abaikan error per-file saat preload
          }
        })
      );
      await sw.skipWaiting();
    })()
  );
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("apoteku-shell-") && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      );
      await sw.clients.claim();
    })()
  );
});

sw.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== sw.location.origin) return;

  // API, health check, dan swagger selalu Network-Only (data offline dikelola oleh Dexie)
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname === "/api" ||
    url.pathname.startsWith("/health") ||
    url.pathname.startsWith("/swagger")
  ) {
    return;
  }

  // Aset media upload tenant (logo, TTD, stempel) -> Network-First dengan fallback cache persisten
  if (url.pathname.startsWith("/uploads/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(MEDIA_CACHE_NAME);
        try {
          const response = await fetch(request);
          if (response.ok) {
            const clone = response.clone();
            const headers = new Headers(clone.headers);
            if (headers.get("vary")?.includes("*")) {
              headers.delete("vary");
            }
            const body = await clone.arrayBuffer();
            const cacheable = new Response(body, {
              status: clone.status,
              statusText: clone.statusText,
              headers
            });
            cache.put(url.pathname, cacheable).catch(() => {});
            return response;
          }
          const cached = await cache.match(url.pathname);
          return cached || response;
        } catch {
          const cached = await cache.match(url.pathname);
          if (cached) return cached;
          return new Response(null, { status: 504, statusText: "Offline Media Unavailable" });
        }
      })()
    );
    return;
  }

  // 1. Aset statis build & public files -> Cache-First
  if (STATIC_ASSETS.has(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      })()
    );
    return;
  }

  // 2. Navigasi halaman HTML -> Network-First dengan fallback App Shell agar F5 offline tidak gagal
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const networkResponse = await fetch(request);
          if (networkResponse.ok) {
            cache.put(request, networkResponse.clone()).catch(() => {});
          }
          return networkResponse;
        } catch {
          const exactCached = await cache.match(request, { ignoreSearch: true });
          if (exactCached) return exactCached;

          if (url.pathname.startsWith("/store")) {
            const storeFallback =
              (await cache.match("/store/pos")) ||
              (await cache.match("/store")) ||
              (await cache.match("/"));
            if (storeFallback) return storeFallback;
          }

          const rootFallback = await cache.match("/");
          if (rootFallback) return rootFallback;

          return new Response(
            "<!doctype html><html lang='id'><body><h3>Mode Offline</h3><p>Aplikasi belum ter-cache. Hubungkan internet sekali lalu muat ulang halaman.</p></body></html>",
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        }
      })()
    );
    return;
  }

  // 3. Sub-aset SvelteKit dinamis / __data.json lainnya -> Network-First fallback cache
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const res = await fetch(request);
        if (res.ok) {
          cache.put(request, res.clone()).catch(() => {});
        }
        return res;
      } catch {
        const cached = await cache.match(request);
        if (cached) return cached;
        throw new Error("Offline and not cached");
      }
    })()
  );
});
