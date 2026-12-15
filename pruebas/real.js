'use strict';
/* Recorre la versión real (sitio/) en Chrome contra el servidor de pruebas: primera configuración, ingreso con DNI,
   carga de sedes, personas y asignaciones, pantalla de la sede, fichaje verificado, supervisión y permisos.
   Uso: node pruebas/real.js */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { leerPlanilla } = require('./planilla-leer.js');
const { crear } = require('./servidor-falso.js');

const salida = path.join(__dirname, '..', 'capturas-real');
fs.mkdirSync(salida, { recursive: true });
for (const f of fs.readdirSync(salida)) fs.unlinkSync(path.join(salida, f));

let ok = 0, mal = 0;
function igual(real, esperado, nombre) {
  if (JSON.stringify(real) === JSON.stringify(esperado)) ok++;
  else { mal++; console.log('FALLA  ' + nombre + '\n   esperado ' + JSON.stringify(esperado) + '\n   real     ' + JSON.stringify(real)); }
}
function contiene(real, parte, nombre) {
  if (String(real).indexOf(parte) >= 0) ok++;
  else { mal++; console.log('FALLA  ' + nombre + '\n   debía contener ' + JSON.stringify(parte) + '\n   real           ' + JSON.stringify(String(real).slice(0, 500))); }
}

