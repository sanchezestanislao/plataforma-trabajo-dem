'use strict';

/* Versión real: ingreso con DNI, datos en el servidor y fichaje verificado. Solo va en el sitio publicado.
   Las reglas siguen en logica.js y las pantallas en vistas.js; acá está todo lo que habla con el servidor.
   Cada cambio corre primero sobre una copia del estado con las reglas de siempre (para validar sin esperar),
   después se manda al servidor, y la pantalla se vuelve a dibujar con lo que el servidor devuelve. */

const API = (function () {
  /* En la computadora de desarrollo el servidor de pruebas atiende en la misma dirección que la página. */
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  return { url: local ? location.origin : CONFIG.url, clave: CONFIG.clave };
})();
const CLAVE_SESION = 'plataforma-sesion';
const CLAVE_TELEFONO = 'plataforma-telefono';
/* Para fichar sin señal: lo último que mandó el servidor de la propia persona, para abrir sin conexión, y los fichajes
   que esperan señal para salir. */
const CLAVE_GUARDADO = 'plataforma-guardado';
const CLAVE_FICHAJES = 'plataforma-fichajes';
const CLAVE_PANTALLA = 'plataforma-pantalla';
const CLAVE_PANTALLA_DATOS = 'plataforma-pantalla-datos';
const ROLES = { colaborador: 'Colaborador', supervisor: 'Supervisión', admin: 'Administración' };
const SUPERADMIN = 'Superadministrador';
/* Qué puede hacer administración con cada persona en Personas. Al superadministrador lo cambia solo su propia cuenta,
   y ni él puede darse de baja o cambiarse el rol. La propia clave se cambia desde Configuración. */
function permisosPersona(yo, c) {
  const propia = c.id === yo.id, ajena = !!c.superadmin && !propia;
  return { editar: !ajena, rol: !c.superadmin, baja: !propia && !c.superadmin, clave: !propia && !c.superadmin, telefono: !ajena };
}
const VERIFICACION = { pantalla: 'QR que cambia, en una pantalla de la sede', impreso: 'QR impreso, siempre el mismo', ubicacion: 'Solo la ubicación del teléfono' };

let sesion = null;
let renovando = null;
let fase = 'cargando';              /* cargando | sin-red | instalar | ingreso | clave | app | pantalla */
let ocupado = false;
let sondeo = null;
let dibujoPendiente = false;
let qrEnMano = null;                /* QR leído con la cámara del teléfono, que llegó como enlace */
const R = { error: '', dni: '', sinRed: false, claveVoluntaria: false, yo: null };
let geo = { pos: null, estado: 'sin', espera: null };
let cam = { stream: null, detector: null, lazo: null, leyendo: false };
let pan = { token: null, paso: -1, desfase: 0, sinRed: false };

/* ---------- Servidor ---------- */

function leerSesion() {
  try {
    const o = JSON.parse(localStorage.getItem(CLAVE_SESION) || 'null');
    return o && o.access_token && o.refresh_token ? o : null;
  } catch (e) { return null; }
}
function guardarSesion(o) {
  /* El vencimiento se cuenta con el reloj de este teléfono, que puede estar mal puesto: por eso no se usa la hora que informa el servidor. */
  /* `quien` es la persona de esta sesión: con ella se reconoce lo que quedó guardado en el teléfono para abrir sin señal. */
  sesion = o ? { access_token: o.access_token, refresh_token: o.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (o.expires_in || 3600), quien: o.quien || (sesion && sesion.quien) || null } : null;
  try {
    if (sesion) localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion)); else localStorage.removeItem(CLAVE_SESION);
  } catch (e) { /* sin almacenamiento, la sesión dura lo que dure la página */ }
}
async function pedir(ruta, cuerpo, token, metodo) {
  const cab = { apikey: API.clave, 'Content-Type': 'application/json' };
  if (token) cab.Authorization = 'Bearer ' + token;
  const r = await fetch(API.url + ruta, { method: metodo || 'POST', headers: cab, body: JSON.stringify(cuerpo || {}) });
  let j = null;
  try { j = await r.json(); } catch (e) { /* respuesta sin cuerpo */ }
  return { status: r.status, ok: r.ok, j: j };
}
/* La llave de la sesión dura una hora: se renueva sola, de a un pedido por vez. Si mientras tanto la persona salió (o la
   sesión cambió), lo que llega no la vuelve a abrir. */
function renovar() {
  if (!sesion) return Promise.resolve(null);
  if (!renovando) {
    const vieja = sesion.refresh_token;
    const p = (async () => {
      const r = await pedir('/auth/v1/token?grant_type=refresh_token', { refresh_token: vieja });
      if (!sesion || sesion.refresh_token !== vieja) return sesion ? sesion.access_token : null;
      if (r.ok && r.j && r.j.access_token) { guardarSesion(r.j); return sesion.access_token; }
      if (r.status >= 400 && r.status < 500 && r.status !== 429) { guardarSesion(null); return null; }
      throw new Error('servidor');
    })();
    renovando = p;
    const soltar = () => { if (renovando === p) renovando = null; };
    p.then(soltar, soltar);
  }
  return renovando;
}
async function llaveVigente() {
  if (!sesion) return null;
  if (sesion.expires_at - 90 > Date.now() / 1000) return sesion.access_token;
  return renovar();
}
const CLAVE_RESTABLECIDA = 'Te restablecieron la clave. Ingresá con tu DNI y la clave que te dieron.';
/* Llama a una función del servidor. Devuelve siempre un objeto con `ok`; si el servidor manda el estado nuevo, lo adopta. */
async function llamar(nombre, args, sinSesion) {
  try {
    let llave = sinSesion ? null : await llaveVigente();
    if (!sinSesion && !llave) { alIngreso('Tu sesión se cerró. Ingresá de nuevo.'); return { ok: false, error: '' }; }
    let r = await pedir('/rest/v1/rpc/' + nombre, args, llave);
    if (r.status === 401 && llave) {
      llave = await renovar();
      if (!llave) { alIngreso('Tu sesión se cerró. Ingresá de nuevo.'); return { ok: false, error: '' }; }
      r = await pedir('/rest/v1/rpc/' + nombre, args, llave);
    }
    /* Un error del propio servidor (caído o en mantenimiento) se trata igual que la falta de señal. */
    R.sinRed = r.status >= 500;
    const j = r.j;
    if (r.ok) {
      if (j && j.estado) adoptar(j.estado);
      return j && typeof j === 'object' && 'ok' in j ? j : { ok: true, dato: j };
    }
    if (r.status >= 500) return { ok: false, error: 'El servidor no responde. Probá de nuevo en un momento.', red: true };
    const cod = j && j.code;
    if (cod === 'DEM02' || r.status === 401) { alIngreso(cod === 'DEM02' ? j.message : 'Tu sesión se cerró. Ingresá de nuevo.'); return { ok: false, error: '' }; }
    if (cod === 'DEM03' && fase === 'app') { alIngreso(CLAVE_RESTABLECIDA); return { ok: false, error: '' }; }
    if (cod === 'DEM03') { fase = 'clave'; R.claveVoluntaria = false; return { ok: false, error: j.message }; }
    if (cod === 'DEM01' || cod === 'DEM04') return { ok: false, error: j.message };
    return { ok: false, error: 'No se pudo completar. Probá de nuevo en un momento.' };
  } catch (e) {
    R.sinRed = true;
    return { ok: false, error: 'Sin conexión. Revisá tu señal y probá de nuevo.', red: true };
  }
}
function alIngreso(mensaje) {
  guardarSesion(null);
  cerrarCamara();
  /* Las fotos de una novedad sin mandar y las que se trajeron para ver no quedan para quien entre después, ni lo guardado
     para abrir sin señal. Los fichajes sin mandar sí quedan: se mandan cuando esa persona vuelva a entrar. */
  soltarFotos();
  soltarFotosDoc();
  try { localStorage.removeItem(CLAVE_GUARDADO); } catch (e) { /* sin almacenamiento no había nada guardado */ }
  S = null;
  fase = 'ingreso';
  R.error = mensaje || '';
  /* Quien ingrese después arranca en su vista, no en la Configuración que dejó abierta quien salió. */
  if (location.hash === '#configuracion') { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* queda la dirección como estaba */ } }
}

/* ---------- Estado ---------- */

