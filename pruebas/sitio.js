'use strict';
/* Sirve la carpeta sitio/ con el servidor de pruebas y verifica lo que la hace instalable y segura de publicar:
   manifest, íconos, service worker, arranque sin conexión, aviso de instalación y cabeceras del hosting.
   Uso: node pruebas/sitio.js */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { crear } = require('./servidor-falso.js');

const carpeta = path.join(__dirname, '..', 'sitio');
const salida = path.join(__dirname, '..', 'capturas-sitio');
fs.mkdirSync(salida, { recursive: true });
for (const f of fs.readdirSync(salida)) fs.unlinkSync(path.join(salida, f));

let ok = 0, mal = 0;
function igual(real, esperado, nombre) {
  if (JSON.stringify(real) === JSON.stringify(esperado)) ok++;
  else { mal++; console.log('FALLA  ' + nombre + '\n   esperado ' + JSON.stringify(esperado) + '\n   real     ' + JSON.stringify(real)); }
}
function contiene(real, parte, nombre) {
  if (String(real).indexOf(parte) >= 0) ok++;
  else { mal++; console.log('FALLA  ' + nombre + '\n   debía contener ' + JSON.stringify(parte) + '\n   real           ' + JSON.stringify(String(real).slice(0, 300))); }
}

(async () => {
  const srv = await crear({ carpeta: carpeta });
  const URL_SITIO = srv.url;
  /* Una cuenta de administración y una colaboradora con su turno de hoy, cargadas directo en el servidor de pruebas. */
  srv.reloj('2026-11-27', '09:00');
  srv.instalacion('COD-DE-PRUEBA');
  srv.F.instalar(null, { p_codigo: 'COD-DE-PRUEBA', p_dni: '20111222', p_nombre: 'Estela', p_apellido: 'Funes', p_clave: 'administra-2026' });
  const admin = srv.M.usuarios[0].id;
  srv.F.admin_sede(admin, { p: { nombre: 'Sede Centro', lat: '-32.8895', lon: '-68.8458', radio: '150', verificacion: 'pantalla' } });
  srv.F.admin_clave_inicial(admin, { p_clave: 'limpieza2026' });
  srv.F.admin_persona(admin, { p: { dni: '30111222', nombre: 'Marta', apellido: 'Giménez', rol: 'colaborador' } });
  const marta = srv.M.personas.find(p => p.nombre === 'Marta');
  marta.debe_cambiar_clave = false;
  srv.M.usuarios.find(u => u.id === marta.auth_id).clave = 'marta-2026';
  srv.F.admin_aplicar(admin, { p: { asigs: [{ id: 'a1', c: String(marta.id), sede: String(srv.M.sedes[0].id), dias: [1, 2, 3, 4, 5], ti: 480, tf: 840, modalidad: 'hora', valor: 7000, activa: true }] } });

  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    const errores = [];
    const nuevoContexto = async opciones => {
      const ctx = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 }, locale: 'es-AR' }, opciones || {}));
      ctx.on('page', p => {
        p.on('pageerror', e => errores.push('pageerror: ' + e.message));
        p.on('console', m => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|status of 503/.test(m.text()) && !/app\.000000000000\.js/.test((m.location() || {}).url || '')) errores.push('console: ' + m.text()); });
      });
      return ctx;
    };

    // Lo que publica el hosting
    const ctx = await nuevoContexto();
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    const pedidos = [];
    page.on('request', r => pedidos.push(r.url()));
    const respuesta = await page.goto(URL_SITIO, { waitUntil: 'load' });
    await page.waitForSelector('form[data-form="ingreso"]');
    igual(await page.title(), 'Plataforma de trabajo', 'título del sitio');
    igual((await page.textContent('.acceso h1')).trim(), 'Ingresá a la plataforma', 'la aplicación arranca en el ingreso');
    igual(pedidos.filter(u => u.indexOf(URL_SITIO) !== 0), [], 'no pide nada a otros servidores');
    igual(await page.getAttribute('meta[name="robots"]', 'content'), 'noindex', 'no se ofrece a los buscadores');
    igual(await page.locator('script:not([src])').count(), 0, 'la página no lleva código suelto: todo sale de archivos del propio sitio');
    igual(await page.evaluate(() => {
      const guion = document.querySelector('head script[src^="tema."]'), estilos = document.querySelector('head style');
      return !!guion && !!estilos && !!(guion.compareDocumentPosition(estilos) & Node.DOCUMENT_POSITION_FOLLOWING) && !guion.async && !guion.defer;
    }), true, 'la apariencia elegida se pone antes de dibujar, para que la página no parpadee');
    igual(await page.evaluate(() => [document.documentElement.getAttribute('data-tema'), getComputedStyle(document.body).backgroundColor]), [null, 'rgb(238, 241, 246)'], 'sin nada elegido, el sitio se ve en claro');
    const csp = respuesta.headers()['content-security-policy'] || '';
    contiene(csp, "script-src 'self'", 'el navegador solo acepta código del propio sitio');
    contiene(csp, "form-action 'none'", 'y ningún formulario puede mandar el DNI o la clave a otra dirección');
    igual(await page.evaluate(() => new Promise(res => {
      document.addEventListener('securitypolicyviolation', () => res('bloqueado'), { once: true });
      const s = document.createElement('script');
      s.textContent = 'window.__colado = 1';
      document.head.appendChild(s);
      setTimeout(() => res(window.__colado ? 'corrió' : 'bloqueado'), 300);
    })), 'bloqueado', 'un código metido a la fuerza en la página no corre');
    errores.length = 0; /* el intento anterior deja, a propósito, un error de política de seguridad en la consola */

    // Manifest e íconos
    const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
    igual([manifest.name, manifest.short_name, manifest.display, manifest.start_url, manifest.lang], ['Plataforma de trabajo', 'Plataforma', 'standalone', './', 'es-AR'], 'datos del manifest');
    igual(manifest.icons.map(i => i.sizes + ' ' + i.purpose), ['192x192 any', '512x512 any', '512x512 maskable'], 'íconos declarados');
    const medidas = await page.evaluate(async lista => {
      const out = [];
      for (const src of lista) {
        const im = new Image();
        im.src = src;
        await im.decode();
        out.push(im.naturalWidth + 'x' + im.naturalHeight);
      }
      return out;
    }, manifest.icons.map(i => i.src).concat(['iconos/apple-touch-icon.png']));
    igual(medidas, ['192x192', '512x512', '512x512', '180x180'], 'cada ícono existe y mide lo que dice');
    igual(await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('800 20px Overpass'))), true, 'la tipografía sale del propio sitio');

    // Service worker y arranque sin conexión
    const alcance = await page.evaluate(() => navigator.serviceWorker.ready.then(r => r.scope));
    igual(alcance, URL_SITIO, 'el service worker queda registrado');
    await page.reload({ waitUntil: 'load' });
    igual(await page.evaluate(() => !!navigator.serviceWorker.controller), true, 'y controla la página');

    // Un aviso que manda el servidor se muestra en el teléfono (el servicio de avisos se simula desde Chrome)
    await ctx.grantPermissions(['notifications'], { origin: new URL(URL_SITIO).origin });
    const cdp = await ctx.newCDPSession(page), registros = [];
    cdp.on('ServiceWorker.workerRegistrationUpdated', e => registros.push(...e.registrations));
    await cdp.send('ServiceWorker.enable');
    await page.waitForTimeout(300);
    const registro = registros.find(r => r.scopeURL === URL_SITIO && !r.isDeleted);
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(URL_SITIO).origin, registrationId: registro.registrationId,
      data: JSON.stringify({ t: 'Tu turno empieza a las 08:00', b: 'En Sede Centro. Acordate de fichar la entrada al llegar.', u: '#colaborador', g: 'recordatorio:1' }) });
    const mostrados = await page.evaluate(async () => {
      for (let i = 0; i < 30; i++) {
        const ns = await (await navigator.serviceWorker.ready).getNotifications();
        if (ns.length) return ns.map(n => [n.title, n.body, n.tag, n.data && n.data.u]);
        await new Promise(r => setTimeout(r, 100));
      }
      return [];
    });
    igual(mostrados, [['Tu turno empieza a las 08:00', 'En Sede Centro. Acordate de fichar la entrada al llegar.', 'recordatorio:1', '#colaborador']], 'un aviso del servidor se muestra con su título, su texto y adónde lleva');
    await page.evaluate(async () => { for (const n of await (await navigator.serviceWorker.ready).getNotifications()) n.close(); });
    await cdp.detach();
    const guardado = await page.evaluate(async () => { const ks = await caches.keys(); const c = await caches.open(ks[0]); return [ks.length, (await c.keys()).map(r => new URL(r.url).pathname.replace(/\.[0-9a-f]{12}\./, '.*.')).sort()]; });
    igual(guardado, [1, ['/', '/app.*.js', '/iconos/apple-touch-icon.png', '/iconos/icono-192.png', '/iconos/icono-512.png', '/iconos/icono-adaptable-512.png', '/manifest.webmanifest', '/qr.*.js', '/tema.*.js', '/tipografia/overpass-latin-wght-normal.woff2']], 'guarda la página, la aplicación, el generador de QR, la apariencia, el manifest, la tipografía y los íconos');
    const faltante = await page.evaluate(async () => { const r = await fetch('/app.000000000000.js'); return [r.status, (r.headers.get('content-type') || '').split(';')[0]]; });
    igual(faltante, [404, 'text/html'], 'un archivo que no existe contesta 404, no la página principal');
    await page.evaluate(() => fetch('/?prueba=1'));
    igual(await page.evaluate(async () => { const c = await caches.open((await caches.keys())[0]); return [!!(await c.match('/app.000000000000.js')), !!(await c.match('/?prueba=1'))]; }), [false, false],
      'el teléfono no guarda una página en lugar de un archivo de la aplicación');
    contiene(fs.readFileSync(path.join(carpeta, 'sw.js'), 'utf8'), "if (!sirve(u, r)) throw new Error", 'al instalarse, si un archivo no llega bien, sigue la versión anterior');
    /* El reloj del teléfono va con el del servidor de pruebas, como en la realidad. */
    const alinear = () => page.clock.setSystemTime(new Date(Date.now() + srv.M.desfase));
    await alinear();
    await page.waitForSelector('form[data-form="ingreso"]');
    await page.fill('#in-dni', '30111222');
    await page.fill('#in-clave', 'marta-2026');
    await page.click('#btn-ingresar');
    await page.waitForSelector('.cabecera-app h1');
    igual((await page.textContent('.cabecera-app h1')).trim(), 'Hola, Marta', 'con conexión, entra a su jornada');
    igual(await page.evaluate(() => JSON.parse(localStorage.getItem('plataforma-guardado')).o.yo.nombre), 'Marta', 'y el teléfono guarda su día, para poder abrir sin señal');
    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.cabecera-app h1');
    igual([(await page.textContent('.cabecera-app h1')).trim(), await page.isVisible('#estado-red')], ['Hola, Marta', true], 'sin conexión la aplicación abre igual, con su día guardado en el teléfono y el cartel de sin conexión');
    contiene(await page.textContent('#estado-red'), 'Si fichás, queda guardado en el teléfono y se manda solo cuando vuelva la señal.', 'que le explica que puede fichar igual');
    igual(await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('800 20px Overpass'))), true, 'con su tipografía');
    igual(await page.evaluate(() => !!localStorage.getItem('plataforma-sesion')), true, 'y sin perder la sesión');
    await page.screenshot({ path: path.join(salida, 'sin-conexion.png') });
    await ctx.setOffline(false);
    await page.waitForFunction(() => document.getElementById('estado-red').hidden);
    igual((await page.textContent('.cabecera-app h1')).trim(), 'Hola, Marta', 'cuando el teléfono recupera la señal sigue sola donde estaba, sin pedir la clave');
    srv.M.caido = 503;
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.cabecera-app h1');
    igual(await page.isVisible('#estado-red'), true, 'si el que no responde es el servidor de datos, también abre con lo guardado en lugar de pedir la clave de nuevo');
    srv.M.caido = false;
    await page.evaluate(() => refrescar(true));
    igual(await page.isVisible('#estado-red'), false, 'y apenas responde sigue con los datos del servidor');
    /* Sin nada guardado (por ejemplo, alguien de supervisión), explica que no hay conexión. */
    await page.evaluate(() => localStorage.removeItem('plataforma-guardado'));
    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#btn-reintentar');
    igual((await page.textContent('.acceso h1')).trim(), 'Sin conexión', 'sin nada guardado en el teléfono, explica qué pasa en lugar de mostrar la página de error del navegador');
    await ctx.setOffline(false);
    await page.waitForSelector('.cabecera-app h1');
    igual((await page.textContent('.cabecera-app h1')).trim(), 'Hola, Marta', 'y al volver la señal sigue sola, sin pedir la clave');
    await page.evaluate(() => localStorage.removeItem('plataforma-guardado'));
    srv.M.caido = 503;
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#btn-reintentar');
    igual((await page.textContent('.acceso h1')).trim(), 'Sin conexión', 'lo mismo si el que no responde es el servidor de datos');
    srv.M.caido = false;
    await page.click('#btn-reintentar');
    await page.waitForSelector('.cabecera-app h1');
    igual((await page.textContent('.cabecera-app h1')).trim(), 'Hola, Marta', 'y Reintentar la trae de vuelta');

    /* El lunes, sin señal desde que abre: el día se arma en el teléfono, ficha con el código de la pantalla y la entrada
       se manda sola al volver la señal. */
    await ctx.setOffline(true);
    srv.reloj('2026-11-30', '08:03');
    await alinear();
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#btn-entrada');
    contiene(await page.textContent('.cabecera-app'), 'Lunes 30 de noviembre', 'sin señal, el teléfono arma el día de hoy con lo que tenía guardado');
    await page.click('#btn-entrada');
    await page.waitForSelector('#fichaje-codigo');
    await page.fill('#fichaje-codigo', srv.codigo(srv.M.sedes[0].id));
    await page.click('#btn-codigo');
    await page.waitForFunction(() => /quedó guardada/.test(document.getElementById('aviso').textContent));
    igual((await page.textContent('#aviso')).trim(), 'Sin señal: tu entrada de las 08:03 quedó guardada en el teléfono. Se manda sola cuando vuelva la conexión.', 'ficha igual: la entrada queda guardada en el teléfono');
    const guardada = await page.evaluate(() => JSON.parse(localStorage.getItem('plataforma-fichajes'))[0]);
    igual([guardada.jornada, guardada.f, guardada.tipo, guardada.via], [null, '2026-11-30', 'entrada', 'codigo'], 'con su día, porque el turno de hoy lo armó el teléfono');
    contiene(await page.textContent('#fichajes-guardados'), 'Tenés un fichaje guardado en el teléfono.', 'y su día lo dice');
    await page.screenshot({ path: path.join(salida, 'fichaje-sin-senal.png') });
    await page.evaluate(() => { const a = document.getElementById('aviso'); a.textContent = ''; a.classList.remove('visible'); });
    await ctx.setOffline(false);
    await page.waitForFunction(() => /Volvió la señal/.test(document.getElementById('aviso').textContent));
    const diferida = srv.M.marcas.find(m => m.diferida);
    const turnoLunes = srv.M.jornadas.find(j => j.persona_id === marta.id && j.f === '2026-11-30');
    igual([diferida.tipo, diferida.codigo_ok, Math.abs(diferida.desfase_s) <= 5, diferida.jornada_id === turnoLunes.id, Math.abs(turnoLunes.entrada - diferida.momento) < 1, turnoLunes.metodo_in],
      ['entrada', true, true, true, true, 'codigo'], 'al volver la señal llega al servidor, que encuentra el turno, comprueba el código de esa hora y guarda la entrada');
    /* El aviso sale apenas se manda; la pantalla se vuelve a dibujar cuando llega el estado del servidor. */
    await page.waitForFunction(() => !document.getElementById('fichajes-guardados')).catch(() => {});
    igual([await page.locator('#fichajes-guardados').count(), await page.evaluate(() => localStorage.getItem('plataforma-fichajes'))], [0, null], 'y en el teléfono ya no queda nada esperando');

    const fondo = pg => pg.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.click('#btn-configuracion');
    await page.waitForSelector('.config');
    await page.check('#tema-oscuro');
    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.config');
    igual([await fondo(page), await page.evaluate(() => document.documentElement.getAttribute('data-tema'))], ['rgb(14, 19, 29)', 'oscuro'], 'sin conexión abre con la apariencia elegida en el teléfono');
    await ctx.setOffline(false);
    await page.waitForFunction(() => document.getElementById('estado-red').hidden);
    igual(await page.isChecked('#tema-oscuro'), true, 'y al volver la señal sigue en Configuración, donde estaba');
    await page.check('#tema-claro');
    igual([await fondo(page), await page.evaluate(() => localStorage.getItem('plataforma-tema'))], ['rgb(238, 241, 246)', null], 'vuelve a claro');
    await page.click('#btn-salir');
    await page.waitForSelector('form[data-form="ingreso"]');

    // Aviso de instalación en Android
    const visible = () => page.evaluate(() => !document.getElementById('instalar').hidden);
    await page.evaluate(() => { localStorage.removeItem('plataforma-instalar-no'); });
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('form[data-form="ingreso"]');
    await page.evaluate(() => window.dispatchEvent(new Event('beforeinstallprompt')));
    igual(await visible(), true, 'Android: aparece el aviso cuando el navegador permite instalar');
    contiene(await page.textContent('#instalar-texto'), 'Podés instalarla en este teléfono', 'con su texto');
    igual(await page.isVisible('#instalar-si'), true, 'y el botón Instalar');
    igual(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'el aviso no desborda el teléfono');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(salida, 'instalar-android.png') });
    await page.click('#instalar-no');
    igual(await visible(), false, 'Ahora no lo cierra');
    await page.reload({ waitUntil: 'load' });
    await page.evaluate(() => {
      const e = new Event('beforeinstallprompt');
      e.prompt = () => { window.__cuadros = (window.__cuadros || 0) + 1; };
      e.userChoice = new Promise(listo => { window.__elegir = listo; });
      window.dispatchEvent(e);
    });
    igual(await visible(), false, 'y no vuelve a insistir');
    const entrar = async pg => {
      await pg.waitForSelector('form[data-form="ingreso"]');
      await pg.fill('#in-dni', '30111222');
      await pg.fill('#in-clave', 'marta-2026');
      await pg.click('#btn-ingresar');
      await pg.waitForSelector('.cabecera-app h1');
      await pg.click('#btn-configuracion');
      await pg.waitForSelector('.config');
    };
    await entrar(page);
    igual([await visible(), await page.isVisible('#btn-instalar-app')], [false, true], 'pero quien cerró el aviso la puede instalar cuando quiera desde Configuración');
    contiene(await page.textContent('#instalar-estado'), 'Podés instalarla en este equipo', 'con el mismo texto');
    await page.click('#btn-instalar-app');
    igual(await page.evaluate(() => window.__cuadros), 1, 'el botón abre el cuadro de instalación del navegador');
    await page.evaluate(() => window.__elegir({ outcome: 'dismissed' }));
    await page.waitForSelector('#btn-instalar-app', { state: 'detached' });
    contiene(await page.textContent('#instalar-estado'), 'la instalación está en su menú', 'y si la persona lo cierra, queda la explicación de dónde buscarla');
    await ctx.close();

    // Aviso en iPhone: no hay botón, se explica el camino
    const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
    const ios = await nuevoContexto({ userAgent: safari });
    const p2 = await ios.newPage();
    await p2.goto(URL_SITIO, { waitUntil: 'load' });
    await p2.waitForSelector('form[data-form="ingreso"]');
    igual(await p2.evaluate(() => !document.getElementById('instalar').hidden), true, 'iPhone: aparece el aviso');
    contiene(await p2.textContent('#instalar-texto'), 'tocá Compartir y elegí Agregar a inicio', 'explica cómo instalar desde Safari');
    igual(await p2.isVisible('#instalar-si'), false, 'sin botón Instalar, porque iPhone no lo permite');
    igual((await p2.textContent('#instalar-no')).trim(), 'Entendido', 'y se puede cerrar');
    igual(await p2.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'el aviso no desborda el teléfono');
    await p2.screenshot({ path: path.join(salida, 'instalar-iphone.png') });
    await p2.click('#instalar-no');
    await entrar(p2);
    igual([await p2.evaluate(() => document.getElementById('instalar').hidden), await p2.locator('#btn-instalar-app').count()], [true, 0], 'cerrado el aviso, en Configuración no hay botón Instalar');
    contiene(await p2.textContent('#instalar-estado'), 'tocá Compartir y elegí Agregar a inicio', 'pero sigue la explicación de cómo instalarla en el iPhone');
    await ios.close();

    const chromeIos = await nuevoContexto({ userAgent: safari.replace('Version/18.5', 'CriOS/142.0.0.0') });
    const p3 = await chromeIos.newPage();
    await p3.goto(URL_SITIO, { waitUntil: 'load' });
    contiene(await p3.textContent('#instalar-texto'), 'abrila en Safari', 'iPhone con otro navegador: manda a Safari');
    await chromeIos.close();

    // Ya instalada: sin aviso. Se simulan las dos señales que dan los teléfonos.
    const comoApp = await nuevoContexto({ userAgent: safari });
    await comoApp.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = q => (q.indexOf('display-mode: standalone') >= 0 ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : real(q));
    });
    const p4 = await comoApp.newPage();
    await p4.goto(URL_SITIO, { waitUntil: 'load' });
    igual(await p4.evaluate(() => document.getElementById('instalar').hidden), true, 'instalada (modo aplicación): no muestra el aviso');
    await entrar(p4);
    igual((await p4.textContent('#instalar-estado')).trim(), 'Ya la estás usando instalada en este equipo.', 'y Configuración dice que ya está instalada');
    await comoApp.close();
    const comoAppIos = await nuevoContexto({ userAgent: safari });
    await comoAppIos.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { get: () => true }); });
    const p5 = await comoAppIos.newPage();
    await p5.goto(URL_SITIO, { waitUntil: 'load' });
    igual(await p5.evaluate(() => document.getElementById('instalar').hidden), true, 'instalada en iPhone: no muestra el aviso');
    await comoAppIos.close();

    // La pantalla de la sede sigue mostrando códigos aunque se corte la conexión
    const sede = srv.M.sedes[0];
    const vinculo = srv.F.admin_vincular(admin, { p_sede: sede.id }).codigo;
    const tablet = await nuevoContexto({ viewport: { width: 1024, height: 768 } });
    const p6 = await tablet.newPage();
    await p6.goto(URL_SITIO + '#pantalla', { waitUntil: 'load' });
    await p6.fill('#pv-codigo', vinculo);
    await p6.click('#btn-pantalla-vincular');
    await p6.waitForSelector('#pan-qr svg');
    await p6.evaluate(() => navigator.serviceWorker.ready);
    await p6.reload({ waitUntil: 'load' });
    await p6.waitForSelector('#pan-qr svg');
    await tablet.setOffline(true);
    await p6.evaluate(() => sincronizarPantalla().then(dibujarPantalla));
    igual((await p6.textContent('#pan-codigo')).replace(/\D/g, ''), srv.codigo(sede.id), 'si se corta la señal, la pantalla sigue mostrando el código que vale');
    contiene(await p6.textContent('.pan'), 'Sin conexión. Los códigos siguen valiendo.', 'y lo avisa');
    await p6.reload({ waitUntil: 'load' });
    await p6.waitForSelector('#pan-qr svg');
    igual((await p6.textContent('#pan-codigo')).replace(/\D/g, ''), srv.codigo(sede.id), 'aunque se apague y se prenda sin conexión, vuelve a mostrar códigos que valen');
    await p6.screenshot({ path: path.join(salida, 'pantalla-sin-conexion.png') });
    await tablet.close();

    // Archivos de apoyo para el hosting
    const cabeceras = fs.readFileSync(path.join(carpeta, '_headers'), 'utf8');
    contiene(cabeceras, '/sw.js\n  Cache-Control: no-cache', 'el hosting no deja vieja la versión del service worker');
    contiene(cabeceras, '/tema.*\n  Cache-Control: public, max-age=31536000, immutable', 'y el archivo de la apariencia se guarda como los demás que llevan huella');
    igual(fs.readdirSync(carpeta).filter(n => /^tema\.[0-9a-f]{12}\.js$/.test(n)).length, 1, 'un solo archivo de apariencia, con su huella en el nombre');
    contiene(cabeceras, '/lector.*\n  Cache-Control: public, max-age=31536000, immutable', 'el lector de QR propio también lleva huella y se guarda');
    igual(fs.readdirSync(carpeta).filter(n => /^lector\.[0-9a-f]{12}\.js$/.test(n)).length, 1, 'un solo lector de QR, con su huella en el nombre');
    contiene(fs.readFileSync(path.join(carpeta, 'terceros', 'LICENCIA-jsQR.txt'), 'utf8'), 'Apache License', 'y viaja con su licencia');
    igual(/lector\./.test(fs.readFileSync(path.join(carpeta, 'sw.js'), 'utf8')), false, 'no se guarda de antemano: lo baja solo el equipo que no trae lector');
    contiene(cabeceras, "connect-src 'self' https://", 'la aplicación solo puede hablar con su propio servidor de datos');
    contiene(fs.readFileSync(path.join(carpeta, 'robots.txt'), 'utf8'), 'Disallow: /', 'robots.txt cierra el sitio a buscadores');
    contiene(fs.readFileSync(path.join(carpeta, 'sw.js'), 'utf8'), "const VERSION = '", 'el service worker lleva su versión');
    const app = fs.readdirSync(carpeta).filter(n => /^app\.[0-9a-f]{12}\.js$/.test(n));
    igual(app.length, 1, 'un solo archivo de aplicación, con su huella en el nombre');
    const codigo = fs.readFileSync(path.join(carpeta, app[0]), 'utf8');
    igual(/sb_secret_|service_role/.test(codigo), false, 'la aplicación publicada no lleva ninguna llave privada del servidor');
    contiene(codigo, 'sb_publishable_', 'solo la llave pública');

    if (errores.length) { mal += errores.length; console.log('Errores en la página:\n' + errores.join('\n')); }
  } finally {
    if (browser) await browser.close();
    await srv.cerrar();
  }
  console.log(ok + ' correctas, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})().catch(e => { console.error('ERROR', e); process.exit(1); });
