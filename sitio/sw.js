/* Service worker del sitio: guarda la aplicación para que abra sin conexión y trae la versión nueva cuando hay red. */
const VERSION = '4d82bd3c5c09';
const CACHE = 'plataforma-' + VERSION;
const BASE = ["./", "app.2932c984dbde.js", "qr.18ae399f8118.js", "tema.ecdb59919648.js", "manifest.webmanifest", "tipografia/overpass-latin-wght-normal.woff2", "iconos/icono-192.png", "iconos/icono-512.png", "iconos/icono-adaptable-512.png", "iconos/apple-touch-icon.png"];

/* Mientras el hosting termina de publicar una versión, un archivo nuevo puede llegar como página (o no llegar).
   Guardarlo así dejaría la aplicación sin funcionar en ese teléfono: solo se guarda lo que llegó bien. */
const esPagina = r => (r.headers.get('content-type') || '').indexOf('text/html') >= 0;
const sirve = (u, r) => r.ok && !r.redirected && (u === './' || !esPagina(r));

self.addEventListener('install', e => {
  /* Todo o nada: si falta algo, sigue la versión anterior y se vuelve a intentar en la próxima visita. */
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(BASE.map(u => fetch(u, { cache: 'reload' }).then(r => {
      if (!sirve(u, r)) throw new Error('No se pudo guardar ' + u);
      return { u: u, r: r };
    }))).then(rs => Promise.all(rs.map(x => c.put(x.u, x.r)))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.indexOf('plataforma-') === 0 && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;
  /* La página: primero la red, para recibir cada versión nueva; si no hay conexión, la copia guardada. */
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(r => {
          if (r.ok && !r.redirected) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(self.registration.scope, copia)); }
          return r;
        })
        .catch(() => caches.match(self.registration.scope))
    );
    return;
  }
  /* Íconos, manifest y tipografía: primero la copia guardada. */
  e.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok && !esPagina(r)) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(req, copia)); }
      return r;
    }))
  );
});

/* Avisos al teléfono: los manda el servidor cifrados; acá se muestran. Al tocarlos se abre (o se trae al frente) la
   aplicación, en la sección del aviso. */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { b: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.t || 'Plataforma de trabajo', {
    body: d.b || '', tag: d.g || undefined, icon: 'iconos/icono-192.png', lang: 'es-AR', data: { u: d.u || '' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const ir = /^#[a-z]+$/.test((e.notification.data && e.notification.data.u) || '') ? e.notification.data.u : '';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ventanas => {
    const v = ventanas.find(w => w.url.indexOf(self.registration.scope) === 0);
    if (v) { if (ir) v.postMessage({ ir: ir }); return v.focus(); }
    return self.clients.openWindow(self.registration.scope + ir);
  }));
});