function uiInicial() {
  return { colab: null, tab: 'hoy', cierre: null, recien: null, drafts: {}, casos: {}, detalle: null, descargo: null, festejo: null, errores: {},
    admin: 'tablero', sedeGrilla: null, semana: null, mesLiq: null, fichaje: null, anular: null, vinculo: null, vinculada: null, pasar: null, semanaC: null, qrSede: null, cambiarInicial: false, editar: null };
}
const JORNADA_BASE = { entrada: null, salida: null, metodoIn: null, metodoOut: null, cerrada: false, conf: false, decl: null, rev: null, salidaVal: null, justif: null, descargo: null, lic: null, guion: null, manual: true, tocada: true };
/* Arma el estado que usan las reglas y las vistas a partir de lo que manda el servidor. */
function adoptar(o, delTelefono) {
  if (!o || !o.yo) return;
  /* Con la aplicación abierta, que pida cambiar la clave quiere decir que se la restablecieron: esa sesión ya se cerró. */
  if (o.yo.debeCambiarClave && fase === 'app') { alIngreso(CLAVE_RESTABLECIDA); return; }
  if (o.yo.debeCambiarClave) { R.yo = o.yo; S = null; fase = 'clave'; R.claveVoluntaria = false; return; }
  const ui = S && S.ui ? S.ui : uiInicial();
  const p = o.hoy.split('-').map(Number);
  S = {
    v: VERSION, real: true, rng: 1, sig: 1,
    yo: o.yo, hoy: o.hoy, ahora: o.ahora, ts: o.ts, recibido: Date.now(),
    /* Diferencia entre la hora de Mendoza y la hora universal, tomada de lo que informa el servidor. */
    desfase: Date.UTC(p[0], p[1] - 1, p[2]) + o.ahora * 60000 - Math.floor(o.ts / 60000) * 60000,
    P: Object.assign({ advertencia: 2 }, o.P), ref: o.ref || { hora: 0, fijo: 0 },
    sedes: o.sedes || [], colabs: o.colabs || [],
    asigs: (o.asigs || []).map(a => Object.assign({}, a, { desde: a.desde || null, hasta: a.hasta || null, reemplaza: (o.asigsReemplazo || {})[a.id] || null })),
    franjas: o.franjas || [], licencias: o.licencias || [], feriados: o.feriados || [],
    jornadas: (o.jornadas || []).map(j => Object.assign({}, JORNADA_BASE, j)),
    novedades: o.novedades || [], bitacora: o.bitacora || [], avisos: o.avisos || [], marcas: unirMarcas(o.marcas || [], o.diferidas || []),
    sueldos: o.sueldos || {}, categorias: o.categorias || [],
    pedidos: o.pedidos || [], presentismo: 'presentismo' in o ? o.presentismo : undefined, comunicados: o.comunicados || [],
    push: o.push || null, sistema: o.sistema || null,
    legajos: o.legajos || [], documentos: o.documentos || [], reemplazos: o.reemplazos || [], sedesGeo: o.sedesGeo || {},
    claveInicial: !!o.claveInicial, ui: ui
  };
  S.ui.colab = o.yo.id;
  const v = S.ui.vinculo, sv = v ? S.sedes.find(x => x.id === v.sede) : null;
  if (sv && (sv.pantallas || []).some(t => (v.antes || []).indexOf(t.id) < 0)) { S.ui.vinculo = null; S.ui.vinculada = v.sede; }
  if (fase !== 'app') S.ui.admin = !S.sedes.length ? 'sedes' : S.colabs.length < 2 ? 'personas' : S.ui.admin;
  fase = 'app';
  if (!delTelefono) guardarParaSinSenal(o);
  aplicarFichajesGuardados();
}
/* Las marcas para revisar: las de siempre y las guardadas sin señal que no se pudieron comprobar (020). */
function unirMarcas(base, diferidas) {
  const todas = {};
  base.forEach(m => { todas[m.id] = m; });
  diferidas.forEach(m => { todas[m.id] = Object.assign({}, todas[m.id] || {}, m); });
  return Object.keys(todas).map(k => todas[k]).sort((a, b) => Number(b.id) - Number(a.id));
}
/* Lleva el reloj de la pantalla con la hora del servidor. Devuelve true si cambió el día. */
function ponerReloj() {
  if (!S || !S.real) return false;
  const d = new Date(S.ts + (Date.now() - S.recibido) + S.desfase);
  const hoy = isoDe(d), cambio = hoy !== S.hoy;
  S.hoy = hoy;
  S.ahora = d.getUTCHours() * 60 + d.getUTCMinutes();
  return cambio;
}
function escribiendo() {
  const a = document.activeElement;
  return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'radio');
}
/* Vuelve a dibujar con datos nuevos sin llevarse puesto lo que la persona tenía a medio cargar en un formulario. */
function dibujarSinPerder() {
  const sucios = {};
  document.querySelectorAll('#vista input[id], #vista textarea[id], #vista select[id]').forEach(el => {
    if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked !== el.defaultChecked) sucios[el.id] = { marcado: el.checked }; }
    else if (el.tagName === 'SELECT') { const o = el.options[el.selectedIndex]; if (o && !o.defaultSelected) sucios[el.id] = { valor: el.value }; }
    else if (el.type !== 'file' && el.value !== el.defaultValue) sucios[el.id] = { valor: el.value };
  });
  render();
  for (const id of Object.keys(sucios)) {
    const el = document.getElementById(id);
    if (!el) continue;
    if ('marcado' in sucios[id]) el.checked = sucios[id].marcado; else el.value = sucios[id].valor;
  }
}
async function refrescar(silencioso) {
  if (fase !== 'app' || ocupado) return;
  /* Primero lo que quedó guardado sin señal, así el estado que vuelve ya lo trae. */
  await mandarFichajesGuardados();
  if (fase !== 'app' || !S) return;
  const r = await llamar('estado');
  if (r.ok && r.dato) adoptar(r.dato);
  else if (!silencioso && r.error) aviso(r.error);
  if (S && S.ui.fichaje && S.ui.fichaje.paso === 'enviando') return;
  if (escribiendo()) dibujoPendiente = true; else dibujarSinPerder();
}
/* Cada medio minuto: el reloj avanza y, si pasó el tiempo, se piden los datos nuevos. No interrumpe a quien está escribiendo. */
async function latido() {
  if (fase !== 'app' || !S || document.hidden || ocupado) return;
  const cambioDia = ponerReloj();
  /* Sin señal, el día se sigue armando en el teléfono y se prueba de nuevo en cada latido. */
  const sinSenal = S.sinSenal || R.sinRed;
  if (sinSenal) completarSinSenal();
  const espera = sinSenal || misFichajesGuardados().length ? 25000 : S.yo.rol === 'colaborador' ? 120000 : S.ui.vinculo ? 20000 : 60000;
  if (cambioDia || Date.now() - S.recibido > espera) await refrescar(true);
  else if (!escribiendo() && !(S.ui.fichaje && S.ui.fichaje.camara)) dibujarSinPerder();
}
/* Corre una tarea contra el servidor sin dejar que se dispare dos veces. */
async function conServidor(tarea) {
  if (ocupado) return;
  ocupado = true;
  document.body.classList.add('ocupado');
  try { await tarea(); } finally {
    ocupado = false;
    document.body.classList.remove('ocupado');
    render();
  }
}
function clonar(o) { return JSON.parse(JSON.stringify(o)); }
function igualJ(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
/* Qué cambió entre el estado A y la copia B, en la forma que espera admin_aplicar. */
function cambiosAdmin(A, B) {
  const o = {};
  const indice = (l, k) => { const m = {}; for (const x of l) m[x[k]] = x; return m; };
  const asig = a => ({ id: a.id, c: a.c, sede: a.sede, dias: a.dias, ti: a.ti, tf: a.tf, modalidad: a.modalidad, valor: a.valor, activa: a.activa, desde: a.desde || null, hasta: a.hasta || null });
  const asA = indice(A.asigs, 'id');
  const asigs = B.asigs.map(asig).filter(a => !asA[a.id] || !igualJ(asig(asA[a.id]), a));
  if (asigs.length) o.asigs = asigs;
  const frA = indice(A.franjas, 'id'), frB = indice(B.franjas, 'id');
  const franjas = B.franjas.filter(x => !frA[x.id] || !igualJ(frA[x.id], x));
  if (franjas.length) o.franjas = franjas;
  const frQ = A.franjas.filter(x => !frB[x.id]).map(x => x.id);
  if (frQ.length) o.franjasQuitar = frQ;
  const liA = indice(A.licencias, 'id'), liB = indice(B.licencias, 'id');
  const lic = B.licencias.filter(x => !liA[x.id]);
  if (lic.length) o.licencias = lic;
  const liQ = A.licencias.filter(x => !liB[x.id]).map(x => x.id);
  if (liQ.length) o.licenciasQuitar = liQ;
  const feA = indice(A.feriados, 'f'), feB = indice(B.feriados, 'f');
  const fer = B.feriados.filter(x => !feA[x.f] || !igualJ(feA[x.f], x));
  if (fer.length) o.feriados = fer;
  const feQ = A.feriados.filter(x => !feB[x.f]).map(x => x.f);
  if (feQ.length) o.feriadosQuitar = feQ;
  /* La regla de la advertencia la guarda admin_sueldos; admin_aplicar conoce las demás. */
  const sinNuevas = P => { const x = Object.assign({}, P); delete x.advertencia; return x; };
  if (!igualJ(sinNuevas(A.P), sinNuevas(B.P))) o.P = sinNuevas(B.P);
  if (A.P.advertencia !== B.P.advertencia) o.reglas = { advertencia: B.P.advertencia };
  if (!igualJ(A.sueldos || {}, B.sueldos || {})) o.sueldos = B.sueldos;
  const caA = indice(A.categorias || [], 'id'), caB = indice(B.categorias || [], 'id');
  const cats = (B.categorias || []).filter(x => !caA[x.id] || !igualJ(caA[x.id], x));
  if (cats.length) o.categorias = cats;
  const caQ = (A.categorias || []).filter(x => !caB[x.id]).map(x => x.id);
  if (caQ.length) o.categoriasQuitar = caQ;
  const coA = indice(A.colabs, 'id');
  const pers = B.colabs.filter(x => coA[x.id] && ((coA[x.id].cat || null) !== (x.cat || null) || (coA[x.id].ingreso || null) !== (x.ingreso || null)))
    .map(x => ({ id: x.id, cat: x.cat || null, ingreso: x.ingreso || null }));
  if (pers.length) o.personasSueldo = pers;
  const avA = indice(A.avisos, 'id');
  const avisos = B.avisos.filter(x => !avA[x.id]).map(x => x.texto);
  if (avisos.length) o.avisos = avisos;
  return o;
}
/* Lo que guarda admin_sueldos: la pestaña Sueldos y la regla de la advertencia. Lo demás va a admin_aplicar. */
const CLAVES_SUELDOS = ['reglas', 'sueldos', 'categorias', 'categoriasQuitar', 'personasSueldo'];
/* Un cambio de administración: `accion` lo aplica sobre una copia y devuelve '' o el error de las reglas. */
async function aplicarAdmin(accion) {
  const X = clonar(S);
  const err = accion(X);
  if (err) return { error: err, avisos: 0 };
  const c = cambiosAdmin(S, X);
  if (!Object.keys(c).length) return { error: '', avisos: 0 };
  const generales = {}, sueldos = {};
  for (const k of Object.keys(c)) (CLAVES_SUELDOS.indexOf(k) >= 0 ? sueldos : generales)[k] = c[k];
  let r = { ok: true };
  if (Object.keys(generales).length) r = await llamar('admin_aplicar', { p: generales });
  if (r.ok && Object.keys(sueldos).length) r = await llamar('admin_sueldos', { p: sueldos });
  return { error: r.ok ? '' : (r.error || 'No se pudo guardar.'), avisos: (c.avisos || []).length };
}

/* ---------- Ingreso, primera configuración y clave ---------- */

function marcaHtml() {
  return '<div class="semaforo-v chico" aria-hidden="true"><span class="foco"></span><span class="foco"></span><span class="foco on verde"></span></div>';
}
function vistaAcceso() {
  if (fase === 'cargando') return '<div class="acceso"><p class="ayuda" role="status">Cargando…</p></div>';
  if (fase === 'sin-red') {
    return '<div class="acceso"><div class="acceso-caja">' + marcaHtml() + '<h1>Sin conexión</h1><p>No pudimos conectar con el servidor. Revisá tu señal y probá de nuevo.</p>' +
      '<button class="btn primario ancho" type="button" data-a="reintentar" id="btn-reintentar">Reintentar</button></div></div>';
  }
  if (fase === 'instalar') {
    return '<div class="acceso"><form class="acceso-caja" data-form="instalar" novalidate>' + marcaHtml() +
      '<h1>Primera configuración</h1><p>Creá la cuenta de administración. Con ella vas a cargar las sedes y dar de alta al resto del equipo.</p>' +
      '<label class="campo" for="ins-codigo">Código de configuración<input type="text" id="ins-codigo" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24"></label>' +
      '<label class="campo" for="ins-dni">Tu DNI<input type="text" id="ins-dni" inputmode="numeric" autocomplete="username" maxlength="12" placeholder="Solo números"></label>' +
      '<label class="campo" for="ins-nombre">Nombre<input type="text" id="ins-nombre" autocomplete="given-name" maxlength="30"></label>' +
      '<label class="campo" for="ins-apellido">Apellido<input type="text" id="ins-apellido" autocomplete="family-name" maxlength="40"></label>' +
      '<label class="campo" for="ins-clave">Elegí tu clave<input type="password" id="ins-clave" autocomplete="new-password" maxlength="72"></label>' +
      '<label class="campo" for="ins-clave2">Repetí la clave<input type="password" id="ins-clave2" autocomplete="new-password" maxlength="72"></label>' +
      '<p class="ayuda">Al menos 8 caracteres. El DNI y esta clave son tu ingreso de ahora en más.</p>' +
      '<p class="error" role="alert">' + esc(R.error) + '</p>' +
      '<button class="btn primario ancho" type="submit" id="btn-instalar">Crear la cuenta de administración</button></form></div>';
  }
  if (fase === 'clave') {
    const n = R.claveVoluntaria && S ? S.yo.nombre : R.yo ? R.yo.nombre : '';
    return '<div class="acceso"><form class="acceso-caja" data-form="clave" novalidate>' + marcaHtml() +
      '<h1>' + (R.claveVoluntaria ? 'Cambiar tu clave' : n ? 'Hola, ' + esc(n) + '. Elegí tu clave' : 'Elegí tu clave') + '</h1>' +
      (R.claveVoluntaria ? '' : '<p>Entraste con la clave ' + (R.yo && R.yo.provisoria ? 'provisoria' : 'inicial') + '. Antes de seguir, elegí una que solo vos conozcas.</p>') +
      '<label class="campo" for="cl-nueva">Clave nueva<input type="password" id="cl-nueva" autocomplete="new-password" maxlength="72"></label>' +
      '<label class="campo" for="cl-repetir">Repetí la clave<input type="password" id="cl-repetir" autocomplete="new-password" maxlength="72"></label>' +
      '<p class="ayuda">Al menos 6 caracteres. Pueden ser números.</p>' +
      '<p class="error" role="alert">' + esc(R.error) + '</p>' +
      '<button class="btn primario ancho" type="submit" id="btn-clave">Guardar mi clave</button>' +
      (R.claveVoluntaria ? '<button class="btn ancho" type="button" data-a="cancelar-clave" id="btn-cancelar-clave">Volver</button>'
        : '<button class="btn ancho" type="button" data-a="salir" id="btn-salir-clave">Salir</button>') +
      '</form></div>';
  }
  return '<div class="acceso"><form class="acceso-caja" data-form="ingreso" novalidate>' + marcaHtml() +
    '<h1>Ingresá a la plataforma</h1>' +
    '<label class="campo" for="in-dni">DNI<input type="text" id="in-dni" inputmode="numeric" autocomplete="username" maxlength="12" placeholder="Solo números" value="' + esc(R.dni) + '"></label>' +
    '<label class="campo" for="in-clave">Clave<input type="password" id="in-clave" autocomplete="current-password" maxlength="72"></label>' +
    '<p class="error" role="alert">' + esc(R.error) + '</p>' +
    '<button class="btn primario ancho" type="submit" id="btn-ingresar">Ingresar</button>' +
    '<p class="ayuda">En tu primer ingreso usá la clave inicial que te dio administración. Si te olvidaste la clave, pedile a administración que la restablezca.</p>' +
    '</form></div>';
}
function errorDeIngreso(r) {
  const c = r.j && (r.j.error_code || r.j.code);
  if (r.status === 429) return 'Demasiados intentos. Esperá un minuto y probá de nuevo.';
  if (c === 'invalid_credentials' || r.status === 400) return 'El DNI o la clave no coinciden.';
  return 'No se pudo ingresar. Probá de nuevo en un momento.';
}
async function ingresar(dni, clave) {
  const d = String(dni || '').replace(/\D/g, '');
  R.dni = d;
  if (!/^\d{6,9}$/.test(d)) { R.error = 'Escribí tu DNI solo con números, sin puntos.'; return; }
  if (!clave) { R.error = 'Escribí tu clave.'; return; }
  let r;
  try { r = await pedir('/auth/v1/token?grant_type=password', { email: d + '@dni.invalid', password: clave }); }
  catch (e) { R.error = 'Sin conexión. Revisá tu señal y probá de nuevo.'; return; }
  if (!r.ok || !r.j || !r.j.access_token) { R.error = errorDeIngreso(r); return; }
  guardarSesion(r.j);
  R.error = '';
  const e = await llamar('estado');
  if (e.ok && e.dato) adoptar(e.dato);
  else if (fase !== 'clave' && fase !== 'ingreso') { R.error = e.error || 'No se pudo cargar. Probá de nuevo.'; fase = 'ingreso'; }
  if (fase === 'app') { programarSondeo(); usarEnlaceQR(); }
}
async function instalar(v) {
  const dni = v.dni.replace(/\D/g, '');
  if (!v.codigo.trim()) { R.error = 'Escribí el código de configuración.'; return; }
  if (!/^\d{6,9}$/.test(dni)) { R.error = 'Escribí tu DNI solo con números, sin puntos.'; return; }
  if (!v.nombre.trim()) { R.error = 'Escribí tu nombre.'; return; }
  if (v.clave.length < 8) { R.error = 'La clave tiene que tener al menos 8 caracteres.'; return; }
  if (v.clave !== v.clave2) { R.error = 'Las dos claves no coinciden.'; return; }
  const r = await llamar('instalar', { p_codigo: v.codigo, p_dni: dni, p_nombre: v.nombre, p_apellido: v.apellido, p_clave: v.clave }, true);
  if (!r.ok) { R.error = r.error || 'No se pudo crear la cuenta.'; return; }
  R.error = '';
  fase = 'ingreso';
  await ingresar(dni, v.clave);
}
async function cambiarClave(nueva, repetir) {
  if (nueva.length < 6) { R.error = 'La clave tiene que tener al menos 6 caracteres.'; return; }
  if (nueva !== repetir) { R.error = 'Las dos claves no coinciden.'; return; }
  let r;
  try {
    const llave = await llaveVigente();
    if (!llave) { alIngreso('Tu sesión se cerró. Ingresá de nuevo.'); return; }
    r = await pedir('/auth/v1/user', { password: nueva }, llave, 'PUT');
  } catch (e) { R.error = 'Sin conexión. Revisá tu señal y probá de nuevo.'; return; }
  if (!r.ok) {
    const c = r.j && (r.j.error_code || r.j.code);
    /* Administración restableció la clave o dio de baja la cuenta mientras estaba abierta. */
    if (r.status === 401 || r.status === 403) { alIngreso('Tu sesión se cerró. Ingresá de nuevo.'); return; }
    /* En el primer ingreso, "es la misma clave" puede ser un intento anterior que guardó la clave y se cortó antes de avisarle
       al servidor: se sigue adelante, y el servidor igual rechaza la clave inicial. */
    if (c !== 'same_password' || R.claveVoluntaria) {
      /* Con la protección de claves filtradas de Supabase, una clave que apareció en filtraciones de otros sitios vuelve
         como weak_password con el motivo «pwned». */
      const motivos = (r.j && r.j.weak_password && r.j.weak_password.reasons) || [];
      R.error = c === 'same_password' ? 'Elegí una clave distinta de la que tenías.'
        : c === 'weak_password' && motivos.indexOf('pwned') >= 0 ? 'Esa clave apareció en filtraciones de datos de otros sitios: no es segura. Elegí otra.'
        : c === 'weak_password' ? 'Esa clave es muy fácil de adivinar. Probá con otra.' : 'No se pudo cambiar la clave. Probá de nuevo.';
      return;
    }
  }
  R.error = '';
  if (R.claveVoluntaria) { R.claveVoluntaria = false; fase = 'app'; aviso('Listo, tu clave quedó cambiada.'); return; }
  const e = await llamar('clave_cambiada');
  if (!e.ok) { R.error = e.error || 'No se pudo terminar el cambio. Probá de nuevo.'; return; }
  if (fase === 'app') { aviso('Listo, tu clave quedó guardada.'); programarSondeo(); usarEnlaceQR(); }
}
async function salir() {
  /* En un equipo compartido, los avisos de quien sale no le llegan a quien entre después. */
  if (R.push && R.push.estado === 'activo') { try { await quitarAvisosDeEsteEquipo(); } catch (e) { /* sin conexión: se intentó */ } }
  R.push = { estado: 'cargando', sincronizado: false };
  const llave = sesion && sesion.access_token;
  alIngreso('');
  R.dni = '';
  clearInterval(sondeo);
  if (llave) { try { await pedir('/auth/v1/logout?scope=local', {}, llave); } catch (e) { /* sin conexión: la sesión ya se borró de este teléfono */ } }
}

/* ---------- Cabecera ---------- */

function rutasPermitidas() {
  if (!S || !S.yo) return ['colaborador'];
  /* Abierta sin señal, solo está lo de la propia persona. */
  if (S.sinSenal) return ['colaborador'];
  if (S.yo.rol === 'admin') return (S.yo.colab ? ['colaborador'] : []).concat(['supervisor', 'administracion']);
  if (S.yo.rol === 'supervisor') return (S.yo.colab ? ['colaborador'] : []).concat(['supervisor']);
  return ['colaborador'];
}
function rutaInicial() { return S.sinSenal ? 'colaborador' : S.yo.rol === 'admin' ? 'administracion' : S.yo.rol === 'supervisor' ? 'supervisor' : 'colaborador'; }
function dibujarCabecera() {
  const nav = $('#nav-roles'), cuenta = $('#cuenta'), red = $('#estado-red');
  if (red) {
    red.hidden = !R.sinRed || fase === 'sin-red';
    red.textContent = S && S.yo && (S.yo.rol === 'colaborador' || S.yo.colab)
      ? 'Sin conexión. Si fichás, queda guardado en el teléfono y se manda solo cuando vuelva la señal.'
      : 'Sin conexión. Lo que ves puede estar desactualizado.';
  }
  if (!nav || !cuenta) return;
  if (fase !== 'app' || !S) { nav.hidden = true; nav.innerHTML = ''; cuenta.innerHTML = ''; return; }
  const nombres = { colaborador: 'Mi jornada', supervisor: 'Supervisión', administracion: 'Administración' };
  const rs = rutasPermitidas(), r = ruta();
  nav.hidden = rs.length < 2;
  nav.innerHTML = rs.map(x => '<a href="#' + x + '"' + (x === r ? ' aria-current="page"' : '') + '>' + nombres[x] + '</a>').join('');
  cuenta.innerHTML = '<span class="cuenta-nombre">' + esc(nombreCompleto(S.yo)) + '</span>' +
    '<a class="enlace" href="#configuracion" id="btn-configuracion"' + (r === 'configuracion' ? ' aria-current="page"' : '') + '>Configuración</a>' +
    '<button class="enlace" type="button" data-a="salir" id="btn-salir">Salir</button>';
}

/* ---------- Configuración: la cuenta y la instalación en este equipo ---------- */

function cuentaConfigHtml() {
  return '<section class="seccion"><h2>Tu cuenta</h2><div class="panel relleno linea-flex">' +
    '<p><span class="nombre">' + esc(nombreCompleto(S.yo)) + '</span><br><span class="sub">' + (S.yo.superadmin ? SUPERADMIN : ROLES[S.yo.rol]) + '</span></p>' +
    '<div class="botones"><button class="btn" type="button" data-a="cambiar-clave" id="btn-cambiar-clave">Cambiar clave</button></div></div>' +
    (S.yo.superadmin ? '<p class="nota info" id="nota-superadmin">Nadie más puede darte de baja ni cambiar tu rol, tus datos o tu clave.</p>' : '') + '</section>';
}
/* Qué puede hacer este equipo con la instalación lo sabe src/sitio.js. */
function instalarConfigHtml() {
  const modo = window.instalacion ? window.instalacion.modo() : 'manual';
  const texto = {
    instalada: 'Ya la estás usando instalada en este equipo.',
    lista: 'Podés instalarla en este equipo y abrirla desde su ícono, como cualquier aplicación.',
    ios: 'Para instalarla en el iPhone, tocá Compartir y elegí Agregar a inicio.',
    'ios-otro': 'Para instalarla en el iPhone, abrila en Safari, tocá Compartir y elegí Agregar a inicio.',
    manual: 'Si tu navegador lo permite, la instalación está en su menú: buscá «Instalar aplicación» o «Agregar a la pantalla principal».'
  }[modo];
  return '<section class="seccion"><h2>Instalación</h2><div class="panel relleno linea-flex"><p id="instalar-estado">' + texto + '</p>' +
    (modo === 'lista' ? '<div class="botones"><button class="btn primario" type="button" data-a="instalar-app" id="btn-instalar-app">Instalar</button></div>' : '') + '</div></section>';
}

/* vistas.js la llama antes de dibujar: resuelve las pantallas que no dependen del estado. */
function antesDeDibujar() {
  if (fase === 'pantalla') { dibujarPantalla(); return false; }
  dibujarCabecera();
  dibujoPendiente = false;
  if (fase !== 'app' || !S) {
    const foco = document.activeElement && document.activeElement.id;
    const valores = {};
    document.querySelectorAll('.acceso input').forEach(i => { if (i.id) valores[i.id] = i.value; });
    $('#vista').innerHTML = vistaAcceso();
    for (const id of Object.keys(valores)) { const el = document.getElementById(id); if (el && el.type !== 'password') el.value = valores[id]; }
    const el = foco && document.getElementById(foco);
    if (el) { try { el.focus({ preventScroll: true }); } catch (e) { /* sin foco */ } }
    return false;
  }
  ponerReloj();
  return true;
}
function despuesDeDibujar() { engancharVideo(); dibujarQrDeSede(); dibujarQrVinculo(); irAlLegajo(); }
/* Recién abierto, el legajo se lleva a la vista: está debajo de la lista de personas. */
function irAlLegajo() {
  if (!R.verLegajo) return;
  R.verLegajo = false;
  const h = document.getElementById('legajo-titulo');
  if (h) { try { h.scrollIntoView({ block: 'start' }); h.focus({ preventScroll: true }); } catch (e) { /* sin desplazamiento */ } }
}

/* ---------- Fichaje: código de la sede, ubicación y teléfono ---------- */

function telefonoId() {
  try {
    let v = localStorage.getItem(CLAVE_TELEFONO);
    if (!v) {
      const b = new Uint8Array(16);
      crypto.getRandomValues(b);
      v = Array.from(b).map(x => x.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(CLAVE_TELEFONO, v);
    }
    return v;
  } catch (e) { return null; }
}
function equipo() {
  const u = navigator.userAgent || '';
  const so = /android/i.test(u) ? 'Android' : /iphone|ipad|ipod/i.test(u) ? 'iPhone' : /windows/i.test(u) ? 'Windows' : /mac os/i.test(u) ? 'Mac' : /linux/i.test(u) ? 'Linux' : 'Otro equipo';
  const nav = /edg\//i.test(u) ? 'Edge' : /samsungbrowser/i.test(u) ? 'Samsung Internet' : /firefox|fxios/i.test(u) ? 'Firefox' : /chrome|crios/i.test(u) ? 'Chrome' : /safari/i.test(u) ? 'Safari' : 'otro navegador';
  return so + ', ' + nav;
}
/* La ubicación se pide solo al fichar y se empieza a buscar apenas se abre la pantalla, para no demorar la marca. */
function buscarUbicacion() {
  geo = { pos: null, estado: 'buscando', espera: null };
  if (!navigator.geolocation) { geo.estado = 'falla'; geo.espera = Promise.resolve(null); return geo.espera; }
  const g = geo;
  g.espera = new Promise(res => {
    navigator.geolocation.getCurrentPosition(
      p => { g.pos = { lat: p.coords.latitude, lon: p.coords.longitude, precision: p.coords.accuracy }; g.estado = 'lista'; res(g.pos); },
      e => { g.estado = e && e.code === 1 ? 'negada' : 'falla'; res(null); },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  });
  return g.espera;
}
function ubicacionEnTiempo(ms) {
  const g = geo;
  return Promise.race([g.espera || Promise.resolve(null), new Promise(r => setTimeout(() => r(g.pos), ms))]);
}
/* El QR se lee con el lector del navegador donde lo trae (Chrome en Android). Donde no (iPhone, Firefox, computadoras),
   con jsQR, que se baja recién al abrir la cámara: CONFIG.lector. */
let lectorListo = null;
function cargarLector() {
  if (!lectorListo) {
    lectorListo = new Promise((res, rej) => {
      if (typeof jsQR === 'function') { res(); return; }
      const s = document.createElement('script');
      s.src = CONFIG.lector;
      s.onload = () => { if (typeof jsQR === 'function') res(); else { lectorListo = null; rej(new Error('lector')); } };
      s.onerror = () => { lectorListo = null; rej(new Error('lector')); };
      document.head.appendChild(s);
    });
  }
  return lectorListo;
}
async function lectorDelNavegador() {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const formatos = await window.BarcodeDetector.getSupportedFormats();
    return formatos.indexOf('qr_code') >= 0 ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
  } catch (e) { return null; }
}
/* Mismo uso que el del navegador: detect(video) devuelve los QR leídos en el cuadro. Achica el cuadro a 640 px, que
   alcanza para un QR a la distancia de la mano y no traba a un teléfono modesto. */
function lectorPropio() {
  const lienzo = document.createElement('canvas'), ctx = lienzo.getContext('2d', { willReadFrequently: true });
  return {
    detect: async v => {
      const ancho = v.videoWidth, alto = v.videoHeight;
      if (!ancho || !alto) return [];
      const k = Math.min(1, 640 / Math.max(ancho, alto)), w = Math.round(ancho * k), h = Math.round(alto * k);
      if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
      ctx.drawImage(v, 0, 0, w, h);
      const r = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
      return r && r.data ? [{ rawValue: r.data }] : [];
    }
  };
}
async function abrirCamara() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    let detector = await lectorDelNavegador();
    if (!detector) { await cargarLector(); detector = lectorPropio(); }
    if (!cam.stream) return false;
    cam.detector = detector;
    cam.lazo = setInterval(leerCuadro, 300);
    return true;
  } catch (e) { cerrarCamara(); return false; }
}
async function leerCuadro() {
  const v = document.getElementById('fichaje-video');
  if (!v || !cam.detector || v.readyState < 2 || cam.leyendo) return;
  cam.leyendo = true;
  try {
    const r = await cam.detector.detect(v);
    if (r && r.length) alLeerQR(r[0].rawValue);
  } catch (e) { /* cuadro ilegible, sigue con el próximo */ } finally { cam.leyendo = false; }
}
function cerrarCamara() {
  clearInterval(cam.lazo);
  if (cam.stream) cam.stream.getTracks().forEach(t => t.stop());
  cam = { stream: null, detector: null, lazo: null, leyendo: false };
}
function engancharVideo() {
  const v = document.getElementById('fichaje-video');
  if (!v || !cam.stream || v.srcObject === cam.stream) return;
  v.srcObject = cam.stream;
  const p = v.play();
  if (p && p.catch) p.catch(() => { /* el navegador no dejó reproducir: queda el código escrito */ });
}
/* El QR de una sede es un enlace a la aplicación que termina en #q=<sede>.<código>. */
function leerCodigoQR(texto) {
  const m = /[#&?]q=([0-9]+)\.([0-9A-Za-z]+)/.exec(String(texto || ''));
  return m ? { sede: m[1], codigo: m[2] } : null;
}
function sedeDe(j) { return S.sedes.find(s => s.id === j.sede) || { nombre: '', verificacion: 'pantalla' }; }
async function abrirFichaje(tipo, datos) {
  const c = colabSel(S), j = c ? tramoActual(S, c.id) : null;
  if (!j) return;
  const modo = sedeDe(j).verificacion || 'pantalla';
  S.ui.fichaje = { j: j.id, tipo: tipo, datos: datos || null, paso: 'codigo', error: '', camara: false, manual: false, modo: modo, yaMeFui: false };
  S.ui.arriba = true;
  buscarUbicacion();
  if (modo === 'ubicacion') { render(); await enviarFichaje('', 'ubicacion'); return; }
  const q = qrEnMano;
  if (q && q.sede === j.sede && Date.now() - q.t < (modo === 'impreso' ? 600000 : 75000)) { qrEnMano = null; render(); await enviarFichaje(q.codigo, 'qr'); return; }
  render();
  const hay = await abrirCamara();
  const k = S && S.ui.fichaje;
  if (!k || k.paso !== 'codigo') { cerrarCamara(); return; }
  k.camara = hay;
  k.manual = !hay && modo === 'pantalla';
  render();
}
function alLeerQR(texto) {
  const k = S && S.ui.fichaje;
  if (!k || k.paso !== 'codigo') return;
  const q = leerCodigoQR(texto), j = porId(S, k.j);
  let error = '';
  if (!q) error = 'Ese QR no es de la plataforma. Buscá el de la sede.';
  else if (j && q.sede !== j.sede) error = 'Ese QR es de otra sede. Tu turno es en ' + sedeNombre(S, j.sede) + '.';
  if (error) { if (k.error !== error) { k.error = error; render(); } return; }
  enviarFichaje(q.codigo, 'qr');
}
function notaDeMarca(r) {
  if (r.geo === 'lejos') return ' Tu ubicación figura lejos de la sede: tu supervisor lo va a revisar.';
  if (r.telefono === 'compartido') return ' Este teléfono también lo usa otra persona para fichar: queda avisado a supervisión.';
  if (r.telefono === 'otro') return ' No es tu teléfono habitual: queda avisado a supervisión.';
  if (r.geo === 'sin_dato') return ' No pudimos leer tu ubicación: activala en el teléfono para la próxima vez.';
  return '';
}
async function enviarFichaje(codigo, via) {
  const k = S && S.ui.fichaje;
  if (!k || k.paso === 'enviando') return;
  k.paso = 'enviando';
  k.error = '';
  cerrarCamara();
  render();
  const pos = await ubicacionEnTiempo(via === 'ubicacion' ? 12000 : 3500);
  /* Sin señal (o con un turno que el teléfono armó sin señal), el fichaje se guarda en el teléfono. */
  const sinRed = navigator.onLine === false || !/^[0-9]+$/.test(String(k.j));
  let r = sinRed ? { ok: false, red: true } : await llamar('fichar', {
    p_jornada: Number(k.j), p_tipo: k.tipo, p_codigo: codigo || null, p_via: via,
    p_lat: pos ? pos.lat : null, p_lon: pos ? pos.lon : null, p_precision: pos ? pos.precision : null,
    p_dispositivo: telefonoId(), p_equipo: equipo(), p_datos: k.tipo === 'salida' ? k.datos : null
  });
  if (!S) { render(); return; }
  if (!r.ok && r.red) {
    const motivo = guardarSinSenal(k, codigo, via, pos);
    if (motivo) r = { ok: false, error: motivo };
    else {
      const j = porId(S, k.j);
      S.ui.fichaje = null;
      R.sinRed = true;
      if (k.tipo === 'entrada') aviso('Sin señal: tu entrada de las ' + hm(j.entrada) + ' quedó guardada en el teléfono. Se manda sola cuando vuelva la conexión.');
      else {
        S.ui.cierre = null; S.ui.festejo = k.j; S.ui.recien = k.j; S.ui.arriba = true;
        aviso('Sin señal: tu salida quedó guardada en el teléfono. Se manda sola cuando vuelva la conexión.');
      }
      render();
      return;
    }
  }
  if (r.ok) {
    const j = porId(S, k.j);
    S.ui.fichaje = null;
    if (k.tipo === 'entrada') aviso('Entrada registrada a las ' + hm(r.hora) + (j ? ' en ' + sedeNombre(S, j.sede) : '') + '.' + notaDeMarca(r));
    else {
      S.ui.cierre = null; S.ui.festejo = k.j; S.ui.recien = k.j; S.ui.arriba = true;
      if (notaDeMarca(r)) aviso(notaDeMarca(r).trim());
    }
  } else {
    k.paso = 'codigo';
    k.error = r.error || 'No se pudo registrar. Probá de nuevo.';
    if (k.modo !== 'ubicacion' && !k.manual) {
      k.camara = await abrirCamara();
      k.manual = !k.camara && k.modo === 'pantalla';
    }
  }
  render();
}
function fichajeHtml() {
  const k = S.ui.fichaje, j = porId(S, k.j);
  if (!j) return '';
  const entrada = k.tipo === 'entrada';
  const donde = k.modo === 'impreso' ? 'pegado en la sede' : 'de la pantalla de la sede';
  let h = '<section class="bloque fichaje"><div><p class="sede">' + (entrada ? 'Marcar entrada' : 'Marcar salida') + '</p><p class="turno-txt">' + esc(sedeNombre(S, j.sede)) + '</p></div>';
  if (k.paso === 'enviando') return h + '<p class="nota info" role="status">Registrando tu ' + k.tipo + '…</p></section>';
  if (k.yaMeFui) {
    return h + '<form class="bloque" data-form="ya-me-fui" novalidate>' +
      '<p class="nota info">Si ya no estás en la sede, avisá a qué hora terminaste. Tu supervisor valida la hora y recién ahí suman las horas.</p>' +
      '<label class="campo" for="ymf-hora">¿A qué hora terminaste?<input type="time" id="ymf-hora" value="' + hm(k.datos && k.datos.decl && k.datos.decl.hora != null ? k.datos.decl.hora : Math.min(relDe(S, j), j.tf)) + '"></label>' +
      '<p class="error" role="alert">' + esc(k.error || '') + '</p>' +
      '<button class="btn primario ancho" type="submit" id="btn-ymf">Avisar a mi supervisor</button>' +
      '<button class="btn ancho" type="button" data-a="fichaje-ya-me-fui" id="btn-ymf-volver">Volver</button></form></section>';
  }
  if (k.modo === 'ubicacion') {
    h += '<p class="nota info">En esta sede el fichaje se confirma con la ubicación de tu teléfono.</p>' +
      '<p class="error" role="alert">' + esc(k.error || '') + '</p>' +
      '<button class="btn primario ancho" type="button" data-a="fichaje-reintentar" id="btn-fichaje-reintentar">Probar de nuevo</button>';
  } else {
    if (k.camara && !k.manual) h += '<div class="visor"><video id="fichaje-video" playsinline muted></video></div><p class="ayuda">Apuntá la cámara al QR ' + donde + '.</p>';
    if (k.modo === 'pantalla' && k.manual) {
      h += '<form class="bloque" data-form="codigo" novalidate>' +
        '<label class="campo" for="fichaje-codigo">Código de 6 números que muestra la pantalla de la sede<input type="text" id="fichaje-codigo" class="codigo" inputmode="numeric" autocomplete="off" maxlength="7" placeholder="000 000"></label>' +
        '<button class="btn primario ancho" type="submit" id="btn-codigo">Fichar con este código</button></form>';
    }
    if (k.modo === 'pantalla' && k.camara) h += '<button class="enlace" type="button" data-a="fichaje-manual" id="btn-fichaje-manual">' + (k.manual ? 'Leer el QR con la cámara' : 'Escribir el código') + '</button>';
    if (!k.camara) h += '<p class="ayuda">' + (k.modo === 'pantalla' ? 'También podés leer el QR con la cámara de tu teléfono: el enlace te trae de vuelta acá.' : 'Abrí la cámara de tu teléfono y apuntá al QR ' + donde + '. El enlace te trae de vuelta acá con el fichaje listo.') + '</p>';
    h += '<p class="error" role="alert">' + esc(k.error || '') + '</p>';
  }
  if (!entrada) h += '<button class="enlace" type="button" data-a="fichaje-ya-me-fui" id="btn-ya-me-fui">Ya me fui de la sede</button>';
  return h + '<button class="btn ancho" type="button" data-a="fichaje-cancelar" id="btn-fichaje-cancelar">Volver</button></section>';
}
/* QR leído con la cámara del teléfono: llega como enlace, con o sin sesión abierta. */
function tomarEnlaceQR() {
  const q = leerCodigoQR(location.hash);
  if (!q) return;
  qrEnMano = { sede: q.sede, codigo: q.codigo, t: Date.now() };
  try { history.replaceState(null, '', location.pathname + location.search + '#colaborador'); } catch (e) { location.hash = '#colaborador'; }
}
function usarEnlaceQR() {
  if (!qrEnMano || fase !== 'app' || !S) return;
  const q = qrEnMano, k = S.ui.fichaje;
  if (Date.now() - q.t > 600000) { qrEnMano = null; return; }
  if (k) {
    /* La pantalla de fichaje ya estaba abierta, esperando el código. */
    if (k.paso !== 'codigo') return;
    const jk = porId(S, k.j);
    qrEnMano = null;
    if (jk && q.sede !== jk.sede) { k.error = 'Ese QR es de otra sede. Tu turno es en ' + sedeNombre(S, jk.sede) + '.'; render(); return; }
    enviarFichaje(q.codigo, 'qr');
    return;
  }
  const c = colabSel(S), j = c ? tramoActual(S, c.id) : null;
  if (!j) { qrEnMano = null; aviso('Leíste el QR de la sede, pero ahora no tenés un turno para fichar.'); return; }
  if (j.sede !== q.sede) { qrEnMano = null; aviso('Ese QR es de otra sede. Tu turno es en ' + sedeNombre(S, j.sede) + '.'); return; }
  S.ui.tab = 'hoy';
  if (j.entrada == null) { abrirFichaje('entrada'); return; }
  if (!S.ui.cierre) { S.ui.cierre = { ok: false, otras: false, que: null, error: '' }; S.ui.drafts.cierreTexto = ''; S.ui.drafts.cierreHora = ''; }
  aviso('QR leído. Confirmá tus horas para cerrar la jornada.');
  render();
}

/* ---------- Fichar sin señal ---------- */

/* Si al fichar no hay conexión, la marca se guarda en el teléfono (CLAVE_FICHAJES) con la hora del teléfono y se manda
   sola cuando vuelve la señal (fichar_diferido), que la comprueba como si fuera en el momento. Para poder abrir la
   aplicación sin señal se guarda también lo último que mandó el servidor de la propia persona (CLAVE_GUARDADO): solo sus
   datos, nunca los del equipo. Eso se borra al salir; los fichajes sin mandar quedan hasta que la persona vuelva a entrar
   (como mucho tres días, que es lo que acepta el servidor). */
const GUARDADO_VENCE = 3 * 86400000;
function guardarParaSinSenal(o) {
  const yo = o.yo;
  if (!yo || !(yo.rol === 'colaborador' || yo.colab)) { try { localStorage.removeItem(CLAVE_GUARDADO); } catch (e) { /* nada guardado */ } return; }
  const mio = x => x && x.c === yo.id;
  const g = {
    yo: yo, hoy: o.hoy, ahora: o.ahora, ts: o.ts, P: o.P,
    sedes: (o.sedes || []).map(s => ({ id: s.id, nombre: s.nombre, verificacion: s.verificacion, activa: s.activa })),
    colabs: (o.colabs || []).filter(c => c.id === yo.id), asigs: (o.asigs || []).filter(mio), jornadas: (o.jornadas || []).filter(mio),
    licencias: (o.licencias || []).filter(mio), feriados: o.feriados || [], novedades: (o.novedades || []).filter(mio),
    pedidos: (o.pedidos || []).filter(mio), presentismo: o.presentismo,
    comunicados: (o.comunicados || []).filter(x => (x.destinos || []).indexOf(yo.id) >= 0)
  };
  try {
    localStorage.setItem(CLAVE_GUARDADO, JSON.stringify({ o: g, recibido: S.recibido }));
    if (sesion && sesion.quien !== yo.id) { sesion.quien = yo.id; localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion)); }
  } catch (e) { /* sin lugar en el teléfono: sin señal no va a poder abrir, pero todo lo demás sigue igual */ }
}
/* Al abrir sin conexión: el día de la persona tal como quedó guardado, con el reloj al día. */
function abrirSinSenal() {
  let g = null;
  try { g = JSON.parse(localStorage.getItem(CLAVE_GUARDADO) || 'null'); } catch (e) { g = null; }
  if (!g || !g.o || !g.o.yo || !sesion || g.o.yo.id !== sesion.quien || Date.now() - g.recibido > GUARDADO_VENCE) return false;
  adoptar(g.o, true);
  if (!S) return false;
  S.recibido = g.recibido;
  S.sinSenal = true;
  ponerReloj();
  completarSinSenal();
  aplicarFichajesGuardados();
  return true;
}
/* Sin señal, el día se arma en el teléfono: los turnos de ayer y de hoy que tocan según sus asignaciones y no estaban
   guardados, y se cierran los que ya terminaron, como hace el servidor. */