/* Ancho y alto de un JPEG, leídos de su encabezado (el marcador SOF). */
function medidasJpeg(b) {
  let i = 2;
  while (i + 9 < b.length && b[i] === 0xff) {
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

const CENTRO = { latitude: -32.8895, longitude: -68.8458, accuracy: 12 };
const PARQUE = { latitude: -32.8908, longitude: -68.8872, accuracy: 15 };
const DEPOSITO = { latitude: -32.9261, longitude: -68.8017, accuracy: 20 };
const LEJOS = { latitude: -32.9400, longitude: -68.8458, accuracy: 20 };
const CLAVE_ADMIN = 'administra-2026', CLAVE_INICIAL = 'limpieza2026';

(async () => {
  const srv = await crear({});
  srv.instalacion('MZA-4471-KLP');
  srv.reloj('2026-11-27', '07:40');
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errores = [];
  /* Cada persona usa su propio navegador: su sesión, su teléfono y su ubicación. */
  async function abrir(quien, opciones) {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 }, locale: 'es-AR', serviceWorkers: 'block' }, opciones || {}));
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => errores.push(quien + ', pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|ERR_EMPTY_RESPONSE/.test(m.text())) errores.push(quien + ', console: ' + m.text()); });
    return page;
  }
  const txt = async (page, s) => ((await page.textContent(s)) || '').replace(/\u00a0/g, ' ').trim();
  const cap = (page, n, opt) => page.screenshot(Object.assign({ path: path.join(salida, n + '.png') }, opt || {}));
  const listo = page => page.waitForFunction(() => !document.body.classList.contains('ocupado'));
  const sinDesborde = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const borrarAviso = page => page.evaluate(() => { const a = document.getElementById('aviso'); a.textContent = ''; a.classList.remove('visible'); });
  const aviso = async page => { await page.waitForFunction(() => document.getElementById('aviso').textContent !== ''); return txt(page, '#aviso'); };
  /* Un clic que termina en un pedido al servidor: espera la respuesta y devuelve el aviso, si hubo. */
  async function pulsar(page, selector) {
    await borrarAviso(page);
    if (typeof selector === 'string') await page.click(selector); else await selector.click();
    await listo(page);
    return txt(page, '#aviso');
  }
  const cuando = (page, fn, arg) => page.waitForFunction(fn, arg);
  const errorEn = (page, selector, parte) => page.waitForFunction(x => ((document.querySelector(x[0]) || {}).textContent || '').indexOf(x[1]) >= 0, [selector, parte]).then(() => txt(page, selector));
  /* Pone el reloj del servidor y vuelve a sincronizar la pantalla de la sede, que si no seguiría mostrando códigos de la hora anterior. */
  let tablet = null;
  async function aLas(hhmm, f) {
    srv.reloj(f || srv.hoy(), hhmm);
    if (tablet && srv.M.pantallas.some(x => !x.revocada)) { await tablet.reload({ waitUntil: 'load' }); await tablet.waitForSelector('#pan-qr svg'); }
  }
  const enPantalla = async () => (await txt(tablet, '#pan-codigo')).replace(/\D/g, '');
  async function ingresar(page, dni, clave) {
    await page.fill('#in-dni', dni);
    await page.fill('#in-clave', clave);
    await page.click('#btn-ingresar');
    await listo(page);
  }
  async function elegirClave(page, clave) {
    await page.fill('#cl-nueva', clave);
    await page.fill('#cl-repetir', clave);
    await page.click('#btn-clave');
    await listo(page);
  }
  const persona = nombre => srv.M.personas.find(p => p.nombre === nombre);
  const sedeDe = nombre => srv.M.sedes.find(s => s.nombre === nombre);
  const turnoDe = (nombre, f) => srv.M.jornadas.find(j => j.persona_id === persona(nombre).id && j.f === (f || srv.hoy()));

  try {
    /* ---------- Primera configuración ---------- */
    const adm = await abrir('administración', { viewport: { width: 1280, height: 900 } });
    await adm.goto(srv.url, { waitUntil: 'load' });
    await adm.waitForSelector('form[data-form="instalar"]');
    igual(await adm.title(), 'Plataforma de trabajo', 'título del sitio');
    igual(await txt(adm, '.acceso h1'), 'Primera configuración', 'sin cuentas, ofrece crear la de administración');
    igual(await adm.locator('#reloj-hora').count(), 0, 'la versión real no trae el reloj de la demo');
    await cap(adm, '01-primera-configuracion');
    const instalar = async v => {
      const d = Object.assign({ codigo: 'MZA-4471-KLP', dni: '20.111.222', nombre: 'Estela', apellido: 'Funes', clave: CLAVE_ADMIN, clave2: CLAVE_ADMIN }, v);
      for (const k of Object.keys(d)) await adm.fill('#ins-' + k, d[k]);
      await adm.click('#btn-instalar');
      await listo(adm);
      return (await adm.locator('.acceso .error').count()) ? txt(adm, '.acceso .error') : '';
    };
    igual(await instalar({ dni: '123' }), 'Escribí tu DNI solo con números, sin puntos.', 'valida el DNI');
    igual(await instalar({ clave: 'corta', clave2: 'corta' }), 'La clave tiene que tener al menos 8 caracteres.', 'pide una clave de 8 o más');
    igual(await instalar({ clave2: 'otra-distinta' }), 'Las dos claves no coinciden.', 'pide repetir la misma clave');
    igual(await instalar({ codigo: 'NO-ES-ESTE' }), 'El código de configuración no es válido o ya venció.', 'sin el código de configuración no se crea nada');
    igual(srv.M.personas.length, 0, 'y no quedó ninguna cuenta');
    igual(await instalar({ codigo: 'mza 4471 klp' }), '', 'con el código, crea la cuenta');
    await adm.waitForSelector('.titulo-pagina h1');
    igual(await txt(adm, '.titulo-pagina h1'), 'Administración', 'entra directo a Administración');
    contiene(await txt(adm, '#cuenta'), 'Estela Funes', 'la cabecera dice quién está usando la aplicación');
    igual(await txt(adm, '.titulo-pagina p'), 'Viernes 27 de noviembre, 07:40', 'la fecha y la hora son las del servidor');
    igual(await adm.locator('.subtabs button[aria-current="true"]').textContent(), 'Sedes', 'sin sedes, abre en la pestaña Sedes');
    igual(await adm.locator('.pasos .pill').allTextContents(), ['Paso 1', 'Paso 2', 'Paso 3', 'Paso 4'], 'muestra los cuatro primeros pasos');
    igual(srv.M.config.instalacion_hash, null, 'el código de configuración sirve una sola vez');
    igual(await sinDesborde(adm), true, 'administración no desborda en una computadora');

    /* ---------- Sedes ---------- */
    const altaSede = async v => {
      const d = Object.assign({ nombre: '', dir: '', ubi: '', radio: '150', ver: 'pantalla' }, v);
      await adm.fill('#sn-nombre', d.nombre);
      await adm.fill('#sn-dir', d.dir);
      await adm.fill('#sn-ubi', d.ubi);
      await adm.fill('#sn-radio', d.radio);
      await adm.selectOption('#sn-ver', d.ver);
      const t = await pulsar(adm, '#btn-sede-alta');
      return t || txt(adm, 'form[data-form="sede"][data-id=""] .error');
    };
    igual(await altaSede({ ubi: '-32.8895, -68.8458' }), 'Escribí el nombre de la sede.', 'la sede necesita nombre');
    contiene(await altaSede({ nombre: 'Sede Centro', ubi: 'frente a la plaza' }), 'No pudimos leer la ubicación', 'y una ubicación que se pueda leer');
    contiene(await altaSede({ nombre: 'Sede Centro', ubi: 'https://share.google/sJIzX73O8LNmVxDjO' }), 'Ese enlace no es el de Google Maps. Abrí el lugar en Google Maps, tocá Compartir y pegá ese enlace', 'un enlace de Google que no es el de Maps: explica cuál pegar');
    srv.M.enlaces['maps.app.goo.gl/PruebaCentro1'] = { ok: true, lat: -32.8895, lon: -68.8458, exacto: true };
    srv.M.enlaces['maps.app.goo.gl/SoloElMapa'] = { ok: true, lat: -32.8911, lon: -68.8869, exacto: false };
    srv.M.enlaces['maps.app.goo.gl/SinPunto'] = { ok: false, motivo: 'sin_ubicacion' };
    contiene(await altaSede({ nombre: 'Sede Centro', ubi: 'https://maps.app.goo.gl/EsteNoExiste' }), 'Ese enlace ya no existe o quedó mal copiado', 'un enlace de Google Maps que no existe: lo dice');
    contiene(await altaSede({ nombre: 'Sede Centro', ubi: 'https://maps.app.goo.gl/SinPunto' }), 'Ese enlace no trae la ubicación del lugar', 'uno que no trae el punto: lo dice y ofrece las coordenadas');
    srv.M.lectorCerrado = true;
    contiene(await altaSede({ nombre: 'Sede Centro', ubi: 'maps.app.goo.gl/PruebaCentro1' }), 'No pudimos consultar ese enlace ahora. Probá de nuevo en un momento o pegá las dos coordenadas', 'si el lector de enlaces falla, lo dice y ofrece las coordenadas');
    igual([await adm.locator('#btn-sede-alta').count(), await adm.inputValue('#sn-ubi')], [1, 'maps.app.goo.gl/PruebaCentro1'], 'sin sacar a la persona de la aplicación ni perder lo que escribió');
    srv.M.lectorCerrado = false;
    igual(srv.M.sedes.length, 0, 'y no guarda una sede con una ubicación que no pudo leer');
    igual(await altaSede({ nombre: 'Sede Centro', dir: 'San Martín 1100, Mendoza', ubi: 'maps.app.goo.gl/PruebaCentro1' }), 'Sede agregada. Revisá el punto con Ver en el mapa.', 'alta de una sede pegando el enlace que da Google Maps al compartir');
    igual([sedeDe('Sede Centro').lat, sedeDe('Sede Centro').lon, await adm.inputValue('#se' + sedeDe('Sede Centro').id + '-ubi')], [-32.8895, -68.8458, '-32.8895, -68.8458'], 'la sede queda con el punto del lugar, y el campo pasa a mostrar las coordenadas');
    igual(await altaSede({ nombre: 'Sede Parque', dir: 'Av. del Libertador 500', ubi: 'https://www.google.com/maps/place/Parque/@-32.8911,-68.8869,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d-32.8908!4d-68.8872', ver: 'impreso' }), 'Sede agregada. Revisá el punto con Ver en el mapa.', 'alta con el enlace largo de Google Maps');
    igual(await altaSede({ nombre: 'Depósito', ubi: '(-32,9261 -68,8017)', radio: '200', ver: 'ubicacion' }), 'Sede agregada. Revisá el punto con Ver en el mapa.', 'alta de una sede que verifica solo con la ubicación, con las coordenadas escritas con coma');
    igual([sedeDe('Depósito').lat, sedeDe('Depósito').lon], [-32.9261, -68.8017], 'que se guardan igual');
    igual([sedeDe('Sede Parque').lat, sedeDe('Sede Parque').lon, sedeDe('Sede Parque').verificacion], [-32.8908, -68.8872, 'impreso'], 'del enlace toma el punto exacto del lugar');
    igual(await adm.locator('.sede-ficha').count(), 3, 'las tres sedes quedan a la vista');
    igual(await adm.inputValue('#sn-nombre'), '', 'y el formulario de alta queda limpio');
    contiene(await adm.locator('.sede-ficha', { hasText: 'Pantallas de esta sede' }).textContent(), 'Todavía no hay una pantalla vinculada', 'avisa que a la sede con pantalla le falta vincularla');
    igual(await adm.locator('.pasos .pill').allTextContents(), ['Listo', 'Paso 2', 'Paso 3', 'Paso 4'], 'el primer paso queda hecho y la pantalla de Sede Centro sigue pendiente');
    const centro = String(sedeDe('Sede Centro').id), parque = String(sedeDe('Sede Parque').id), deposito = String(sedeDe('Depósito').id);
    await adm.fill('#se' + centro + '-radio', '120');
    igual(await pulsar(adm, '#se-g-' + centro), 'Sede guardada.', 'se puede corregir una sede');
    await adm.fill('#se' + deposito + '-ubi', 'https://maps.app.goo.gl/SoloElMapa?g_st=ic');
    igual(await pulsar(adm, '#se-g-' + deposito), 'Sede guardada. El enlace solo traía el centro del mapa: revisá el punto con Ver en el mapa.', 'si el enlace solo trae el centro del mapa, avisa que el punto puede no ser exacto');
    await adm.fill('#se' + deposito + '-ubi', '-32.9261, -68.8017');
    igual(await pulsar(adm, '#se-g-' + deposito), 'Sede guardada. Revisá el punto con Ver en el mapa.', 'y se corrige pegando las coordenadas');
    igual(sedeDe('Sede Centro').radio_m, 120, 'y el radio nuevo llega al servidor');
    await cap(adm, '02-sedes', { fullPage: true });

    /* ---------- Clave inicial y personas ---------- */
    await adm.click('#adm-personas');
    const altaPersona = async (dni, nombre, apellido, rol) => {
      await adm.fill('#pa-dni', dni);
      await adm.fill('#pa-nombre', nombre);
      await adm.fill('#pa-apellido', apellido);
      await adm.selectOption('#pa-rol', rol);
      const t = await pulsar(adm, '#btn-persona-alta');
      return t || txt(adm, 'form[data-form="persona-alta"] .error');
    };
    igual(await altaPersona('30111222', 'Marta', 'Giménez', 'colaborador'), 'Antes de dar de alta personas, definí la clave inicial.', 'primero hay que definir la clave inicial');
    await adm.fill('#ci-clave', 'abc');
    await pulsar(adm, '#btn-clave-inicial');
    contiene(await txt(adm, 'form[data-form="clave-inicial"] .error'), 'entre 6 y 40 caracteres', 'la clave inicial tiene un largo mínimo');
    await adm.fill('#ci-clave', CLAVE_INICIAL);
    igual(await pulsar(adm, '#btn-clave-inicial'), 'Clave inicial guardada.', 'guarda la clave inicial');
    igual(await adm.locator('#ci-clave').count(), 0, 'y deja de mostrarla');
    contiene(await altaPersona('30.111.222', 'Marta', 'Giménez', 'colaborador'), 'Alta lista.', 'alta de una colaboradora con su DNI');
    igual(await altaPersona('30111222', 'Otra', 'Persona', 'colaborador'), 'Ya hay una persona con ese DNI.', 'no se repite un DNI');
    igual(await altaPersona('12ab', 'Otra', 'Persona', 'colaborador'), 'Escribí el DNI solo con números, sin puntos.', 'valida el DNI del alta');
    contiene(await altaPersona('28999111', 'Diego', 'Rojas', 'supervisor'), 'Alta lista.', 'alta de un supervisor');
    contiene(await altaPersona('31222333', 'Lucia', 'Paredes', 'colaborador'), 'Alta lista.', 'alta de Lucía');
    contiene(await altaPersona('33444555', 'Ramón', 'Ortiz', 'colaborador'), 'Alta lista.', 'alta de Ramón');
    contiene(await altaPersona('35666777', 'Carla', 'Sosa', 'colaborador'), 'Alta lista.', 'alta de Carla');
    igual(await adm.locator('.tabla-personas tbody tr').count(), 6, 'seis personas en la lista');
    const filaP = n => adm.locator('.tabla-personas tbody tr', { hasText: n });
    contiene(await filaP('Marta Giménez').textContent(), 'Sin primer ingreso', 'quien no entró todavía figura sin primer ingreso');
    contiene(await filaP('Estela Funes').textContent(), 'Sos vos', 'la lista marca la cuenta propia');
    igual(await filaP('Estela Funes').locator('button', { hasText: 'Dar de baja' }).count(), 0, 'nadie se da de baja a sí mismo');
    igual([persona('Estela').superadmin, await filaP('Estela Funes').locator('td').nth(2).textContent()], [true, 'Superadministrador'], 'la cuenta de la primera configuración queda como superadministrador');
    contiene(await txt(adm, '.seccion:has(.tabla-personas) .bajada'), 'La cuenta de superadministrador no se puede dar de baja ni cambiar de rol', 'y la lista explica qué significa');
    const idLucia = String(persona('Lucia').id);
    await adm.click('#pe-e-' + idLucia);
    await adm.fill('#pe-nombre-' + idLucia, 'Lucía');
    igual(await pulsar(adm, '#pe-g-' + idLucia), 'Datos guardados.', 'corrige el nombre de una persona');
    igual(persona('Lucía').dni, '31222333', 'sin tocar su DNI');
    igual(await sinDesborde(adm), true, 'la lista de personas no desborda');
    await cap(adm, '03-personas', { fullPage: true });

    /* ---------- Asignaciones, horario contratado y reglas ---------- */
    await adm.click('#adm-personal');
    const altaAsig = async v => {
      await adm.selectOption('#as-colab', String(persona(v.quien).id));
      await adm.selectOption('#as-sede', String(sedeDe(v.sede).id));
      await adm.fill('#as-ti', v.ti);
      await adm.fill('#as-tf', v.tf);
      await adm.selectOption('#as-mod', v.mod || 'hora');
      await adm.fill('#as-valor', v.valor == null ? '7000' : v.valor);
      const t = await pulsar(adm, '#btn-asig');
      return t || txt(adm, 'form[data-form="asig"] .error');
    };
    igual(await adm.locator('.pasos .pill').allTextContents(), ['Listo', 'Listo', 'Paso 3', 'Paso 4'], 'con la clave inicial y las altas, el segundo paso queda hecho');
    igual(await adm.locator('#as-colab option').allTextContents(), ['Estela Funes', 'Marta Giménez', 'Ramón Ortiz', 'Lucía Paredes', 'Diego Rojas', 'Carla Sosa'], 'el alta de asignación ofrece a las personas cargadas, por apellido');
    igual(await adm.inputValue('#as-valor'), '', 'sin asignaciones cargadas, el valor no viene con ningún número de ejemplo');
    igual(await altaAsig({ quien: 'Marta', sede: 'Sede Centro', ti: '08:00', tf: '14:00', valor: '' }), 'El valor tiene que ser mayor que cero.', 'y hay que escribirlo');
    igual(await altaAsig({ quien: 'Marta', sede: 'Sede Centro', ti: '08:00', tf: '14:00' }), 'Asignación agregada.', 'asignación de Marta en Sede Centro');
    contiene(await altaAsig({ quien: 'Marta', sede: 'Sede Centro', ti: '16:00', tf: '18:00' }), 'Ya tiene una asignación en Sede Centro', 'una sola asignación por sede');
    igual(await altaAsig({ quien: 'Lucía', sede: 'Sede Parque', ti: '08:00', tf: '12:00', mod: 'fijo', valor: '900000' }), 'Asignación agregada.', 'asignación fija de Lucía en Sede Parque');
    igual(await altaAsig({ quien: 'Ramón', sede: 'Depósito', ti: '08:00', tf: '12:00' }), 'Asignación agregada.', 'asignación de Ramón en el Depósito');
    igual(await altaAsig({ quien: 'Carla', sede: 'Sede Centro', ti: '08:00', tf: '09:00' }), 'Asignación agregada.', 'asignación de Carla en Sede Centro');
    igual(srv.M.jornadas.filter(j => j.f === '2026-11-27').length, 4, 'cada asignación genera su turno de hoy');
    igual([await adm.inputValue('#as-ti'), await adm.inputValue('#as-valor')], ['08:00', '7000'], 'después de cada alta el formulario vuelve a sus valores de partida, y propone el último valor hora cargado');
    const asigMarta = String(srv.M.asignaciones.find(a => a.persona_id === persona('Marta').id).id);
    await borrarAviso(adm);
    await adm.fill('#a-tf-' + asigMarta, '15:00');
    await adm.locator('#a-tf-' + asigMarta).blur();
    await listo(adm);
    igual([srv.M.asignaciones.find(a => String(a.id) === asigMarta).tf, turnoDe('Marta').tf], [900, 900], 'cambiar el horario de una asignación actualiza el turno de hoy que todavía no empezó');
    await borrarAviso(adm);
    await adm.fill('#a-valor-' + asigMarta, '0');
    await adm.locator('#a-valor-' + asigMarta).blur();
    igual(await aviso(adm), 'El valor tiene que ser mayor que cero.', 'las reglas de siempre siguen validando antes de guardar');
    igual(srv.M.asignaciones.find(a => String(a.id) === asigMarta).valor, 7000, 'y lo que no pasa la regla no llega al servidor');
    await cap(adm, '04-asignaciones', { fullPage: true });

    await adm.click('#adm-cronograma');
    await adm.click('#sg-' + centro);
    await adm.fill('#nf-ti', '08:00');
    await adm.fill('#nf-tf', '15:00');
    await adm.fill('#nf-dot', '2');
    igual(await pulsar(adm, '#btn-franja'), 'Franja contratada agregada.', 'horario contratado de Sede Centro');
    igual(await adm.locator('.g-dia.hoy .g-seg').allTextContents(), ['2/2', '1/2'], 'la grilla cuenta asignadas sobre contratadas: de 8 a 9 están las dos y después falta una');
    contiene(await txt(adm, '#sg-' + centro), '7 días con franjas sin cubrir', 'y resume la semana de la sede');
    await cap(adm, '05-cronograma', { fullPage: true });

    await adm.click('#adm-licencias');
    await adm.selectOption('#li-colab', String(persona('Carla').id));
    await adm.fill('#li-desde', '2026-12-01');
    await adm.fill('#li-hasta', '2026-12-05');
    contiene(await pulsar(adm, '#btn-licencia'), 'Ausencia cargada.', 'vacaciones de Carla');
    igual(srv.M.licencias.length, 1, 'la ausencia queda en el servidor');

    await adm.click('#adm-feriados');
    await adm.fill('#fe-f', '2026-12-24');
    await adm.fill('#fe-nombre', 'Asueto de Nochebuena');
    igual(await pulsar(adm, '#btn-feriado'), 'Fecha agregada al calendario.', 'agrega un asueto propio');
    await borrarAviso(adm);
    await adm.selectOption('#fe-tipo-2026-12-24', 'no_laborable');
    await listo(adm);
    igual(srv.M.feriados.find(x => x.f === '2026-12-24').tipo, 'no_laborable', 'y le cambia el tipo');
    igual(await pulsar(adm, '#fe-q-2026-12-24'), 'Fecha quitada del calendario.', 'lo quita');
    igual(srv.M.feriados.some(x => x.f === '2026-12-24'), false, 'y ya no está en el servidor');

    await adm.click('#adm-reglas');
    await borrarAviso(adm);
    await adm.fill('#p-topeHora', '5');
    await adm.locator('#p-topeHora').blur();
    igual(await aviso(adm), 'Tope actualizado. Supervisión ya tiene el aviso.', 'cambiar un tope avisa a supervisión');
    await listo(adm);
    igual([srv.M.config.p.topeHora, srv.M.avisos.length], [5, 1], 'y el tope y el aviso quedan guardados');
    contiene(srv.M.avisos[0].texto, 'de 10 a 5 h. Con las asignaciones actuales queda por encima: Marta Giménez.', 'el aviso nombra a quien queda por encima');

    /* ---------- Pantalla de la sede ---------- */
    await adm.click('#adm-sedes');
    igual(await adm.locator('#se-v-' + centro).textContent(), 'Vincular una pantalla', 'una sede con QR que cambia y sin pantalla ofrece vincular una');
    contiene(await adm.locator('.sede-ficha', { hasText: 'Pantallas de esta sede' }).first().textContent(), 'hasta que la vincules, en esta sede se ficha con ayuda de supervisión', 'y explica qué pasa mientras tanto');
    await pulsar(adm, '#se-v-' + centro);
    const vinculo = (await txt(adm, '#vinculo-codigo')).replace(/\D/g, '');
    igual(vinculo.length, 8, 'administración recibe un código de ocho números para vincular la pantalla');
    const pasosV = await adm.locator('.pasos-vinculo li').allTextContents();
    igual(pasosV.length, 4, 'con los pasos para vincularla');
    contiene(pasosV[0], 'abrí la cámara y apuntá a este QR', 'primero, leer el QR con el equipo de la sede');
    contiene(pasosV[1], '#pantalla', 'o abrir la dirección y escribir el código');
    await adm.waitForSelector('#vinculo-qr svg path');
    igual(await adm.getAttribute('#vinculo-qr', 'data-codigo'), vinculo, 'el QR lleva el mismo código');
    igual(await adm.locator('#se-v-' + centro).count(), 0, 'mientras el código vale, no ofrece pedir otro');
    await cap(adm, '06-vincular-pantalla', { fullPage: true });

    tablet = await abrir('pantalla', { viewport: { width: 1024, height: 768 } });
    await tablet.goto(srv.url + '#pantalla', { waitUntil: 'load' });
    await tablet.waitForSelector('form[data-form="pantalla-vincular"]');
    igual(await tablet.isVisible('.barra'), false, 'la pantalla de la sede no muestra la cabecera de la aplicación');
    await tablet.fill('#pv-codigo', '1234');
    await tablet.click('#btn-pantalla-vincular');
    await tablet.waitForFunction(() => document.querySelector('.acceso .error').textContent !== '');
    igual(await txt(tablet, '.acceso .error'), 'El código tiene 8 números.', 'pide el código completo');
    await tablet.fill('#pv-codigo', vinculo === '00000000' ? '00000001' : '00000000');
    await tablet.click('#btn-pantalla-vincular');
    await tablet.waitForFunction(() => /no es válido/.test(document.querySelector('.acceso .error').textContent));
    contiene(await txt(tablet, '.acceso .error'), 'Ese código no es válido o ya venció', 'rechaza un código que no es');
    await tablet.fill('#pv-codigo', vinculo.slice(0, 4) + ' ' + vinculo.slice(4));
    await tablet.fill('#pv-nombre', 'Recepción');
    await tablet.click('#btn-pantalla-vincular');
    await tablet.waitForSelector('#pan-qr svg');
    igual(await txt(tablet, '.pan-sede'), 'Sede Centro', 'vinculada, muestra el nombre de la sede');
    igual(await enPantalla(), srv.codigo(centro), 'y el código de seis números que el servidor espera en este momento');
    igual(await tablet.locator('#pan-qr svg path').count(), 1, 'con su QR');
    /* Estos cuatro códigos salieron de la función de la base (dem.totp): la base, el servidor de pruebas y la pantalla tienen que dar lo mismo. */
    const CASOS = [['000102030405060708090a0b0c0d0e0f10111213', 59413920, '559256'], ['ffeeddccbbaa99887766554433221100aabbccdd', 1, '897230'],
      ['3132333435363738393031323334353637383930', 4294967301, '852258'], ['00000000000000000000000000000000000000ff', 60000000, '678451']];
    igual(CASOS.map(c => srv.totp(Buffer.from(c[0], 'hex'), c[1])), CASOS.map(c => c[2]), 'el servidor de pruebas calcula los códigos igual que la base');
    igual(await tablet.evaluate(cs => Promise.all(cs.map(c => totp(new Uint8Array(c[0].match(/../g).map(h => parseInt(h, 16))), c[1]))), CASOS), CASOS.map(c => c[2]), 'y la pantalla de la sede también');
    igual(await txt(tablet, '#pan-hora'), '07:40', 'y la hora del servidor');
    await cap(tablet, '07-pantalla-de-sede');
    await tablet.reload({ waitUntil: 'load' });
    await tablet.waitForSelector('#pan-qr svg');
    igual(await enPantalla(), srv.codigo(centro), 'la pantalla sigue vinculada después de apagarla y prenderla');
    igual(srv.M.pantallas.length, 1, 'el código de vinculación se usó una sola vez');
    await adm.reload({ waitUntil: 'load' });
    await adm.waitForSelector('.titulo-pagina h1');
    await adm.click('#adm-sedes');
    contiene(await adm.locator('.sede-ficha', { hasText: 'Pantallas de esta sede' }).textContent(), 'Recepción En línea', 'administración ve la pantalla en línea');
    igual(await adm.locator('.pasos').count(), 0, 'con todo cargado, la lista de primeros pasos se va');

    /* ---------- Ingreso con DNI y clave propia ---------- */
    await aLas('07:45');
    const errorAcceso = page => txt(page, '.acceso .error');
    const marta = await abrir('Marta');
    await marta.goto(srv.url, { waitUntil: 'load' });
    await marta.waitForSelector('form[data-form="ingreso"]');
    igual(await txt(marta, '.acceso h1'), 'Ingresá a la plataforma', 'con la plataforma configurada, pide DNI y clave');
    igual(await sinDesborde(marta), true, 'el ingreso entra en un teléfono');
    await cap(marta, '08-ingreso');
    await ingresar(marta, '30111222', 'no-es-esta');
    igual(await errorAcceso(marta), 'El DNI o la clave no coinciden.', 'rechaza una clave equivocada');
    igual(await marta.inputValue('#in-dni'), '30111222', 'y conserva el DNI escrito');
    await ingresar(marta, '30.111.222', CLAVE_INICIAL);
    igual(await txt(marta, '.acceso h1'), 'Hola, Marta. Elegí tu clave', 'en el primer ingreso pide elegir una clave propia');
    igual(await marta.evaluate(() => fetch('/rest/v1/rpc/novedad', { method: 'POST', headers: { apikey: 'x', 'Content-Type': 'application/json', Authorization: 'Bearer ' + JSON.parse(localStorage.getItem('plataforma-sesion')).access_token }, body: JSON.stringify({ p: { tipo: 'otra', crit: 'baja', texto: 'x' } }) }).then(r => r.json()).then(j => j.code)), 'DEM03', 'y hasta que no la cambia, el servidor no la deja hacer nada más');
    await elegirClave(marta, CLAVE_INICIAL);
    igual(await errorAcceso(marta), 'Elegí una clave distinta de la inicial.', 'la clave nueva no puede ser la inicial');
    await elegirClave(marta, 'abc');
    igual(await errorAcceso(marta), 'La clave tiene que tener al menos 6 caracteres.', 'ni tener menos de seis caracteres');
    await marta.fill('#cl-nueva', 'marta-2026');
    await marta.fill('#cl-repetir', 'marta-2027');
    await marta.click('#btn-clave');
    await listo(marta);
    igual(await errorAcceso(marta), 'Las dos claves no coinciden.', 'y hay que repetirla igual');
    await elegirClave(marta, 'password123');
    igual(await errorAcceso(marta), 'Esa clave apareció en filtraciones de datos de otros sitios: no es segura. Elegí otra.', 'ni una clave que apareció en filtraciones de otros sitios');
    await cap(marta, '09-elegir-clave');
    await elegirClave(marta, 'marta-2026');
    await marta.waitForSelector('.cabecera-app h1');
    igual(await txt(marta, '.cabecera-app h1'), 'Hola, Marta', 'con su clave nueva, entra a su jornada');
    igual(await txt(marta, '.fecha-app'), 'Viernes 27 de noviembre, 07:45', 'con la fecha y la hora del servidor');
    contiene(await txt(marta, '#pantalla'), 'Tu turno es de 08:00 a 15:00.', 've su turno de hoy');
    contiene(await txt(marta, '#pantalla'), 'vas a leer el código de la pantalla de la sede', 'y cómo se ficha en su sede');
    igual(await marta.isVisible('#nav-roles'), false, 'una colaboradora no ve otras secciones');
    igual(await marta.locator('.guia').count(), 0, 'ni la guía de la demo');
    igual(await sinDesborde(marta), true, 'la jornada entra en un teléfono');
    await cap(marta, '10-mi-jornada');
    igual(await marta.evaluate(() => llamar('admin_clave_inicial', { p_clave: 'cualquiera1' }).then(r => r.error)), 'No tenés permiso para hacer esto.', 'el servidor le niega las funciones de administración');
    await marta.evaluate(() => { location.hash = '#administracion'; });
    igual(await marta.locator('.cabecera-app h1').count(), 1, 'y la dirección de Administración la deja en su jornada');

    /* ---------- Entrada con el código de la pantalla ---------- */
    await marta.click('#btn-entrada');
    await marta.waitForSelector('#fichaje-codigo');
    igual(await txt(marta, '.fichaje .sede'), 'Marcar entrada', 'abre el fichaje de entrada');
    igual(await sinDesborde(marta), true, 'el fichaje entra en un teléfono');
    await cap(marta, '11-fichaje-con-codigo');
    await marta.fill('#fichaje-codigo', '123');
    await marta.click('#btn-codigo');
    igual(await errorEn(marta, '.fichaje .error', 'Escribí'), 'Escribí los 6 números del código.', 'pide el código completo');
    await marta.fill('#fichaje-codigo', srv.codigo(centro) === '000000' ? '111111' : '000000');
    await marta.click('#btn-codigo');
    contiene(await errorEn(marta, '.fichaje .error', 'no coincide'), 'El código no coincide o ya venció', 'con un código que no es el de la pantalla, no ficha');
    igual(turnoDe('Marta').entrada, null, 'y el turno sigue sin entrada');
    await borrarAviso(marta);
    await marta.fill('#fichaje-codigo', await enPantalla());
    await marta.click('#btn-codigo');
    igual(await aviso(marta), 'Entrada registrada a las 07:45 en Sede Centro. No pudimos leer tu ubicación: activala en el teléfono para la próxima vez.', 'con el código de la pantalla registra la entrada con la hora del servidor, y avisa que no pudo leer la ubicación');
    contiene(await txt(marta, '#pantalla'), 'Llegaste a horario', 'y la jornada queda en curso');
    let m = srv.M.marcas[srv.M.marcas.length - 1];
    igual([m.via, m.geo, m.dispositivo], ['codigo', 'sin_dato', 'nuevo'], 'el servidor guarda la marca con su respaldo: por código, sin ubicación y desde un teléfono nuevo');
    await tablet.waitForSelector('#pan-ok', { timeout: 9000 });
    igual(await txt(tablet, '#pan-ok'), 'Entrada registrada, 07:45', 'la pantalla de la sede confirma a la vista la entrada, sin nombres');
    await cap(tablet, '07c-pantalla-confirma');
    await marta.context().grantPermissions(['geolocation']);
    await marta.context().setGeolocation(CENTRO);
    await marta.reload({ waitUntil: 'load' });
    await marta.waitForSelector('#btn-abrir-cierre');
    contiene(await txt(marta, '#pantalla'), 'Llevás', 'al volver a abrir la aplicación sigue adentro, con su jornada en curso');
    await marta.click('#tab-novedades');
    await marta.fill('#nov-texto', 'Falta lavandina en el depósito del primer piso.');
    /* Fotos como las de un teléfono: la aplicación las achica antes de mandarlas. */
    const imagen = (ancho, alto) => marta.evaluate(m => {
      const c = document.createElement('canvas');
      c.width = m[0]; c.height = m[1];
      const x = c.getContext('2d');
      x.fillStyle = '#2b6'; x.fillRect(0, 0, m[0], m[1]);
      for (let i = 0; i < 300; i++) { x.fillStyle = 'hsl(' + (i * 37 % 360) + ',60%,45%)'; x.fillRect((i * 97) % m[0], (i * 53) % m[1], 50, 30); }
      return c.toDataURL('image/png').split(',')[1];
    }, [ancho, alto]).then(b => Buffer.from(b, 'base64'));
    await marta.setInputFiles('#nov-foto', { name: 'rotura.png', mimeType: 'image/png', buffer: await imagen(2400, 1600) });
    await marta.waitForSelector('.miniaturas img');
    igual([await marta.locator('.miniaturas img').count(), await txt(marta, '#nov-foto-boton')], [1, 'Sumar otra foto'], 'suma una foto a la novedad y puede sumar otra');
    const tres = await Promise.all([[800, 600], [640, 480], [320, 240]].map(async (m, i) => ({ name: 'foto-' + i + '.png', mimeType: 'image/png', buffer: await imagen(m[0], m[1]) })));
    await marta.setInputFiles('#nov-foto', tres);
    await cuando(marta, () => document.querySelectorAll('.miniaturas img').length === 3 && !/Preparando/.test(document.querySelector('.fotos-nov').textContent));
    igual([await marta.locator('.miniaturas img').count(), await marta.locator('#nov-foto').count()], [3, 0], 'hasta 3 fotos por novedad: de las que eligió, entran las que caben');
    await cap(marta, '08b-novedad-con-fotos');
    await marta.click('#nov-foto-quitar-2');
    igual(await marta.locator('.miniaturas img').count(), 2, 'puede quitar una antes de mandar');
    igual(await pulsar(marta, '#btn-nov'), 'Novedad enviada con las 2 fotos. Gracias por avisar.', 'carga una novedad con sus fotos');
    const fotosNov = srv.M.novedadFotos.filter(f => f.novedad_id === srv.M.novedades[0].id);
    igual([srv.M.novedades.length, srv.M.novedades[0].sede_id, srv.M.novedades[0].foto, fotosNov.length], [1, Number(centro), '2', 2], 'que llega al servidor con su sede y sus fotos');
    igual(fotosNov.map(f => [f.datos[0], f.datos[1], medidasJpeg(f.datos), f.datos.length < 450000]), [[0xff, 0xd8, [1280, 853], true], [0xff, 0xd8, [800, 600], true]],
      'cada foto llega como JPEG, achicada a 1280 px de lado si era más grande');
    igual(await marta.locator('.miniaturas img').count(), 0, 'y el formulario queda listo para la próxima');
    const novConFotos = String(srv.M.novedades[0].id);
    igual(await txt(marta, '#nov-ver-' + novConFotos), 'Ver las 2 fotos', 'en sus novedades figura que tiene fotos');
    await marta.click('#nov-ver-' + novConFotos);
    await cuando(marta, () => { const i = document.querySelectorAll('.lista-nov .fotos-novedad img'); return i.length === 2 && Array.from(i).every(x => x.complete && x.naturalWidth > 0); });
    igual(await txt(marta, '#nov-ocultar-' + novConFotos), 'Ocultar las fotos', 'y las puede volver a ver');
    await marta.click('#nov-ocultar-' + novConFotos);
    igual(await marta.evaluate(() => Promise.all([
      llamar('novedad', { p: { tipo: 'otra', crit: 'baja', texto: 'x', fotos: ['a', 'b', 'c', 'd'] } }),
      llamar('novedad', { p: { tipo: 'otra', crit: 'baja', texto: 'x', fotos: [btoa('GIF89a' + 'x'.repeat(200))] } })
    ]).then(rs => rs.map(r => r.error))), ['Podés mandar hasta 3 fotos por novedad.', 'No pudimos leer una de las fotos. Sacala de nuevo.'], 'el servidor acepta hasta 3 fotos, y solo JPEG');
    igual(srv.M.novedades.length, 1, 'y si una no sirve, no guarda la novedad');

    /* ---------- Otro en el mismo teléfono, leyendo el QR con la cámara ---------- */
    await aLas('07:48');
    await pulsar(marta, '#btn-salir');
    await marta.waitForSelector('form[data-form="ingreso"]');
    igual(await marta.evaluate(() => localStorage.getItem('plataforma-sesion')), null, 'al salir, la sesión se borra del teléfono');
    await marta.context().addInitScript(() => {
      window.BarcodeDetector = class {
        static getSupportedFormats() { return Promise.resolve(['qr_code']); }
        detect() { return Promise.resolve(window.__qr ? [{ rawValue: window.__qr }] : []); }
      };
      navigator.mediaDevices.getUserMedia = async () => {
        const c = document.createElement('canvas');
        c.width = 320; c.height = 320;
        const x = c.getContext('2d');
        let n = 0;
        setInterval(() => { x.fillStyle = n++ % 2 ? '#223' : '#334'; x.fillRect(0, 0, 320, 320); }, 100);
        return c.captureStream(10);
      };
    });
    await marta.reload({ waitUntil: 'load' });
    await marta.waitForSelector('form[data-form="ingreso"]');
    await ingresar(marta, '35666777', CLAVE_INICIAL);
    await elegirClave(marta, 'carla-2026');
    await marta.waitForSelector('.cabecera-app h1');
    igual(await txt(marta, '.cabecera-app h1'), 'Hola, Carla', 'Carla entra desde el teléfono de Marta');
    await marta.click('#btn-entrada');
    await marta.waitForSelector('#fichaje-video');
    igual([await marta.locator('#fichaje-codigo').count(), await txt(marta, '#btn-fichaje-manual')], [0, 'Escribir el código'], 'con cámara, abre el lector de QR y deja escribir el código como alternativa');
    await cap(marta, '12-fichaje-con-camara');
    await marta.evaluate(() => { window.__qr = 'https://ejemplo.com.ar/promo'; });
    igual(await errorEn(marta, '.fichaje .error', 'QR'), 'Ese QR no es de la plataforma. Buscá el de la sede.', 'un QR cualquiera no sirve');
    await marta.evaluate(u => { window.__qr = u; }, srv.url + '#q=' + parque + '.' + sedeDe('Sede Parque').codigo_fijo);
    igual(await errorEn(marta, '.fichaje .error', 'otra sede'), 'Ese QR es de otra sede. Tu turno es en Sede Centro.', 'ni el de otra sede');
    await borrarAviso(marta);
    await marta.evaluate(u => { window.__qr = u; }, srv.url + '#q=' + centro + '.' + (await enPantalla()));
    igual(await aviso(marta), 'Entrada registrada a las 07:48 en Sede Centro. Este teléfono también lo usa otra persona para fichar: queda avisado a supervisión.', 'el QR de la pantalla registra la entrada y avisa que el teléfono es compartido');
    m = srv.M.marcas[srv.M.marcas.length - 1];
    igual([m.via, m.geo, m.distancia_m < 5, m.dispositivo, m.comparte_con], ['qr', 'ok', true, 'compartido', persona('Marta').id], 'el servidor anota la ubicación, dentro de la sede, y con quién se comparte el teléfono');
    igual(await marta.evaluate(() => !!cam.stream), false, 'y la cámara queda apagada');
    igual(await marta.evaluate(() => typeof jsQR), 'undefined', 'con el lector de QR del navegador no hace falta bajar el propio');
    await pulsar(marta, '#btn-salir');
    await marta.waitForSelector('form[data-form="ingreso"]');

    /* ---------- QR impreso, leído con la cámara del teléfono, lejos de la sede ---------- */
    await aLas('07:52');
    const lucia = await abrir('Lucía', { geolocation: LEJOS, permissions: ['geolocation'] });
    await lucia.goto(srv.url, { waitUntil: 'load' });
    await lucia.waitForSelector('form[data-form="ingreso"]');
    await ingresar(lucia, '31222333', CLAVE_INICIAL);
    await elegirClave(lucia, 'lucia-2026');
    await lucia.waitForSelector('.cabecera-app h1');
    contiene(await txt(lucia, '#pantalla'), 'vas a leer el QR que está pegado en la sede', 'en una sede con QR impreso, lo explica');
    igual(await lucia.evaluate(id => llamar('novedad_fotos', { p_novedad: Number(id) }).then(r => [r.ok, r.error]), novConFotos), [false, 'No encontramos esa novedad.'], 'las fotos de una novedad no las ve otro colaborador');
    igual(await lucia.locator('.turnos-hoy li').count(), 0, 'con un solo turno no hace falta la lista de turnos');
    await lucia.click('#btn-entrada');
    await cuando(lucia, () => /Abrí la cámara de tu teléfono/.test(document.querySelector('.fichaje').textContent));
    igual(await lucia.locator('#fichaje-codigo').count(), 0, 'sin lector propio, manda a leer el QR con la cámara del teléfono');
    await lucia.evaluate(h => { location.hash = h; }, '#q=' + centro + '.' + sedeDe('Sede Centro').codigo_fijo);
    igual(await errorEn(lucia, '.fichaje .error', 'otra sede'), 'Ese QR es de otra sede. Tu turno es en Sede Parque.', 'el enlace del QR de otra sede no sirve');
    await borrarAviso(lucia);
    await lucia.evaluate(h => { location.hash = h; }, '#q=' + parque + '.' + sedeDe('Sede Parque').codigo_fijo);
    igual(await aviso(lucia), 'Entrada registrada a las 07:52 en Sede Parque. Tu ubicación figura lejos de la sede: tu supervisor lo va a revisar.', 'el enlace del QR de su sede registra la entrada y avisa que figura lejos');
    igual(await lucia.evaluate(() => location.hash), '#colaborador', 'y el código no queda en la dirección');
    m = srv.M.marcas[srv.M.marcas.length - 1];
    igual([m.via, m.geo, Math.round(m.distancia_m / 100) / 10], ['impreso', 'lejos', 6.7], 'el servidor guarda a qué distancia de la sede se hizo');

    /* ---------- Lector de QR propio: iPhone y navegadores sin lector ---------- */
    /* Una cámara de mentira que filma un QR de verdad: lo lee jsQR, que la aplicación baja recién al abrir la cámara. */
    const iphone = await abrir('iPhone');
    await iphone.goto(srv.url, { waitUntil: 'load' });
    await iphone.waitForSelector('form[data-form="ingreso"]');
    const enlaceLeido = srv.url + '#q=' + parque + '.' + sedeDe('Sede Parque').codigo_fijo;
    igual(await iphone.evaluate(async texto => {
      const antes = typeof jsQR;
      await cargarQR();
      const q = qrcode(0, 'M');
      q.addData(texto);
      q.make();
      const n = q.getModuleCount(), px = 7, borde = 4, lado = (n + borde * 2) * px, c = document.createElement('canvas');
      c.width = lado; c.height = lado;
      const x = c.getContext('2d');
      const pintar = () => {
        x.fillStyle = '#fff'; x.fillRect(0, 0, lado, lado); x.fillStyle = '#000';
        for (let f = 0; f < n; f++) for (let k = 0; k < n; k++) if (q.isDark(f, k)) x.fillRect((k + borde) * px, (f + borde) * px, px, px);
      };
      pintar();
      const repintar = setInterval(pintar, 100);
      delete window.BarcodeDetector;
      navigator.mediaDevices.getUserMedia = async () => c.captureStream(10);
      window.alLeerQR = t => { window.__leido = t; };
      const v = document.createElement('video');
      v.id = 'fichaje-video'; v.muted = true; v.playsInline = true;
      document.body.appendChild(v);
      const abierta = await abrirCamara();
      engancharVideo();
      for (let i = 0; i < 60 && !window.__leido; i++) await new Promise(r => setTimeout(r, 100));
      const r = [antes, abierta, typeof jsQR, window.__leido || null];
      cerrarCamara();
      clearInterval(repintar);
      v.remove();
      return r;
    }, enlaceLeido), ['undefined', true, 'function', enlaceLeido], 'donde el navegador no trae lector de QR (iPhone), la aplicación baja el suyo y lee el QR con la cámara');
    await iphone.context().close();

    /* ---------- Sede que verifica solo con la ubicación ---------- */
    await aLas('07:55');
    const ramon = await abrir('Ramón');
    await ramon.goto(srv.url, { waitUntil: 'load' });
    await ramon.waitForSelector('form[data-form="ingreso"]');
    await ingresar(ramon, '33444555', CLAVE_INICIAL);
    await elegirClave(ramon, 'ramon-2026');
    await ramon.waitForSelector('.cabecera-app h1');
    contiene(await txt(ramon, '#pantalla'), 'usa la ubicación de tu teléfono', 'en una sede sin código, explica que usa la ubicación');
    await ramon.click('#btn-entrada');
    contiene(await errorEn(ramon, '.fichaje .error', 'ubicación'), 'necesitamos tu ubicación', 'sin permiso de ubicación, no ficha');
    await ramon.context().grantPermissions(['geolocation']);
    await ramon.context().setGeolocation(LEJOS);
    await ramon.click('#btn-fichaje-reintentar');
    igual(await errorEn(ramon, '.fichaje .error', 'figura a'), 'Tu teléfono figura a 4,4 km de la sede. Si estás ahí, pedile el fichaje asistido a tu supervisor.', 'lejos de la sede, tampoco');
    igual(turnoDe('Ramón').entrada, null, 'y el turno sigue sin entrada');
    await cap(ramon, '13-fichaje-por-ubicacion');
    await ramon.context().setGeolocation(DEPOSITO);
    await borrarAviso(ramon);
    await ramon.click('#btn-fichaje-reintentar');
    igual(await aviso(ramon), 'Entrada registrada a las 07:55 en Depósito.', 'en la sede, ficha con un toque');
    igual(turnoDe('Ramón').metodo_in, 'ubicacion', 'y queda anotado que fue por ubicación');

    /* ---------- Supervisión ---------- */
    await aLas('08:20');
    await adm.click('#adm-personal');
    igual(await altaAsig({ quien: 'Lucía', sede: 'Sede Centro', ti: '13:00', tf: '17:00' }), 'Asignación agregada. Supera el tope diario: supervisión ya tiene el aviso.', 'segunda asignación de Lucía, en otra sede: con las dos pasa el tope y lo avisa');
    const diego = await abrir('supervisor', { viewport: { width: 1280, height: 900 } });
    await diego.goto(srv.url, { waitUntil: 'load' });
    await diego.waitForSelector('form[data-form="ingreso"]');
    await ingresar(diego, '28999111', CLAVE_INICIAL);
    await elegirClave(diego, 'diego-2026');
    await diego.waitForSelector('.titulo-pagina h1');
    igual(await txt(diego, '.titulo-pagina h1'), 'Supervisión', 'el supervisor entra directo a Supervisión');
    igual(await diego.isVisible('#nav-roles'), false, 'sin acceso a Administración');
    igual(await diego.evaluate(() => llamar('admin_sede_codigo', { p_sede: 1 }).then(r => r.error)), 'No tenés permiso para hacer esto.', 'y el servidor se lo niega aunque lo pida');
    igual(await diego.evaluate(() => S.asigs.every(a => a.valor === 0) && S.colabs.every(c => !('dni' in c))), true, 'tampoco recibe valores de pago ni DNI');
    /* Cada parte de la vista de supervisión, por su lugar: lo urgente, el equipo de hoy y lo que se pliega. */
    const LUGAR = { 'Avisos de administración': '#pl-avisos', 'Fichajes para revisar': '#urgente', 'Equipo de hoy': '#equipo-hoy', 'Últimas resoluciones': '#pl-resoluciones',
      'Inasistencias sin justificar': '#pl-inasistencias', 'Tablero de noviembre': '#pl-tablero' };
    const seccion = (page, titulo) => page.locator(LUGAR[titulo]);
    igual((await diego.locator('.indicadores b').allTextContents()).join(' '), '0 4 0 1', 'indicadores: nadie para resolver, cuatro trabajando, ninguna demora y una novedad');
    igual(await seccion(diego, 'Avisos de administración').locator('.renglon').count(), 2, 've los avisos de administración: el cambio de tope y la asignación que lo supera');
    contiene(await seccion(diego, 'Avisos de administración').locator('.renglon').first().textContent(), 'Lucía Paredes suma 8 h de lunes a viernes, por encima del tope de 5 h', 'con el detalle de cada uno');
    await pulsar(diego, seccion(diego, 'Avisos de administración').locator('button').first());
    await pulsar(diego, seccion(diego, 'Avisos de administración').locator('button').first());
    igual(await seccion(diego, 'Avisos de administración').count(), 0, 'y los marca como vistos');
    const revisar = () => diego.locator('#urgente .marca-revisar');
    igual(await revisar().count(), 2, 'dos fichajes para revisar');
    igual(await diego.locator('#urgente .urg-sede h3').allTextContents(), ['Sede Centro', 'Sede Parque'], 'arriba de todo, lo urgente de cada sede');
    contiene(await diego.locator('#urgente .urg-sede', { hasText: 'Sede Centro' }).textContent(), 'Carla SosaFichaje para revisar. Entrada del viernes 27 de noviembre a las 07:48: desde el teléfono de Marta Giménez.', 'el de Carla, por el teléfono compartido');
    contiene(await diego.locator('#urgente .urg-sede', { hasText: 'Sede Parque' }).textContent(), 'Lucía ParedesFichaje para revisar. Entrada del viernes 27 de noviembre a las 07:52: a 6,7 km de la sede.', 'y el de Lucía, por la distancia');
    await cap(diego, '14-supervision', { fullPage: true });
    await pulsar(diego, revisar().filter({ hasText: 'Lucía Paredes' }).locator('button', { hasText: 'Dar por bueno' }));
    igual(await revisar().count(), 1, 'da por bueno el de Lucía');
    igual(turnoDe('Lucía').entrada != null, true, 'y su entrada queda como estaba');
    await revisar().locator('button', { hasText: 'Anular fichaje' }).click();
    igual(await revisar().locator('button').allTextContents(), ['Sí, anular', 'No'], 'anular pide confirmación');
    igual(await pulsar(diego, revisar().locator('button', { hasText: 'Sí, anular' })), 'Fichaje anulado. El turno vuelve a esperar esa marca.', 'anula el de Carla');
    igual([turnoDe('Carla').entrada, turnoDe('Carla').cerrada, await revisar().count()], [null, false, 0], 'el turno de Carla vuelve a estar sin entrada');
    contiene(await txt(diego, '#urgente'), 'Sede CentroCarla SosaTurno de 08:00 a 09:00. Sin ingresar, 20 min de demora.Fichar entrada', 'y pasa a lo urgente de su sede, con demora');
    const equipo = (n, sede) => (sede ? diego.locator('#equipo-hoy details', { has: diego.locator('summary h3', { hasText: sede }) }) : diego.locator('#equipo-hoy')).locator('.renglon', { hasText: n });
    igual(await diego.locator('#equipo-hoy .renglon').count(), 5, 'el equipo de hoy tiene cinco turnos');
    igual(await diego.locator('#equipo-hoy summary').allTextContents(), ['Depósito1 trabajando', 'Sede Centro1 trabajando, 1 sin ingresar, 1 por venir', 'Sede Parque1 trabajando'], 'por sede, con un resumen de cada una');
    contiene(await equipo('Carla Sosa').textContent(), 'Sin ingresar, 20 min de demora', 'el de Carla figura con demora');
    contiene(await equipo('Marta Giménez').textContent(), '07:45, sin ubicación', 'la entrada de Marta, hecha sin ubicación, lo dice en la tabla');
    contiene(await equipo('Lucía Paredes', 'Sede Parque').textContent(), '07:52, lejos de la sede', 'y la de Lucía, que fue lejos de la sede');
    contiene(await seccion(diego, 'Últimas resoluciones').textContent(), 'Carla Sosa, vie 27 en Sede Centro: fichaje de entrada anulado por supervisión', 'y la anulación queda registrada');
    igual(await seccion(diego, 'Últimas resoluciones').locator('button').count(), 0, 'sin botón para deshacer: una anulación no vuelve atrás');
    igual((await diego.locator('.indicadores b').allTextContents()).join(' '), '0 3 1 1', 'los indicadores siguen el cambio: tres trabajando y una demora');
    await diego.locator('button.t-luz').nth(2).click();
    contiene(await txt(diego, '#detalle-jornada'), 'Lucía Paredes, viernes 27 de noviembre. En curso. Turno de 08:00 a 12:00 en Sede Parque. Entrada 07:52 (QR impreso, ubicación a 6,7 km de la sede, fuera del radio).', 'el detalle de un turno muestra cómo se fichó y con qué respaldo');
    igual(await sinDesborde(diego), true, 'supervisión no desborda');

    /* ---------- Salida con el QR, leído antes de abrir la aplicación ---------- */
    await aLas('12:03');
    await lucia.context().setGeolocation(PARQUE);
    await lucia.goto('about:blank');
    await lucia.goto(srv.url + '#q=' + parque + '.' + sedeDe('Sede Parque').codigo_fijo, { waitUntil: 'load' });
    await lucia.waitForSelector('form[data-form="cierre"]');
    igual(await aviso(lucia), 'QR leído. Confirmá tus horas para cerrar la jornada.', 'al leer el QR con la jornada en curso, abre el cierre');
    contiene(await txt(lucia, 'form[data-form="cierre"]'), 'Confirmo que trabajé de 07:52 a 12:03', 'con sus horas para confirmar');
    await lucia.click('#btn-cerrar');
    igual(await errorEn(lucia, 'form[data-form="cierre"] .error', 'Confirmá'), 'Confirmá tus horas antes de cerrar.', 'sin confirmar no cierra');
    await lucia.check('#cierre-ok');
    await lucia.click('#btn-cerrar');
    await lucia.waitForSelector('.cierre-ok');
    igual(await txt(lucia, '.cierre-ok h2'), 'Muy bien, Lucía', 'cierra el turno con el QR que ya había leído');
    contiene(await txt(lucia, '.mensaje'), 'Turno en Sede Parque cerrado y a horario. Tu próximo turno de hoy empieza a las 13:00 en Sede Centro.', 'y le anuncia el turno de la tarde');
    igual([turnoDe('Lucía').metodo_out, turnoDe('Lucía').conf, srv.M.marcas[srv.M.marcas.length - 1].geo], ['impreso', true, 'ok'], 'el servidor guarda la salida, la confirmación y la ubicación');
    await lucia.waitForTimeout(1100);
    await cap(lucia, '15-cierre-de-turno');
    await lucia.click('#btn-proximo');
    igual(await lucia.locator('.turnos-hoy li').count(), 2, 'ahora ve sus dos turnos de hoy');

    /* ---------- Inasistencia, fichaje asistido y sesión que se renueva ---------- */
    await aLas('13:05');
    await diego.reload({ waitUntil: 'load' });
    await diego.waitForSelector('.titulo-pagina h1');
    const inas = () => seccion(diego, 'Inasistencias sin justificar').locator('.renglon');
    igual(await inas().count(), 1, 'el turno de Carla, que terminó sin entrada, pasa a inasistencias');
    contiene(await inas().textContent(), 'Carla Sosa', 'con su nombre');
    /* Si el teléfono no anduvo, supervisión carga las horas a mano, y lo puede deshacer */
    await inas().locator('button', { hasText: 'Trabajó: cargar horas' }).click();
    const horas = diego.locator('form[data-form="horas"]');
    igual([await horas.locator('input[id^="hr-in-"]').inputValue(), await horas.locator('input[id^="hr-out-"]').inputValue(), await horas.locator('select').inputValue()], ['08:00', '09:00', 'telefono'],
      'propone el horario del turno y el motivo más común');
    await horas.locator('input[id^="hr-in-"]').fill('08:10');
    await horas.locator('input[id^="hr-out-"]').fill('07:50');
    await horas.locator('button[type="submit"]').click();
    igual(await errorEn(diego, 'form[data-form="horas"] .error', 'posterior'), 'La salida tiene que ser posterior a la entrada de las 08:10.', 'revisa las horas antes de mandarlas');
    await horas.locator('input[id^="hr-out-"]').fill('09:00');
    contiene(await pulsar(diego, horas.locator('button[type="submit"]')), 'Carla Sosa, vie 27 en Sede Centro: horas cargadas a mano, de 08:10 a 09:00 (no le anduvo el teléfono).', 'carga las horas del turno');
    igual([turnoDe('Carla').metodo_in, turnoDe('Carla').metodo_out, turnoDe('Carla').cerrada, await inas().count()], ['supervisor', 'supervisor', true, 0], 'el servidor las guarda como cargadas por supervisión y deja de ser inasistencia');
    igual(srv.M.marcas.filter(m => m.jornada_id === turnoDe('Carla').id && m.via === 'supervisor' && !m.anulada).map(m => [m.tipo, m.autor_id === persona('Diego').id]), [['entrada', true], ['salida', true]], 'con quién las cargó');
    igual(await pulsar(diego, seccion(diego, 'Últimas resoluciones').locator('.renglon', { hasText: 'cargadas a mano' }).locator('button')), 'Resolución deshecha.', 'la carga se puede deshacer');
    igual([turnoDe('Carla').entrada, turnoDe('Carla').cerrada, await inas().count(), srv.M.marcas.filter(m => m.jornada_id === turnoDe('Carla').id && m.via === 'supervisor' && !m.anulada).length], [null, true, 1, 0], 'y el turno vuelve a ser inasistencia');
    contiene(await pulsar(diego, inas().locator('button', { hasText: 'Justificar' })), 'Carla Sosa, vie 27 en Sede Centro: inasistencia justificada, ausencia con aviso.', 'la justifica');
    igual(turnoDe('Carla').justif, 'aviso', 'y queda justificada en el servidor');
    srv.vencerLlaves();
    const antes = srv.M.pedidos.length;
    contiene(await pulsar(diego, equipo('Lucía Paredes', 'Sede Centro').locator('button')), 'Lucía Paredes en Sede Centro: entrada asistida a las 13:05.', 'ficha la entrada de Lucía en su segunda sede, con la sesión vencida');
    igual(srv.M.pedidos.slice(antes).some(x => /refresh_token/.test(x)), true, 'la aplicación renueva la sesión sola, sin pedir la clave');
    /* La renovación llegó al servidor pero la respuesta se perdió (la señal se cortó en ese momento): el teléfono vuelve a
       usar la llave anterior y, como en Supabase, recibe la vigente en lugar de quedar afuera. */
    const vieja = await diego.evaluate(() => sesion.refresh_token);
    const perdida = await (await fetch(srv.url + 'auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: 'prueba', 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: vieja }) })).json();
    srv.vencerLlaves();
    await diego.evaluate(() => refrescar(true));
    igual([await diego.isVisible('form[data-form="ingreso"]'), await diego.evaluate(() => sesion && sesion.refresh_token)], [false, perdida.refresh_token],
      'si la respuesta de una renovación se perdió en el camino, la sesión sigue abierta');
    igual(srv.M.jornadas.find(j => j.persona_id === persona('Lucía').id && j.sede_id === Number(centro)).metodo_in, 'supervisor', 'y la entrada queda como asistida');

    /* ---------- Tiempo de más, desde otro teléfono ---------- */
    await aLas('15:40');
    const marta2 = await abrir('Marta, otro teléfono', { geolocation: CENTRO, permissions: ['geolocation'] });
    await marta2.goto(srv.url, { waitUntil: 'load' });
    await marta2.waitForSelector('form[data-form="ingreso"]');
    await ingresar(marta2, '30111222', 'marta-2026');
    await marta2.waitForSelector('#btn-abrir-cierre');
    contiene(await txt(marta2, '#pantalla'), 'Tu turno terminó a las 15:00. Cuando termines, cerrá la jornada.', 'pasada la hora, invita a cerrar');
    await marta2.click('#btn-abrir-cierre');
    contiene(await txt(marta2, 'form[data-form="cierre"]'), 'Registramos 40 min de más. ¿Qué pasó?', 'el cierre pregunta por el tiempo de más');
    await marta2.click('#btn-cerrar');
    igual(await errorEn(marta2, 'form[data-form="cierre"] .error', 'Elegí'), 'Elegí qué pasó con el tiempo de más.', 'y no cierra sin la respuesta');
    await marta2.check('#que-extra');
    await marta2.fill('#cierre-texto', 'Terminé de encerar el hall.');
    await marta2.click('#btn-cerrar');
    await marta2.waitForSelector('#fichaje-codigo');
    igual(await txt(marta2, '.fichaje .sede'), 'Marcar salida', 'pide el código de la sede para la salida');
    await borrarAviso(marta2);
    await marta2.fill('#fichaje-codigo', await enPantalla());
    await marta2.click('#btn-codigo');
    await marta2.waitForSelector('.cierre-ok');
    igual(await txt(marta2, '.cierre-ok h2'), 'Gracias, Marta', 'cierra y agradece');
    contiene(await txt(marta2, '.mensaje'), 'Tu supervisor va a revisar el tiempo de hoy', 'avisando que el tiempo de más pasa a revisión');
    igual(await aviso(marta2), 'No es tu teléfono habitual: queda avisado a supervisión.', 'y que fichó desde otro teléfono');
    igual([turnoDe('Marta').metodo_out, turnoDe('Marta').decl.tipo, turnoDe('Marta').decl.texto, turnoDe('Marta').conf], ['codigo', 'extra', 'Terminé de encerar el hall.', false], 'el servidor guarda lo que declaró');
    await marta2.click('#tab-jornadas');
    contiene(await txt(marta2, '.lista-jornadas'), 'En revisión: 40 min de más', 'en Mis jornadas el turno figura en revisión');
    igual(await marta2.$$eval('.lista-jornadas .sede-mini', l => [...new Set(l.map(e => e.textContent))]), ['Sede Centro'], 'y cada turno dice su sede, aunque trabaje en una sola');

    /* ---------- Ya me fui de la sede ---------- */
    await aLas('17:10');
    await lucia.reload({ waitUntil: 'load' });
    await lucia.waitForSelector('#btn-abrir-cierre');
    contiene(await txt(lucia, '#pantalla'), 'Tu supervisor registró tu entrada a las 13:05.', 'Lucía ve que su entrada de la tarde la registró el supervisor');
    await lucia.click('#btn-abrir-cierre');
    await lucia.check('#cierre-ok');
    await lucia.click('#btn-cerrar');
    await lucia.waitForSelector('#btn-ya-me-fui');
    await lucia.click('#btn-ya-me-fui');
    igual(await lucia.inputValue('#ymf-hora'), '17:00', 'si ya se fue, propone la hora en que terminaba el turno');
    igual(await sinDesborde(lucia), true, 'el aviso de salida entra en un teléfono');
    await lucia.fill('#ymf-hora', '12:30');
    await lucia.click('#btn-ymf');
    igual(await errorEn(lucia, 'form[data-form="ya-me-fui"] .error', 'La hora'), 'La hora tiene que estar entre tu entrada de las 13:05 y ahora.', 'la hora avisada tiene que caer dentro del turno');
    await lucia.fill('#ymf-hora', '17:00');
    igual(await pulsar(lucia, '#btn-ymf'), 'Enviado. Tu supervisor va a validar la hora de salida.', 'avisa la hora y cierra sin código');
    await lucia.waitForSelector('.cierre-ok');
    igual(await txt(lucia, '.cierre-ok h2'), 'Gracias, Lucía', 'con su mensaje de cierre');
    const tardeLucia = srv.M.jornadas.find(j => j.persona_id === persona('Lucía').id && j.sede_id === Number(centro));
    igual([tardeLucia.cerrada, tardeLucia.salida, tardeLucia.metodo_out, tardeLucia.decl.hora], [true, null, 'declarada', 1020], 'el servidor no inventa una salida: guarda la hora avisada para que la valide supervisión');

    /* ---------- Control excedente ---------- */
    await diego.reload({ waitUntil: 'load' });
    await diego.waitForSelector('.titulo-pagina h1');
    const caso = n => diego.locator('.caso', { hasText: n });
    igual(await diego.locator('.caso').count(), 2, 'dos turnos para resolver');
    contiene(await caso('Marta Giménez').textContent(), 'Se quedó trabajando. Terminé de encerar el hall.', 'el de Marta, con lo que declaró');
    igual(await caso('Marta Giménez').locator('input[type="radio"]:checked').getAttribute('value'), 'extra', 'propone hora extra');
    contiene(await pulsar(diego, caso('Marta Giménez').locator('button[type="submit"]')), 'Resuelto. Marta Giménez, vie 27 en Sede Centro: hora extra verificada, 40 min.', 'la verifica');
    igual([turnoDe('Marta').rev, turnoDe('Marta').salida_val], ['extra', 940], 'y queda validada en el servidor');
    igual(await pulsar(diego, seccion(diego, 'Últimas resoluciones').locator('.renglon', { hasText: 'hora extra verificada' }).locator('button')), 'Resolución deshecha.', 'la deshace');
    igual([turnoDe('Marta').rev, await diego.locator('.caso').count()], [null, 2], 'y el turno vuelve a esperar');
    await caso('Marta Giménez').locator('input[type="time"]').fill('14:30');
    await caso('Marta Giménez').locator('button[type="submit"]').click();
    contiene(await errorEn(diego, 'form[data-form="resolver"][data-j="' + turnoDe('Marta').id + '"] .error', 'posterior'), 'Para hora extra, la salida validada tiene que ser posterior a las 15:00.', 'valida la hora antes de mandarla');
    await caso('Marta Giménez').locator('input[type="time"]').fill('15:40');
    await pulsar(diego, caso('Marta Giménez').locator('button[type="submit"]'));
    contiene(await caso('Lucía Paredes').textContent(), 'Se olvidó de marcar la salida. Dice que terminó a las 17:00.', 'el de Lucía, con la hora que avisó');
    igual(await caso('Lucía Paredes').locator('input[type="time"]').inputValue(), '17:00', 'que es la que se propone validar');
    contiene(await pulsar(diego, caso('Lucía Paredes').locator('button[type="submit"]')), 'olvido de salida, validada a las 17:00', 'la valida');
    igual(await diego.locator('.caso').count(), 0, 'no queda nada para resolver');
    contiene(await revisar().textContent(), 'Marta Giménez', 'queda para revisar el fichaje de Marta desde otro teléfono');
    contiene(await revisar().textContent(), 'desde un teléfono que no es el suyo', 'con su motivo');
    const nov = String(srv.M.novedades[0].id);
    igual(await txt(diego, '#nov-ver-' + nov), 'Ver las 2 fotos', 'supervisión ve que la novedad de Marta trae fotos');
    await diego.click('#nov-ver-' + nov);
    await cuando(diego, () => { const i = document.querySelectorAll('#pl-novedades .fotos-novedad img'); return i.length === 2 && Array.from(i).every(x => x.complete && x.naturalWidth > 0); });
    igual(await diego.evaluate(() => Array.from(document.querySelectorAll('#pl-novedades .fotos-novedad img')).map(i => [i.naturalWidth, i.naturalHeight])), [[1280, 853], [800, 600]], 'y las abre ahí mismo');
    igual(await diego.evaluate(() => document.querySelector('#pl-novedades .fotos-novedad img').getBoundingClientRect().width <= 480), true, 'sin que ocupen toda la pantalla');
    await cap(diego, '16b-novedad-con-fotos', { fullPage: true });
    await diego.click('#nov-ocultar-' + nov);
    igual(await diego.locator('#pl-novedades .fotos-novedad img').count(), 0, 'y las vuelve a ocultar');
    await diego.selectOption('#est-' + nov, 'en_curso');
    await listo(diego);
    igual(srv.M.novedades[0].estado, 'en_curso', 'cambia el estado de la novedad de Marta');
    await cap(diego, '16-supervision-tarde', { fullPage: true });

    /* ---------- Administración: teléfonos, liquidación, claves y bajas ---------- */
    await adm.reload({ waitUntil: 'load' });
    await adm.waitForSelector('.titulo-pagina h1');
    await adm.click('#adm-personas');
    contiene(await filaP('Marta Giménez').textContent(), 'Fichó desde otro teléfono', 'administración ve que Marta fichó desde otro teléfono');
    contiene(await filaP('Marta Giménez').textContent(), 'Activa', 'y que ya hizo su primer ingreso');
    igual(await pulsar(adm, filaP('Marta Giménez').locator('button', { hasText: 'Aceptar el nuevo' })), 'Teléfono nuevo aceptado.', 'acepta el teléfono nuevo de Marta');
    igual(srv.M.dispositivos.filter(d => d.persona_id === persona('Marta').id).map(d => d.estado), ['registrado'], 'que pasa a ser su teléfono registrado');
    igual(await pulsar(adm, filaP('Ramón Ortiz').locator('button', { hasText: 'Liberar teléfono' })), 'Teléfono liberado: el próximo con el que fiche queda registrado.', 'libera el teléfono de Ramón');
    await cap(adm, '17-personas-con-telefonos', { fullPage: true });
    await adm.click('#adm-preliquidacion');
    const liq = n => adm.locator('.tabla-liq tbody tr', { hasText: n });
    const celdasLiq = async fila => (await fila.locator('td').allTextContents()).map(x => x.replace(/\u00a0/g, ' ').trim());
    igual(await celdasLiq(liq('Marta Giménez')), ['Marta GiménezSede Centro, por hora$ 7.000 la hora', '$ 98.00014 h en 2 turnos', '50 %debería ir en 50 %', '$ 49.0007 h de 7 h', 'Nada', 'Extra: 40 min', '1'],
      'preliquidación de Marta: lo previsto son su turno de hoy y el del lunes; cumplió el de hoy completo, y la extra verificada figura aparte');
    igual((await liq('Lucía Paredes').locator('.sub').allTextContents()).filter(x => /Sede/.test(x)), ['Sede Parque, fijo', 'Sede Centro, por hora'], 'una línea por asignación');
    igual((await celdasLiq(liq('Sede Parque, fijo'))).slice(1, 4).concat((await celdasLiq(liq('Sede Parque, fijo')))[5]), ['$ 85.7148 h en 2 turnospor parte del mes', '50 %debería ir en 50 %', '$ 42.8574 h de 4 h', 'Al día'],
      'a la asignación fija que empezó hoy le toca la parte del mes de sus dos turnos, y va al día');
    igual([srv.M.jornadas.filter(j => j.persona_id === persona('Lucía').id && j.f === srv.hoy()).map(j => j.rev), (await celdasLiq(liq('Lucía Paredes').nth(1))).slice(3, 6)], [[null, 'olvido'], ['$ 28.0004 h de 4 h', 'Nada', 'Al día']],
      'olvidarse de marcar la salida no le descuenta a Lucía los cinco minutos de tolerancia de la llegada');
    igual((await celdasLiq(liq('Ramón Ortiz'))).slice(1, 6), ['$ 56.0008 h en 2 turnos', '0 %', '$ 0Nada todavía', 'Nada', 'Sin turnos cerrados'], 'quien todavía no cerró ningún turno ya tiene su previsto del mes');
    igual((await celdasLiq(liq('Carla Sosa')))[1], '$ 7.0001 h en 1 turno1 justificado', 'la ausencia con aviso de Carla sale de lo previsto');
    const resumenLiq = (await adm.locator('.liq-resumen').textContent()).replace(/\u00a0/g, ' ');
    contiene(resumenLiq, 'Previsto del mes$ 302.71439 h en 9 turnosCumplido hasta hoy$ 119.85715 h cumplidas de 15 hPrevisto a hoy$ 119.8573 turnos cerrados', 'el resumen del equipo: lo previsto del mes y lo cumplido hasta hoy');
    contiene(resumenLiq, '40 % de lo previsto para el mes ya está cumplido. La marca muestra dónde debería ir con los turnos ya cerrados: 40 %.1 con horas extra', 'todo va donde debería ir, con una sola asignación con horas extra');
    igual(await adm.locator('.sedes-sel button').allTextContents(), ['NoviembreMes en curso', 'DiciembreMes que viene'], 'se puede mirar el mes en curso y el que viene');
    igual(await sinDesborde(adm), true, 'la preliquidación no desborda');
    await cap(adm, '18-preliquidacion', { fullPage: true });
    await borrarAviso(adm);
    const [bajada] = await Promise.all([adm.waitForEvent('download'), adm.click('#btn-planilla')]);
    igual([bajada.suggestedFilename(), await aviso(adm)], ['preliquidacion-2026-11.xlsx', 'Planilla descargada: preliquidacion-2026-11.xlsx.'], 'la planilla se descarga en el sitio publicado, con sus cabeceras de seguridad');
    const planilla = leerPlanilla(fs.readFileSync(await bajada.path())), hp = planilla.hojas['Preliquidación'], ht = planilla.hojas.Turnos;
    igual([hp.celdas.A2, hp.celdas.B2, hp.celdas.C2, hp.celdas.D2, hp.celdas.E2, hp.celdas.F2, hp.celdas.G2, hp.celdas.J2, hp.celdas.Q2, hp.celdas.T2, hp.celdas.W2, hp.formulas.Y2],
      ['Marta Giménez', 'Sede Centro', 'Por hora', 7000, 2, 14, 98000, 7, 49000, 0.67, 'Con horas extra', 'Q2+X2'], 'y trae la línea de Marta con los números de la pantalla');
    igual([hp.celdas.A7, hp.celdas.G7, hp.celdas.Q7, hp.formulas.Q7], ['Total del equipo', 302714, 119857, 'SUM(Q2:Q6)'], 'el total del equipo');
    const filaMarta = Object.keys(ht.celdas).filter(k => /^C/.test(k) && ht.celdas[k] === 'Marta Giménez').map(k => Number(k.slice(1))).sort((a, b) => a - b);
    igual([ht.filas, filaMarta.length, ht.celdas['A' + filaMarta[0]], ht.celdas['K' + filaMarta[0]], ht.celdas['L' + filaMarta[0]], ht.celdas['M' + filaMarta[0]], ht.celdas['O' + filaMarta[0]], ht.celdas['R' + filaMarta[0]], ht.celdas['O' + filaMarta[1]]],
      [11, 2, 46353, 7, 7, 0.67, 'Estrella', 'Código de la pantalla', 'Por venir'], 'y el detalle turno por turno, los cinco de hoy y los cinco del lunes: el de Marta de hoy con cómo fichó, y el del lunes, por venir');
    const tituloLiq = async () => ((await adm.locator('.seccion', { has: adm.locator('.liq-barra') }).locator('h2').textContent()) || '').trim();
    await adm.click('#lm-2026-12');
    igual(await tituloLiq(), 'Preliquidación de diciembre', 'el mes que viene se estima antes de que empiece');
    igual((await celdasLiq(liq('Marta Giménez'))).slice(1), ['$ 1.225.000', '161 h23 turnos', '14 hno laborable: 7 hincluye $ 98.000 por feriado', 'Ninguna'], 'diciembre de Marta: 23 turnos de siete horas a $ 7.000, más el recargo de sus dos feriados');
    igual((await celdasLiq(liq('Carla Sosa'))).slice(1), ['$ 147.000', '19 h19 turnos', '2 hno laborable: 1 hincluye $ 14.000 por feriado', '4 turnos'], 'y las vacaciones de Carla salen de lo previsto');
    await cap(adm, '18b-preliquidacion-mes-que-viene', { fullPage: true });
    await adm.click('#lm-2026-11');

    await adm.click('#adm-personas');
    contiene(await pulsar(adm, filaP('Marta Giménez').locator('button', { hasText: 'Restablecer clave' })), 'Clave restablecida', 'restablece la clave de Marta');
    await marta2.reload({ waitUntil: 'load' });
    await marta2.waitForSelector('form[data-form="clave"]');
    await elegirClave(marta2, 'marta-2028');
    await marta2.waitForSelector('form[data-form="ingreso"]');
    igual(await errorAcceso(marta2), 'Tu sesión se cerró. Ingresá de nuevo.', 'la sesión abierta de Marta deja de servir');
    await ingresar(marta2, '30111222', 'marta-2026');
    igual(await errorAcceso(marta2), 'El DNI o la clave no coinciden.', 'su clave anterior ya no entra');
    await ingresar(marta2, '30111222', CLAVE_INICIAL);
    await elegirClave(marta2, 'marta-2028');
    await marta2.waitForSelector('.cabecera-app h1');
    igual(await txt(marta2, '.cabecera-app h1'), 'Hola, Marta', 'con la clave inicial entra y elige una nueva');
    igual(await marta2.locator('#cuenta').innerText().then(t => t.replace(/\s+/g, ' ').trim()), 'Marta Giménez Configuración Salir', 'arriba quedan su nombre, Configuración y Salir');
    await marta2.click('#btn-configuracion');
    await marta2.waitForSelector('.config');
    await marta2.click('#btn-cambiar-clave');
    igual(await txt(marta2, '.acceso h1'), 'Cambiar tu clave', 'después puede cambiarla cuando quiera, desde Configuración');
    await marta2.click('#btn-cancelar-clave');
    await marta2.waitForSelector('.config');
    await marta2.click('#btn-cambiar-clave');
    await elegirClave(marta2, 'marta-2029');
    await marta2.waitForSelector('.config');
    igual(srv.M.usuarios.find(u => u.email === '30111222@dni.invalid').clave, 'marta-2029', 'y la clave nueva queda guardada');
    await marta2.click('#config-volver');
    await marta2.waitForSelector('.cabecera-app h1');

    contiene(await pulsar(adm, filaP('Carla Sosa').locator('button', { hasText: 'Dar de baja' })), 'Persona dada de baja', 'da de baja a Carla');
    contiene(await filaP('Carla Sosa').textContent(), 'De baja', 'que figura de baja, sin borrarse');
    await ingresar(marta, '35666777', 'carla-2026');
    igual(await errorAcceso(marta), 'Tu acceso no está habilitado. Hablá con administración.', 'y ya no puede ingresar');
    const estela = String(persona('Estela').id);
    await adm.click('#pe-e-' + estela);
    igual([await adm.locator('#pe-rol-' + estela).count(), await adm.locator('#pe-nombre-' + estela).count(), await txt(adm, '.tabla-personas tr:has(#pe-nombre-' + estela + ') td >> nth=2')],
      [0, 1, 'Superadministrador'], 'el superadministrador corrige sus datos, pero el rol no se le ofrece');
    await adm.click('#pe-c-' + estela);
    igual(await adm.evaluate(x => llamar('admin_persona', { p: { id: x.id, dni: x.dni, nombre: 'Estela', apellido: 'Funes', rol: 'supervisor' } }).then(r => r.error), { id: estela, dni: persona('Estela').dni }),
      'Tiene que quedar al menos una persona activa con rol de administración.', 'la única cuenta de administración no puede quitarse el rol, ni pidiéndoselo al servidor');

    /* ---------- Administración: códigos, QR impreso y pantallas ---------- */
    await adm.click('#adm-sedes');
    igual(await pulsar(adm, '#se-b-' + centro), 'Esta sede tiene asignaciones activas. Desactivalas en Asignaciones antes de darla de baja.', 'una sede con gente asignada no se da de baja por error');
    igual(sedeDe('Sede Centro').activa, true, 'y sigue activa');
    const viejo = srv.codigo(centro);
    igual(await pulsar(adm, '#se-k-' + centro), 'Códigos cambiados. Los anteriores ya no sirven.', 'cambia los códigos de Sede Centro');
    igual(srv.codigo(centro) === viejo, false, 'el código que circulaba deja de valer');
    await tablet.reload({ waitUntil: 'load' });
    await tablet.waitForSelector('#pan-qr svg');
    igual(await enPantalla(), srv.codigo(centro), 'y la pantalla pasa a mostrar los nuevos');
    await adm.click('#se-q-' + parque);
    await adm.waitForSelector('#qr-sede-svg svg path');
    contiene(await txt(adm, '#qr-sede'), 'Sede Parque', 'muestra el QR de Sede Parque listo para imprimir');
    await cap(adm, '19-qr-impreso', { fullPage: true });
    igual(await tablet.locator('#btn-pantalla-olvidar, .pan-pie button').count(), 0, 'la pantalla no se puede desvincular desde ella misma');
    contiene(await adm.textContent('#guia-' + centro), 'Acceso guiado', 'Sedes explica cómo dejar la pantalla fija');
    const pantallaCentro = srv.M.pantallas.find(x => !x.revocada);
    pantallaCentro.vista -= 2 * 86400000;
    await adm.reload({ waitUntil: 'load' });
    await adm.waitForSelector('.alerta-pantallas');
    contiene(await txt(adm, '.alerta-pantallas'), 'de Sede Centro no se conecta hace más de 2 días', 'si la pantalla no se conecta, administración lo ve arriba de todo');
    pantallaCentro.vista += 2 * 86400000;
    await adm.click('#ir-pantallas');
    await adm.waitForSelector('button[data-a="pantalla-desvincular"]');
    igual(await pulsar(adm, adm.locator('button[data-a="pantalla-desvincular"]')), 'Pantalla desvinculada.', 'administración desvincula la pantalla');
    await tablet.reload({ waitUntil: 'load' });
    await tablet.waitForSelector('form[data-form="pantalla-vincular"]');
    contiene(await txt(tablet, '.acceso .error'), 'Esta pantalla ya no está vinculada', 'la pantalla deja de mostrar códigos y pide vincularse de nuevo');
    igual(await adm.locator('.pasos .pill').allTextContents(), ['Listo', 'Listo', 'Listo', 'Paso 4'], 'y administración vuelve a ver pendiente el paso de la pantalla');
    /* Vincular otra vez, ahora con el QR: el equipo de la sede lo lee con la cámara y abre la vinculación con el código puesto. */
    await pulsar(adm, '#se-v-' + centro);
    await adm.waitForSelector('#vinculo-qr svg path');
    const vinculoQR = await adm.getAttribute('#vinculo-qr', 'data-codigo');
    await tablet.goto(srv.url + '#pantalla=' + vinculoQR, { waitUntil: 'load' });
    await tablet.waitForSelector('form[data-form="pantalla-vincular"]');
    igual([await tablet.inputValue('#pv-codigo'), await tablet.evaluate(() => location.hash), await tablet.evaluate(() => document.activeElement && document.activeElement.id)],
      [vinculoQR.slice(0, 4) + ' ' + vinculoQR.slice(4), '#pantalla', 'pv-nombre'], 'el enlace del QR abre la vinculación con el código puesto, lo saca de la dirección y deja listo el nombre');
    contiene(await txt(tablet, '.acceso-caja'), 'El código de vinculación ya está puesto', 'y lo dice');
    await cap(tablet, '07b-vincular-con-qr');
    await tablet.fill('#pv-nombre', 'Recepción');
    await tablet.click('#btn-pantalla-vincular');
    await tablet.waitForSelector('#pan-qr svg');
    igual(await enPantalla(), srv.codigo(centro), 'queda vinculada y muestra el código que vale');
    await adm.evaluate(() => refrescar(true));
    await adm.waitForSelector('.sede-ficha .nota.ok');
    igual([await txt(adm, '.sede-ficha .nota.ok'), await adm.locator('#vinculo').count(), await adm.locator('.pasos').count()],
      ['Pantalla vinculada. Desde ahora el personal ficha leyendo su QR o escribiendo su código.', 0, 0], 'administración ve que se conectó, la explicación se cierra y los primeros pasos quedan completos');
    igual(await adm.locator('#se-v-' + centro).textContent(), 'Vincular otra pantalla', 'y puede sumar otra pantalla en la misma sede');

    /* ---------- Al día siguiente: salida olvidada y uso sin conexión ---------- */
    await aLas('07:30', '2026-11-28');
    await ramon.reload({ waitUntil: 'load' });
    await ramon.waitForSelector('form[data-form="olvido"]');
    contiene(await txt(ramon, 'form[data-form="olvido"]'), 'El viernes 27 de noviembre no marcaste la salida en Depósito.', 'a Ramón, que no marcó la salida, la aplicación le pregunta a qué hora terminó');
    contiene(await txt(ramon, '#pantalla'), 'Hoy no tenés turnos asignados', 'aunque hoy no trabaje');
    igual(turnoDe('Ramón', '2026-11-27').metodo_out, 'auto', 'el servidor había cerrado el turno solo');
    await ramon.fill('#olvido-hora', '12:10');
    igual(await pulsar(ramon, '#btn-olvido'), 'Enviado. Tu supervisor lo va a revisar.', 'avisa que terminó 12:10');
    igual(turnoDe('Ramón', '2026-11-27').decl.hora, 730, 'y el servidor lo guarda');
    await ramon.click('#tab-novedades');
    await ramon.fill('#nov-texto', 'Se rompió el candado del portón.');
    await ramon.context().setOffline(true);
    await ramon.click('#btn-nov');
    igual(await errorEn(ramon, 'form[data-form="novedad"] .error', 'Sin conexión'), 'Sin conexión. Revisá tu señal y probá de nuevo.', 'sin señal, avisa y no pierde lo escrito');
    igual([await ramon.isVisible('#estado-red'), await ramon.inputValue('#nov-texto')], [true, 'Se rompió el candado del portón.'], 'con el cartel de sin conexión a la vista');
    await cap(ramon, '20-sin-conexion');
    await ramon.context().setOffline(false);
    igual(await pulsar(ramon, '#btn-nov'), 'Novedad enviada. Gracias por avisar.', 'con señal, la manda');
    igual(await ramon.isVisible('#estado-red'), false, 'y el cartel se va');
    await diego.reload({ waitUntil: 'load' });
    await diego.waitForSelector('.titulo-pagina h1');
    contiene(await caso('Ramón Ortiz').textContent(), 'Se olvidó de marcar la salida. Dice que terminó a las 12:10.', 'el supervisor ve el olvido de Ramón con su hora');
    contiene(await pulsar(diego, caso('Ramón Ortiz').locator('button[type="submit"]')), 'olvido de salida, validada a las 12:10', 'y lo resuelve');
    igual(await seccion(diego, 'Tablero de noviembre').locator('button.t-luz').count(), 5, 'el tablero del mes muestra los cinco turnos del viernes');

    /* ---------- Historial de una persona y clave provisoria ---------- */
    await diego.selectOption('#hp-persona', String(persona('Marta').id));
    await diego.waitForSelector('#ficha .ficha-mes');
    const filaMes = async () => [await txt(diego, '#ficha .ficha-mes-t')].concat((await diego.locator('#ficha .ficha-mes').first().locator('dd').allTextContents()).map(x => x.replace(/\u00a0/g, ' ').trim()));
    igual(await filaMes(), ['Noviembre, en curso', '1', '1', '0', '0', '0', '7 h', '40 min'], 'la ficha de Marta: su turno del viernes, completo y con la hora extra verificada');
    igual(srv.M.pedidos.filter(x => /sup_historial/.test(x)).length, 1, 'los meses viejos los pide aparte');
    await diego.selectOption('#hp-persona', String(persona('Carla').id));
    await diego.waitForSelector('#ficha .ficha-mes');
    igual((await filaMes()).slice(0, 6), ['Noviembre, en curso', '0', '0', '0', '0', '1'], 'la de Carla, con su ausencia justificada');
    contiene(await txt(diego, '#ficha'), 'Ausencia justificada: ausencia con aviso.', 'y el detalle de lo que pasó');
    await diego.selectOption('#hp-persona', String(persona('Ramón').id));
    await diego.waitForSelector('#rest-' + persona('Ramón').id);
    await diego.click('#rest-' + persona('Ramón').id);
    contiene(await txt(diego, '#ficha .provisoria'), '¿Restablecer la clave de Ramón?', 'antes de restablecer la clave pide confirmar');
    await pulsar(diego, '#rest-si');
    const provisoria = await txt(diego, '#clave-prov');
    igual([/^\d{8}$/.test(provisoria), provisoria === persona('Ramón').clave_provisoria, persona('Ramón').debe_cambiar_clave], [true, true, true], 'muestra una clave provisoria de 8 números, una sola vez');
    igual(srv.M.cambios[srv.M.cambios.length - 1].autor_id, persona('Diego').id, 'y queda registrado quién la restableció');
    await diego.click('#prov-ok');
    igual(await diego.locator('#clave-prov').count(), 0, 'después de anotarla, no se vuelve a ver');
    igual(await diego.locator('#rest-' + persona('Marta').id).count() + await diego.locator('#rest-' + persona('Diego').id).count(), 0, 'nadie restablece su propia clave desde acá');
    await diego.selectOption('#hp-persona', String(persona('Lucía').id));
    await diego.waitForSelector('#ficha .ficha-mes');
    igual(await diego.evaluate(id => llamar('sup_restablecer', { p_persona: id }).then(r => r.error), persona('Estela').id), 'Supervisión restablece solo la clave de un colaborador.', 'y supervisión no puede con una cuenta de administración');
    await ramon.evaluate(() => refrescar(true));
    await ramon.waitForSelector('form[data-form="ingreso"]');
    igual(await txt(ramon, '.acceso-caja .error'), 'Te restablecieron la clave. Ingresá con tu DNI y la clave que te dieron.', 'Ramón, que tenía la aplicación abierta, vuelve al ingreso con el motivo');
    await ingresar(ramon, '33444555', 'ramon-2026');
    contiene(await errorEn(ramon, '.acceso-caja .error', 'DNI'), 'DNI', 'con la clave vieja ya no entra');
    await ingresar(ramon, '33444555', provisoria);
    await ramon.waitForSelector('#cl-nueva');
    contiene(await txt(ramon, '.acceso-caja'), 'Entraste con la clave provisoria.', 'la pantalla de la clave dice que entró con la provisoria');
    await elegirClave(ramon, provisoria);
    igual(await errorEn(ramon, '.acceso-caja .error', 'provisoria'), 'Elegí una clave distinta de la provisoria.', 'con la provisoria entra, pero tiene que elegir otra');
    await elegirClave(ramon, 'ramon-nueva-2026');
    await ramon.waitForSelector('.cabecera-app h1');
    igual([persona('Ramón').debe_cambiar_clave, persona('Ramón').clave_provisoria], [false, null], 'y con la nueva sigue como siempre');
    await pulsar(diego, '#btn-salir');
    await diego.waitForSelector('form[data-form="ingreso"]');
    igual(await diego.evaluate(() => [S, localStorage.getItem('plataforma-sesion')]), [null, null], 'al salir no queda ningún dato en la computadora');

    /* ---------- Al cambiar el mes: noviembre queda cerrado para liquidar ---------- */
    await aLas('09:00', '2026-12-01');
    await adm.reload({ waitUntil: 'load' });
    await adm.waitForSelector('.titulo-pagina h1');
    await adm.click('#adm-preliquidacion');
    igual(await tituloLiq(), 'Preliquidación de diciembre', 'el primero de diciembre, la preliquidación abre en el mes nuevo');
    igual(await adm.locator('.sedes-sel button').allTextContents(), ['NoviembreMes cerrado', 'DiciembreMes en curso', 'EneroMes que viene'], 'y noviembre queda como mes cerrado');
    await adm.click('#lm-2026-11');
    igual([await tituloLiq(), ((await adm.locator('.seccion', { has: adm.locator('.liq-barra') }).locator('.bajada').textContent()) || '').slice(0, 12)], ['Preliquidación de noviembre', 'Mes cerrado.'], 'se puede volver a noviembre para liquidarlo');
    igual((await celdasLiq(liq('Marta Giménez'))).slice(1, 4), ['$ 98.00014 h en 2 turnos', '50 %', '$ 49.0007 h de 14 h'], 'con lo que tenía previsto y lo que cumplió: de sus dos turnos, el lunes 30 no fue');
    contiene((await celdasLiq(liq('Marta Giménez')))[5], 'Faltan 7 h1 inasistencia', 'y la inasistencia del lunes figura como desvío');
    const [bajadaNov] = await Promise.all([adm.waitForEvent('download'), adm.click('#btn-planilla')]);
    igual(bajadaNov.suggestedFilename(), 'preliquidacion-2026-11.xlsx', 'y descargar su planilla');
    contiene(leerPlanilla(fs.readFileSync(await bajadaNov.path())).hojas.Referencias.celdas.B2, 'Mes cerrado.', 'que dice que el mes está cerrado');

    /* ---------- Pasar una sede a QR que cambia ---------- */
    await adm.click('#adm-sedes');
    contiene(await adm.locator('.sede-ficha', { has: adm.locator('#se-p-' + deposito) }).textContent(), '¿Preferís un QR que cambia solo cada 30 segundos?', 'una sede que ficha solo por ubicación ofrece pasar a QR que cambia');
    await adm.click('#se-p-' + deposito);
    contiene(await txt(adm, '.nota.pasar'), 'hasta que la vincules, ficha con ayuda de supervisión. ¿La pasamos?', 'antes de cambiar, explica qué pasa y pide confirmar');
    await adm.click('#se-pn-' + deposito);
    igual([await adm.locator('.nota.pasar').count(), sedeDe('Depósito').verificacion], [0, 'ubicacion'], 'con No, no cambia nada');
    await adm.click('#se-p-' + deposito);
    igual(await pulsar(adm, '#se-ps-' + deposito), 'Depósito pasó a QR que cambia. Vinculá una pantalla en la sede para empezar.', 'con Sí, la pasa');
    igual(sedeDe('Depósito').verificacion, 'pantalla', 'y queda guardado en el servidor');
    igual([await adm.locator('#se-v-' + deposito).textContent(), await adm.inputValue('#se' + deposito + '-ver')], ['Vincular una pantalla', 'pantalla'], 'la ficha ya ofrece vincular la pantalla y el selector muestra la forma nueva');
    contiene(await adm.locator('.sede-ficha', { has: adm.locator('#se-p-' + parque) }).textContent(), 'Pasar a QR que cambia', 'la sede con QR impreso también lo ofrece');
    await adm.click('#se-p-' + parque);
    contiene(await txt(adm, '.nota.pasar'), 'El QR impreso de esta sede deja de servir.', 'y avisa que el QR impreso deja de servir');
    await adm.click('#se-pn-' + parque);

    /* ---------- Sueldos: convenio, categorías, antigüedad y presentismo, guardados en el servidor ---------- */
    await adm.click('#adm-sueldos');
    igual([await adm.locator('.tabla-cat').count(), await adm.locator('.seccion', { has: adm.locator('h2', { hasText: 'Categorías' }) }).locator('.vacio').textContent()], [0, 'Todavía no hay categorías. Cargá las de la escala del convenio, con su código, su nombre y sus montos.'], 'Sueldos arranca vacío: sin categorías de ejemplo');
    const guardar = async (sel, valor) => { await borrarAviso(adm); await adm.fill(sel, valor); await adm.locator(sel).blur(); await listo(adm); return txt(adm, '#aviso'); };
    igual(await guardar('#su-convenio', 'CCT 144/90, SOTELSYM Mendoza'), 'Guardado.', 'guarda el nombre del convenio');
    await guardar('#su-antiguedad', '1');
    await guardar('#su-presMonto', '40000');
    await guardar('#su-presFaltas', '1');
    igual(srv.M.config.sueldos, { convenio: 'CCT 144/90, SOTELSYM Mendoza', escalaDesde: '', antiguedad: 1, presMonto: 40000, presFaltas: 1, presTardes: null }, 'y las reglas de antigüedad y presentismo quedan en el servidor');
    igual(await guardar('#su-presTardes', '40'), 'Usá un número entre 1 y 31, o dejalo vacío.', 'revisa los límites antes de mandar');
    igual(await adm.evaluate(() => llamar('admin_sueldos', { p: { sueldos: { presFaltas: 'tres' } } }).then(r => r.error)), 'Usá un número entre 1 y 31, o dejalo vacío.', 'y el servidor también');
    await adm.fill('#nc-codigo', 'l1');
    await adm.fill('#nc-nombre', 'Operario de limpieza');
    await adm.fill('#nc-basico', '950000');
    await adm.fill('#nc-norem', '60000');
    igual(await pulsar(adm, '#btn-categoria'), 'Categoría agregada.', 'agrega una categoría');
    const catL1 = srv.M.categorias.find(k => k.codigo === 'L1');
    igual([catL1.nombre, catL1.basico, catL1.no_rem, await adm.inputValue('#ca-codigo-' + catL1.id)], ['Operario de limpieza', 950000, 60000, 'L1'], 'que queda guardada en el servidor con su código en mayúsculas');
    const martaId = String(persona('Marta').id);
    await borrarAviso(adm);
    await adm.selectOption('#su-cat-' + martaId, String(catL1.id));
    await listo(adm);
    igual(await guardar('#su-ing-' + martaId, '2019-03-04'), '', 'asigna la categoría y la fecha de ingreso de Marta');
    igual([persona('Marta').categoria_id, persona('Marta').ingreso], [catL1.id, '2019-03-04'], 'y quedan en el servidor');
    contiene((await adm.locator('.tabla-per tbody tr', { hasText: 'Marta Giménez' }).textContent()).replace(/\u00a0/g, ' '), '7 años$ 950.000', 'con su antigüedad y el básico de su categoría');
    await adm.click('#adm-reglas');
    igual([await adm.inputValue('#p-advertencia'), await guardar('#p-advertencia', '3'), srv.M.config.p.advertencia], ['2', '', 3], 'la regla de la advertencia se cambia en Reglas y queda en el servidor');
    await guardar('#p-advertencia', '2');
    await adm.click('#adm-preliquidacion');
    await adm.click('#lm-2026-11');
    contiene((await adm.locator('#liq-convenio tbody').innerText()).replace(/\u00a0/g, ' ').replace(/\s+/g, ' '), 'Marta Giménez L1, Operario de limpieza 7 años 1 % por año: $ 3.430 Se pierde 1 falta sin justificar (lunes 30) $ 49.000 $ 3.430 $ 52.430',
      'la preliquidación de noviembre suma la antigüedad de Marta y le saca el presentismo por la falta del lunes 30');
    const [bajadaConv] = await Promise.all([adm.waitForEvent('download'), adm.click('#btn-planilla')]);
    const hojaPer = leerPlanilla(fs.readFileSync(await bajadaConv.path())).hojas['Por persona'];
    igual([hojaPer.celdas.A2, hojaPer.celdas.D2, hojaPer.celdas.G2, hojaPer.celdas.J2, hojaPer.celdas.N2], ['Marta Giménez', 7, 3430, 'Se pierde: 1 falta sin justificar (lunes 30)', 52430], 'y la planilla trae el total por persona');
    igual(await marta2.evaluate(() => llamar('admin_sueldos', { p: { sueldos: { convenio: 'x' } } }).then(r => r.error)), 'No tenés permiso para hacer esto.', 'solo administración cambia los datos de sueldos');
    igual(await marta2.evaluate(() => [S.sueldos, S.categorias, 'cat' in S.colabs[0]]), [{}, [], false], 'y quien no es de administración no los recibe');
    await marta2.evaluate(() => refrescar(true));
    await marta2.click('#tab-jornadas');
    igual(await marta2.evaluate(() => S.presentismo), { faltas: 1, tardes: null }, 'a Marta le llega solo la regla de su presentismo, sin el monto');
    contiene(await txt(marta2, '#mi-mes'), 'Por ahora conservás el presentismo. Se pierde con 1 falta sin justificar en el mes.', 'y en su teléfono ve que por ahora lo conserva');
    await adm.click('#adm-sueldos');
    await adm.click('#ca-q-' + catL1.id);
    contiene(await txt(adm, '.tabla-cat tbody tr'), '1 persona queda sin categoría.', 'quitar una categoría en uso pide confirmar');
    igual(await pulsar(adm, '#ca-qs-' + catL1.id), 'Categoría quitada. Quien la tenía quedó sin categoría.', 'y la quita');
    igual([srv.M.categorias.find(k => k.id === catL1.id).activa, persona('Marta').categoria_id, persona('Marta').ingreso], [false, null, '2019-03-04'], 'en el servidor deja de ofrecerse sin borrarse, y Marta conserva su fecha de ingreso');

    /* ---------- Configuración: apariencia, cuenta, instalación y lo que es de la empresa ---------- */
    const CLARO = 'rgb(238, 241, 246)', OSCURO = 'rgb(14, 19, 29)';
    const fondo = page => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const temaPuesto = page => page.evaluate(() => [document.documentElement.getAttribute('data-tema'), localStorage.getItem('plataforma-tema')]);
    const titulos = page => page.locator('.config .seccion > h2').allTextContents();
    const nombresEntran = page => page.$$eval('.tema-nombre', l => l.every(e => { const a = e.getBoundingClientRect(), b = e.closest('.tema-tarjeta').getBoundingClientRect(); return a.left >= b.left + 1 && a.right <= b.right - 1; }));
    await adm.emulateMedia({ colorScheme: 'dark' });
    await adm.reload({ waitUntil: 'load' });
    await adm.waitForSelector('.titulo-pagina h1');
    igual([await fondo(adm), await temaPuesto(adm)], [CLARO, [null, null]], 'con la computadora en modo oscuro, la aplicación se ve en claro');
    igual(await adm.locator('#cuenta').innerText().then(t => t.replace(/\s+/g, ' ').trim()), 'Estela Funes Configuración Salir', 'Configuración está arriba, al lado de Salir');
    await adm.click('#btn-configuracion');
    await adm.waitForSelector('.config');
    igual([await txt(adm, '.config h1'), await txt(adm, '#config-volver'), await adm.getAttribute('#btn-configuracion', 'aria-current'), await adm.locator('#nav-roles a[aria-current="page"]').count()],
      ['Configuración', 'Volver a Administración', 'page', 0], 'abre la pantalla de Configuración y sabe a dónde volver');
    igual(await titulos(adm), ['Apariencia', 'Tu cuenta', 'Tu legajo', 'Avisos', 'Instalación', 'De la empresa'], 'administración ve la apariencia, su cuenta, los avisos, la instalación y lo de la empresa');
    contiene(await txt(adm, '#config-avisos'), 'Te avisan si la pantalla de una sede deja de conectarse o si se frena el proceso que arma los turnos de cada día.', 'a administración le avisan si algo deja de funcionar');
    igual(await adm.locator('.config .seccion', { hasText: 'Tu cuenta' }).locator('.panel p').innerText().then(t => t.replace(/\s+/g, ' ').trim()), 'Estela Funes Superadministrador', 'la cuenta dice quién es y con qué rol');
    contiene(await txt(adm, '#nota-superadmin'), 'Nadie más puede darte de baja ni cambiar tu rol, tus datos o tu clave.', 'y al superadministrador le aclara que su cuenta está protegida');
    igual(await adm.$$eval('.lista-ir b', l => l.map(e => e.textContent)), ['Reglas', 'Feriados', 'Sueldos', 'Sedes', 'Personas', 'Registro y copia de los datos'], 'lo de la empresa lleva a las pestañas de Administración');
    igual([await adm.$$eval('.temas input', l => l.map(i => i.value + (i.checked ? ' elegido' : ''))), await adm.$$eval('.tema-muestra', l => l.map(e => getComputedStyle(e).backgroundColor))],
      [['claro elegido', 'oscuro', 'telefono'], [CLARO, OSCURO, CLARO, OSCURO]], 'tres apariencias, cada una con su muestra');
    await cap(adm, '24-configuracion');
    contiene(await txt(adm, '#instalar-estado'), 'la instalación está en su menú', 'si el navegador no ofrece instalarla, explica dónde buscar');
    igual(await adm.locator('#btn-instalar-app').count(), 0, 'y no muestra un botón que no haría nada');
    await adm.evaluate(() => {
      const e = new Event('beforeinstallprompt');
      e.prompt = () => { window.__pedidos = (window.__pedidos || 0) + 1; };
      e.userChoice = new Promise(listo => { window.__elegir = listo; });
      window.dispatchEvent(e);
    });
    await adm.waitForSelector('#btn-instalar-app');
    contiene(await txt(adm, '#instalar-estado'), 'Podés instalarla en este equipo', 'cuando el navegador la ofrece, Configuración muestra el botón para instalarla');
    await adm.click('#btn-instalar-app');
    igual(await adm.evaluate(() => window.__pedidos), 1, 'que abre el cuadro de instalación del navegador');
    await adm.evaluate(() => window.__elegir({ outcome: 'accepted' }));
    await adm.waitForSelector('#btn-instalar-app', { state: 'detached' });
    await adm.check('#tema-oscuro');
    igual([await fondo(adm), await temaPuesto(adm), await adm.isChecked('#tema-oscuro'), await adm.evaluate(() => document.activeElement && document.activeElement.id)],
      [OSCURO, ['oscuro', 'oscuro'], true, 'tema-oscuro'], 'elegir Oscuro cambia la aplicación en el momento y queda guardado en este equipo');
    await cap(adm, '25-configuracion-oscuro');
    await adm.reload({ waitUntil: 'load' });
    await adm.waitForSelector('.config');
    igual([await fondo(adm), await adm.isChecked('#tema-oscuro')], [OSCURO, true], 'al volver a abrir sigue en oscuro, y en Configuración');
    await adm.click('#ir-sedes');
    await adm.waitForSelector('#adm-sedes[aria-current="true"]');
    igual([await adm.evaluate(() => location.hash), await txt(adm, '.titulo-pagina h1')], ['#administracion', 'Administración'], 'Sedes abre esa pestaña de Administración');
    await cap(adm, '26-oscuro-sedes');

    await marta2.reload({ waitUntil: 'load' });
    await marta2.waitForSelector('.cabecera-app h1');
    igual([await fondo(marta2), await temaPuesto(marta2)], [CLARO, [null, null]], 'la apariencia es de cada equipo: el teléfono de Marta sigue en claro');
    await marta2.click('#btn-configuracion');
    await marta2.waitForSelector('.config');
    igual([await txt(marta2, '#config-volver'), await titulos(marta2)], ['Volver a Mi jornada', ['Apariencia', 'Tu cuenta', 'Tu legajo', 'Avisos', 'Instalación']], 'un colaborador ve la apariencia, su cuenta, los avisos y la instalación, nada de la empresa');
    contiene(await txt(marta2, '#config-avisos'), 'Los avisos están bloqueados para este sitio. Se permiten desde los ajustes del navegador', 'si el navegador los bloqueó, dice dónde se permiten');
    await marta2.context().grantPermissions(['notifications'], { origin: srv.url });
    await marta2.reload({ waitUntil: 'load' });
    await marta2.waitForSelector('#config-avisos .avisos-config p');
    igual([await txt(marta2, '#config-avisos .avisos-config p >> nth=0'), await marta2.locator('#btn-avisos-si').count()], ['Te avisan media hora antes de tu turno, y si pasaron 10 minutos sin que registres la entrada.', 1],
      'los avisos se activan en cada teléfono: media hora antes del turno y si no registró la entrada');
    const fcm = 'https://fcm.googleapis.com/fcm/send/prueba-marta', p256 = 'B' + 'A'.repeat(86), autorizo = 'A'.repeat(22);
    igual(await marta2.evaluate(() => llamar('notif_suscribir', { p: { endpoint: 'https://ejemplo.com/avisos', p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } }).then(r => r.error)), 'Este navegador no tiene un servicio de avisos conocido.', 'solo se aceptan los servicios de avisos de los navegadores');
    igual(await marta2.evaluate(() => llamar('notif_probar').then(r => r.error)), 'Primero activá los avisos en este equipo.', 'sin un equipo activado no hay aviso de prueba');
    igual(await marta2.evaluate(a => llamar('notif_suscribir', { p: a }).then(r => [r.ok, S.push.equipos]), { endpoint: fcm, p256dh: p256, auth: autorizo, equipo: 'Android, Chrome' }), [true, 1], 'el servidor guarda el equipo de Marta');
    igual([await marta2.evaluate(() => llamar('notif_probar').then(r => r.ok)), srv.M.notificaciones.filter(n => n.tipo === 'prueba').length], [true, 1], 'y le prepara un aviso de prueba');
    igual(await marta2.evaluate(e => llamar('notif_quitar', { p: { endpoint: e } }).then(() => refrescar(true)).then(() => S.push.equipos), fcm), 0, 'al desactivarlos, ese equipo deja de recibir');
    igual(await marta2.evaluate(() => {
      const k = S.push.vapid, misma = deb64uCliente(k), otra = new Uint8Array(misma);
      otra[5] ^= 1;
      return [mismaClaveAvisos({ options: { applicationServerKey: misma.buffer } }, k), mismaClaveAvisos({ options: { applicationServerKey: otra.buffer } }, k), mismaClaveAvisos({ options: {} }, k)];
    }), [true, false, true], 'si el servidor cambia sus claves, el equipo lo nota y hay que volver a activar los avisos');
    igual([await sinDesborde(marta2), await nombresEntran(marta2)], [true, true], 'Configuración entra en el teléfono');
    await cap(marta2, '27-configuracion-telefono', { fullPage: true });
    await marta2.setViewportSize({ width: 320, height: 640 });
    igual([await sinDesborde(marta2), await nombresEntran(marta2)], [true, true], 'y también en un teléfono angosto');
    await cap(marta2, '27b-configuracion-angosto');
    await marta2.setViewportSize({ width: 390, height: 844 });
    await marta2.emulateMedia({ colorScheme: 'dark' });
    await marta2.check('#tema-telefono');
    igual([await fondo(marta2), await temaPuesto(marta2)], [OSCURO, ['telefono', 'telefono']], 'con Automático sigue al teléfono: en modo oscuro, oscuro');
    await marta2.emulateMedia({ colorScheme: 'light' });
    igual(await fondo(marta2), CLARO, 'y en modo claro, claro');
    await marta2.click('#config-volver');
    await marta2.waitForSelector('.cabecera-app h1');
    igual(await marta2.evaluate(() => location.hash), '#colaborador', 'y vuelve a su jornada');

    await adm.click('#btn-configuracion');
    await adm.waitForSelector('.config');
    await pulsar(adm, '#btn-salir');
    await adm.waitForSelector('form[data-form="ingreso"]');
    igual([await adm.evaluate(() => location.hash), await fondo(adm)], ['', OSCURO], 'al salir desde Configuración la dirección queda limpia, y el ingreso respeta la apariencia del equipo');
    await cap(adm, '28-ingreso-oscuro');
    await ingresar(adm, '28999111', 'diego-2026');
    await adm.waitForSelector('.titulo-pagina h1');
    igual([await txt(adm, '.titulo-pagina h1'), await adm.evaluate(() => location.hash)], ['Supervisión', ''], 'quien ingresa después en ese equipo arranca en su vista');
    await adm.click('#btn-configuracion');
    await adm.waitForSelector('.config');
    igual([await txt(adm, '#config-volver'), await titulos(adm), await adm.isChecked('#tema-oscuro')], ['Volver a Supervisión', ['Apariencia', 'Tu cuenta', 'Tu legajo', 'Avisos', 'Instalación'], true],
      'y su Configuración vuelve a su vista, sin lo de la empresa y con la apariencia que tiene el equipo');
    await adm.check('#tema-claro');
    igual([await fondo(adm), await temaPuesto(adm)], [CLARO, [null, null]], 'volver a Claro no deja nada guardado');

    /* ---------- Cronograma de la semana, en el teléfono de Marta ---------- */
    await marta2.click('#tab-cronograma');
    const lucesMarta = await marta2.$$eval('.sem-carcasa .luz', l => l.map(e => e.getAttribute('aria-label')));
    igual(lucesMarta,
      ['Lunes 30: con falta o demora grande', 'Martes 1: con falta o demora grande', 'Miércoles 2: por venir', 'Jueves 3: por venir', 'Viernes 4: por venir', 'Sábado 5: sin turno', 'Domingo 6: sin turno'],
      'el cronograma muestra la falta del lunes, el turno de hoy todavía sin ingresar y lo que viene en gris');
    contiene(await txt(marta2, '.lista-semana .fila >> nth=0'), '08:00 a 15:00, Sede Centro. Inasistencia', 'con el detalle de cada día');
    igual([await txt(marta2, '.semana-c b'), await txt(marta2, '.semana-c p span'), await marta2.$$eval('.semana-c button', l => l.map(e => e.id))],
      ['Esta semana', 'Del 30 de noviembre al 6 de diciembre', ['sc-sig']], 'no ofrece semanas de las que el teléfono no tiene todos los turnos');
    await marta2.click('#sc-sig');
    igual((await marta2.$$eval('.sem-carcasa .luz', l => l.map(e => e.getAttribute('aria-label')))).slice(0, 2), ['Lunes 7: por venir', 'Martes 8: por venir'], 'la semana que viene sale de su asignación');
    igual(await sinDesborde(marta2), true, 'el cronograma entra en el teléfono');
    await cap(marta2, '29-cronograma', { fullPage: true });

    /* ---------- Superadministrador: otra cuenta de administración no lo puede tocar ---------- */
    const titular = await abrir('superadministrador', { viewport: { width: 1280, height: 900 } });
    await titular.goto(srv.url, { waitUntil: 'load' });
    await titular.waitForSelector('form[data-form="ingreso"]');
    await ingresar(titular, '20111222', CLAVE_ADMIN);
    await titular.waitForSelector('.titulo-pagina h1');
    await titular.click('#adm-personas');
    await titular.fill('#pa-dni', '36888999');
    await titular.fill('#pa-nombre', 'Inés');
    await titular.fill('#pa-apellido', 'Vidal');
    await titular.selectOption('#pa-rol', 'admin');
    contiene(await pulsar(titular, '#btn-persona-alta'), 'Alta lista.', 'el superadministrador da de alta a otra persona de administración');
    const ines = await abrir('otra administración', { viewport: { width: 1280, height: 900 } });
    await ines.goto(srv.url, { waitUntil: 'load' });
    await ines.waitForSelector('form[data-form="ingreso"]');
    await ingresar(ines, '36888999', CLAVE_INICIAL);
    await elegirClave(ines, 'ines-2026-x');
    await ines.waitForSelector('.titulo-pagina h1');
    await ines.click('#adm-personas');
    const filaI = n => ines.locator('.tabla-personas tbody tr', { hasText: n });
    igual([await filaI('Estela Funes').locator('button:not([data-a="legajo-abrir"])').count(), await txt(ines, '#pe-protegida-' + estela), await filaI('Estela Funes').locator('td').nth(2).textContent()],
      [0, 'Se cambia solo desde su propia cuenta', 'Superadministrador'], 'otra cuenta de administración no tiene cómo editar, dar de baja ni restablecer la clave del superadministrador');
    igual(await filaI('Carla Sosa').locator('button', { hasText: 'Reactivar' }).count(), 1, 'con el resto de las personas sigue pudiendo todo');
    await ines.click('#pe-l-' + estela);
    await ines.waitForSelector('#legajo');
    igual([await ines.locator('#legajo-protegido').count(), await ines.locator('form[data-form="legajo"]').count(), await ines.locator('form[data-form="documento"]').count()], [1, 0, 0],
      'el legajo del superadministrador, otra cuenta de administración solo lo mira');
    await ines.click('#legajo-cerrar');
    await cap(ines, '30-superadministrador-visto-por-otra', { fullPage: true });
    const comoInes = (fn, args) => ines.evaluate(x => llamar(x.fn, x.args).then(r => r.error || 'sin error'), { fn: fn, args: args });
    const datosEstela = { id: estela, dni: persona('Estela').dni, nombre: 'Estela', apellido: 'Funes', rol: 'admin' };
    igual([
      await comoInes('admin_persona', { p: Object.assign({}, datosEstela, { activa: false }) }),
      await comoInes('admin_persona', { p: Object.assign({}, datosEstela, { rol: 'colaborador' }) }),
      await comoInes('admin_persona', { p: Object.assign({}, datosEstela, { dni: '20999888' }) }),
      await comoInes('admin_restablecer', { p_persona: Number(estela) }),
      await comoInes('admin_telefono', { p_persona: Number(estela), p_accion: 'liberar' }),
      await comoInes('legajo_guardar', { p: { persona: estela, talles: { superior: 'L' } } }),
      await comoInes('documento_guardar', { p: { persona: estela, tipo: 'DNI', vence: '' } })
    ], [
      'Los datos del superadministrador se cambian solo desde su propia cuenta.',
      'Los datos del superadministrador se cambian solo desde su propia cuenta.',
      'Los datos del superadministrador se cambian solo desde su propia cuenta.',
      'La clave del superadministrador se cambia solo desde su propia cuenta.',
      'El teléfono del superadministrador se cambia solo desde su propia cuenta.',
      'El legajo del superadministrador se cambia solo desde su propia cuenta.',
      'El legajo del superadministrador se cambia solo desde su propia cuenta.'
    ], 'y el servidor se lo niega aunque lo pida: baja, rol, DNI, clave, teléfono y legajo');
    const sa = persona('Estela'), cuentaSa = srv.M.usuarios.find(u => u.id === sa.auth_id);
    igual([sa.activa, sa.rol, sa.dni, sa.debe_cambiar_clave, cuentaSa.clave, cuentaSa.email], [true, 'admin', '20111222', false, CLAVE_ADMIN, '20111222@dni.invalid'], 'el superadministrador sigue igual');
    /* Aunque figurara con la clave inicial pendiente, la clave inicial nueva no le llega. */
    sa.debe_cambiar_clave = true;
    await ines.click('#btn-clave-inicial-cambiar');
    await ines.fill('#ci-clave', 'otra-inicial-1');
    igual(await pulsar(ines, '#btn-clave-inicial'), 'Clave inicial guardada.', 'otra cuenta de administración cambia la clave inicial');
    sa.debe_cambiar_clave = false;
    igual(cuentaSa.clave, CLAVE_ADMIN, 'y eso no toca la clave del superadministrador');
    const filaT = n => titular.locator('.tabla-personas tbody tr', { hasText: n });
    contiene(await pulsar(titular, filaT('Inés Vidal').locator('button', { hasText: 'Dar de baja' })), 'Persona dada de baja', 'el superadministrador sí puede dar de baja a otra cuenta de administración');
    igual(persona('Inés').activa, false, 'que queda de baja');
    /* La semana de cada persona, como la ve en su teléfono */
    await titular.click('#adm-cronograma');
    await titular.click('#cv-persona');
    await titular.waitForSelector('#crono-persona');
    await titular.selectOption('#cp-persona', String(persona('Marta').id));
    const lucesDe = page => page.$$eval('#crono-persona .sem-carcasa .luz', l => l.map(e => e.getAttribute('aria-label')));
    igual(await lucesDe(titular), lucesMarta, 'administración ve la semana de Marta igual que ella en su teléfono');
    igual(await titular.$$eval('#cp-persona option', l => l.map(o => o.textContent)), ['Marta Giménez', 'Ramón Ortiz', 'Lucía Paredes'], 'y elige entre quienes tienen turnos asignados');
    await titular.click('#sc-sig');
    igual((await lucesDe(titular)).slice(0, 2), ['Lunes 7: por venir', 'Martes 8: por venir'], 'con lo que le toca la semana que viene');
    await cap(titular, '32-semana-por-persona', { fullPage: true });
    await cap(titular, '31-superadministrador', { fullPage: true });

    /* ---------- Legajo de cada persona (022) ---------- */
    const cuilDe = dni => {
      for (const pre of ['27', '20', '23', '24']) {
        const b = pre + String(dni).padStart(8, '0'), w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
        let s = 0;
        for (let i = 0; i < 10; i++) s += Number(b[i]) * w[i];
        const r = 11 - s % 11;
        if (r !== 10) return b + (r === 11 ? 0 : r);
      }
    };
    const conGuiones = c => c.slice(0, 2) + '-' + c.slice(2, 10) + '-' + c.slice(10);
    const enDias = n => new Date(Date.parse(srv.hoy() + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
    const dmy = f => f.split('-').reverse().join('/');
    const imagenEn = (page, ancho, alto) => page.evaluate(m => {
      const c = document.createElement('canvas');
      c.width = m[0]; c.height = m[1];
      const x = c.getContext('2d');
      x.fillStyle = '#eee'; x.fillRect(0, 0, m[0], m[1]);
      for (let i = 0; i < 200; i++) { x.fillStyle = 'hsl(' + (i * 41 % 360) + ',50%,40%)'; x.fillRect((i * 89) % m[0], (i * 61) % m[1], 60, 20); }
      return c.toDataURL('image/png').split(',')[1];
    }, [ancho, alto]).then(b => Buffer.from(b, 'base64'));
    await titular.click('#adm-personas');
    await titular.click('#pe-l-' + martaId);
    await titular.waitForSelector('#legajo');
    igual(await txt(titular, '#legajo-titulo'), 'Legajo de Marta Giménez', 'en Personas, cada persona tiene su legajo');
    igual(await titular.evaluate(() => document.activeElement && document.activeElement.id), 'legajo-titulo', 'y al abrirlo, la pantalla va al legajo');
    const cuilMarta = cuilDe('30111222'), cuilOtro = cuilDe('99888777');
    await titular.fill('#lg-cuil', cuilMarta.slice(0, 10) + ((Number(cuilMarta[10]) + 1) % 10));
    await titular.click('#btn-legajo');
    igual(await txt(titular, 'form[data-form="legajo"] .error'), 'Revisá el CUIL: el último número no coincide con los demás.', 'el CUIL se revisa antes de guardar');
    await titular.fill('#lg-cuil', cuilOtro);
    await titular.fill('#lg-em-nombre', 'Rosa Giménez');
    await titular.fill('#lg-em-tel', '261 555-1234');
    await titular.fill('#lg-em-vinculo', 'madre');
    await titular.fill('#lg-t-sup', 'M');
    await titular.fill('#lg-t-inf', '42');
    await titular.fill('#lg-t-cal', '38');
    contiene(await pulsar(titular, '#btn-legajo'), 'Ojo: el CUIL no tiene adentro el DNI 30111222', 'un CUIL de otro DNI se guarda, pero avisa');
    await titular.fill('#lg-cuil', conGuiones(cuilMarta));
    igual(await pulsar(titular, '#btn-legajo'), 'Legajo guardado.', 'con el CUIL bien, se guarda sin aviso');
    const lm = srv.M.legajos.find(l => l.persona_id === persona('Marta').id);
    igual([lm.cuil, lm.emergencia_nombre, lm.emergencia_telefono, lm.emergencia_vinculo, lm.talle_superior, lm.talle_inferior, lm.calzado],
      [cuilMarta, 'Rosa Giménez', '261 555-1234', 'madre', 'M', '42', '38'], 'el legajo queda guardado');
    igual([await titular.inputValue('#lg-cuil'), await pulsar(titular, '#btn-legajo')], [conGuiones(cuilMarta), 'No había cambios para guardar.'], 'el CUIL se muestra con guiones, y guardar lo mismo no cambia nada');
    await titular.fill('#doc-tipo', 'Certificado de antecedentes');
    await titular.fill('#doc-vence', enDias(10));
    await titular.setInputFiles('#doc-foto', { name: 'certificado.png', mimeType: 'image/png', buffer: await imagenEn(titular, 1600, 2200) });
    await titular.waitForSelector('#legajo .miniaturas img');
    igual(await pulsar(titular, '#btn-documento'), 'Documento guardado en el legajo.', 'se carga un documento con su foto');
    contiene(await txt(titular, '#legajo .lista-docs'), 'Certificado de antecedentesVence el ' + dmy(enDias(10)), 'con cuándo vence, a la vista');
    const fotoDoc = srv.M.documentoFotos.find(f => !f.quitada);
    igual([srv.M.documentoFotos.filter(f => !f.quitada).length, fotoDoc.datos[0], fotoDoc.datos[1]], [1, 0xff, 0xd8], 'la foto llega achicada, en JPEG');
    await titular.click('#legajo .lista-docs [id^="doc-ver-"]');
    await titular.waitForSelector('#legajo .lista-docs .fotos-novedad img');
    igual(await titular.locator('#legajo .lista-docs .fotos-novedad img').count(), 1, 'y se ve desde el legajo');
    await titular.fill('#doc-tipo', 'DNI');
    await titular.click('#btn-documento');
    igual(await txt(titular, 'form[data-form="documento"] .error'), 'Poné la fecha de vencimiento, o marcá que no vence.', 'un documento dice cuándo vence');
    await titular.check('#doc-no-vence');
    await titular.waitForSelector('#doc-vence:disabled');
    igual(await pulsar(titular, '#btn-documento'), 'Documento guardado en el legajo.', 'o que no vence');
    contiene(await txt(titular, '#legajo .lista-docs'), 'DNISin vencimiento', 'y así se muestra');
    igual(await txt(titular, '#pe-l-' + martaId), 'Legajo 1', 'en la lista de personas, el botón dice cuántos documentos vencen pronto');
    await titular.click('#adm-tablero');
    contiene(await txt(titular, '.alertas-tablero'), 'Vence el documento «Certificado de antecedentes» de Marta Giménez el ' + dmy(enDias(10)) + '.', 'el tablero avisa el documento por vencer');
    await titular.click('.alertas-tablero button[data-tab="personas"]');
    await titular.waitForSelector('#legajo');
    const certId = String(srv.M.documentos.find(d => d.tipo === 'Certificado de antecedentes').id), dniId = String(srv.M.documentos.find(d => d.tipo === 'DNI').id);
    await titular.click('#doc-editar-' + certId);
    igual(await titular.inputValue('#doc-tipo'), 'Certificado de antecedentes', 'al cambiar un documento, el formulario trae lo que tenía');
    await titular.fill('#doc-vence', enDias(200));
    igual(await pulsar(titular, '#btn-documento'), 'Documento actualizado.', 'renovado, con la fecha nueva');
    contiene(await txt(titular, '#doc-' + certId), 'Vigente hasta el ' + dmy(enDias(200)), 'deja de estar por vencer');
    igual(srv.M.documentoFotos.filter(f => !f.quitada).length, 1, 'y la foto que tenía queda');
    await titular.click('#doc-quitar-' + dniId);
    igual(await pulsar(titular, '#doc-quitar-si'), 'Documento quitado del legajo.', 'un documento se quita con confirmación');
    igual(await titular.locator('#doc-' + dniId).count(), 0, 'y deja de verse');
    await cap(titular, '33b-legajo', { fullPage: true });
    await marta2.evaluate(() => refrescar(true));
    await marta2.click('#btn-configuracion');
    await marta2.waitForSelector('#mi-legajo');
    contiene(await txt(marta2, '#mi-legajo'), conGuiones(cuilMarta), 'cada persona ve su legajo en Configuración, con su CUIL');
    contiene(await txt(marta2, '#mi-legajo .lista-docs'), 'Certificado de antecedentesVigente hasta el ' + dmy(enDias(200)), 'y sus documentos');
    igual(await marta2.locator('#mi-legajo #lg-cuil, #mi-legajo [id^="doc-ver-"], #mi-legajo [id^="doc-editar-"]').count(), 0, 'sin cambiar el CUIL ni ver las fotos');
    await marta2.fill('#ml-t-cal', '39');
    igual(await pulsar(marta2, '#btn-mi-legajo'), 'Tus datos quedaron guardados.', 'actualiza su talle');
    igual([srv.M.legajos.find(l => l.persona_id === persona('Marta').id).calzado, srv.M.legajos.find(l => l.persona_id === persona('Marta').id).cuil], ['39', cuilMarta], 'y el CUIL queda como estaba');
    await marta2.fill('#ml-em-tel', '');
    await marta2.click('#btn-mi-legajo');
    igual(await txt(marta2, 'form[data-form="mi-legajo"] .error'), 'Completá el nombre y el teléfono del contacto de emergencia.', 'el contacto de emergencia va completo');
    igual(await marta2.evaluate(id => llamar('legajo_guardar', { p: { persona: id, talles: { superior: 'S' } } }).then(r => r.error), String(persona('Ramón').id)), 'No tenés permiso para hacer esto.', 'ni el legajo de otra persona');
    await marta2.click('#config-volver');
    await marta2.waitForSelector('#tab-cronograma');
    await ingresar(diego, '28999111', 'diego-2026');
    await diego.waitForSelector('.titulo-pagina h1');
    await diego.selectOption('#hp-persona', martaId);
    await diego.waitForSelector('#ficha .datos-legajo');
    contiene(await txt(diego, '#ficha .datos-legajo'), 'Contacto de emergenciaRosa Giménez (madre), 261 555-1234', 'supervisión ve el contacto de emergencia en el historial');
    contiene(await txt(diego, '#ficha .datos-legajo'), 'TallesRemera M, pantalón 42, calzado 39', 'y los talles');
    igual(await diego.evaluate(() => [S.legajos.every(l => !('cuil' in l)), S.documentos.length]), [true, 0], 'sin el CUIL ni los documentos');

    /* ---------- Registro de cambios, copia de los datos y alta desde una planilla ---------- */
    await titular.click('#adm-registro');
    await titular.waitForSelector('#registro .reg');
    const regPrimera = await txt(titular, '#registro .reg >> nth=0');
    igual([regPrimera.indexOf('Actualizó su legajo: talles') >= 0, regPrimera.indexOf('Marta Giménez') >= 0], [true, true], 'el registro muestra lo último primero, con quién lo hizo');
    contiene(await txt(titular, '#registro'), 'Dio de baja a Inés Vidal.Estela Funes', 'y lo de antes');
    contiene(await txt(titular, '#registro'), 'Cambió la clave inicial.Inés Vidal', 'cada cambio con su autor');
    contiene(await txt(titular, '#registro'), 'hora extra verificada, 40 min.Diego Rojas, desde Supervisión', 'y también lo que resolvió supervisión');
    igual(await titular.locator('#registro .reg-dia').first().textContent(), 'Hoy, ' + 'martes 1 de diciembre', 'agrupado por día');
    await cap(titular, '33-registro', { fullPage: true });
    const [copia] = await Promise.all([titular.waitForEvent('download'), titular.click('#btn-copia')]);
    igual(copia.suggestedFilename(), 'copia-plataforma-' + srv.hoy() + '.xlsx', 'descarga una copia de los datos en Excel');
    const pc = leerPlanilla(fs.readFileSync(await copia.path()));
    igual(Object.keys(pc.hojas), ['Personas', 'Legajos', 'Documentos', 'Sedes', 'Asignaciones', 'Turnos', 'Fichajes', 'Ausencias', 'Pedidos', 'Novedades', 'Comunicados', 'Categorías', 'Registro'], 'con una hoja por tema');
    igual([Object.values(pc.hojas.Legajos.celdas).indexOf(conGuiones(cuilMarta)) >= 0, Object.values(pc.hojas.Documentos.celdas).indexOf('Certificado de antecedentes') >= 0, pc.hojas.Documentos.filas],
      [true, true, 2], 'con los legajos y los documentos vigentes');
    contiene(await txt(titular, '#registro'), 'Cambió el legajo de Marta Giménez: CUIL, contacto de emergencia y talles', 'el registro dice qué cambió del legajo, sin los datos');
    contiene(await txt(titular, '#registro'), 'Cargó el documento «Certificado de antecedentes» en el legajo de Marta Giménez, vence el ' + dmy(enDias(10)) + ' (con foto)', 'y cada documento');
    contiene(await txt(titular, '#registro'), 'Actualizó su legajo: talles', 'también lo que cambió la persona');
    igual([pc.hojas.Personas.filas, pc.hojas.Sedes.filas, pc.hojas.Asignaciones.filas, pc.hojas.Turnos.filas, pc.hojas.Fichajes.filas],
      [srv.M.personas.length + 1, srv.M.sedes.length + 1, srv.M.asignaciones.length + 1, srv.M.jornadas.length + 1, srv.M.marcas.length + 1], 'y todas las filas que guarda el servidor');
    const valores = h => Object.values(pc.hojas[h].celdas);
    igual([valores('Personas').indexOf('30111222') >= 0, valores('Fichajes').indexOf('Lejos de la sede') >= 0, valores('Fichajes').indexOf('El de otra persona') >= 0, valores('Turnos').indexOf('Inasistencia') >= 0],
      [true, true, true, true], 'los DNI, cómo se fichó cada vez y el estado de cada turno');
    await titular.click('#adm-personas');
    const [modelo] = await Promise.all([titular.waitForEvent('download'), titular.click('#btn-alta-modelo')]);
    const pm = leerPlanilla(fs.readFileSync(await modelo.path()));
    igual([modelo.suggestedFilename(), pm.hojas.Personas.celdas.A1, pm.hojas.Personas.celdas.F1, pm.hojas.Personas.celdas.M1, Object.keys(pm.hojas)],
      ['alta-de-personas.xlsx', 'DNI', 'Días', 'Ingreso', ['Personas', 'Cómo completarla']], 'la planilla modelo trae los títulos y cómo completarla');
    contiene(Object.values(pm.hojas['Cómo completarla'].celdas).join(' '), 'Sedes cargadas: ', 'con las sedes que se pueden usar');
    const cabeza = 'DNI;Nombre;Apellido;Rol;Sede;Días;Entrada;Salida;Modalidad;Valor\n';
    await titular.setInputFiles('#am-archivo', { name: 'altas.csv', mimeType: 'text/csv', buffer: Buffer.from(cabeza + '41000111;Nora;Paz;;Sede Centro;lunes a viernes;07:00;11:00;por hora;7000\n30111222;Marta;Giménez;;;;;;;\n41000222;Juan;Rey;supervisión;Sede Sur;lun-vie;8;12;fijo;900000\n') });
    await titular.waitForSelector('.tabla-alta');
    contiene(await txt(titular, '#alta-masiva .nota'), 'Hay 2 filas para corregir', 'una planilla con errores los muestra antes de cargar');
    contiene(await txt(titular, '.tabla-alta tr.con-error >> nth=0'), 'Ya está cargado ese DNI, con Marta Giménez', 'fila por fila');
    igual([await titular.locator('#btn-alta-cargar').count(), srv.M.personas.some(p => p.dni === '41000111')], [0, false], 'y no deja cargar nada');
    await cap(titular, '34-alta-con-errores', { fullPage: true });
    const vm = require('vm'), ctxPl = vm.createContext({ TextEncoder });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'planilla.js'), 'utf8') + '\nthis.xlsx = xlsx;', ctxPl);
    const altas = ctxPl.xlsx([{ nombre: 'Personas', filas: [cabeza.trim().split(';'),
      [41000111, 'Nora', 'Paz', '', 'Sede Centro', 'lunes a viernes', { v: 420, e: 'hora' }, { v: 660, e: 'hora' }, 'por hora', 7000],
      [41000111, 'Nora', 'Paz', '', 'Depósito', 'sábados', { v: 480, e: 'hora' }, { v: 720, e: 'hora' }, 'por hora', 7000],
      [41000222, 'Juan', 'Rey', 'supervisión']] }], { a: 2026, m: 12, d: 1, h: 9, mi: 0 });
    await titular.setInputFiles('#am-archivo', { name: 'altas.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(altas) });
    await titular.waitForSelector('#btn-alta-cargar');
    contiene(await txt(titular, '#alta-masiva .nota'), 'Todo en orden: 2 personas, con 2 asignaciones, para dar de alta.', 'una planilla de Excel sin errores queda lista para cargar');
    igual(await pulsar(titular, '#btn-alta-cargar'), 'Listo: 2 personas dadas de alta, con 2 asignaciones. Cada una entra con su DNI y la clave inicial.', 'da de alta a todos de una vez');
    const nora = persona('Nora');
    igual([nora.rol, nora.debe_cambiar_clave, persona('Juan').rol, srv.M.asignaciones.filter(a => a.persona_id === nora.id).map(a => [sedeDe('Sede Centro').id === a.sede_id || sedeDe('Depósito').id === a.sede_id, a.ti, a.tf, a.modalidad])],
      ['colaborador', true, 'supervisor', [[true, 420, 660, 'hora'], [true, 480, 720, 'hora']]], 'con su rol y sus asignaciones');
    contiene(await filaT('Nora Paz').textContent(), 'Sin primer ingreso', 'que figuran en Personas, sin su primer ingreso todavía');
    await titular.click('#adm-registro');
    await titular.waitForSelector('#registro .reg');
    contiene(await txt(titular, '#registro .reg >> nth=0'), 'Dio de alta a 2 personas desde una planilla, con 2 asignaciones: Nora Paz y Juan Rey.', 'y en el registro');
    const noraTel = await abrir('Nora');
    await noraTel.goto(srv.url, { waitUntil: 'load' });
    await noraTel.waitForSelector('form[data-form="ingreso"]');
    await ingresar(noraTel, '41000111', 'otra-inicial-1');
    await noraTel.waitForSelector('#cl-nueva');
    contiene(await txt(noraTel, '.acceso-caja'), 'Entraste con la clave inicial.', 'Nora entra con su DNI y la clave inicial, y elige la suya');

    /* ---------- Pedir días: Marta pide un franco y administración lo aprueba ---------- */
    await marta2.evaluate(() => refrescar(true));
    await marta2.click('#tab-cronograma');
    await marta2.waitForSelector('form[data-form="pedido"]');
    await marta2.selectOption('#pd-tipo', 'franco');
    await marta2.fill('#pd-desde', '2026-12-30');
    await marta2.fill('#pd-hasta', '2026-12-29');
    await marta2.click('#btn-pedido');
    igual(await errorEn(marta2, 'form[data-form="pedido"] .error', 'anterior'), 'El último día no puede ser anterior al primero.', 'revisa las fechas antes de mandar el pedido');
    await marta2.fill('#pd-desde', '2026-12-11');
    await marta2.fill('#pd-hasta', '');
    await marta2.fill('#pd-texto', 'Trámite en el banco.');
    igual(await pulsar(marta2, '#btn-pedido'), 'Pedido enviado. La respuesta te llega acá.', 'Marta pide un franco desde su cronograma');
    const pedido = srv.M.pedidosDias[srv.M.pedidosDias.length - 1];
    igual([pedido.persona_id === persona('Marta').id, pedido.tipo, pedido.desde, pedido.hasta, pedido.estado], [true, 'franco', '2026-12-11', '2026-12-11', 'pendiente'], 'el pedido queda en el servidor, esperando respuesta');
    contiene(await txt(marta2, '#mis-pedidos'), 'Franco, el viernes 11 de diciembreTrámite en el banco.Esperando respuesta', 'y lo ve en su lista');
    igual(await sinDesborde(marta2), true, 'el formulario entra en el teléfono');
    await cap(marta2, '35-pedir-dias', { fullPage: true });
    igual(await marta2.evaluate(id => llamar('sup_pedido', { p_id: id, p_accion: 'aprobar' }).then(r => r.error), pedido.id), 'No tenés permiso para hacer esto.', 'un colaborador no se aprueba nada');
    await titular.goto(srv.url + '#supervisor', { waitUntil: 'load' });
    await titular.evaluate(() => refrescar(true));
    await titular.waitForSelector('#pedidos-equipo');
    contiene(await txt(titular, '#pedidos-equipo'), 'Marta GiménezEl viernes 11 de diciembre. Lo pidió el 1 de diciembre. «Trámite en el banco.»', 'supervisión y administración ven el pedido arriba de todo');
    await titular.fill('#pr-' + pedido.id, 'Dale, avisale a tu compañera.');
    igual(await pulsar(titular, '#pa-' + pedido.id), 'Pedido aprobado. La ausencia ya quedó cargada.', 'lo aprueba con una respuesta');
    igual([pedido.estado, pedido.respuesta, srv.M.licencias.some(l => l.persona_id === persona('Marta').id && l.tipo === 'franco' && l.desde === '2026-12-11' && l.hasta === '2026-12-11')],
      ['aprobado', 'Dale, avisale a tu compañera.', true], 'y queda cargado el franco');
    igual(await titular.locator('#pedidos-equipo').count(), 0, 'sin pedidos esperando, la sección no se muestra');
    await marta2.evaluate(() => refrescar(true));
    contiene(await txt(marta2, '#mis-pedidos'), 'Respuesta de Estela Funes: Dale, avisale a tu compañera.Aprobado', 'Marta ve que se lo aprobaron');
    igual((await marta2.$$eval('.sem-carcasa .luz', l => l.map(e => e.getAttribute('aria-label'))))[4], 'Viernes 11: justificado', 'y su cronograma, que muestra la semana que viene, marca el franco');

    /* ---------- Comunicados al equipo ---------- */
    igual(await marta2.evaluate(() => llamar('comunicado_nuevo', { p: { texto: 'Hola' } }).then(r => r.error)), 'No tenés permiso para hacer esto.', 'un colaborador no manda comunicados');
    await titular.selectOption('#co-sede', String(sedeDe('Sede Centro').id));
    await titular.fill('#co-texto', 'El lunes a las 9 llega el camión de insumos.');
    const enviado = await pulsar(titular, '#btn-comunicado');
    const com = srv.M.comunicados[srv.M.comunicados.length - 1], destinos = srv.M.comunicadoDestinos.filter(d => d.comunicado_id === com.id);
    igual([enviado, com.sede_id, destinos.some(d => d.persona_id === persona('Marta').id), destinos.some(d => d.persona_id === persona('Estela').id)],
      ['Comunicado enviado a ' + destinos.length + ' personas.', sedeDe('Sede Centro').id, true, false], 'administración manda un comunicado a Sede Centro: le llega a quien trabaja ahí, no a quien lo manda');
    contiene(await txt(titular, '#co-' + com.id), 'Para Sede CentroEl lunes a las 9 llega el camión de insumos.Estela Funes, administración, hoy a las', 'y lo ve en su lista');
    contiene(await txt(titular, '#co-' + com.id), 'Todavía no lo leyó nadie.', 'con quién falta leerlo');
    await marta2.evaluate(() => refrescar(true));
    await marta2.click('#tab-hoy');
    contiene(await txt(marta2, '.comunicado'), 'Comunicado de Estela Funes, administraciónEl lunes a las 9 llega el camión de insumos.Hoy a las', 'Marta lo ve arriba de su día');
    await cap(marta2, '36-comunicado', { fullPage: true });
    igual(await pulsar(marta2, '.comunicado [data-a="comunicado-leido"]'), 'Gracias. Quedó registrado que lo leíste.', 'y confirma que lo leyó');
    igual([destinos.find(d => d.persona_id === persona('Marta').id).leido != null, await marta2.locator('.comunicado').count()], [true, 0], 'el servidor guarda cuándo lo leyó y deja de mostrárselo arriba');
    igual(await marta2.evaluate(() => S.comunicados.every(x => x.destinos.length === 1 && x.destinos[0] === S.yo.id)), true, 'un colaborador no recibe a quién más le llegó');
    await titular.evaluate(() => refrescar(true));
    contiene(await txt(titular, '#co-' + com.id), 'Lo leyó 1 de ' + destinos.length + '.', 'administración ve que Marta ya lo leyó');
    const copiaCom = await titular.evaluate(async () => { const r = await llamar('admin_copia', {}); const h = planillaCopia(r); return [r.comunicados.length, r.comunicados[0].leyeron, r.pedidos.length > 0, h.find(x => x.nombre === 'Comunicados').filas.length]; });
    igual(copiaCom, [1, 1, true, 2], 'la copia de los datos suma los comunicados y los pedidos');
    await titular.click('#cr-' + com.id);
    igual(await pulsar(titular, '#cr-si-' + com.id), 'Comunicado retirado. Ya no lo ve quien no lo leyó.', 'lo retira');
    igual([com.retirado != null, (await txt(titular, '#co-' + com.id)).indexOf('Retirado.') >= 0], [true, true], 'y queda como retirado');
    await marta2.evaluate(() => refrescar(true));
    igual(await marta2.evaluate(() => S.comunicados.length), 0, 'retirado, deja de llegarle a quien lo recibió');

    /* ---------- Tablero del dueño, informe para el cliente y novedades para el estudio ---------- */
    await titular.goto(srv.url + '#administracion', { waitUntil: 'load' });
    await titular.click('#adm-tablero');
    await titular.waitForSelector('#tablero');
    igual(await titular.locator('#tablero .cifra-t').allTextContents(), ['Trabajando ahora', 'Cobertura del mes', 'Faltas sin justificar', 'Horas extra', 'Cumplido del mes'], 'el dueño ve cómo viene el mes en el tablero');
    igual(await titular.locator('#tablero-sedes tbody th').allTextContents(), srv.M.sedes.filter(x => x.activa).map(x => x.nombre).sort((a, b) => a.localeCompare(b, 'es')), 'con una fila por sede');
    await cap(titular, '37-tablero', { fullPage: true });
    await titular.selectOption('#inf-sede', String(sedeDe('Sede Centro').id));
    const [inf] = await Promise.all([titular.waitForEvent('download'), titular.click('#btn-informe')]);
    const pinf = leerPlanilla(fs.readFileSync(await inf.path()));
    const mesAnt = await titular.evaluate(() => mesAnterior(mesDe(S.hoy)));
    igual([await titular.inputValue('#inf-mes'), inf.suggestedFilename(), pinf.hojas.Resumen.celdas.B2, Object.keys(pinf.hojas)], [mesAnt, 'cumplimiento-sede-centro-' + mesAnt + '.xlsx', 'Sede Centro', ['Resumen', 'Día por día', 'Ausencias', 'Novedades']],
      'el informe de cumplimiento de Sede Centro, para el cliente: propone el mes cerrado');
    await titular.click('#adm-preliquidacion');
    const [est] = await Promise.all([titular.waitForEvent('download'), titular.click('#btn-estudio')]);
    const pest = leerPlanilla(fs.readFileSync(await est.path())), hest = pest.hojas['Novedades del mes'];
    igual([est.suggestedFilename(), Object.values(hest.celdas).indexOf('30111222') >= 0], ['novedades-estudio-' + srv.hoy().slice(0, 7) + '.xlsx', true], 'las novedades para el estudio llevan el DNI de cada persona');

    /* ---------- Fichar sin señal ---------- */
    /* En el teléfono registrado de Marta, con el reloj del teléfono igual al del servidor de pruebas, como en la realidad. */
    const alinear = page => page.clock.setSystemTime(new Date(Date.now() + srv.M.desfase));
    const en = (hhmm, f) => Date.parse(f + 'T' + hhmm + ':00-03:00');
    /* Minutos desde el comienzo del día, redondeados: el reloj del teléfono y el del servidor de pruebas difieren en milisegundos. */
    const minutos = (ms, f) => Math.round((ms - en('00:00', f)) / 60000);
    await aLas('07:58', '2026-12-02');
    await alinear(marta2);
    await marta2.reload({ waitUntil: 'load' });
    await marta2.waitForSelector('#btn-entrada');
    igual(await marta2.evaluate(() => { const g = JSON.parse(localStorage.getItem('plataforma-guardado')).o; return g.jornadas.length > 0 && g.jornadas.every(j => j.c === S.yo.id) && !('bitacora' in g) && !('marcas' in g); }), true,
      'el teléfono guarda el día de Marta para poder abrir sin señal, solo con lo suyo');
    await marta2.context().setOffline(true);
    await marta2.click('#btn-entrada');
    await marta2.waitForSelector('#fichaje-codigo');
    await marta2.fill('#fichaje-codigo', srv.codigo(centro));
    await borrarAviso(marta2);
    await marta2.click('#btn-codigo');
    igual(await aviso(marta2), 'Sin señal: tu entrada de las 07:58 quedó guardada en el teléfono. Se manda sola cuando vuelva la conexión.', 'sin señal, ficha con el código de la pantalla y la entrada queda guardada en el teléfono, con su hora');
    igual([srv.M.marcas.filter(x => x.diferida).length, await marta2.evaluate(() => JSON.parse(localStorage.getItem('plataforma-fichajes')).length)], [0, 1], 'que todavía no llegó al servidor');
    contiene(await txt(marta2, '#fichajes-guardados'), 'Tenés un fichaje guardado en el teléfono. Se manda solo cuando vuelva la señal.', 'su día dice que hay un fichaje esperando señal');
    contiene(await txt(marta2, '#estado-red'), 'Si fichás, queda guardado en el teléfono', 'y el cartel de sin conexión, que puede fichar igual');
    contiene(await txt(marta2, '#pantalla'), 'Llevás', 'la jornada ya se ve en curso');
    await cap(marta2, '38-fichaje-sin-senal');
    await borrarAviso(marta2);
    await marta2.context().setOffline(false);
    igual(await aviso(marta2), 'Volvió la señal: se mandó el fichaje que estaba guardado en el teléfono.', 'al volver la señal, se manda solo');
    let dif = srv.M.marcas[srv.M.marcas.length - 1];
    igual([dif.diferida, dif.tipo, dif.via, dif.codigo_ok, Math.abs(dif.desfase_s) <= 5, minutos(dif.momento, '2026-12-02'), dif.dispositivo], [true, 'entrada', 'codigo', true, true, 478, 'registrado'],
      'el servidor la guarda con la hora en que se fichó, comprueba el código de esa hora y que es su teléfono');
    igual([await marta2.locator('#fichajes-guardados').count(), await marta2.evaluate(() => localStorage.getItem('plataforma-fichajes'))], [0, null], 'y en el teléfono ya no queda nada esperando');

    await aLas('15:02', '2026-12-02');
    await alinear(marta2);
    await marta2.context().setOffline(true);
    await marta2.evaluate(() => { ponerReloj(); render(); });
    await marta2.click('#btn-abrir-cierre');
    await marta2.check('#cierre-ok');
    await marta2.click('#btn-cerrar');
    await marta2.waitForSelector('#fichaje-codigo');
    await marta2.fill('#fichaje-codigo', '000000');
    await borrarAviso(marta2);
    await marta2.click('#btn-codigo');
    igual(await aviso(marta2), 'Sin señal: tu salida quedó guardada en el teléfono. Se manda sola cuando vuelva la conexión.', 'la salida también se guarda sin señal, aunque el código no se pueda comprobar en el momento');
    await marta2.waitForSelector('.cierre-ok');
    igual(await txt(marta2, '.cierre-ok h2'), 'Muy bien, Marta', 'y el cierre de la jornada se ve como siempre');
    await borrarAviso(marta2);
    await marta2.context().setOffline(false);
    igual(await aviso(marta2), 'Volvió la señal: se mandó el fichaje que estaba guardado en el teléfono.', 'con señal, la salida se manda sola');
    dif = srv.M.marcas[srv.M.marcas.length - 1];
    igual([dif.tipo, dif.codigo_ok, turnoDe('Marta', '2026-12-02').cerrada, turnoDe('Marta', '2026-12-02').conf], ['salida', false, true, true], 'el servidor cierra el turno con sus horas confirmadas, pero el código no era el de esa hora');
    await titular.evaluate(() => { location.hash = '#supervisor'; return refrescar(true); });
    const sinSenal = titular.locator('.marca-revisar', { hasText: 'guardado sin señal' });
    await sinSenal.waitFor();
    igual(await sinSenal.locator('.sub').textContent(), 'Fichaje para revisar. Salida del miércoles 2 de diciembre a las 15:02: guardado sin señal, con un código que no era el de esa hora.', 'supervisión lo ve para revisar, con el motivo');
    contiene(await sinSenal.textContent(), 'Marta Giménez', 'y de quién es');
    await cap(titular, '39-revisar-sin-senal');
    await pulsar(titular, sinSenal.locator('button', { hasText: 'Dar por bueno' }));
    igual(dif.revisada, true, 'y lo da por bueno');

    /* Lo que el servidor comprueba de un fichaje guardado sin señal. */
    const diferir = p => marta2.evaluate(x => llamar('fichar_diferido', { p: Object.assign({ uid: crypto.randomUUID(), dispositivo: telefonoId(), equipo: 'Android, Chrome', via: 'codigo', lat: -32.8895, lon: -68.8458, precision: 12, enviado: Date.now() }, x) })
      .then(r => [r.ok, r.error || '', !!r.repetida, !!r.yaEstaba, !!r.revisar]), p);
    await aLas('16:00', '2026-12-03');
    await alinear(marta2);
    await marta2.evaluate(() => refrescar(true));
    const jueves = () => turnoDe('Marta', '2026-12-03');
    igual([jueves().cerrada, jueves().entrada], [true, null], 'el jueves, sin señal durante todo el turno, el servidor lo cierra como inasistencia');
    igual(await diferir({ jornada: String(jueves().id), tipo: 'entrada', codigo: srv.codigoEn(centro, en('07:59', '2026-12-03')), momento: en('07:59', '2026-12-03') }), [true, '', false, false, false],
      'al volver la señal llega la entrada guardada, con el código de esa hora');
    igual(await diferir({ jornada: String(jueves().id), tipo: 'salida', codigo: srv.codigoEn(centro, en('15:01', '2026-12-03')), momento: en('15:01', '2026-12-03'), datos: { conf: true } }), [true, '', false, false, false], 'y la salida');
    igual([jueves().cerrada, minutos(jueves().entrada, '2026-12-03'), minutos(jueves().salida, '2026-12-03'), jueves().conf], [true, 479, 901, true], 'el turno deja de ser inasistencia y queda con sus horas');
    igual(await marta2.evaluate(() => ev(S, S.jornadas.find(j => j.f === '2026-12-03' && j.c === S.yo.id)).estado), 'verde', 'y en su día se ve cumplido');
    const ultima = srv.M.marcas[srv.M.marcas.length - 1];
    igual(await diferir({ uid: ultima.uid, jornada: String(jueves().id), tipo: 'salida', codigo: '111111', momento: en('15:01', '2026-12-03') }), [true, '', true, false, false], 'si el teléfono manda dos veces el mismo fichaje, queda uno solo');
    igual(await diferir({ jornada: String(jueves().id), tipo: 'entrada', codigo: '111111', momento: en('08:30', '2026-12-03') }), [true, '', false, true, false], 'y si la entrada ya estaba, no se repite');
    await aLas('08:05', '2026-12-04');
    await alinear(marta2);
    await marta2.evaluate(() => refrescar(true));
    const adelanta = 10 * 60000;
    igual(await diferir({ jornada: String(turnoDe('Marta', '2026-12-04').id), tipo: 'entrada', codigo: srv.codigo(centro), momento: srv.ahora() + adelanta, enviado: srv.ahora() + adelanta }),
      [true, '', false, false, true], 'con el reloj del teléfono adelantado, el fichaje entra pero queda para revisar');
    dif = srv.M.marcas[srv.M.marcas.length - 1];
    igual([minutos(dif.momento, '2026-12-04'), Math.abs(dif.desfase_s - 600) <= 2, dif.codigo_ok], [485, true, true], 'el servidor corrige la hora con lo que adelantaba el reloj y comprueba el código de la hora real');
    await titular.evaluate(() => refrescar(true));
    contiene(await titular.locator('.marca-revisar', { hasText: 'reloj' }).textContent(), 'guardado sin señal, con el reloj del teléfono corrido 10 min', 'supervisión ve por qué');
    igual(await diferir({ jornada: String(turnoDe('Marta', '2026-12-04').id), tipo: 'salida', codigo: '123456', momento: srv.ahora() - 4 * 86400000 }),
      [false, 'Ese fichaje quedó guardado en el teléfono hace más de tres días. Pedile a tu supervisor que cargue las horas.', false, false, false], 'lo guardado hace más de tres días ya no entra: lo carga supervisión');

    /* ---------- Quién puede cubrir una falta ---------- */
    await aLas('13:20', '2026-12-04');
    await elegirClave(noraTel, 'nora-2026');
    await noraTel.waitForSelector('.telefono');
    await diego.goto(srv.url + '#supervisor', { waitUntil: 'load' });
    await diego.evaluate(() => refrescar(true));
    const urgLucia = diego.locator('#urgente .renglon', { hasText: 'Lucía Paredes' });
    await urgLucia.waitFor();
    contiene(await urgLucia.textContent(), 'Turno de 13:00 a 17:00. Sin ingresar, 20 min de demora.', 'Lucía no llegó a su turno de la tarde en Sede Centro');
    await urgLucia.locator('button', { hasText: 'Buscar quién cubra' }).click();
    await diego.waitForSelector('#cubrir');
    igual([await txt(diego, '#cubrir-titulo'), await diego.inputValue('#cub-desde'), await diego.inputValue('#cub-hasta')], ['Quién puede cubrir a Lucía Paredes', '14:15', '17:00'],
      'supervisión busca quién la cubra, desde que alguien alcanza a llegar');
    igual(await diego.locator('#cub-candidatos .nombre').allTextContents(), ['Nora PazConoce la sede', 'Ramón Ortiz'], 'propone primero a quien conoce la sede; Marta no aparece: trabaja hasta las 15:00');
    igual(await diego.locator('#cub-candidatos .sub').allTextContents(), ['Hoy no trabaja. Es de esta sede.', 'Hoy no trabaja. Su sede es Depósito, a 5,8 km.'],
      'con el motivo de cada una: a la mañana faltaron, y una inasistencia no las cuenta como ocupadas');
    await diego.fill('#cub-desde', '15:00');
    igual(await diego.locator('#cub-candidatos .nombre').allTextContents(), ['Nora PazConoce la sede', 'Marta GiménezConoce la sede', 'Ramón Ortiz'], 'desde las 15:00, Marta también puede');
    igual(await txt(diego, '#cub-c-' + persona('Marta').id + ' .sub'), 'Hoy está en esta sede hasta las 15:00. Con este turno suma 9 h hoy: pasa su tope de 5 h.', 'porque termina su turno ahí mismo, aunque pasaría su tope');
    contiene(await txt(diego, '#cubrir .nota.info'), 'Quien acepta cobra por hora lo que vale una hora de este turno. Administración lo puede cambiar.', 'supervisión no ve importes, pero sí la regla');
    const turnoLucia = srv.M.jornadas.find(j => j.persona_id === persona('Lucía').id && j.f === '2026-12-04' && j.sede_id === Number(centro));
    igual(await marta2.evaluate(id => llamar('reemplazo_ofrecer', { p: { jornada: id, persona: '1', ti: 900, tf: 1020 } }).then(r => r.error), String(turnoLucia.id)), 'No tenés permiso para hacer esto.', 'un colaborador no ofrece turnos');
    igual(await pulsar(diego, '#cub-of-' + persona('Nora').id), 'Se lo ofreciste a Nora Paz: lo ve al abrir la aplicación y, si activó los avisos, también en el teléfono.', 'se lo ofrece a Nora');
    await pulsar(diego, '#cub-of-' + persona('Marta').id);
    igual(srv.M.reemplazos.map(z => [z.persona_id === persona('Nora').id || z.persona_id === persona('Marta').id, z.ti, z.tf, z.ofrecido_por === persona('Diego').id, z.estado]), [[true, 900, 1020, true, 'pendiente'], [true, 900, 1020, true, 'pendiente']],
      'y también a Marta: las dos propuestas quedan en el servidor');
    await noraTel.evaluate(() => refrescar(true));
    await noraTel.waitForSelector('.reemplazo');
    igual([await txt(noraTel, '.cierre-ok h2'), await txt(noraTel, '.cierre-ok .resultado')], ['Turno sin registrar, Nora', 'Inasistencia, turno de 07:00 a 11:00 en Sede Centro'],
      'un turno que terminó sin entrada no agradece una salida que no hubo');
    igual([await txt(noraTel, '.reemplazo .com-texto'), await txt(noraTel, '.reemplazo .sub')], ['Hoy de 15:00 a 17:00 en Sede Centro.', 'Te lo ofrece Diego Rojas. Se paga por hora. Si aceptás, el turno queda en tu día y fichás como siempre.'],
      'Nora ve la propuesta arriba de su día');
    igual(await sinDesborde(noraTel), true, 'y entra en su teléfono');
    await cap(noraTel, '40-propuesta-de-reemplazo');
    igual(await pulsar(noraTel, '.reemplazo [data-a="reemplazo-si"]'), 'Listo: el turno es tuyo. Ya está en tu día: fichá como siempre al llegar.', 'la acepta');
    const asigNora = srv.M.asignaciones[srv.M.asignaciones.length - 1], baseLucia = srv.M.asignaciones.find(a => a.id === turnoLucia.asignacion_id);
    igual([asigNora.persona_id === persona('Nora').id, asigNora.reemplaza === turnoLucia.id, asigNora.modalidad, asigNora.valor === baseLucia.valor, asigNora.desde, asigNora.hasta, asigNora.ti, asigNora.tf],
      [true, true, 'hora', true, '2026-12-04', '2026-12-04', 900, 1020], 'queda una asignación de un día, por hora, al valor de la hora del turno que cubre');
    igual([srv.M.jornadas.some(j => j.asignacion_id === asigNora.id && j.f === '2026-12-04'), srv.M.reemplazos.map(z => z.estado)], [true, ['aceptado', 'cubierto']], 'con su turno armado, y la propuesta a Marta se cierra');
    contiene(await txt(noraTel, '#pantalla'), 'Sede Centro15:00 a 17:00. Turno sin empezarSede CentroTu turno es de 15:00 a 17:00.Marcar entrada', 'Nora ve el turno en su día, listo para marcar la entrada');
    await marta2.evaluate(() => refrescar(true));
    igual(await marta2.locator('.reemplazo').count(), 0, 'a Marta ya no le queda nada para responder');
    await diego.evaluate(() => refrescar(true));
    contiene(await urgLucia.textContent(), 'Lo cubre Nora Paz de 15:00 a 17:00.', 'supervisión ve que ya tiene quién la cubra');
    contiene(await diego.locator('#equipo-hoy .renglon', { hasText: 'Nora Paz15:00 a 17:00' }).textContent(), 'Turno sin empezar. Es reemplazo de Lucía Paredes el 4 de diciembre.', 'y el turno de Nora en el equipo de hoy');
    await cap(diego, '41-quien-cubre', { fullPage: true });
    await titular.goto(srv.url + '#administracion', { waitUntil: 'load' });
    await titular.evaluate(() => refrescar(true));
    await titular.click('#adm-registro');
    await titular.waitForSelector('#registro .reg');
    contiene(await txt(titular, '#registro'), 'Nora Paz cubre a Lucía Paredes', 'el reemplazo queda en el registro');
    await titular.click('#adm-personal');
    contiene(await titular.locator('tr', { has: titular.locator('#a-valor-' + asigNora.id) }).textContent(), 'Reemplazo de Lucía Paredes el 4 de diciembre', 'y en Asignaciones, donde administración le puede cambiar el valor');
    await urgLucia.locator('button', { hasText: 'Ver el reemplazo' }).click();
    await diego.click('#cub-propuestas button:has-text("Cancelar el reemplazo")');
    igual(await pulsar(diego, '#cub-can-si'), 'Reemplazo cancelado. Le avisamos a Nora Paz.', 'supervisión cancela el reemplazo antes de que empiece');
    igual([asigNora.activa, srv.M.jornadas.some(j => j.asignacion_id === asigNora.id), srv.M.reemplazos[0].estado], [false, false, 'cancelado'], 'su asignación queda inactiva y el turno se quita');
    await noraTel.evaluate(() => refrescar(true));
    igual(await txt(noraTel, '.reemplazo .com-de'), 'Ya no hace falta que cubras el turno', 'Nora se entera en su día');
    await pulsar(diego, '#cub-of-' + persona('Nora').id);
    await noraTel.evaluate(() => refrescar(true));
    igual(await pulsar(noraTel, '.reemplazo [data-a="reemplazo-no"]'), 'Gracias por avisar. Supervisión ya lo sabe.', 'si le vuelven a ofrecer y no puede, lo dice');
    await diego.evaluate(() => refrescar(true));
    contiene(await txt(diego, '#cub-propuestas'), 'Nora PazNo puedeDe 14:15 a 17:00. No puede.', 'y supervisión lo ve');

    if (errores.length) { mal += errores.length; console.log('Errores en la página:\n' + errores.join('\n')); }
  } finally {
    await browser.close();
    await srv.cerrar();
  }
  console.log(ok + ' correctas, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})().catch(e => { console.error('ERROR', e); process.exit(1); });
