// XOVER UNIFORM STORE — Minimal Safe Service Worker (PWA Install Support)
// Strictly network-first; NEVER caches live API, auth, inventory, or billing responses.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  // Always let network handle live POS, Supabase, and auth traffic
  if (event.request.method !== "GET") return;
  event.respondWith(fetch(event.request));
});