function completarSinSenal() {
  if (!S || !S.yo) return;
  for (const f of [sumarDias(S.hoy, -1), S.hoy]) {
    for (const a of S.asigs) {
      if (a.c !== S.yo.id || !trabajaEl(a, f) || S.jornadas.some(j => j.a === a.id && j.f === f)) continue;
      const l = licenciaEl(S, a.c, f);
      S.jornadas.push(Object.assign({}, JORNADA_BASE, nuevaJornada(S, a, f), { id: 'sin-' + a.id + '-' + f, justif: l ? l.tipo : null, cerrada: !!l }));
    }
  }
  cerrarVencidas(S);
}
function fichajesGuardados() {
  try {
    const l = JSON.parse(localStorage.getItem(CLAVE_FICHAJES) || '[]');
    return Array.isArray(l) ? l.filter(x => x && x.uid && Date.now() - x.momento < GUARDADO_VENCE) : [];
  } catch (e) { return []; }
}
function guardarFichajes(lista) {
  try { if (lista.length) localStorage.setItem(CLAVE_FICHAJES, JSON.stringify(lista)); else localStorage.removeItem(CLAVE_FICHAJES); return true; } catch (e) { return false; }
}
function misFichajesGuardados() { return S && S.yo ? fichajesGuardados().filter(x => x.quien === S.yo.id) : []; }
function nuevoUid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
}
/* El turno de un fichaje guardado: por su número o, si el teléfono lo armó sin señal, por su asignación y su día. */
function jornadaDeGuardado(x) { return S.jornadas.find(j => (x.jornada && j.id === x.jornada) || (j.a === x.asig && j.f === x.f && j.c === x.quien)) || null; }
/* Lo que todavía no llegó al servidor se ve igual en la pantalla de la persona. */
function aplicarFichajesGuardados() {
  for (const x of misFichajesGuardados()) {
    const j = jornadaDeGuardado(x);
    if (!j) continue;
    if (x.tipo === 'entrada' && j.entrada == null && !j.justif) { j.entrada = x.hora; j.metodoIn = x.via; j.cerrada = false; j.metodoOut = null; }
    if (x.tipo === 'salida' && j.entrada != null && j.salida == null) {
      j.salida = Math.max(x.hora, j.entrada); j.metodoOut = x.via; j.cerrada = true;
      j.conf = !!(x.datos && x.datos.conf); j.decl = (x.datos && x.datos.decl) || null;
    }
  }
}
/* Guarda el fichaje en el teléfono. Devuelve '' si quedó guardado o el motivo por el que no se pudo. */
function guardarSinSenal(k, codigo, via, pos) {
  ponerReloj();
  const j = porId(S, k.j);
  if (!j) return 'No encontramos ese turno.';
  if (k.modo === 'ubicacion' && !pos) return 'Sin señal y sin ubicación no se puede fichar en esta sede. Probá de nuevo cerca de una ventana o pedile el fichaje asistido a tu supervisor.';
  const x = { uid: nuevoUid(), quien: S.yo.id, jornada: /^[0-9]+$/.test(j.id) ? j.id : null, asig: j.a, f: j.f, tipo: k.tipo,
    codigo: codigo || null, via: via, lat: pos ? pos.lat : null, lon: pos ? pos.lon : null, precision: pos ? pos.precision : null,
    dispositivo: telefonoId(), equipo: equipo(), datos: k.tipo === 'salida' ? k.datos || null : null, momento: Date.now(), hora: relDe(S, j) };
  if (!guardarFichajes(fichajesGuardados().concat([x]))) return 'Sin señal, y el teléfono no tiene lugar para guardar el fichaje. Pedile el fichaje asistido a tu supervisor.';
  aplicarFichajesGuardados();
  return '';
}
/* Manda, en orden, los fichajes guardados. Corre al volver la señal, al abrir y en cada latido mientras quede alguno. Si
   la llaman mientras está mandando (vuelve la señal justo en medio de un intento), da otra vuelta al terminar. */
let mandandoGuardados = null, mandarOtraVez = false;
async function mandarFichajesGuardados() {
  if (mandandoGuardados) { mandarOtraVez = true; return mandandoGuardados; }
  mandandoGuardados = (async () => {
    let alguno = false;
    do { mandarOtraVez = false; alguno = (await mandarGuardadosUnaVez()) || alguno; } while (mandarOtraVez);
    return alguno;
  })();
  try { return await mandandoGuardados; } finally { mandandoGuardados = null; }
}
async function mandarGuardadosUnaVez() {
  if (fase !== 'app' || !S || !S.yo) return false;
  const lista = misFichajesGuardados();
  if (!lista.length) return false;
  const fallas = [];
  let mandados = 0;
  for (const x of lista) {
    const p = Object.assign({}, x, { enviado: Date.now() });
    delete p.quien; delete p.hora;
    const r = await llamar('fichar_diferido', { p: p });
    if (r.red || !S || (!r.ok && !r.error)) break;
    guardarFichajes(fichajesGuardados().filter(y => y.uid !== x.uid));
    mandados++;
    if (!r.ok) fallas.push('tu ' + x.tipo + ' de las ' + hm(x.hora) + ': ' + r.error);
  }
  if (!S) return false;
  if (fallas.length) {
    S.ui.fallasGuardados = (S.ui.fallasGuardados || []).concat(fallas);
    aviso(fallas.length === 1 ? 'Un fichaje guardado sin señal no se pudo registrar. Fijate en tu día.' : 'Algunos fichajes guardados sin señal no se pudieron registrar. Fijate en tu día.');
  } else if (mandados) aviso(mandados === 1 ? 'Volvió la señal: se mandó el fichaje que estaba guardado en el teléfono.' : 'Volvió la señal: se mandaron los ' + mandados + ' fichajes que estaban guardados en el teléfono.');
  return mandados > 0;
}
/* En el día de la persona: lo que espera señal y lo que no se pudo registrar. */
function guardadosHtml() {
  const n = misFichajesGuardados().length, f = S.ui.fallasGuardados || [];
  let h = '';
  if (n) h += '<p class="nota info" id="fichajes-guardados" role="status">' + (n === 1 ? 'Tenés un fichaje guardado en el teléfono' : 'Tenés ' + n + ' fichajes guardados en el teléfono') + '. Se ' + (n === 1 ? 'manda' : 'mandan') + ' solo' + (n === 1 ? '' : 's') + ' cuando vuelva la señal.</p>';
  if (f.length) h += '<div class="nota falta fallas-guardados" id="fichajes-fallidos" role="alert"><p>No se pudo registrar ' + esc(f.join('; ')) + '. Avisale a tu supervisor.</p>' +
    '<button class="btn chico" type="button" data-a="fallas-guardados-ok" id="btn-fallas-ok">Entendido</button></div>';
  return h;
}

/* ---------- Supervisión: fichajes que no coinciden ---------- */

function distanciaTexto(m) { return m >= 1000 ? String(Math.round(m / 100) / 10).replace('.', ',') + ' km' : Math.round(m) + ' m'; }
/* Un fichaje para revisar: hecho lejos de la sede o desde un teléfono que no es el de la persona. Va en «Ahora en las
   sedes», dentro de su sede. */
function marcaRenglon(m) {
  const que = [];
  /* Guardado sin señal (020): lo que no se pudo comprobar al recibirlo. */
  if (m.dif) {
    const no = [];
    if (m.cod === false) no.push('con un código que no era el de esa hora');
    if (Math.abs(m.reloj || 0) > 120) no.push('con el reloj del teléfono corrido ' + Math.round(Math.abs(m.reloj) / 60) + ' min');
    que.push('guardado sin señal' + (no.length ? ', ' + no.join(' y ') : ''));
  }
  if (m.geo === 'lejos') que.push('a ' + distanciaTexto(m.dist) + ' de la sede');
  if (m.tel === 'otro') que.push('desde un teléfono que no es el suyo');
  if (m.tel === 'compartido') que.push('desde el teléfono de ' + nombreCompleto(colab(S, m.con)));
  const confirmar = S.ui.anular === m.id;
  return '<li class="renglon marca-revisar">' + chip('revision') + '<div><p class="nombre">' + esc(nombreCompleto(colab(S, m.c))) + '</p><p class="sub">Fichaje para revisar. ' + cap(m.tipo) + ' del ' + fechaLarga(m.f) + ' a las ' + hm(m.m) + ': ' + esc(que.join(' y ')) + '.</p></div>' +
    '<div class="renglon-accion">' + (confirmar
      ? '<button class="btn chico primario" type="button" data-a="marca-anular-si" data-id="' + m.id + '" id="ma-si-' + m.id + '">Sí, anular</button><button class="btn chico" type="button" data-a="marca-anular-no" id="ma-no-' + m.id + '">No</button>'
      : '<button class="btn chico" type="button" data-a="marca-visto" data-id="' + m.id + '" id="ma-ok-' + m.id + '">Dar por bueno</button><button class="btn chico" type="button" data-a="marca-anular" data-id="' + m.id + '" id="ma-an-' + m.id + '">Anular fichaje</button>') +
    '</div></li>';
}
/* Lo que le falta a una marca, para el equipo de hoy. */
function respaldoCorto(u) { return !u ? '' : u.g === 'lejos' ? ', lejos de la sede' : u.g === 'sin_dato' ? ', sin ubicación' : ''; }
/* Lo que respalda una marca, para el detalle del tablero. */
function evidenciaTexto(u) {
  if (!u) return '';
  const p = [];
  if (u.g === 'ok') p.push('ubicación a ' + distanciaTexto(u.d) + ' de la sede');
  else if (u.g === 'lejos') p.push('ubicación a ' + distanciaTexto(u.d) + ' de la sede, fuera del radio');
  else if (u.g === 'imprecisa') p.push('ubicación poco precisa');
  else if (u.g === 'sin_dato') p.push('sin ubicación');
  if (u.t === 'otro') p.push('otro teléfono');
  if (u.t === 'compartido') p.push('teléfono de otra persona');
  return p.length ? ', ' + p.join(', ') : '';
}

/* ---------- Administración: personas y sedes ---------- */

