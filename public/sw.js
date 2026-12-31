// XOVER UNIFORM STORE — Cross-Device PWA Service Worker
// Strictly network-first so live inventory, prices, auth, and bills are NEVER stale.
// Includes clean offline fallback for page navigations so Android Chrome install checks pass reliably.

const SW_VERSION = "xover-sw-v2";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SW_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Never intercept Supabase or API requests — always hit live network
  if (url.pathname.startsWith("/api/") || url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    fetch(req).catch(() => {
      if (req.mode === "navigate") {
        return new Response(
          `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>XOVER Store — Offline</title><style>body{font-family:system-ui,sans-serif;background:#f4f6fa;color:#0f2042;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center}.card{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;max-width:360px}button{background:#1d4ed8;color:#fff;border:0;border-radius:8px;padding:10px 20px;font-weight:600;margin-top:12px}</style></head><body><div class="card"><h2>You are offline</h2><p style="font-size:13px;color:#475569">XOVER UNIFORM STORE needs an internet connection to keep stock, prices, and bills live.</p><button onclick="location.reload()">Retry</button></div></body></html>`,
          { headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
      return Response.error();
    })
  );
});
