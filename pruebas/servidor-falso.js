'use strict';
/* Servidor de pruebas de la versión real. Sirve la carpeta sitio/ y contesta lo mismo que el servidor de verdad:
   el ingreso con DNI y las funciones de la base, con todos los datos en memoria. Es la copia de trabajo de
   supabase/migraciones: si cambia una función allá, se cambia acá.
   Uso suelto, para mirar la aplicación en esta computadora: node pruebas/servidor-falso.js [puerto] */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');

const raiz = path.join(__dirname, '..');
const logica = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(raiz, 'src', 'logica.js'), 'utf8') + '\nthis.L = { CALENDARIO, sumarDias, dIso, hm, dur, fechaCorta, cerca };', logica);
const L = logica.L;

const ZONA = -180;      /* Mendoza: tres horas menos que la hora universal, todo el año */
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

class Dem extends Error {
  constructor(codigo, mensaje) { super(mensaje); this.codigo = codigo; }
}
const error = t => { throw new Dem('DEM01', t); };
const huella = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const entero = v => (/^[0-9]{1,9}$/.test(String(v == null ? '' : v)) ? Number(v) : null);
const texto = v => (v == null ? '' : String(v));
const azar = n => crypto.randomBytes(n);

function crear(opciones) {
  const o = opciones || {};
  const carpeta = o.carpeta || path.join(raiz, 'sitio');
  const M = {
    desfase: 0, caido: false, pedidos: [], enlaces: {}, lectorCerrado: false,
    config: { p: { gracia: 5, rojo: 15, margen: 15, topeFijo: 8, topeHora: 10, traslado: 30, recFeriado: 100, recNoLab: 0, advertencia: 2 }, sueldos: {}, ref: { hora: 0, fijo: 0 }, clave_inicial: null, instalacion_hash: null, instalacion_vence: 0, generado_hasta: null, asegurado: null,
      vapid: 'BJ5GHXloe-mp7ZIGms39-oBqY1x-Qh-c2e7Qs586-rlSYqbzQJOK9t37KpnSBhiAICWUt0Rzt06xWLecNHAtudg' },
    usuarios: [], llaves: {}, renovables: {}, renovadas: {},
    personas: [], sedes: [], pantallas: [], vinculos: [], asignaciones: [], franjas: [], licencias: [], categorias: [],
    feriados: L.CALENDARIO.map(x => ({ f: x.f, nombre: x.nombre, tipo: x.tipo, nota: x.nota || '', propio: false })),
    jornadas: [], dispositivos: [], marcas: [], intentos: [], novedades: [], novedadFotos: [], bitacora: [], avisos: [], cambios: [], pedidosDias: [], comunicados: [], comunicadoDestinos: [], suscripciones: [], notificaciones: [],
    legajos: [], documentos: [], documentoFotos: [], reemplazos: [],
    sig: 0
  };
  const nuevoId = () => ++M.sig;

  /* ---------- Reloj ---------- */
  const ahora = () => Date.now() + M.desfase;
  const fechaDe = ts => new Date(ts + ZONA * 60000).toISOString().slice(0, 10);
  const hoy = () => fechaDe(ahora());
  const instante = (f, min) => Date.parse(f + 'T00:00:00Z') - ZONA * 60000 + min * 60000;
  const rel = (ts, f) => Math.floor((ts - instante(f, 0)) / 60000);
  const paso = () => Math.floor(ahora() / 30000);
  function totp(secreto, n) {
    const b = Buffer.alloc(8);
    b.writeBigUInt64BE(BigInt(n));
    const h = crypto.createHmac('sha256', secreto).update(b).digest();
    const d = h[h.length - 1] & 15;
    const v = (h[d] & 127) * 16777216 + (h[d + 1] << 16) + (h[d + 2] << 8) + h[d + 3];
    return String(v % 1000000).padStart(6, '0');
  }
  function distancia(lat1, lon1, lat2, lon2) {
    const r = x => x * Math.PI / 180;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2)));
  }

  /* ---------- Cuentas ---------- */
  const persona = id => M.personas.find(p => p.id === id) || null;
  const sede = id => M.sedes.find(s => s.id === id) || null;
  const asignacion = id => M.asignaciones.find(a => a.id === id) || null;
  const jornada = id => M.jornadas.find(j => j.id === id) || null;
  function crearAcceso(dni, clave) {
    const u = { id: crypto.randomUUID(), email: dni + '@dni.invalid', clave: clave };
    M.usuarios.push(u);
    return u.id;
  }
  function cerrarSesiones(uid) {
    for (const k of Object.keys(M.renovables)) if (M.renovables[k] === uid) delete M.renovables[k];
    for (const k of Object.keys(M.renovadas)) if (M.renovadas[k].uid === uid) delete M.renovadas[k];
    for (const k of Object.keys(M.llaves)) if (M.llaves[k].uid === uid) M.llaves[k].sinSesion = true;
  }
  function ponerClave(uid, clave) {
    const u = M.usuarios.find(x => x.id === uid);
    if (u) u.clave = clave;
    cerrarSesiones(uid);
  }
  function abrirSesion(u, renovable) {
    const llave = 'll-' + azar(18).toString('hex');
    if (!renovable) { renovable = 'rn-' + azar(12).toString('hex'); M.renovables[renovable] = u.id; }
    M.llaves[llave] = { uid: u.id, vence: Date.now() + 3600000 };
    return { access_token: llave, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: renovable, user: { id: u.id, email: u.email }, weak_password: null };
  }
  /* Como Supabase: cada llave de renovación sirve una vez. Una ya usada vuelve a servir (y devuelve la vigente) dentro de
     los 10 segundos o si es la anterior a la vigente, porque la respuesta pudo perderse en el camino. Si no, se toma
     como robada y se cierra la sesión entera. */
  function renovarSesion(t) {
    const uid = M.renovables[t];
    if (uid) {
      delete M.renovables[t];
      const nueva = abrirSesion(M.usuarios.find(x => x.id === uid));
      M.renovadas[t] = { uid: uid, hija: nueva.refresh_token, cuando: Date.now() };
      return nueva;
    }
    const x = M.renovadas[t];
    if (!x) return { error: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' };
    let vigente = x.hija;
    while (M.renovadas[vigente]) vigente = M.renovadas[vigente].hija;
    const us = M.renovables[vigente] ? M.usuarios.find(u => u.id === x.uid) : null;
    if (us && (x.hija === vigente || Date.now() - x.cuando <= 10000)) return abrirSesion(us, vigente);
    delete M.renovables[vigente];
    return { error: 'refresh_token_already_used', msg: 'Invalid Refresh Token: Already Used' };
  }
  function yo(uid, pendiente) {
    if (!uid) throw new Dem('DEM02', 'Ingresá de nuevo para seguir.');
    const r = M.personas.find(p => p.auth_id === uid);
    if (!r || !r.activa) throw new Dem('DEM02', 'Tu acceso no está habilitado. Hablá con administración.');
    if (r.debe_cambiar_clave && !pendiente) throw new Dem('DEM03', 'Antes de seguir, cambiá tu clave.');
    return r;
  }
  function exigir(uid) {
    const r = yo(uid), roles = Array.prototype.slice.call(arguments, 1);
    if (roles.indexOf(r.rol) < 0) throw new Dem('DEM04', 'No tenés permiso para hacer esto.');
    return r;
  }

  /* ---------- Turnos del día ---------- */
  function generarDia(f) {
    const d = L.dIso(f);
    for (const a of M.asignaciones) {
      const p = persona(a.persona_id);
      if (!a.activa || !p.activa || a.dias.indexOf(d) < 0) continue;
      if ((a.desde && f < a.desde) || (a.hasta && f > a.hasta)) continue;
      if (!(Math.max(a.creada, a.modificada) < instante(f, a.tf))) continue;
      if (M.jornadas.some(j => j.asignacion_id === a.id && j.f === f)) continue;
      const l = M.licencias.filter(x => x.persona_id === a.persona_id && x.desde <= f && f <= x.hasta).sort((x, y) => (x.desde < y.desde ? -1 : 1))[0] || null;
      M.jornadas.push({ id: nuevoId(), asignacion_id: a.id, persona_id: a.persona_id, sede_id: a.sede_id, f: f, ti: a.ti, tf: a.tf, entrada: null, salida: null, metodo_in: null, metodo_out: null,
        cerrada: !!l, conf: false, decl: null, rev: null, salida_val: null, justif: l ? l.tipo : null, licencia_id: l ? l.id : null, descargo: null });
    }
  }
  function asegurar(forzar) {
    const t = ahora(), h = hoy(), c = M.config;
    if (!forzar && c.generado_hasta === h && c.asegurado != null && c.asegurado <= t && c.asegurado > t - 60000) return;
    let d = c.generado_hasta ? L.sumarDias(c.generado_hasta, 1) : h;
    if (d < L.sumarDias(h, -31)) d = L.sumarDias(h, -31);
    while (d < h) { generarDia(d); d = L.sumarDias(d, 1); }
    generarDia(h);
    const sinEmpezar = j => j.f === h && j.entrada == null && !j.cerrada && j.justif == null;
    M.jornadas = M.jornadas.filter(j => {
      if (!sinEmpezar(j)) return true;
      const a = asignacion(j.asignacion_id), p = persona(j.persona_id);
      return p.activa && a.activa && a.dias.indexOf(L.dIso(h)) >= 0 && (!a.desde || h >= a.desde) && (!a.hasta || h <= a.hasta);
    });
    for (const j of M.jornadas) {
      if (!sinEmpezar(j)) continue;
      const a = asignacion(j.asignacion_id);
      j.ti = a.ti; j.tf = a.tf; j.sede_id = a.sede_id;
      const l = M.licencias.find(x => x.persona_id === j.persona_id && x.desde <= h && h <= x.hasta);
      if (l) { j.justif = l.tipo; j.licencia_id = l.id; j.cerrada = true; }
    }
    for (const j of M.jornadas) {
      if (j.cerrada || t < instante(j.f, j.tf + (j.entrada == null ? 0 : 360))) continue;
      j.cerrada = true;
      if (j.entrada != null && j.salida == null) j.metodo_out = 'auto';
    }
    M.intentos = M.intentos.filter(x => x.momento >= t - 86400000);
    c.generado_hasta = h; c.asegurado = t;
  }

  /* ---------- Estado según el rol ---------- */
  const sinNulos = x => { const r = {}; for (const k of Object.keys(x)) if (x[k] != null) r[k] = x[k]; return r; };
  const yoJson = r => ({ id: String(r.id), nombre: r.nombre, apellido: r.apellido, rol: r.rol, debeCambiarClave: r.debe_cambiar_clave, superadmin: !!r.superadmin, provisoria: r.clave_provisoria != null, colab: M.asignaciones.some(a => a.persona_id === r.id && a.activa) });
  function estadoDe(r) {
    const t = ahora(), h = hoy(), staff = r.rol !== 'colaborador', admin = r.rol === 'admin';
    const mes = h.slice(0, 7) + '-01';
    const desde = staff ? L.sumarDias(mes, -1).slice(0, 7) + '-01' : L.sumarDias(mes, -7);
    const cuando = ts => ({ f: fechaDe(ts), m: rel(ts, fechaDe(ts)) });
    const ubi = (j, tipo) => {
      const m = M.marcas.filter(x => x.jornada_id === j.id && x.tipo === tipo && !x.anulada && x.via !== 'supervisor').pop();
      return m ? { g: m.geo, d: m.distancia_m == null ? null : Math.round(m.distancia_m), t: m.dispositivo } : null;
    };
    const e = { v: 1, yo: yoJson(r), hoy: h, ahora: rel(t, h), ts: Math.floor(t), P: M.config.p, ref: M.config.ref };
    e.sedes = M.sedes
      .filter(s => admin || (staff && (s.activa || M.jornadas.some(j => j.sede_id === s.id && j.f >= desde))) || M.asignaciones.some(a => a.sede_id === s.id && a.persona_id === r.id))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || a.id - b.id)
      .map(s => (admin
        ? { id: String(s.id), nombre: s.nombre, verificacion: s.verificacion, activa: s.activa, direccion: s.direccion, lat: s.lat, lon: s.lon, radio: s.radio_m, fijo: s.codigo_fijo,
          pantallas: M.pantallas.filter(p => p.sede_id === s.id && !p.revocada).map(p => ({ id: String(p.id), nombre: p.nombre, hace: p.vista == null ? null : Math.floor((t - p.vista) / 60000) })) }
        : { id: String(s.id), nombre: s.nombre, verificacion: s.verificacion, activa: s.activa }));
    e.colabs = M.personas.filter(p => staff || p.id === r.id)
      .sort((a, b) => a.apellido.localeCompare(b.apellido, 'es') || a.nombre.localeCompare(b.nombre, 'es') || a.id - b.id)
      .map(p => {
        const base = { id: String(p.id), nombre: p.nombre, apellido: p.apellido, rol: p.rol, activa: p.activa };
        if (!admin) return base;
        const tel = M.dispositivos.filter(d => d.persona_id === p.id && d.estado === 'registrado').sort((a, b) => a.alta - b.alta)[0];
        return Object.assign(base, { dni: p.dni, acceso: p.debe_cambiar_clave ? 'pendiente' : 'activo', uso: p.ultimo_uso == null ? null : fechaDe(p.ultimo_uso),
          tel: tel ? { nombre: tel.nombre, desde: fechaDe(tel.alta) } : null, telOtros: M.dispositivos.filter(d => d.persona_id === p.id && d.estado === 'otro').length,
          cat: p.categoria_id == null ? null : String(p.categoria_id), ingreso: p.ingreso || null, superadmin: !!p.superadmin });
      });
    e.asigs = M.asignaciones.filter(a => staff || a.persona_id === r.id).map(a => ({ id: String(a.id), c: String(a.persona_id), sede: String(a.sede_id), dias: a.dias.slice(), ti: a.ti, tf: a.tf,
      modalidad: a.modalidad, valor: admin ? a.valor : 0, activa: a.activa, desde: a.desde, hasta: a.hasta }));
    e.franjas = staff ? M.franjas.map(x => ({ id: String(x.id), sede: String(x.sede_id), dias: x.dias.slice(), ti: x.ti, tf: x.tf, dot: x.dot })) : [];
    e.licencias = M.licencias.filter(l => l.hasta >= L.sumarDias(h, -90) && (staff || l.persona_id === r.id))
      .sort((a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : a.id - b.id)).map(l => ({ id: String(l.id), c: String(l.persona_id), tipo: l.tipo, desde: l.desde, hasta: l.hasta }));
    e.feriados = M.feriados.filter(x => x.f >= desde.slice(0, 7) + '-01').sort((a, b) => (a.f < b.f ? -1 : 1)).map(x => ({ f: x.f, nombre: x.nombre, tipo: x.tipo, nota: x.nota, propio: x.propio }));
    e.jornadas = M.jornadas
      .filter(j => (staff && j.f >= desde) || (j.persona_id === r.id && (j.f >= desde || (j.cerrada && j.entrada != null && j.salida == null && j.rev == null && j.decl == null && j.justif == null))))
      .sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : a.ti - b.ti || a.id - b.id))
      .map(j => sinNulos({ id: String(j.id), a: String(j.asignacion_id), c: String(j.persona_id), f: j.f, sede: String(j.sede_id), ti: j.ti, tf: j.tf,
        entrada: j.entrada == null ? null : rel(j.entrada, j.f), salida: j.salida == null ? null : rel(j.salida, j.f), metodoIn: j.metodo_in, metodoOut: j.metodo_out,
        cerrada: j.cerrada, conf: j.conf, decl: j.decl ? sinNulos(j.decl) : null, rev: j.rev, salidaVal: j.salida_val, justif: j.justif, lic: j.licencia_id == null ? null : String(j.licencia_id), descargo: j.descargo,
        ubiIn: ubi(j, 'entrada') && sinNulos(ubi(j, 'entrada')), ubiOut: ubi(j, 'salida') && sinNulos(ubi(j, 'salida')) }));
    e.novedades = M.novedades.filter(n => (staff || n.persona_id === r.id) && (n.estado !== 'resuelta' || n.creada >= t - 60 * 86400000))
      .sort((a, b) => b.creada - a.creada || b.id - a.id)
      .map(n => Object.assign({ id: String(n.id), c: String(n.persona_id), sede: n.sede_id == null ? null : String(n.sede_id), tipo: n.tipo, crit: n.crit, texto: n.texto, foto: n.foto, estado: n.estado }, cuando(n.creada)));
    if (staff) {
      e.bitacora = M.bitacora.slice().sort((a, b) => b.id - a.id).slice(0, 40).map(b => Object.assign({ id: String(b.id), tipo: b.tipo, j: b.jornada_id == null ? null : String(b.jornada_id), texto: b.texto, manual: b.antes != null }, cuando(b.creada)));
      e.avisos = M.avisos.slice().sort((a, b) => b.id - a.id).slice(0, 20).map(v => Object.assign({ id: String(v.id), texto: v.texto }, cuando(v.creado)));
      e.marcas = M.marcas.filter(m => !m.revisada && !m.anulada && m.momento >= t - 21 * 86400000 && (m.geo === 'lejos' || m.dispositivo === 'otro' || m.dispositivo === 'compartido'))
        .sort((a, b) => b.id - a.id)
        .map(m => Object.assign({ id: String(m.id), j: String(m.jornada_id), c: String(m.persona_id), sede: String(jornada(m.jornada_id).sede_id), tipo: m.tipo, geo: m.geo,
          dist: m.distancia_m == null ? null : Math.round(m.distancia_m), tel: m.dispositivo, con: m.comparte_con == null ? null : String(m.comparte_con) }, cuando(m.momento)));
      /* dem.estado_diferidas (020): las guardadas sin señal que hay que revisar, con lo que no se pudo comprobar. */
      e.diferidas = M.marcas.filter(m => m.diferida && !m.revisada && !m.anulada && m.momento >= t - 21 * 86400000 &&
          (m.codigo_ok === false || Math.abs(m.desfase_s || 0) > 120 || m.geo === 'lejos' || m.dispositivo === 'otro' || m.dispositivo === 'compartido'))
        .sort((a, b) => b.id - a.id)
        .map(m => Object.assign({ id: String(m.id), j: String(m.jornada_id), c: String(m.persona_id), sede: String(jornada(m.jornada_id).sede_id), tipo: m.tipo, geo: m.geo,
          dist: m.distancia_m == null ? null : Math.round(m.distancia_m), tel: m.dispositivo, con: m.comparte_con == null ? null : String(m.comparte_con),
          dif: true, cod: m.codigo_ok, reloj: m.desfase_s }, cuando(m.momento)));
    } else { e.bitacora = []; e.avisos = []; e.marcas = []; }
    /* Lo que suma dem.estado_mas: la regla del presentismo que le toca, sin el monto, y los pedidos de días. */
    const su = M.config.sueldos || {};
    e.presentismo = r.categoria_id != null && su.presMonto != null ? { faltas: su.presFaltas == null ? null : su.presFaltas, tardes: su.presTardes == null ? null : su.presTardes } : null;
    e.pedidos = M.pedidosDias.filter(x => (x.persona_id === r.id && (x.estado === 'pendiente' || x.creado >= t - 90 * 86400000)) || (staff && (x.estado === 'pendiente' || (x.resuelto != null && x.resuelto >= t - 30 * 86400000))))
      .sort((a, b) => b.creado - a.creado || b.id - a.id)
      .map(x => { const q = x.resuelto_por != null && x.resuelto_por !== x.persona_id ? persona(x.resuelto_por) : null;
        return { id: String(x.id), c: String(x.persona_id), tipo: x.tipo, desde: x.desde, hasta: x.hasta, texto: x.texto, estado: x.estado, f: fechaDe(x.creado), respuesta: x.respuesta, quien: q ? (q.nombre + ' ' + q.apellido).trim() : '' }; });
    /* Y los comunicados (017): los que le llegaron en 60 días y no se retiraron; supervisión y administración, todos los de
       30 días con quiénes los recibieron y quiénes los leyeron. */
    const destinosDe = id => M.comunicadoDestinos.filter(d => d.comunicado_id === id);
    e.comunicados = M.comunicados
      .filter(x => (staff && x.creado >= t - 30 * 86400000) || (x.retirado == null && x.creado >= t - 60 * 86400000 && destinosDe(x.id).some(d => d.persona_id === r.id)))
      .sort((a, b) => b.creado - a.creado || b.id - a.id).slice(0, 30)
      .map(x => {
        const a = persona(x.autor_id), ds = destinosDe(x.id);
        const mio = ds.find(d => d.persona_id === r.id);
        return Object.assign({ id: String(x.id), autor: String(x.autor_id), quien: (a.nombre + ' ' + a.apellido).trim(), rolAutor: a.rol, sede: x.sede_id == null ? '' : String(x.sede_id), texto: x.texto },
          cuando(x.creado), { retirado: x.retirado != null,
            destinos: staff ? ds.slice().sort((p, q) => p.persona_id - q.persona_id).map(d => String(d.persona_id)) : [String(r.id)],
            leidos: staff ? ds.filter(d => d.leido != null).sort((p, q) => p.leido - q.leido || p.persona_id - q.persona_id).map(d => String(d.persona_id)) : (mio && mio.leido != null ? [String(r.id)] : []) });
      });
    /* Y los avisos al teléfono (018): la clave pública y cuántos equipos los tienen; a administración, cómo andan los
       procesos automáticos. */
    e.push = { vapid: M.config.vapid || null, equipos: M.suscripciones.filter(x => x.persona_id === r.id && x.activa).length };
    /* El legajo (022): administración, todo sin fotos; supervisión, contacto y talles; cada persona, el suyo. */
    e.legajos = M.legajos.filter(l => staff || l.persona_id === r.id).sort((x, y) => x.persona_id - y.persona_id).map(l => sinNulos({
      c: String(l.persona_id), cuil: admin || l.persona_id === r.id ? l.cuil : null,
      emergencia: { nombre: l.emergencia_nombre, telefono: l.emergencia_telefono, vinculo: l.emergencia_vinculo },
      talles: { superior: l.talle_superior, inferior: l.talle_inferior, calzado: l.calzado }, actualizado: fechaDe(l.actualizado) }));
    e.documentos = M.documentos.filter(d => !d.quitado && (admin || d.persona_id === r.id))
      .sort((x, y) => (x.vence || '9999') < (y.vence || '9999') ? -1 : (x.vence || '9999') > (y.vence || '9999') ? 1 : x.id - y.id)
      .map(d => ({ id: String(d.id), c: String(d.persona_id), tipo: d.tipo, vence: d.vence, nota: d.nota, fotos: fotosDoc(d.id).length }));
    /* Quién cubre una falta (023): las propuestas de los turnos de ayer y hoy (a cada persona, las suyas), qué asignaciones
       son reemplazos y, para medir distancias, dónde queda cada sede. */
    e.reemplazos = M.reemplazos.filter(z => { const j = jornada(z.jornada_id); return j && j.f >= L.sumarDias(h, -1) && (staff || z.persona_id === r.id); })
      .sort((x, y) => x.creado - y.creado || x.id - y.id)
      .map(z => { const j = jornada(z.jornada_id), q = z.ofrecido_por == null ? null : persona(z.ofrecido_por);
        return sinNulos({ id: String(z.id), j: String(z.jornada_id), c: String(z.persona_id), f: j.f, ti: z.ti, tf: z.tf, sede: String(j.sede_id), sedeNombre: sede(j.sede_id).nombre,
          por: q ? String(q.id) : null, porNombre: q ? (q.nombre + ' ' + q.apellido).trim() : null,
          estado: z.estado === 'pendiente' && t >= instante(j.f, z.ti) ? 'vencido' : z.estado, a: z.asignacion_id == null ? null : String(z.asignacion_id) }); });
    e.asigsReemplazo = {};
    for (const a of M.asignaciones) if (a.reemplaza != null && (staff || a.persona_id === r.id)) e.asigsReemplazo[String(a.id)] = String(a.reemplaza);
    e.sedesGeo = {};
    if (staff) for (const s of M.sedes) if (s.lat != null) e.sedesGeo[String(s.id)] = [s.lat, s.lon];
    e.sistema = admin ? { asegurado: M.config.asegurado == null ? null : Math.floor((t - M.config.asegurado) / 60000), avisosError: M.notificaciones.filter(n => n.estado === 'error').length, avisosDemorados: 0, avisosFalla: false } : null;
    if (admin) {
      e.claveInicial = M.config.clave_inicial != null;
      e.sueldos = M.config.sueldos;
      e.categorias = M.categorias.filter(k => k.activa)
        .sort((a, b) => (a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : a.nombre.localeCompare(b.nombre, 'es') || a.id - b.id))
        .map(k => ({ id: String(k.id), codigo: k.codigo, nombre: k.nombre, basico: k.basico, noRem: k.no_rem }));
    }
    return e;
  }
  const conEstado = (r, extra) => Object.assign({ ok: true }, extra || {}, { estado: estadoDe(r) });
  const quienDonde = j => { const p = persona(j.persona_id); return (p.nombre + ' ' + p.apellido).trim() + ', ' + L.fechaCorta(j.f) + ' en ' + sede(j.sede_id).nombre; };
  const anotar = (r, tipo, j, t) => M.bitacora.push({ id: nuevoId(), creada: ahora(), tipo: tipo, jornada_id: j.id, autor_id: r.id, texto: t });
  const cambio = (r, que, datos) => M.cambios.push({ id: nuevoId(), momento: ahora(), autor_id: r.id, que: que, datos: datos });

  /* ---------- Funciones (las mismas que publica la base) ---------- */
  const F = {};
  /* ---------- Legajo (022) ---------- */
  const limpio = v => texto(v).replace(/\s+/g, ' ').trim();
  function cuilValido(c) {
    if (!/^2[034567][0-9]{9}$/.test(c)) return false;
    const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
    let s = 0;
    for (let i = 0; i < 10; i++) s += Number(c[i]) * pesos[i];
    return s % 11 === 0 ? c[10] === '0' : s % 11 === 1 ? false : Number(c[10]) === 11 - s % 11;
  }
  const fotosDoc = id => M.documentoFotos.filter(f => f.documento_id === id && !f.quitada);
  const legajoAjeno = (r, t) => { if (t.superadmin && t.id !== r.id) error('El legajo del superadministrador se cambia solo desde su propia cuenta.'); };
  F.legajo_guardar = (uid, a) => {
    const r = yo(uid), p = a.p || {}, t = persona(entero(p.persona));
    if (!t) error('No encontramos a esa persona.');
    const propio = t.id === r.id;
    if (!propio) exigir(uid, 'admin');
    legajoAjeno(r, t);
    const v = M.legajos.find(l => l.persona_id === t.id) || {};
    const em = p.emergencia || {}, ta = p.talles || {};
    const n = { nombre: limpio(em.nombre), tel: limpio(em.telefono), vinculo: limpio(em.vinculo), sup: limpio(ta.superior), inf: limpio(ta.inferior), cal: limpio(ta.calzado) };
    let cuil = v.cuil == null ? null : v.cuil;
    if (r.rol === 'admin' && 'cuil' in p) {
      cuil = texto(p.cuil).replace(/[\s.-]/g, '') || null;
      if (cuil != null && !/^[0-9]{11}$/.test(cuil)) error('El CUIL tiene 11 números.');
      if (cuil != null && !cuilValido(cuil)) error(/^2[034567]/.test(cuil) ? 'Revisá el CUIL: el último número no coincide con los demás.' : 'Revisá el CUIL: el de una persona empieza con 20, 23, 24, 25, 26 o 27.');
    }
    if (n.nombre.length > 60) error('El nombre del contacto de emergencia es muy largo.');
    if (n.tel && (!/^[0-9 +()-]{6,20}$/.test(n.tel) || n.tel.replace(/[^0-9]/g, '').length < 6)) error('Revisá el teléfono de emergencia: solo números, con la característica.');
    if (!n.nombre !== !n.tel) error('Completá el nombre y el teléfono del contacto de emergencia.');
    if (n.vinculo.length > 30) error('El vínculo es muy largo: por ejemplo, «madre» o «pareja».');
    if (Math.max(n.sup.length, n.inf.length, n.cal.length) > 10) error('Cada talle va corto: por ejemplo, M, 42 o 38.');
    const campos = [];
    if (cuil !== (v.cuil == null ? null : v.cuil)) campos.push('cuil');
    if ([n.nombre, n.tel, n.vinculo].join('|') !== [v.emergencia_nombre || '', v.emergencia_telefono || '', v.emergencia_vinculo || ''].join('|')) campos.push('emergencia');
    if ([n.sup, n.inf, n.cal].join('|') !== [v.talle_superior || '', v.talle_inferior || '', v.calzado || ''].join('|')) campos.push('talles');
    if (!campos.length) return conEstado(r, { sinCambios: true });
    const fila = { persona_id: t.id, cuil: cuil, emergencia_nombre: n.nombre, emergencia_telefono: n.tel, emergencia_vinculo: n.vinculo,
      talle_superior: n.sup, talle_inferior: n.inf, calzado: n.cal, actualizado: ahora(), actualizado_por: r.id };
    M.legajos = M.legajos.filter(l => l.persona_id !== t.id).concat([fila]);
    cambio(r, 'legajo', { persona: t.id, propio: propio, campos: campos });
    return conEstado(r);
  };
  F.documento_guardar = (uid, a) => {
    const r = exigir(uid, 'admin'), p = a.p || {}, t = persona(entero(p.persona));
    if (!t) error('No encontramos a esa persona.');
    legajoAjeno(r, t);
    const tipo = limpio(p.tipo), nota = limpio(p.nota);
    if (!tipo) error('Escribí qué documento es.');
    if (tipo.length > 60) error('El nombre del documento es muy largo.');
    if (nota.length > 140) error('La nota va corta: hasta 140 letras.');
    let vence = null;
    if (texto(p.vence)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.vence) || isNaN(Date.parse(p.vence + 'T00:00:00Z')) || new Date(p.vence + 'T00:00:00Z').toISOString().slice(0, 10) !== p.vence) error('Revisá la fecha de vencimiento.');
      vence = p.vence;
    }
    const fotos = Array.isArray(p.fotos) ? p.fotos : null;
    if (fotos && fotos.length > 2) error('Hasta 2 fotos por documento: frente y dorso.');
    const datos = (fotos || []).map(f => {
      const b = typeof f === 'string' && /^[A-Za-z0-9+/=\s]*$/.test(f) ? Buffer.from(f, 'base64') : null;
      if (!b || b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) error('No pudimos leer una de las fotos. Sacala de nuevo.');
      if (b.length > 700000) error('Una de las fotos es muy pesada. Sacala de nuevo.');
      return b;
    });
    let d = null;
    if (entero(p.id) != null) {
      d = M.documentos.find(x => x.id === entero(p.id) && x.persona_id === t.id && !x.quitado);
      if (!d) error('No encontramos ese documento.');
      Object.assign(d, { tipo: tipo, vence: vence, nota: nota });
    }
    const nuevo = !d;
    if (nuevo) { d = { id: nuevoId(), persona_id: t.id, tipo: tipo, vence: vence, nota: nota, creado: ahora(), creado_por: r.id, quitado: false }; M.documentos.push(d); }
    if (fotos) {
      for (const f of fotosDoc(d.id)) { f.datos = Buffer.alloc(0); f.quitada = true; }
      datos.forEach(b => M.documentoFotos.push({ id: nuevoId(), documento_id: d.id, datos: b, quitada: false, creada: ahora() }));
    }
    cambio(r, 'documento', { persona: t.id, id: d.id, tipo: tipo, vence: vence, accion: nuevo ? 'nuevo' : 'cambio', fotos: fotosDoc(d.id).length });
    return conEstado(r, { id: String(d.id) });
  };
  F.documento_quitar = (uid, a) => {
    const r = exigir(uid, 'admin'), d = M.documentos.find(x => x.id === Number(a.p_id) && !x.quitado);
    if (!d) error('No encontramos ese documento.');
    legajoAjeno(r, persona(d.persona_id));
    d.quitado = true;
    for (const f of fotosDoc(d.id)) { f.datos = Buffer.alloc(0); f.quitada = true; }
    cambio(r, 'documento', { persona: d.persona_id, id: d.id, tipo: d.tipo, accion: 'quitado' });
    return conEstado(r);
  };
  F.documento_fotos = (uid, a) => {
    exigir(uid, 'admin');
    const d = M.documentos.find(x => x.id === Number(a.p_id) && !x.quitado);
    if (!d) error('No encontramos ese documento.');
    return { ok: true, fotos: fotosDoc(d.id).map(f => f.datos.toString('base64')) };
  };
  /* ---------- Quién cubre una falta (023) ---------- */
  const nombreDe = id => { const p = persona(id); return p ? (p.nombre + ' ' + p.apellido).trim() : ''; };
  /* dem.valor_reemplazo: por hora, su valor; fijo, el monto del mes repartido en las horas de su horario en ese mes. */
  function valorReemplazo(a, f) {
    if (a.modalidad === 'hora') return a.valor;
    const primero = f.slice(0, 8) + '01';
    let dias = 0;
    for (let g = primero; g.slice(0, 7) === primero.slice(0, 7); g = L.sumarDias(g, 1)) if (a.dias.indexOf(L.dIso(g)) >= 0) dias++;
    return dias ? Math.max(1, Math.round(a.valor * 60 / (dias * (a.tf - a.ti)))) : a.valor;
  }
  /* dem.ocupada: por qué no puede cubrir ese horario (una ausencia, u otro turno que se cruce contando el traslado). */
  function ocupada(pid, sedeId, f, ti, tf) {
    if (M.licencias.some(l => l.persona_id === pid && l.desde <= f && f <= l.hasta)) return 'Tiene una ausencia cargada ese día.';
    const tras = M.config.p.traslado != null ? M.config.p.traslado : 30, m = s => (s === sedeId ? 0 : tras);
    for (const j of M.jornadas) {
      if (j.persona_id !== pid || j.justif != null || (j.cerrada && j.entrada == null) || j.f < L.sumarDias(f, -1) || j.f > L.sumarDias(f, 1)) continue;
      const fin = Math.max(j.tf, j.salida == null ? 0 : rel(j.salida, j.f));
      if (instante(j.f, j.ti) < instante(f, tf + m(j.sede_id)) && instante(f, ti) < instante(j.f, fin + m(j.sede_id))) return 'Tiene otro turno en ese horario.';
    }
    for (const a of M.asignaciones) {
      if (a.persona_id !== pid || !a.activa) continue;
      for (const d of [-1, 0, 1]) {
        const g = L.sumarDias(f, d);
        if (a.dias.indexOf(L.dIso(g)) < 0 || (a.desde && g < a.desde) || (a.hasta && g > a.hasta)) continue;
        if (M.jornadas.some(x => x.asignacion_id === a.id && x.f === g) || M.licencias.some(l => l.persona_id === pid && l.desde <= g && g <= l.hasta)) continue;
        if (instante(g, a.ti) < instante(f, tf + m(a.sede_id)) && instante(f, ti) < instante(g, a.tf + m(a.sede_id))) return 'Tiene otro turno en ese horario.';
      }
    }
    return null;
  }
  /* Como la base: el aviso al teléfono se prepara solo para quien tiene un equipo con los avisos activados. */
  function avisarCobertura(pid, clave, titulo, cuerpo, url, vence) {
    if (pid == null || !M.suscripciones.some(x => x.persona_id === pid && x.activa) || M.notificaciones.some(n => n.clave === clave)) return;
    M.notificaciones.push({ id: nuevoId(), persona_id: pid, tipo: 'cobertura', clave: clave, titulo: titulo, cuerpo: cuerpo, url: url, vence: vence, estado: 'pendiente', creado: ahora() });
  }
  const minutosDe = v => (v == null || v === '' ? null : /^-?\d+$/.test(String(v).trim()) ? Number(v) : NaN);
  F.reemplazo_ofrecer = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin'), p = a.p || {};
    asegurar();
    const ti = minutosDe(p.ti), tf = minutosDe(p.tf);
    if (isNaN(ti) || isNaN(tf)) error('Revisá el horario.');
    const j = jornada(entero(p.jornada));
    if (!j) error('No encontramos ese turno.');
    const ya = rel(ahora(), j.f), h = hoy();
    if (j.entrada != null) error('Esa persona ya registró la entrada: no hace falta cubrirla.');
    if ((j.cerrada && j.justif == null) || j.f < L.sumarDias(h, -1) || j.f > h || Math.max(j.ti, ya) + 30 > j.tf) error('Ese turno ya no se puede cubrir.');
    const acep = M.reemplazos.find(z => z.jornada_id === j.id && z.estado === 'aceptado');
    if (acep) error('Ese turno ya lo cubre ' + nombreDe(acep.persona_id) + '.');
    if (ti == null || tf == null) error('Revisá el horario.');
    if (ti < j.ti || ti >= j.tf || tf > j.tf) error('El horario tiene que estar dentro del turno, de ' + L.hm(j.ti) + ' a ' + L.hm(j.tf) + '.');
    if (tf <= ti) error('Revisá el horario: la hora de fin va después de la de inicio.');
    if (ti < ya) error('Elegí una hora de inicio que todavía no pasó.');
    if (tf - ti < 30) error('El reemplazo tiene que ser de media hora o más.');
    const c = persona(entero(p.persona));
    if (!c || !c.activa) error('No encontramos a esa persona.');
    if (c.id === j.persona_id) error('Es la persona de ese turno.');
    if (M.reemplazos.some(z => z.jornada_id === j.id && z.persona_id === c.id && z.estado === 'pendiente')) error('Ya se lo ofreciste: espera su respuesta.');
    if (ocupada(c.id, j.sede_id, j.f, ti, tf)) error('Esa persona no está libre en ese horario.');
    const z = { id: nuevoId(), jornada_id: j.id, persona_id: c.id, ti: ti, tf: tf, ofrecido_por: r.id, creado: ahora(), estado: 'pendiente', respondido: null, asignacion_id: null };
    M.reemplazos.push(z);
    avisarCobertura(c.id, 'reemplazo:' + z.id, 'Te ofrecen cubrir un turno ' + (L.sumarDias(j.f, Math.floor(ti / 1440)) === h ? 'hoy' : 'mañana'),
      'De ' + L.hm(ti) + ' a ' + L.hm(tf) + ' en ' + sede(j.sede_id).nombre + '. Abrí la aplicación para aceptarlo o decir que no podés.', '#colaborador', instante(j.f, ti));
    return conEstado(r);
  };
  F.reemplazo_responder = (uid, a) => {
    const r = yo(uid), z = M.reemplazos.find(x => x.id === Number(a.p_id) && x.persona_id === r.id);
    if (!z) error('No encontramos esa propuesta.');
    const j = jornada(z.jornada_id);
    if (z.estado === 'cubierto' || (z.estado === 'pendiente' && M.reemplazos.some(x => x.jornada_id === z.jornada_id && x.estado === 'aceptado'))) error('Ya lo cubrió otra persona. Gracias igual.');
    if (z.estado === 'retirado' || z.estado === 'cancelado') error('Supervisión ya no necesita que lo cubras.');
    if (z.estado !== 'pendiente') error('Ya respondiste esta propuesta.');
    if (ahora() >= instante(j.f, z.ti)) error('Esa propuesta ya venció.');
    const s = sede(j.sede_id), t = ahora();
    if (!a.p_acepta) {
      z.estado = 'rechazado'; z.respondido = t;
      avisarCobertura(z.ofrecido_por, 'reemplazo-no:' + z.id, nombreDe(r.id) + ' no puede cubrir',
        'El turno de ' + L.hm(z.ti) + ' a ' + L.hm(z.tf) + ' en ' + s.nombre + '. Ofrecéselo a otra persona.', '#supervisor', instante(j.f, z.tf));
      return conEstado(r);
    }
    const mot = ocupada(r.id, j.sede_id, j.f, z.ti, z.tf);
    if (mot) error(/^Tiene una ausencia/.test(mot) ? 'Tenés una ausencia cargada ese día.' : 'Ya tenés otro turno en ese horario.');
    const base = asignacion(j.asignacion_id), d = Math.floor(z.ti / 1440), f = L.sumarDias(j.f, d);
    const n = { id: nuevoId(), persona_id: r.id, sede_id: j.sede_id, dias: [L.dIso(f)], ti: z.ti - 1440 * d, tf: z.tf - 1440 * d, modalidad: 'hora', valor: valorReemplazo(base, j.f),
      activa: true, desde: f, hasta: f, creada: t, modificada: t, reemplaza: j.id };
    M.asignaciones.push(n);
    /* Su turno queda armado si es de hoy; si arranca mañana, lo arma el proceso de cada día, como todos. */
    if (f <= hoy()) M.jornadas.push({ id: nuevoId(), asignacion_id: n.id, persona_id: r.id, sede_id: j.sede_id, f: f, ti: n.ti, tf: n.tf, entrada: null, salida: null, metodo_in: null, metodo_out: null,
      cerrada: false, conf: false, decl: null, rev: null, salida_val: null, justif: null, licencia_id: null, descargo: null });
    z.estado = 'aceptado'; z.respondido = t; z.asignacion_id = n.id;
    for (const x of M.reemplazos) if (x.jornada_id === z.jornada_id && x.estado === 'pendiente' && x.id !== z.id) { x.estado = 'cubierto'; x.respondido = t; }
    cambio(r, 'reemplazo', { persona: r.id, ausente: j.persona_id, sede: j.sede_id, f: f, ti: n.ti, tf: n.tf, por: z.ofrecido_por, jornada: j.id, asignacion: n.id });
    avisarCobertura(z.ofrecido_por, 'reemplazo-si:' + z.id, nombreDe(r.id) + ' cubre a ' + nombreDe(j.persona_id),
      'De ' + L.hm(z.ti) + ' a ' + L.hm(z.tf) + ' en ' + s.nombre + '.', '#supervisor', instante(j.f, z.tf));
    return conEstado(r);
  };
  F.reemplazo_retirar = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin'), z = M.reemplazos.find(x => x.id === Number(a.p_id));
    if (!z) error('No encontramos esa propuesta.');
    if (z.estado === 'pendiente') { z.estado = 'retirado'; z.respondido = ahora(); return conEstado(r); }
    if (z.estado !== 'aceptado') error('Esa propuesta ya no está esperando respuesta.');
    const j = jornada(z.jornada_id), suyo = M.jornadas.filter(x => x.asignacion_id === z.asignacion_id).sort((p, q) => (p.f < q.f ? -1 : 1))[0];
    if (suyo && (suyo.entrada != null || suyo.cerrada)) error('El reemplazo ya empezó: no se puede cancelar.');
    const n = asignacion(z.asignacion_id);
    if (n) { n.activa = false; n.modificada = ahora(); }
    z.estado = 'cancelado'; z.respondido = ahora();
    asegurar(true);
    const d = Math.floor(z.ti / 1440);
    cambio(r, 'reemplazo_cancelado', { persona: z.persona_id, ausente: j.persona_id, sede: j.sede_id, f: L.sumarDias(j.f, d), ti: z.ti - 1440 * d, tf: z.tf - 1440 * d, jornada: j.id, asignacion: z.asignacion_id });
    avisarCobertura(z.persona_id, 'reemplazo-cancelado:' + z.id, 'Ya no hace falta que cubras el turno',
      'El de ' + L.hm(z.ti) + ' a ' + L.hm(z.tf) + ' en ' + sede(j.sede_id).nombre + '. Gracias igual.', '#colaborador', instante(j.f, z.ti));
    return conEstado(r);
  };
  const ANONIMAS = ['instalacion', 'instalar', 'pantalla_vincular', 'pantalla_estado', 'pantalla_ultimo'];

  F.instalacion = () => ({ instalada: M.personas.some(p => p.rol === 'admin') });
  F.instalar = (uid, a) => {
    const dni = texto(a.p_dni).replace(/[^0-9]/g, ''), cod = texto(a.p_codigo).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const nombre = texto(a.p_nombre).trim(), apellido = texto(a.p_apellido).trim(), c = M.config;
    if (M.personas.some(p => p.rol === 'admin')) error('La plataforma ya está configurada. Ingresá con tu DNI y tu clave.');
    if (M.intentos.filter(x => x.clave === 'i' && x.momento > Date.now() - 900000).length >= 10) return { ok: false, error: 'Demasiados intentos. Esperá unos minutos y probá de nuevo.' };
    if (!c.instalacion_hash || c.instalacion_vence < Date.now() || !cod || c.instalacion_hash !== huella(cod)) {
      M.intentos.push({ clave: 'i', momento: Date.now() });
      return { ok: false, error: 'El código de configuración no es válido o ya venció.' };
    }
    if (!/^[0-9]{6,9}$/.test(dni)) error('Escribí tu DNI solo con números, sin puntos.');
    if (!nombre || nombre.length > 30 || apellido.length > 40) error('Revisá tu nombre y apellido.');
    if (texto(a.p_clave).length < 8 || a.p_clave.length > 72) error('La clave tiene que tener al menos 8 caracteres.');
    M.personas.push({ id: nuevoId(), auth_id: crearAcceso(dni, a.p_clave), dni: dni, nombre: nombre, apellido: apellido, rol: 'admin', activa: true, debe_cambiar_clave: false, clave_cambiada: Date.now(), ultimo_uso: null, creada: Date.now(), superadmin: true });
    c.instalacion_hash = null; c.instalacion_vence = 0; c.generado_hasta = L.sumarDias(hoy(), -1);
    return { ok: true };
  };
  F.estado = uid => {
    const r = yo(uid, true);
    if (r.debe_cambiar_clave) return { v: 1, yo: yoJson(r), ts: Math.floor(ahora()) };
    asegurar(false);
    if (r.ultimo_uso == null || r.ultimo_uso < Date.now() - 1800000) r.ultimo_uso = Date.now();
    return estadoDe(r);
  };
  F.clave_cambiada = uid => {
    const r = yo(uid, true), u = M.usuarios.find(x => x.id === r.auth_id);
    if (M.config.clave_inicial != null && u && u.clave === M.config.clave_inicial) error('Elegí una clave distinta de la inicial.');
    if (r.clave_provisoria != null && u && u.clave === r.clave_provisoria) error('Elegí una clave distinta de la provisoria.');
    r.debe_cambiar_clave = false; r.clave_cambiada = Date.now(); r.clave_provisoria = null;
    asegurar(false);
    return conEstado(r);
  };

  /* El teléfono con el que se ficha (dem.telefono_de): el suyo, otro de la persona o uno que usa otra persona. */
  function telefonoDe(r, dispositivo, equipo, t) {
    let tel = 'sin_dato', disp = null, comparte = null;
    if (typeof dispositivo === 'string' && dispositivo.length >= 16 && dispositivo.length <= 80) {
      const h = huella(dispositivo);
      disp = M.dispositivos.find(d => d.persona_id === r.id && d.huella === h) || null;
      if (disp) {
        if (disp.estado === 'bloqueado') error('Este teléfono no está habilitado para fichar. Hablá con tu supervisor.');
        disp.visto = Math.max(disp.visto, t);
        tel = disp.estado === 'registrado' ? 'registrado' : 'otro';
      } else {
        const primero = !M.dispositivos.some(d => d.persona_id === r.id);
        disp = { id: nuevoId(), persona_id: r.id, huella: h, nombre: texto(equipo).slice(0, 80), estado: primero ? 'registrado' : 'otro', alta: t, visto: t };
        M.dispositivos.push(disp);
        tel = primero ? 'nuevo' : 'otro';
      }
      const otro = M.dispositivos.filter(d => d.huella === h && d.persona_id !== r.id && d.visto > t - 30 * 86400000).sort((x, y) => y.visto - x.visto)[0];
      if (otro) { comparte = otro.persona_id; tel = 'compartido'; }
    }
    return { tel: tel, disp: disp, comparte: comparte };
  }
  /* Datos de la salida (conf y decl), como en fichar. `hasta` es la hora de la salida. */
  function datosSalida(j, d, hasta) {
    let conf = false, decl = null;
    if (d && typeof d === 'object' && !Array.isArray(d)) {
      conf = d.conf === true;
      if (d.decl && typeof d.decl === 'object') {
        if (['extra', 'olvido', 'otras'].indexOf(d.decl.tipo) < 0) error('Elegí qué pasó con tus horas.');
        let hora = /^[0-9]{1,4}$/.test(texto(d.decl.hora)) ? Number(d.decl.hora) : null;
        if (d.decl.tipo === 'olvido') { if (hora == null || hora <= rel(j.entrada, j.f) || hora > rel(hasta, j.f)) error('La hora tiene que estar entre tu entrada y la salida.'); } else hora = null;
        decl = { tipo: d.decl.tipo, hora: hora, texto: texto(d.decl.texto).slice(0, 200) };
        conf = false;
      }
    }
    return { conf: conf, decl: decl };
  }
  /* Fichar sin señal (020): la marca que el teléfono guardó, con su hora corregida por lo que estaba corrido su reloj al
     mandarla. Lo que no se puede comprobar queda para revisar. */
  F.fichar_diferido = (uid, a) => {
    const r = yo(uid), p = a.p || {}, t = ahora(), tipo = p.tipo, cod = texto(p.codigo).replace(/[^0-9A-Za-z]/g, '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(texto(p.uid)) || (tipo !== 'entrada' && tipo !== 'salida') ||
      !/^[0-9]{10,15}$/.test(texto(p.momento)) || !/^[0-9]{10,15}$/.test(texto(p.enviado))) error('No se entendió el pedido.');
    const id = p.uid.toLowerCase();
    if (M.marcas.some(m => m.uid === id)) return conEstado(r, { repetida: true });
    const desfase = Number(p.enviado) - t, momento = Number(p.momento) - desfase;
    if (momento > t + 60000) error('La hora de ese fichaje es posterior a ahora.');
    if (momento < t - 3 * 86400000) error('Ese fichaje quedó guardado en el teléfono hace más de tres días. Pedile a tu supervisor que cargue las horas.');
    asegurar(true);
    let j = null;
    if (/^[0-9]{1,18}$/.test(texto(p.jornada))) j = jornada(Number(p.jornada));
    else if (/^[0-9]{1,9}$/.test(texto(p.asig)) && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(texto(p.f))) j = M.jornadas.find(x => x.asignacion_id === Number(p.asig) && x.f === p.f && x.persona_id === r.id) || null;
    if (!j || j.persona_id !== r.id) error('No encontramos ese turno.');
    if (j.justif != null) error('Ese turno figura justificado: no hace falta fichar.');
    if (tipo === 'entrada' && j.entrada != null) return conEstado(r, { yaEstaba: true });
    if (tipo === 'salida') {
      if (j.entrada == null) error('Primero tiene que estar registrada la entrada.');
      if (j.salida != null || j.decl != null || j.rev != null || j.metodo_out === 'declarada') return conEstado(r, { yaEstaba: true });
    }
    if (tipo === 'entrada' && (momento < instante(j.f, j.ti - 180) || momento > instante(j.f, j.tf))) error('Ese fichaje de entrada no corresponde al horario del turno.');
    if (tipo === 'salida' && (momento <= j.entrada || momento > instante(j.f, j.tf + 360))) error('Ese fichaje de salida no corresponde al horario del turno.');
    let lat = typeof p.lat === 'number' ? p.lat : null, lon = typeof p.lon === 'number' ? p.lon : null;
    if (lat == null || lon == null || lat < -90 || lat > 90 || lon < -180 || lon > 180) { lat = null; lon = null; }
    const precision = typeof p.precision === 'number' && p.precision >= 0 ? p.precision : null;
    const s = sede(j.sede_id);
    let via, ok = null, dist = null, geo;
    if (s.verificacion === 'pantalla') {
      via = p.via === 'qr' ? 'qr' : 'codigo';
      const k = Math.floor(momento / 30000);
      ok = cod !== '' && [-3, -2, -1, 0, 1, 2, 3].some(i => totp(s.secreto, k + i) === cod);
    } else if (s.verificacion === 'impreso') {
      via = 'impreso';
      ok = cod !== '' && cod.toLowerCase() === s.codigo_fijo;
    } else {
      via = 'ubicacion';
      if (lat == null) error('Para fichar en esta sede hace falta la ubicación, y ese fichaje se guardó sin ella. Pedile a tu supervisor que cargue las horas.');
    }
    if (s.lat == null) geo = 'sin_sede';
    else if (lat == null) geo = 'sin_dato';
    else {
      dist = distancia(s.lat, s.lon, lat, lon);
      geo = dist <= s.radio_m + Math.min(precision || 0, 100) ? 'ok' : dist - (precision || 0) > s.radio_m ? 'lejos' : 'imprecisa';
    }
    const { tel, disp, comparte } = telefonoDe(r, p.dispositivo, p.equipo, t);
    if (tipo === 'entrada') { j.entrada = momento; j.metodo_in = via; j.cerrada = false; j.metodo_out = null; }
    else {
      const d = datosSalida(j, p.datos, momento);
      j.salida = momento; j.metodo_out = via; j.cerrada = true; j.conf = d.conf; j.decl = d.decl;
    }
    M.marcas.push({ id: nuevoId(), jornada_id: j.id, persona_id: r.id, tipo: tipo, momento: momento, via: via, lat: lat, lon: lon, precision_m: precision, distancia_m: dist, geo: geo,
      dispositivo_id: disp ? disp.id : null, dispositivo: tel, comparte_con: comparte, autor_id: r.id, revisada: false, anulada: false,
      diferida: true, uid: id, codigo_ok: ok, desfase_s: Math.round(desfase / 1000) });
    const revisar = ok === false || Math.abs(desfase) > 120000 || geo === 'lejos' || tel === 'otro' || tel === 'compartido';
    return conEstado(r, { tipo: tipo, jornada: String(j.id), hora: rel(momento, j.f), revisar: revisar });
  };
  F.fichar = (uid, a) => {
    const r = yo(uid), t = ahora(), cod = texto(a.p_codigo).replace(/[^0-9A-Za-z]/g, '');
    if (a.p_tipo !== 'entrada' && a.p_tipo !== 'salida') error('No se entendió el pedido.');
    asegurar(true);
    const j = jornada(Number(a.p_jornada));
    if (!j || j.persona_id !== r.id) error('No encontramos ese turno.');
    if (j.justif != null) error('Ese turno figura justificado: no hace falta fichar.');
    if (j.cerrada) error('Ese turno ya está cerrado.');
    if (a.p_tipo === 'entrada' && j.entrada != null) error('La entrada de este turno ya está registrada.');
    if (a.p_tipo === 'salida' && j.entrada == null) error('Primero marcá la entrada.');
    const s = sede(j.sede_id), clave = 'f:' + r.id;
    if (M.intentos.filter(x => x.clave === clave && x.momento > t - 600000).length >= 8) return { ok: false, error: 'Demasiados intentos seguidos. Esperá unos minutos o pedile el fichaje asistido a tu supervisor.' };
    let lat = a.p_lat, lon = a.p_lon, via, dist = null, geo;
    if (typeof lat !== 'number' || typeof lon !== 'number' || lat < -90 || lat > 90 || lon < -180 || lon > 180) { lat = null; lon = null; }
    const precision = typeof a.p_precision === 'number' ? a.p_precision : null;
    if (s.verificacion === 'pantalla') {
      via = a.p_via === 'qr' ? 'qr' : 'codigo';
      if (![-1, 0, 1].some(i => totp(s.secreto, paso() + i) === cod)) {
        M.intentos.push({ clave: clave, momento: t });
        return { ok: false, error: 'El código no coincide o ya venció. Volvé a leer el QR de la pantalla.' };
      }
    } else if (s.verificacion === 'impreso') {
      via = 'impreso';
      if (cod.toLowerCase() !== s.codigo_fijo) {
        M.intentos.push({ clave: clave, momento: t });
        return { ok: false, error: 'Ese QR no es el de esta sede.' };
      }
    } else {
      via = 'ubicacion';
      if (lat == null) return { ok: false, error: 'Para fichar en esta sede necesitamos tu ubicación. Activala en el teléfono y probá de nuevo.' };
    }
    if (s.lat == null) geo = 'sin_sede';
    else if (lat == null) geo = 'sin_dato';
    else {
      dist = distancia(s.lat, s.lon, lat, lon);
      geo = dist <= s.radio_m + Math.min(precision || 0, 100) ? 'ok' : dist - (precision || 0) > s.radio_m ? 'lejos' : 'imprecisa';
    }
    if (s.verificacion === 'ubicacion' && geo === 'lejos') {
      return { ok: false, error: 'Tu teléfono figura a ' + (dist >= 1000 ? (Math.round(dist / 100) / 10).toFixed(1).replace('.', ',') + ' km' : Math.round(dist) + ' m') + ' de la sede. Si estás ahí, pedile el fichaje asistido a tu supervisor.' };
    }
    const { tel, disp, comparte } = telefonoDe(r, a.p_dispositivo, a.p_equipo, t);
    if (a.p_tipo === 'entrada') { j.entrada = t; j.metodo_in = via; }
    else {
      let conf = false, decl = null;
      const d = a.p_datos;
      if (d && typeof d === 'object' && !Array.isArray(d)) {
        conf = d.conf === true;
        if (d.decl && typeof d.decl === 'object') {
          if (['extra', 'olvido', 'otras'].indexOf(d.decl.tipo) < 0) error('Elegí qué pasó con tus horas.');
          let hora = /^[0-9]{1,4}$/.test(texto(d.decl.hora)) ? Number(d.decl.hora) : null;
          if (d.decl.tipo === 'olvido') { if (hora == null || hora <= rel(j.entrada, j.f) || hora > rel(t, j.f)) error('La hora tiene que estar entre tu entrada y ahora.'); } else hora = null;
          decl = { tipo: d.decl.tipo, hora: hora, texto: texto(d.decl.texto).slice(0, 200) };
          conf = false;
        }
      }
      j.salida = Math.max(t, j.entrada); j.metodo_out = via; j.cerrada = true; j.conf = conf; j.decl = decl;
    }
    M.marcas.push({ id: nuevoId(), jornada_id: j.id, persona_id: r.id, tipo: a.p_tipo, momento: t, via: via, lat: lat, lon: lon, precision_m: precision, distancia_m: dist, geo: geo,
      dispositivo_id: disp ? disp.id : null, dispositivo: tel, comparte_con: comparte, autor_id: r.id, revisada: false, anulada: false });
    return conEstado(r, { tipo: a.p_tipo, jornada: String(j.id), hora: rel(t, j.f), geo: geo, distancia: dist == null ? null : Math.round(dist), telefono: tel });
  };
  F.salida_declarada = (uid, a) => {
    const r = yo(uid), t = ahora();
    asegurar(true);
    const j = jornada(Number(a.p_jornada));
    if (!j || j.persona_id !== r.id) error('No encontramos ese turno.');
    if (j.cerrada || j.entrada == null) error('Ese turno no está abierto.');
    if (a.p_hora == null || a.p_hora <= rel(j.entrada, j.f) || a.p_hora > rel(t, j.f)) error('La hora tiene que estar entre tu entrada de las ' + L.hm(rel(j.entrada, j.f)) + ' y ahora.');
    j.cerrada = true; j.metodo_out = 'declarada'; j.conf = false; j.decl = { tipo: 'olvido', hora: a.p_hora, texto: '' };
    return conEstado(r);
  };
  F.declarar_olvido = (uid, a) => {
    const r = yo(uid), j = jornada(Number(a.p_jornada));
    if (!j || j.persona_id !== r.id) error('No se encontró la jornada.');
    if (!j.cerrada || j.entrada == null || j.salida != null || j.rev != null || j.justif != null) error('Ese turno ya no espera tu aviso.');
    if (a.p_hora == null) error('Indicá a qué hora terminaste.');
    if (a.p_hora <= rel(j.entrada, j.f) || a.p_hora > j.tf + 1440) error('La salida tiene que ser posterior a tu entrada de las ' + L.hm(rel(j.entrada, j.f)) + '.');
    j.decl = { tipo: 'olvido', hora: a.p_hora, texto: '' };
    return conEstado(r);
  };
  F.descargo = (uid, a) => {
    const r = yo(uid), j = jornada(Number(a.p_jornada)), t = texto(a.p_texto).trim();
    if (!j || j.persona_id !== r.id) error('No se encontró la jornada.');
    if (!t) error('Escribí qué pasó antes de enviar.');
    j.descargo = t.slice(0, 280);
    return conEstado(r);
  };
  F.novedad = (uid, a) => {
    const r = yo(uid), p = a.p || {}, t = texto(p.texto).trim();
    let s = entero(p.sede);
    if (['infra', 'equipo', 'insumos', 'otra'].indexOf(p.tipo) < 0) error('Elegí de qué se trata.');
    if (['baja', 'media', 'alta'].indexOf(p.crit) < 0) error('Elegí la urgencia.');
    if (!t) error('Contá qué pasó antes de enviar.');
    if (s != null && !sede(s)) s = null;
    if (s != null && r.rol === 'colaborador' && !M.asignaciones.some(x => x.persona_id === r.id && x.sede_id === s)) s = null;
    if (s == null) { const x = M.asignaciones.filter(y => y.persona_id === r.id).sort((y, z) => (z.activa ? 1 : 0) - (y.activa ? 1 : 0) || y.id - z.id)[0]; s = x ? x.sede_id : null; }
    /* Fotos (019): hasta 3, JPEG en base64, hasta 30 por persona en un día. Se guardan con la novedad o ninguna. */
    const fotos = Array.isArray(p.fotos) ? p.fotos : [];
    if (fotos.length > 3) error('Podés mandar hasta 3 fotos por novedad.');
    const hoyFotos = M.novedadFotos.filter(f => f.persona_id === r.id && f.creada > Date.now() - 86400000).length;
    if (fotos.length && hoyFotos + fotos.length > 30) error('Llegaste al límite de fotos por hoy. Mandá la novedad sin foto y contá lo que pasó.');
    const datos = fotos.map(f => {
      const b = typeof f === 'string' && /^[A-Za-z0-9+/=\s]*$/.test(f) ? Buffer.from(f, 'base64') : null;
      if (!b || b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) error('No pudimos leer una de las fotos. Sacala de nuevo.');
      if (b.length > 700000) error('Una de las fotos es muy pesada. Sacala de nuevo.');
      return b;
    });
    const n = { id: nuevoId(), persona_id: r.id, sede_id: s, tipo: p.tipo, crit: p.crit, texto: t.slice(0, 400), foto: datos.length ? String(datos.length) : '', creada: ahora(), estado: 'abierta' };
    M.novedades.push(n);
    datos.forEach((b, i) => M.novedadFotos.push({ id: nuevoId(), novedad_id: n.id, persona_id: r.id, orden: i + 1, datos: b, creada: Date.now() }));
    return conEstado(r);
  };
  F.novedad_fotos = (uid, a) => {
    const r = yo(uid), n = M.novedades.find(x => x.id === Number(a.p_novedad));
    if (!n || (n.persona_id !== r.id && ['supervisor', 'admin'].indexOf(r.rol) < 0)) error('No encontramos esa novedad.');
    return { ok: true, fotos: M.novedadFotos.filter(f => f.novedad_id === n.id).sort((x, y) => x.orden - y.orden).map(f => f.datos.toString('base64')) };
  };

  F.sup_resolver = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin'), j = jornada(Number(a.p_jornada));
    if (!j) error('No se encontró la jornada.');
    if (['extra', 'olvido', 'ajuste', 'ok'].indexOf(a.p_tipo) < 0) error('Elegí qué pasó.');
    if (!j.cerrada || j.entrada == null || j.justif != null) error('Ese turno no está para resolver.');
    if (j.rev != null) error('Ese turno ya fue resuelto. Actualizá la pantalla.');
    const ent = rel(j.entrada, j.f), h = a.p_tipo === 'ok' ? (j.salida == null ? null : rel(j.salida, j.f)) : (a.p_hora == null ? null : a.p_hora);
    if (h == null) error('Indicá la salida validada.');
    if (h <= ent) error('La salida tiene que ser posterior a la entrada de las ' + L.hm(ent) + '.');
    if (a.p_tipo === 'extra' && h <= j.tf) error('Para hora extra, la salida validada tiene que ser posterior a las ' + L.hm(j.tf) + '.');
    if (h > j.tf + 1440) error('Revisá la hora de salida.');
    j.rev = a.p_tipo; j.salida_val = h;
    anotar(r, 'rev', j, quienDonde(j) + ': ' + (a.p_tipo === 'extra' ? 'hora extra verificada, ' + L.dur(h - j.tf) : a.p_tipo === 'olvido' ? 'olvido de salida, validada a las ' + L.hm(h) : a.p_tipo === 'ajuste' ? 'salida corregida a las ' + L.hm(h) : 'se mantiene el registro'));
    return conEstado(r);
  };
  F.sup_justificar = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin'), j = jornada(Number(a.p_jornada));
    if (!j || ['licencia', 'vacaciones', 'aviso', 'franco'].indexOf(a.p_motivo) < 0) error('Elegí un motivo.');
    if (!j.cerrada || j.entrada != null || j.justif != null) error('Ese turno no figura como inasistencia.');
    j.justif = a.p_motivo;
    anotar(r, 'justif', j, quienDonde(j) + ': inasistencia justificada, ' + (a.p_motivo === 'aviso' ? 'ausencia con aviso' : a.p_motivo));
    return conEstado(r);
  };
  F.sup_deshacer = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin'), b = M.bitacora.find(x => x.id === Number(a.p_id));
    if (!b) error('Esa resolución ya no está.');
    const j = jornada(b.jornada_id);
    if (b.tipo === 'rev') { if (j) { j.rev = null; j.salida_val = null; } }
    else if (b.tipo === 'justif') { if (j && j.licencia_id == null) j.justif = null; }
    else if (b.tipo === 'asistido' && b.antes) {
      if (j) Object.assign(j, { entrada: b.antes.entrada, salida: b.antes.salida, metodo_in: b.antes.metodo_in, metodo_out: b.antes.metodo_out, cerrada: b.antes.cerrada, conf: b.antes.conf, decl: b.antes.decl, rev: b.antes.rev, salida_val: b.antes.salida_val });
      for (const m of M.marcas) if (b.antes.marcas.indexOf(m.id) >= 0) m.anulada = true;
      asegurar(true);
    }
    else error('Eso no se puede deshacer.');
    M.bitacora = M.bitacora.filter(x => x !== b);
    return conEstado(r);
  };
  const PROPIAS = ['qr', 'codigo', 'impreso', 'ubicacion'];
  const MOTIVOS_HORAS = { telefono: 'no le anduvo el teléfono', senal: 'no había señal ni internet', pantalla: 'no andaba la pantalla o el QR', olvido: 'se olvidó de fichar', otro: 'otro motivo' };
  F.sup_horas = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin');
    asegurar(true);
    const j = jornada(Number(a.p_jornada)), motivo = MOTIVOS_HORAS[a.p_motivo];
    if (!j || j.justif != null) error('Ese turno ya no admite carga manual.');
    const ya = rel(ahora(), j.f);
    const edIn = j.entrada == null || PROPIAS.indexOf(j.metodo_in) < 0, edOut = j.salida == null || PROPIAS.indexOf(j.metodo_out) < 0;
    if (ya < j.ti || !(edIn || edOut)) error('Ese turno ya no admite carga manual.');
    if (!motivo) error('Elegí el motivo.');
    const hora = v => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1439 ? v : null);
    let ent = j.entrada == null ? null : rel(j.entrada, j.f), sal = null;
    if (edIn) {
      if (hora(a.p_entrada) == null) error('Indicá la hora de entrada.');
      ent = L.cerca(a.p_entrada, j.ti);
      if (ent < j.ti - 180 || ent >= j.tf) error('La entrada tiene que estar dentro del turno, de ' + L.hm(j.ti) + ' a ' + L.hm(j.tf) + ', o hasta 3 horas antes.');
      if (ent > ya) error('La entrada no puede ser más tarde que ahora.');
      if (!edOut && ent >= rel(j.salida, j.f)) error('La entrada tiene que ser anterior a la salida de las ' + L.hm(rel(j.salida, j.f)) + '.');
    }
    if (edOut) {
      if (a.p_salida == null) { if (!(edIn && !j.cerrada)) error('Indicá la hora de salida.'); }
      else {
        if (hora(a.p_salida) == null) error('Indicá la hora de salida.');
        sal = L.cerca(a.p_salida, j.tf);
        if (sal <= ent) error('La salida tiene que ser posterior a la entrada de las ' + L.hm(ent) + '.');
        if (sal > j.tf + 360) error('La salida puede ser hasta 6 horas después del fin del turno, a las ' + L.hm(j.tf) + '.');
        if (sal > ya) error('La salida no puede ser más tarde que ahora.');
      }
    }
    const antes = { entrada: j.entrada, salida: j.salida, metodo_in: j.metodo_in, metodo_out: j.metodo_out, cerrada: j.cerrada, conf: j.conf, decl: j.decl, rev: j.rev, salida_val: j.salida_val, marcas: [] };
    const marca = (tipo, min) => {
      const m = { id: nuevoId(), jornada_id: j.id, persona_id: j.persona_id, tipo: tipo, momento: instante(j.f, min), via: 'supervisor', lat: null, lon: null, precision_m: null, distancia_m: null, geo: 'sin_dato',
        dispositivo_id: null, dispositivo: 'sin_dato', comparte_con: null, autor_id: r.id, revisada: true, anulada: false };
      M.marcas.push(m);
      antes.marcas.push(m.id);
    };
    if (edIn) { j.entrada = instante(j.f, ent); j.metodo_in = 'supervisor'; marca('entrada', ent); }
    if (sal != null) { j.salida = instante(j.f, sal); j.metodo_out = 'supervisor'; j.cerrada = true; j.conf = false; j.decl = null; j.rev = null; j.salida_val = null; marca('salida', sal); }
    const que = edIn && sal != null ? 'horas cargadas a mano, de ' + L.hm(ent) + ' a ' + L.hm(sal) : edIn ? 'entrada cargada a mano, a las ' + L.hm(ent) : 'salida cargada a mano, a las ' + L.hm(sal);
    M.bitacora.push({ id: nuevoId(), creada: ahora(), tipo: 'asistido', jornada_id: j.id, autor_id: r.id, texto: quienDonde(j) + ': ' + que + ' (' + motivo + ')', antes: antes });
    return conEstado(r);
  };
  F.pedido_nuevo = (uid, a) => {
    const r = yo(uid), p = a.p || {}, h = hoy(), tipo = p.tipo, texto0 = texto(p.texto).trim();
    if (['vacaciones', 'franco', 'licencia', 'cambio'].indexOf(tipo) < 0) error('Elegí qué pedís.');
    const desde = texto(p.desde), hasta = texto(p.hasta) || desde;
    if (!fechaValida(desde) || !fechaValida(hasta)) error('Elegí las fechas.');
    if (hasta < desde) error('El último día no puede ser anterior al primero.');
    if (desde < L.sumarDias(h, -30) || hasta > L.sumarDias(h, 365)) error('Pedí fechas desde hace un mes hasta dentro de un año.');
    if ((Date.parse(hasta) - Date.parse(desde)) / 86400000 > 60) error('Un pedido puede ser de hasta 60 días.');
    if (tipo === 'cambio' && !texto0) error('Contá qué cambio necesitás.');
    if (texto0.length > 280) error('El detalle es demasiado largo.');
    if (M.pedidosDias.filter(x => x.persona_id === r.id && x.estado === 'pendiente').length >= 10) error('Ya tenés 10 pedidos esperando respuesta.');
    M.pedidosDias.push({ id: nuevoId(), persona_id: r.id, tipo: tipo, desde: desde, hasta: hasta, texto: texto0, estado: 'pendiente', creado: ahora(), resuelto: null, resuelto_por: null, respuesta: '', licencia_id: null });
    return conEstado(r);
  };
  F.pedido_cancelar = (uid, a) => {
    const r = yo(uid), x = M.pedidosDias.find(q => q.id === Number(a.p_id));
    if (!x || x.persona_id !== r.id || x.estado !== 'pendiente') error('Ese pedido ya no se puede cancelar.');
    Object.assign(x, { estado: 'cancelado', resuelto: ahora(), resuelto_por: r.id });
    return conEstado(r);
  };
  F.sup_pedido = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin'), x = M.pedidosDias.find(q => q.id === Number(a.p_id));
    if (!x || x.estado !== 'pendiente') error('Ese pedido ya fue respondido.');
    if (a.p_accion !== 'aprobar' && a.p_accion !== 'rechazar') error('Elegí qué hacer con el pedido.');
    if (x.persona_id === r.id) error('Un pedido tuyo lo responde otra persona de supervisión o administración.');
    let lic = null;
    if (a.p_accion === 'aprobar' && x.tipo !== 'cambio') {
      if (M.licencias.some(l => l.persona_id === x.persona_id && l.desde <= x.hasta && x.desde <= l.hasta)) error('Ya tiene una ausencia cargada en esas fechas.');
      lic = { id: nuevoId(), persona_id: x.persona_id, tipo: x.tipo, desde: x.desde, hasta: x.hasta };
      M.licencias.push(lic);
    }
    Object.assign(x, { estado: a.p_accion === 'aprobar' ? 'aprobado' : 'rechazado', resuelto: ahora(), resuelto_por: r.id, respuesta: texto(a.p_respuesta).trim().slice(0, 200), licencia_id: lic ? lic.id : null });
    cambio(r, 'pedido', { persona: x.persona_id, tipo: x.tipo, desde: x.desde, hasta: x.hasta, accion: a.p_accion });
    asegurar(true);
    return conEstado(r);
  };
  F.comunicado_nuevo = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin'), p = a.p || {}, h = hoy(), t0 = texto(p.texto).trim(), st = texto(p.sede);
    if (!t0) error('Escribí el comunicado.');
    if (t0.length > 500) error('El comunicado puede tener hasta 500 letras.');
    if (!/^[0-9]{0,9}$/.test(st)) error('Elegí a quién va.');
    const sede = st === '' ? null : Number(st);
    if (sede != null && !M.sedes.some(x => x.id === sede && x.activa)) error('Elegí a quién va.');
    const ids = [];
    for (const x of M.asignaciones) {
      const q = persona(x.persona_id);
      if (!x.activa || !q || !q.activa || (x.hasta && x.hasta < h) || (sede != null && x.sede_id !== sede) || x.persona_id === r.id || ids.indexOf(x.persona_id) >= 0) continue;
      ids.push(x.persona_id);
    }
    if (!ids.length) error(sede == null ? 'Todavía no hay personas con turnos para recibirlo.' : 'Nadie tiene turnos en esa sede.');
    const k = { id: nuevoId(), autor_id: r.id, sede_id: sede, texto: t0, creado: ahora(), retirado: null, retirado_por: null };
    M.comunicados.push(k);
    for (const id of ids) M.comunicadoDestinos.push({ comunicado_id: k.id, persona_id: id, leido: null });
    cambio(r, 'comunicado', { id: k.id, sede: sede, personas: ids.length, texto: t0.slice(0, 80) });
    return conEstado(r, { personas: ids.length });
  };
  F.comunicado_leido = (uid, a) => {
    const r = yo(uid), d = M.comunicadoDestinos.find(x => x.comunicado_id === Number(a.p_id) && x.persona_id === r.id);
    if (!d) error('Ese comunicado no es para vos.');
    if (d.leido == null) d.leido = ahora();
    return conEstado(r);
  };
  F.comunicado_retirar = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin'), x = M.comunicados.find(k => k.id === Number(a.p_id));
    if (!x || x.retirado != null) error('Ese comunicado ya no está.');
    if (x.autor_id !== r.id && r.rol !== 'admin') error('Lo retira quien lo mandó o administración.');
    x.retirado = ahora(); x.retirado_por = r.id;
    cambio(r, 'comunicado_retirar', { id: x.id, sede: x.sede_id, autor: x.autor_id, texto: x.texto.slice(0, 80) });
    return conEstado(r);
  };
  const servicioAvisos = p => typeof p === 'string' && p.length <= 1000 && /^https:\/\/(fcm\.googleapis\.com|(updates\.)?push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)\//.test(p);
  F.notif_suscribir = (uid, a) => {
    const r = yo(uid), p = a.p || {}, endpoint = texto(p.endpoint).trim(), p256dh = texto(p.p256dh).trim(), auth = texto(p.auth).trim();
    if (!servicioAvisos(endpoint)) error('Este navegador no tiene un servicio de avisos conocido.');
    if (!/^[A-Za-z0-9_-]{86,88}$/.test(p256dh) || !/^[A-Za-z0-9_-]{21,24}$/.test(auth)) error('No se pudieron activar los avisos. Probá de nuevo.');
    let x = M.suscripciones.find(q => q.endpoint === endpoint);
    if (!x) { x = { id: nuevoId(), endpoint: endpoint }; M.suscripciones.push(x); }
    Object.assign(x, { persona_id: r.id, p256dh: p256dh, auth: auth, equipo: texto(p.equipo).trim().slice(0, 120), alta: ahora() + x.id / 1000, fallos: 0, activa: true });
    M.suscripciones.filter(q => q.persona_id === r.id && q.activa).sort((m, n) => n.alta - m.alta).slice(5).forEach(q => { q.activa = false; });
    return conEstado(r);
  };
  F.notif_quitar = (uid, a) => {
    const r = yo(uid, true), endpoint = texto((a.p || {}).endpoint).trim();
    M.suscripciones.filter(q => q.endpoint === endpoint && q.persona_id === r.id).forEach(q => { q.activa = false; });
    return { ok: true };
  };
  F.notif_probar = uid => {
    const r = yo(uid);
    if (!M.suscripciones.some(q => q.persona_id === r.id && q.activa)) error('Primero activá los avisos en este equipo.');
    M.notificaciones.push({ id: nuevoId(), persona_id: r.id, tipo: 'prueba', titulo: 'Aviso de prueba', estado: 'pendiente', creado: ahora() });
    return { ok: true };
  };
  F.sup_restablecer = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin'), q = persona(Number(a.p_persona));
    if (!q) error('No se encontró la persona.');
    if (q.id === r.id) error('Tu propia clave se cambia desde Configuración, con Cambiar clave.');
    if (q.rol !== 'colaborador' || q.superadmin) error('Supervisión restablece solo la clave de un colaborador.');
    if (!q.activa) error('Esa persona está dada de baja: primero hay que reactivarla en Personas.');
    const clave = String(azar(4).readUInt32BE(0) % 100000000).padStart(8, '0');
    if (q.auth_id == null) q.auth_id = crearAcceso(q.dni, clave); else ponerClave(q.auth_id, clave);
    q.debe_cambiar_clave = true; q.clave_provisoria = clave;
    cambio(r, 'restablecer', { persona: q.id, provisoria: true });
    return conEstado(r, { clave: clave });
  };
  F.sup_historial = (uid, a) => {
    exigir(uid, 'supervisor', 'admin');
    const id = Number(a.p_persona), h = hoy();
    if (!persona(id)) error('No se encontró la persona.');
    let m = h.slice(0, 7) + '-01';
    for (let i = 0; i < 5; i++) m = L.sumarDias(m, -1).slice(0, 7) + '-01';
    const cuando = ts => ({ f: fechaDe(ts), m: rel(ts, fechaDe(ts)) });
    return {
      ok: true, desde: m,
      jornadas: M.jornadas.filter(j => j.persona_id === id && j.f >= m && j.f <= h)
        .sort((x, y) => (x.f < y.f ? -1 : x.f > y.f ? 1 : x.ti - y.ti || x.id - y.id))
        .map(j => sinNulos({ id: String(j.id), a: String(j.asignacion_id), c: String(j.persona_id), f: j.f, sede: String(j.sede_id), ti: j.ti, tf: j.tf,
          entrada: j.entrada == null ? null : rel(j.entrada, j.f), salida: j.salida == null ? null : rel(j.salida, j.f), metodoIn: j.metodo_in, metodoOut: j.metodo_out,
          cerrada: j.cerrada, conf: j.conf, decl: j.decl ? sinNulos(j.decl) : null, rev: j.rev, salidaVal: j.salida_val, justif: j.justif, lic: j.licencia_id == null ? null : String(j.licencia_id), descargo: j.descargo })),
      novedades: M.novedades.filter(n => n.persona_id === id && n.creada >= instante(m, 0)).sort((x, y) => y.creada - x.creada || y.id - x.id)
        .map(n => Object.assign({ id: String(n.id), c: String(n.persona_id), sede: n.sede_id == null ? null : String(n.sede_id), tipo: n.tipo, crit: n.crit, texto: n.texto, foto: n.foto, estado: n.estado }, cuando(n.creada)))
    };
  };
  F.sup_asistido = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin'), t = ahora();
    asegurar(true);
    const j = jornada(Number(a.p_jornada));
    if (!j || j.cerrada || j.justif != null) error('Ese turno ya no admite fichaje asistido.');
    const p = persona(j.persona_id), quien = (p.nombre + ' ' + p.apellido).trim() + ' en ' + sede(j.sede_id).nombre;
    let que;
    if (j.entrada == null) { que = 'entrada'; j.entrada = t; j.metodo_in = 'supervisor'; }
    else { que = 'salida'; j.salida = Math.max(t, j.entrada); j.metodo_out = 'supervisor'; j.cerrada = true; }
    M.marcas.push({ id: nuevoId(), jornada_id: j.id, persona_id: j.persona_id, tipo: que, momento: t, via: 'supervisor', lat: null, lon: null, precision_m: null, distancia_m: null, geo: 'sin_dato',
      dispositivo_id: null, dispositivo: 'sin_dato', comparte_con: null, autor_id: r.id, revisada: true, anulada: false });
    anotar(r, 'asistido', j, quien + ': ' + que + ' asistida a las ' + L.hm(rel(t, j.f)));
    return conEstado(r, { que: que });
  };
  F.sup_novedad = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin'), n = M.novedades.find(x => x.id === Number(a.p_id));
    if (['abierta', 'en_curso', 'resuelta'].indexOf(a.p_estado) < 0) error('Elegí el estado.');
    if (n) n.estado = a.p_estado;
    return conEstado(r);
  };
  F.sup_aviso = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin');
    M.avisos = M.avisos.filter(x => x.id !== Number(a.p_id));
    return conEstado(r);
  };
  F.sup_marca = (uid, a) => {
    const r = exigir(uid, 'supervisor', 'admin'), m = M.marcas.find(x => x.id === Number(a.p_id));
    if (!m || m.anulada) error('Ese fichaje ya no está para revisar.');
    if (a.p_accion === 'visto') m.revisada = true;
    else if (a.p_accion === 'anular') {
      const j = jornada(m.jornada_id);
      if (j.rev != null) error('Ese turno ya fue resuelto. Deshacé la resolución antes de anular el fichaje.');
      m.revisada = true; m.anulada = true;
      if (m.tipo === 'entrada') {
        for (const x of M.marcas) if (x.jornada_id === j.id && x.tipo === 'salida' && !x.anulada) { x.anulada = true; x.revisada = true; }
        j.entrada = null; j.metodo_in = null;
      }
      j.salida = null; j.metodo_out = null; j.cerrada = false; j.conf = false; j.decl = null;
      anotar(r, 'marca', j, quienDonde(j) + ': fichaje de ' + m.tipo + ' anulado por supervisión');
      asegurar(true);
    } else error('Elegí qué hacer con el fichaje.');
    return conEstado(r);
  };

  F.admin_aplicar = (uid, a) => {
    const r = exigir(uid, 'admin'), p = a.p || {}, t = ahora(), h = hoy();
    const dias = l => Array.from(new Set((l || []).map(Number))).sort((x, y) => x - y);
    const fecha = v => (v ? String(v) : null);
    for (const x of p.asigs || []) {
      if (x.modalidad !== 'fijo' && x.modalidad !== 'hora') error('Elegí fijo o por hora.');
      const n = { sede_id: entero(x.sede), dias: dias(x.dias), ti: Number(x.ti), tf: Number(x.tf), modalidad: x.modalidad, valor: Number(x.valor), activa: x.activa !== false, desde: fecha(x.desde), hasta: fecha(x.hasta) };
      if (!sede(n.sede_id) || !n.dias.length || !(n.valor > 0) || !(n.tf > n.ti && n.tf - n.ti <= 1440)) throw new Dem('23514', 'new row violates check constraint');
      if (entero(x.id) != null) {
        const q = asignacion(entero(x.id));
        if (!q) error('No se encontró la asignación.');
        const clave = y => JSON.stringify([y.sede_id, y.dias, y.ti, y.tf, y.activa, y.desde, y.hasta]);
        if (clave(q) !== clave(n)) q.modificada = t;
        Object.assign(q, n);
      } else {
        if (!persona(entero(x.c))) throw new Dem('23503', 'insert or update violates foreign key constraint');
        M.asignaciones.push(Object.assign({ id: nuevoId(), persona_id: entero(x.c), creada: t, modificada: t }, n));
      }
    }
    for (const x of p.franjas || []) {
      const n = { dias: dias(x.dias), ti: Number(x.ti), tf: Number(x.tf), dot: Number(x.dot) };
      if (entero(x.id) != null) {
        const q = M.franjas.find(y => y.id === entero(x.id));
        if (!q) error('No se encontró la franja.');
        Object.assign(q, n);
      } else M.franjas.push(Object.assign({ id: nuevoId(), sede_id: entero(x.sede) }, n));
    }
    const frQ = (p.franjasQuitar || []).map(entero);
    M.franjas = M.franjas.filter(x => frQ.indexOf(x.id) < 0);
    for (const x of p.licencias || []) {
      if (['vacaciones', 'licencia', 'franco'].indexOf(x.tipo) < 0) error('Elegí el tipo de ausencia.');
      if (M.licencias.some(l => l.persona_id === entero(x.c) && l.desde <= x.hasta && x.desde <= l.hasta)) error('Ya tiene una ausencia cargada en esas fechas.');
      M.licencias.push({ id: nuevoId(), persona_id: entero(x.c), tipo: x.tipo, desde: x.desde, hasta: x.hasta });
    }
    const liQ = (p.licenciasQuitar || []).map(entero);
    for (const j of M.jornadas) if (j.f === h && j.entrada == null && liQ.indexOf(j.licencia_id) >= 0) { j.justif = null; j.licencia_id = null; j.cerrada = false; }
    for (const j of M.jornadas) if (liQ.indexOf(j.licencia_id) >= 0) j.licencia_id = null;
    M.licencias = M.licencias.filter(x => liQ.indexOf(x.id) < 0);
    for (const x of p.feriados || []) {
      if (['feriado', 'no_laborable'].indexOf(x.tipo) < 0) error('Elegí si es feriado o día no laborable.');
      const q = M.feriados.find(y => y.f === x.f);
      if (q) { q.nombre = texto(x.nombre).trim().slice(0, 80); q.tipo = x.tipo; }
      else M.feriados.push({ f: x.f, nombre: texto(x.nombre).trim().slice(0, 80), tipo: x.tipo, nota: texto(x.nota), propio: x.propio === true });
    }
    const feQ = p.feriadosQuitar || [];
    M.feriados = M.feriados.filter(x => feQ.indexOf(x.f) < 0);
    if (p.P && typeof p.P === 'object') {
      const lim = { gracia: [0, 180], rojo: [0, 180], margen: [0, 180], topeFijo: [1, 24], topeHora: [1, 24], traslado: [0, 180], recFeriado: [0, 300], recNoLab: [0, 300] };
      const n = Object.assign({}, M.config.p);
      for (const k of Object.keys(lim)) {
        if (!(k in p.P)) continue;
        const v = Number(p.P[k]);
        if (!Number.isInteger(v) || v < lim[k][0] || v > lim[k][1]) error('Usá un número entre ' + lim[k][0] + ' y ' + lim[k][1] + '.');
        n[k] = v;
      }
      if (n.rojo < n.gracia) error('La demora que pasa a rojo no puede ser menor que la gracia de llegada.');
      M.config.p = n;
    }
    for (const v of p.avisos || []) if (texto(v).trim()) M.avisos.push({ id: nuevoId(), creado: t, texto: texto(v).slice(0, 600) });
    M.avisos = M.avisos.sort((x, y) => y.id - x.id).slice(0, 20);
    cambio(r, 'aplicar', p);
    asegurar(true);
    return conEstado(r);
  };
  const fechaValida = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(Date.parse(v + 'T00:00:00Z')).toISOString().slice(0, 10) === v;
  const pesosValidos = v => /^\d{1,10}$/.test(v) && Number(v) <= 1e9;
  const textoDe = v => (v == null ? '' : String(v));
  function sueldosValidos(p) {
    const convenio = textoDe(p.convenio).trim(), desde = textoDe(p.escalaDesde), antig = textoDe(p.antiguedad), monto = textoDe(p.presMonto), faltas = textoDe(p.presFaltas), tardes = textoDe(p.presTardes);
    if (convenio.length > 80) error('Escribí el nombre del convenio en menos de 80 letras.');
    if (desde && !fechaValida(desde)) error('Elegí una fecha válida.');
    if (antig && !(/^\d{1,2}(\.\d{1,2})?$/.test(antig) && Number(antig) <= 10)) error('Usá un porcentaje entre 0 y 10.');
    if (monto && !pesosValidos(monto)) error('Escribí el monto en pesos, sin centavos.');
    const entre = v => /^\d{1,2}$/.test(v) && Number(v) >= 1 && Number(v) <= 31;
    if ((faltas && !entre(faltas)) || (tardes && !entre(tardes))) error('Usá un número entre 1 y 31, o dejalo vacío.');
    return { convenio: convenio, escalaDesde: desde, antiguedad: antig ? Number(antig) : null, presMonto: monto ? Number(monto) : null, presFaltas: faltas ? Number(faltas) : null, presTardes: tardes ? Number(tardes) : null };
  }
  F.admin_sueldos = (uid, a) => {
    const r = exigir(uid, 'admin'), p = a.p || {};
    const quitar = (p.categoriasQuitar || []).map(entero);
    if (p.reglas && typeof p.reglas === 'object' && 'advertencia' in p.reglas) {
      const v = textoDe(p.reglas.advertencia);
      if (!(/^\d{1,2}$/.test(v) && Number(v) >= 1 && Number(v) <= 7)) error('Usá un número entre 1 y 7.');
      M.config.p = Object.assign({}, M.config.p, { advertencia: Number(v) });
    }
    if (p.sueldos && typeof p.sueldos === 'object') M.config.sueldos = sueldosValidos(p.sueldos);
    for (const x of p.categorias || []) {
      const codigo = textoDe(x.codigo).trim().toUpperCase(), nombre = textoDe(x.nombre).trim(), basico = textoDe(x.basico), noRem = textoDe(x.noRem), id = entero(x.id);
      if (!nombre) error('Escribí el nombre de la categoría.');
      if (nombre.length > 60 || codigo.length > 12) error('El código o el nombre de la categoría es demasiado largo.');
      if ((basico && !pesosValidos(basico)) || (noRem && !pesosValidos(noRem))) error('Escribí los montos en pesos, sin centavos.');
      if (codigo && M.categorias.some(k => k.activa && k.codigo === codigo && k.id !== id && quitar.indexOf(k.id) < 0)) error('Ya hay una categoría con ese código.');
      const datos = { codigo: codigo, nombre: nombre, basico: basico ? Number(basico) : null, no_rem: noRem ? Number(noRem) : null };
      if (id != null) {
        const k = M.categorias.find(y => y.id === id && y.activa);
        if (!k) error('No se encontró la categoría.');
        Object.assign(k, datos);
      } else M.categorias.push(Object.assign({ id: nuevoId(), activa: true, creada: ahora() }, datos));
    }
    if (quitar.length) {
      for (const q of M.personas) if (quitar.indexOf(q.categoria_id) >= 0) q.categoria_id = null;
      for (const k of M.categorias) if (quitar.indexOf(k.id) >= 0) k.activa = false;
    }
    for (const x of p.personasSueldo || []) {
      const cat = entero(x.cat), ingreso = textoDe(x.ingreso);
      if (x.cat != null && (cat == null || !M.categorias.some(k => k.id === cat && k.activa))) error('Elegí una categoría de la lista.');
      if (ingreso) {
        if (!fechaValida(ingreso)) error('Elegí una fecha válida.');
        if (ingreso > hoy()) error('La fecha de ingreso no puede ser posterior a hoy.');
      }
      const q = persona(entero(x.id));
      if (!q) error('No se encontró la persona.');
      q.categoria_id = cat;
      q.ingreso = ingreso || null;
    }
    cambio(r, 'sueldos', p);
    return conEstado(r);
  };
  F.admin_persona = (uid, a) => {
    const r = exigir(uid, 'admin'), p = a.p || {};
    const dni = texto(p.dni).replace(/[^0-9]/g, ''), nombre = texto(p.nombre).trim(), apellido = texto(p.apellido).trim(), rol = p.rol == null ? 'colaborador' : p.rol, activa = p.activa !== false;
    if (!/^[0-9]{6,9}$/.test(dni)) error('Escribí el DNI solo con números, sin puntos.');
    if (!nombre) error('Escribí el nombre.');
    if (nombre.length > 30 || apellido.length > 40) error('El nombre es demasiado largo.');
    if (['colaborador', 'supervisor', 'admin'].indexOf(rol) < 0) error('Elegí el rol.');
    if (entero(p.id) != null) {
      const q = persona(entero(p.id));
      if (!q) error('No se encontró la persona.');
      if (q.superadmin && q.id !== r.id) error('Los datos del superadministrador se cambian solo desde su propia cuenta.');
      if (M.personas.some(x => x.dni === dni && x.id !== q.id)) error('Ya hay otra persona con ese DNI.');
      if (q.rol === 'admin' && (rol !== 'admin' || !activa) && !M.personas.some(x => x.rol === 'admin' && x.activa && x.id !== q.id)) error('Tiene que quedar al menos una persona activa con rol de administración.');
      if (q.superadmin && (rol !== 'admin' || !activa)) error('El superadministrador no se puede dar de baja ni cambiar de rol.');
      const antes = { dni: q.dni, activa: q.activa };
      Object.assign(q, { dni: dni, nombre: nombre, apellido: apellido, rol: rol, activa: activa });
      const u = M.usuarios.find(x => x.id === q.auth_id);
      if (u && dni !== antes.dni) u.email = dni + '@dni.invalid';
      if (u && antes.activa && !activa) cerrarSesiones(u.id);
    } else {
      if (M.config.clave_inicial == null) error('Antes de dar de alta personas, definí la clave inicial.');
      if (M.personas.some(x => x.dni === dni)) error('Ya hay una persona con ese DNI.');
      M.personas.push({ id: nuevoId(), auth_id: crearAcceso(dni, M.config.clave_inicial), dni: dni, nombre: nombre, apellido: apellido, rol: rol, activa: true, debe_cambiar_clave: true, clave_cambiada: null, ultimo_uso: null, creada: ahora(), superadmin: false });
    }
    const sinDni = Object.assign({}, p);
    delete sinDni.dni;
    cambio(r, 'persona', sinDni);
    asegurar(true);
    return conEstado(r);
  };
  F.admin_alta_masiva = (uid, a) => {
    const r = exigir(uid, 'admin'), p = a.p || {}, t = ahora(), c = M.config;
    if (c.clave_inicial == null) error('Antes de dar de alta personas, definí la clave inicial.');
    if (!Array.isArray(p.personas) || !p.personas.length) error('La planilla no trae personas para dar de alta.');
    if (p.personas.length > 500) error('Cargá hasta 500 personas por vez.');
    const ids = {}, nuevas = [], antes = { personas: M.personas.slice(), usuarios: M.usuarios.slice(), asignaciones: M.asignaciones.slice(), avisos: M.avisos.slice() };
    const deshacer = e => { Object.assign(M, antes); throw e; };
    try {
      for (const x of p.personas) {
        const dni = texto(x.dni).replace(/[^0-9]/g, ''), nombre = texto(x.nombre).trim(), apellido = texto(x.apellido).trim(), rol = x.rol || 'colaborador';
        if (!/^[0-9]{6,9}$/.test(dni)) error('Hay un DNI mal escrito: ' + texto(x.dni) + '.');
        if (!nombre || nombre.length > 30 || apellido.length > 40) error('Revisá el nombre de quien tiene DNI ' + dni + '.');
        if (['colaborador', 'supervisor', 'admin'].indexOf(rol) < 0) error('Revisá el rol de quien tiene DNI ' + dni + '.');
        if (ids[dni] || M.personas.some(q => q.dni === dni)) error('Ya hay una persona con el DNI ' + dni + '.');
        const cat = entero(x.cat);
        if (cat != null && !M.categorias.some(k => k.id === cat && k.activa)) error('No se encontró la categoría de quien tiene DNI ' + dni + '.');
        if (x.ingreso && !fechaValida(x.ingreso)) error('Revisá la fecha de ingreso de quien tiene DNI ' + dni + '.');
        const q = { id: nuevoId(), auth_id: crearAcceso(dni, c.clave_inicial), dni: dni, nombre: nombre, apellido: apellido, rol: rol, activa: true, debe_cambiar_clave: true, clave_cambiada: null, ultimo_uso: null, creada: t, superadmin: false, categoria_id: cat, ingreso: x.ingreso || null };
        M.personas.push(q);
        ids[dni] = q.id;
        nuevas.push({ id: String(q.id), nombre: nombre, apellido: apellido, rol: rol });
      }
      let n = 0;
      for (const x of p.asigs || []) {
        const dni = texto(x.dni).replace(/[^0-9]/g, ''), s0 = sede(entero(x.sede));
        if (!ids[dni]) error('Hay una asignación de un DNI que no está entre las altas.');
        if (x.modalidad !== 'fijo' && x.modalidad !== 'hora') error('Elegí fijo o por hora.');
        if (!s0 || !s0.activa) error('Elegí una sede de la lista.');
        if (x.desde && !fechaValida(x.desde)) error('Revisá las fechas de vigencia.');
        const dias = Array.from(new Set((x.dias || []).map(Number))).sort((u, v) => u - v);
        const ti = Number(x.ti), tf = Number(x.tf), valor = Number(x.valor);
        if (!dias.length || dias.some(d => d < 1 || d > 7) || !(ti >= 0 && ti <= 1439) || !(tf > ti && tf - ti <= 1440) || !(valor > 0)) throw new Dem('23514', 'new row violates check constraint');
        M.asignaciones.push({ id: nuevoId(), persona_id: ids[dni], sede_id: s0.id, dias: dias, ti: ti, tf: tf, modalidad: x.modalidad, valor: valor, activa: true, desde: x.desde || null, hasta: null, creada: t, modificada: t });
        n++;
      }
      for (const v of p.avisos || []) if (texto(v).trim()) M.avisos.push({ id: nuevoId(), creado: t, texto: texto(v).slice(0, 600) });
      cambio(r, 'alta_masiva', { personas: nuevas, asignaciones: n });
      asegurar(true);
      return conEstado(r, { personas: nuevas.length, asignaciones: n });
    } catch (e) { return deshacer(e); }
  };
  /* Lo que hizo administración y lo que resolvió supervisión, de lo más nuevo a lo más viejo, de a 100. */
  const lineasRegistro = () => M.cambios.map(c => ({ momento: c.momento, fuente: 'c', id: c.id, autor_id: c.autor_id, que: c.que, datos: c.datos, texto: null }))
    .concat(M.bitacora.map(b => ({ momento: b.creada, fuente: 'b', id: b.id, autor_id: b.autor_id, que: b.tipo, datos: null, texto: b.texto })))
    .sort((x, y) => y.momento - x.momento || (y.fuente < x.fuente ? -1 : y.fuente > x.fuente ? 1 : 0) || y.id - x.id);
  const quienFue = id => { const q = persona(id); return q ? (q.nombre + ' ' + q.apellido).trim() : 'Alguien que ya no figura'; };
  F.admin_registro = (uid, a) => {
    exigir(uid, 'admin');
    let todo = lineasRegistro();
    if (a.p_antes != null) {
      const k = texto(a.p_antes).split('|'), m = Date.parse(k[0]), f = k[1], id = Number(k[2]);
      if (isNaN(m) || !f || !(id > 0)) error('No se pudo seguir el registro. Volvé a abrirlo.');
      todo = todo.filter(x => x.momento < m || (x.momento === m && (x.fuente < f || (x.fuente === f && x.id < id))));
    }
    const cuando = ts => ({ f: fechaDe(ts), m: rel(ts, fechaDe(ts)) });
    return { ok: true, mas: todo.length > 100, lineas: todo.slice(0, 100).map(x => Object.assign({ fuente: x.fuente, id: String(x.id), quien: quienFue(x.autor_id), que: x.que, datos: x.datos, texto: x.texto,
      cursor: new Date(x.momento).toISOString() + '|' + x.fuente + '|' + x.id }, cuando(x.momento))) };
  };
  F.admin_copia = uid => {
    exigir(uid, 'admin');
    asegurar(true);
    const local = (ts, seg) => new Date(ts + ZONA * 60000).toISOString().slice(0, seg ? 19 : 16).replace('T', ' ');
    return {
      ok: true, hecha: local(ahora()),
      personas: M.personas.slice().sort((x, y) => x.apellido.localeCompare(y.apellido, 'es') || x.nombre.localeCompare(y.nombre, 'es') || x.id - y.id)
        .map(q => ({ id: String(q.id), dni: q.dni, nombre: q.nombre, apellido: q.apellido, rol: q.rol, activa: q.activa, cat: q.categoria_id == null ? null : String(q.categoria_id), ingreso: q.ingreso || null, alta: fechaDe(q.creada), acceso: q.debe_cambiar_clave ? 'pendiente' : 'activo' })),
      sedes: M.sedes.map(x => ({ id: String(x.id), nombre: x.nombre, direccion: x.direccion, lat: x.lat, lon: x.lon, radio: x.radio_m, verificacion: x.verificacion, activa: x.activa })),
      asigs: M.asignaciones.map(x => ({ id: String(x.id), c: String(x.persona_id), sede: String(x.sede_id), dias: x.dias.slice(), ti: x.ti, tf: x.tf, modalidad: x.modalidad, valor: x.valor, activa: x.activa, desde: x.desde, hasta: x.hasta })),
      jornadas: M.jornadas.slice().sort((x, y) => (x.f < y.f ? -1 : x.f > y.f ? 1 : x.ti - y.ti || x.id - y.id))
        .map(j => sinNulos({ id: String(j.id), a: String(j.asignacion_id), c: String(j.persona_id), f: j.f, sede: String(j.sede_id), ti: j.ti, tf: j.tf,
          entrada: j.entrada == null ? null : rel(j.entrada, j.f), salida: j.salida == null ? null : rel(j.salida, j.f), metodoIn: j.metodo_in, metodoOut: j.metodo_out,
          cerrada: j.cerrada, conf: j.conf, decl: j.decl ? sinNulos(j.decl) : null, rev: j.rev, salidaVal: j.salida_val, justif: j.justif, descargo: j.descargo })),
      marcas: M.marcas.slice().sort((x, y) => x.momento - y.momento || x.id - y.id).map(m => ({ id: String(m.id), j: String(m.jornada_id), c: String(m.persona_id), tipo: m.tipo, momento: local(m.momento, true),
        via: m.via, lat: m.lat, lon: m.lon, precision: m.precision_m, distancia: m.distancia_m == null ? null : Math.round(m.distancia_m), geo: m.geo, tel: m.dispositivo,
        autor: m.autor_id == null ? null : String(m.autor_id), revisada: m.revisada, anulada: m.anulada })),
      licencias: M.licencias.map(l => ({ id: String(l.id), c: String(l.persona_id), tipo: l.tipo, desde: l.desde, hasta: l.hasta })),
      novedades: M.novedades.map(n => ({ id: String(n.id), c: String(n.persona_id), sede: n.sede_id == null ? null : String(n.sede_id), tipo: n.tipo, crit: n.crit, texto: n.texto, momento: local(n.creada), estado: n.estado })),
      categorias: M.categorias.map(k => ({ id: String(k.id), codigo: k.codigo, nombre: k.nombre, basico: k.basico, noRem: k.no_rem, activa: k.activa })),
      registro: lineasRegistro().reverse().map(x => ({ fuente: x.fuente, momento: local(x.momento), quien: quienFue(x.autor_id), que: x.que, datos: x.datos, texto: x.texto })),
      /* Lo que suma dem.copia_mas (017). */
      pedidos: M.pedidosDias.slice().sort((x, y) => x.creado - y.creado || x.id - y.id).map(x => ({ id: String(x.id), c: String(x.persona_id), tipo: x.tipo, desde: x.desde, hasta: x.hasta, texto: x.texto, estado: x.estado,
        momento: local(x.creado), resuelto: x.resuelto == null ? null : local(x.resuelto), quien: x.resuelto_por == null ? null : String(x.resuelto_por), respuesta: x.respuesta })),
      comunicados: M.comunicados.slice().sort((x, y) => x.creado - y.creado || x.id - y.id).map(x => ({ id: String(x.id), autor: String(x.autor_id), sede: x.sede_id == null ? null : String(x.sede_id), texto: x.texto,
        momento: local(x.creado), retirado: x.retirado == null ? null : local(x.retirado),
        personas: M.comunicadoDestinos.filter(d => d.comunicado_id === x.id).length, leyeron: M.comunicadoDestinos.filter(d => d.comunicado_id === x.id && d.leido != null).length })),
      /* Y lo que suma desde 022: los legajos y los documentos, sin fotos. */
      legajos: M.legajos.slice().sort((x, y) => x.persona_id - y.persona_id).map(l => ({ c: String(l.persona_id), cuil: l.cuil, emergencia: l.emergencia_nombre, telefono: l.emergencia_telefono,
        vinculo: l.emergencia_vinculo, superior: l.talle_superior, inferior: l.talle_inferior, calzado: l.calzado, actualizado: local(l.actualizado) })),
      documentos: M.documentos.filter(d => !d.quitado).sort((x, y) => x.persona_id - y.persona_id || ((x.vence || '9999') < (y.vence || '9999') ? -1 : (x.vence || '9999') > (y.vence || '9999') ? 1 : x.id - y.id))
        .map(d => ({ c: String(d.persona_id), tipo: d.tipo, vence: d.vence, nota: d.nota, fotos: M.documentoFotos.filter(f => f.documento_id === d.id && !f.quitada).length, cargado: local(d.creado) }))
    };
  };
  F.admin_restablecer = (uid, a) => {
    const r = exigir(uid, 'admin'), q = persona(Number(a.p_persona));
    if (!q) error('No se encontró la persona.');
    if (q.id === r.id) error('Tu propia clave se cambia desde Configuración, con Cambiar clave.');
    if (q.superadmin) error('La clave del superadministrador se cambia solo desde su propia cuenta.');
    if (M.config.clave_inicial == null) error('Primero definí la clave inicial.');
    ponerClave(q.auth_id, M.config.clave_inicial);
    q.debe_cambiar_clave = true;
    cambio(r, 'restablecer', { persona: q.id });
    return conEstado(r);
  };
  F.admin_telefono = (uid, a) => {
    const r = exigir(uid, 'admin'), id = Number(a.p_persona);
    if (M.personas.some(p => p.id === id && p.superadmin && p.id !== r.id)) error('El teléfono del superadministrador se cambia solo desde su propia cuenta.');
    if (a.p_accion === 'liberar') M.dispositivos = M.dispositivos.filter(d => d.persona_id !== id);
    else if (a.p_accion === 'aceptar') {
      const n = M.dispositivos.filter(d => d.persona_id === id && d.estado === 'otro').sort((x, y) => y.visto - x.visto)[0];
      if (!n) error('No hay un teléfono nuevo para aceptar.');
      M.dispositivos = M.dispositivos.filter(d => d.persona_id !== id || d === n);
      n.estado = 'registrado';
    } else error('Elegí qué hacer con el teléfono.');
    cambio(r, 'telefono', { persona: id, accion: a.p_accion });
    return conEstado(r);
  };
  F.admin_clave_inicial = (uid, a) => {
    const r = exigir(uid, 'admin'), c = a.p_clave;
    if (typeof c !== 'string' || c.length < 6 || c.length > 40 || c !== c.trim()) error('La clave inicial tiene que tener entre 6 y 40 caracteres, sin espacios al principio ni al final.');
    M.config.clave_inicial = c;
    for (const q of M.personas) if (q.debe_cambiar_clave && q.auth_id && !q.superadmin) ponerClave(q.auth_id, c);
    cambio(r, 'clave_inicial', null);
    return conEstado(r);
  };
  F.admin_sede = (uid, a) => {
    const r = exigir(uid, 'admin'), p = a.p || {};
    const nombre = texto(p.nombre).trim(), dir = texto(p.direccion).trim().slice(0, 160);
    const num = v => (texto(v).trim() === '' ? null : Number(texto(v).trim()));
    const lat = num(p.lat), lon = num(p.lon), radio = entero(p.radio) == null ? 150 : entero(p.radio), ver = p.verificacion == null ? 'pantalla' : p.verificacion, activa = p.activa !== false;
    if (!nombre || nombre.length > 60) error('Escribí el nombre de la sede.');
    if (Number.isNaN(lat) || Number.isNaN(lon)) throw new Dem('22P02', 'invalid input syntax for type double precision');
    if ((lat == null) !== (lon == null) || (lat != null && (lat < -90 || lat > 90 || lon < -180 || lon > 180))) error('Revisá la ubicación: hacen falta latitud y longitud.');
    if (radio < 30 || radio > 2000) error('El radio va de 30 a 2000 metros.');
    if (['pantalla', 'impreso', 'ubicacion'].indexOf(ver) < 0) error('Elegí cómo se verifica el fichaje.');
    const n = { nombre: nombre, direccion: dir, lat: lat, lon: lon, radio_m: radio, verificacion: ver };
    if (entero(p.id) != null) {
      const s = sede(entero(p.id));
      if (!s) error('No se encontró la sede.');
      Object.assign(s, n, { activa: activa });
    } else M.sedes.push(Object.assign({ id: nuevoId(), secreto: azar(20), codigo_fijo: azar(9).toString('hex'), activa: true, creada: ahora() }, n));
    cambio(r, 'sede', p);
    return conEstado(r);
  };
  F.admin_sede_codigo = (uid, a) => {
    const r = exigir(uid, 'admin'), s = sede(Number(a.p_sede));
    if (!s) error('No se encontró la sede.');
    s.secreto = azar(20); s.codigo_fijo = azar(9).toString('hex');
    cambio(r, 'sede_codigo', { sede: s.id });
    return conEstado(r);
  };
  F.admin_vincular = (uid, a) => {
    const r = exigir(uid, 'admin'), id = Number(a.p_sede), cod = String(azar(4).readUInt32BE(0) % 100000000).padStart(8, '0');
    if (!sede(id)) error('No se encontró la sede.');
    M.vinculos = M.vinculos.filter(v => v.vence >= ahora() && v.sede_id !== id);
    M.vinculos.push({ codigo_hash: huella(cod), sede_id: id, vence: ahora() + 900000, creado_por: r.id });
    return { ok: true, codigo: cod, minutos: 15 };
  };
  F.admin_pantalla = (uid, a) => {
    const r = exigir(uid, 'admin'), p = M.pantallas.find(x => x.id === Number(a.p_id));
    if (p) p.revocada = true;
    return conEstado(r);
  };
  F.pantalla_vincular = (uid, a) => {
    const cod = texto(a.p_codigo).replace(/[^0-9]/g, '');
    if (M.intentos.filter(x => x.clave === 'v' && x.momento > ahora() - 900000).length >= 20) return { ok: false, error: 'Demasiados intentos. Esperá unos minutos y probá de nuevo.' };
    const v = M.vinculos.find(x => x.codigo_hash === huella(cod) && x.vence > ahora());
    if (!v || !cod) {
      M.intentos.push({ clave: 'v', momento: ahora() });
      return { ok: false, error: 'Ese código no es válido o ya venció. Pedí uno nuevo en Administración.' };
    }
    const llave = azar(32).toString('hex');
    M.pantallas.push({ id: nuevoId(), sede_id: v.sede_id, token_hash: huella(llave), nombre: texto(a.p_nombre).trim().slice(0, 60), creada: ahora(), vista: ahora(), revocada: false });
    M.vinculos = M.vinculos.filter(x => x !== v);
    return { ok: true, token: llave };
  };
  F.pantalla_estado = (uid, a) => {
    const p = M.pantallas.find(x => x.token_hash === huella(texto(a.p_token)) && !x.revocada);
    if (!p) return { ok: false, error: 'Esta pantalla ya no está vinculada. Pedí un código nuevo en Administración.' };
    const s = sede(p.sede_id);
    p.vista = ahora();
    return { ok: true, sede: s.nombre, sedeId: String(s.id), verificacion: s.verificacion, activa: s.activa, secreto: s.secreto.toString('base64'), fijo: s.codigo_fijo, periodo: 30, ts: Math.floor(ahora()) };
  };
  F.pantalla_ultimo = (uid, a) => {
    const p = M.pantallas.find(x => x.token_hash === huella(texto(a.p_token)) && !x.revocada);
    if (!p) return { ok: false, error: 'Esta pantalla ya no está vinculada.' };
    const desde = Math.max(Number(a.p_desde) || 0, ahora() - 120000);
    const ms = M.marcas.filter(m => (m.via === 'qr' || m.via === 'codigo') && !m.anulada && m.momento > desde && (M.jornadas.find(j => j.id === m.jornada_id) || {}).sede_id === p.sede_id)
      .sort((x, y) => x.momento - y.momento).slice(-5);
    return { ok: true, marcas: ms.map(m => ({ tipo: m.tipo, ts: Math.floor(m.momento) })) };
  };

  /* ---------- HTTP ---------- */
  let extras = {};
  try {
    const lineas = fs.readFileSync(path.join(carpeta, '_headers'), 'utf8').split('\n');
    const desde = lineas.indexOf('/*');
    for (let i = desde + 1; desde >= 0 && i < lineas.length && /^\s+\S/.test(lineas[i]); i++) { const m = /^\s+([^:]+):\s*(.*)$/.exec(lineas[i]); if (m) extras[m[1]] = m[2]; }
  } catch (e) { extras = {}; }
  const json = (res, estado, cuerpo) => { res.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(cuerpo == null ? '' : JSON.stringify(cuerpo)); };
  const cuerpoDe = req => new Promise(ok => { let t = ''; req.on('data', d => { t += d; }); req.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch (e) { ok({}); } }); });
  function sesionDe(req) {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    if (!m) return { uid: null };
    const k = M.llaves[m[1]];
    if (!k || k.vence < Date.now()) return { vencida: true };
    return { uid: k.uid, llave: k };
  }
  async function atender(req, res) {
    const u = new URL(req.url, 'http://localhost');
    const esApi = u.pathname.indexOf('/auth/v1/') === 0 || u.pathname.indexOf('/rest/v1/') === 0 || u.pathname.indexOf('/functions/v1/') === 0;
    if (esApi) {
      M.pedidos.push(req.method + ' ' + u.pathname + u.search);
      /* Para las pruebas: caido = true corta la conexión; un número responde con ese error del servidor. */
      if (M.caido === true) { req.socket.destroy(); return; }
      if (M.caido) { json(res, M.caido, { message: 'Service unavailable' }); return; }
      if (!req.headers.apikey) { json(res, 401, { message: 'No API key found in request' }); return; }
      const cuerpo = await cuerpoDe(req);
      if (u.pathname === '/auth/v1/token') {
        const tipo = u.searchParams.get('grant_type');
        if (tipo === 'password') {
          const us = M.usuarios.find(x => x.email === cuerpo.email && x.clave === cuerpo.password);
          if (!us) { json(res, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }); return; }
          json(res, 200, abrirSesion(us));
          return;
        }
        const nueva = renovarSesion(cuerpo.refresh_token);
        if (nueva.error) { json(res, 400, { code: 400, error_code: nueva.error, msg: nueva.msg }); return; }
        json(res, 200, nueva);
        return;
      }
      const s = sesionDe(req);
      /* La función que convierte el enlace de Compartir de Google Maps en coordenadas (supabase/functions/ubicacion).
         Acá no sale a internet: contesta con los enlaces de prueba cargados en M.enlaces.
         Con M.lectorCerrado rechaza también a quien tiene la sesión abierta, como si el lector estuviera fallando. */
      if (u.pathname === '/functions/v1/ubicacion') {
        if (!s.uid || M.lectorCerrado) { json(res, 401, { code: 401, message: 'Invalid JWT' }); return; }
        const clave = String(cuerpo.enlace || '').trim().replace(/^https?:\/\//i, '').split('?')[0];
        json(res, 200, /^(maps\.app\.goo\.gl\/|goo\.gl\/maps\/)/i.test(clave) ? (M.enlaces[clave] || { ok: false, motivo: 'no_existe' }) : { ok: false, motivo: 'enlace' });
        return;
      }
      if (u.pathname === '/auth/v1/user' && req.method === 'PUT') {
        if (!s.uid) { json(res, 401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' }); return; }
        if (s.llave.sinSesion) { json(res, 403, { code: 403, error_code: 'session_not_found', msg: 'Session from session_id claim in JWT does not exist' }); return; }
        const us = M.usuarios.find(x => x.id === s.uid);
        if (typeof cuerpo.password !== 'string' || cuerpo.password.length < 6) { json(res, 422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' }); return; }
        if (cuerpo.password === us.clave) { json(res, 422, { code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' }); return; }
        /* Como la protección de claves filtradas de Supabase (HaveIBeenPwned): unas pocas claves conocidas. */
        if (['password123', 'qwerty123', '12345678'].indexOf(cuerpo.password) >= 0) {
          json(res, 422, { code: 422, error_code: 'weak_password', msg: 'Password is known to be weak and easy to guess, please choose a different one.', weak_password: { reasons: ['pwned'] } });
          return;
        }
        us.clave = cuerpo.password;
        json(res, 200, { id: us.id, email: us.email });
        return;
      }
      if (u.pathname === '/auth/v1/logout') { res.writeHead(204); res.end(); return; }
      const m = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(u.pathname);
      if (!m || req.method !== 'POST') { json(res, 404, { code: 'PGRST205', message: 'Could not find the table in the schema cache' }); return; }
      if (s.vencida) { json(res, 401, { code: 'PGRST303', message: 'JWT expired' }); return; }
      if (!F[m[1]]) { json(res, 404, { code: 'PGRST202', message: 'Could not find the function public.' + m[1] + ' in the schema cache' }); return; }
      if (!s.uid && ANONIMAS.indexOf(m[1]) < 0) { json(res, 401, { code: '42501', message: 'permission denied for function ' + m[1] }); return; }
      try { json(res, 200, F[m[1]](s.uid, cuerpo)); }
      catch (e) {
        if (!(e instanceof Dem)) { console.error('servidor de pruebas, ' + m[1] + ':', e); json(res, 500, { code: 'XX000', message: String(e.message || e) }); return; }
        json(res, 400, { code: e.codigo, details: null, hint: null, message: e.message });
      }
      return;
    }
    let ruta = decodeURIComponent(u.pathname);
    if (ruta === '/') ruta = '/index.html';
    const archivo = path.join(carpeta, ruta);
    if (archivo.indexOf(carpeta) !== 0 || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) {
      /* Como el hosting: con 404.html, lo que no existe contesta 404; sin él, contesta la página principal. */
      const p404 = path.join(carpeta, '404.html');
      if (fs.existsSync(p404)) { res.writeHead(404, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }, extras)); res.end(fs.readFileSync(p404)); }
      else { res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }, extras)); res.end(fs.readFileSync(path.join(carpeta, 'index.html'))); }
      return;
    }
    res.writeHead(200, Object.assign({ 'Content-Type': TIPOS[path.extname(archivo)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }, extras));
    res.end(fs.readFileSync(archivo));
  }

  const servidor = http.createServer((req, res) => { atender(req, res).catch(e => { console.error(e); try { json(res, 500, { message: 'error' }); } catch (x) { /* ya respondido */ } }); });
  const api = {
    M: M, F: F, totp: totp, rel: rel, instante: instante, asegurar: asegurar,
    url: '',
    /* Pone el reloj del servidor en una fecha y hora de Mendoza: reloj('2026-11-27', '07:55'). */
    reloj(f, hhmm) { const p = hhmm.split(':').map(Number); M.desfase = instante(f, p[0] * 60 + p[1]) - Date.now(); },
    avanzar(min) { M.desfase += min * 60000; },
    hoy: hoy, ahora: ahora,
    /* Deja listo un código de primera configuración, como hace el dueño del sistema antes de entregarlo. */
    instalacion(codigo) { M.config.instalacion_hash = huella(String(codigo).replace(/[^A-Za-z0-9]/g, '').toUpperCase()); M.config.instalacion_vence = Date.now() + 3600000; },
    codigo(sedeId) { return totp(sede(Number(sedeId)).secreto, paso()); },
    /* El código que mostraba la pantalla de la sede en un momento (milisegundos, con el reloj del servidor de pruebas). */
    codigoEn(sedeId, momento) { return totp(sede(Number(sedeId)).secreto, Math.floor(momento / 30000)); },
    vencerLlaves() { for (const k of Object.keys(M.llaves)) M.llaves[k].vence = 0; },
    cerrar() { return new Promise(ok => { servidor.closeAllConnections(); servidor.close(() => ok()); }); }
  };
  return new Promise(ok => {
    servidor.listen(o.puerto || 0, '127.0.0.1', () => { api.url = 'http://localhost:' + servidor.address().port + '/'; ok(api); });
  });
}

module.exports = { crear };

if (require.main === module) {
  crear({ puerto: Number(process.argv[2]) || 8765 }).then(s => {
    s.instalacion('PRUEBA-2026');
    console.log('Versión real con datos en memoria: ' + s.url + '\nCódigo de primera configuración: PRUEBA-2026\nPantalla de sede: ' + s.url + '#pantalla');
  });
}