function primerosPasosHtml() {
  const conPantalla = S.sedes.filter(s => s.activa !== false && s.verificacion === 'pantalla');
  const hechas = [S.sedes.length > 0, S.claveInicial && S.colabs.length > 1, S.asigs.length > 0, S.sedes.length > 0 && conPantalla.every(s => (s.pantallas || []).length > 0)];
  if (hechas.every(Boolean)) return '';
  const pasos = [
    ['Cargá las sedes', 'Con su ubicación, para comparar cada fichaje con el lugar.', 'sedes'],
    ['Definí la clave inicial y dá de alta a las personas', 'Cada una ingresa con su DNI.', 'personas'],
    ['Cargá las asignaciones', 'Quién trabaja en qué sede, qué días y en qué horario.', 'personal'],
    [conPantalla.length || !S.sedes.length ? 'Vinculá la pantalla de cada sede' : 'Pantallas de sede', conPantalla.length || !S.sedes.length ? 'La tablet o computadora que muestra el QR para fichar.' : 'Ninguna sede usa pantalla: no hace falta vincular nada.', 'sedes']
  ];
  return '<section class="seccion"><h2>Para empezar</h2><ol class="panel pasos">' + pasos.map((p, i) =>
    '<li class="renglon"><span class="pill' + (hechas[i] ? ' est-resuelta' : '') + '">' + (hechas[i] ? 'Listo' : 'Paso ' + (i + 1)) + '</span><div><p class="nombre">' + p[0] + '</p><p class="sub">' + p[1] + '</p></div>' +
    '<div class="renglon-accion"><button class="btn chico" type="button" data-a="admin" data-tab="' + p[2] + '" id="paso-' + (i + 1) + '">Ir</button></div></li>').join('') + '</ol></section>';
}
function legajoBoton(c) {
  const docs = documentosDe(S, c.id).filter(x => /vencido|por-vencer/.test(estadoDocumento(x, S.hoy))).length;
  return '<button class="btn chico" type="button" data-a="legajo-abrir" data-id="' + c.id + '" id="pe-l-' + c.id + '"' + (S.ui.legajo === c.id ? ' aria-pressed="true"' : '') + '>Legajo' +
    (docs ? ' <span class="pill crit-media">' + docs + '</span>' : '') + '</button>';
}
function adminPersonas() {
  const legajoAbierto = S.ui.legajo ? S.colabs.find(x => x.id === S.ui.legajo) || null : null;
  const rolOp = sel => Object.keys(ROLES).map(k => '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + ROLES[k] + '</option>').join('');
  const clave = S.claveInicial && !S.ui.cambiarInicial
    ? '<div class="linea-flex"><p>La clave inicial está definida. Es la que usa cada persona nueva la primera vez; ahí mismo el sistema le pide elegir la suya.</p><button class="btn chico empuja" type="button" data-a="clave-inicial-cambiar" id="btn-clave-inicial-cambiar">Cambiar la clave inicial</button></div>'
    : '<form class="form-alta sin-borde" data-form="clave-inicial" novalidate>' +
        '<label class="campo" for="ci-clave">Clave inicial para las altas<input type="text" id="ci-clave" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="40"></label>' +
        '<button class="btn primario" type="submit" id="btn-clave-inicial">Guardar la clave inicial</button>' +
        '<p class="ayuda">Entre 6 y 40 caracteres. La conoce todo el equipo: por eso cada persona tiene que cambiarla en su primer ingreso, y acá ves quién todavía no lo hizo.</p>' +
        '<p class="error" role="alert">' + esc(S.ui.errores.claveInicial || '') + '</p></form>';
  const filas = S.colabs.map(c => {
    const yo = c.id === S.yo.id, pm = permisosPersona(S.yo, c), ed = S.ui.editar === c.id && pm.editar;
    const rol = c.superadmin ? SUPERADMIN : ROLES[c.rol];
    const acceso = c.activa === false ? '<span class="pill">De baja</span>'
      : c.acceso === 'pendiente' ? '<span class="pill crit-media">Sin primer ingreso</span>'
      : '<span class="pill est-resuelta">Activa</span>' + (c.uso ? '<span class="sub">Usó la plataforma el ' + fechaMedia(c.uso) + '</span>' : '');
    const tel = (c.tel ? esc(c.tel.nombre || 'Teléfono registrado') + '<span class="sub">desde el ' + fechaMedia(c.tel.desde) + '</span>' : 'Sin registrar') +
      (c.telOtros ? '<span class="sub">Fichó desde otro teléfono</span>' + (pm.telefono ? '<button class="btn chico" type="button" data-a="persona-telefono" data-id="' + c.id + '" data-que="aceptar" id="pe-acep-' + c.id + '">Aceptar el nuevo</button>' : '') : '');
    const datos = ed
      ? '<td><span class="par"><input type="text" id="pe-nombre-' + c.id + '" value="' + esc(c.nombre) + '" maxlength="30" aria-label="Nombre"><input type="text" id="pe-apellido-' + c.id + '" value="' + esc(c.apellido) + '" maxlength="40" aria-label="Apellido"></span></td>' +
        '<td><input type="text" id="pe-dni-' + c.id + '" value="' + esc(c.dni) + '" inputmode="numeric" maxlength="12" aria-label="DNI"></td>' +
        '<td>' + (pm.rol ? '<select id="pe-rol-' + c.id + '" aria-label="Rol">' + rolOp(c.rol) + '</select>' : rol) + '</td>'
      : '<td><span class="nombre">' + esc(nombreCompleto(c)) + '</span>' + (yo ? '<span class="sub">Sos vos</span>' : '') + '</td><td>' + esc(c.dni) + '</td><td>' + rol + '</td>';
    const acciones = ed
      ? '<button class="btn chico primario" type="button" data-a="persona-guardar" data-id="' + c.id + '" id="pe-g-' + c.id + '">Guardar</button><button class="btn chico" type="button" data-a="persona-editar" data-id="" id="pe-c-' + c.id + '">Cancelar</button>'
      : !pm.editar ? '<span class="sub" id="pe-protegida-' + c.id + '">Se cambia solo desde su propia cuenta</span>' + legajoBoton(c)
      : '<button class="btn chico" type="button" data-a="persona-editar" data-id="' + c.id + '" id="pe-e-' + c.id + '">Editar</button>' + legajoBoton(c) +
        (pm.clave ? '<button class="btn chico" type="button" data-a="persona-restablecer" data-id="' + c.id + '" id="pe-r-' + c.id + '">Restablecer clave</button>' : '') +
        (pm.telefono && (c.tel || c.telOtros) ? '<button class="btn chico" type="button" data-a="persona-telefono" data-id="' + c.id + '" data-que="liberar" id="pe-t-' + c.id + '">Liberar teléfono</button>' : '') +
        (pm.baja ? '<button class="btn chico" type="button" data-a="persona-baja" data-id="' + c.id + '" id="pe-b-' + c.id + '">' + (c.activa === false ? 'Reactivar' : 'Dar de baja') + '</button>' : '');
    return '<tr' + (c.activa === false ? ' class="baja"' : '') + '>' + datos + '<td>' + acceso + '</td><td>' + tel + '</td><td class="num"><span class="botones">' + acciones + '</span></td></tr>';
  }).join('');
  const alta = '<form class="form-alta" data-form="persona-alta" novalidate>' +
    '<label class="campo" for="pa-dni">DNI<input type="text" id="pa-dni" inputmode="numeric" maxlength="12" placeholder="Solo números" data-draft="paDni" value="' + esc(S.ui.drafts.paDni || '') + '"></label>' +
    '<label class="campo" for="pa-nombre">Nombre<input type="text" id="pa-nombre" maxlength="30" data-draft="paNombre" value="' + esc(S.ui.drafts.paNombre || '') + '"></label>' +
    '<label class="campo" for="pa-apellido">Apellido<input type="text" id="pa-apellido" maxlength="40" data-draft="paApellido" value="' + esc(S.ui.drafts.paApellido || '') + '"></label>' +
    '<label class="campo" for="pa-rol">Rol<select id="pa-rol" data-draft="paRol">' + rolOp(S.ui.drafts.paRol || 'colaborador') + '</select></label>' +
    '<button class="btn primario" type="submit" id="btn-persona-alta">Dar de alta</button>' +
    '<p class="error" role="alert">' + esc(S.ui.errores.persona || '') + '</p></form>';
  return '<section class="seccion"><h2>Clave inicial</h2><div class="panel relleno">' + clave + '</div></section>' +
    '<section class="seccion"><h2>Personas</h2><p class="bajada">Cada persona ingresa con su DNI. Colaborador ficha y carga novedades; Supervisión además resuelve el día a día del equipo; Administración configura todo. Quien se va no se borra: se da de baja y su historia queda.' +
      (S.colabs.some(c => c.superadmin) ? ' La cuenta de superadministrador no se puede dar de baja ni cambiar de rol, y sus datos y su clave se cambian solo desde esa cuenta.' : '') + '</p>' +
    '<div class="panel"><div class="tabla-wrap"><table class="tabla-personas"><thead><tr><th>Persona</th><th>DNI</th><th>Rol</th><th>Acceso</th><th>Teléfono para fichar</th><th class="num">Acciones</th></tr></thead><tbody>' + filas + '</tbody></table></div>' + alta + '</div></section>' +
    (legajoAbierto ? legajoAdminHtml(legajoAbierto) : '') + altaMasivaHtml();
}
/* Códigos plus de Google Maps (Open Location Code): "47VH4563+XX" o, acortado, "4563+XX Mendoza". */
const PLUS = '23456789CFGHJMPQRVWX';
const MENDOZA = { lat: -32.8895, lon: -68.8458 };
/* Centro de la celda de un código plus completo, escrito sin el signo +. */
function decodificarPlus(c) {
  let lat = -90, lon = -180, paso = 400;
  for (let i = 0; i < Math.min(10, c.length); i += 2) { paso /= 20; lat += PLUS.indexOf(c[i]) * paso; lon += PLUS.indexOf(c[i + 1]) * paso; }
  let alto = paso, ancho = paso;
  for (let i = 10; i < c.length && i < 15; i++) { alto /= 5; ancho /= 4; const d = PLUS.indexOf(c[i]); lat += Math.floor(d / 4) * alto; lon += (d % 4) * ancho; }
  return { lat: lat + alto / 2, lon: lon + ancho / 2 };
}
/* Al código acortado le falta el comienzo: se completa con el de un lugar cercano de referencia y se elige la celda más próxima. */
function leerPlus(texto, ref) {
  const m = /^([23456789CFGHJMPQRVWX]{2,8})\+([23456789CFGHJMPQRVWX]{2,5})(?:[\s,].*)?$/i.exec(texto);
  if (!m || m[1].length % 2) return null;
  const antes = m[1].toUpperCase(), despues = m[2].toUpperCase(), faltan = 8 - antes.length;
  if (!faltan) return decodificarPlus(antes + despues);
  const r = ref || MENDOZA, area = Math.pow(20, 2 - faltan / 2);
  let a = r.lat + 90, o = r.lon + 180, paso = 400, comienzo = '';
  for (let i = 0; i < faltan; i += 2) { paso /= 20; const da = Math.floor(a / paso), dn = Math.floor(o / paso); comienzo += PLUS[da] + PLUS[dn]; a -= da * paso; o -= dn * paso; }
  const p = decodificarPlus(comienzo + antes + despues);
  if (r.lat + area / 2 < p.lat && p.lat - area >= -90) p.lat -= area; else if (r.lat - area / 2 > p.lat && p.lat + area <= 90) p.lat += area;
  if (r.lon + area / 2 < p.lon) p.lon -= area; else if (r.lon - area / 2 > p.lon) p.lon += area;
  return p;
}
/* Grados, minutos y segundos, como los muestra Google Maps: 32°53'22.2"S 68°50'44.9"W. */
function leerGrados(texto) {
  const g = /(\d{1,3})\s*°\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:"|″|”|'')\s*([NSEWO])/gi;
  const a = g.exec(texto), b = g.exec(texto);
  if (!a || !b) return null;
  const valor = x => (Number(x[1]) + Number(x[2]) / 60 + Number(x[3].replace(',', '.')) / 3600) * (/[SWO]/i.test(x[4]) ? -1 : 1);
  const ns = /[NS]/i.test(a[4]) ? a : /[NS]/i.test(b[4]) ? b : null, eo = ns === a ? b : a;
  return ns && !/[NS]/i.test(eo[4]) ? { lat: valor(ns), lon: valor(eo) } : null;
}
/* Lee la ubicación de una sede. Acepta las dos coordenadas (con punto o con coma decimal, o en grados y minutos), el enlace
   largo de Google Maps y el código plus. Devuelve null si no hay cómo leerla: es el caso de los enlaces cortos de Compartir,
   que son un atajo y no traen la ubicación adentro. `ref` es un lugar cercano, para completar un código plus acortado. */
function leerUbicacion(texto, ref) {
  const t = String(texto || '').trim();
  if (!t) return { lat: '', lon: '' };
  const limpio = t.replace(/[()]/g, '').trim();
  let p = null;
  const m = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(t) || /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(t) ||
    /[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i.exec(t) || /^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(limpio);
  const coma = m ? null : /^(-?\d{1,2}),(\d+)\s*[,;\s]\s*(-?\d{1,3}),(\d+)$/.exec(limpio);
  if (m) p = { lat: Number(m[1]), lon: Number(m[2]) };
  else if (coma) p = { lat: Number(coma[1] + '.' + coma[2]), lon: Number(coma[3] + '.' + coma[4]) };
  else p = leerGrados(limpio) || leerPlus(limpio, ref);
  if (!p || !(p.lat >= -90 && p.lat <= 90 && p.lon >= -180 && p.lon <= 180)) return null;
  return { lat: String(Math.round(p.lat * 1e6) / 1e6), lon: String(Math.round(p.lon * 1e6) / 1e6) };
}
/* El enlace que da Google Maps al tocar Compartir. No trae la ubicación adentro: la busca el servidor. */
function esEnlaceDeMaps(texto) { return /^(https?:\/\/)?(maps\.app\.goo\.gl\/|goo\.gl\/maps\/)\S+$/i.test(String(texto || '').trim()); }
async function resolverEnlace(enlace) {
  const cuerpo = { enlace: String(enlace).trim() };
  let r;
  try {
    let llave = await llaveVigente();
    if (llave) r = await pedir('/functions/v1/ubicacion', cuerpo, llave);
    if (llave && r.status === 401) { llave = await renovar(); if (llave) r = await pedir('/functions/v1/ubicacion', cuerpo, llave); }
    /* Sin sesión que renovar, a ingresar de nuevo. Si el lector de enlaces rechaza una sesión recién renovada, la falla es
       del lector y no de la persona: sigue adentro, se le avisa y puede cargar las coordenadas. */
    if (!llave) { alIngreso('Tu sesión se cerró. Ingresá de nuevo.'); return { error: '' }; }
  } catch (e) { return { error: 'Sin conexión. Revisá tu señal y probá de nuevo.' }; }
  const j = r.j || {};
  const u = r.ok && j.ok ? leerUbicacion(j.lat + ', ' + j.lon) : null;
  if (u) return { lat: u.lat, lon: u.lon, aproximada: j.exacto === false };
  if (j.motivo === 'no_existe') return { error: 'Ese enlace ya no existe o quedó mal copiado. Compartí el lugar de nuevo desde Google Maps.' };
  if (j.motivo === 'sin_ubicacion' || j.motivo === 'enlace') return { error: 'Ese enlace no trae la ubicación del lugar. Compartilo de nuevo desde Google Maps o pegá las dos coordenadas: mantené apretado sobre el lugar y copiá los dos números que aparecen.' };
  return { error: 'No pudimos consultar ese enlace ahora. Probá de nuevo en un momento o pegá las dos coordenadas del lugar.' };
}
/* El centro de las sedes ya cargadas: lo más probable es que la próxima quede cerca. */
function referenciaSedes() {
  const con = S.sedes.filter(s => s.lat != null);
  return con.length ? { lat: con.reduce((n, s) => n + s.lat, 0) / con.length, lon: con.reduce((n, s) => n + s.lon, 0) / con.length } : MENDOZA;
}
function verificacionOp(sel) { return Object.keys(VERIFICACION).map(k => '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + VERIFICACION[k] + '</option>').join(''); }
function camposSede(p, s) {
  const d = S.ui.drafts, ubi = d[p + 'Ubi'] != null ? d[p + 'Ubi'] : (s && s.lat != null ? s.lat + ', ' + s.lon : '');
  const v = (k, def) => esc(d[p + k] != null ? d[p + k] : def);
  return '<label class="campo c-nombre" for="' + p + '-nombre">Nombre<input type="text" id="' + p + '-nombre" maxlength="60" data-draft="' + p + 'Nombre" value="' + v('Nombre', s ? s.nombre : '') + '"></label>' +
    '<label class="campo c-dir" for="' + p + '-dir">Dirección<input type="text" id="' + p + '-dir" maxlength="160" data-draft="' + p + 'Dir" value="' + v('Dir', s ? s.direccion : '') + '"></label>' +
    '<label class="campo c-ubi" for="' + p + '-ubi">Ubicación<input type="text" id="' + p + '-ubi" data-draft="' + p + 'Ubi" placeholder="Enlace de Google Maps o coordenadas" value="' + esc(ubi) + '"></label>' +
    '<label class="campo c-radio" for="' + p + '-radio">Radio, en metros<input type="number" id="' + p + '-radio" min="30" max="2000" step="10" data-draft="' + p + 'Radio" value="' + v('Radio', s ? s.radio : 150) + '"></label>' +
    '<label class="campo c-ver" for="' + p + '-ver">Cómo se verifica el fichaje<select id="' + p + '-ver" data-draft="' + p + 'Ver">' + verificacionOp(d[p + 'Ver'] || (s ? s.verificacion : 'pantalla')) + '</select></label>';
}
/* Pasar una sede con QR impreso o solo ubicación al QR que cambia en una pantalla. Pide confirmar porque cambia cómo ficha el personal. */
function pasarHtml(s) {
  if (S.ui.pasar !== s.id) {
    return '<div class="pasar"><p class="ayuda">¿Preferís un QR que cambia solo cada 30 segundos? Es lo más seguro: una foto no sirve para fichar después.</p>' +
      '<div class="botones"><button class="btn chico" type="button" data-a="sede-pasar" data-id="' + s.id + '" id="se-p-' + s.id + '">Pasar a QR que cambia</button></div></div>';
  }
  return '<div class="nota obs pasar" role="alert"><p>' + (s.verificacion === 'impreso' ? 'El QR impreso de esta sede deja de servir. ' : '') +
    'Para fichar por su cuenta, el personal va a necesitar una pantalla vinculada en la sede: hasta que la vincules, ficha con ayuda de supervisión. ¿La pasamos?</p>' +
    '<div class="botones"><button class="btn chico primario" type="button" data-a="sede-pasar-si" data-id="' + s.id + '" id="se-ps-' + s.id + '">Sí, pasar a QR que cambia</button>' +
    '<button class="btn chico" type="button" data-a="sede-pasar-no" id="se-pn-' + s.id + '">No</button></div></div>';
}
/* Cómo vincular una pantalla: un QR que abre la pantalla de la sede con el código puesto, o la dirección y el código a mano. */
function enlaceVinculo(codigo) { return location.origin + location.pathname + '#pantalla=' + codigo; }
function vinculoHtml(v) {
  const min = Math.max(1, Math.ceil((v.hasta - Date.now()) / 60000));
  return '<div class="vinculo" id="vinculo">' +
    '<div class="vinculo-qr" id="vinculo-qr" data-codigo="' + esc(v.codigo) + '" role="img" aria-label="QR para vincular la pantalla"></div>' +
    '<div class="vinculo-texto"><p class="nombre">Cómo vincular la pantalla</p><ol class="pasos-vinculo">' +
      '<li>En el equipo que va a quedar en la sede, abrí la cámara y apuntá a este QR. Se abre la pantalla de la sede con el código ya puesto.</li>' +
      '<li>Si ese equipo no tiene cámara, abrí el navegador, entrá a <strong>' + esc(location.host + location.pathname) + '#pantalla</strong> y escribí el código <strong class="codigo-grande" id="vinculo-codigo">' + esc(v.codigo.slice(0, 4) + ' ' + v.codigo.slice(4)) + '</strong>.</li>' +
      '<li>Ponele un nombre, por ejemplo Recepción, y tocá Vincular.</li>' +
      '<li>Dejalo enchufado, con el brillo alto y sin que se apague la pantalla.</li>' +
    '</ol><p class="ayuda">El código vale ' + (min >= 15 ? '15 minutos' : 'unos ' + cuantos(min, 'minuto', 'minutos') + ' más') + ' y sirve una sola vez. Cuando la pantalla se conecta, aparece en esta lista.</p></div></div>';
}
function dibujarQrVinculo() {
  const caja = document.getElementById('vinculo-qr');
  if (!caja) return;
  cargarQR().then(() => { caja.innerHTML = qrSvgDe(enlaceVinculo(caja.dataset.codigo)); }).catch(() => { caja.textContent = 'No se pudo armar el QR. Usá la dirección y el código.'; });
}
/* Cómo dejar fija la pantalla de la sede, para que nadie salga de la aplicación ni la apague. */
function guiaPantallaHtml(id) {
  return '<details class="guia" id="guia-' + id + '"><summary>Cómo dejar la pantalla fija</summary>' +
    '<p><b>Antes que nada:</b> dejala enchufada, con el brillo alto y con el bloqueo automático de la pantalla en Nunca. Se desvincula solo desde esta pestaña: en la pantalla no hay ningún botón que la apague.</p>' +
    '<p><b>Tablet o teléfono Android:</b> en Ajustes, buscá «Fijar aplicación» (o «Fijar pantalla») y activalo. Abrí la pantalla de la sede, tocá el botón de aplicaciones recientes, tocá el ícono de arriba de la ventana y elegí Fijar. Para salir hace falta el código o el patrón del equipo. Los nombres cambian un poco según la marca.</p>' +
    '<p><b>iPad o iPhone:</b> en Ajustes, Accesibilidad, Acceso guiado, activalo y elegí un código. Abrí la pantalla de la sede y apretá tres veces el botón lateral (o el superior) y tocá Iniciar. Para salir, otra vez tres veces y el código.</p>' +
    '<p><b>Computadora:</b> abrí la pantalla de la sede en el navegador y ponela en pantalla completa (tecla F11 en Windows; en Mac, Control, Comando y F).</p></details>';
}
function haceTexto(m) { const d = Math.floor(m / 1440); return d ? 'más de ' + d + (d === 1 ? ' día' : ' días') : dur(m); }
/* Pantallas que no se conectan cuando hacen falta: aviso arriba de todo en Administración. */
function alertasPantallasHtml() {
  const xs = pantallasSinSenal(S);
  if (!xs.length) return '';
  return '<div class="nota falta alerta-pantallas" role="status">' + xs.slice(0, 3).map(x => '<p>La pantalla «' + esc(x.pantalla.nombre || 'sin nombre') + '» de ' + esc(x.sede.nombre) +
    ' no se conecta hace ' + haceTexto(x.hace) + (x.conTurno ? ', y hay turnos en esa sede ahora' : '') + '. Revisá que esté prendida, enchufada y con internet.</p>').join('') +
    '<button class="btn chico" type="button" data-a="admin" data-tab="sedes" id="ir-pantallas">Ver en Sedes</button></div>';
}
function adminSedes() {
  const fichas = S.sedes.map(s => {
    const p = 'se' + s.id, vinc = S.ui.vinculo && S.ui.vinculo.sede === s.id && S.ui.vinculo.hasta > Date.now() ? S.ui.vinculo : null;
    const pantallas = (s.pantallas || []).map(t => '<li class="linea-flex"><span><strong>' + esc(t.nombre || 'Pantalla sin nombre') + '</strong> ' +
      (t.hace == null ? 'todavía no se conectó' : t.hace <= 3 ? '<span class="pill est-resuelta">En línea</span>' : '<span class="pill crit-media">Sin señal hace ' + haceTexto(t.hace) + '</span>') + '</span>' +
      '<button class="btn chico empuja" type="button" data-a="pantalla-desvincular" data-id="' + t.id + '" id="pt-q-' + t.id + '">Desvincular</button></li>').join('');
    let extra = '';
    if (s.verificacion === 'pantalla') {
      const hay = (s.pantallas || []).length > 0, recien = S.ui.vinculada === s.id;
      extra = '<h3 class="subtitulo">Pantallas de esta sede</h3>' +
        '<p class="ayuda">La pantalla muestra un QR y un código de 6 números que cambian cada 30 segundos. Sirve una tablet, una computadora o un teléfono que quede en la sede, enchufado y con internet.</p>' +
        (hay ? '<ul class="lista-simple">' + pantallas + '</ul>' : '<p class="nota obs">Todavía no hay una pantalla vinculada: hasta que la vincules, en esta sede se ficha con ayuda de supervisión.</p>') +
        (recien && hay ? '<p class="nota ok" role="status">Pantalla vinculada. Desde ahora el personal ficha leyendo su QR o escribiendo su código.</p>' : '') +
        (vinc ? vinculoHtml(vinc) : '') +
        '<div class="botones">' + (vinc ? '' : '<button class="btn chico' + (hay ? '' : ' primario') + '" type="button" data-a="sede-vincular" data-id="' + s.id + '" id="se-v-' + s.id + '">' + (hay ? 'Vincular otra pantalla' : 'Vincular una pantalla') + '</button>') +
        '<button class="btn chico" type="button" data-a="sede-codigo" data-id="' + s.id + '" id="se-k-' + s.id + '">Cambiar los códigos</button></div>' + guiaPantallaHtml(s.id);
    } else if (s.verificacion === 'impreso') {
      extra = '<h3 class="subtitulo">QR impreso</h3><p class="ayuda">Es siempre el mismo: sirve donde no se puede dejar una pantalla, pero una foto del cartel también funciona. Por eso el sistema mira además la ubicación y el teléfono.</p>' +
        (S.ui.qrSede === s.id ? '<div class="imprimible" id="qr-sede" data-sede="' + s.id + '" data-codigo="' + esc(s.fijo) + '"><p class="imp-titulo">' + esc(s.nombre) + '</p><div class="qr-real" id="qr-sede-svg"></div><p class="imp-ayuda">Leé este código con la cámara al llegar y al irte.</p></div>' : '') +
        '<div class="botones"><button class="btn chico" type="button" data-a="sede-qr" data-id="' + s.id + '" id="se-q-' + s.id + '">' + (S.ui.qrSede === s.id ? 'Ocultar el QR' : 'Ver el QR') + '</button>' +
        (S.ui.qrSede === s.id ? '<button class="btn chico primario" type="button" data-a="imprimir" id="se-i-' + s.id + '">Imprimir</button>' : '') +
        '<button class="btn chico" type="button" data-a="sede-codigo" data-id="' + s.id + '" id="se-k-' + s.id + '">Cambiar el QR</button></div>' + pasarHtml(s);
    } else {
      extra = '<p class="ayuda">Sin código: el fichaje se acepta solo si el teléfono está dentro del radio de la sede. Es la verificación más débil; usala donde no se pueda dejar ni una pantalla ni un cartel.</p>' + pasarHtml(s);
    }
    return '<li class="sede-ficha' + (s.activa === false ? ' baja' : '') + '"><form class="form-alta form-sede sin-borde" data-form="sede" data-id="' + s.id + '" novalidate>' + camposSede(p, s) +
      '<div class="botones ancho-total"><button class="btn chico primario" type="submit" id="se-g-' + s.id + '">Guardar</button>' +
      '<button class="btn chico" type="button" data-a="sede-aqui" data-p="' + p + '" id="se-a-' + s.id + '">Usar mi ubicación actual</button>' +
      (s.lat != null ? '<a class="btn chico" href="https://www.google.com/maps?q=' + s.lat + ',' + s.lon + '" target="_blank" rel="noopener">Ver en el mapa</a>' : '') +
      '<button class="btn chico" type="button" data-a="sede-activa" data-id="' + s.id + '" id="se-b-' + s.id + '">' + (s.activa === false ? 'Reactivar la sede' : 'Dar de baja la sede') + '</button></div>' +
      (s.lat == null ? '<p class="nota obs ancho-total">Sin ubicación cargada: los fichajes de esta sede no se comparan con ningún lugar.</p>' : '') +
      '<p class="error" role="alert">' + esc(S.ui.errores[p] || '') + '</p></form><div class="sede-extra">' + extra + '</div></li>';
  }).join('');
  return '<section class="seccion"><h2>Sedes</h2><p class="bajada">Cada sede tiene su ubicación y su forma de verificar el fichaje. Para la ubicación, lo más simple es abrir el lugar en Google Maps, tocar Compartir y pegar acá ese enlace. También sirven las dos coordenadas, o tomarla parado en la sede con el botón Usar mi ubicación actual. El radio es la distancia que se acepta alrededor de ese punto: adentro de los edificios el GPS suele errar varias decenas de metros.</p>' +
    (fichas ? '<ul class="panel sedes-lista">' + fichas + '</ul>' : '<p class="panel vacio">Todavía no hay sedes cargadas.</p>') + '</section>' +
    '<section class="seccion"><h2>Agregar una sede</h2><div class="panel"><form class="form-alta form-sede sin-borde" data-form="sede" data-id="" novalidate>' + camposSede('sn', null) +
    '<div class="botones ancho-total"><button class="btn primario" type="submit" id="btn-sede-alta">Agregar sede</button>' +
    '<button class="btn" type="button" data-a="sede-aqui" data-p="sn" id="btn-sede-aqui">Usar mi ubicación actual</button></div>' +
    '<p class="error" role="alert">' + esc(S.ui.errores.sn || '') + '</p></form></div></section>';
}
function datosSede(p, id) {
  const val = k => { const el = document.getElementById(p + '-' + k); return el ? el.value : ''; };
  const enlace = esEnlaceDeMaps(val('ubi')) ? val('ubi').trim() : '';
  const u = enlace ? { lat: '', lon: '' } : leerUbicacion(val('ubi'), referenciaSedes());
  if (!val('nombre').trim()) return { error: 'Escribí el nombre de la sede.' };
  if (!u) {
    return { error: /^(https?:\/\/|www\.)|\b(share\.google|g\.co|g\.page)\b/i.test(val('ubi').trim())
      ? 'Ese enlace no es el de Google Maps. Abrí el lugar en Google Maps, tocá Compartir y pegá ese enlace, que empieza con maps.app.goo.gl. También podés pegar las dos coordenadas.'
      : 'No pudimos leer la ubicación. Pegá el enlace que da Google Maps al tocar Compartir, o las dos coordenadas, por ejemplo -32.8895, -68.8458.' };
  }
  const actual = id ? S.sedes.find(s => s.id === id) : null;
  return { enlace: enlace, p: { id: id || null, nombre: val('nombre'), direccion: val('dir'), lat: u.lat, lon: u.lon, radio: val('radio'), verificacion: val('ver'), activa: actual ? actual.activa !== false : true } };
}
function limpiarBorradores(prefijo) { for (const k of Object.keys(S.ui.drafts)) if (k.indexOf(prefijo) === 0) delete S.ui.drafts[k]; }

/* ---------- QR ---------- */

let qrListo = null;
function cargarQR() {
  if (!qrListo) {
    qrListo = new Promise((res, rej) => {
      if (typeof qrcode === 'function') { res(); return; }
      const s = document.createElement('script');
      s.src = CONFIG.qr;
      s.onload = () => res();
      s.onerror = () => { qrListo = null; rej(new Error('qr')); };
      document.head.appendChild(s);
    });
  }
  return qrListo;
}
function qrSvgDe(texto) {
  const q = qrcode(0, 'M');
  q.addData(texto);
  q.make();
  const n = q.getModuleCount(), borde = 4;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += 'M' + (x + borde) + ' ' + (y + borde) + 'h1v1h-1z';
  const lado = n + borde * 2;
  return '<svg viewBox="0 0 ' + lado + ' ' + lado + '" role="img" aria-label="Código QR" shape-rendering="crispEdges"><rect width="' + lado + '" height="' + lado + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
}
function enlaceQR(sede, codigo) { return location.origin + location.pathname + '#q=' + sede + '.' + codigo; }
function dibujarQrDeSede() {
  const caja = document.getElementById('qr-sede'), destino = document.getElementById('qr-sede-svg');
  if (!caja || !destino) return;
  cargarQR().then(() => { destino.innerHTML = qrSvgDe(enlaceQR(caja.dataset.sede, caja.dataset.codigo)); }).catch(() => { destino.textContent = 'No se pudo armar el QR. Revisá la conexión.'; });
}

/* ---------- Supervisión: historial y clave de un colaborador ---------- */

/* El historial de una persona viene aparte: sus turnos y novedades desde hace cinco meses. */
async function pedirHistorial(cId) {
  S.ui.hist = cId ? { c: cId, cargando: true } : null;
  render();
  if (!cId) return;
  const r = await llamar('sup_historial', { p_persona: Number(cId) });
  if (!S || !S.ui.hist || S.ui.hist.c !== cId) return;
  S.ui.hist = r.ok ? { c: cId, desde: r.desde, jornadas: (r.jornadas || []).map(j => Object.assign({}, JORNADA_BASE, j)), novedades: r.novedades || [] }
    : { c: cId, error: r.error || 'No se pudo traer el historial. Probá de nuevo.' };
  if (escribiendo()) dibujoPendiente = true; else dibujarSinPerder();
}
/* Los meses viejos salen de lo que mandó el servidor; desde el mes anterior, del estado de siempre, que está al día. */
function datosHistorial(cId) {
  const h = S.ui.hist;
  if (!h || h.c !== cId || h.cargando || h.error) return h && h.c === cId ? h : null;
  const corte = mesAnterior(mesDe(S.hoy)) + '-01';
  const jornadas = h.jornadas.filter(j => j.f < corte).concat(S.jornadas.filter(j => j.c === cId && j.f >= corte));
  const novedades = S.novedades.filter(n => n.c === cId && n.f >= corte).concat(h.novedades.filter(n => n.f < corte));
  return { desde: h.desde, S: Object.assign({}, S, { jornadas: jornadas, novedades: novedades }) };
}
/* Supervisión restablece la clave de un colaborador con una provisoria que se ve una sola vez. */
function restablecerHtml(c) {
  if (c.rol !== 'colaborador' || c.activa === false) return '';
  const p = S.ui.provisoria;
  if (p && p.c === c.id) {
    return '<div class="provisoria" role="status"><p>Clave provisoria de ' + esc(c.nombre) + ': <b class="clave-prov" id="clave-prov">' + esc(p.clave) + '</b></p>' +
      '<p class="sub">Dásela en persona. Entra con su DNI y esta clave, y elige una nueva. No se vuelve a mostrar.</p>' +
      '<button class="btn chico" type="button" data-a="sup-provisoria-ok" id="prov-ok">Listo, ya la anoté</button></div>';
  }
  if (S.ui.restablecer === c.id) {
    return '<div class="provisoria"><p>¿Restablecer la clave de ' + esc(c.nombre) + '? La que tiene deja de servir y entra con una provisoria.</p>' +
      '<div class="botones"><button class="btn chico primario" type="button" data-a="sup-restablecer-si" data-id="' + c.id + '" id="rest-si">Sí, restablecer</button>' +
      '<button class="btn chico" type="button" data-a="sup-restablecer-no" id="rest-no">Cancelar</button></div></div>';
  }
  return '<button class="btn chico" type="button" data-a="sup-restablecer" data-id="' + c.id + '" id="rest-' + c.id + '">Restablecer su clave</button>';
}

/* ---------- Registro de cambios y copia de los datos (Administración) ---------- */

/* El registro viene del servidor de a 100 líneas, de lo más nuevo a lo más viejo; «Ver cambios anteriores» pide las siguientes. */
async function pedirRegistro(mas) {
  const k = S.ui.registro || { lineas: [] }, antes = mas && k.lineas.length ? k.lineas[k.lineas.length - 1].cursor : null;
  S.ui.registro = { lineas: mas ? k.lineas : [], mas: k.mas, cargando: true, error: '' };
  render();
  const r = await llamar('admin_registro', { p_antes: antes });
  if (!S || !S.ui.registro) return;
  S.ui.registro = r.ok ? { lineas: S.ui.registro.lineas.concat(r.lineas || []), mas: !!r.mas, cargando: false, error: '' }
    : Object.assign({}, S.ui.registro, { cargando: false, error: r.error || 'No se pudo traer el registro. Probá de nuevo.' });
  if (escribiendo()) dibujoPendiente = true; else dibujarSinPerder();
}
function adminRegistro() {
  if (!S.ui.registro) { S.ui.registro = { lineas: [], cargando: true }; setTimeout(() => pedirRegistro(false), 0); }
  const k = S.ui.registro, ayer = sumarDias(S.hoy, -1);
  let dia = null, h = '';
  for (const x of k.lineas) {
    if (x.f !== dia) { dia = x.f; h += '<li class="reg-dia">' + (x.f === S.hoy ? 'Hoy, ' + fechaLarga(x.f) : x.f === ayer ? 'Ayer, ' + fechaLarga(x.f) : cap(fechaLarga(x.f)) + (x.f.slice(0, 4) !== S.hoy.slice(0, 4) ? ' de ' + x.f.slice(0, 4) : '')) + '</li>'; }
    h += '<li class="reg"><span class="reg-hora">' + hm(x.m) + '</span><div><p>' + esc(textoCambio(S, x)) + '.</p><p class="sub">' + esc(x.quien) + (x.fuente === 'b' ? ', desde Supervisión' : '') + '</p></div></li>';
  }
  const pie = k.cargando ? '<p class="vacio" role="status">Buscando…</p>'
    : k.error ? '<p class="vacio">' + esc(k.error) + '</p>'
    : !k.lineas.length ? '<p class="vacio">Todavía no hay cambios registrados.</p>'
    : k.mas ? '<p class="relleno"><button class="btn chico" type="button" data-a="registro-mas" id="btn-registro-mas">Ver cambios anteriores</button></p>' : '';
  return '<section class="seccion"><h2>Registro de cambios</h2><p class="bajada">Quién hizo cada cambio y cuándo: altas y bajas, asignaciones, ausencias, feriados, reglas, sueldos, claves y lo que resolvió supervisión.</p>' +
      '<div class="panel">' + (h ? '<ul class="registro" id="registro">' + h + '</ul>' : '') + pie + '</div></section>' +
    '<section class="seccion"><h2>Copia de los datos</h2><p class="bajada">Una planilla de Excel con las personas, sedes, asignaciones, turnos, fichajes, ausencias, novedades, categorías y este registro, para guardar fuera de la plataforma. Tiene DNI y ubicaciones: guardala en un lugar seguro. No reemplaza las copias diarias de Supabase.</p>' +
      '<div class="panel relleno"><button class="btn primario" type="button" data-a="copia-bajar" id="btn-copia">Descargar una copia en Excel</button></div></section>';
}
const GEO_TEXTO = { ok: 'En la sede', lejos: 'Lejos de la sede', imprecisa: 'Ubicación poco precisa', sin_dato: 'Sin ubicación', sin_sede: 'La sede no tenía ubicación' };
const TEL_TEXTO = { registrado: 'El suyo', nuevo: 'El suyo, la primera vez', otro: 'Otro teléfono', compartido: 'El de otra persona', sin_dato: 'Sin dato' };
/* La copia completa, en una hoja por tema. Los estados de los turnos salen de las mismas reglas que la pantalla. */
function planillaCopia(d) {
  const pers = {}, sedes = {}, jor = {}, cats = {};
  for (const p of d.personas) pers[p.id] = p;
  for (const x of d.sedes) sedes[x.id] = x;
  for (const k of d.categorias) cats[k.id] = k;
  const nom = id => (pers[id] ? nombreCompleto(pers[id]) : ''), dni = id => (pers[id] ? pers[id].dni : ''), sede = id => (sedes[id] ? sedes[id].nombre : '');
  const si = b => (b ? 'Sí' : 'No'), f = v => (v ? { v: v, e: 'fecha' } : null), hora = v => (v == null ? null : { v: v, e: 'hora' }), plata = v => ({ v: v, e: 'entero' });
  const titulos = l => l.map(t => ({ v: t, e: 'negrita' }));
  const X = { P: S.P, hoy: S.hoy, ahora: S.ahora };
  const jornadas = d.jornadas.map(j => Object.assign({}, JORNADA_BASE, j));
  for (const j of jornadas) jor[j.id] = j;
  const hoja = (nombre, anchos, cab, filas) => ({ nombre: nombre, anchos: anchos, fijas: 1, filtro: true, filas: [titulos(cab)].concat(filas) });
  return [
    hoja('Personas', [12, 16, 18, 15, 10, 15, 22, 12, 12], ['DNI', 'Nombre', 'Apellido', 'Rol', 'Estado', 'Primer ingreso', 'Categoría', 'Ingreso', 'Alta'],
      d.personas.map(p => [p.dni, p.nombre, p.apellido, ROLES[p.rol] || p.rol, p.activa ? 'Activa' : 'De baja', p.acceso === 'pendiente' ? 'Pendiente' : 'Hecho',
        cats[p.cat] ? [cats[p.cat].codigo, cats[p.cat].nombre].filter(Boolean).join(' ') : '', f(p.ingreso), f(p.alta)])),
    hoja('Legajos', [22, 12, 15, 24, 18, 14, 10, 10, 10, 18], ['Persona', 'DNI', 'CUIL', 'Contacto de emergencia', 'Teléfono', 'Vínculo', 'Remera', 'Pantalón', 'Calzado', 'Actualizado'],
      (d.legajos || []).map(l => [nom(l.c), dni(l.c), l.cuil ? cuilTexto(l.cuil) : '', l.emergencia, l.telefono, l.vinculo, l.superior, l.inferior, l.calzado, l.actualizado])),
    hoja('Documentos', [22, 12, 30, 12, 26, 40, 8], ['Persona', 'DNI', 'Documento', 'Vence', 'Estado', 'Nota', 'Fotos'],
      (d.documentos || []).map(x => [nom(x.c), dni(x.c), x.tipo, f(x.vence), textoVence(x, S.hoy), x.nota, x.fotos])),
    hoja('Sedes', [24, 30, 12, 12, 10, 24, 10], ['Sede', 'Dirección', 'Latitud', 'Longitud', 'Radio (m)', 'Cómo se ficha', 'Estado'],
      d.sedes.map(x => [x.nombre, x.direccion, x.lat, x.lon, x.radio, VERIFICACION[x.verificacion] || x.verificacion, x.activa ? 'Activa' : 'De baja'])),
    hoja('Asignaciones', [22, 12, 20, 24, 9, 9, 11, 12, 10, 12, 12], ['Persona', 'DNI', 'Sede', 'Días', 'Entrada', 'Salida', 'Modalidad', 'Valor', 'Estado', 'Desde', 'Hasta'],
      d.asigs.map(a => [nom(a.c), dni(a.c), sede(a.sede), cap(listaDias(a.dias)), hora(a.ti), hora(a.tf), a.modalidad === 'hora' ? 'Por hora' : 'Fijo', plata(a.valor), a.activa ? 'Activa' : 'Inactiva', f(a.desde), f(a.hasta)])),
    hoja('Turnos', [12, 22, 12, 20, 9, 9, 9, 22, 9, 22, 34, 18], ['Fecha', 'Persona', 'DNI', 'Sede', 'Desde', 'Hasta', 'Entrada', 'Cómo entró', 'Salida', 'Cómo salió', 'Estado', 'Ausencia'],
      jornadas.map(j => [f(j.f), nom(j.c), dni(j.c), sede(j.sede), hora(j.ti), hora(j.tf), hora(j.entrada), j.entrada == null ? '' : cap(METODO[j.metodoIn] || ''),
        hora(j.salida), j.salida == null ? (j.metodoOut ? cap(METODO[j.metodoOut] || '') : '') : cap(METODO[j.metodoOut] || ''), ev(X, j).detalle, j.justif ? MOTIVOS[j.justif] : ''])),
    hoja('Fichajes', [18, 22, 12, 20, 9, 22, 22, 12, 20, 10, 10, 22], ['Fecha y hora', 'Persona', 'DNI', 'Sede', 'Tipo', 'Cómo', 'Ubicación', 'Distancia (m)', 'Teléfono', 'Revisado', 'Anulado', 'Lo cargó'],
      d.marcas.map(m => [m.momento, nom(m.c), dni(m.c), jor[m.j] ? sede(jor[m.j].sede) : '', m.tipo === 'entrada' ? 'Entrada' : 'Salida', cap(METODO[m.via] || m.via),
        GEO_TEXTO[m.geo] || m.geo, m.distancia, TEL_TEXTO[m.tel] || m.tel, si(m.revisada), si(m.anulada), m.via === 'supervisor' ? nom(m.autor) : ''])),
    hoja('Ausencias', [22, 12, 14, 12, 12], ['Persona', 'DNI', 'Tipo', 'Desde', 'Hasta'],
      d.licencias.map(l => [nom(l.c), dni(l.c), TIPOS_LIC[l.tipo] || l.tipo, f(l.desde), f(l.hasta)])),
    hoja('Pedidos', [16, 22, 12, 16, 12, 12, 40, 20, 22, 40, 16], ['Pedido el', 'Persona', 'DNI', 'Qué pidió', 'Desde', 'Hasta', 'Detalle', 'Estado', 'Respondió', 'Respuesta', 'Respondido el'],
      (d.pedidos || []).map(x => [x.momento, nom(x.c), dni(x.c), TIPOS_PEDIDO[x.tipo] || x.tipo, f(x.desde), f(x.hasta), x.texto, ESTADOS_PEDIDO[x.estado] || x.estado,
        x.estado === 'cancelado' ? '' : nom(x.quien), x.respuesta, x.resuelto || ''])),
    hoja('Novedades', [16, 22, 20, 26, 10, 50, 12], ['Fecha y hora', 'Persona', 'Sede', 'Tipo', 'Urgencia', 'Qué pasó', 'Estado'],
      d.novedades.map(n => [n.momento, nom(n.c), sede(n.sede), TIPOS_NOV[n.tipo] || n.tipo, CRITICIDAD[n.crit] || n.crit, n.texto, ESTADOS_NOV[n.estado] || n.estado])),
    hoja('Comunicados', [16, 22, 22, 60, 10, 11, 16], ['Fecha y hora', 'Lo mandó', 'Para', 'Mensaje', 'Personas', 'Lo leyeron', 'Retirado el'],
      (d.comunicados || []).map(x => [x.momento, nom(x.autor), x.sede ? sede(x.sede) : 'Todo el personal', x.texto, x.personas, x.leyeron, x.retirado || ''])),
    hoja('Categorías', [10, 28, 14, 16, 10], ['Código', 'Nombre', 'Básico', 'No remunerativo', 'Vigente'],
      d.categorias.map(k => [k.codigo, k.nombre, plata(k.basico), plata(k.noRem), si(k.activa)])),
    hoja('Registro', [16, 24, 90], ['Fecha y hora', 'Quién', 'Qué'],
      d.registro.map(x => [x.momento, x.quien, textoCambio(S, x)]))
  ];
}
async function descargarCopia() {
  const r = await llamar('admin_copia', {});
  if (!r.ok) { aviso(r.error || 'No se pudo armar la copia. Probá de nuevo.'); return; }
  try { aviso('Copia descargada: ' + bajarPlanilla(planillaCopia(r), 'copia-plataforma-' + S.hoy + '.xlsx') + '.'); }
  catch (e) { aviso('No pudimos armar la planilla. Probá de nuevo.'); }
}

/* ---------- Alta de varias personas desde una planilla (Administración, Personas) ---------- */

function planillaModelo() {
  const negr = t => ({ v: t, e: 'negrita' }), sedes = S.sedes.filter(x => x.activa !== false).map(x => x.nombre), cats = categorias(S).map(k => [k.codigo, k.nombre].filter(Boolean).join(' '));
  const ayuda = [
    'Una fila por persona. Si alguien trabaja en más de una sede, va en una fila por sede, con el mismo DNI.',
    'DNI: solo números. Rol: colaborador, supervisión o administración; si queda vacío, colaborador.',
    'Sede, Días, Entrada, Salida, Modalidad y Valor son su horario. Si quedan vacíos, la persona se da de alta sin asignación.',
    'Días: «lunes a viernes», «lun, mié, vie», «sábados y domingos» o «todos».',
    'Entrada y Salida: la hora, como 07:00. Un turno de noche termina al día siguiente: de 22:00 a 06:00.',
    'Modalidad: fijo o por hora. Valor: en pesos, sin centavos; si queda vacío, se usa el básico de su categoría o el último valor cargado.',
    'Desde (opcional): el día en que empieza ese horario. Categoría (opcional): el código o el nombre que figura en Sueldos. Ingreso (opcional): la fecha de ingreso a la empresa.',
    'Cada persona entra con su DNI y la clave inicial, y elige la suya en el primer ingreso.',
    sedes.length ? 'Sedes cargadas: ' + sedes.join(', ') + '.' : 'Todavía no hay sedes cargadas: se cargan en Administración, Sedes.',
    cats.length ? 'Categorías cargadas: ' + cats.join(', ') + '.' : ''
  ].filter(Boolean);
  return [
    { nombre: 'Personas', anchos: [12, 16, 18, 15, 22, 20, 9, 9, 11, 12, 12, 14, 12], fijas: 1, filas: [COLUMNAS_ALTA.map(c => negr(c[1]))] },
    { nombre: 'Cómo completarla', anchos: [110], filas: [[negr('Cómo completar la hoja Personas')]].concat(ayuda.map(t => [t])) }
  ];
}
async function leerAltaMasiva(archivo) {
  if (!archivo) return;
  if (archivo.size > 5 * 1024 * 1024) { S.ui.alta = { nombre: archivo.name, error: 'El archivo es muy grande. Subí una planilla de hasta 5 MB.' }; render(); return; }
  S.ui.alta = { nombre: archivo.name, leyendo: true };
  render();
  try {
    const filas = await leerFilas(new Uint8Array(await archivo.arrayBuffer()));
    S.ui.alta = { nombre: archivo.name, R: revisarAlta(S, filas) };
  } catch (e) {
    S.ui.alta = { nombre: archivo.name, error: 'No pudimos leer ese archivo. Guardalo como planilla de Excel (.xlsx) o como .csv y probá de nuevo.' };
  }
  render();
}
function altaMasivaHtml() {
  const k = S.ui.alta;
  let h = '';
  if (k && k.leyendo) h = '<p class="sub" role="status">Leyendo ' + esc(k.nombre) + '…</p>';
  else if (k && k.error) h = '<p class="nota falta">' + esc(k.error) + '</p>';
  else if (k && k.R) {
    const R = k.R, n = R.personas.length;
    if (R.faltan.length) h = '<p class="nota falta">A la planilla le falta la columna ' + enLista(R.faltan) + '. Usá la planilla modelo: la primera fila lleva los títulos.</p>';
    else if (!R.filas.length) h = '<p class="nota falta">La planilla no tiene filas con personas debajo de los títulos.</p>';
    else {
      const filas = R.filas.map(r => {
        const a = r.asig;
        const asig = a ? esc(sedeNombre(S, a.sede)) + '<span class="sub">' + cap(listaDias(a.dias)) + ', de ' + hm(a.ti) + ' a ' + hm(a.tf) + '. ' + (a.modalidad === 'hora' ? 'Por hora' : 'Fijo') + (a.valor > 0 ? ', ' + ARS.format(a.valor) : '') + '</span>' : '<span class="sub">' + (r.conHorario ? 'Hay que revisar el horario' : 'Sin asignación') + '</span>';
        return '<tr' + (r.errores.length ? ' class="con-error"' : '') + '><td class="num">' + r.n + '</td><td><span class="nombre">' + esc([r.nombre, r.apellido].filter(Boolean).join(' ') || 'Sin nombre') + '</span><span class="sub">DNI ' + esc(r.dni || 'sin escribir') + '</span></td>' +
          '<td>' + (r.rol ? ROLES[r.rol] : '') + '</td><td>' + asig + '</td>' +
          '<td>' + (r.errores.length ? '<ul class="errores">' + r.errores.map(e => '<li>' + esc(e) + '.</li>').join('') + '</ul>' : '<span class="pill est-resuelta">Lista</span>') + '</td></tr>';
      }).join('');
      const aviso = !S.claveInicial ? '<p class="nota falta">Antes de dar de alta personas, definí la clave inicial, arriba.</p>'
        : R.errores ? '<p class="nota falta">' + (R.errores === 1 ? 'Hay una fila para corregir' : 'Hay ' + R.errores + ' filas para corregir') + '. Corregí la planilla y volvé a subirla: no se cargó nada todavía.</p>'
        : '<p class="nota ok">Todo en orden: ' + n + (n === 1 ? ' persona' : ' personas') + (R.asigs.length ? ', con ' + R.asigs.length + (R.asigs.length === 1 ? ' asignación' : ' asignaciones') : '') + ', para dar de alta.' + (R.avisos.length ? ' ' + (R.avisos.length === 1 ? 'Una asignación pasa' : R.avisos.length + ' asignaciones pasan') + ' el tope diario: supervisión va a recibir el aviso.' : '') + '</p>';
      h = aviso + '<div class="tabla-wrap"><table class="tabla-alta"><caption class="oculto">Filas de ' + esc(k.nombre) + '</caption><thead><tr><th class="num">Fila</th><th>Persona</th><th>Rol</th><th>Asignación</th><th>Estado</th></tr></thead><tbody>' + filas + '</tbody></table></div>' +
        '<div class="botones izq">' + (!R.errores && n && S.claveInicial ? '<button class="btn primario" type="button" data-a="alta-cargar" id="btn-alta-cargar">Dar de alta a ' + (n === 1 ? 'una persona' : n + ' personas') + '</button>' : '') +
        '<button class="btn" type="button" data-a="alta-cancelar" id="btn-alta-cancelar">' + (R.errores ? 'Cerrar' : 'Cancelar') + '</button></div>';
    }
  }
  return '<section class="seccion" id="alta-masiva"><h2>Alta de varias personas</h2><p class="bajada">Para cargar al personal de una vez: bajá la planilla modelo, completá una fila por persona y subila. Antes de dar de alta a nadie, te mostramos qué se va a cargar y qué hay que corregir.</p>' +
    '<div class="panel relleno alta-masiva"><div class="botones izq"><button class="btn" type="button" data-a="alta-modelo" id="btn-alta-modelo">Bajar la planilla modelo</button>' +
      '<label class="btn primario boton-archivo">Subir la planilla completa<input type="file" id="am-archivo" class="archivo-oculto" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"></label></div>' +
      (k && k.nombre && !k.leyendo ? '<p class="sub">Archivo: ' + esc(k.nombre) + '</p>' : '') + h + '</div></section>';
}

/* ---------- Avisos al teléfono ---------- */

/* 'cargando', 'no' (este navegador no los recibe), 'bloqueado', 'inactivo' o 'activo'. */
R.push = { estado: 'cargando', sincronizado: false };
function pushDisponible() { return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window.PushManager !== 'undefined' && typeof window.Notification !== 'undefined'; }
function iosSinInstalar() { return !!(window.instalacion && /^ios/.test(window.instalacion.modo())); }
function nombreEquipo() {
  const ua = navigator.userAgent || '';
  const sistema = /iphone/i.test(ua) ? 'iPhone' : /ipad/i.test(ua) ? 'iPad' : /android/i.test(ua) ? 'Android' : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac' : 'Otro equipo';
  const nav = /edg\//i.test(ua) ? 'Edge' : /firefox|fxios/i.test(ua) ? 'Firefox' : /chrome|crios/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : 'navegador';
  return sistema + ', ' + nav;
}
async function registroSW() {
  if (!pushDisponible()) return null;
  try { return (await navigator.serviceWorker.getRegistration()) || null; } catch (e) { return null; }
}
function datosSuscripcion(sub) {
  const j = sub.toJSON ? sub.toJSON() : {};
  return { endpoint: sub.endpoint, p256dh: j.keys && j.keys.p256dh, auth: j.keys && j.keys.auth, equipo: nombreEquipo() };
}
/* Si la suscripción de este equipo se hizo con la clave pública que tiene hoy el servidor. Si el navegador no la dice,
   se da por buena. */
function mismaClaveAvisos(sub, clave) {
  const k = sub && sub.options && sub.options.applicationServerKey;
  if (!k || !clave) return true;
  const a = new Uint8Array(k), b = deb64uCliente(clave);
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
/* Al entrar a la aplicación: si este equipo ya tiene los avisos activados, se le recuerda al servidor de quién es. Si el
   servidor cambió sus claves, la suscripción vieja ya no sirve: se quita y la persona los vuelve a activar. */
async function sincronizarAvisos() {
  if (!pushDisponible()) { R.push.estado = 'no'; return; }
  if (Notification.permission === 'denied') { R.push.estado = 'bloqueado'; return; }
  const reg = await registroSW(), sub = reg && reg.pushManager ? await reg.pushManager.getSubscription().catch(() => null) : null;
  if (!sub || Notification.permission !== 'granted') { R.push.estado = 'inactivo'; return; }
  if (!mismaClaveAvisos(sub, S && S.push && S.push.vapid)) {
    await quitarAvisosDeEsteEquipo();
    R.push = { estado: 'inactivo', sincronizado: false };
    return;
  }
  if (!R.push.sincronizado) {
    const r = await llamar('notif_suscribir', { p: datosSuscripcion(sub) });
    R.push.sincronizado = !!r.ok;
  }
  R.push.estado = 'activo';
}
async function activarAvisos() {
  if (!pushDisponible()) { R.push.estado = 'no'; return; }
  const clave = S.push && S.push.vapid;
  if (!clave) { aviso('Los avisos todavía se están preparando. Probá en un rato.'); return; }
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') { R.push.estado = permiso === 'denied' ? 'bloqueado' : 'inactivo'; return; }
  let reg = await registroSW();
  if (!reg) { try { await navigator.serviceWorker.register('sw.js'); reg = await navigator.serviceWorker.ready; } catch (e) { reg = null; } }
  if (!reg) { aviso('No se pudieron activar los avisos en este equipo.'); return; }
  let sub = await reg.pushManager.getSubscription().catch(() => null);
  if (sub && !mismaClaveAvisos(sub, clave)) { try { await sub.unsubscribe(); } catch (e) { /* se reemplaza igual */ } sub = null; }
  try {
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deb64uCliente(clave) });
  } catch (e) {
    /* Una suscripción vieja con otra clave del servidor: se reemplaza. */
    try { if (sub) await sub.unsubscribe(); sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deb64uCliente(clave) }); } catch (e2) { sub = null; }
  }
  if (!sub) { aviso('No se pudieron activar los avisos en este equipo. Probá de nuevo.'); return; }
  const r = await llamar('notif_suscribir', { p: datosSuscripcion(sub) });
  if (!r.ok) { aviso(r.error || 'No se pudieron activar los avisos. Probá de nuevo.'); return; }
  R.push = { estado: 'activo', sincronizado: true };
  aviso('Listo: los avisos llegan a este equipo.');
}
/* Deja de recibir en este equipo: lo avisa al servidor y anula la suscripción del navegador. */
async function quitarAvisosDeEsteEquipo() {
  const reg = await registroSW(), sub = reg && reg.pushManager ? await reg.pushManager.getSubscription().catch(() => null) : null;
  if (!sub) return true;
  const r = await llamar('notif_quitar', { p: { endpoint: sub.endpoint } });
  try { await sub.unsubscribe(); } catch (e) { /* el servidor ya no le manda */ }
  return r.ok;
}
function deb64uCliente(t) {
  const limpio = String(t).replace(/-/g, '+').replace(/_/g, '/'), s = atob(limpio + '='.repeat((4 - (limpio.length % 4)) % 4));
  const o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}
function avisosConfigHtml() {
  const rol = S.yo.rol, que = [];
  if (S.yo.colab) que.push('media hora antes de tu turno, y si pasaron 10 minutos sin que registres la entrada');
  if (rol === 'supervisor') que.push('si alguien no registró la entrada 10 minutos después de empezar su turno');
  if (rol === 'admin') que.push('si la pantalla de una sede deja de conectarse o si se frena el proceso que arma los turnos de cada día');
  const para = que.length ? '<p>Te avisan ' + enLista(que) + '.</p>' : '<p>Te avisan lo que pase con tus turnos.</p>';
  const e = R.push.estado, listo = S.push && S.push.vapid;
  let cuerpo;
  if (e === 'no') cuerpo = iosSinInstalar()
    ? '<p>En iPhone, los avisos llegan con la aplicación instalada: tocá Compartir, elegí Agregar a inicio y abrila desde su ícono.</p>'
    : '<p>Este navegador no puede recibir avisos. Probá con Chrome, Firefox, Edge o Safari actualizados.</p>';
  else if (e === 'cargando') cuerpo = '<p>Revisando los avisos de este equipo…</p>';
  else if (e === 'bloqueado') cuerpo = '<p>Los avisos están bloqueados para este sitio. Se permiten desde los ajustes del navegador, en Notificaciones o Permisos del sitio.</p>';
  else if (e === 'activo') cuerpo = '<p><strong>Los avisos llegan a este equipo.</strong></p>' + para +
    '<div class="botones izq"><button class="btn" type="button" data-a="avisos-probar" id="btn-avisos-probar">Mandarme un aviso de prueba</button><button class="btn" type="button" data-a="avisos-desactivar" id="btn-avisos-no">Desactivar</button></div>';
  else if (!listo) cuerpo = para + '<p class="ayuda">Los avisos todavía se están preparando. Probá en un rato.</p>';
  else cuerpo = para + '<div class="botones izq"><button class="btn primario" type="button" data-a="avisos-activar" id="btn-avisos-si">Activar avisos</button></div>' +
    (iosSinInstalar() ? '<p class="ayuda">En iPhone, primero instalá la aplicación: tocá Compartir, elegí Agregar a inicio y abrila desde su ícono.</p>' : '');
  return '<section class="seccion" id="config-avisos"><h2>Avisos</h2><p class="bajada">Llegan a este teléfono o computadora aunque la aplicación esté cerrada. Se activan en cada equipo.</p>' +
    '<div class="panel relleno avisos-config">' + cuerpo + '</div></section>';
}

/* ---------- Fotos de las novedades ---------- */

/* La foto se achica en el teléfono antes de mandarla: JPEG de hasta 1280 px de lado. Al volver a dibujarla también se
   le quitan los datos que agrega la cámara, como dónde se sacó. Mientras se arma la novedad, las fotos quedan en
   memoria (R.novFotos), no en el teléfono: si se cierra la aplicación, se pierden con el borrador. */
const FOTOS_MAX = 3, FOTO_LADO = 1280;
R.novFotos = [];
R.novFotosPreparando = 0;
R.fotosVistas = {};
function cuantasFotos(n) { const k = parseInt(n && n.foto, 10); return k > 0 ? k : 0; }
function imagenDe(archivo) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(archivo), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('imagen')); };
    img.src = url;
  });
}
const enBlob = (lienzo, calidad) => new Promise(res => lienzo.toBlob(res, 'image/jpeg', calidad));
function base64De(blob) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1] || '');
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(blob);
  });
}
async function achicarFoto(archivo) {
  const img = await imagenDe(archivo), ancho = img.naturalWidth, alto = img.naturalHeight;
  if (!ancho || !alto) throw new Error('imagen');
  const k = Math.min(1, FOTO_LADO / Math.max(ancho, alto)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(ancho * k));
  c.height = Math.max(1, Math.round(alto * k));
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, 0, 0, c.width, c.height);
  let blob = await enBlob(c, 0.72);
  if (blob && blob.size > 450000) blob = await enBlob(c, 0.5);
  if (!blob || blob.size > 650000) throw new Error('imagen');
  return { b64: await base64De(blob), url: URL.createObjectURL(blob) };
}
async function sumarFotos(lista) {
  const lugar = FOTOS_MAX - R.novFotos.length - R.novFotosPreparando;
  const archivos = Array.from(lista || []).slice(0, Math.max(0, lugar));
  if (!archivos.length) return;
  R.novFotosPreparando += archivos.length;
  S.ui.errores.nov = '';
  render();
  const quien = S.yo.id, mismo = () => S && S.yo && S.yo.id === quien;
  let fallo = false;
  for (const a of archivos) {
    let f = null;
    try { f = await achicarFoto(a); } catch (e) { fallo = true; }
    R.novFotosPreparando--;
    /* Si mientras tanto salió y entró otra persona, la foto no es suya. */
    if (f && mismo()) R.novFotos.push(f); else if (f) URL.revokeObjectURL(f.url);
  }
  if (!mismo()) return;
  if (fallo) S.ui.errores.nov = 'No pudimos abrir una de las fotos. Probá con otra o sacala de nuevo.';
  if (fase === 'app') render();
}
function soltarFotos() {
  (R.novFotos || []).forEach(f => URL.revokeObjectURL(f.url));
  R.novFotos = [];
  const vistas = R.fotosVistas || {};
  Object.keys(vistas).forEach(id => (vistas[id].urls || []).forEach(u => URL.revokeObjectURL(u)));
  R.fotosVistas = {};
}
/* En el formulario de la novedad: las fotos elegidas, con Quitar, y el botón para sumar otra. */
function fotosFormHtml() {
  const fs = R.novFotos, lugar = FOTOS_MAX - fs.length - R.novFotosPreparando;
  return '<fieldset class="campo fotos-nov"><legend>Fotos, si ayudan a entenderlo (hasta ' + FOTOS_MAX + ')</legend>' +
    (fs.length ? '<ul class="miniaturas">' + fs.map((f, i) => '<li><img src="' + f.url + '" alt="Foto ' + (i + 1) + '">' +
      '<button class="btn chico" type="button" data-a="nov-foto-quitar" data-i="' + i + '" id="nov-foto-quitar-' + i + '">Quitar</button></li>').join('') + '</ul>' : '') +
    (R.novFotosPreparando ? '<p class="ayuda" role="status">Preparando la foto…</p>' : '') +
    (lugar > 0 ? '<label class="btn boton-archivo" id="nov-foto-boton">' + (fs.length ? 'Sumar otra foto' : 'Sacar o elegir una foto') +
      '<input type="file" id="nov-foto" class="archivo-oculto" accept="image/*"' + (lugar > 1 ? ' multiple' : '') + '></label>' : '') +
    '</fieldset>';
}
/* Debajo de una novedad con fotos: el botón para verlas y, ya traídas, las fotos. */
function fotosNovedadHtml(n) {
  const k = cuantasFotos(n);
  if (!k) return '';
  const v = R.fotosVistas[n.id];
  if (v && v.estado === 'lista') {
    return '<div class="fotos-novedad">' + v.urls.map((u, i) => '<img src="' + u + '" alt="Foto ' + (i + 1) + ' de la novedad">').join('') +
      '<button class="enlace" type="button" data-a="nov-fotos-ocultar" data-id="' + n.id + '" id="nov-ocultar-' + n.id + '">Ocultar ' + (k === 1 ? 'la foto' : 'las fotos') + '</button></div>';
  }
  const cargando = v && v.estado === 'cargando';
  return '<div class="fotos-novedad"><button class="enlace" type="button" data-a="nov-fotos-ver" data-id="' + n.id + '" id="nov-ver-' + n.id + '"' + (cargando ? ' disabled' : '') + '>' +
    (cargando ? 'Trayendo ' + (k === 1 ? 'la foto' : 'las fotos') + '…' : k === 1 ? 'Ver la foto' : 'Ver las ' + k + ' fotos') + '</button>' +
    (v && v.estado === 'error' ? '<p class="error" role="alert">' + esc(v.error) + '</p>' : '') + '</div>';
}
function blobDeBase64(b64) {
  const s = atob(b64), o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return new Blob([o], { type: 'image/jpeg' });
}
async function verFotos(id) {
  R.fotosVistas[id] = { estado: 'cargando' };
  render();
  const r = await llamar('novedad_fotos', { p_novedad: Number(id) });
  if (!S) return;
  R.fotosVistas[id] = r.ok ? { estado: 'lista', urls: (r.fotos || []).map(b => URL.createObjectURL(blobDeBase64(b))) }
    : { estado: 'error', error: r.error || 'No se pudieron traer las fotos. Probá de nuevo.' };
  render();
}
function ocultarFotos(id) {
  const v = R.fotosVistas[id];
  if (v && v.urls) v.urls.forEach(u => URL.revokeObjectURL(u));
  delete R.fotosVistas[id];
  render();
}

