// Service Worker ligero para habilitar la instalación nativa en 1 clic (PWA) en Android
// sin cachear datos obsoletos de Supabase, citas ni sesiones.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", event => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request));
});