/* ---------- Legajo de cada persona (022) ----------
   Administración lo carga en Personas; cada persona ve el suyo en Configuración y actualiza su contacto de emergencia y
   sus talles; supervisión ve el contacto en el historial. Las fotos de los documentos solo las trae administración. */
const DOC_FOTOS_MAX = 2;
R.docFotos = [];
R.docFotosPreparando = 0;
R.docVistas = {};
R.verLegajo = false;
async function sumarFotosDoc(lista) {
  const lugar = DOC_FOTOS_MAX - R.docFotos.length - R.docFotosPreparando;
  const archivos = Array.from(lista || []).slice(0, Math.max(0, lugar));
  if (!archivos.length) return;
  R.docFotosPreparando += archivos.length;
  S.ui.errores.doc = '';
  render();
  const quien = S.yo.id, mismo = () => S && S.yo && S.yo.id === quien;
  let fallo = false;
  for (const a of archivos) {
    let f = null;
    try { f = await achicarFoto(a); } catch (e) { fallo = true; }
    R.docFotosPreparando--;
    if (f && mismo()) R.docFotos.push(f); else if (f) URL.revokeObjectURL(f.url);
  }
  if (!mismo()) return;
  if (fallo) S.ui.errores.doc = 'No pudimos abrir una de las fotos. Probá con otra o sacala de nuevo.';
  if (fase === 'app') render();
}
function soltarFotosDoc() {
  (R.docFotos || []).forEach(f => URL.revokeObjectURL(f.url));
  R.docFotos = [];
  const vistas = R.docVistas || {};
  Object.keys(vistas).forEach(id => (vistas[id].urls || []).forEach(u => URL.revokeObjectURL(u)));
  R.docVistas = {};
}
function campoLegajo(id, rotulo, valor, extra) {
  return '<label class="campo" for="' + id + '">' + rotulo + '<input type="text" id="' + id + '" value="' + esc(valor || '') + '"' + (extra || '') + '></label>';
}
/* Los campos del contacto de emergencia y de los talles, con lo que la persona va escribiendo. */
function camposLegajo(l, pre) {
  const d = S.ui.drafts, v = (k, x) => (d[pre + k] != null ? d[pre + k] : x || '');
  const em = (l && l.emergencia) || {}, ta = (l && l.talles) || {};
  return '<fieldset class="campo grupo-legajo"><legend>Contacto de emergencia</legend>' +
      campoLegajo(pre + '-em-nombre', 'Nombre', v('EmNombre', em.nombre), ' maxlength="60" autocomplete="off" data-draft="' + pre + 'EmNombre"') +
      campoLegajo(pre + '-em-tel', 'Teléfono', v('EmTel', em.telefono), ' maxlength="20" inputmode="tel" autocomplete="off" data-draft="' + pre + 'EmTel"') +
      campoLegajo(pre + '-em-vinculo', 'Vínculo', v('EmVinculo', em.vinculo), ' maxlength="30" placeholder="Madre, pareja, hermano…" data-draft="' + pre + 'EmVinculo"') +
    '</fieldset>' +
    '<fieldset class="campo grupo-legajo"><legend>Talles</legend>' +
      campoLegajo(pre + '-t-sup', 'Remera o camisa', v('TSup', ta.superior), ' maxlength="10" placeholder="M" data-draft="' + pre + 'TSup"') +
      campoLegajo(pre + '-t-inf', 'Pantalón', v('TInf', ta.inferior), ' maxlength="10" placeholder="42" data-draft="' + pre + 'TInf"') +
      campoLegajo(pre + '-t-cal', 'Calzado', v('TCal', ta.calzado), ' maxlength="10" inputmode="numeric" placeholder="38" data-draft="' + pre + 'TCal"') +
    '</fieldset>';
}
function leerLegajo(pre, persona, conCuil) {
  const val = id => { const el = document.getElementById(id); return el ? el.value : ''; };
  const o = { persona: persona, emergencia: { nombre: val(pre + '-em-nombre'), telefono: val(pre + '-em-tel'), vinculo: val(pre + '-em-vinculo') },
    talles: { superior: val(pre + '-t-sup'), inferior: val(pre + '-t-inf'), calzado: val(pre + '-t-cal') } };
  if (conCuil) o.cuil = val(pre + '-cuil');
  return o;
}
const ESTADO_DOC = { vencido: 'crit-alta', 'por-vencer': 'crit-media', vigente: 'est-resuelta', 'sin-vencimiento': '' };
function documentoRenglon(x, admin) {
  const e = estadoDocumento(x, S.hoy), k = x.fotos || 0, vista = R.docVistas[x.id];
  const fotos = !admin || !k ? '' : vista && vista.estado === 'lista'
    ? '<div class="fotos-novedad">' + vista.urls.map((u, i) => '<img src="' + u + '" alt="Foto ' + (i + 1) + ' de ' + esc(x.tipo) + '">').join('') +
      '<button class="enlace" type="button" data-a="doc-fotos-ocultar" data-id="' + x.id + '" id="doc-ocultar-' + x.id + '">Ocultar ' + (k === 1 ? 'la foto' : 'las fotos') + '</button></div>'
    : '<div class="fotos-novedad"><button class="enlace" type="button" data-a="doc-fotos-ver" data-id="' + x.id + '" id="doc-ver-' + x.id + '"' + (vista && vista.estado === 'cargando' ? ' disabled' : '') + '>' +
      (vista && vista.estado === 'cargando' ? 'Trayendo…' : k === 1 ? 'Ver la foto' : 'Ver las ' + k + ' fotos') + '</button>' +
      (vista && vista.estado === 'error' ? '<p class="error" role="alert">' + esc(vista.error) + '</p>' : '') + '</div>';
  const quitar = S.ui.docQuitar === x.id
    ? '<div class="provisoria"><p>¿Quitar «' + esc(x.tipo) + '» del legajo? Deja de avisar y sus fotos se borran.</p><div class="botones">' +
      '<button class="btn chico primario" type="button" data-a="doc-quitar-si" data-id="' + x.id + '" id="doc-quitar-si">Sí, quitar</button>' +
      '<button class="btn chico" type="button" data-a="doc-quitar-no" id="doc-quitar-no">Cancelar</button></div></div>'
    : '<span class="botones"><button class="btn chico" type="button" data-a="doc-editar" data-id="' + x.id + '" id="doc-editar-' + x.id + '">Cambiar</button>' +
      '<button class="btn chico" type="button" data-a="doc-quitar" data-id="' + x.id + '" id="doc-quitar-' + x.id + '">Quitar</button></span>';
  return '<li class="documento" id="doc-' + x.id + '"><div class="doc-cabeza"><p class="nombre">' + esc(x.tipo) + '</p>' +
    '<span class="pill' + (ESTADO_DOC[e] ? ' ' + ESTADO_DOC[e] : '') + '">' + textoVence(x, S.hoy) + '</span></div>' +
    (x.nota ? '<p class="sub">' + esc(x.nota) + '</p>' : '') + fotos + (admin ? quitar : '') + '</li>';
}
function docFotosHtml(x) {
  const fs = R.docFotos, lugar = DOC_FOTOS_MAX - fs.length - R.docFotosPreparando, k = x ? x.fotos || 0 : 0;
  return '<fieldset class="campo fotos-nov"><legend>Fotos del documento, si las tenés (hasta 2: frente y dorso)</legend>' +
    (x && k && !fs.length ? '<p class="ayuda">Tiene ' + (k === 1 ? 'una foto' : k + ' fotos') + '. Si elegís otras, reemplazan a ' + (k === 1 ? 'esa' : 'esas') + '.</p>' +
      '<label class="check"><input type="checkbox" id="doc-sin-fotos"> Quitar ' + (k === 1 ? 'la foto' : 'las fotos') + '</label>' : '') +
    (fs.length ? '<ul class="miniaturas">' + fs.map((f, i) => '<li><img src="' + f.url + '" alt="Foto ' + (i + 1) + '">' +
      '<button class="btn chico" type="button" data-a="doc-foto-quitar" data-i="' + i + '" id="doc-foto-quitar-' + i + '">Quitar</button></li>').join('') + '</ul>' : '') +
    (R.docFotosPreparando ? '<p class="ayuda" role="status">Preparando la foto…</p>' : '') +
    (lugar > 0 ? '<label class="btn boton-archivo" id="doc-foto-boton">' + (fs.length ? 'Sumar otra foto' : 'Sacar o elegir una foto') +
      '<input type="file" id="doc-foto" class="archivo-oculto" accept="image/*"' + (lugar > 1 ? ' multiple' : '') + '></label>' : '') +
    '</fieldset>';
}
/* El legajo de una persona, en Administración, Personas. */
function legajoAdminHtml(c) {
  const l = legajoDe(S, c.id), puede = permisosPersona(S.yo, c).editar, docs = documentosDe(S, c.id), d = S.ui.drafts;
  const x = S.ui.docEditar ? docs.find(y => y.id === S.ui.docEditar) || null : null;
  const v = (k, y) => (d[k] != null ? d[k] : y || '');
  const noVence = S.ui.docNoVence != null ? S.ui.docNoVence : !!(x && !x.vence);
  const datos = puede
    ? '<form class="panel relleno form-legajo" data-form="legajo" data-id="' + c.id + '" novalidate>' +
        '<fieldset class="campo grupo-legajo uno"><legend>Datos</legend>' +
          campoLegajo('lg-cuil', 'CUIL', v('lgCuil', l && l.cuil ? cuilTexto(l.cuil) : ''), ' maxlength="13" inputmode="numeric" autocomplete="off" placeholder="20-12345678-6" data-draft="lgCuil"') +
        '</fieldset>' + camposLegajo(l, 'lg') +
        '<div class="botones"><button class="btn primario" type="submit" id="btn-legajo">Guardar el legajo</button></div>' +
        '<p class="error" role="alert">' + esc(S.ui.errores.legajo || '') + '</p>' +
        (l && l.actualizado ? '<p class="ayuda">Actualizado el ' + fechaNumerica(l.actualizado) + '.</p>' : '') + '</form>'
    : '<div class="panel relleno"><p class="sub" id="legajo-protegido">El legajo del superadministrador se cambia solo desde su propia cuenta.</p>' + legajoLecturaHtml(l, true) + '</div>';
  const lista = docs.length ? '<ul class="panel lista-docs">' + docs.map(y => documentoRenglon(y, puede)).join('') + '</ul>'
    : '<p class="panel vacio">Todavía no hay documentos cargados.</p>';
  const form = !puede ? '' :
    '<form class="panel relleno form-documento" data-form="documento" data-id="' + c.id + '" novalidate><h4>' + (x ? 'Cambiar «' + esc(x.tipo) + '»' : 'Cargar un documento') + '</h4>' +
      '<label class="campo" for="doc-tipo">Qué documento es<input type="text" id="doc-tipo" list="tipos-doc" maxlength="60" autocomplete="off" value="' + esc(v('docTipo', x ? x.tipo : '')) + '" data-draft="docTipo"></label>' +
      '<datalist id="tipos-doc">' + TIPOS_DOCUMENTO.map(y => '<option value="' + esc(y) + '">').join('') + '</datalist>' +
      '<label class="campo" for="doc-vence">Vence el<input type="date" id="doc-vence" value="' + esc(v('docVence', x ? x.vence || '' : '')) + '" data-draft="docVence"' + (noVence ? ' disabled' : '') + '></label>' +
      '<label class="check"><input type="checkbox" id="doc-no-vence"' + (noVence ? ' checked' : '') + '> No vence</label>' +
      '<label class="campo" for="doc-nota">Nota, si hace falta<input type="text" id="doc-nota" maxlength="140" value="' + esc(v('docNota', x ? x.nota : '')) + '" data-draft="docNota"></label>' +
      docFotosHtml(x) +
      '<div class="botones"><button class="btn primario" type="submit" id="btn-documento">' + (x ? 'Guardar el cambio' : 'Guardar el documento') + '</button>' +
        (x ? '<button class="btn" type="button" data-a="doc-cancelar" id="doc-cancelar">Cancelar</button>' : '') + '</div>' +
      '<p class="error" role="alert">' + esc(S.ui.errores.doc || '') + '</p></form>';
  return '<section class="seccion" id="legajo"><div class="linea-flex"><h2 id="legajo-titulo" tabindex="-1">Legajo de ' + esc(nombreCompleto(c)) + '</h2>' +
      '<button class="btn chico empuja" type="button" data-a="legajo-cerrar" id="legajo-cerrar">Cerrar el legajo</button></div>' +
    '<p class="bajada">La persona ve su legajo en Configuración y puede actualizar su contacto de emergencia y sus talles; supervisión ve el contacto. Lo que tenga que ver con salud no se carga hasta la consulta legal.</p>' +
    datos + '<h3 class="subtitulo">Documentos</h3><p class="bajada">Cada uno avisa 30 días antes de vencer y el día que vence, a administración y a la persona.</p>' + lista + form + '</section>';
}
function legajoLecturaHtml(l, conCuil) {
  const em = (l && l.emergencia) || {}, ta = (l && l.talles) || {};
  const talles = [ta.superior ? 'remera ' + ta.superior : '', ta.inferior ? 'pantalón ' + ta.inferior : '', ta.calzado ? 'calzado ' + ta.calzado : ''].filter(Boolean);
  return '<dl class="datos-legajo">' +
    (conCuil ? '<div><dt>CUIL</dt><dd>' + (l && l.cuil ? cuilTexto(l.cuil) : 'Sin cargar') + '</dd></div>' : '') +
    '<div><dt>Contacto de emergencia</dt><dd>' + (em.nombre ? esc(em.nombre) + (em.vinculo ? ' (' + esc(em.vinculo) + ')' : '') + ', ' + esc(em.telefono) : 'Sin cargar') + '</dd></div>' +
    '<div><dt>Talles</dt><dd>' + (talles.length ? esc(cap(talles.join(', '))) : 'Sin cargar') + '</dd></div></dl>';
}
/* En Configuración: el legajo propio. */
function legajoConfigHtml() {
  const l = legajoDe(S, S.yo.id), docs = documentosDe(S, S.yo.id);
  return '<section class="seccion" id="mi-legajo"><h2>Tu legajo</h2><p class="bajada">Lo que tiene administración. Si cambió tu contacto de emergencia o tu talle, actualizalo acá.</p>' +
    '<form class="panel relleno form-legajo" data-form="mi-legajo" novalidate>' +
      '<p><span class="sub">CUIL</span><br>' + (l && l.cuil ? cuilTexto(l.cuil) : 'Sin cargar: lo carga administración.') + '</p>' +
      camposLegajo(l, 'ml') +
      '<div class="botones"><button class="btn primario" type="submit" id="btn-mi-legajo">Guardar</button></div>' +
      '<p class="error" role="alert">' + esc(S.ui.errores.miLegajo || '') + '</p></form>' +
    '<h3 class="subtitulo">Tus documentos</h3>' +
    (docs.length ? '<ul class="panel lista-docs">' + docs.map(x => documentoRenglon(x, false)).join('') + '</ul>' +
      '<p class="ayuda">Cuando uno esté por vencer, renovalo y pasáselo a administración.</p>'
      : '<p class="panel vacio">Administración todavía no cargó documentos tuyos.</p>') + '</section>';
}
async function verFotosDoc(id) {
  R.docVistas[id] = { estado: 'cargando' };
  render();
  const r = await llamar('documento_fotos', { p_id: Number(id) });
  if (!S) return;
  R.docVistas[id] = r.ok ? { estado: 'lista', urls: (r.fotos || []).map(b => URL.createObjectURL(blobDeBase64(b))) }
    : { estado: 'error', error: r.error || 'No se pudieron traer las fotos. Probá de nuevo.' };
  render();
}
function ocultarFotosDoc(id) {
  const v = R.docVistas[id];
  if (v && v.urls) v.urls.forEach(u => URL.revokeObjectURL(u));
  delete R.docVistas[id];
  render();
}
function cerrarDocumento() { S.ui.docEditar = null; S.ui.docNoVence = null; S.ui.errores.doc = ''; limpiarBorradores('doc'); soltarFotosDoc(); }

/* ---------- Eventos de la versión real ---------- */

const SOLO_DEMO = ['hora', 'mas', 'dia', 'reiniciar'];
/* Devuelve true si se hizo cargo del clic. */
function clicReal(b) {
  const a = b.dataset.a, id = b.dataset.id;
  if (SOLO_DEMO.indexOf(a) >= 0) return true;
  if (fase === 'pantalla') return true;
  if (a === 'reintentar') { arrancarReal(); return true; }
  if (a === 'salir') { conServidor(salir); return true; }
  if (a === 'cancelar-clave') { fase = 'app'; R.claveVoluntaria = false; R.error = ''; render(); return true; }
  if (!S) return true;
  if (a === 'cambiar-clave') { fase = 'clave'; R.claveVoluntaria = true; R.error = ''; render(); return true; }
  if (a === 'instalar-app') { if (window.instalacion) window.instalacion.pedir(); return true; }
  if (a === 'entrada') { abrirFichaje('entrada'); return true; }
  if (a === 'fichaje-cancelar') { cerrarCamara(); S.ui.fichaje = null; render(); return true; }
  if (a === 'fichaje-reintentar') { buscarUbicacion(); enviarFichaje('', 'ubicacion'); return true; }
  if (a === 'fichaje-manual') {
    const k = S.ui.fichaje;
    if (k) { k.manual = !k.manual; k.error = ''; }
    render();
    return true;
  }
  if (a === 'fichaje-ya-me-fui') {
    const k = S.ui.fichaje;
    if (k) { k.yaMeFui = !k.yaMeFui; k.error = ''; }
    render();
    return true;
  }
  if (a === 'asistido') {
    conServidor(async () => { const r = await llamar('sup_asistido', { p_jornada: Number(b.dataset.j) }); aviso(r.ok ? cap(S.bitacora[0].texto) + '.' : r.error); });
    return true;
  }
  if (a === 'deshacer') { conServidor(async () => { const r = await llamar('sup_deshacer', { p_id: Number(b.dataset.b) }); aviso(r.ok ? 'Resolución deshecha.' : r.error); }); return true; }
  if ((a === 'admin' || a === 'ir-admin') && b.dataset.tab === 'registro') S.ui.registro = null;
  if (a === 'registro-mas') { pedirRegistro(true); return true; }
  if (a === 'copia-bajar') { conServidor(descargarCopia); return true; }
  if (a === 'alta-modelo') {
    try { aviso('Planilla modelo descargada: ' + bajarPlanilla(planillaModelo(), 'alta-de-personas.xlsx') + '.'); } catch (e) { aviso('No pudimos armar la planilla. Probá de nuevo.'); }
    return true;
  }
  if (a === 'alta-cancelar') { S.ui.alta = null; render(); return true; }
  if (a === 'alta-cargar') {
    const R = S.ui.alta && S.ui.alta.R;
    if (!R || R.errores || !R.personas.length) return true;
    conServidor(async () => {
      const r = await llamar('admin_alta_masiva', { p: { personas: R.personas, asigs: R.asigs, avisos: R.avisos } });
      if (r.ok) {
        S.ui.alta = null;
        aviso('Listo: ' + (r.personas === 1 ? 'una persona dada de alta' : r.personas + ' personas dadas de alta') + (r.asignaciones ? ', con ' + r.asignaciones + (r.asignaciones === 1 ? ' asignación' : ' asignaciones') : '') + '. Cada una entra con su DNI y la clave inicial.');
      } else S.ui.alta = Object.assign({}, S.ui.alta, { error: r.error || 'No se pudo dar de alta. Probá de nuevo.' });
    });
    return true;
  }
  if (a === 'pedido-cancelar') {
    conServidor(async () => { const r = await llamar('pedido_cancelar', { p_id: Number(id) }); aviso(r.ok ? 'Pedido cancelado.' : r.error); });
    return true;
  }
  if (a === 'pedido-aprobar' || a === 'pedido-rechazar') {
    const el = document.getElementById('pr-' + id), aprobar = a === 'pedido-aprobar';
    conServidor(async () => {
      const r = await llamar('sup_pedido', { p_id: Number(id), p_accion: aprobar ? 'aprobar' : 'rechazar', p_respuesta: el ? el.value : '' });
      aviso(r.ok ? (aprobar ? 'Pedido aprobado.' + (S.pedidos.some(p => p.id === id && p.tipo === 'cambio') ? ' El cambio de turno se carga en Asignaciones.' : ' La ausencia ya quedó cargada.') : 'Pedido respondido: no aprobado.') : r.error);
    });
    return true;
  }
  if (a === 'fallas-guardados-ok') { S.ui.fallasGuardados = []; render(); return true; }
  if (a === 'nov-foto-quitar') { const f = R.novFotos.splice(Number(b.dataset.i), 1)[0]; if (f) URL.revokeObjectURL(f.url); render(); return true; }
  if (a === 'nov-fotos-ver') { verFotos(id); return true; }
  if (a === 'nov-fotos-ocultar') { ocultarFotos(id); return true; }
  if (a === 'avisos-activar') { conServidor(activarAvisos); return true; }
  if (a === 'avisos-desactivar') {
    conServidor(async () => { const ok = await quitarAvisosDeEsteEquipo(); R.push = { estado: 'inactivo', sincronizado: false }; aviso(ok ? 'Listo: los avisos ya no llegan a este equipo.' : 'No se pudo avisar al servidor. Probá de nuevo.'); await refrescar(true); });
    return true;
  }
  if (a === 'avisos-probar') {
    conServidor(async () => { const r = await llamar('notif_probar'); aviso(r.ok ? 'En unos segundos te llega un aviso de prueba.' : r.error); });
    return true;
  }
  if (a === 'comunicado-leido') {
    conServidor(async () => { const r = await llamar('comunicado_leido', { p_id: Number(id) }); aviso(r.ok ? 'Gracias. Quedó registrado que lo leíste.' : r.error); });
    return true;
  }
  if (a === 'comunicado-retirar') { S.ui.retirar = id; render(); return true; }
  if (a === 'comunicado-retirar-no') { S.ui.retirar = null; render(); return true; }
  if (a === 'comunicado-retirar-si') {
    conServidor(async () => { const r = await llamar('comunicado_retirar', { p_id: Number(id) }); S.ui.retirar = null; aviso(r.ok ? 'Comunicado retirado. Ya no lo ve quien no lo leyó.' : r.error); });
    return true;
  }
  if (a === 'sup-restablecer') { S.ui.restablecer = id; S.ui.provisoria = null; render(); return true; }
  if (a === 'sup-restablecer-no') { S.ui.restablecer = null; render(); return true; }
  if (a === 'sup-provisoria-ok') { S.ui.provisoria = null; render(); return true; }
  if (a === 'sup-restablecer-si') {
    conServidor(async () => {
      const r = await llamar('sup_restablecer', { p_persona: Number(id) });
      S.ui.restablecer = null;
      if (r.ok) S.ui.provisoria = { c: id, clave: r.clave }; else aviso(r.error);
    });
    return true;
  }
  if (a === 'quitar-aviso') { conServidor(async () => { const r = await llamar('sup_aviso', { p_id: Number(id) }); if (!r.ok && r.error) aviso(r.error); }); return true; }
  if (a === 'marca-visto') { conServidor(async () => { const r = await llamar('sup_marca', { p_id: Number(id), p_accion: 'visto' }); if (!r.ok && r.error) aviso(r.error); }); return true; }
  if (a === 'marca-anular') { S.ui.anular = id; render(); return true; }
  if (a === 'marca-anular-no') { S.ui.anular = null; render(); return true; }
  if (a === 'marca-anular-si') {
    conServidor(async () => { const r = await llamar('sup_marca', { p_id: Number(id), p_accion: 'anular' }); S.ui.anular = null; aviso(r.ok ? 'Fichaje anulado. El turno vuelve a esperar esa marca.' : r.error); });
    return true;
  }
  if (a === 'quitar-franja') { conServidor(async () => { const r = await aplicarAdmin(X => { quitarFranja(X, id); return ''; }); aviso(r.error || 'Franja contratada quitada.'); }); return true; }
  if (a === 'quitar-licencia') { conServidor(async () => { const r = await aplicarAdmin(X => { quitarLicencia(X, id); return ''; }); aviso(r.error || 'Ausencia quitada.'); }); return true; }
  if (a === 'quitar-feriado') { conServidor(async () => { const r = await aplicarAdmin(X => { quitarFeriado(X, b.dataset.f); return ''; }); aviso(r.error || 'Fecha quitada del calendario.'); }); return true; }
  if (a === 'sugerido') {
    conServidor(async () => { const r = await aplicarAdmin(X => ponerParam(X, 'recFeriado', SUGERIDO.recFeriado) || ponerParam(X, 'recNoLab', SUGERIDO.recNoLab)); aviso(r.error || 'Tratamiento sugerido aplicado.'); });
    return true;
  }
  if (a === 'clave-inicial-cambiar') { S.ui.cambiarInicial = true; render(); return true; }
  if (a === 'persona-editar') { S.ui.editar = id || null; render(); return true; }
  if (a === 'legajo-abrir') {
    const abrir = S.ui.legajo !== id;
    S.ui.legajo = abrir ? id : null; S.ui.docQuitar = null; S.ui.errores.legajo = ''; limpiarBorradores('lg'); cerrarDocumento();
    R.verLegajo = abrir; render(); return true;
  }
  if (a === 'legajo-cerrar') { S.ui.legajo = null; S.ui.docQuitar = null; limpiarBorradores('lg'); cerrarDocumento(); render(); return true; }
  if (a === 'doc-editar') {
    cerrarDocumento(); S.ui.docEditar = id; S.ui.docQuitar = null; render();
    const el = document.getElementById('doc-tipo'); if (el) { try { el.focus(); } catch (e) { /* sin foco */ } }
    return true;
  }
  if (a === 'doc-cancelar') { cerrarDocumento(); render(); return true; }
  if (a === 'doc-quitar') { S.ui.docQuitar = id; render(); return true; }
  if (a === 'doc-quitar-no') { S.ui.docQuitar = null; render(); return true; }
  if (a === 'doc-quitar-si') {
    conServidor(async () => {
      const r = await llamar('documento_quitar', { p_id: Number(id) });
      S.ui.docQuitar = null;
      if (r.ok) { if (S.ui.docEditar === id) cerrarDocumento(); aviso('Documento quitado del legajo.'); }
      else if (r.error) aviso(r.error);
    });
    return true;
  }
  /* Quién cubre una falta: supervisión ofrece el turno, retira la propuesta o cancela el reemplazo; la persona acepta o
     dice que no puede. Antes de mandar, las mismas reglas sobre una copia del estado. */
  if (a === 'cubrir-ofrecer') {
    const j = porId(S, S.ui.cubrir), cId = b.dataset.c, h = j ? horarioCubrir(j) : null;
    const err = !j ? 'Ese turno ya no está en la lista.' : ofrecerReemplazo(clonar(S), j.id, cId, h.ti, h.tf);
    if (err) { aviso(err); return true; }
    const quien = nombreCompleto(colab(S, cId));
    conServidor(async () => {
      const r = await llamar('reemplazo_ofrecer', { p: { jornada: j.id, persona: cId, ti: h.ti, tf: h.tf } });
      if (r.ok) aviso('Se lo ofreciste a ' + quien + ': lo ve al abrir la aplicación y, si activó los avisos, también en el teléfono.');
      else if (r.error) aviso(r.error);
    });
    return true;
  }
  if (a === 'cubrir-retirar' || a === 'cubrir-cancelar-si') {
    const x = (S.reemplazos || []).find(z => z.id === id);
    if (!x) return true;
    const quien = nombreCompleto(colab(S, x.c)), cancela = a === 'cubrir-cancelar-si';
    conServidor(async () => {
      const r = await llamar('reemplazo_retirar', { p_id: Number(id) });
      S.ui.cubCancelar = null;
      if (r.ok) aviso(cancela ? 'Reemplazo cancelado. Le avisamos a ' + quien + '.' : 'Propuesta retirada.');
      else if (r.error) aviso(r.error);
    });
    return true;
  }
  if (a === 'reemplazo-si' || a === 'reemplazo-no') {
    const x = (S.reemplazos || []).find(z => z.id === id);
    if (!x) return true;
    const acepta = a === 'reemplazo-si', texto = acepta ? reemplazoAceptadoTexto(x) : 'Gracias por avisar. Supervisión ya lo sabe.';
    conServidor(async () => {
      const r = await llamar('reemplazo_responder', { p_id: Number(id), p_acepta: acepta });
      if (r.ok) aviso(texto);
      else if (r.error) aviso(r.error);
    });
    return true;
  }
  if (a === 'doc-fotos-ver') { verFotosDoc(id); return true; }
  if (a === 'doc-fotos-ocultar') { ocultarFotosDoc(id); return true; }
  if (a === 'doc-foto-quitar') { const i = Number(b.dataset.i), f = R.docFotos[i]; if (f) { URL.revokeObjectURL(f.url); R.docFotos.splice(i, 1); } render(); return true; }
  if (a === 'persona-guardar') {
    const c = colab(S, id), val = k => { const el = document.getElementById('pe-' + k + '-' + id); return el ? el.value : ''; };
    conServidor(async () => {
      const r = await llamar('admin_persona', { p: { id: id, dni: val('dni'), nombre: val('nombre'), apellido: val('apellido'), rol: document.getElementById('pe-rol-' + id) ? val('rol') : c.rol, activa: c ? c.activa !== false : true } });
      if (r.ok) { S.ui.editar = null; aviso('Datos guardados.'); } else aviso(r.error);
    });
    return true;
  }
  if (a === 'persona-baja') {
    const c = colab(S, id);
    conServidor(async () => {
      const r = await llamar('admin_persona', { p: { id: id, dni: c.dni, nombre: c.nombre, apellido: c.apellido, rol: c.rol, activa: c.activa === false } });
      aviso(r.ok ? (c.activa === false ? 'Persona reactivada.' : 'Persona dada de baja: ya no puede ingresar.') : r.error);
    });
    return true;
  }
  if (a === 'persona-restablecer') {
    conServidor(async () => { const r = await llamar('admin_restablecer', { p_persona: Number(id) }); aviso(r.ok ? 'Clave restablecida: vuelve a ingresar con la clave inicial y elige una nueva.' : r.error); });
    return true;
  }
  if (a === 'persona-telefono') {
    conServidor(async () => {
      const r = await llamar('admin_telefono', { p_persona: Number(id), p_accion: b.dataset.que });
      aviso(r.ok ? (b.dataset.que === 'aceptar' ? 'Teléfono nuevo aceptado.' : 'Teléfono liberado: el próximo con el que fiche queda registrado.') : r.error);
    });
    return true;
  }
  if (a === 'sede-vincular') {
    conServidor(async () => {
      const antes = (S.sedes.find(x => x.id === id) || {}).pantallas || [];
      const r = await llamar('admin_vincular', { p_sede: Number(id) });
      if (r.ok) { S.ui.vinculo = { sede: id, codigo: r.codigo, hasta: Date.now() + 15 * 60000, antes: antes.map(t => t.id) }; S.ui.vinculada = null; }
      else aviso(r.error);
    });
    return true;
  }
  if (a === 'quitar-categoria' || a === 'quitar-categoria-si') {
    if (a === 'quitar-categoria' && S.colabs.some(c => c.cat === id && c.activa !== false)) { S.ui.quitarCat = id; render(); return true; }
    S.ui.quitarCat = null;
    conServidor(async () => {
      const r = await aplicarAdmin(X => { quitarCategoria(X, id); return ''; });
      aviso(r.error || (a === 'quitar-categoria-si' ? 'Categoría quitada. Quien la tenía quedó sin categoría.' : 'Categoría quitada.'));
    });
    return true;
  }
  if (a === 'sede-pasar' || a === 'sede-pasar-no') { S.ui.pasar = a === 'sede-pasar' ? id : null; render(); return true; }
  if (a === 'sede-pasar-si') {
    const s = S.sedes.find(x => x.id === id);
    S.ui.pasar = null;
    if (!s) { render(); return true; }
    conServidor(async () => {
      const r = await llamar('admin_sede', { p: { id: id, nombre: s.nombre, direccion: s.direccion, lat: s.lat == null ? '' : String(s.lat), lon: s.lon == null ? '' : String(s.lon), radio: String(s.radio), verificacion: 'pantalla', activa: s.activa !== false } });
      if (r.ok) { S.ui.qrSede = null; delete S.ui.drafts['se' + id + 'Ver']; }
      aviso(r.ok ? s.nombre + ' pasó a QR que cambia. Vinculá una pantalla en la sede para empezar.' : r.error);
    });
    return true;
  }
  if (a === 'sede-codigo') {
    conServidor(async () => { const r = await llamar('admin_sede_codigo', { p_sede: Number(id) }); aviso(r.ok ? 'Códigos cambiados. Los anteriores ya no sirven.' : r.error); });
    return true;
  }
  if (a === 'sede-activa') {
    const s = S.sedes.find(x => x.id === id);
    if (s.activa !== false && S.asigs.some(x => x.sede === id && x.activa)) { aviso('Esta sede tiene asignaciones activas. Desactivalas en Asignaciones antes de darla de baja.'); return true; }
    conServidor(async () => {
      const r = await llamar('admin_sede', { p: { id: id, nombre: s.nombre, direccion: s.direccion, lat: s.lat == null ? '' : String(s.lat), lon: s.lon == null ? '' : String(s.lon), radio: String(s.radio), verificacion: s.verificacion, activa: s.activa === false } });
      aviso(r.ok ? (s.activa === false ? 'Sede reactivada.' : 'Sede dada de baja.') : r.error);
    });
    return true;
  }
  if (a === 'pantalla-desvincular') { conServidor(async () => { const r = await llamar('admin_pantalla', { p_id: Number(id) }); aviso(r.ok ? 'Pantalla desvinculada.' : r.error); }); return true; }
  if (a === 'sede-qr') { S.ui.qrSede = S.ui.qrSede === id ? null : id; render(); return true; }
  if (a === 'imprimir') { window.print(); return true; }
  if (a === 'sede-aqui') {
    const p = b.dataset.p;
    aviso('Buscando tu ubicación…');
    buscarUbicacion().then(pos => {
      if (!S) return;
      if (!pos) { aviso('No pudimos leer tu ubicación. Revisá que el navegador tenga permiso.'); return; }
      S.ui.drafts[p + 'Ubi'] = pos.lat.toFixed(6) + ', ' + pos.lon.toFixed(6);
      aviso('Ubicación tomada, con ' + Math.round(pos.precision) + ' m de precisión. Guardá para confirmarla.');
      render();
    });
    return true;
  }
  return false;
}
/* Devuelve true si se hizo cargo del cambio. */
function cambioReal(t) {
  if (!S) return true;
  if (t.id === 'am-archivo') { leerAltaMasiva(t.files && t.files[0]); t.value = ''; return true; }
  if (t.id === 'nov-foto') { sumarFotos(t.files); t.value = ''; return true; }
  if (t.id === 'doc-foto') { sumarFotosDoc(t.files); t.value = ''; return true; }
  if (t.id === 'doc-no-vence') { S.ui.docNoVence = t.checked; render(); return true; }
  const ds = t.dataset, valor = t.type === 'checkbox' ? t.checked : t.value;
  let accion = null, exceso = '';
  if (ds.asig) { accion = X => editarAsig(X, ds.asig, ds.campo, valor, ds.dia); exceso = 'La asignación supera el tope diario. Supervisión ya tiene el aviso.'; }
  else if (ds.franja) accion = X => editarFranja(X, ds.franja, ds.campo, valor, ds.dia);
  else if (ds.feriado) accion = X => editarFeriado(X, ds.feriado, t.value);
  else if (ds.param) { accion = X => ponerParam(X, ds.param, t.value); exceso = 'Tope actualizado. Supervisión ya tiene el aviso.'; }
  else if (ds.sueldo) accion = X => ponerSueldo(X, ds.sueldo, t.value);
  else if (ds.categoria) accion = X => editarCategoria(X, ds.categoria, ds.campo, t.value);
  else if (ds.catPersona) accion = X => ponerCategoriaPersona(X, ds.catPersona, t.value);
  else if (ds.ingreso) accion = X => ponerIngreso(X, ds.ingreso, t.value);
  if (accion) {
    conServidor(async () => {
      const r = await aplicarAdmin(accion);
      if (r.error) aviso(r.error);
      else if (ds.sueldo || ds.categoria) aviso('Guardado.');
      else if (r.avisos && exceso) aviso(exceso);
      else if (ds.asig && ds.campo === 'modalidad') aviso('Modalidad cambiada. Revisá que el valor sea el que corresponde.');
    });
    return true;
  }
  if (ds.nov) { conServidor(async () => { const r = await llamar('sup_novedad', { p_id: Number(ds.nov), p_estado: t.value }); if (!r.ok && r.error) aviso(r.error); }); return true; }
  return false;
}
/* Devuelve true si se hizo cargo del formulario. */
function envioReal(f) {
  const tipo = f.dataset.form;
  const val = id => { const el = document.getElementById(id); return el ? el.value : ''; };
  if (tipo === 'ingreso') { const d = val('in-dni'), c = val('in-clave'); conServidor(() => ingresar(d, c)); return true; }
  if (tipo === 'instalar') {
    const v = { codigo: val('ins-codigo'), dni: val('ins-dni'), nombre: val('ins-nombre'), apellido: val('ins-apellido'), clave: val('ins-clave'), clave2: val('ins-clave2') };
    conServidor(() => instalar(v));
    return true;
  }
  if (tipo === 'clave') { const n = val('cl-nueva'), r2 = val('cl-repetir'); conServidor(() => cambiarClave(n, r2)); return true; }
  if (tipo === 'pantalla-vincular') { const c = val('pv-codigo'), n = val('pv-nombre'); vincularPantalla(c, n); return true; }
  if (!S) return true;
  const d = S.ui.drafts, c = colabSel(S);
  const limpiar = claves => claves.forEach(k => { delete d[k]; });
  if (tipo === 'cierre') {
    const j = c ? tramoActual(S, c.id) : null, k = S.ui.cierre;
    if (!j || j.entrada == null || !k) { render(); return true; }
    const datos = datosCierre(j, k, d, val);
    if (datos) abrirFichaje('salida', datos); else render();
    return true;
  }
  if (tipo === 'codigo') {
    const v = val('fichaje-codigo').replace(/\D/g, ''), k = S.ui.fichaje;
    if (!k) return true;
    if (v.length !== 6) { k.error = 'Escribí los 6 números del código.'; render(); return true; }
    enviarFichaje(v, 'codigo');
    return true;
  }
  if (tipo === 'ya-me-fui') {
    const k = S.ui.fichaje, j = k ? porId(S, k.j) : null;
    if (!j) return true;
    const h = aRel(j, aMin(val('ymf-hora')));
    if (h == null) { k.error = 'Indicá a qué hora terminaste.'; render(); return true; }
    if (h <= j.entrada || h > relDe(S, j)) { k.error = 'La hora tiene que estar entre tu entrada de las ' + hm(j.entrada) + ' y ahora.'; render(); return true; }
    conServidor(async () => {
      const r = await llamar('salida_declarada', { p_jornada: Number(j.id), p_hora: h });
      if (r.ok) { cerrarCamara(); S.ui.fichaje = null; S.ui.cierre = null; S.ui.recien = j.id; S.ui.arriba = true; aviso('Enviado. Tu supervisor va a validar la hora de salida.'); }
      else k.error = r.error;
    });
    return true;
  }
  if (tipo === 'olvido') {
    const j = porId(S, f.dataset.j), h = j ? aRel(j, aMin(val('olvido-hora'))) : null;
    const err = declararOlvido(clonar(S), f.dataset.j, aMin(val('olvido-hora')));
    S.ui.errores.olvido = err;
    if (err) { render(); return true; }
    conServidor(async () => { const r = await llamar('declarar_olvido', { p_jornada: Number(f.dataset.j), p_hora: h }); if (r.ok) aviso('Enviado. Tu supervisor lo va a revisar.'); else S.ui.errores.olvido = r.error; });
    return true;
  }
  if (tipo === 'descargo') {
    const err = enviarDescargo(clonar(S), f.dataset.j, d.descargo);
    S.ui.errores.descargo = err;
    if (err) { render(); return true; }
    conServidor(async () => {
      const r = await llamar('descargo', { p_jornada: Number(f.dataset.j), p_texto: d.descargo });
      if (r.ok) { S.ui.descargo = null; d.descargo = ''; aviso('Enviado a tu supervisor. Gracias por avisar.'); } else S.ui.errores.descargo = r.error;
    });
    return true;
  }
  if (tipo === 'legajo') {
    const c = S.colabs.find(x => x.id === f.dataset.id), p = leerLegajo('lg', f.dataset.id, true), rv = revisarLegajo(p, c ? c.dni : '');
    S.ui.errores.legajo = rv.error;
    if (rv.error) { render(); return true; }
    conServidor(async () => {
      const r = await llamar('legajo_guardar', { p: p });
      if (r.ok) { limpiarBorradores('lg'); aviso(r.sinCambios ? 'No había cambios para guardar.' : 'Legajo guardado.' + (rv.aviso ? ' ' + rv.aviso : '')); }
      else S.ui.errores.legajo = r.error;
    });
    return true;
  }
  if (tipo === 'mi-legajo') {
    const p = leerLegajo('ml', S.yo.id, false), rv = revisarLegajo(p, '');
    S.ui.errores.miLegajo = rv.error;
    if (rv.error) { render(); return true; }
    conServidor(async () => {
      const r = await llamar('legajo_guardar', { p: p });
      if (r.ok) { limpiarBorradores('ml'); aviso(r.sinCambios ? 'No había cambios para guardar.' : 'Tus datos quedaron guardados.'); }
      else S.ui.errores.miLegajo = r.error;
    });
    return true;
  }
  if (tipo === 'documento') {
    const marcado = id => { const el = document.getElementById(id); return !!(el && el.checked); };
    const noVence = marcado('doc-no-vence'), sinFotos = marcado('doc-sin-fotos');
    const p = { persona: f.dataset.id, tipo: val('doc-tipo'), vence: noVence ? '' : val('doc-vence'), noVence: noVence, nota: val('doc-nota') };
    if (S.ui.docEditar) p.id = S.ui.docEditar;
    const err = R.docFotosPreparando ? 'Esperá a que termine de preparar la foto.' : revisarDocumento(p);
    S.ui.errores.doc = err;
    if (err) { render(); return true; }
    delete p.noVence;
    const fotos = R.docFotos.slice();
    if (fotos.length) p.fotos = fotos.map(x => x.b64); else if (sinFotos) p.fotos = [];
    conServidor(async () => {
      const r = await llamar('documento_guardar', { p: p });
      if (r.ok) { cerrarDocumento(); aviso(p.id ? 'Documento actualizado.' : 'Documento guardado en el legajo.'); }
      else S.ui.errores.doc = r.error;
    });
    return true;
  }
  if (tipo === 'novedad') {
    const p = { tipo: d.novTipo || 'insumos', crit: d.novCrit || 'media', texto: d.novTexto, sede: val('nov-sede') || (c ? sedeActual(S, c.id) : '') };
    const err = R.novFotosPreparando ? 'Esperá a que termine de preparar la foto.' : agregarNovedad(clonar(S), S.yo.id, p);
    S.ui.errores.nov = err;
    if (err) { render(); return true; }
    const fotos = R.novFotos.slice();
    p.fotos = fotos.map(x => x.b64);
    conServidor(async () => {
      const r = await llamar('novedad', { p: p });
      if (r.ok) {
        d.novTexto = '';
        fotos.forEach(x => URL.revokeObjectURL(x.url));
        R.novFotos = R.novFotos.filter(x => fotos.indexOf(x) < 0);
        aviso(fotos.length ? 'Novedad enviada con ' + (fotos.length === 1 ? 'la foto' : 'las ' + fotos.length + ' fotos') + '. Gracias por avisar.' : 'Novedad enviada. Gracias por avisar.');
      } else S.ui.errores.nov = r.error;
    });
    return true;
  }
  if (tipo === 'resolver') {
    const id = f.dataset.j, marcado = f.querySelector('input[type="radio"]:checked'), j = porId(S, id);
    const que = marcado ? marcado.value : '', hora = aMin(val('val-' + id));
    const err = resolver(clonar(S), id, que, hora);
    if (err) { S.ui.casos[id] = { que: que, hora: j ? aRel(j, hora) : null, error: err }; render(); return true; }
    conServidor(async () => {
      const r = await llamar('sup_resolver', { p_jornada: Number(id), p_tipo: que, p_hora: que === 'ok' ? null : aRel(j, hora) });
      if (r.ok) { delete S.ui.casos[id]; aviso('Resuelto. ' + cap(S.bitacora[0].texto) + '.'); } else S.ui.casos[id] = { que: que, hora: aRel(j, hora), error: r.error };
    });
    return true;
  }
  if (tipo === 'pedido') {
    const p = { tipo: val('pd-tipo'), desde: val('pd-desde'), hasta: val('pd-hasta') || val('pd-desde'), texto: val('pd-texto') };
    const err = pedirDias(clonar(S), S.yo.id, p);
    S.ui.errores.pedido = err;
    if (err) { render(); return true; }
    conServidor(async () => {
      const r = await llamar('pedido_nuevo', { p: p });
      if (r.ok) { limpiar(['pdTipo', 'pdDesde', 'pdHasta', 'pdTexto']); aviso('Pedido enviado. La respuesta te llega acá.'); } else S.ui.errores.pedido = r.error;
    });
    return true;
  }
  if (tipo === 'comunicado') {
    const p = { sede: val('co-sede'), texto: val('co-texto') };
    const err = mandarComunicado(clonar(S), colab(S, S.yo.id) || S.yo, p);
    S.ui.errores.comunicado = err;
    if (err) { render(); return true; }
    conServidor(async () => {
      const r = await llamar('comunicado_nuevo', { p: p });
      if (r.ok) { limpiar(['coSede', 'coTexto']); aviso('Comunicado enviado a ' + cuantos(r.personas, 'persona', 'personas') + '.'); } else S.ui.errores.comunicado = r.error;
    });
    return true;
  }
  if (tipo === 'horas') {
    const id = f.dataset.j, h = leerHoras(f), err = cargarHoras(clonar(S), id, h);
    if (err) { S.ui.horas = Object.assign({}, S.ui.horas, h, { error: err }); render(); return true; }
    conServidor(async () => {
      const r = await llamar('sup_horas', { p_jornada: Number(id), p_entrada: h.entrada, p_salida: h.salida, p_motivo: h.motivo });
      if (r.ok) { S.ui.horas = null; aviso(cap(S.bitacora[0].texto) + '.'); } else S.ui.horas = Object.assign({}, S.ui.horas, h, { error: r.error });
    });
    return true;
  }
  if (tipo === 'justificar') {
    const id = f.dataset.j, motivo = val('mot-' + id);
    conServidor(async () => { const r = await llamar('sup_justificar', { p_jornada: Number(id), p_motivo: motivo }); aviso(r.ok ? cap(S.bitacora[0].texto) + '.' : r.error); });
    return true;
  }
  if (tipo === 'asig') {
    const p = { colab: val('as-colab'), nombre: '', sede: val('as-sede'), dias: borradorDias('asigDias', [1, 2, 3, 4, 5]), ti: val('as-ti'), tf: val('as-tf'), modalidad: val('as-mod'), valor: val('as-valor'), desde: val('as-desde'), hasta: val('as-hasta') };
    conServidor(async () => {
      const r = await aplicarAdmin(X => agregarAsig(X, p));
      S.ui.errores.asig = r.error;
      if (!r.error) { limpiar(['asigColab', 'asigNombre', 'asigSede', 'asigDias', 'asigTi', 'asigTf', 'asigMod', 'asigValor', 'asigDesde', 'asigHasta']); aviso('Asignación agregada.' + (r.avisos ? ' Supera el tope diario: supervisión ya tiene el aviso.' : '')); }
    });
    return true;
  }
  if (tipo === 'franja') {
    const p = { sede: S.ui.sedeGrilla || (S.sedes[0] || {}).id, dias: borradorDias('frDias', SEMANA), ti: val('nf-ti'), tf: val('nf-tf'), dot: val('nf-dot') };
    conServidor(async () => {
      const r = await aplicarAdmin(X => agregarFranja(X, p));
      S.ui.errores.franja = r.error;
      if (!r.error) { limpiar(['frDias', 'frTi', 'frTf', 'frDot']); aviso('Franja contratada agregada.'); }
    });
    return true;
  }
  if (tipo === 'licencia') {
    const p = { colab: val('li-colab'), tipo: val('li-tipo'), desde: val('li-desde'), hasta: val('li-hasta') };
    conServidor(async () => {
      const r = await aplicarAdmin(X => agregarLicencia(X, p));
      S.ui.errores.licencia = r.error;
      if (!r.error) { limpiar(['licColab', 'licTipo', 'licDesde', 'licHasta']); aviso('Ausencia cargada. La grilla ya muestra las franjas que quedan sin cubrir.'); }
    });
    return true;
  }
  if (tipo === 'categoria') {
    const p = { codigo: val('nc-codigo'), nombre: val('nc-nombre'), basico: val('nc-basico'), noRem: val('nc-norem') };
    conServidor(async () => {
      const r = await aplicarAdmin(X => agregarCategoria(X, p));
      S.ui.errores.categoria = r.error;
      if (!r.error) { limpiar(['catCodigo', 'catNombre', 'catBasico', 'catNoRem']); aviso('Categoría agregada.'); }
    });
    return true;
  }
  if (tipo === 'feriado') {
    const p = { f: val('fe-f'), nombre: val('fe-nombre'), tipo: val('fe-tipo') };
    conServidor(async () => {
      const r = await aplicarAdmin(X => agregarFeriado(X, p));
      S.ui.errores.feriado = r.error;
      if (!r.error) { limpiar(['ferF', 'ferNombre', 'ferTipo']); aviso('Fecha agregada al calendario.'); }
    });
    return true;
  }
  if (tipo === 'clave-inicial') {
    const v = val('ci-clave');
    conServidor(async () => {
      const r = await llamar('admin_clave_inicial', { p_clave: v });
      S.ui.errores.claveInicial = r.ok ? '' : r.error;
      if (r.ok) { S.ui.cambiarInicial = false; aviso('Clave inicial guardada.'); }
    });
    return true;
  }
  if (tipo === 'persona-alta') {
    const p = { dni: val('pa-dni'), nombre: val('pa-nombre'), apellido: val('pa-apellido'), rol: val('pa-rol') };
    conServidor(async () => {
      const r = await llamar('admin_persona', { p: p });
      S.ui.errores.persona = r.ok ? '' : r.error;
      if (r.ok) { limpiar(['paDni', 'paNombre', 'paApellido', 'paRol']); aviso('Alta lista. Ingresa con su DNI y la clave inicial, y el sistema le pide elegir la suya.'); }
    });
    return true;
  }
  if (tipo === 'sede') {
    const id = f.dataset.id, p = id ? 'se' + id : 'sn', x = datosSede(p, id);
    if (x.error) { S.ui.errores[p] = x.error; render(); return true; }
    const antes = id ? S.sedes.find(s => s.id === id) : null;
    conServidor(async () => {
      let aproximada = false;
      if (x.enlace) {
        const u = await resolverEnlace(x.enlace);
        if (!S) return;
        if (u.error != null) { S.ui.errores[p] = u.error; return; }
        x.p.lat = u.lat; x.p.lon = u.lon; aproximada = u.aproximada;
      }
      const movida = x.p.lat !== '' && (!antes || String(antes.lat) !== x.p.lat || String(antes.lon) !== x.p.lon);
      const r = await llamar('admin_sede', { p: x.p });
      S.ui.errores[p] = r.ok ? '' : r.error;
      if (r.ok) {
        limpiarBorradores(p);
        aviso((id ? 'Sede guardada.' : 'Sede agregada.') + (aproximada ? ' El enlace solo traía el centro del mapa: revisá el punto con Ver en el mapa.' : movida ? ' Revisá el punto con Ver en el mapa.' : ''));
      }
    });
    return true;
  }
  return false;
}

/* ---------- Pantalla de la sede ---------- */

async function totp(secreto, paso) {
  const llave = await crypto.subtle.importKey('raw', secreto, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const msg = new DataView(new ArrayBuffer(8));
  msg.setUint32(0, Math.floor(paso / 4294967296));
  msg.setUint32(4, paso >>> 0);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', llave, msg.buffer));
  const o = h[h.length - 1] & 15;
  const n = (((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) >>> 0;
  return String(n % 1000000).padStart(6, '0');
}
function bytesDe(base64) { const t = atob(base64), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; }
/* La pantalla guarda lo último que supo de su sede: si se reinicia sin conexión, sigue mostrando códigos que valen. */
function recordarPantalla() {
  try { localStorage.setItem(CLAVE_PANTALLA_DATOS, JSON.stringify({ sede: pan.sede, sedeId: pan.sedeId, modo: pan.modo, fijo: pan.fijo, secreto: pan.secretoTexto, desfase: pan.desfase })); } catch (e) { /* sin almacenamiento, necesita conexión al prender */ }
}
function olvidarPantalla() {
  try { localStorage.removeItem(CLAVE_PANTALLA); localStorage.removeItem(CLAVE_PANTALLA_DATOS); } catch (e) { /* nada que borrar */ }
}
async function sincronizarPantalla() {
  if (!pan.token) return;
  const r = await llamar('pantalla_estado', { p_token: pan.token }, true);
  if (r.ok) {
    Object.assign(pan, { sede: r.sede, sedeId: r.sedeId, modo: r.verificacion, fijo: r.fijo, secreto: bytesDe(r.secreto), desfase: r.ts - Date.now(), sinRed: false, sincronizada: Date.now() });
    if (pan.secretoTexto !== r.secreto) { pan.secretoTexto = r.secreto; pan.paso = -1; }
    recordarPantalla();
  } else if (r.red) pan.sinRed = true;
  else { olvidarPantalla(); pan = { token: null, paso: -1, desfase: 0, sinRed: false, error: r.error }; }
}
async function vincularPantalla(codigo, nombre) {
  const c = String(codigo || '').replace(/\D/g, '');
  if (c.length !== 8) { pan.error = 'El código tiene 8 números.'; pan.codigoPuesto = null; dibujarPantalla(); return; }
  const r = await llamar('pantalla_vincular', { p_codigo: c, p_nombre: nombre }, true);
  if (!r.ok) { pan.error = r.error; pan.codigoPuesto = null; dibujarPantalla(); return; }
  try { localStorage.setItem(CLAVE_PANTALLA, r.token); } catch (e) { /* sin almacenamiento, la pantalla se pierde al recargar */ }
  pan = { token: r.token, paso: -1, desfase: 0, sinRed: false };
  await sincronizarPantalla();
  dibujarPantalla();
}
function dibujarPantalla() {
  const v = $('#vista');
  if (!pan.token) {
    /* Se vuelve a dibujar sin perder lo escrito ni el foco. */
    const foco = document.activeElement && document.activeElement.id, antes = {};
    for (const id of ['pv-codigo', 'pv-nombre']) { const el = document.getElementById(id); if (el) antes[id] = el.value; }
    const puesto = pan.codigoPuesto ? pan.codigoPuesto.slice(0, 4) + ' ' + pan.codigoPuesto.slice(4) : '';
    v.innerHTML = '<div class="acceso"><form class="acceso-caja" data-form="pantalla-vincular" novalidate>' + marcaHtml() +
      '<h1>Pantalla de la sede</h1><p>' + (puesto ? 'El código de vinculación ya está puesto. Ponele un nombre a esta pantalla y tocá Vincular.' : 'Esta pantalla muestra el código para fichar. Vinculala con el código que da Administración, en la pestaña Sedes.') + '</p>' +
      '<label class="campo" for="pv-codigo">Código de vinculación<input type="text" id="pv-codigo" class="codigo" inputmode="numeric" autocomplete="off" maxlength="9" placeholder="0000 0000" value="' + esc(puesto) + '"></label>' +
      '<label class="campo" for="pv-nombre">Nombre de esta pantalla<input type="text" id="pv-nombre" maxlength="60" placeholder="Recepción"></label>' +
      '<p class="error" role="alert">' + esc(pan.error || '') + '</p>' +
      '<button class="btn primario ancho" type="submit" id="btn-pantalla-vincular">Vincular</button></form></div>';
    if (antes['pv-nombre']) document.getElementById('pv-nombre').value = antes['pv-nombre'];
    if (antes['pv-codigo'] && !puesto) document.getElementById('pv-codigo').value = antes['pv-codigo'];
    const el = foco && document.getElementById(foco);
    if (el) { try { el.focus({ preventScroll: true }); } catch (e) { /* sin foco */ } }
    return;
  }
  const nota = pan.sinRed ? '<p class="pan-nota">Sin conexión. Los códigos siguen valiendo.</p>' : '';
  let centro;
  if (!pan.secreto) centro = '<p class="pan-espera" role="status">' + (pan.sinRed ? 'Sin conexión. Esta pantalla necesita conectarse una vez para empezar.' : 'Conectando…') + '</p>';
  else if (pan.modo === 'ubicacion') centro = '<p class="pan-espera">En esta sede el fichaje se confirma con la ubicación del teléfono. No hace falta código.</p>';
  else {
    const codigo = pan.modo === 'impreso' ? pan.fijo : pan.codigo || '';
    centro = '<div class="pan-qr" id="pan-qr">' + (pan.svg || '') + '</div>' +
      (pan.modo === 'impreso' ? '' : '<p class="pan-codigo" id="pan-codigo" aria-label="Código para fichar">' + codigo.slice(0, 3) + ' ' + codigo.slice(3) + '</p><div class="pan-barra" aria-hidden="true"><span id="pan-resto"></span></div>');
  }
  /* Desde la pantalla no se puede desvincular: cualquiera que pase la tocaría. Se desvincula desde Administración, Sedes. */
  const ok = pan.ultimo && pan.ultimo.hasta > Date.now()
    ? '<p class="pan-ok" id="pan-ok" role="status">' + (pan.ultimo.tipo === 'salida' ? 'Salida registrada' : 'Entrada registrada') + ', ' + pan.ultimo.hora + '</p>' : '';
  v.innerHTML = '<div class="pan"><p class="pan-sede">' + esc(pan.sede || '') + '</p><p class="pan-que">Leé el código con la aplicación al llegar y al irte</p>' + centro + ok + nota +
    '<p class="pan-pie"><span id="pan-hora"></span></p></div>';
  avanzarPantalla();
}
/* Cada pocos segundos la pantalla pregunta si alguien fichó con su código, para confirmarlo a la vista (sin nombres). */
async function consultarFichajes() {
  if (!pan.token || !pan.secreto || pan.modo !== 'pantalla' || document.hidden) return;
  const desde = pan.vistoHasta || Date.now() + pan.desfase - 15000;
  const r = await llamar('pantalla_ultimo', { p_token: pan.token, p_desde: Math.round(desde) }, true);
  if (!r.ok || !Array.isArray(r.marcas) || !r.marcas.length) return;
  const m = r.marcas[r.marcas.length - 1];
  pan.vistoHasta = m.ts + 1;
  pan.ultimo = { tipo: m.tipo, hora: new Date(m.ts).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Mendoza' }), hasta: Date.now() + 6000 };
  dibujarPantalla();
  setTimeout(() => { if (pan.ultimo && pan.ultimo.hasta <= Date.now()) dibujarPantalla(); }, 6100);
}
function avanzarPantalla() {
  const ahora = Date.now() + pan.desfase, resto = document.getElementById('pan-resto'), hora = document.getElementById('pan-hora');
  if (resto) resto.style.width = (100 - (ahora % 30000) / 300) + '%';
  if (hora) hora.textContent = new Date(ahora).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Mendoza' });
}
async function latidoPantalla() {
  if (!pan.token || !pan.secreto || pan.modo === 'ubicacion') return;
  const paso = pan.modo === 'impreso' ? 0 : Math.floor((Date.now() + pan.desfase) / 30000);
  if (paso === pan.paso) { avanzarPantalla(); return; }
  pan.paso = paso;
  try {
    pan.codigo = pan.modo === 'impreso' ? pan.fijo : await totp(pan.secreto, paso);
    await cargarQR();
    pan.svg = qrSvgDe(enlaceQR(pan.sedeId, pan.codigo));
  } catch (e) { pan.svg = ''; }
  dibujarPantalla();
}
/* La dirección de la pantalla: #pantalla, o #pantalla=<código> cuando se abre desde el QR para vincularla. */
function esDireccionPantalla(hash) { return /^#?pantalla(=\d{8})?$/.test(String(hash || '')); }
/* Toma el código de vinculación que llegó en la dirección. Una pantalla ya vinculada lo ignora: para cambiarla de sede, primero se desvincula. */
function tomarCodigoPantalla() {
  const m = /^#pantalla=(\d{8})$/.exec(location.hash);
  if (!m) return false;
  /* El código sirve una sola vez: no queda en la dirección ni en el historial. */
  try { history.replaceState(null, '', location.pathname + location.search + '#pantalla'); } catch (e) { /* queda la dirección como estaba */ }
  if (pan.token) return false;
  pan.codigoPuesto = m[1];
  pan.error = '';
  return true;
}
function enfocarNombrePantalla() {
  const nombre = document.getElementById('pv-nombre');
  if (nombre && pan.codigoPuesto) { try { nombre.focus(); } catch (e) { /* sin foco */ } }
}
async function arrancarPantalla() {
  fase = 'pantalla';
  document.body.classList.add('modo-pantalla');
  try {
    pan.token = localStorage.getItem(CLAVE_PANTALLA);
    const d = pan.token ? JSON.parse(localStorage.getItem(CLAVE_PANTALLA_DATOS) || 'null') : null;
    if (d && d.secreto) Object.assign(pan, { sede: d.sede, sedeId: d.sedeId, modo: d.modo, fijo: d.fijo, secreto: bytesDe(d.secreto), secretoTexto: d.secreto, desfase: Number(d.desfase) || 0 });
  } catch (e) { pan.token = pan.token || null; }
  tomarCodigoPantalla();
  dibujarPantalla();
  enfocarNombrePantalla();
  /* Sin vincular, el formulario queda como está: no se vuelve a dibujar y no se pierde lo que se está escribiendo. */
  const tenia = !!pan.token;
  await sincronizarPantalla();
  if (tenia) dibujarPantalla();
  setInterval(latidoPantalla, 500);
  setInterval(async () => { const antes = pan.token; await sincronizarPantalla(); if (antes && !pan.token) dibujarPantalla(); }, 60000);
  setInterval(consultarFichajes, 5000);
  const despierta = () => { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').catch(() => { /* el equipo no lo permite: conviene desactivar el apagado de pantalla */ }); };
  despierta();
  document.addEventListener('visibilitychange', despierta);
}

/* ---------- Arranque ---------- */

function programarSondeo() {
  clearInterval(sondeo);
  sondeo = setInterval(latido, 30000);
  sincronizarAvisos().then(() => { if (fase === 'app' && location.hash === '#configuracion') render(); }).catch(() => { R.push.estado = 'inactivo'; });
}
async function arrancarReal() {
  document.body.classList.add('real');
  if (esDireccionPantalla(location.hash)) { arrancarPantalla(); return; }
  tomarEnlaceQR();
  sesion = leerSesion();
  fase = 'cargando';
  render();
  if (sesion) {
    const r = await llamar('estado');
    if (r.ok && r.dato) adoptar(r.dato);
    /* Sin conexión, abre con lo último guardado de la persona, para que pueda fichar igual. */
    else if (r.red) { if (!abrirSinSenal()) fase = 'sin-red'; }
    else if (fase === 'cargando') fase = 'ingreso';
  } else {
    const r = await llamar('instalacion', {}, true);
    fase = r.red ? 'sin-red' : r.ok && r.dato && r.dato.instalada === false ? 'instalar' : 'ingreso';
  }
  if (fase === 'app') {
    const h = location.hash.replace('#', '');
    if (h !== 'configuracion' && rutasPermitidas().indexOf(h) < 0) { try { history.replaceState(null, '', '#' + rutaInicial()); } catch (e) { /* queda la ruta por defecto */ } }
    programarSondeo();
    if (!S.sinSenal && misFichajesGuardados().length) mandarFichajesGuardados().then(m => { if (m) refrescar(true); });
  }
  render();
  usarEnlaceQR();
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', e => { if (e.key === CLAVE_SESION) sesion = leerSesion(); });
  window.addEventListener('online', () => {
    if (fase === 'sin-red') arrancarReal();
    /* Lo guardado sin señal sale enseguida, aunque la pantalla esté ocupada con otra cosa. */
    else mandarFichajesGuardados().then(() => refrescar(true));
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && fase === 'app' && S && Date.now() - S.recibido > 20000) refrescar(true); });
  document.addEventListener('focusout', () => { if (dibujoPendiente) setTimeout(() => { if (dibujoPendiente && !escribiendo() && !ocupado) dibujarSinPerder(); }, 150); });
  window.addEventListener('hashchange', () => {
    const h = location.hash.replace('#', '');
    if (fase === 'pantalla') { if (tomarCodigoPantalla()) { dibujarPantalla(); enfocarNombrePantalla(); } return; }
    if (esDireccionPantalla(h)) { location.reload(); return; }
    if (leerCodigoQR(location.hash)) { tomarEnlaceQR(); usarEnlaceQR(); }
  });
}
