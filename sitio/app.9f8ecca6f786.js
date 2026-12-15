const CONFIG = {"url": "https://zaiqjrxohqbxrsqynjjr.supabase.co", "clave": "sb_publishable_pRQf-M-3KDkP6qVBfLUIQQ_OTom-juG", "qr": "qr.18ae399f8118.js", "lector": "lector.1e35ecfe8d27.js"};
'use strict';

/* Reglas, datos de ejemplo y acciones. Sin acceso al DOM: este archivo se puede probar en Node.
   Modelo: un colaborador tiene una o más asignaciones (sede, días, turno, modalidad, valor).
   Cada asignación genera un tramo por día trabajado; el semáforo se calcula por tramo.
   Se trabaja todos los días, las 24 horas: los horarios se guardan en minutos desde las 00:00 del día
   en que empieza el tramo, y un turno nocturno termina pasado el minuto 1440. */

const VERSION = 4;
const CLAVE = 'prototipo-jornadas-v' + VERSION;
const INICIO = '2026-11-27';
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DIAS_C = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const DIA_ISO = { 1: 'lunes', 2: 'martes', 3: 'miércoles', 4: 'jueves', 5: 'viernes', 6: 'sábado', 7: 'domingo' };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const SEMANA = [1, 2, 3, 4, 5, 6, 7];
/* Agenda nacional: lo que queda de 2026 y el calendario 2027 que surge de la Ley 27.399.
   Faltan los días no laborables con fines turísticos de 2027: se agregan cuando se publiquen. */
const CALENDARIO = [
  { f: '2026-11-23', nombre: 'Día de la Soberanía Nacional', tipo: 'feriado', nota: 'Trasladado del 20 de noviembre' },
  { f: '2026-12-07', nombre: 'Día no laborable con fines turísticos', tipo: 'no_laborable' },
  { f: '2026-12-08', nombre: 'Inmaculada Concepción de María', tipo: 'feriado' },
  { f: '2026-12-25', nombre: 'Navidad', tipo: 'feriado' },
  { f: '2027-01-01', nombre: 'Año Nuevo', tipo: 'feriado' },
  { f: '2027-02-08', nombre: 'Carnaval', tipo: 'feriado' },
  { f: '2027-02-09', nombre: 'Carnaval', tipo: 'feriado' },
  { f: '2027-03-24', nombre: 'Día Nacional de la Memoria por la Verdad y la Justicia', tipo: 'feriado' },
  { f: '2027-03-25', nombre: 'Jueves Santo', tipo: 'no_laborable' },
  { f: '2027-03-26', nombre: 'Viernes Santo', tipo: 'feriado' },
  { f: '2027-04-02', nombre: 'Día del Veterano y de los Caídos en la Guerra de Malvinas', tipo: 'feriado' },
  { f: '2027-05-01', nombre: 'Día del Trabajador', tipo: 'feriado' },
  { f: '2027-05-25', nombre: 'Día de la Revolución de Mayo', tipo: 'feriado' },
  { f: '2027-06-20', nombre: 'Paso a la Inmortalidad del General Manuel Belgrano', tipo: 'feriado' },
  { f: '2027-06-21', nombre: 'Paso a la Inmortalidad del General Martín Miguel de Güemes', tipo: 'feriado', nota: 'Trasladado del 17 de junio' },
  { f: '2027-07-09', nombre: 'Día de la Independencia', tipo: 'feriado' },
  { f: '2027-08-16', nombre: 'Paso a la Inmortalidad del General José de San Martín', tipo: 'feriado', nota: 'Trasladado del 17 de agosto' },
  { f: '2027-10-11', nombre: 'Día del Respeto a la Diversidad Cultural', tipo: 'feriado', nota: 'Trasladado del 12 de octubre' },
  { f: '2027-11-20', nombre: 'Día de la Soberanía Nacional', tipo: 'feriado', nota: 'Cae sábado: puede cambiar de fecha si sale una norma' },
  { f: '2027-12-08', nombre: 'Inmaculada Concepción de María', tipo: 'feriado' },
  { f: '2027-12-25', nombre: 'Navidad', tipo: 'feriado' }
];
const TIPOS_FERIADO = { feriado: 'Feriado nacional', no_laborable: 'Día no laborable' };
/* Recargo sugerido para la hora trabajada, en porcentaje sobre el valor hora. */
const SUGERIDO = { recFeriado: 100, recNoLab: 0 };
const MOTIVOS = { licencia: 'Licencia', vacaciones: 'Vacaciones', aviso: 'Ausencia con aviso', franco: 'Franco' };
const TIPOS_LIC = { vacaciones: 'Vacaciones', licencia: 'Licencia', franco: 'Franco' };
const LIC_FRASE = { vacaciones: 'de vacaciones', licencia: 'con licencia', franco: 'de franco' };
const TIPOS_NOV = { infra: 'Infraestructura crítica', equipo: 'Elementos o equipos dañados', insumos: 'Falta de insumos', otra: 'Otra solicitud' };
const CRITICIDAD = { baja: 'Baja', media: 'Media', alta: 'Alta' };
const ESTADOS_NOV = { abierta: 'Abierta', en_curso: 'En curso', resuelta: 'Resuelta' };
const MOTIVOS_EXTRA = [
  'Me quedé a terminar el encerado del hall.',
  'Hubo un derrame en el depósito y lo limpié antes de irme.',
  'Cubrí el sector de un compañero hasta que llegó el relevo.',
  'Me pidieron dejar lista la sala para un evento.'
];

/* ---------- Fechas y horas ---------- */

function pad(n) { return String(n).padStart(2, '0'); }
/* Hora del día de un minuto relativo: 1800 (las 06:00 del día siguiente) se muestra 06:00. */
function hm(m) {
  if (m == null) return 'Sin marcar';
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return pad(Math.floor(x / 60)) + ':' + pad(x % 60);
}
function aMin(s) {
  const p = /^(\d{1,2}):(\d{2})/.exec(s || '');
  if (!p) return null;
  const h = +p[1], mi = +p[2];
  return h > 23 || mi > 59 ? null : h * 60 + mi;
}
function dur(m) {
  m = Math.max(0, Math.round(m));
  const h = Math.floor(m / 60), r = m % 60;
  if (h && r) return h + ' h ' + r + ' min';
  if (h) return h + ' h';
  return r + ' min';
}
function cap(t) { return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
/* Marcas que hace la propia persona: QR de la pantalla, código escrito, QR impreso o solo ubicación. */
function esPropia(m) { return m === 'qr' || m === 'codigo' || m === 'impreso' || m === 'ubicacion'; }
function enLista(l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1]; }
function fechaObj(iso) { const p = iso.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])); }
function isoDe(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
function sumarDias(iso, n) { const d = fechaObj(iso); d.setUTCDate(d.getUTCDate() + n); return isoDe(d); }
function diasEntre(a, b) { return Math.round((fechaObj(b).getTime() - fechaObj(a).getTime()) / 86400000); }
function diaSemana(iso) { return fechaObj(iso).getUTCDay(); }
function dIso(iso) { return diaSemana(iso) || 7; }
function fechaLarga(iso) { const d = fechaObj(iso); return DIAS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' de ' + MESES[d.getUTCMonth()]; }
function fechaCorta(iso) { const d = fechaObj(iso); return DIAS_C[d.getUTCDay()] + ' ' + d.getUTCDate(); }
function fechaMedia(iso) { const d = fechaObj(iso); return d.getUTCDate() + ' de ' + MESES[d.getUTCMonth()]; }
function mesDe(iso) { return iso.slice(0, 7); }
function nombreMes(iso) { return MESES[fechaObj(iso).getUTCMonth()]; }
function listaDias(ds) {
  const o = ds.slice().sort((a, b) => a - b), k = o.join('');
  if (o.length >= 7) return 'todos los días';
  if (k === '12345') return 'de lunes a viernes';
  if (k === '123456') return 'de lunes a sábado';
  const n = o.map(d => DIA_ISO[d] + (d >= 6 ? 's' : ''));
  if (n.length === 1) return 'los ' + n[0];
  return 'los ' + n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1];
}
function lunesDe(iso) { return sumarDias(iso, 1 - dIso(iso)); }
function esFecha(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && isoDe(fechaObj(s)) === s; }
function vigente(a, f) { return (!a.desde || f >= a.desde) && (!a.hasta || f <= a.hasta); }
function seCruzan(x, y) { return (!x.hasta || !y.desde || y.desde <= x.hasta) && (!y.hasta || !x.desde || x.desde <= y.hasta); }
function diasCorridos(desde, hasta) { return Math.max(0, diasEntre(desde, hasta) + 1); }
/* Fin de un turno en minutos relativos: si la hora de fin no es posterior al inicio, termina al día siguiente. */
function finRel(ti, hasta) { return hasta > ti ? hasta : hasta + 1440; }
/* Hora del día llevada a minutos relativos de un tramo: lo anterior al inicio se entiende como del día siguiente. */
function aRel(j, m) { return m == null ? null : (m < j.ti % 1440 ? m + 1440 : m); }
function diasValidos(lista) {
  const o = [];
  for (const x of lista || []) { const d = Number(x); if (d >= 1 && d <= 7 && o.indexOf(d) < 0) o.push(d); }
  return o.sort((a, b) => a - b);
}

/* ---------- Azar reproducible para los datos de ejemplo ---------- */

function rnd(S) {
  let t = (S.rng = (S.rng + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function ent(S, a, b) { return a + Math.floor(rnd(S) * (b - a + 1)); }

/* ---------- Regla central: el estado de un tramo ----------
   P.gracia  minutos de tolerancia en la llegada (verde)
   P.rojo    demora a partir de la cual el tramo queda en rojo
   P.margen  minutos de más a partir de los cuales se abre el control excedente
   rel       la hora actual en minutos relativos al día del tramo */

function evaluar(j, P, rel) {
  const r = { estado: '', detalle: '', demora: 0, desde: j.ti, excedente: null, pendiente: false, extra: 0, normales: 0, enRevision: 0, inasistencia: false, enVivo: false };
  if (j.justif) {
    r.estado = 'justificada';
    r.detalle = MOTIVOS[j.justif] || 'Justificada';
    return r;
  }
  if (j.entrada == null) {
    if (!j.cerrada) {
      const d = rel == null ? -1 : rel - j.ti;
      if (d <= P.gracia) {
        r.estado = 'programada';
        r.detalle = d < 0 ? 'Turno sin empezar' : 'Todavía no ingresó';
        return r;
      }
      r.demora = d;
      r.enVivo = true;
      r.estado = d <= P.rojo ? 'amarillo' : 'rojo';
      r.detalle = 'Sin ingresar, ' + dur(d) + ' de demora';
      return r;
    }
    r.estado = 'rojo';
    r.detalle = 'Inasistencia';
    r.inasistencia = true;
    return r;
  }
  r.demora = Math.max(0, j.entrada - j.ti);
  const desde = Math.max(j.entrada, j.ti);
  r.desde = desde;
  if (!j.cerrada) {
    r.estado = 'en_curso';
    r.detalle = r.demora > P.gracia ? 'En curso, llegó ' + dur(r.demora) + ' tarde' : 'En curso';
    return r;
  }
  const sinSalida = j.salida == null;
  const exc = sinSalida ? null : j.salida - j.tf;
  const hayExc = sinSalida || exc > P.margen;
  const disputa = !!(j.decl && j.decl.tipo === 'otras');
  if ((hayExc || disputa) && !j.rev) {
    r.pendiente = true;
    r.estado = 'revision';
    r.excedente = exc;
    r.detalle = sinSalida ? 'En revisión: salida sin marcar' : hayExc ? 'En revisión: ' + dur(exc) + ' de más' : 'En revisión: horas declaradas distintas';
    r.normales = Math.max(0, Math.min(sinSalida ? j.tf : j.salida, j.tf) - desde);
    r.enRevision = hayExc && !sinSalida ? exc : 0;
    return r;
  }
  const salidaVal = j.rev ? j.salidaVal : j.salida;
  r.normales = Math.max(0, Math.min(salidaVal, j.tf) - desde);
  if (j.rev === 'extra') r.extra = Math.max(0, salidaVal - j.tf);
  if (r.demora > P.rojo) {
    r.estado = 'rojo';
    r.detalle = 'Llegada con ' + dur(r.demora) + ' de demora';
  } else {
    const obs = [];
    if (r.demora > P.gracia) obs.push('llegada ' + dur(r.demora) + ' tarde');
    if (j.rev === 'olvido') obs.push('salida sin marcar');
    const antes = j.tf - salidaVal;
    if (antes > P.gracia) obs.push('salida ' + dur(antes) + ' antes');
    if (obs.length) { r.estado = 'amarillo'; r.detalle = cap(obs.join(', ')); }
    else if (r.extra > 0) { r.estado = 'estrella'; r.detalle = 'Hora extra verificada: ' + dur(r.extra); }
    else { r.estado = 'verde'; r.detalle = 'Jornada completa'; }
  }
  if (r.extra > 0 && r.estado !== 'estrella') r.detalle += '. Hora extra verificada: ' + dur(r.extra);
  return r;
}

/* ---------- Consultas ---------- */

function colab(S, id) { return S.colabs.find(c => c.id === id) || null; }
function asig(S, id) { return S.asigs.find(a => a.id === id) || null; }
function asigsDe(S, cId) { return S.asigs.filter(a => a.c === cId); }
function porId(S, id) { return S.jornadas.find(j => j.id === id) || null; }
function sedeNombre(S, id) { const s = S.sedes.find(x => x.id === id); return s ? s.nombre : ''; }
function nombreCompleto(c) { return c ? c.nombre + (c.apellido ? ' ' + c.apellido : '') : ''; }
/* La hora simulada en minutos relativos al día en que empezó el tramo. */
function relDe(S, j) { return S.ahora + 1440 * diasEntre(j.f, S.hoy); }
function ev(S, j) { return evaluar(j, S.P, relDe(S, j)); }
function porInicio(a, b) { return a.f < b.f ? -1 : a.f > b.f ? 1 : a.ti - b.ti; }
function activos(S) { return S.colabs.filter(c => S.asigs.some(a => a.c === c.id && a.activa)); }
function colabSel(S) {
  if (S.real) {
    const yo = S.yo ? colab(S, S.yo.id) : null;
    return yo && S.asigs.some(a => a.c === yo.id && a.activa) ? yo : null;
  }
  const act = activos(S);
  let c = act.find(x => x.id === S.ui.colab) || null;
  if (!c) {
    c = act[0] || null;
    S.ui.colab = c ? c.id : null;
  }
  return c;
}
/* Un tramo cuenta para hoy si empieza hoy, o si es de ayer y sigue abierto o cerró pasada la medianoche:
   el turno nocturno, y también el de la tarde que se alarga más allá de las 24. */
function vivoHoy(S, j) {
  if (j.f === S.hoy) return true;
  if (j.f !== sumarDias(S.hoy, -1)) return false;
  return !j.cerrada || (j.salida != null && j.salida > 1440);
}
function tramosHoy(S, cId) { return S.jornadas.filter(j => j.c === cId && vivoHoy(S, j)).sort(porInicio); }
function tramosDelDia(S) { return S.jornadas.filter(j => vivoHoy(S, j)); }
/* El tramo sobre el que actúa el colaborador: el que está abierto o, si no hay, el próximo sin empezar. */
function tramoActual(S, cId) {
  const ts = tramosHoy(S, cId).filter(j => !j.justif);
  return ts.find(j => !j.cerrada && j.entrada != null) || ts.find(j => !j.cerrada) || null;
}
function ultimoCerrado(S, cId) {
  const ts = tramosHoy(S, cId).filter(j => j.cerrada && !j.justif);
  return ts.length ? ts[ts.length - 1] : null;
}
function pendientes(S) {
  return S.jornadas.filter(j => ev(S, j).pendiente).sort((a, b) => -porInicio(a, b));
}
function pendienteDeclarar(S, cId) {
  let m = null;
  for (const j of S.jornadas) {
    if (j.c !== cId || !j.cerrada || j.entrada == null || j.salida != null || j.rev || j.decl || j.justif) continue;
    if (!m || j.f > m.f) m = j;
  }
  return m;
}
/* Días seguidos sin observaciones. Un día cuenta si todos sus tramos quedaron en verde o estrella. */
function racha(S, cId) {
  const porDia = {};
  for (const j of S.jornadas) if (j.c === cId) (porDia[j.f] = porDia[j.f] || []).push(j);
  const fechas = Object.keys(porDia).sort().reverse();
  let n = 0;
  for (const f of fechas) {
    const js = porDia[f];
    if (js.some(j => !j.cerrada && !j.justif)) continue;
    const es = js.map(j => ev(S, j).estado).filter(e => e !== 'justificada' && e !== 'revision');
    if (!es.length) continue;
    if (es.every(e => e === 'verde' || e === 'estrella')) n++;
    else break;
  }
  return n;
}

/* ---------- Cronograma de la semana ---------- */

/* El color de un día en el cronograma: manda lo peor que pasó. Si no salió nada mal y todavía falta algo, el día queda gris. */
const ORDEN_DIA = ['rojo', 'amarillo', 'revision', 'en_curso', 'programada', 'estrella', 'verde', 'justificada'];
function estadoDelDia(estados) {
  for (const e of ORDEN_DIA) if (estados.indexOf(e) >= 0) return e;
  return 'libre';
}
/* Llegó tarde: marcó la entrada pasada la gracia, en un turno sin justificar. Cuenta apenas ficha, aunque el turno siga abierto. */
function llegoTarde(j, e, P) { return !j.justif && j.entrada != null && e.demora > P.gracia; }
function limiteAdvertencia(S) { return S.P.advertencia || 2; }
/* La semana de una persona, de lunes a domingo. Hasta hoy, sus turnos registrados; desde mañana, los que tocan según sus
   asignaciones de hoy, con las ausencias cargadas. La advertencia salta cuando llegó tarde tantos días como dice P.advertencia. */
function semanaColab(S, cId, lunes) {
  const c = colab(S, cId), dias = [], tardes = [];
  for (let i = 0; i < 7; i++) {
    const f = sumarDias(lunes, i), turnos = [];
    for (const j of S.jornadas) {
      if (j.c !== cId || j.f !== f) continue;
      const e = ev(S, j), tarde = llegoTarde(j, e, S.P) ? e.demora : 0;
      /* Un turno en curso al que llegó tarde ya pinta el día: amarillo, o rojo si la demora pasa el límite. */
      const dia = e.estado === 'en_curso' && tarde ? (tarde > S.P.rojo ? 'rojo' : 'amarillo') : e.estado;
      turnos.push({ j: j, a: j.a, sede: j.sede, ti: j.ti, tf: j.tf, estado: e.estado, dia: dia, detalle: e.detalle, tarde: tarde });
    }
    if (f > S.hoy && !(c && c.activa === false)) {
      for (const a of asigsDe(S, cId)) {
        if (!trabajaEl(a, f) || turnos.some(t => t.a === a.id)) continue;
        const l = licenciaEl(S, cId, f);
        const estado = l ? 'justificada' : 'programada';
        turnos.push({ j: null, a: a.id, sede: a.sede, ti: a.ti, tf: a.tf, estado: estado, dia: estado, detalle: l ? TIPOS_LIC[l.tipo] : 'Por venir', tarde: 0 });
      }
    }
    turnos.sort((x, y) => x.ti - y.ti);
    const tarde = turnos.reduce((m, t) => Math.max(m, t.tarde), 0);
    if (tarde) tardes.push(f);
    dias.push({ f: f, turnos: turnos, estado: estadoDelDia(turnos.map(t => t.dia)), tarde: tarde });
  }
  const limite = limiteAdvertencia(S);
  return { lunes: lunes, domingo: sumarDias(lunes, 6), dias: dias, tardes: tardes, limite: limite, advertencia: tardes.length >= limite };
}
/* Quiénes llegaron tarde en la semana tantos días como para una advertencia. */
function advertencias(S, lunes) {
  const o = [];
  for (const c of S.colabs) {
    if (!S.jornadas.some(j => j.c === c.id && j.f >= lunes && j.f <= sumarDias(lunes, 6))) continue;
    const w = semanaColab(S, c.id, lunes);
    if (w.advertencia) o.push({ c: c, tardes: w.tardes, dias: w.dias.filter(d => d.tarde) });
  }
  return o;
}

/* Historial de una persona desde `desde` hasta hoy, para hablar con datos: por mes, los turnos cerrados, los completos (verde o
   estrella), los días con llegada tarde y los minutos de demora, las faltas sin justificar, las ausencias justificadas, las horas
   trabajadas (como en la preliquidación) y la hora extra verificada. También las semanas con advertencia, lo último que pasó
   (faltas, demoras y ausencias) y las novedades que mandó. */
function historialPersona(S, cId, desde) {
  const meses = {}, eventos = [], semanas = [];
  const mes = m => meses[m] = meses[m] || { mes: m, turnos: 0, completos: 0, tardes: [], demora: 0, faltas: 0, justificadas: 0, horas: 0, extra: 0, revision: 0 };
  for (let m = mesDe(S.hoy); m >= mesDe(desde); m = mesAnterior(m)) mes(m);
  for (const j of S.jornadas) {
    if (j.c !== cId || j.f < desde || j.f > S.hoy) continue;
    const o = mes(mesDe(j.f)), e = ev(S, j);
    if (j.justif) { o.justificadas++; eventos.push({ j: j, tipo: 'justificada', texto: 'Ausencia justificada: ' + MOTIVOS[j.justif].toLowerCase() }); continue; }
    if (llegoTarde(j, e, S.P)) {
      if (o.tardes.indexOf(j.f) < 0) o.tardes.push(j.f);
      o.demora += e.demora;
      eventos.push({ j: j, tipo: 'tarde', texto: 'Llegó ' + dur(e.demora) + ' tarde' });
    }
    if (!j.cerrada) continue;
    o.turnos++;
    if (e.estado === 'verde' || e.estado === 'estrella') o.completos++;
    if (e.inasistencia) { o.faltas++; eventos.push({ j: j, tipo: 'falta', texto: j.descargo ? 'Falta sin justificar. Avisó: ' + j.descargo : 'Falta sin justificar, sin aviso' }); }
    if (e.pendiente) o.revision++;
    o.horas += acreditado(j, e, S.P).min;
    o.extra += e.extra;
  }
  for (let l = lunesDe(desde); l <= S.hoy; l = sumarDias(l, 7)) {
    const w = semanaColab(S, cId, l);
    if (w.advertencia) semanas.push({ lunes: l, dias: w.dias.filter(d => d.tarde).map(d => ({ f: d.f, tarde: d.tarde })) });
  }
  eventos.sort((a, b) => -porInicio(a.j, b.j));
  return {
    desde: desde,
    meses: Object.keys(meses).sort().reverse().map(m => meses[m]),
    advertencias: semanas.reverse(),
    eventos: eventos,
    novedades: S.novedades.filter(n => n.c === cId && n.f >= desde)
  };
}

/* Pantallas de sede que no se conectan: más de 30 minutos con un turno de esa sede en curso o por empezar
   en la próxima hora, o más de un día en cualquier caso. Solo la versión real conoce las pantallas. */
function pantallasSinSenal(S) {
  const o = [];
  for (const s of S.sedes) {
    if (s.activa === false || s.verificacion !== 'pantalla') continue;
    const turno = S.jornadas.some(j => j.sede === s.id && j.f === S.hoy && !j.justif && S.ahora >= j.ti - 60 && S.ahora <= j.tf);
    for (const p of s.pantallas || []) {
      if (p.hace == null) continue;
      if ((turno && p.hace > 30) || p.hace > 1440) o.push({ sede: s, pantalla: p, hace: p.hace, conTurno: turno });
    }
  }
  return o;
}

/* ---------- Feriados ---------- */

function feriadoEl(S, f) { return S.feriados.find(x => x.f === f) || null; }
/* Minutos del intervalo relativo [a, b] de un tramo que caen en feriado o en día no laborable. */
function minutosFeriado(S, j, a, b) {
  const o = { feriado: 0, no_laborable: 0 };
  for (let d = 0; d <= 2; d++) {
    const ini = Math.max(a, d * 1440), fin = Math.min(b, (d + 1) * 1440);
    if (fin <= ini) continue;
    const x = feriadoEl(S, sumarDias(j.f, d));
    if (x) o[x.tipo] += fin - ini;
  }
  return o;
}
function agregarFeriado(S, d) {
  const nombre = String(d.nombre || '').trim();
  if (!esFecha(d.f)) return 'Elegí la fecha.';
  if (!nombre) return 'Escribí el nombre del feriado.';
  if (!TIPOS_FERIADO[d.tipo]) return 'Elegí si es feriado o día no laborable.';
  if (feriadoEl(S, d.f)) return 'Esa fecha ya está en el calendario.';
  S.feriados.push({ f: d.f, nombre: nombre.slice(0, 80), tipo: d.tipo, propio: true });
  S.feriados.sort((a, b) => (a.f < b.f ? -1 : 1));
  return '';
}
function editarFeriado(S, f, tipo) {
  const x = feriadoEl(S, f);
  if (!x || !TIPOS_FERIADO[tipo]) return 'Elegí si es feriado o día no laborable.';
  x.tipo = tipo;
  return '';
}
function quitarFeriado(S, f) { S.feriados = S.feriados.filter(x => x.f !== f); }
/* Para un feriado que viene: cuántos turnos por hora caen ese día y cuánto sumaría el recargo. */
function impactoFeriado(S, x) {
  const rec = x.tipo === 'feriado' ? S.P.recFeriado : S.P.recNoLab, ayer = sumarDias(x.f, -1);
  const o = { turnos: 0, porHora: 0, minHora: 0, recargo: 0 };
  for (const a of S.asigs) {
    let min = 0;
    if (trabajaEl(a, x.f) && !licenciaEl(S, a.c, x.f)) { o.turnos++; min += Math.min(a.tf, 1440) - a.ti; }
    if (a.tf > 1440 && trabajaEl(a, ayer) && !licenciaEl(S, a.c, ayer)) min += a.tf - 1440;
    if (!min || a.modalidad !== 'hora') continue;
    o.porHora++;
    o.minHora += min;
    o.recargo += min / 60 * a.valor * rec / 100;
  }
  o.recargo = Math.round(o.recargo);
  return o;
}

/* ---------- Resumen para la preliquidación ---------- */

/* Lo que un turno cerrado da por cumplido: sus minutos validados, sin descontar los que quedan dentro de la tolerancia.
   Quien llega hasta P.gracia minutos tarde cuenta desde el inicio del turno, y quien se va hasta P.gracia minutos antes,
   hasta el final. Así un turno en verde o con estrella cuenta completo, y en los demás se descuenta solo lo que pasó la tolerancia. */
function acreditado(j, e, P) {
  if (j.entrada == null || e.normales <= 0) return { desde: j.ti, min: 0 };
  const fin = e.desde + e.normales;
  const desde = e.demora <= P.gracia ? j.ti : e.desde, hasta = j.tf - fin <= P.gracia ? j.tf : fin;
  return { desde: desde, min: Math.max(0, hasta - desde) };
}

function resumen(S, filtro, mes) {
  const o = { verde: 0, amarillo: 0, rojo: 0, estrella: 0, revision: 0, justificada: 0, jornadas: 0, asignadas: 0, normales: 0, acreditados: 0, extra: 0, enRevision: 0, sinSalida: 0, inasistencias: 0, cerradasPorColab: 0, conEntrada: 0, fer: { feriado: 0, no_laborable: 0 } };
  for (const j of S.jornadas) {
    if (mesDe(j.f) !== mes || !filtro(j)) continue;
    const e = ev(S, j);
    if (e.estado === 'justificada') { o.justificada++; continue; }
    if (!j.cerrada) continue;
    o.jornadas++;
    o[e.estado]++;
    o.asignadas += j.tf - j.ti;
    o.normales += e.normales;
    o.extra += e.extra;
    o.enRevision += e.enRevision;
    const ac = acreditado(j, e, S.P);
    o.acreditados += ac.min;
    if (ac.min > 0) {
      const m = minutosFeriado(S, j, ac.desde, ac.desde + ac.min);
      o.fer.feriado += m.feriado;
      o.fer.no_laborable += m.no_laborable;
    }
    if (e.pendiente && j.salida == null) o.sinSalida++;
    if (e.inasistencia) o.inasistencias++;
    if (j.entrada != null) { o.conEntrada++; if (esPropia(j.metodoOut)) o.cerradasPorColab++; }
  }
  return o;
}
function resumenMes(S, cId, mes) { return resumen(S, j => j.c === cId, mes); }
function resumenAsig(S, aId, mes) { return resumen(S, j => j.a === aId, mes); }
/* Lo que suman los minutos en feriado de una asignación por hora, con el recargo que definió administración. */
function recargoDe(S, a, fer) {
  if (a.modalidad !== 'hora') return 0;
  return Math.round((fer.feriado * S.P.recFeriado + fer.no_laborable * S.P.recNoLab) / 100 * a.valor / 60);
}
function recargoFeriado(S, a, r) { return recargoDe(S, a, r.fer); }

/* ---------- Avance del mes: lo previsto por las asignaciones contra lo cumplido ---------- */

function mesAnterior(mes) { return mesDe(sumarDias(mes + '-01', -1)); }
function diasDelMes(mes) {
  const o = [];
  for (let f = mes + '-01'; mesDe(f) === mes; f = sumarDias(f, 1)) o.push(f);
  return o;
}
function mesSiguiente(mes) { return mesDe(sumarDias(mes + '-28', 4)); }
/* Los meses que muestra la preliquidación: el anterior, si dejó turnos, el que corre y el que viene. */
function mesesLiquidables(S) {
  const actual = mesDe(S.hoy), ant = mesAnterior(actual);
  return (S.jornadas.some(j => mesDe(j.f) === ant) ? [ant] : []).concat([actual, mesSiguiente(actual)]);
}
/* Minutos que suma el horario semanal de una asignación entre dos fechas, sin mirar vigencia ni ausencias. */
function minutosPatron(a, desde, hasta) {
  let n = 0;
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) if (a.dias.indexOf(dIso(f)) >= 0) n += a.tf - a.ti;
  return n;
}
/* Avance de una asignación en un mes: lo previsto contra lo cumplido.
   Lo previsto son sus turnos del mes: los que ya quedaron registrados y los que faltan según la asignación de hoy.
   Del mes que viene todavía no hay nada registrado: todo sale de la asignación.
   Un turno justificado (licencia, vacaciones, franco o aviso) no se espera: por hora sale de lo previsto y en lo fijo se da por cumplido.
   Importes. Por hora: minutos por valor hora, más el recargo de feriado. Fija: su monto mensual, en proporción si la asignación
   no cubre todo el mes, y lo cumplido avanza con las horas cumplidas. La hora extra no suma importe: figura aparte.
     turnos, prev   turnos y minutos que se esperan en el mes        prevHoy    minutos de los turnos ya cerrados
     cumplido       minutos que esos turnos dan por cumplidos        falta      lo que les faltó: prevHoy menos cumplido
     porVenir       los turnos que faltan del mes                    impMes, impHoy, impCumplido   lo mismo en pesos
     avance, esperado   impCumplido e impHoy sobre impMes */
function avanceAsig(S, a, mes) {
  const r = resumenAsig(S, a.id, mes), actual = mesDe(S.hoy), enCurso = mes === actual, c = colab(S, a.c);
  const v = {
    a: a, r: r, enCurso: enCurso, turnos: 0, cerrados: r.jornadas, justificados: 0,
    prog: 0, prev: 0, prevHoy: r.asignadas, cumplido: r.acreditados, falta: Math.max(0, r.asignadas - r.acreditados), justHoy: 0,
    fer: { feriado: 0, no_laborable: 0 }, ferHoy: { feriado: 0, no_laborable: 0 }, porVenir: [],
    parcial: false, impMes: 0, impHoy: 0, impCumplido: 0, avance: 0, esperado: 0
  };
  let primero = null, ultimo = null;
  const programar = (f, ti, tf, justif, cerrada) => {
    const min = tf - ti;
    if (!primero || f < primero) primero = f;
    if (!ultimo || f > ultimo) ultimo = f;
    v.prog += min;
    if (justif) { v.justificados++; if (cerrada) v.justHoy += min; return; }
    v.turnos++;
    v.prev += min;
    const m = minutosFeriado(S, { f: f }, ti, tf);
    v.fer.feriado += m.feriado; v.fer.no_laborable += m.no_laborable;
    if (cerrada) { v.ferHoy.feriado += m.feriado; v.ferHoy.no_laborable += m.no_laborable; }
  };
  for (const j of S.jornadas) if (j.a === a.id && mesDe(j.f) === mes) programar(j.f, j.ti, j.tf, !!j.justif, !!j.cerrada);
  /* Lo que falta del mes sale de la asignación como está hoy. */
  if (mes >= actual && !(c && c.activa === false)) {
    for (let f = enCurso ? sumarDias(S.hoy, 1) : mes + '-01'; mesDe(f) === mes; f = sumarDias(f, 1)) {
      if (!trabajaEl(a, f)) continue;
      const l = licenciaEl(S, a.c, f);
      programar(f, a.ti, a.tf, !!l, false);
      v.porVenir.push({ f: f, ti: a.ti, tf: a.tf, lic: l ? l.tipo : null });
    }
  }
  if (a.modalidad === 'hora') {
    v.impMes = Math.round(v.prev / 60 * a.valor) + recargoDe(S, a, v.fer);
    v.impHoy = Math.round(v.prevHoy / 60 * a.valor) + recargoDe(S, a, v.ferHoy);
    v.impCumplido = Math.round(v.cumplido / 60 * a.valor) + recargoDe(S, a, r.fer);
  } else if (v.prog) {
    /* El monto es del mes entero: si la asignación empezó o termina adentro del mes, le toca la parte de ese tramo. */
    const dias = diasDelMes(mes), completo = minutosPatron(a, dias[0], dias[dias.length - 1]);
    const tramo = minutosPatron(a, primero, ultimo) || v.prog;
    v.parcial = completo > 0 && tramo < completo;
    v.impMes = Math.round(a.valor * (v.parcial ? tramo / completo : 1));
    v.impHoy = Math.round(v.impMes * (v.prevHoy + v.justHoy) / v.prog);
    v.impCumplido = Math.round(v.impMes * (v.cumplido + v.justHoy) / v.prog);
  }
  v.avance = v.impMes ? v.impCumplido / v.impMes : 0;
  v.esperado = v.impMes ? v.impHoy / v.impMes : 0;
  return v;
}
/* Los desvíos de una asignación: lo que faltó, lo que se hizo de más y lo que espera revisión.
   Los minutos de menos dentro de la tolerancia no llegan acá: no se descuentan. */
function desviosDe(v) {
  const r = v.r, o = [];
  if (v.falta > 0) o.push({ tipo: 'falta', min: v.falta, grave: r.rojo > 0, inasistencias: r.inasistencias });
  if (r.extra > 0) o.push({ tipo: 'extra', min: r.extra });
  if (r.revision > 0) o.push({ tipo: 'revision', turnos: r.revision, min: r.enRevision, sinSalida: r.sinSalida });
  return o;
}
/* La preliquidación de un mes: una línea por asignación con turnos en el mes, agrupadas por persona, y el total del equipo. */
function preliquidacion(S, mes) {
  const cero = () => ({ lineas: 0, turnos: 0, cerrados: 0, prev: 0, prevHoy: 0, cumplido: 0, falta: 0, extra: 0, enRevision: 0, impMes: 0, impHoy: 0, impCumplido: 0, debajo: 0, conExtra: 0, aRevisar: 0, avance: 0, esperado: 0, antig: 0, pres: 0, adicionales: 0 });
  const o = { mes: mes, enCurso: mes === mesDe(S.hoy), futuro: mes > mesDe(S.hoy), personas: [], total: cero(), conConvenio: 0 };
  for (const c of S.colabs) {
    const p = { c: c, lineas: [], total: cero() };
    for (const a of asigsDe(S, c.id)) {
      const v = avanceAsig(S, a, mes);
      if (!v.prog) continue;
      v.desvios = desviosDe(v);
      p.lineas.push(v);
      for (const t of [p.total, o.total]) {
        t.lineas++;
        t.turnos += v.turnos; t.cerrados += v.cerrados; t.prev += v.prev; t.prevHoy += v.prevHoy; t.cumplido += v.cumplido;
        t.falta += v.falta; t.extra += v.r.extra; t.enRevision += v.r.enRevision;
        t.impMes += v.impMes; t.impHoy += v.impHoy; t.impCumplido += v.impCumplido;
        for (const d of v.desvios) { if (d.tipo === 'falta') t.debajo++; else if (d.tipo === 'extra') t.conExtra++; else t.aRevisar++; }
      }
    }
    if (!p.lineas.length) continue;
    p.total.avance = p.total.impMes ? p.total.impCumplido / p.total.impMes : 0;
    p.total.esperado = p.total.impMes ? p.total.impHoy / p.total.impMes : 0;
    /* Lo del convenio va aparte de las asignaciones: no cambia lo previsto ni el avance de cada una. */
    p.conv = convenioPersona(S, c, mes, p.total, o.futuro);
    if (p.conv) {
      o.conConvenio++;
      for (const t of [p.total, o.total]) { t.antig += p.conv.antig; t.pres += p.conv.presMonto; t.adicionales += p.conv.total; }
    }
    o.personas.push(p);
  }
  o.total.avance = o.total.impMes ? o.total.impCumplido / o.total.impMes : 0;
  o.total.esperado = o.total.impMes ? o.total.impHoy / o.total.impMes : 0;
  return o;
}

/* ---------- Sueldos: convenio, categorías, antigüedad y presentismo ---------- */

/* Lo del convenio que vale para toda la empresa. Vacío hasta que administración lo carga en la pestaña Sueldos.
     convenio, escalaDesde   nombre del convenio y desde cuándo rige la escala cargada
     antiguedad              porcentaje por cada año de antigüedad
     presMonto               monto del presentismo
     presFaltas, presTardes  con cuántas faltas sin justificar o llegadas tarde en el mes se pierde (vacío: no se pierde por eso) */
const SUELDOS_VACIOS = { convenio: '', escalaDesde: '', antiguedad: null, presMonto: null, presFaltas: null, presTardes: null };
function sueldosDe(S) { return Object.assign({}, SUELDOS_VACIOS, S.sueldos || {}); }
function categorias(S) { return S.categorias || []; }
function categoria(S, id) { return id ? categorias(S).find(x => x.id === id) || null : null; }
/* Pesos como se escriben acá: 1250000, 1.250.000 o $ 1.250.000, sin centavos. Devuelve null si no se entiende. */
function leerPesos(t) {
  let v = String(t == null ? '' : t).replace(/\$|\s/g, '');
  if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, '');
  if (!/^\d{1,10}$/.test(v)) return null;
  const n = Number(v);
  return n <= 1e9 ? n : null;
}
/* Un porcentaje como 1, 1,5 o 1.5, de 0 a 10. */
function leerPorcentaje(t) {
  const v = String(t == null ? '' : t).replace('%', '').trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(v)) return null;
  const n = Number(v);
  return n <= 10 ? n : null;
}
function ponerSueldo(S, campo, valor) {
  const v = String(valor == null ? '' : valor).trim(), s = sueldosDe(S);
  if (campo === 'convenio') {
    if (v.length > 80) return 'Escribí el nombre del convenio en menos de 80 letras.';
    s.convenio = v;
  } else if (campo === 'escalaDesde') {
    if (v && !esFecha(v)) return 'Elegí una fecha válida.';
    s.escalaDesde = v;
  } else if (campo === 'antiguedad') {
    const n = leerPorcentaje(v);
    if (v && n == null) return 'Usá un porcentaje entre 0 y 10.';
    s.antiguedad = v ? n : null;
  } else if (campo === 'presMonto') {
    const n = leerPesos(v);
    if (v && n == null) return 'Escribí el monto en pesos, sin centavos.';
    s.presMonto = v ? n : null;
  } else if (campo === 'presFaltas' || campo === 'presTardes') {
    const n = Number(v);
    if (v && !(/^\d{1,2}$/.test(v) && n >= 1 && n <= 31)) return 'Usá un número entre 1 y 31, o dejalo vacío.';
    s[campo] = v ? n : null;
  } else return '';
  S.sueldos = s;
  return '';
}
/* Revisa los datos de una categoría. Devuelve el error o la categoría lista para guardar. */
function datosCategoria(S, d, id) {
  const codigo = String(d.codigo == null ? '' : d.codigo).trim().toUpperCase(), nombre = String(d.nombre == null ? '' : d.nombre).trim();
  if (!nombre) return { error: 'Escribí el nombre de la categoría.' };
  if (nombre.length > 60 || codigo.length > 12) return { error: 'El código o el nombre de la categoría es demasiado largo.' };
  if (codigo && categorias(S).some(x => x.codigo === codigo && x.id !== id)) return { error: 'Ya hay una categoría con ese código.' };
  const pesos = t => (String(t == null ? '' : t).trim() === '' ? null : leerPesos(t));
  const basico = pesos(d.basico), noRem = pesos(d.noRem);
  if ((basico == null && String(d.basico == null ? '' : d.basico).trim()) || (noRem == null && String(d.noRem == null ? '' : d.noRem).trim())) return { error: 'Escribí los montos en pesos, sin centavos.' };
  return { cat: { codigo: codigo, nombre: nombre, basico: basico, noRem: noRem } };
}
function agregarCategoria(S, d) {
  const r = datosCategoria(S, d, null);
  if (r.error) return r.error;
  S.categorias = categorias(S).concat([Object.assign({ id: 'k' + (S.sig++) }, r.cat)]);
  return '';
}
function editarCategoria(S, id, campo, valor) {
  const k = categoria(S, id);
  if (!k || ['codigo', 'nombre', 'basico', 'noRem'].indexOf(campo) < 0) return 'No se encontró la categoría.';
  const r = datosCategoria(S, Object.assign({}, k, { [campo]: valor }), id);
  if (r.error) return r.error;
  Object.assign(k, r.cat);
  return '';
}
/* Quitar una categoría: deja de ofrecerse y quien la tenía queda sin categoría. */
function quitarCategoria(S, id) {
  S.categorias = categorias(S).filter(x => x.id !== id);
  for (const c of S.colabs) if (c.cat === id) c.cat = null;
}
function ponerCategoriaPersona(S, cId, catId) {
  const c = colab(S, cId);
  if (!c) return 'No se encontró la persona.';
  if (catId && !categoria(S, catId)) return 'Elegí una categoría de la lista.';
  c.cat = catId || null;
  return '';
}
function ponerIngreso(S, cId, f) {
  const c = colab(S, cId), v = String(f == null ? '' : f).trim();
  if (!c) return 'No se encontró la persona.';
  if (v && !esFecha(v)) return 'Elegí una fecha válida.';
  if (v > S.hoy) return 'La fecha de ingreso no puede ser posterior a hoy.';
  c.ingreso = v || null;
  return '';
}
/* Años cumplidos entre dos fechas. */
function aniosEntre(desde, hasta) {
  if (!desde || !hasta || hasta < desde) return 0;
  const a = fechaObj(desde), b = fechaObj(hasta);
  let n = b.getUTCFullYear() - a.getUTCFullYear();
  if (b.getUTCMonth() < a.getUTCMonth() || (b.getUTCMonth() === a.getUTCMonth() && b.getUTCDate() < a.getUTCDate())) n--;
  return Math.max(0, n);
}
/* Los días del mes con falta sin justificar y con llegada tarde de una persona. */
function diasFaltaYTarde(S, cId, mes) {
  const faltas = [], tardes = [];
  for (const j of S.jornadas) {
    if (j.c !== cId || mesDe(j.f) !== mes || j.justif) continue;
    const e = ev(S, j);
    if (e.inasistencia) { if (faltas.indexOf(j.f) < 0) faltas.push(j.f); }
    else if (llegoTarde(j, e, S.P) && tardes.indexOf(j.f) < 0) tardes.push(j.f);
  }
  return { faltas: faltas.sort(), tardes: tardes.sort() };
}
/* El presentismo de una persona en el mes: los días con falta sin justificar y con llegada tarde, y si con eso se pierde. */
function presentismoDe(S, cId, mes) {
  const s = sueldosDe(S), d = diasFaltaYTarde(S, cId, mes), faltas = d.faltas, tardes = d.tardes;
  const porFaltas = s.presFaltas != null && faltas.length >= s.presFaltas, porTardes = s.presTardes != null && tardes.length >= s.presTardes;
  return { regla: s.presMonto != null, monto: s.presMonto || 0, faltas: faltas, tardes: tardes, porFaltas: porFaltas, porTardes: porTardes, pierde: porFaltas || porTardes };
}
/* La regla del presentismo que le toca a una persona, sin el monto: solo si tiene categoría y el convenio tiene monto.
   En la versión real, la de quien ingresó la manda el servidor ya resuelta (S.presentismo). */
function reglaPresentismo(S, cId) {
  if (S.presentismo !== undefined && S.yo && S.yo.id === cId) return S.presentismo || null;
  const c = colab(S, cId), s = sueldosDe(S);
  return c && categoria(S, c.cat) && s.presMonto != null ? { faltas: s.presFaltas, tardes: s.presTardes } : null;
}
/* El mes de una persona, para su teléfono: las horas que cuentan (como en la preliquidación), los turnos cerrados, la hora
   extra verificada, lo que espera revisión, las ausencias justificadas, los días con falta y con llegada tarde y, si le
   toca, si conserva el presentismo. */
function mesPersona(S, cId, mes) {
  const r = resumenMes(S, cId, mes), d = diasFaltaYTarde(S, cId, mes), regla = reglaPresentismo(S, cId);
  const porFaltas = !!regla && regla.faltas != null && d.faltas.length >= regla.faltas, porTardes = !!regla && regla.tardes != null && d.tardes.length >= regla.tardes;
  return { horas: r.acreditados, turnos: r.jornadas, extra: r.extra, revision: r.revision, justificadas: r.justificada, faltas: d.faltas, tardes: d.tardes,
    regla: regla, porFaltas: porFaltas, porTardes: porTardes, pierde: porFaltas || porTardes };
}

/* ---------- Tablero del dueño, informe de cumplimiento y novedades para el estudio ---------- */

/* Personas que el contrato de una sede pide ahora, con las franjas de anoche que cruzan la medianoche. */
function pedidasAhora(S, sedeId) {
  const d = dIso(S.hoy), dA = dIso(sumarDias(S.hoy, -1));
  let n = 0;
  for (const x of S.franjas) {
    if (x.sede !== sedeId) continue;
    if (x.dias.indexOf(d) >= 0 && x.ti <= S.ahora && S.ahora < x.tf) n += x.dot;
    if (x.tf > 1440 && x.dias.indexOf(dA) >= 0 && S.ahora < x.tf - 1440) n += x.dot;
  }
  return n;
}
/* Cada sede hoy y en el mes: quién trabaja ahora contra lo que pide el contrato, las faltas, la hora extra y lo cumplido
   contra lo previsto de sus asignaciones (como en la preliquidación). */
function tableroSedes(S, mes) {
  const P = preliquidacion(S, mes), plata = {}, hoyJs = tramosDelDia(S);
  for (const p of P.personas) for (const v of p.lineas) {
    const t = plata[v.a.sede] || (plata[v.a.sede] = { impMes: 0, impHoy: 0, impCumplido: 0, cerrados: 0 });
    t.impMes += v.impMes; t.impHoy += v.impHoy; t.impCumplido += v.impCumplido; t.cerrados += v.cerrados;
  }
  return S.sedes.filter(s => s.activa !== false || plata[s.id] || hoyJs.some(j => j.sede === s.id)).map(s => {
    const js = hoyJs.filter(j => j.sede === s.id), r = resumen(S, j => j.sede === s.id, mes), m = plata[s.id] || { impMes: 0, impHoy: 0, impCumplido: 0, cerrados: 0 };
    const cob = cumplimientoSede(S, s.id, mes);
    return { sede: s, hoy: js, trabajando: js.filter(j => ev(S, j).estado === 'en_curso').length, sinIngresar: js.filter(j => ev(S, j).enVivo).length, pedidas: pedidasAhora(S, s.id),
      turnos: r.jornadas, faltas: r.inasistencias, justificadas: r.justificada, extra: r.extra, revision: r.revision,
      contratadas: cob.contratadas, cubiertas: cob.cubiertas,
      impMes: m.impMes, impHoy: m.impHoy, impCumplido: m.impCumplido, cerrados: m.cerrados,
      avance: m.impMes ? m.impCumplido / m.impMes : 0, esperado: m.impMes ? m.impHoy / m.impMes : 0 };
  }).sort((a, b) => a.sede.nombre.localeCompare(b.sede.nombre, 'es'));
}
/* Lo que el dueño tiene que ver primero: lo que pasa ahora y lo que espera a alguien. Cada alerta dice adónde ir. */
function alertasTablero(S) {
  const o = [], hoyJs = tramosDelDia(S);
  /* En la versión real, el servidor dice si sus procesos automáticos andan. */
  const sis = S.sistema;
  if (sis && sis.asegurado != null && sis.asegurado > 30) {
    const m = sis.asegurado;
    o.push({ nivel: 'falta', ir: null, texto: 'El proceso automático que arma los turnos de cada día no corre hace ' + (m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h' : 'más de un día') + '. Sin él nadie puede fichar: avisale a quien mantiene la plataforma.' });
  }
  if (sis && (sis.avisosError || sis.avisosDemorados || sis.avisosFalla)) o.push({ nivel: 'obs', ir: null, texto: 'Hay avisos al teléfono que no se pudieron mandar. Avisale a quien mantiene la plataforma.' });
  const enSedes = js => enLista(Array.from(new Set(js.map(j => sedeNombre(S, j.sede)))).sort((a, b) => a.localeCompare(b, 'es')));
  const sinIng = hoyJs.filter(j => ev(S, j).enVivo);
  if (sinIng.length) o.push({ nivel: 'falta', ir: 'supervisor', texto: (sinIng.length === 1 ? nombreCompleto(colab(S, sinIng[0].c)) + ' no llegó a su turno' : sinIng.length + ' personas no llegaron a su turno') + ' en ' + enSedes(sinIng) + '.' });
  const hs = huecos(S, 2).filter(h => h.fechas[0] === S.hoy);
  if (hs.length) {
    const sedes = Array.from(new Set(hs.map(h => sedeNombre(S, h.sede))));
    o.push({ nivel: 'obs', ir: 'cronograma', texto: 'Hoy el contrato pide más gente de la asignada en ' + enLista(sedes) + ': ' + enLista(hs.slice(0, 3).map(h => hm(h.ti) + ' a ' + hm(h.tf))) + (hs.length > 3 ? ' y ' + (hs.length - 3) + ' franjas más' : '') + '.' });
  }
  const marcas = (S.marcas || []).length;
  if (marcas) o.push({ nivel: 'obs', ir: 'supervisor', texto: (marcas === 1 ? 'Un fichaje espera' : marcas + ' fichajes esperan') + ' que supervisión lo revise: lejos de la sede o desde otro teléfono.' });
  const pend = pendientes(S).length;
  if (pend) o.push({ nivel: 'obs', ir: 'supervisor', texto: (pend === 1 ? 'Un turno con tiempo de más o sin salida espera' : pend + ' turnos con tiempo de más o sin salida esperan') + ' que supervisión lo resuelva. Hasta entonces no suman horas.' });
  const ped = pedidos(S).filter(p => p.estado === 'pendiente').length;
  if (ped) o.push({ nivel: 'info', ir: 'supervisor', texto: (ped === 1 ? 'Un pedido de días espera' : ped + ' pedidos de días esperan') + ' respuesta.' });
  const urg = S.novedades.filter(n => n.crit === 'alta' && n.estado !== 'resuelta').length;
  if (urg) o.push({ nivel: 'falta', ir: 'supervisor', texto: (urg === 1 ? 'Una novedad urgente sigue' : urg + ' novedades urgentes siguen') + ' sin resolver.' });
  const docs = documentosAlerta(S);
  if (docs.length) {
    const venc = docs.filter(x => x.vence < S.hoy).length, uno = docs[0], de = x => '«' + x.tipo + '» de ' + nombreCompleto(colab(S, x.c));
    o.push({ nivel: venc ? 'falta' : 'obs', ir: 'personas', texto: docs.length === 1
      ? (venc ? 'Venció el documento ' + de(uno) + ' el ' + fechaNumerica(uno.vence) : (uno.vence === S.hoy ? 'Hoy vence el documento ' : 'Vence el documento ') + de(uno) + (uno.vence === S.hoy ? '' : ' el ' + fechaNumerica(uno.vence))) + '.'
      : (venc ? (venc === 1 ? 'Un documento venció' : venc + ' documentos vencieron') + (docs.length > venc ? ' y ' + (docs.length - venc === 1 ? 'otro vence' : (docs.length - venc) + ' más vencen') + ' en los próximos 30 días' : '')
              : docs.length + ' documentos vencen en los próximos 30 días') + ': están en el legajo de cada persona.' });
  }
  const adv = advertencias(S, lunesDe(S.hoy)).length;
  if (adv) o.push({ nivel: 'info', ir: 'supervisor', texto: (adv === 1 ? 'Una persona tiene' : adv + ' personas tienen') + ' advertencia por demoras esta semana.' });
  return o;
}

/* Cumplimiento de una sede en un mes, para el informe a cada cliente: las horas que pide el contrato contra las cubiertas,
   día por día, cada ausencia y cómo se cubrió, y las novedades de la sede. Cubiertas: en cada momento, la gente que
   trabajó ahí (lo que cuenta para la liquidación, más la hora extra verificada), hasta lo que pide el contrato. Del mes en
   curso cuenta hasta ahora; del que viene, nada. Las ausencias van sin nombre ni motivo: el informe es para el cliente. */
function cumplimientoSede(S, sedeId, mes) {
  const base = mes + '-01', dias = diasDelMes(mes), actual = mesDe(S.hoy);
  const abs = (f, min) => diasEntre(base, f) * 1440 + min;
  const fin = mes < actual ? dias.length * 1440 : mes === actual ? abs(S.hoy, S.ahora) : 0;
  const pide = [], hubo = [];
  const recortar = (l, a, b, x) => { const i = Math.max(0, a), k = Math.min(fin, b); if (k > i) l.push(Object.assign({ a: i, b: k }, x || {})); };
  for (let f = sumarDias(base, -1); f <= dias[dias.length - 1]; f = sumarDias(f, 1)) {
    for (const x of S.franjas) if (x.sede === sedeId && x.dias.indexOf(dIso(f)) >= 0) recortar(pide, abs(f, x.ti), abs(f, x.tf), { dot: x.dot });
  }
  const ausencias = [];
  for (const j of S.jornadas) {
    if (j.sede !== sedeId || j.f < sumarDias(base, -1) || j.f > dias[dias.length - 1]) continue;
    const e = ev(S, j);
    if (j.justif || e.inasistencia) { if (mesDe(j.f) === mes) ausencias.push(j); continue; }
    if (j.entrada == null) continue;
    if (j.cerrada) {
      const ac = acreditado(j, e, S.P);
      recortar(hubo, abs(j.f, ac.desde), abs(j.f, ac.desde + ac.min));
      if (e.extra > 0) recortar(hubo, abs(j.f, j.tf), abs(j.f, j.tf + e.extra));
    } else recortar(hubo, abs(j.f, e.desde), abs(j.f, Math.min(relDe(S, j), j.tf)));
  }
  /* Recorre los tramos entre cortes: lo pedido y lo cubierto en cada uno. */
  const medir = (desde, hasta, alDia) => {
    const cortes = new Set([desde, hasta]);
    for (const x of pide.concat(hubo)) { if (x.a > desde && x.a < hasta) cortes.add(x.a); if (x.b > desde && x.b < hasta) cortes.add(x.b); }
    if (alDia) for (let k = Math.ceil(desde / 1440) * 1440; k < hasta; k += 1440) if (k > desde) cortes.add(k);
    const pts = Array.from(cortes).sort((a, b) => a - b), o = { pedidas: 0, cubiertas: 0, dias: {} };
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], len = b - a;
      const req = pide.reduce((n, x) => n + (x.a <= a && b <= x.b ? x.dot : 0), 0);
      if (!req) continue;
      const pres = hubo.reduce((n, x) => n + (x.a <= a && b <= x.b ? 1 : 0), 0);
      o.pedidas += req * len; o.cubiertas += Math.min(req, pres) * len;
      if (alDia) { const d = o.dias[Math.floor(a / 1440)] || (o.dias[Math.floor(a / 1440)] = { pedidas: 0, cubiertas: 0 }); d.pedidas += req * len; d.cubiertas += Math.min(req, pres) * len; }
    }
    return o;
  };
  const total = medir(0, fin, true);
  const porDia = dias.map((f, i) => ({ f: f, feriado: feriadoEl(S, f), pedidas: total.dias[i] ? total.dias[i].pedidas : 0, cubiertas: total.dias[i] ? total.dias[i].cubiertas : 0,
    ausencias: ausencias.filter(j => j.f === f).length, cuenta: i * 1440 < fin }));
  const aus = ausencias.sort(porInicio).map(j => {
    const a = Math.max(0, abs(j.f, j.ti)), b = Math.min(fin, abs(j.f, j.tf)), m = b > a ? medir(a, b, false) : { pedidas: 0, cubiertas: 0 };
    const falta = m.pedidas - m.cubiertas;
    const como = !m.pedidas ? 'El contrato no pide gente en ese horario.' : !falta ? 'Lo cubrió el resto del equipo.'
      : !m.cubiertas ? 'Quedó sin cubrir: ' + dur(falta) + '.' : 'Se cubrió en parte: quedaron ' + dur(falta) + ' sin cubrir.';
    return { f: j.f, ti: j.ti, tf: j.tf, pedidas: m.pedidas, sinCubrir: falta, como: como };
  });
  return { sede: sedeId, mes: mes, hasta: fin, enCurso: mes === actual, contratadas: total.pedidas, cubiertas: total.cubiertas, dias: porDia, ausencias: aus,
    novedades: S.novedades.filter(n => n.sede === sedeId && mesDe(n.f) === mes).sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : a.m - b.m)) };
}

/* Lo que el estudio contable necesita de cada persona en un mes: horas (como en la preliquidación, con las de feriado
   aparte), hora extra verificada, faltas y llegadas tarde en días, cada ausencia en días del mes y el presentismo. */
function novedadesEstudio(S, mes) {
  const dias = diasDelMes(mes), ini = dias[0], fin = dias[dias.length - 1];
  const out = [];
  for (const c of S.colabs) {
    const r = resumenMes(S, c.id, mes), d = diasFaltaYTarde(S, c.id, mes);
    const lics = S.licencias.filter(l => l.c === c.id && l.desde <= fin && ini <= l.hasta).sort((a, b) => (a.desde < b.desde ? -1 : 1))
      .map(l => ({ tipo: l.tipo, desde: l.desde, hasta: l.hasta, dias: diasCorridos(l.desde < ini ? ini : l.desde, l.hasta > fin ? fin : l.hasta) }));
    const avisos = S.jornadas.filter(j => j.c === c.id && mesDe(j.f) === mes && j.justif === 'aviso').map(j => j.f).filter((f, i, l) => l.indexOf(f) === i);
    if (!r.jornadas && !r.justificada && !lics.length) continue;
    const enDias = t => lics.filter(l => l.tipo === t).reduce((n, l) => n + l.dias, 0);
    const pres = categoria(S, c.cat) ? presentismoDe(S, c.id, mes) : null;
    const k = categoria(S, c.cat);
    out.push({ c: c, cat: k, anios: c.ingreso ? aniosEntre(c.ingreso, fin) : null, turnos: r.jornadas, horas: r.acreditados, feriado: r.fer.feriado, noLaborable: r.fer.no_laborable,
      extra: r.extra, revision: r.revision, faltas: d.faltas, tardes: d.tardes, vacaciones: enDias('vacaciones'), licencia: enDias('licencia'), franco: enDias('franco'),
      avisos: avisos, licencias: lics, presentismo: !pres || !pres.regla ? null : pres.pierde ? 'pierde' : 'corresponde', motivoPres: pres && pres.regla && pres.pierde ? (pres.porFaltas ? cuantos(pres.faltas.length, 'falta sin justificar', 'faltas sin justificar') : cuantos(pres.tardes.length, 'llegada tarde', 'llegadas tarde')) : '' });
  }
  return out.sort((a, b) => (a.c.apellido || '').localeCompare(b.c.apellido || '', 'es') || a.c.nombre.localeCompare(b.c.nombre, 'es'));
}
function cuantos(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }

/* ---------- Pedidos de días: vacaciones, franco, licencia o cambio de turno ---------- */

const TIPOS_PEDIDO = { vacaciones: 'Vacaciones', franco: 'Franco', licencia: 'Licencia', cambio: 'Cambio de turno' };
const ESTADOS_PEDIDO = { pendiente: 'Esperando respuesta', aprobado: 'Aprobado', rechazado: 'No aprobado', cancelado: 'Cancelado' };
function pedidos(S) { return S.pedidos || []; }
function fechasPedido(p) { return p.desde === p.hasta ? 'el ' + fechaLarga(p.desde) : 'del ' + fechaMedia(p.desde) + ' al ' + fechaMedia(p.hasta); }
/* La persona pide días. Vacaciones, franco y licencia, al aprobarse, quedan cargados como ausencia; un cambio de turno lo
   carga después administración en Asignaciones. Se puede pedir desde hace un mes (una licencia que ya pasó) hasta dentro
   de un año, de hasta 60 días. */
function pedirDias(S, cId, d) {
  const hasta = d.hasta || d.desde, texto = String(d.texto || '').trim();
  if (!TIPOS_PEDIDO[d.tipo]) return 'Elegí qué pedís.';
  if (!esFecha(d.desde) || !esFecha(hasta)) return 'Elegí las fechas.';
  if (hasta < d.desde) return 'El último día no puede ser anterior al primero.';
  if (d.desde < sumarDias(S.hoy, -30) || hasta > sumarDias(S.hoy, 365)) return 'Pedí fechas desde hace un mes hasta dentro de un año.';
  if (diasEntre(d.desde, hasta) > 60) return 'Un pedido puede ser de hasta 60 días.';
  if (d.tipo === 'cambio' && !texto) return 'Contá qué cambio necesitás.';
  if (texto.length > 280) return 'El detalle es demasiado largo.';
  if (pedidos(S).filter(p => p.c === cId && p.estado === 'pendiente').length >= 10) return 'Ya tenés 10 pedidos esperando respuesta.';
  S.pedidos = pedidos(S);
  S.pedidos.unshift({ id: 'p' + (S.sig++), c: cId, tipo: d.tipo, desde: d.desde, hasta: hasta, texto: texto, estado: 'pendiente', f: S.hoy, respuesta: '', quien: '' });
  return '';
}
function cancelarPedido(S, cId, id) {
  const p = pedidos(S).find(x => x.id === id);
  if (!p || p.c !== cId || p.estado !== 'pendiente') return 'Ese pedido ya no se puede cancelar.';
  p.estado = 'cancelado';
  return '';
}
/* Supervisión o administración responde. Nadie responde un pedido propio. */
function responderPedido(S, id, accion, respuesta, quien) {
  const p = pedidos(S).find(x => x.id === id);
  if (!p || p.estado !== 'pendiente') return 'Ese pedido ya fue respondido.';
  if (accion !== 'aprobar' && accion !== 'rechazar') return 'Elegí qué hacer con el pedido.';
  if (S.yo && S.yo.id === p.c) return 'Un pedido tuyo lo responde otra persona de supervisión o administración.';
  if (accion === 'aprobar' && p.tipo !== 'cambio') {
    const err = agregarLicencia(S, { colab: p.c, tipo: p.tipo, desde: p.desde, hasta: p.hasta });
    if (err) return err;
  }
  p.estado = accion === 'aprobar' ? 'aprobado' : 'rechazado';
  p.respuesta = String(respuesta || '').trim().slice(0, 200);
  p.quien = quien || '';
  return '';
}
/* ---------- Comunicados al equipo ---------- */

function comunicados(S) { return S.comunicados || []; }
/* Quiénes reciben un comunicado: cada persona activa con una asignación vigente, en la sede elegida o en cualquiera.
   Nunca quien lo manda. Quedan fijos al mandarlo. */
function destinatarios(S, sede, autor) {
  const ids = [];
  for (const a of S.asigs) {
    if (a.activa === false || (a.hasta && a.hasta < S.hoy) || (sede && a.sede !== sede)) continue;
    const c = colab(S, a.c);
    if (!c || c.activa === false || c.id === autor || ids.indexOf(c.id) >= 0) continue;
    ids.push(c.id);
  }
  return ids;
}
/* autor: la persona que lo manda (en la demo, nadie: lo manda «Supervisión»). */
function mandarComunicado(S, autor, d) {
  const texto = String(d.texto || '').trim(), sede = d.sede || '';
  if (!texto) return 'Escribí el comunicado.';
  if (texto.length > 500) return 'El comunicado puede tener hasta 500 letras.';
  if (sede && !S.sedes.some(s => s.id === sede && s.activa !== false)) return 'Elegí a quién va.';
  const destinos = destinatarios(S, sede, autor ? autor.id : '');
  if (!destinos.length) return sede ? 'Nadie tiene turnos en esa sede.' : 'Todavía no hay personas con turnos para recibirlo.';
  S.comunicados = comunicados(S);
  S.comunicados.unshift({ id: 'k' + (S.sig++), autor: autor ? autor.id : '', quien: autor ? nombreCompleto(autor) : 'Supervisión', rolAutor: autor ? autor.rol : 'supervisor',
    sede: sede, texto: texto, f: S.hoy, m: S.ahora, retirado: false, destinos: destinos, leidos: [] });
  return '';
}
function leerComunicado(S, cId, id) {
  const x = comunicados(S).find(k => k.id === id);
  if (!x || x.destinos.indexOf(cId) < 0) return 'Ese comunicado no es para vos.';
  if (x.leidos.indexOf(cId) < 0) x.leidos.push(cId);
  return '';
}
/* Retirar: deja de verse para quien no lo leyó. Lo retira quien lo mandó o administración. */
function retirarComunicado(S, id, yo) {
  const x = comunicados(S).find(k => k.id === id);
  if (!x || x.retirado) return 'Ese comunicado ya no está.';
  if (yo && x.autor !== yo.id && yo.rol !== 'admin') return 'Lo retira quien lo mandó o administración.';
  x.retirado = true;
  return '';
}
/* Los que le llegaron a una persona, del más nuevo al más viejo, y los que todavía no confirmó. */
function comunicadosPara(S, cId) { return comunicados(S).filter(x => !x.retirado && x.destinos.indexOf(cId) >= 0); }
function comunicadosSinLeer(S, cId) { return comunicadosPara(S, cId).filter(x => x.leidos.indexOf(cId) < 0); }
function faltanLeer(x) { return x.destinos.filter(id => x.leidos.indexOf(id) < 0); }
function paraQuien(S, x) { return x.sede ? sedeNombre(S, x.sede) || 'una sede que ya no figura' : 'todo el personal'; }

/* Lo que el convenio suma a una persona en el mes, además de sus asignaciones. Solo para quien tiene categoría.
   Antigüedad: el porcentaje por cada año cumplido al último día del mes, sobre lo cumplido de sus asignaciones (el mes que
   viene, sobre lo previsto): así respeta la jornada y la modalidad de cada uno. Presentismo: el monto, salvo que en el mes
   llegue a las faltas sin justificar o a las llegadas tarde que lo hacen perder. Lo no remunerativo todavía no se suma. */
function convenioPersona(S, c, mes, t, futuro) {
  const cat = categoria(S, c.cat);
  if (!cat) return null;
  const s = sueldosDe(S), fin = diasDelMes(mes).slice(-1)[0];
  const anios = c.ingreso && c.ingreso <= fin ? aniosEntre(c.ingreso, fin) : null;
  const base = futuro ? t.impMes : t.impCumplido;
  const antig = anios && s.antiguedad ? Math.round(base * s.antiguedad / 100 * anios) : 0;
  const pres = presentismoDe(S, c.id, mes);
  const presMonto = pres.regla && !pres.pierde ? pres.monto : 0;
  return { cat: cat, anios: anios, pct: s.antiguedad, base: base, antig: antig, pres: pres, presMonto: presMonto, total: antig + presMonto };
}

/* ---------- Topes de horas y avisos ---------- */

function avisar(S, texto) {
  S.avisos.unshift({ id: 'v' + (S.sig++), f: S.hoy, m: S.ahora, texto: texto });
  if (S.avisos.length > 20) S.avisos.length = 20;
}
function quitarAviso(S, id) { S.avisos = S.avisos.filter(x => x.id !== id); }
/* Tope del día para una persona: el de por hora si ese día tiene algún turno por hora, si no el de fijo. */
function topeDelDia(S, cId, f) {
  const hayHora = S.jornadas.some(j => j.c === cId && j.f === f && (asig(S, j.a) || {}).modalidad === 'hora');
  return hayHora ? S.P.topeHora : S.P.topeFijo;
}
function minutosDelDia(S, cId, f) {
  let n = 0;
  for (const j of S.jornadas) {
    if (j.c !== cId || j.f !== f || j.entrada == null) continue;
    const sal = j.rev ? j.salidaVal : (j.salida != null ? j.salida : j.tf);
    n += Math.max(0, sal - j.entrada);
  }
  return n;
}
/* Avisos de planificación de las próximas cuatro semanas: topes diarios y traslado entre sedes. */
function alertas(S) {
  const out = [];
  const sumar = (mapa, k, d) => { const l = (mapa[k] = mapa[k] || []); if (l.indexOf(d) < 0) l.push(d); };
  for (const c of S.colabs) {
    const porFijo = {}, porTotal = {}, porPar = {};
    for (let i = 0; i < 28; i++) {
      const f = sumarDias(S.hoy, i);
      if (licenciaEl(S, c.id, f)) continue;
      const d = dIso(f);
      const delDia = S.asigs.filter(a => a.c === c.id && trabajaEl(a, f)).sort((x, y) => x.ti - y.ti);
      if (!delDia.length) continue;
      const fijo = delDia.reduce((n, a) => n + (a.modalidad === 'fijo' ? a.tf - a.ti : 0), 0);
      const total = delDia.reduce((n, a) => n + (a.tf - a.ti), 0);
      if (fijo > S.P.topeFijo * 60) sumar(porFijo, fijo, d);
      if (delDia.some(a => a.modalidad === 'hora') && total > S.P.topeHora * 60) sumar(porTotal, total, d);
      for (let k = 1; k < delDia.length; k++) {
        const p = delDia[k - 1], q = delDia[k], gap = q.ti - p.tf;
        if (p.sede !== q.sede && gap < S.P.traslado) {
          const x = (porPar[p.id + '|' + q.id] = porPar[p.id + '|' + q.id] || { p: p, q: q, gap: gap, dias: [] });
          if (x.dias.indexOf(d) < 0) x.dias.push(d);
        }
      }
    }
    const n = nombreCompleto(c);
    for (const t of Object.keys(porFijo)) out.push({ tipo: 'tope', c: c.id, texto: n + ' suma ' + dur(Number(t)) + ' en asignaciones fijas ' + listaDias(porFijo[t]) + ', por encima del tope de ' + S.P.topeFijo + ' h.' });
    for (const t of Object.keys(porTotal)) out.push({ tipo: 'tope', c: c.id, texto: n + ' suma ' + dur(Number(t)) + ' ' + listaDias(porTotal[t]) + ', por encima del tope de ' + S.P.topeHora + ' h para quien trabaja por hora.' });
    for (const k of Object.keys(porPar)) {
      const x = porPar[k];
      out.push({ tipo: 'traslado', c: c.id, texto: n + ' tiene ' + dur(Math.max(0, x.gap)) + ' entre ' + sedeNombre(S, x.p.sede) + ' y ' + sedeNombre(S, x.q.sede) + ' ' + listaDias(x.dias) + ', menos que el mínimo de ' + S.P.traslado + ' min para trasladarse.' });
    }
  }
  return out;
}
/* Corre un cambio de asignaciones y le avisa al supervisor si aparece un exceso de tope nuevo. */
function conAvisoDeTope(S, cambio) {
  const antes = alertas(S).filter(x => x.tipo === 'tope').map(x => x.texto);
  const err = cambio();
  if (err) return err;
  for (const x of alertas(S)) if (x.tipo === 'tope' && antes.indexOf(x.texto) < 0) avisar(S, 'Asignación por encima del tope. ' + x.texto);
  return '';
}

/* ---------- Tramos y simulación del resto del equipo ---------- */

function nuevaJornada(S, a, f, guion) {
  return {
    id: 'j' + (S.sig++), a: a.id, c: a.c, f: f, sede: a.sede, ti: a.ti, tf: a.tf,
    entrada: null, salida: null, metodoIn: null, metodoOut: null, cerrada: false, conf: false,
    decl: null, rev: null, salidaVal: null, justif: null, descargo: null,
    guion: guion || null, manual: false, tocada: false
  };
}
function trabajaEl(a, f) { return a.activa && a.dias.indexOf(dIso(f)) >= 0 && vigente(a, f); }
function guionAleatorio(S, a) {
  const r = rnd(S), ti = a.ti, tf = a.tf;
  if (r < 0.70) return { in: ti + ent(S, -6, 4), out: tf + ent(S, 0, 8) };
  if (r < 0.78) return { in: ti + ent(S, 6, 14), out: tf + ent(S, 0, 6) };
  if (r < 0.82) return { in: ti + ent(S, 17, 40), out: tf + ent(S, 0, 6) };
  if (r < 0.89) return { in: ti + ent(S, -5, 3), out: tf + ent(S, 35, 120), decl: { tipo: 'extra', hora: null, texto: MOTIVOS_EXTRA[ent(S, 0, MOTIVOS_EXTRA.length - 1)] } };
  if (r < 0.93) return { in: ti + ent(S, -5, 3), out: null };
  if (r < 0.96) return { in: ti + ent(S, -5, 3), out: tf - ent(S, 10, 40) };
  return { in: null, out: null };
}
/* Hace avanzar a quienes no maneja el usuario según su guion, hasta la hora simulada. */
function tick(S) {
  const ayer = sumarDias(S.hoy, -1);
  for (const j of S.jornadas) {
    if ((j.f !== S.hoy && j.f !== ayer) || j.cerrada || j.manual || j.justif || !j.guion) continue;
    const g = j.guion, rel = relDe(S, j);
    if (j.entrada == null && g.in != null && rel >= g.in) { j.entrada = g.in; j.metodoIn = 'qr'; }
    if (j.entrada != null && j.salida == null && g.out != null && rel >= g.out) {
      j.salida = g.out; j.metodoOut = 'qr'; j.cerrada = true;
      if (g.out - j.tf > S.P.margen) j.decl = g.decl || null; else j.conf = true;
    }
  }
}
/* El teléfono de la demo maneja los tramos de una persona; los que no tocó vuelven a su guion al soltarla. */
function tomarControl(S, cId) { for (const j of tramosHoy(S, cId)) if (!j.cerrada) j.manual = true; }
function soltarControl(S, cId) { for (const j of tramosHoy(S, cId)) if (j.manual && !j.tocada) j.manual = false; }
function elegirColab(S, id) {
  if (S.ui.colab) soltarControl(S, S.ui.colab);
  S.ui.colab = id;
  tomarControl(S, id);
  tick(S);
}
function avanzarDia(S) {
  for (const j of S.jornadas) if (!j.cerrada && j.manual && !j.tocada) j.manual = false;
  S.ahora = 1439;
  tick(S);
  for (const j of S.jornadas) {
    if (j.cerrada) continue;
    if (j.f === S.hoy && j.tf > 1440) continue;
    j.cerrada = true;
    if (j.entrada != null && j.salida == null) j.metodoOut = 'auto';
  }
  S.hoy = sumarDias(S.hoy, 1);
  for (const a of S.asigs) if (trabajaEl(a, S.hoy)) S.jornadas.push(nuevaJornada(S, a, S.hoy, guionAleatorio(S, a)));
  aplicarLicenciasHoy(S);
  const c = colabSel(S);
  let inicio = 470;
  if (c) {
    const ts = tramosHoy(S, c.id).filter(j => !j.cerrada && !j.justif);
    const abierto = ts.find(j => j.entrada != null);
    if (abierto) inicio = abierto.tf - 1440 * diasEntre(abierto.f, S.hoy) - 10;
    else if (ts.length) inicio = ts[0].ti - 1440 * diasEntre(ts[0].f, S.hoy) - 10;
  }
  S.ahora = Math.min(1439, Math.max(0, inicio));
  if (c) tomarControl(S, c.id);
  tick(S);
}

/* ---------- Acciones del colaborador ---------- */

function marcarEntrada(S, jId, metodo) {
  const j = porId(S, jId);
  if (!j || !vivoHoy(S, j) || j.cerrada || j.entrada != null || j.justif) return null;
  j.entrada = relDe(S, j); j.metodoIn = metodo || 'qr'; j.manual = true; j.tocada = true;
  return j;
}
function cerrarJornada(S, jId, datos, metodo) {
  const j = porId(S, jId);
  if (!j || !vivoHoy(S, j) || j.cerrada || j.entrada == null) return null;
  j.salida = Math.max(relDe(S, j), j.entrada);
  j.metodoOut = metodo || 'qr'; j.cerrada = true; j.manual = true; j.tocada = true;
  j.conf = !!(datos && datos.conf);
  j.decl = (datos && datos.decl) || null;
  return j;
}
/* `hora` es la hora del día que declara el colaborador. */
function declararOlvido(S, jId, hora) {
  const j = porId(S, jId);
  if (!j) return 'No se encontró la jornada.';
  const h = aRel(j, hora);
  if (h == null) return 'Indicá a qué hora terminaste.';
  if (h <= j.entrada) return 'La salida tiene que ser posterior a tu entrada de las ' + hm(j.entrada) + '.';
  j.decl = { tipo: 'olvido', hora: h, texto: '' };
  return '';
}
function enviarDescargo(S, jId, texto) {
  const j = porId(S, jId);
  const t = String(texto || '').trim();
  if (!j) return 'No se encontró la jornada.';
  if (!t) return 'Escribí qué pasó antes de enviar.';
  j.descargo = t.slice(0, 280);
  return '';
}
/* La sede donde está o estuvo recién la persona: sirve de valor inicial para una novedad. */
function sedeActual(S, cId) {
  const ts = tramosHoy(S, cId).filter(j => !j.justif);
  const t = ts.find(j => !j.cerrada && j.entrada != null) || ultimoCerrado(S, cId) || ts[0];
  if (t) return t.sede;
  const a = asigsDe(S, cId)[0];
  return a ? a.sede : '';
}
function agregarNovedad(S, cId, d) {
  const t = String(d.texto || '').trim();
  if (!TIPOS_NOV[d.tipo]) return 'Elegí de qué se trata.';
  if (!CRITICIDAD[d.crit]) return 'Elegí la urgencia.';
  if (!t) return 'Contá qué pasó antes de enviar.';
  const sede = d.sede && S.sedes.some(s => s.id === d.sede) ? d.sede : sedeActual(S, cId);
  S.novedades.unshift({ id: 'n' + (S.sig++), c: cId, sede: sede, tipo: d.tipo, crit: d.crit, texto: t.slice(0, 400), foto: d.foto || '', f: S.hoy, m: S.ahora, estado: 'abierta' });
  return '';
}

/* ---------- Acciones del supervisor ---------- */

function anotar(S, tipo, jId, texto) {
  S.bitacora.unshift({ id: 'b' + (S.sig++), f: S.hoy, m: S.ahora, tipo: tipo, j: jId, texto: texto });
  if (S.bitacora.length > 40) S.bitacora.length = 40;
}
function quienDonde(S, j) { return nombreCompleto(colab(S, j.c)) + ', ' + fechaCorta(j.f) + ' en ' + sedeNombre(S, j.sede); }
function textoResolucion(S, j) {
  const quien = quienDonde(S, j) + ': ';
  if (j.rev === 'extra') return quien + 'hora extra verificada, ' + dur(j.salidaVal - j.tf);
  if (j.rev === 'olvido') return quien + 'olvido de salida, validada a las ' + hm(j.salidaVal);
  if (j.rev === 'ajuste') return quien + 'salida corregida a las ' + hm(j.salidaVal);
  return quien + 'se mantiene el registro';
}
/* `hora` es la hora del día que valida el supervisor. */
function resolver(S, jId, tipo, hora) {
  const j = porId(S, jId);
  if (!j) return 'No se encontró la jornada.';
  if (['extra', 'olvido', 'ajuste', 'ok'].indexOf(tipo) < 0) return 'Elegí qué pasó.';
  const h = tipo === 'ok' ? j.salida : aRel(j, hora);
  if (h == null) return 'Indicá la salida validada.';
  if (h <= j.entrada) return 'La salida tiene que ser posterior a la entrada de las ' + hm(j.entrada) + '.';
  if (tipo === 'extra' && h <= j.tf) return 'Para hora extra, la salida validada tiene que ser posterior a las ' + hm(j.tf) + '.';
  j.rev = tipo; j.salidaVal = h;
  anotar(S, 'rev', j.id, textoResolucion(S, j));
  return '';
}
function justificar(S, jId, motivo) {
  const j = porId(S, jId);
  if (!j || !MOTIVOS[motivo]) return 'Elegí un motivo.';
  j.justif = motivo;
  anotar(S, 'justif', j.id, quienDonde(S, j) + ': inasistencia justificada, ' + MOTIVOS[motivo].toLowerCase());
  return '';
}
function deshacer(S, bId) {
  const i = S.bitacora.findIndex(b => b.id === bId);
  if (i < 0) return;
  const b = S.bitacora[i], j = porId(S, b.j);
  if (j && b.tipo === 'rev') { j.rev = null; j.salidaVal = null; }
  if (j && b.tipo === 'justif') j.justif = null;
  if (j && b.manual && b.antes) Object.assign(j, b.antes);
  S.bitacora.splice(i, 1);
}
function fichajeAsistido(S, jId) {
  const j = porId(S, jId);
  if (!j || !vivoHoy(S, j) || j.cerrada || j.justif) return '';
  const quien = nombreCompleto(colab(S, j.c)) + ' en ' + sedeNombre(S, j.sede);
  j.manual = true; j.tocada = true;
  if (j.entrada == null) {
    j.entrada = relDe(S, j); j.metodoIn = 'supervisor';
    anotar(S, 'asistido', j.id, quien + ': entrada asistida a las ' + hm(j.entrada));
    return 'entrada';
  }
  j.salida = Math.max(relDe(S, j), j.entrada); j.metodoOut = 'supervisor'; j.cerrada = true;
  anotar(S, 'asistido', j.id, quien + ': salida asistida a las ' + hm(j.salida));
  return 'salida';
}
/* Carga manual de horas, para el turno en que la persona no pudo fichar. Supervisión completa lo que falta o corrige lo que
   cargó ella misma (o el cierre automático); nunca pisa una marca hecha por la persona. Devuelve qué se puede cargar, o null. */
const MOTIVOS_HORAS = { telefono: 'No le anduvo el teléfono', senal: 'No había señal ni internet', pantalla: 'No andaba la pantalla o el QR', olvido: 'Se olvidó de fichar', otro: 'Otro motivo' };
function horasEditables(S, j) {
  if (!j || j.justif || relDe(S, j) < j.ti) return null;
  const entrada = j.entrada == null || !esPropia(j.metodoIn), salida = j.salida == null || !esPropia(j.metodoOut);
  if (!entrada && !salida) return null;
  /* Sin entrada y con el turno abierto, la salida puede quedar para después: la persona sigue trabajando. */
  return { entrada: entrada, salida: salida, salidaOpcional: entrada && !j.cerrada };
}
/* La hora del día más cercana a `ref`: un turno de noche toma la salida del día siguiente y una entrada temprana, la del día. */
function cerca(m, ref) {
  let o = null;
  for (const x of [m - 1440, m, m + 1440]) if (o == null || Math.abs(x - ref) < Math.abs(o - ref)) o = x;
  return o;
}
/* `d.entrada` y `d.salida` son horas del día en minutos (null si no se cargan); `d.motivo`, una clave de MOTIVOS_HORAS. */
function cargarHoras(S, jId, d) {
  const j = porId(S, jId), ed = horasEditables(S, j);
  if (!ed) return 'Ese turno ya no admite carga manual.';
  if (!MOTIVOS_HORAS[d.motivo]) return 'Elegí el motivo.';
  const ya = relDe(S, j);
  let ent = j.entrada, sal = null;
  if (ed.entrada) {
    if (d.entrada == null) return 'Indicá la hora de entrada.';
    ent = cerca(d.entrada, j.ti);
    if (ent < j.ti - 180 || ent >= j.tf) return 'La entrada tiene que estar dentro del turno, de ' + hm(j.ti) + ' a ' + hm(j.tf) + ', o hasta 3 horas antes.';
    if (ent > ya) return 'La entrada no puede ser más tarde que ahora.';
    if (!ed.salida && ent >= j.salida) return 'La entrada tiene que ser anterior a la salida de las ' + hm(j.salida) + '.';
  }
  if (ed.salida) {
    if (d.salida == null) { if (!ed.salidaOpcional) return 'Indicá la hora de salida.'; }
    else {
      sal = cerca(d.salida, j.tf);
      if (sal <= ent) return 'La salida tiene que ser posterior a la entrada de las ' + hm(ent) + '.';
      if (sal > j.tf + 360) return 'La salida puede ser hasta 6 horas después del fin del turno, a las ' + hm(j.tf) + '.';
      if (sal > ya) return 'La salida no puede ser más tarde que ahora.';
    }
  }
  const antes = { entrada: j.entrada, salida: j.salida, metodoIn: j.metodoIn, metodoOut: j.metodoOut, cerrada: j.cerrada, conf: j.conf, decl: j.decl, rev: j.rev, salidaVal: j.salidaVal };
  if (ed.entrada) { j.entrada = ent; j.metodoIn = 'supervisor'; }
  if (sal != null) { j.salida = sal; j.metodoOut = 'supervisor'; j.cerrada = true; j.conf = false; j.decl = null; j.rev = null; j.salidaVal = null; }
  j.manual = true; j.tocada = true;
  const motivo = MOTIVOS_HORAS[d.motivo];
  anotar(S, 'asistido', j.id, quienDonde(S, j) + ': ' + textoHoras(ed.entrada ? ent : null, sal) + ' (' + motivo.charAt(0).toLowerCase() + motivo.slice(1) + ')');
  S.bitacora[0].manual = true;
  S.bitacora[0].antes = antes;
  return '';
}
function textoHoras(ent, sal) {
  if (ent != null && sal != null) return 'horas cargadas a mano, de ' + hm(ent) + ' a ' + hm(sal);
  return ent != null ? 'entrada cargada a mano, a las ' + hm(ent) : 'salida cargada a mano, a las ' + hm(sal);
}
function estadoNovedad(S, nId, estado) {
  const n = S.novedades.find(x => x.id === nId);
  if (n && ESTADOS_NOV[estado]) n.estado = estado;
}

/* ---------- Registro de cambios ---------- */

/* Lo que hizo cada cambio, en palabras. `x` es una línea del registro: un cambio de administración (fuente 'c', con
   `que` y `datos`) o una resolución de supervisión (fuente 'b', que ya trae su texto). Los nombres salen del estado:
   quien ya no figura se nombra como tal. */
const ROL_TEXTO = { colaborador: 'colaborador', supervisor: 'supervisión', admin: 'administración' };
const REGLA_TEXTO = { gracia: ['tolerancia de llegada', ' min'], rojo: ['rojo desde', ' min de demora'], margen: ['margen antes de la hora extra', ' min'],
  topeFijo: ['tope diario fijo', ' h'], topeHora: ['tope diario por hora', ' h'], traslado: ['traslado entre sedes', ' min'],
  recFeriado: ['recargo en feriado', ' %'], recNoLab: ['recargo en día no laborable', ' %'] };
function textoCambio(S, x) {
  if (x.fuente === 'b') return cap(x.texto || '');
  const d = x.datos || {}, o = [];
  const quien = id => { const c = colab(S, String(id)); return c ? nombreCompleto(c) : 'una persona que ya no figura'; };
  const sede = id => sedeNombre(S, String(id)) || 'una sede que ya no figura';
  const nuevo = id => !/^[0-9]+$/.test(String(id == null ? '' : id));
  const persona = p => (String((p.nombre || '') + ' ' + (p.apellido || '')).trim() || quien(p.id));
  const horario = a => hm(a.ti) + ' a ' + hm(a.tf) + ', ' + listaDias(a.dias || []);
  if (x.que === 'persona') {
    if (!d.id) return 'Dio de alta a ' + persona(d) + ' (' + (ROL_TEXTO[d.rol] || d.rol) + ')';
    if (d.activa === false) return 'Dio de baja a ' + persona(d);
    return 'Cambió los datos de ' + persona(d) + ' (' + (ROL_TEXTO[d.rol] || d.rol) + ')';
  }
  if (x.que === 'alta_masiva') {
    const n = (d.personas || []).length;
    return 'Dio de alta a ' + n + (n === 1 ? ' persona' : ' personas') + ' desde una planilla' + (d.asignaciones ? ', con ' + d.asignaciones + (d.asignaciones === 1 ? ' asignación' : ' asignaciones') : '') +
      (n && n <= 5 ? ': ' + enLista(d.personas.map(persona)) : '');
  }
  if (x.que === 'restablecer') return 'Restableció la clave de ' + quien(d.persona) + (d.provisoria ? ' con una clave provisoria' : ', que vuelve a la inicial');
  if (x.que === 'telefono') return (d.accion === 'aceptar' ? 'Aceptó el teléfono nuevo de ' : 'Liberó el teléfono de ') + quien(d.persona);
  if (x.que === 'clave_inicial') return 'Cambió la clave inicial';
  if (x.que === 'sede') {
    if (!d.id) return 'Agregó la sede ' + d.nombre;
    return (d.activa === false ? 'Dio de baja la sede ' : 'Cambió los datos de la sede ') + (d.nombre || sede(d.id));
  }
  if (x.que === 'sede_codigo') return 'Cambió el QR impreso de ' + sede(d.sede);
  if (x.que === 'pedido') {
    const que = { vacaciones: 'las vacaciones', franco: 'el franco', licencia: 'la licencia', cambio: 'el cambio de turno' }[d.tipo] || 'el pedido';
    return (d.accion === 'aprobar' ? 'Aprobó ' : 'No aprobó ') + que + ' de ' + quien(d.persona) + ' ' + fechasPedido(d);
  }
  if (x.que === 'comunicado') return 'Mandó un comunicado a ' + (d.sede ? sede(d.sede) : 'todo el personal') + ' (' + (d.personas === 1 ? 'una persona' : (d.personas || 0) + ' personas') + ')' + (d.texto ? ': «' + d.texto + (d.texto.length >= 80 ? '…' : '') + '»' : '');
  if (x.que === 'reemplazo' || x.que === 'reemplazo_cancelado') {
    const cuando = (d.f ? ' el ' + fechaNumerica(d.f) : '') + ' de ' + hm(d.ti) + ' a ' + hm(d.tf) + ' en ' + sede(d.sede);
    return x.que === 'reemplazo' ? quien(d.persona) + ' cubre a ' + quien(d.ausente) + cuando + (d.por ? ' (lo ofreció ' + quien(d.por) + ')' : '')
      : 'Canceló el reemplazo de ' + quien(d.persona) + ', que cubría a ' + quien(d.ausente) + cuando;
  }
  if (x.que === 'legajo') {
    const partes = (d.campos || []).map(k => CAMPOS_LEGAJO[k]).filter(Boolean);
    return (d.propio ? 'Actualizó su legajo' : 'Cambió el legajo de ' + quien(d.persona)) + (partes.length ? ': ' + enLista(partes) : '');
  }
  if (x.que === 'documento') {
    const doc = '«' + (d.tipo || 'documento') + '»';
    if (d.accion === 'quitado') return 'Quitó el documento ' + doc + ' del legajo de ' + quien(d.persona);
    return (d.accion === 'nuevo' ? 'Cargó el documento ' : 'Cambió el documento ') + doc + ' en el legajo de ' + quien(d.persona) +
      (d.vence ? ', vence el ' + fechaNumerica(d.vence) : ', sin vencimiento') + (d.fotos ? ' (con ' + (d.fotos === 1 ? 'foto' : d.fotos + ' fotos') + ')' : '');
  }
  if (x.que === 'comunicado_retirar') return 'Retiró el comunicado de ' + quien(d.autor) + ' a ' + (d.sede ? sede(d.sede) : 'todo el personal') + (d.texto ? ': «' + d.texto + (d.texto.length >= 80 ? '…' : '') + '»' : '');
  if (x.que === 'aplicar') {
    for (const a of d.asigs || []) {
      if (nuevo(a.id)) o.push('Asignó a ' + quien(a.c) + ' en ' + sede(a.sede) + ', de ' + horario(a) + (a.modalidad === 'hora' ? ', por hora' : ', fijo'));
      else o.push('Cambió la asignación de ' + quien(a.c) + ' en ' + sede(a.sede) + ': de ' + horario(a) + (a.activa === false ? ', inactiva' : ''));
    }
    const sedesFr = Array.from(new Set((d.franjas || []).map(f => f.sede)));
    for (const sd of sedesFr) o.push('Cambió el horario contratado de ' + sede(sd));
    if ((d.franjasQuitar || []).length) o.push('Quitó ' + (d.franjasQuitar.length === 1 ? 'una franja' : d.franjasQuitar.length + ' franjas') + ' del horario contratado');
    for (const l of d.licencias || []) o.push('Cargó ' + (TIPOS_LIC[l.tipo] || 'una ausencia').toLowerCase() + ' de ' + quien(l.c) + ' del ' + fechaMedia(l.desde) + ' al ' + fechaMedia(l.hasta));
    if ((d.licenciasQuitar || []).length) o.push('Quitó ' + (d.licenciasQuitar.length === 1 ? 'una ausencia' : d.licenciasQuitar.length + ' ausencias'));
    for (const f of d.feriados || []) o.push('Cargó el ' + (f.tipo === 'no_laborable' ? 'día no laborable' : 'feriado') + ' del ' + fechaMedia(f.f) + (f.nombre ? ': ' + f.nombre : ''));
    for (const f of d.feriadosQuitar || []) o.push('Quitó del calendario el ' + fechaMedia(f));
    if (d.P) o.push('Cambió las reglas: ' + Object.keys(d.P).filter(k => REGLA_TEXTO[k]).map(k => REGLA_TEXTO[k][0] + ', ' + d.P[k] + REGLA_TEXTO[k][1]).join('; '));
  }
  if (x.que === 'sueldos') {
    if (d.reglas && d.reglas.advertencia != null) o.push('Cambió la advertencia por demoras: ' + d.reglas.advertencia + (d.reglas.advertencia === 1 ? ' día' : ' días') + ' con llegada tarde en la semana');
    if (d.sueldos) o.push('Cambió los datos del convenio');
    for (const k of d.categorias || []) o.push((nuevo(k.id) ? 'Agregó la categoría ' : 'Cambió la categoría ') + [k.codigo, k.nombre].filter(Boolean).join(' '));
    if ((d.categoriasQuitar || []).length) o.push('Quitó ' + (d.categoriasQuitar.length === 1 ? 'una categoría' : d.categoriasQuitar.length + ' categorías'));
    for (const p of d.personasSueldo || []) o.push('Cambió la categoría o la fecha de ingreso de ' + quien(p.id));
  }
  return o.length ? o.join('. ') : 'Cambio en ' + String(x.que || 'la configuración').replace(/_/g, ' ');
}

/* ---------- Quién puede cubrir una falta (023) ----------
   Ante un turno de hoy sin entrada (una falta o una ausencia), supervisión ve quién está libre en ese horario, primero
   quienes conocen la sede y después quienes trabajan más cerca, y le ofrece el turno a una o a varias personas. La primera
   que acepta se lo queda: una asignación de un día, por hora, al valor de la hora del turno que cubre. */
const MIN_REEMPLAZO = 30;
const TEXTO_REEMPLAZO = { pendiente: 'Esperando respuesta', aceptado: 'Acepta: el turno es suyo', rechazado: 'No puede', cubierto: 'Lo cubrió otra persona',
  retirado: 'Retirado', cancelado: 'Cancelado', vencido: 'No respondió a tiempo' };
function geoSede(S, id) {
  const s = S.sedes.find(x => x.id === id);
  if (s && s.lat != null && s.lon != null) return [s.lat, s.lon];
  return (S.sedesGeo || {})[id] || null;
}
function distanciaM(a, b) {
  const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.pow(Math.sin(dLon / 2), 2);
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function kmTexto(m) { return m < 1000 ? Math.round(m / 100) * 100 + ' m' : String(Math.round(m / 100) / 10).replace('.', ',') + ' km'; }
/* Un turno de hoy sin entrada se puede cubrir mientras quede media hora o más. Si ya empezó, el reemplazo arranca en 45
   minutos, redondeado al cuarto de hora: es lo que tarda alguien en llegar. */
function ventanaReemplazo(S, j) {
  if (!j || j.entrada != null || (j.cerrada && !j.justif) || (j.f !== S.hoy && j.f !== sumarDias(S.hoy, -1))) return null;
  const ahora = relDe(S, j);
  let ti = j.ti;
  if (ahora + 30 > ti) ti = Math.ceil((ahora + 45) / 15) * 15;
  return ti + MIN_REEMPLAZO <= j.tf ? { ti: ti, tf: j.tf } : null;
}
/* Los turnos de una persona alrededor de un día, en minutos de ese día: los registrados y los que tocan según sus
   asignaciones. Una ausencia o una inasistencia no la ocupan. */
function turnosAlrededor(S, cId, f) {
  const o = [], vistos = {};
  for (const j of S.jornadas) {
    if (j.c !== cId) continue;
    const d = diasEntre(f, j.f);
    if (d < -1 || d > 1) continue;
    vistos[j.a + '|' + j.f] = true;
    if (j.justif || (j.cerrada && j.entrada == null)) continue;
    o.push({ sede: j.sede, ti: j.ti + 1440 * d, tf: Math.max(j.tf, j.salida != null ? j.salida : 0) + 1440 * d });
  }
  for (const a of S.asigs) {
    if (a.c !== cId) continue;
    for (const d of [-1, 0, 1]) {
      const g = sumarDias(f, d);
      if (!trabajaEl(a, g) || vistos[a.id + '|' + g] || licenciaEl(S, cId, g)) continue;
      o.push({ sede: a.sede, ti: a.ti + 1440 * d, tf: a.tf + 1440 * d });
    }
  }
  return o.sort((x, y) => x.ti - y.ti);
}
/* Quién puede cubrir ese horario: personal con asignaciones, sin ausencia ese día y sin otro turno que se cruce (con el
   tiempo de traslado entre sedes). Primero quien conoce la sede; después quien no pasa su tope y quien está más cerca. */
function candidatosReemplazo(S, j, ti, tf) {
  const tras = S.P.traslado != null ? S.P.traslado : 30, gj = geoSede(S, j.sede), o = [];
  for (const c of S.colabs) {
    if (c.id === j.c || c.activa === false) continue;
    const suyas = S.asigs.filter(a => a.c === c.id && a.activa !== false && !a.reemplaza && (!a.hasta || a.hasta >= j.f));
    if (!suyas.length || licenciaEl(S, c.id, j.f)) continue;
    const ts = turnosAlrededor(S, c.id, j.f);
    if (ts.some(x => { const m = x.sede === j.sede ? 0 : tras; return x.ti < tf + m && ti < x.tf + m; })) continue;
    const delDia = ts.filter(x => x.ti < 1440 && x.tf > 0);
    const minutos = delDia.reduce((s, x) => s + Math.min(x.tf, 1440) - Math.max(x.ti, 0), 0) + (tf - ti);
    const tope = 60 * (suyas.some(a => a.modalidad === 'hora') ? S.P.topeHora : S.P.topeFijo);
    const conoce = S.asigs.some(a => a.c === c.id && a.sede === j.sede) || S.jornadas.some(x => x.c === c.id && x.sede === j.sede && x.entrada != null);
    let ref = null, dt = Infinity;
    for (const x of delDia) { const d = x.tf <= ti ? ti - x.tf : x.ti >= tf ? x.ti - tf : 0; if (d < dt) { dt = d; ref = x; } }
    const principal = suyas.slice().sort((a, b) => b.dias.length - a.dias.length)[0];
    const desde = ref ? ref.sede : principal.sede, gd = geoSede(S, desde);
    o.push({ c: c, conoce: conoce, desde: desde, ref: ref, antes: !!ref && ref.tf <= ti, metros: gj && gd ? distanciaM(gd, gj) : null, minutos: minutos, tope: tope, pasaTope: minutos > tope });
  }
  const lejos = x => (x.metros == null ? 1e12 : x.metros);
  return o.sort((a, b) => (b.conoce - a.conoce) || (a.pasaTope - b.pasaTope) || (lejos(a) - lejos(b)) || (a.minutos - b.minutos) || nombreCompleto(a.c).localeCompare(nombreCompleto(b.c), 'es'));
}
/* Por qué aparece cada persona: dónde está ese día, a qué distancia y si el turno la pasa de su tope. */
function motivoReemplazo(S, x, j) {
  const o = [], aca = x.desde === j.sede, lugar = aca ? 'esta sede' : sedeNombre(S, x.desde), lejos = !aca && x.metros != null ? ', a ' + kmTexto(x.metros) : '';
  if (x.ref) o.push((x.antes ? (x.ref.tf <= relDe(S, j) ? 'Hoy trabajó en ' : 'Hoy está en ') + lugar + ' hasta las ' + hm(x.ref.tf) : 'Hoy entra en ' + lugar + ' a las ' + hm(x.ref.ti)) + lejos + '.');
  else o.push(aca ? 'Hoy no trabaja. Es de esta sede.' : 'Hoy no trabaja. Su sede es ' + lugar + lejos + '.');
  if (x.conoce && !aca) o.push('Ya trabajó en esta sede.');
  if (x.pasaTope) o.push('Con este turno suma ' + dur(x.minutos) + ' hoy: pasa su tope de ' + dur(x.tope) + '.');
  return o.filter(Boolean).join(' ');
}
function reemplazosDe(S, jId) { return (S.reemplazos || []).filter(x => x.j === jId); }
function estadoReemplazo(S, x) {
  if (x.estado !== 'pendiente') return x.estado;
  const j = porId(S, x.j), f = x.f || (j ? j.f : S.hoy);
  return S.ahora + 1440 * diasEntre(f, S.hoy) >= x.ti ? 'vencido' : 'pendiente';
}
function cubiertoPor(S, jId) { return reemplazosDe(S, jId).find(x => x.estado === 'aceptado') || null; }
/* Lo que vale una hora del turno que se cubre: por hora, su valor; fijo, el mes repartido en las horas de su horario. */
function valorReemplazo(S, a, f) {
  if (!a) return 0;
  if (a.modalidad === 'hora') return a.valor;
  const dias = diasDelMes(mesDe(f)).filter(g => a.dias.indexOf(dIso(g)) >= 0).length;
  return dias ? Math.max(1, Math.round(a.valor * 60 / (dias * (a.tf - a.ti)))) : a.valor;
}
/* El horario de un reemplazo: dentro del turno, desde ahora y de media hora o más. */
function errorHorarioReemplazo(S, j, ti, tf) {
  if (ti == null || tf == null || isNaN(ti) || isNaN(tf)) return 'Revisá el horario.';
  if (ti < j.ti || ti >= j.tf || tf > j.tf) return 'El horario tiene que estar dentro del turno, de ' + hm(j.ti) + ' a ' + hm(j.tf) + '.';
  if (tf <= ti) return 'Revisá el horario: la hora de fin va después de la de inicio.';
  if (ti < relDe(S, j)) return 'Elegí una hora de inicio que todavía no pasó.';
  if (tf - ti < MIN_REEMPLAZO) return 'El reemplazo tiene que ser de media hora o más.';
  return '';
}
function ofrecerReemplazo(S, jId, cId, ti, tf) {
  const j = porId(S, jId);
  if (!ventanaReemplazo(S, j)) return 'Ese turno ya no se puede cubrir.';
  const cub = cubiertoPor(S, jId);
  if (cub) return 'Ese turno ya lo cubre ' + nombreCompleto(colab(S, cub.c)) + '.';
  const eh = errorHorarioReemplazo(S, j, ti, tf);
  if (eh) return eh;
  if (reemplazosDe(S, jId).some(x => x.c === cId && estadoReemplazo(S, x) === 'pendiente')) return 'Ya se lo ofreciste: espera su respuesta.';
  if (!candidatosReemplazo(S, j, ti, tf).some(x => x.c.id === cId)) return 'Esa persona no está libre en ese horario.';
  (S.reemplazos = S.reemplazos || []).push({ id: 'r' + (S.sig++), j: jId, c: cId, f: j.f, ti: ti, tf: tf, sede: j.sede, por: S.yo ? S.yo.id : '', estado: 'pendiente', m: S.ahora });
  return '';
}
function responderReemplazo(S, id, acepta) {
  const x = (S.reemplazos || []).find(y => y.id === id);
  if (!x) return 'No encontramos esa propuesta.';
  const e = estadoReemplazo(S, x);
  if (e === 'cubierto' || (e === 'pendiente' && cubiertoPor(S, x.j))) return 'Ya lo cubrió otra persona. Gracias igual.';
  if (e === 'retirado' || e === 'cancelado') return 'Supervisión ya no necesita que lo cubras.';
  if (e === 'vencido') return 'Esa propuesta ya venció.';
  if (e !== 'pendiente') return 'Ya respondiste esta propuesta.';
  if (!acepta) { x.estado = 'rechazado'; return ''; }
  const j = porId(S, x.j);
  if (!j || !candidatosReemplazo(S, j, x.ti, x.tf).some(y => y.c.id === x.c)) return 'Ya tenés otro turno en ese horario.';
  const d = x.ti >= 1440 ? 1 : 0, f = sumarDias(j.f, d);
  const a = { id: 'a' + (S.sig++), c: x.c, sede: j.sede, dias: [dIso(f)], ti: x.ti - 1440 * d, tf: x.tf - 1440 * d, modalidad: 'hora',
    valor: valorReemplazo(S, asig(S, j.a), j.f), activa: true, desde: f, hasta: f, reemplaza: j.id };
  S.asigs.push(a);
  // Si arranca mañana, su turno lo arma el día que llega, como todos.
  if (f <= S.hoy) S.jornadas.push(nuevaJornada(S, a, f, null));
  x.estado = 'aceptado';
  x.a = a.id;
  for (const y of S.reemplazos) if (y !== x && y.j === x.j && y.estado === 'pendiente') y.estado = 'cubierto';
  return '';
}
/* Retirar una propuesta que espera respuesta, o cancelar un reemplazo aceptado que todavía no empezó. */
function retirarReemplazo(S, id) {
  const x = (S.reemplazos || []).find(y => y.id === id);
  if (!x) return 'No encontramos esa propuesta.';
  const e = estadoReemplazo(S, x);
  if (e === 'pendiente') { x.estado = 'retirado'; return ''; }
  if (e !== 'aceptado') return 'Esa propuesta ya no está esperando respuesta.';
  const a = asig(S, x.a), j = a ? S.jornadas.find(y => y.a === a.id) : null;
  if (j && (j.entrada != null || j.cerrada)) return 'El reemplazo ya empezó: no se puede cancelar.';
  if (a) a.activa = false;
  if (j) S.jornadas.splice(S.jornadas.indexOf(j), 1);
  x.estado = 'cancelado';
  return '';
}

/* ---------- Legajo de cada persona (022) ----------
   CUIL, contacto de emergencia, talles y documentos con vencimiento. Nada de salud hasta la consulta legal. */
const CAMPOS_LEGAJO = { cuil: 'CUIL', emergencia: 'contacto de emergencia', talles: 'talles' };
const TIPOS_DOCUMENTO = ['DNI', 'Certificado de antecedentes', 'Carnet de conducir', 'Seguro de accidentes personales', 'Curso o capacitación', 'Contrato'];
const AVISO_DOCUMENTO = 30;
function fechaNumerica(iso) { const k = String(iso || '').split('-'); return k.length === 3 ? k[2] + '/' + k[1] + '/' + k[0] : ''; }
function cuilLimpio(t) { return String(t == null ? '' : t).replace(/[\s.\-]/g, ''); }
function cuilTexto(t) { const c = cuilLimpio(t); return c.length === 11 ? c.slice(0, 2) + '-' + c.slice(2, 10) + '-' + c.slice(10) : c; }
/* El CUIL de una persona: 11 números, empieza con 20, 23, 24, 25, 26 o 27, y el último es el dígito verificador. */
function errorCuil(t) {
  const c = cuilLimpio(t);
  if (!c) return '';
  if (!/^[0-9]{11}$/.test(c)) return 'El CUIL tiene 11 números.';
  if (!/^2[034567]/.test(c)) return 'Revisá el CUIL: el de una persona empieza con 20, 23, 24, 25, 26 o 27.';
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let s = 0;
  for (let i = 0; i < 10; i++) s += Number(c[i]) * pesos[i];
  const r = 11 - s % 11, dv = r === 11 ? 0 : r;
  if (dv === 10 || dv !== Number(c[10])) return 'Revisá el CUIL: el último número no coincide con los demás.';
  return '';
}
function cuilConDni(cuil, dni) { const c = cuilLimpio(cuil); return c.length !== 11 || !dni || c.slice(2, 10) === String(dni).padStart(8, '0'); }
const recortar = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
/* Lo que se puede guardar de un legajo. Devuelve el error, o el aviso si el CUIL no tiene el DNI adentro (no frena). */
function revisarLegajo(d, dni) {
  const em = d.emergencia || {}, ta = d.talles || {};
  const nombre = recortar(em.nombre), tel = recortar(em.telefono), vinculo = recortar(em.vinculo);
  const o = { error: '', aviso: '' };
  if (d.cuil != null) o.error = errorCuil(d.cuil);
  if (!o.error && nombre.length > 60) o.error = 'El nombre del contacto de emergencia es muy largo.';
  if (!o.error && tel && (!/^[0-9 +()\-]{6,20}$/.test(tel) || tel.replace(/[^0-9]/g, '').length < 6)) o.error = 'Revisá el teléfono de emergencia: solo números, con la característica.';
  if (!o.error && !!nombre !== !!tel) o.error = 'Completá el nombre y el teléfono del contacto de emergencia.';
  if (!o.error && vinculo.length > 30) o.error = 'El vínculo es muy largo: por ejemplo, «madre» o «pareja».';
  if (!o.error && ['superior', 'inferior', 'calzado'].some(k => recortar(ta[k]).length > 10)) o.error = 'Cada talle va corto: por ejemplo, M, 42 o 38.';
  if (!o.error && d.cuil != null && cuilLimpio(d.cuil) && !cuilConDni(d.cuil, dni)) o.aviso = 'Ojo: el CUIL no tiene adentro el DNI ' + dni + '. Revisá que sea el de esta persona.';
  return o;
}
function revisarDocumento(d) {
  const tipo = recortar(d.tipo);
  if (!tipo) return 'Escribí qué documento es.';
  if (tipo.length > 60) return 'El nombre del documento es muy largo.';
  if (d.vence && !/^\d{4}-\d{2}-\d{2}$/.test(d.vence)) return 'Revisá la fecha de vencimiento.';
  if (!d.vence && !d.noVence) return 'Poné la fecha de vencimiento, o marcá que no vence.';
  if (recortar(d.nota).length > 140) return 'La nota va corta: hasta 140 letras.';
  return '';
}
/* vencido, por-vencer (dentro de los 30 días, el día que vence incluido), vigente o sin-vencimiento. */
function estadoDocumento(doc, hoy) {
  if (!doc || !doc.vence) return 'sin-vencimiento';
  if (doc.vence < hoy) return 'vencido';
  return diasEntre(hoy, doc.vence) <= AVISO_DOCUMENTO ? 'por-vencer' : 'vigente';
}
function textoVence(doc, hoy) {
  const e = estadoDocumento(doc, hoy);
  if (e === 'sin-vencimiento') return 'Sin vencimiento';
  if (e === 'vencido') return 'Venció el ' + fechaNumerica(doc.vence);
  if (doc.vence === hoy) return 'Vence hoy';
  return (e === 'por-vencer' ? 'Vence el ' : 'Vigente hasta el ') + fechaNumerica(doc.vence);
}
function legajoDe(S, c) { return (S.legajos || []).find(l => l.c === c) || null; }
function documentosDe(S, c) { return (S.documentos || []).filter(x => x.c === c).sort((a, b) => (a.vence || '9999') < (b.vence || '9999') ? -1 : (a.vence || '9999') > (b.vence || '9999') ? 1 : a.tipo.localeCompare(b.tipo, 'es')); }
/* Los documentos vencidos o que vencen en los próximos 30 días, de las personas activas. */
function documentosAlerta(S) {
  return (S.documentos || []).filter(x => { const c = colab(S, x.c); return c && c.activa !== false && /vencido|por-vencer/.test(estadoDocumento(x, S.hoy)); })
    .sort((a, b) => (a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : 0));
}

/* ---------- Alta de varias personas desde una planilla ---------- */

/* Columnas que se reconocen en la planilla, por su título (sin importar mayúsculas ni acentos). */
const COLUMNAS_ALTA = [
  ['dni', 'DNI', ['dni', 'documento', 'nro de documento', 'numero de documento', 'n° de documento']],
  ['nombre', 'Nombre', ['nombre', 'nombres']],
  ['apellido', 'Apellido', ['apellido', 'apellidos']],
  ['rol', 'Rol', ['rol', 'puesto']],
  ['sede', 'Sede', ['sede', 'lugar']],
  ['dias', 'Días', ['dias', 'dias de trabajo']],
  ['entrada', 'Entrada', ['entrada', 'hora de entrada', 'desde las', 'inicio']],
  ['salida', 'Salida', ['salida', 'hora de salida', 'hasta las', 'fin']],
  ['modalidad', 'Modalidad', ['modalidad', 'pago', 'forma de pago']],
  ['valor', 'Valor', ['valor', 'monto', 'valor hora', 'importe']],
  ['desde', 'Desde', ['desde', 'vigencia desde', 'desde el dia', 'empieza']],
  ['categoria', 'Categoría', ['categoria']],
  ['ingreso', 'Ingreso', ['ingreso', 'fecha de ingreso']]
];
function sinAcentos(t) { return String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
const DIA_TEXTO = { l: 1, lu: 1, lun: 1, lunes: 1, m: 2, ma: 2, mar: 2, martes: 2, x: 3, mi: 3, mie: 3, miercoles: 3, j: 4, ju: 4, jue: 4, jueves: 4,
  v: 5, vi: 5, vie: 5, viernes: 5, s: 6, sa: 6, sab: 6, sabado: 6, sabados: 6, d: 7, do: 7, dom: 7, domingo: 7, domingos: 7 };
/* Días escritos como se escriben: «lunes a viernes», «lun-vie», «L M X J V», «sábados y domingos», «todos». */
function leerDias(t) {
  let s = sinAcentos(t).replace(/\./g, '').replace(/^(los|las|de)\s+/, '');
  if (!s) return null;
  if (/^todos( los dias)?$|^lunes a domingo$/.test(s)) return SEMANA.slice();
  const dias = [];
  for (let parte of s.replace(/\s+y\s+/g, ',').replace(/[;\/+]/g, ',').split(',')) {
    parte = parte.trim();
    if (!parte) continue;
    const r = /^([a-z]+)\s*(?:-|\sa\s|\sal\s)\s*([a-z]+)$/.exec(parte);
    if (r) {
      const a = DIA_TEXTO[r[1]], b = DIA_TEXTO[r[2]];
      if (!a || !b) return null;
      for (let d = a; ; d = d % 7 + 1) { if (dias.indexOf(d) < 0) dias.push(d); if (d === b) break; }
      continue;
    }
    for (const w of parte.split(' ')) { const d = DIA_TEXTO[w]; if (!d) return null; if (dias.indexOf(d) < 0) dias.push(d); }
  }
  return dias.length ? dias.sort((x, y) => x - y) : null;
}
/* Una hora como la deja Excel (fracción del día, o fecha y hora) o como se escribe: 7, 7:30, 07.30, 7 h. */
function leerHora(v) {
  if (typeof v === 'number') {
    if (!isFinite(v) || v < 0) return null;
    if (v >= 20000) return Math.round((v - Math.floor(v)) * 1440) % 1440;
    if (v < 1) return Math.round(v * 1440) % 1440;
    if (v > 24) return null;
    const h = Math.floor(v), mi = Math.round((v - h) * 100);
    return mi > 59 || (h === 24 && mi) ? null : (h * 60 + mi) % 1440;
  }
  const m = /^(\d{1,2})(?:[:.,](\d{2}))?$/.exec(sinAcentos(v).replace(/\s*(h|hs|hrs|horas)$/, ''));
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2] || 0);
  return h > 24 || mi > 59 || (h === 24 && mi) ? null : (h * 60 + mi) % 1440;
}
/* Una fecha como la deja Excel (número de serie) o escrita como 31/12/2026 o 2026-12-31. */
function leerFecha(v) {
  if (typeof v === 'number') return v >= 20000 && v < 80000 ? isoDe(new Date(Math.round((Math.floor(v) - 25569) * 86400000))) : null;
  const s = String(v == null ? '' : v).trim();
  if (esFecha(s)) return s;
  const m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4}|\d{2})$/.exec(s);
  if (!m) return null;
  const iso = (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) + '-' + pad(Number(m[2])) + '-' + pad(Number(m[1]));
  return esFecha(iso) ? iso : null;
}
function leerRol(v) {
  const s = sinAcentos(v);
  if (!s || /^(colaborador|colaboradora|personal|operario|operaria|limpieza)$/.test(s)) return 'colaborador';
  if (/^(supervisor|supervisora|supervision)$/.test(s)) return 'supervisor';
  if (/^(admin|administrador|administradora|administracion)$/.test(s)) return 'admin';
  return null;
}
function leerModalidad(v) {
  const s = sinAcentos(v);
  if (/^(fijo|fija|mensual|sueldo|sueldo fijo)$/.test(s)) return 'fijo';
  if (/^(hora|horas|por hora|x hora|por horas)$/.test(s)) return 'hora';
  return null;
}
/* Revisa las filas de una planilla de alta (la primera con algo escrito son los títulos) sin cargar nada. Cada fila es una
   persona; una persona que trabaja en dos sedes va en dos filas con el mismo DNI. Las asignaciones pasan por las mismas
   reglas que al cargarlas a mano, sobre una copia del estado. Devuelve las filas con sus errores, lo que hay que mandar
   al servidor (personas, asigs y avisos de tope) y las columnas obligatorias que faltan. */
function revisarAlta(S, filas) {
  const o = { filas: [], personas: [], asigs: [], avisos: [], errores: 0, faltan: [], vacia: false };
  const texto = v => String(v == null ? '' : v).trim();
  const i0 = (filas || []).findIndex(f => f && f.some(v => texto(v) !== ''));
  if (i0 < 0) { o.vacia = true; return o; }
  const cols = {};
  filas[i0].forEach((v, k) => {
    const t = sinAcentos(v);
    for (const c of COLUMNAS_ALTA) if (cols[c[0]] == null && c[2].indexOf(t) >= 0) cols[c[0]] = k;
  });
  for (const c of ['dni', 'nombre']) if (cols[c] == null) o.faltan.push(COLUMNAS_ALTA.find(x => x[0] === c)[1]);
  if (o.faltan.length) return o;
  const X = JSON.parse(JSON.stringify({ hoy: S.hoy, ahora: S.ahora, sig: S.sig || 1, P: S.P, ref: S.ref, colabs: S.colabs, asigs: S.asigs, sedes: S.sedes,
    licencias: S.licencias || [], avisos: [], categorias: S.categorias || [], jornadas: [] }));
  const porDni = {}, topesAntes = alertas(X).filter(x => x.tipo === 'tope').map(x => x.texto);
  for (let i = i0 + 1; i < filas.length; i++) {
    const f = filas[i] || [], val = c => (cols[c] == null ? '' : f[cols[c]]);
    if (!COLUMNAS_ALTA.some(c => cols[c[0]] != null && texto(val(c[0])) !== '')) continue;
    const r = { n: i + 1, errores: [], dni: texto(val('dni')).replace(/[.\s-]/g, ''), nombre: texto(val('nombre')), apellido: texto(val('apellido')), rol: leerRol(val('rol')), asig: null, cat: null, ingreso: null };
    if (typeof val('dni') === 'number') r.dni = String(Math.round(val('dni')));
    if (!/^[0-9]{6,9}$/.test(r.dni)) r.errores.push('DNI: escribilo solo con números, sin puntos');
    const ya = S.colabs.find(c => c.dni && c.dni === r.dni);
    if (ya) r.errores.push('Ya está cargado ese DNI, con ' + nombreCompleto(ya));
    let p = porDni[r.dni];
    if (p && !ya) {
      if ((r.nombre && sinAcentos(r.nombre) !== sinAcentos(p.nombre)) || (r.apellido && sinAcentos(r.apellido) !== sinAcentos(p.apellido))) r.errores.push('El mismo DNI figura con otro nombre en la fila ' + p.n);
      r.nombre = p.nombre; r.apellido = p.apellido; r.rol = p.rol;
    } else if (!ya) {
      if (!r.nombre) r.errores.push('Falta el nombre');
      if (r.nombre.length > 30 || r.apellido.length > 40) r.errores.push('El nombre es demasiado largo');
      if (!r.rol) r.errores.push('Rol: escribí colaborador, supervisión o administración');
      if (texto(val('categoria'))) {
        const k = categorias(X).find(x => sinAcentos(x.codigo) === sinAcentos(val('categoria')) || sinAcentos(x.nombre) === sinAcentos(val('categoria')));
        if (k) r.cat = k.id; else r.errores.push('No hay una categoría «' + texto(val('categoria')) + '» en Sueldos');
      }
      if (texto(val('ingreso'))) { r.ingreso = leerFecha(val('ingreso')); if (!r.ingreso) r.errores.push('Ingreso: escribí la fecha como 31/12/2024'); }
    }
    const conHorario = r.conHorario = ['sede', 'dias', 'entrada', 'salida', 'modalidad', 'valor', 'desde'].some(c => texto(val(c)) !== '');
    if (conHorario) {
      const sd = X.sedes.find(x => x.activa !== false && sinAcentos(x.nombre) === sinAcentos(val('sede')));
      const dias = leerDias(val('dias')), ti = leerHora(val('entrada')), tf = leerHora(val('salida')), mod = leerModalidad(val('modalidad'));
      const desde = texto(val('desde')) ? leerFecha(val('desde')) : null;
      if (!sd) r.errores.push(texto(val('sede')) ? 'No hay una sede «' + texto(val('sede')) + '»' : 'Falta la sede');
      if (!dias) r.errores.push(texto(val('dias')) ? 'Días: escribilos como «lunes a viernes» o «lun, mié, vie»' : 'Faltan los días');
      if (ti == null) r.errores.push('Entrada: escribí la hora como 07:00');
      if (tf == null) r.errores.push('Salida: escribí la hora como 15:00');
      if (ti != null && tf != null && ti === tf) r.errores.push('La entrada y la salida no pueden ser iguales');
      if (!mod) r.errores.push('Modalidad: escribí fijo o por hora');
      if (texto(val('desde')) && !desde) r.errores.push('Desde: escribí la fecha como 31/12/2026');
      if (!r.errores.length) {
        const cId = 'nuevo-' + r.dni;
        if (!colab(X, cId)) X.colabs.push({ id: cId, nombre: r.nombre, apellido: r.apellido, rol: r.rol, activa: true, dni: r.dni, cat: p ? p.cat : r.cat });
        let valor = typeof val('valor') === 'number' ? Math.round(val('valor')) : leerPesos(val('valor'));
        if (!texto(val('valor'))) valor = valorSugerido(X, mod, null, cId);
        r.asig = { c: cId, sede: sd.id, dias: dias, ti: ti, tf: finRel(ti, tf), modalidad: mod, valor: valor, activa: true, desde: desde, hasta: null };
        if (!(valor > 0)) r.errores.push(texto(val('valor')) ? 'Valor: escribí el monto en pesos, sin centavos' : 'Falta el valor');
        else {
          const err = validarAsig(X, r.asig, null);
          if (err) r.errores.push(err); else X.asigs.push(Object.assign({ id: 'n' + i }, r.asig));
        }
      }
    }
    if (!p && !ya && !r.errores.length) porDni[r.dni] = p = { n: r.n, nombre: r.nombre, apellido: r.apellido, rol: r.rol, cat: r.cat, ingreso: r.ingreso };
    else if (!p && !ya && !porDni[r.dni]) porDni[r.dni] = { n: r.n, nombre: r.nombre, apellido: r.apellido, rol: r.rol, cat: r.cat, ingreso: r.ingreso, mal: true };
    o.filas.push(r);
    if (r.errores.length) o.errores++;
  }
  for (const dni of Object.keys(porDni)) {
    const p = porDni[dni];
    if (!p.mal) o.personas.push({ dni: dni, nombre: p.nombre, apellido: p.apellido, rol: p.rol, cat: p.cat || null, ingreso: p.ingreso || null });
  }
  for (const r of o.filas) if (r.asig && !r.errores.length) o.asigs.push({ dni: r.dni, sede: r.asig.sede, dias: r.asig.dias, ti: r.asig.ti, tf: r.asig.tf, modalidad: r.asig.modalidad, valor: r.asig.valor, desde: r.asig.desde });
  /* Como al cargar una asignación a mano: supervisión recibe un aviso por cada tope diario que se pasa. */
  o.avisos = alertas(X).filter(x => x.tipo === 'tope' && topesAntes.indexOf(x.texto) < 0).map(x => 'Asignación por encima del tope. ' + x.texto);
  return o;
}

/* ---------- Acciones de administración ---------- */

function partirNombre(t) { const p = String(t).trim().split(/\s+/); return { nombre: p.shift() || '', apellido: p.join(' ') }; }
function editarNombre(S, cId, valor) {
  const c = colab(S, cId), n = partirNombre(valor);
  if (!c) return 'No se encontró el colaborador.';
  if (!n.nombre) return 'El nombre no puede quedar vacío.';
  c.nombre = n.nombre.slice(0, 30); c.apellido = n.apellido.slice(0, 40);
  return '';
}
/* Valor que se propone para una modalidad: el de referencia o, si no hay, el de la última asignación cargada con esa modalidad. */
function valorSugerido(S, modalidad, salvoId, cId) {
  /* Para una asignación fija de alguien con categoría, el básico de su categoría. */
  const c = cId ? colab(S, cId) : null, k = c ? categoria(S, c.cat) : null;
  if (modalidad === 'fijo' && k && k.basico > 0) return k.basico;
  if (S.ref && S.ref[modalidad] > 0) return S.ref[modalidad];
  let v = 0;
  for (const a of S.asigs) if (a.modalidad === modalidad && a.id !== salvoId && a.valor > 0) v = a.valor;
  return v;
}
/* ¿Se pisan dos turnos semanales? Tiene en cuenta los que cruzan la medianoche. */
function sePisan(x, y) {
  for (const d of x.dias) for (const e of y.dias) for (const k of [-1, 0, 1]) {
    if (((e - d - k) % 7 + 7) % 7 !== 0) continue;
    if (x.ti < y.tf + 1440 * k && y.ti + 1440 * k < x.tf) return true;
  }
  return false;
}
/* Reglas de una asignación: una sola por sede para cada persona y sin superposición de horarios. */
function validarAsig(S, cand, ignorarId) {
  if (!S.sedes.some(s => s.id === cand.sede)) return 'Elegí una sede de la lista.';
  if (cand.ti == null || cand.tf == null) return 'Completá el horario del turno.';
  if (cand.tf <= cand.ti || cand.tf - cand.ti > 1440) return 'Revisá el horario del turno.';
  if (!cand.dias || !cand.dias.length) return 'Elegí al menos un día de trabajo.';
  if (cand.modalidad !== 'fijo' && cand.modalidad !== 'hora') return 'Elegí fijo o por hora.';
  if (!(cand.valor > 0)) return 'El valor tiene que ser mayor que cero.';
  if (cand.desde && cand.hasta && cand.hasta < cand.desde) return 'La vigencia tiene que terminar después de empezar.';
  for (const o of S.asigs) {
    if (o.id === ignorarId || o.c !== cand.c || !seCruzan(o, cand)) continue;
    if (o.sede === cand.sede && !o.reemplaza && !cand.reemplaza) return 'Ya tiene una asignación en ' + sedeNombre(S, o.sede) + '. En la misma sede, el tiempo de más se registra como hora extra.';
    if (!o.activa || !cand.activa) continue;
    if (sePisan(cand, o)) return 'Se superpone con su turno de ' + hm(o.ti) + ' a ' + hm(o.tf) + ' en ' + sedeNombre(S, o.sede) + '.';
  }
  return '';
}
function editarAsig(S, id, campo, valor, dia) {
  const a = asig(S, id);
  if (!a) return 'No se encontró la asignación.';
  const cand = { c: a.c, sede: a.sede, dias: a.dias.slice(), ti: a.ti, tf: a.tf, modalidad: a.modalidad, valor: a.valor, activa: a.activa, desde: a.desde || null, hasta: a.hasta || null, reemplaza: a.reemplaza || null };
  if (campo === 'sede') cand.sede = valor;
  else if (campo === 'ti' || campo === 'tf') {
    const m = aMin(valor);
    if (m == null) return 'Escribí una hora válida.';
    if (campo === 'ti') { cand.ti = m; cand.tf = finRel(m, a.tf % 1440); } else cand.tf = finRel(a.ti, m);
  }
  else if (campo === 'modalidad') { if (valor !== a.modalidad) { cand.modalidad = valor; cand.valor = valorSugerido(S, valor, id) || cand.valor; } }
  else if (campo === 'valor') cand.valor = Math.round(Number(valor));
  else if (campo === 'activa') cand.activa = !!valor;
  else if (campo === 'dia') {
    const d = Number(dia), i = cand.dias.indexOf(d);
    if (valor && i < 0) cand.dias.push(d);
    if (!valor && i >= 0) cand.dias.splice(i, 1);
    cand.dias.sort((x, y) => x - y);
  }
  return conAvisoDeTope(S, () => {
    const err = validarAsig(S, cand, id);
    if (!err) Object.assign(a, cand);
    return err;
  });
}
function agregarAsig(S, d) {
  let c = null, nuevo = null;
  if (d.colab === 'nuevo') {
    nuevo = partirNombre(d.nombre || '');
    if (!nuevo.nombre) return 'Escribí el nombre del colaborador.';
  } else {
    c = colab(S, d.colab);
    if (!c) return 'Elegí un colaborador.';
  }
  const desde = d.desde ? String(d.desde) : null, hasta = d.hasta ? String(d.hasta) : null;
  if ((desde && !esFecha(desde)) || (hasta && !esFecha(hasta))) return 'Revisá las fechas de vigencia.';
  const ti = aMin(d.ti), fin = aMin(d.tf);
  const cand = { c: c ? c.id : '', sede: d.sede, dias: diasValidos(d.dias), ti: ti, tf: ti == null || fin == null ? null : finRel(ti, fin), modalidad: d.modalidad, valor: Math.round(Number(d.valor)), activa: true, desde: desde, hasta: hasta };
  return conAvisoDeTope(S, () => {
    const err = validarAsig(S, cand, null);
    if (err) return err;
    if (nuevo) {
      c = { id: 'c' + (S.sig++), nombre: nuevo.nombre.slice(0, 30), apellido: nuevo.apellido.slice(0, 40) };
      S.colabs.push(c);
      cand.c = c.id;
    }
    const a = Object.assign({ id: 'a' + (S.sig++) }, cand);
    S.asigs.push(a);
    if (trabajaEl(a, S.hoy)) {
      const j = nuevaJornada(S, a, S.hoy, guionAleatorio(S, a));
      if (S.ui.colab === c.id) j.manual = true;
      S.jornadas.push(j);
      aplicarLicenciasHoy(S);
      tick(S);
    }
    return '';
  });
}
function ponerParam(S, k, v) {
  const lim = { gracia: [0, 180], rojo: [0, 180], margen: [0, 180], topeFijo: [1, 24], topeHora: [1, 24], traslado: [0, 180], recFeriado: [0, 300], recNoLab: [0, 300], advertencia: [1, 7] };
  if (!lim[k]) return '';
  const n = Math.round(Number(v));
  if (v === '' || !(n >= lim[k][0] && n <= lim[k][1])) return 'Usá un número entre ' + lim[k][0] + ' y ' + lim[k][1] + '.';
  const P = Object.assign({}, S.P);
  P[k] = n;
  if (P.rojo < P.gracia) return 'La demora que pasa a rojo no puede ser menor que la gracia de llegada.';
  const antes = S.P[k];
  S.P = P;
  if ((k === 'topeFijo' || k === 'topeHora') && antes !== n) {
    const ids = [];
    for (const x of alertas(S)) if (x.tipo === 'tope' && ids.indexOf(x.c) < 0) ids.push(x.c);
    const quienes = ids.map(id => nombreCompleto(colab(S, id)));
    avisar(S, 'Administración cambió el tope diario de ' + (k === 'topeFijo' ? 'las asignaciones fijas' : 'quienes trabajan por hora') + ' de ' + antes + ' a ' + n + ' h.' +
      (quienes.length ? ' Con las asignaciones actuales ' + (quienes.length === 1 ? 'queda' : 'quedan') + ' por encima: ' + enLista(quienes) + '.' : ''));
  }
  return '';
}

/* ---------- Licencias y vacaciones ---------- */

function licenciaEl(S, cId, f) { return S.licencias.find(l => l.c === cId && l.desde <= f && f <= l.hasta) || null; }
/* Lo que hace el servidor con los turnos que terminaron (dem.asegurar): sin entrada, se cierran al terminar el turno; con
   entrada y sin salida, seis horas después. La versión real lo usa para armar el día en el teléfono cuando no hay señal. */
function cerrarVencidas(S) {
  for (const j of S.jornadas) {
    if (j.cerrada || j.justif) continue;
    const ahora = relDe(S, j);
    if (j.entrada == null && ahora >= j.tf) j.cerrada = true;
    else if (j.entrada != null && j.salida == null && ahora >= j.tf + 360) { j.cerrada = true; j.metodoOut = 'auto'; }
  }
}
/* Quien tiene una ausencia cargada para hoy y todavía no empezó su turno queda justificado y no ficha. */
function aplicarLicenciasHoy(S) {
  for (const j of S.jornadas) {
    if (j.f !== S.hoy || j.cerrada || j.entrada != null || j.justif) continue;
    const l = licenciaEl(S, j.c, S.hoy);
    if (l) { j.justif = l.tipo; j.lic = l.id; j.cerrada = true; }
  }
}
function agregarLicencia(S, d) {
  const c = colab(S, d.colab);
  if (!c) return 'Elegí un colaborador.';
  if (!TIPOS_LIC[d.tipo]) return 'Elegí el tipo de ausencia.';
  if (!esFecha(d.desde) || !esFecha(d.hasta)) return 'Completá las dos fechas.';
  if (d.hasta < d.desde) return 'El último día no puede ser anterior al primero.';
  if (S.licencias.some(l => l.c === c.id && l.desde <= d.hasta && d.desde <= l.hasta)) return 'Ya tiene una ausencia cargada en esas fechas.';
  S.licencias.push({ id: 'l' + (S.sig++), c: c.id, tipo: d.tipo, desde: d.desde, hasta: d.hasta });
  aplicarLicenciasHoy(S);
  return '';
}
function quitarLicencia(S, id) {
  const i = S.licencias.findIndex(l => l.id === id);
  if (i < 0) return;
  S.licencias.splice(i, 1);
  for (const j of S.jornadas) if (j.f === S.hoy && j.lic === id) { j.justif = null; j.lic = null; j.cerrada = false; }
  tick(S);
}
function proximaLicencia(S, cId) {
  let m = null;
  for (const l of S.licencias) if (l.c === cId && l.hasta >= S.hoy && (!m || l.desde < m.desde)) m = l;
  return m;
}

/* ---------- Horario contratado por sede y cobertura ---------- */

function validarFranja(S, fr) {
  if (!S.sedes.some(s => s.id === fr.sede)) return 'Elegí una sede.';
  if (fr.ti == null || fr.tf == null) return 'Completá el horario contratado.';
  if (fr.tf <= fr.ti || fr.tf - fr.ti > 1440) return 'Revisá el horario contratado.';
  if (!fr.dias || !fr.dias.length) return 'Elegí al menos un día.';
  if (!(fr.dot >= 1 && fr.dot <= 30)) return 'La dotación tiene que ser de 1 a 30 personas.';
  return '';
}
function agregarFranja(S, d) {
  const ti = aMin(d.ti), fin = aMin(d.tf);
  const fr = { sede: d.sede, dias: diasValidos(d.dias), ti: ti, tf: ti == null || fin == null ? null : finRel(ti, fin), dot: Math.round(Number(d.dot)) };
  const err = validarFranja(S, fr);
  if (err) return err;
  fr.id = 'f' + (S.sig++);
  S.franjas.push(fr);
  return '';
}
function editarFranja(S, id, campo, valor, dia) {
  const fr = S.franjas.find(x => x.id === id);
  if (!fr) return 'No se encontró la franja.';
  const cand = { sede: fr.sede, dias: fr.dias.slice(), ti: fr.ti, tf: fr.tf, dot: fr.dot };
  if (campo === 'ti' || campo === 'tf') {
    const m = aMin(valor);
    if (m == null) return 'Escribí una hora válida.';
    if (campo === 'ti') { cand.ti = m; cand.tf = finRel(m, fr.tf % 1440); } else cand.tf = finRel(fr.ti, m);
  }
  else if (campo === 'dot') cand.dot = Math.round(Number(valor));
  else if (campo === 'dia') {
    const d = Number(dia), i = cand.dias.indexOf(d);
    if (valor && i < 0) cand.dias.push(d);
    if (!valor && i >= 0) cand.dias.splice(i, 1);
    cand.dias.sort((x, y) => x - y);
  }
  const err = validarFranja(S, cand);
  if (err) return err;
  Object.assign(fr, cand);
  return '';
}
function quitarFranja(S, id) { S.franjas = S.franjas.filter(x => x.id !== id); }

/* Para una sede y una fecha, de 00:00 a 24:00: qué pide el contrato, quién está asignado y en qué tramos falta gente.
   Incluye la parte de madrugada de los turnos y franjas que empezaron el día anterior. */
function coberturaDia(S, sedeId, f) {
  const ayer = sumarDias(f, -1), d = dIso(f), dA = dIso(ayer);
  const o = { f: f, feriado: feriadoEl(S, f), franjas: [], personas: [], segmentos: [], falta: false };
  for (const x of S.franjas) {
    if (x.sede !== sedeId) continue;
    if (x.dias.indexOf(d) >= 0) o.franjas.push({ x: x, ti: x.ti, tf: Math.min(x.tf, 1440), dot: x.dot });
    if (x.tf > 1440 && x.dias.indexOf(dA) >= 0) o.franjas.push({ x: x, ti: 0, tf: x.tf - 1440, dot: x.dot, viene: true });
  }
  for (const a of S.asigs) {
    if (a.sede !== sedeId) continue;
    if (trabajaEl(a, f)) o.personas.push({ a: a, c: colab(S, a.c), ti: a.ti, tf: Math.min(a.tf, 1440), lic: licenciaEl(S, a.c, f) });
    if (a.tf > 1440 && trabajaEl(a, ayer)) o.personas.push({ a: a, c: colab(S, a.c), ti: 0, tf: a.tf - 1440, lic: licenciaEl(S, a.c, ayer), viene: true });
  }
  o.franjas.sort((x, y) => x.ti - y.ti);
  o.personas.sort((x, y) => x.ti - y.ti || (x.a.id < y.a.id ? -1 : 1));
  const cortes = {};
  for (const x of o.franjas) { cortes[x.ti] = 1; cortes[x.tf] = 1; }
  for (const p of o.personas) { cortes[p.ti] = 1; cortes[p.tf] = 1; }
  const pts = Object.keys(cortes).map(Number).sort((a, b) => a - b);
  for (let i = 0; i + 1 < pts.length; i++) {
    const ini = pts[i], fin = pts[i + 1];
    const req = o.franjas.reduce((n, x) => n + (x.ti <= ini && fin <= x.tf ? x.dot : 0), 0);
    if (!req) continue;
    const pres = o.personas.filter(p => !p.lic && p.ti <= ini && fin <= p.tf).length;
    const ult = o.segmentos[o.segmentos.length - 1];
    if (ult && ult.tf === ini && ult.req === req && ult.pres === pres) ult.tf = fin;
    else o.segmentos.push({ ti: ini, tf: fin, req: req, pres: pres, falta: Math.max(0, req - pres) });
  }
  o.falta = o.segmentos.some(g => g.falta > 0);
  return o;
}
function causaHueco(o, g) {
  const aus = o.personas.filter(p => p.lic && p.ti < g.tf && g.ti < p.tf);
  if (aus.length) return aus.map(p => nombreCompleto(p.c) + ' ' + LIC_FRASE[p.lic.tipo]).join(' y ');
  return 'sin asignación';
}
/* Franjas contratadas sin cubrir desde hoy, agrupadas cuando se repiten. Un hueco de noche se cuenta entero,
   desde el día en que empieza, aunque cruce la medianoche. */
function huecos(S, dias) {
  const piezas = [];
  for (const s of S.sedes) {
    let cola = null;
    for (let i = 0; i < dias; i++) {
      const f = sumarDias(S.hoy, i), o = coberturaDia(S, s.id, f), hs = [];
      for (const g of o.segmentos) {
        if (!g.falta) continue;
        const causa = causaHueco(o, g), u = hs[hs.length - 1];
        if (u && u.tf === g.ti && u.falta === g.falta && u.causa === causa) u.tf = g.tf;
        else hs.push({ ti: g.ti, tf: g.tf, falta: g.falta, causa: causa });
      }
      let nueva = null;
      for (const h of hs) {
        if (h.ti === 0 && h.tf < 1440 && cola && cola.falta === h.falta && cola.causa === h.causa) { cola.tf = 1440 + h.tf; continue; }
        const p = { sede: s.id, f: f, ti: h.ti, tf: h.tf, falta: h.falta, causa: h.causa };
        piezas.push(p);
        if (h.tf === 1440 && h.ti > 0) nueva = p;
      }
      cola = nueva;
    }
  }
  const grupos = {}, orden = [];
  for (const p of piezas) {
    const k = [p.sede, p.ti, p.tf, p.falta, p.causa].join('|');
    if (!grupos[k]) { grupos[k] = { sede: p.sede, ti: p.ti, tf: p.tf, falta: p.falta, causa: p.causa, fechas: [] }; orden.push(k); }
    grupos[k].fechas.push(p.f);
  }
  return orden.map(k => grupos[k]).sort((a, b) => (a.fechas[0] < b.fechas[0] ? -1 : a.fechas[0] > b.fechas[0] ? 1 : 0));
}

/* ---------- Datos de ejemplo ---------- */

const CURADO = {
  a1: {
    '2026-11-02': [477, 842], '2026-11-03': [479, 845], '2026-11-04': [481, 840], '2026-11-05': [476, 843], '2026-11-06': [480, 841],
    '2026-11-09': [478, 844], '2026-11-10': [491, 842], '2026-11-11': [479, 840], '2026-11-12': [482, 846], '2026-11-13': [480, 843],
    '2026-11-16': [477, 841], '2026-11-17': [483, 840], '2026-11-18': 'licencia', '2026-11-19': [480, 845], '2026-11-20': 'ausente',
    '2026-11-23': [479, 841],
    '2026-11-24': [480, 1000, { pendiente: true, decl: { tipo: 'extra', hora: null, texto: 'Me quedé a terminar la limpieza profunda del salón.' } }],
    '2026-11-25': [489, 840],
    '2026-11-26': [480, 910, { rev: 'extra' }]
  },
  a2: {
    '2026-11-12': [445, 783],
    '2026-11-26': [418, null, { pendiente: true }]
  },
  a7: {
    '2026-11-04': [898, 1081], '2026-11-06': [900, 1080], '2026-11-11': [899, 1083], '2026-11-13': [897, 1080],
    '2026-11-18': 'licencia', '2026-11-20': 'ausente', '2026-11-25': [901, 1082]
  },
  a8: {}
};
const GUION_HOY = {
  a2: { in: 421, out: 784 },
  a3: { in: 478, out: 852 },
  a4: { in: 837, out: 1203 },
  a5: { in: 852, out: 1204 },
  a6: { in: 420, out: 830, decl: { tipo: 'extra', hora: null, texto: 'Cubrí el sector de un compañero hasta que llegó el relevo.' } },
  a7: { in: 899, out: 1082 }
};

function historica(S, a, f) {
  const j = nuevaJornada(S, a, f);
  j.cerrada = true;
  const cur = CURADO[a.id] && CURADO[a.id][f];
  if (cur === 'licencia') { j.justif = 'licencia'; return j; }
  if (cur === 'ausente') return j;
  let g, extra = {};
  if (cur) {
    g = { in: cur[0], out: cur[1] };
    extra = cur[2] || {};
    if (extra.decl) g.decl = extra.decl;
  } else if (CURADO[a.id]) {
    g = { in: a.ti + ent(S, -4, 3), out: a.tf + ent(S, 0, 7) };
  } else {
    g = guionAleatorio(S, a);
  }
  if (g.in == null) {
    if (rnd(S) < 0.5) j.justif = 'aviso';
    return j;
  }
  j.entrada = g.in; j.metodoIn = 'qr';
  if (g.out == null) {
    j.metodoOut = 'auto';
  } else {
    j.salida = g.out; j.metodoOut = 'qr';
    if (g.out - j.tf > S.P.margen) j.decl = g.decl || null; else j.conf = true;
  }
  if (extra.pendiente) return j;
  if (extra.rev) { j.rev = extra.rev; j.salidaVal = j.salida; return j; }
  if (ev(S, j).pendiente) {
    if (j.salida == null) { j.rev = 'olvido'; j.salidaVal = j.tf; }
    else { j.rev = 'extra'; j.salidaVal = j.salida; }
  }
  return j;
}

function sembrar() {
  const L = [1, 2, 3, 4, 5];
  const S = {
    v: VERSION, rng: 20261127, sig: 1, hoy: INICIO, ahora: 14 * 60 + 5,
    P: { gracia: 5, rojo: 15, margen: 15, topeFijo: 8, topeHora: 10, traslado: 30, recFeriado: SUGERIDO.recFeriado, recNoLab: SUGERIDO.recNoLab, advertencia: 2 },
    ref: { hora: 6500, fijo: 950000 },
    sueldos: { convenio: 'Convenio de ejemplo', escalaDesde: '2026-11-01', antiguedad: 1, presMonto: 45000, presFaltas: 1, presTardes: 3 },
    categorias: [
      { id: 'cat-l1', codigo: 'L1', nombre: 'Operario de limpieza', basico: 950000, noRem: 60000 },
      { id: 'cat-l2', codigo: 'L2', nombre: 'Operario calificado', basico: 990000, noRem: 60000 },
      { id: 'cat-l3', codigo: 'L3', nombre: 'Encargado', basico: 1120000, noRem: 70000 }
    ],
    sedes: [{ id: 'centro', nombre: 'Sede Centro', lat: -32.8895, lon: -68.8458 }, { id: 'norte', nombre: 'Sede Norte', lat: -32.8612, lon: -68.8352 }, { id: 'parque', nombre: 'Sede Parque', lat: -32.8873, lon: -68.8741 }],
    colabs: [
      { id: 'c1', nombre: 'Marta', apellido: 'Giménez', cat: 'cat-l1', ingreso: '2019-03-04' },
      { id: 'c2', nombre: 'Diego', apellido: 'Rojas', cat: 'cat-l3', ingreso: '2016-08-01' },
      { id: 'c3', nombre: 'Lucía', apellido: 'Paredes', cat: 'cat-l1', ingreso: '2024-02-12' },
      { id: 'c4', nombre: 'Ramón', apellido: 'Ortiz', cat: 'cat-l2', ingreso: '2021-05-03' },
      { id: 'c5', nombre: 'Carla', apellido: 'Sosa', cat: 'cat-l1', ingreso: '2025-09-01' },
      { id: 'c6', nombre: 'Néstor', apellido: 'Vega', cat: 'cat-l2', ingreso: '2018-11-26' },
      { id: 'c7', nombre: 'Hugo', apellido: 'Luna', cat: 'cat-l1', ingreso: '2023-07-10' },
      { id: 'c8', nombre: 'Paula', apellido: 'Funes', cat: null, ingreso: null }
    ],
    asigs: [
      { id: 'a1', c: 'c1', sede: 'centro', dias: L.slice(), ti: 480, tf: 840, modalidad: 'fijo', valor: 950000 },
      { id: 'a2', c: 'c2', sede: 'norte', dias: L.slice(), ti: 420, tf: 780, modalidad: 'hora', valor: 6500 },
      { id: 'a3', c: 'c3', sede: 'centro', dias: L.slice(), ti: 480, tf: 840, modalidad: 'hora', valor: 6500 },
      { id: 'a4', c: 'c4', sede: 'parque', dias: L.slice(), ti: 840, tf: 1200, modalidad: 'fijo', valor: 950000 },
      { id: 'a5', c: 'c5', sede: 'parque', dias: L.slice(), ti: 840, tf: 1200, modalidad: 'hora', valor: 6500 },
      { id: 'a6', c: 'c6', sede: 'norte', dias: L.slice(), ti: 420, tf: 780, modalidad: 'fijo', valor: 950000 },
      { id: 'a7', c: 'c1', sede: 'parque', dias: [3, 5], ti: 900, tf: 1080, modalidad: 'hora', valor: 6500 },
      { id: 'a8', c: 'c7', sede: 'centro', dias: [1, 2, 3, 4, 7], ti: 1320, tf: 1800, modalidad: 'fijo', valor: 950000 },
      { id: 'a9', c: 'c8', sede: 'centro', dias: [6, 7], ti: 480, tf: 840, modalidad: 'hora', valor: 6500 }
    ],
    franjas: [
      { id: 'f1', sede: 'centro', dias: SEMANA.slice(), ti: 480, tf: 840, dot: 2 },
      { id: 'f2', sede: 'centro', dias: SEMANA.slice(), ti: 840, tf: 1080, dot: 1 },
      { id: 'f6', sede: 'centro', dias: SEMANA.slice(), ti: 1320, tf: 1800, dot: 1 },
      { id: 'f3', sede: 'norte', dias: L.slice(), ti: 420, tf: 780, dot: 2 },
      { id: 'f4', sede: 'parque', dias: L.slice(), ti: 840, tf: 1200, dot: 2 },
      { id: 'f5', sede: 'parque', dias: [3, 5], ti: 900, tf: 1080, dot: 1 }
    ],
    licencias: [
      { id: 'l1', c: 'c1', tipo: 'licencia', desde: '2026-11-18', hasta: '2026-11-18' },
      { id: 'l2', c: 'c3', tipo: 'vacaciones', desde: '2026-11-30', hasta: '2026-12-04' },
      { id: 'l3', c: 'c4', tipo: 'licencia', desde: '2026-12-03', hasta: '2026-12-03' },
      { id: 'l4', c: 'c1', tipo: 'vacaciones', desde: '2026-12-14', hasta: '2026-12-23' }
    ],
    feriados: CALENDARIO.map(x => ({ f: x.f, nombre: x.nombre, tipo: x.tipo, nota: x.nota || '' })),
    jornadas: [], novedades: [], bitacora: [], avisos: [],
    ui: { colab: 'c1', tab: 'hoy', cierre: null, recien: null, drafts: {}, casos: {}, detalle: null, descargo: null, festejo: null, errores: {}, admin: 'tablero', sedeGrilla: 'centro', semana: lunesDe(INICIO), mesLiq: null }
  };
  for (const a of S.asigs) { a.activa = true; a.desde = null; a.hasta = null; }
  let f = '2026-11-01';
  while (f < S.hoy) {
    for (const a of S.asigs) if (trabajaEl(a, f)) S.jornadas.push(historica(S, a, f));
    f = sumarDias(f, 1);
  }
  for (const a of S.asigs) {
    if (!trabajaEl(a, S.hoy)) continue;
    const j = nuevaJornada(S, a, S.hoy, GUION_HOY[a.id] || null);
    if (a.id === 'a1') { j.entrada = 482; j.metodoIn = 'qr'; j.manual = true; j.tocada = true; }
    S.jornadas.push(j);
  }
  tomarControl(S, 'c1');
  tick(S);
  S.novedades = [
    { id: 'n1', c: 'c3', sede: 'centro', tipo: 'infra', crit: 'alta', texto: 'Pérdida de agua en el baño del segundo piso. Dejé el sector señalizado.', foto: '', f: '2026-11-27', m: 580, estado: 'en_curso' },
    { id: 'n2', c: 'c2', sede: 'norte', tipo: 'insumos', crit: 'media', texto: 'Quedan dos bidones de lavandina y faltan bolsas de residuos de 80 litros.', foto: '', f: '2026-11-26', m: 675, estado: 'abierta' },
    { id: 'n3', c: 'c4', sede: 'parque', tipo: 'equipo', crit: 'media', texto: 'La aspiradora industrial no enciende. Probé con otro enchufe.', foto: '', f: '2026-11-25', m: 965, estado: 'abierta' },
    { id: 'n4', c: 'c1', sede: 'centro', tipo: 'otra', crit: 'baja', texto: 'Pido un carro adicional para el tercer piso.', foto: '', f: '2026-11-19', m: 750, estado: 'resuelta' }
  ];
  S.pedidos = [
    { id: 'p1', c: 'c3', tipo: 'franco', desde: '2026-12-11', hasta: '2026-12-11', texto: 'Tengo turno con el médico a la mañana.', estado: 'pendiente', f: '2026-11-26', respuesta: '', quien: '' }
  ];
  S.comunicados = [
    { id: 'k1', autor: '', quien: 'Supervisión', rolAutor: 'supervisor', sede: 'centro', texto: 'El lunes 30 a las 9 llega el camión de insumos. Quien esté en la sede, que lo reciba en el depósito del subsuelo.',
      f: '2026-11-26', m: 600, retirado: false, destinos: ['c1', 'c3', 'c7', 'c8'], leidos: ['c1', 'c3'] }
  ];
  const jm = S.jornadas.find(j => j.a === 'a1' && j.f === '2026-11-26');
  if (jm) S.bitacora.push({ id: 'b0', f: '2026-11-27', m: 500, tipo: 'rev', j: jm.id, texto: textoResolucion(S, jm) });
  return S;
}

'use strict';

/* Planilla de Excel (.xlsx) armada en el navegador, sin librerías y sin acceso al DOM: se puede probar en Node.
   Un .xlsx es un zip con unos pocos archivos XML. Acá va sin comprimir, que para planillas chicas alcanza.

   xlsx(hojas, cuando) devuelve los bytes del archivo.
     hojas    [{ nombre, anchos: [ancho de cada columna], filas: [[celda, …], …], fijas: filas de título que quedan quietas,
                 filtro: true para poner los filtros en la primera fila, apaisada: true }]
     celda    null, un texto, un número, o { v: valor, e: estilo, f: fórmula sin el signo igual }
     estilos  los de ESTILOS. 'fecha' toma v como 'AAAA-MM-DD' y 'hora' como minutos desde las 00:00.
     cuando   { a, m, d, h, mi }: la fecha que queda anotada adentro del archivo. */

const ESTILOS = ['normal', 'titulo', 'entero', 'dec', 'pct', 'fecha', 'hora', 'total', 'totalEntero', 'totalDec', 'totalPct', 'nota', 'ajuste', 'negrita'];
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PAQ = 'http://schemas.openxmlformats.org/package/2006';
const TIPO_OFI = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
const TIPO_XLSX = TIPO_OFI + 'sheet';

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
/* Un zip sin comprimir. archivos: [{ nombre, datos: Uint8Array }]. */
function zipSinComprimir(archivos, cuando) {
  const q = cuando || { a: 1980, m: 1, d: 1, h: 0, mi: 0 };
  const hora = ((q.h & 31) << 11) | ((q.mi & 63) << 5), dia = ((Math.max(0, q.a - 1980) & 127) << 9) | ((q.m & 15) << 5) | (q.d & 31);
  const cod = new TextEncoder();
  const partes = [], indice = [];
  let pos = 0;
  const cabecera = (largo, llenar) => { const b = new Uint8Array(largo); llenar(new DataView(b.buffer)); return b; };
  for (const x of archivos) {
    const nombre = cod.encode(x.nombre), crc = crc32(x.datos), n = x.datos.length;
    /* 0x0800: el nombre va en UTF-8. Método 0: guardado sin comprimir. */
    const comunes = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 4, 0, true); v.setUint16(o + 6, hora, true); v.setUint16(o + 8, dia, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, n, true); v.setUint32(o + 18, n, true); v.setUint16(o + 22, nombre.length, true); };
    const local = cabecera(30, v => { v.setUint32(0, 0x04034b50, true); comunes(v, 4); });
    const central = cabecera(46, v => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); comunes(v, 6); v.setUint32(42, pos, true); });
    partes.push(local, nombre, x.datos);
    indice.push(central, nombre);
    pos += 30 + nombre.length + n;
  }
  const largoIndice = indice.reduce((s, b) => s + b.length, 0);
  const fin = cabecera(22, v => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, archivos.length, true); v.setUint16(10, archivos.length, true); v.setUint32(12, largoIndice, true); v.setUint32(16, pos, true); });
  const todo = partes.concat(indice, [fin]);
  const salida = new Uint8Array(todo.reduce((s, b) => s + b.length, 0));
  let o = 0;
  for (const b of todo) { salida.set(b, o); o += b.length; }
  return salida;
}

/* Texto seguro para XML: sin los caracteres de control que XML no admite. */
function xmlTexto(t) {
  return String(t == null ? '' : t).replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
/* Letra de una columna: 0 es A, 25 es Z, 26 es AA. */
function columna(i) {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
  return s;
}
/* Fecha 'AAAA-MM-DD' como número de serie de Excel. */
function serieFecha(iso) {
  const p = String(iso).split('-').map(Number);
  return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000) + 25569;
}
/* Los textos van una sola vez en una tabla aparte y cada celda guarda su número: es la forma que usa Excel y achica el archivo. */
function celdaXml(c, ref, texto) {
  if (c == null || c === '') return '';
  const o = typeof c === 'object' ? c : { v: c };
  const e = Math.max(0, ESTILOS.indexOf(o.e || 'normal')), s = e ? ' s="' + e + '"' : '';
  let v = o.v;
  if (o.e === 'fecha' && v != null && v !== '') v = serieFecha(v);
  if (o.e === 'hora' && v != null && v !== '') v = (((Math.round(v) % 1440) + 1440) % 1440) / 1440;
  if (o.f) return '<c r="' + ref + '"' + s + '><f>' + xmlTexto(o.f) + '</f>' + (typeof v === 'number' && isFinite(v) ? '<v>' + v + '</v>' : '') + '</c>';
  if (v == null || v === '') return e ? '<c r="' + ref + '"' + s + '/>' : '';
  if (typeof v === 'number') return isFinite(v) ? '<c r="' + ref + '"' + s + '><v>' + v + '</v></c>' : '';
  return '<c r="' + ref + '"' + s + ' t="s"><v>' + texto(String(v)) + '</v></c>';
}
function hojaXml(h, primera, texto) {
  const filas = h.filas || [], columnas = filas.reduce((n, f) => Math.max(n, f.length), 1);
  const ultima = columna(columnas - 1) + Math.max(1, filas.length);
  let x = XML + '<worksheet xmlns="' + NS + '">';
  if (h.apaisada) x += '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>';
  x += '<dimension ref="A1:' + ultima + '"/><sheetViews><sheetView' + (primera ? ' tabSelected="1"' : '') + ' workbookViewId="0">';
  if (h.fijas) x += '<pane ySplit="' + h.fijas + '" topLeftCell="A' + (h.fijas + 1) + '" activePane="bottomLeft" state="frozen"/>';
  x += '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>';
  if (h.anchos && h.anchos.length) x += '<cols>' + h.anchos.map((a, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + a + '" customWidth="1"/>').join('') + '</cols>';
  x += '<sheetData>';
  filas.forEach((f, i) => {
    const celdas = f.map((c, k) => celdaXml(c, columna(k) + (i + 1), texto)).join('');
    const alto = f.some(c => c && c.e === 'titulo') ? ' ht="48" customHeight="1"' : '';
    if (celdas || alto) x += '<row r="' + (i + 1) + '"' + alto + '>' + celdas + '</row>';
  });
  x += '</sheetData>';
  if (h.filtro && filas.length > 1) x += '<autoFilter ref="A1:' + columna(columnas - 1) + (h.filtro === true ? filas.length : h.filtro) + '"/>';
  x += '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>';
  if (h.apaisada) x += '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>';
  return x + '</worksheet>';
}
function estilosXml() {
  const borde = (arriba, abajo) => '<border><left/><right/><top' + (arriba ? ' style="thin"><color rgb="FF55607A"/></top>' : '/>') + '<bottom' + (abajo ? ' style="thin"><color rgb="FF55607A"/></bottom>' : '/>') + '<diagonal/></border>';
  /* numFmtId: 3 es #,##0; 4 es #,##0.00; 9 es 0%; 14 es la fecha corta del equipo; 20 es h:mm. */
  const xf = (formato, letra, relleno, bordeId, alineacion) => '<xf numFmtId="' + formato + '" fontId="' + letra + '" fillId="' + relleno + '" borderId="' + bordeId + '" xfId="0"' +
    (formato ? ' applyNumberFormat="1"' : '') + (letra ? ' applyFont="1"' : '') + (relleno ? ' applyFill="1"' : '') + (bordeId ? ' applyBorder="1"' : '') +
    (alineacion ? ' applyAlignment="1"><alignment ' + alineacion + '/></xf>' : '/>');
  const celdas = [
    xf(0, 0, 0, 0), xf(0, 1, 2, 1, 'vertical="center" wrapText="1"'), xf(3, 0, 0, 0), xf(4, 0, 0, 0), xf(9, 0, 0, 0), xf(14, 0, 0, 0), xf(20, 0, 0, 0),
    xf(0, 1, 0, 2), xf(3, 1, 0, 2), xf(4, 1, 0, 2), xf(9, 1, 0, 2), xf(0, 0, 0, 0, 'vertical="top" wrapText="1"'), xf(3, 0, 3, 0), xf(0, 1, 0, 0)
  ];
  return XML + '<styleSheet xmlns="' + NS + '">' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFE5EAFB"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFCF0D6"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="3">' + borde(false, false) + borde(false, true) + borde(true, false) + '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="' + celdas.length + '">' + celdas.join('') + '</cellXfs>' +
    /* El cierre va partido: en la demo este archivo viaja adentro de la página, que no admite ese texto de corrido. */
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></' + 'styleSheet>';
}
function xlsx(hojas, cuando) {
  const cod = new TextEncoder();
  /* Excel no admite en el nombre de una hoja estos signos ni más de 31 letras. */
  const nombres = hojas.map((h, i) => String(h.nombre || 'Hoja ' + (i + 1)).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31));
  const textos = new Map();
  let usos = 0;
  const texto = t => { usos++; if (!textos.has(t)) textos.set(t, textos.size); return textos.get(t); };
  const hojasXml = hojas.map((h, i) => hojaXml(h, i === 0, texto));
  /* xml:space solo cuando hace falta conservar espacios, igual que Excel. */
  const tablaTextos = XML + '<sst xmlns="' + NS + '" count="' + usos + '" uniqueCount="' + textos.size + '">' +
    Array.from(textos.keys()).map(t => '<si><t' + (/^\s|\s$|\s\s|[\t\n\r]/.test(t) ? ' xml:space="preserve"' : '') + '>' + xmlTexto(t) + '</t></si>').join('') + '</sst>';
  const archivos = [
    ['[Content_Types].xml', XML + '<Types xmlns="' + NS_PAQ + '/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="' + TIPO_OFI + 'sheet.main+xml"/>' +
      hojas.map((h, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + TIPO_OFI + 'worksheet+xml"/>').join('') +
      '<Override PartName="/xl/styles.xml" ContentType="' + TIPO_OFI + 'styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="' + TIPO_OFI + 'sharedStrings+xml"/></Types>'],
    ['_rels/.rels', XML + '<Relationships xmlns="' + NS_PAQ + '/relationships"><Relationship Id="rId1" Type="' + NS_REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', XML + '<workbook xmlns="' + NS + '" xmlns:r="' + NS_REL + '"><bookViews><workbookView/></bookViews><sheets>' +
      nombres.map((n, i) => '<sheet name="' + xmlTexto(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets><calcPr fullCalcOnLoad="1"/></workbook>'],
    ['xl/_rels/workbook.xml.rels', XML + '<Relationships xmlns="' + NS_PAQ + '/relationships">' +
      hojas.map((h, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + NS_REL + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') +
      '<Relationship Id="rId' + (hojas.length + 1) + '" Type="' + NS_REL + '/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId' + (hojas.length + 2) + '" Type="' + NS_REL + '/sharedStrings" Target="sharedStrings.xml"/></Relationships>'],
    ['xl/styles.xml', estilosXml()],
    ['xl/sharedStrings.xml', tablaTextos]
  ].concat(hojasXml.map((x, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', x]));
  return zipSinComprimir(archivos.map(a => ({ nombre: a[0], datos: cod.encode(a[1]) })), cuando);
}

/* ---------- Leer la planilla que sube la persona ---------- */

/* Filas de la primera hoja de un .xlsx, o de un .csv, como listas de valores (texto, número o true/false; '' si está
   vacía). La fila 1 de la planilla es la posición 0. Excel guarda los .xlsx comprimidos: se descomprimen con
   DecompressionStream, que tienen los navegadores y Node. Un .csv puede venir en UTF-8 o como lo guarda Excel en Windows. */
async function leerFilas(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4) return leerXlsx(b);
  let t;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { t = new TextDecoder('windows-1252').decode(b); }
  return leerCsv(t);
}
function xmlLeido(t) {
  return t.replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#([0-9]+);/g, (m, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
function atributo(etiqueta, nombre) { const m = new RegExp('\\s' + nombre + '="([^"]*)"').exec(etiqueta); return m ? xmlLeido(m[1]) : null; }
/* Índice del zip: nombre → { metodo, largo, inicio }. Los datos se sacan después, solo los que hacen falta. */
function indiceZip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let fin = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error('El archivo no es una planilla de Excel.');
  const o = {}, cuantos = v.getUint16(fin + 10, true), dec = new TextDecoder();
  let p = v.getUint32(fin + 16, true);
  for (let i = 0; i < cuantos; i++) {
    if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) throw new Error('El archivo está dañado.');
    const largoNombre = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true);
    const nombre = dec.decode(b.subarray(p + 46, p + 46 + largoNombre));
    const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    o[nombre] = { metodo: v.getUint16(p + 10, true), largo: v.getUint32(p + 20, true), inicio: inicio };
    p += 46 + largoNombre + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return o;
}
async function sacarDelZip(b, e) {
  const datos = b.subarray(e.inicio, e.inicio + e.largo);
  if (e.metodo === 0) return datos;
  if (e.metodo !== 8) throw new Error('El archivo usa una compresión que no conocemos.');
  const flujo = new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}
async function leerXlsx(b) {
  const zip = indiceZip(b), dec = new TextDecoder();
  const texto = async n => { const k = Object.keys(zip).find(x => x.replace(/^\//, '').toLowerCase() === n.toLowerCase()); return k ? dec.decode(await sacarDelZip(b, zip[k])) : null; };
  const libro = await texto('xl/workbook.xml');
  if (!libro) throw new Error('El archivo no es una planilla de Excel.');
  const hoja = /<sheet\b[^>]*>/.exec(libro);
  const id = hoja ? atributo(hoja[0], 'r:id') : null;
  let ruta = 'xl/worksheets/sheet1.xml';
  const rels = await texto('xl/_rels/workbook.xml.rels');
  if (id && rels) {
    const rel = (rels.match(/<Relationship\b[^>]*>/g) || []).find(r => atributo(r, 'Id') === id);
    const destino = rel ? atributo(rel, 'Target') : null;
    if (destino) ruta = destino.charAt(0) === '/' ? destino.slice(1) : 'xl/' + destino.replace(/^\.\//, '');
  }
  const textos = [], comunes = await texto('xl/sharedStrings.xml');
  const unir = x => (x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').match(/<t\b[^>]*>[\s\S]*?<\/t>|<t\b[^>]*\/>/g) || []).map(t => xmlLeido(t.replace(/^<t\b[^>]*>|<\/t>$|^<t\b[^>]*\/>$/g, ''))).join('');
  if (comunes) for (const si of comunes.match(/<si>[\s\S]*?<\/si>|<si\/>/g) || []) textos.push(unir(si));
  const xml = await texto(ruta);
  if (!xml) throw new Error('La planilla no tiene hojas.');
  const filas = [], letras = c => { let n = 0; for (const ch of c) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  let numero = 0;
  for (const fila of xml.match(/<row\b[^>]*\/>|<row\b[^>]*>[\s\S]*?<\/row>/g) || []) {
    const r = Number(atributo(fila, 'r')) || numero + 1;
    numero = r;
    const valores = [];
    let col = -1;
    for (const c of fila.match(/<c\b[^>]*\/>|<c\b[^>]*>[\s\S]*?<\/c>/g) || []) {
      const ref = atributo(c.slice(0, c.indexOf('>') + 1), 'r'), tipo = atributo(c.slice(0, c.indexOf('>') + 1), 't');
      col = ref ? letras(ref.replace(/[0-9]+$/, '')) : col + 1;
      const v = /<v>([\s\S]*?)<\/v>/.exec(c);
      let valor = '';
      if (tipo === 'inlineStr') valor = unir(c);
      else if (v && tipo === 's') valor = textos[Number(v[1])] == null ? '' : textos[Number(v[1])];
      else if (v && tipo === 'b') valor = v[1] === '1';
      else if (v && (tipo === 'str' || tipo === 'e')) valor = tipo === 'e' ? '' : xmlLeido(v[1]);
      else if (v) valor = Number(v[1]);
      while (valores.length < col) valores.push('');
      valores[col] = valor;
    }
    while (filas.length < r - 1) filas.push([]);
    filas[r - 1] = valores;
  }
  return filas;
}
/* Un .csv separado por punto y coma (como lo guarda Excel en castellano), por comas o por tabulaciones. */
function leerCsv(t) {
  t = String(t).replace(/^﻿/, '');
  const primera = t.split(/\r?\n/, 1)[0];
  const cuenta = s => primera.split(s).length - 1;
  const sep = cuenta(';') >= Math.max(1, cuenta(',')) ? ';' : cuenta('\t') > cuenta(',') ? '\t' : ',';
  const filas = [[]];
  let campo = '', comillas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (comillas) {
      if (ch !== '"') campo += ch;
      else if (t[i + 1] === '"') { campo += '"'; i++; }
      else comillas = false;
    }
    else if (ch === '"' && campo === '') comillas = true;
    else if (ch === sep) { filas[filas.length - 1].push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      filas[filas.length - 1].push(campo); campo = ''; filas.push([]);
    }
    else campo += ch;
  }
  filas[filas.length - 1].push(campo);
  return filas;
}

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

'use strict';

/* Vistas y eventos. Usa las reglas y acciones de logica.js. */

let S = null;
let avisoT = null;
/* El sitio publicado define CONFIG (servidor y llave pública): ahí corre la versión real, con real.js. Sin CONFIG, es la demo. */
const REAL = typeof CONFIG !== 'undefined';
const RUTAS = ['colaborador', 'supervisor', 'administracion'];
const $ = (s, r) => (r || document).querySelector(s);
const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const ARS = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const NOMBRE_ESTADO = { verde: 'Verde', amarillo: 'Amarillo', rojo: 'Rojo', estrella: 'Estrella', revision: 'En revisión', justificada: 'Justificada', programada: 'Sin empezar', en_curso: 'En curso' };
/* Cómo se nombra cada día en el cronograma del colaborador. */
const DIA_CRONOGRAMA = { verde: 'cumplido', estrella: 'cumplido con hora extra', amarillo: 'con demora', rojo: 'con falta o demora grande', revision: 'en revisión', en_curso: 'en curso', programada: 'por venir', justificada: 'justificado', libre: 'sin turno' };
const ESTRELLA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2l3 6.3 6.9 1-5 4.8 1.2 6.9L12 17.9l-6.1 3.3 1.2-6.9-5-4.8 6.9-1z"/></svg>';
const ICONOS = {
  hoy: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  cronograma: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="8.5" cy="14.5" r="1"/><circle cx="12" cy="14.5" r="1"/><circle cx="15.5" cy="14.5" r="1"/></svg>',
  jornadas: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="2.5" width="8" height="19" rx="4"/><circle cx="12" cy="7" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="17" r="1.2"/></svg>',
  novedades: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l9 15.5H3z"/><path d="M12 10v4.5M12 17.3v.2"/></svg>',
  capacitacion: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/></svg>'
};
const FESTEJOS = [
  ['Excelente, {n}', 'Terminamos otra jornada juntos. Que tengas un feliz descanso :)'],
  ['Muy bien, {n}', 'Jornada completa y a horario. A descansar, que mañana seguimos.'],
  ['Gracias, {n}', 'Otro día bien hecho. Nos vemos en el próximo turno.'],
  ['Listo, {n}', 'Hoy salió todo en orden. Que disfrutes tu descanso.']
];
const METODO = REAL
  ? { qr: 'QR de la sede', codigo: 'código de la pantalla', impreso: 'QR impreso', ubicacion: 'ubicación del teléfono', supervisor: 'registrada por supervisión', auto: 'cierre automático', declarada: 'avisada por la persona' }
  : { qr: 'QR y ubicación', supervisor: 'registrada por supervisión', auto: 'cierre automático' };
const LETRA_DIA = { 1: 'L', 2: 'M', 3: 'M', 4: 'J', 5: 'V', 6: 'S', 7: 'D' };
const LIC_CORTA = { vacaciones: 'Vacac.', licencia: 'Licencia', franco: 'Franco' };
const nb = t => String(t).replace(/ /g, '&nbsp;');
const ADMIN_TABS = REAL
  ? [['tablero', 'Tablero'], ['cronograma', 'Cronograma'], ['personas', 'Personas'], ['personal', 'Asignaciones'], ['sedes', 'Sedes'], ['licencias', 'Licencias y vacaciones'], ['feriados', 'Feriados'], ['reglas', 'Reglas'], ['sueldos', 'Sueldos'], ['preliquidacion', 'Preliquidación'], ['registro', 'Registro']]
  : [['tablero', 'Tablero'], ['cronograma', 'Cronograma'], ['personal', 'Personal y asignaciones'], ['licencias', 'Licencias y vacaciones'], ['feriados', 'Feriados'], ['reglas', 'Reglas'], ['sueldos', 'Sueldos'], ['preliquidacion', 'Preliquidación']];

/* ---------- Estado en el navegador ---------- */

function guardar() {
  if (REAL) return;
  try { localStorage.setItem(CLAVE, JSON.stringify(S)); } catch (e) { /* sin almacenamiento, la demo sigue en memoria */ }
}
function valido(o) {
  return !!(o && o.v === VERSION && o.ui && ['jornadas', 'asigs', 'franjas', 'licencias', 'feriados', 'avisos'].every(k => Array.isArray(o[k])));
}
function cargar() {
  try {
    const t = localStorage.getItem(CLAVE);
    if (!t) return null;
    const o = JSON.parse(t);
    return valido(o) ? o : null;
  } catch (e) { return null; }
}
function aviso(t) {
  const el = $('#aviso');
  el.textContent = t;
  el.classList.add('visible');
  clearTimeout(avisoT);
  avisoT = setTimeout(() => el.classList.remove('visible'), 5000);
}
function ruta() {
  const h = location.hash.replace('#', '');
  if (h === 'configuracion') return h;
  if (REAL) { const p = rutasPermitidas(); return p.indexOf(h) >= 0 ? h : rutaInicial(); }
  return RUTAS.indexOf(h) >= 0 ? h : 'colaborador';
}

/* ---------- Apariencia ---------- */

const CLAVE_TEMA = 'plataforma-tema';
const TEMAS = [['claro', 'Claro'], ['oscuro', 'Oscuro'], ['telefono', 'Automático']];
/* La apariencia que está puesta. La dice el atributo que src/tema.js deja en la página al abrir: sin atributo es claro. */
function temaActual() {
  const t = document.documentElement.getAttribute('data-tema');
  return t === 'oscuro' || t === 'telefono' ? t : 'claro';
}
function aplicarTema(t) {
  if (t === 'oscuro' || t === 'telefono') document.documentElement.setAttribute('data-tema', t); else document.documentElement.removeAttribute('data-tema');
}
/* Cambia la apariencia y la deja guardada en este equipo. Claro es lo que vale sin nada guardado. */
function ponerTema(t) {
  aplicarTema(t);
  try { if (temaActual() === 'claro') localStorage.removeItem(CLAVE_TEMA); else localStorage.setItem(CLAVE_TEMA, t); } catch (e) { /* sin almacenamiento, vale hasta cerrar la página */ }
}

/* ---------- Piezas compartidas ---------- */

function luz(estado) {
  const n = NOMBRE_ESTADO[estado] || '';
  if (estado === 'estrella') return '<span class="luz luz-estrella" role="img" aria-label="' + n + '">' + ESTRELLA + '</span>';
  return '<span class="luz luz-' + estado + '" role="img" aria-label="' + n + '"></span>';
}
function chip(estado, numero) {
  return '<span class="chip-luz">' + luz(estado) + (numero == null ? '' : '<b>' + numero + '</b>') + '</span>';
}
function qrSvg() {
  let s = 7, h = '';
  const azar = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const enMarca = (x, y) => (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) if (!enMarca(x, y) && azar() < 0.46) h += '<rect x="' + x + '" y="' + y + '" width="1" height="1"/>';
  const marca = (x, y) => '<rect x="' + x + '" y="' + y + '" width="7" height="7"/><rect class="hueco" x="' + (x + 1) + '" y="' + (y + 1) + '" width="5" height="5"/><rect x="' + (x + 2) + '" y="' + (y + 2) + '" width="3" height="3"/>';
  return '<svg class="qr" viewBox="-2 -2 25 25" aria-hidden="true">' + h + marca(0, 0) + marca(14, 0) + marca(0, 14) + '</svg>';
}
function declTexto(j) {
  const d = j.decl;
  if (!d) return 'Todavía no declaró.';
  if (d.tipo === 'extra') return 'Se quedó trabajando.' + (d.texto ? ' ' + d.texto : '');
  if (d.tipo === 'olvido') return 'Se olvidó de marcar la salida. Dice que terminó a las ' + hm(d.hora) + '.';
  return 'Dice que sus horas fueron otras. ' + (d.texto || '');
}
function corto(c) { return c ? c.nombre + (c.apellido ? ' ' + c.apellido.charAt(0) + '.' : '') : ''; }
function rango(desde, hasta) {
  if (desde === hasta) return 'el ' + fechaMedia(desde);
  if (mesDe(desde) === mesDe(hasta)) return 'del ' + fechaObj(desde).getUTCDate() + ' al ' + fechaMedia(hasta);
  return 'del ' + fechaMedia(desde) + ' al ' + fechaMedia(hasta);
}
function modTexto(m) { return m === 'hora' ? 'Por hora' : 'Fijo'; }
function sedesOp(sel, lista) {
  return (lista || S.sedes.filter(s => s.activa !== false || s.id === sel)).map(s => '<option value="' + s.id + '"' + (s.id === sel ? ' selected' : '') + '>' + esc(s.nombre) + '</option>').join('');
}
function modOp(sel) {
  return '<option value="fijo"' + (sel === 'fijo' ? ' selected' : '') + '>Fijo</option><option value="hora"' + (sel === 'hora' ? ' selected' : '') + '>Por hora</option>';
}
/* Siete casillas de lunes a domingo. `datos` son los atributos que identifican qué se edita. */
function diasHtml(idBase, datos, dias) {
  return '<span class="dias">' + SEMANA.map(d =>
    '<label title="' + cap(DIA_ISO[d]) + '"><input type="checkbox" id="' + idBase + '-' + d + '" ' + datos + ' data-dia="' + d + '"' + (dias.indexOf(d) >= 0 ? ' checked' : '') + ' aria-label="' + cap(DIA_ISO[d]) + '"><span>' + LETRA_DIA[d] + '</span></label>').join('') + '</span>';
}
function borradorDias(clave, base) { const v = S.ui.drafts[clave]; return Array.isArray(v) ? v : base.slice(); }
function pillFeriado(f) {
  const x = feriadoEl(S, f);
  return x ? '<span class="pill fer" title="' + esc(x.nombre) + '">' + (x.tipo === 'feriado' ? 'Feriado' : 'No laborable') + '</span>' : '';
}

/* ---------- Colaborador ---------- */

function vistaColab() {
  const c = colabSel(S);
  if (!c) return '<div class="pagina"><p class="vacio">' + (REAL ? 'Todavía no tenés turnos asignados. Cuando administración cargue tu asignación, tu turno aparece acá.' : 'No hay colaboradores con asignaciones activas. Agregá una desde Administración.') + '</p></div>';
  const tabs = [['hoy', 'Hoy'], ['cronograma', 'Cronograma'], ['jornadas', 'Mis jornadas'], ['novedades', 'Novedades'], ['capacitacion', 'Capacitación']];
  const cuerpo = S.ui.tab === 'cronograma' ? cronogramaHtml(c) + pedidosColabHtml(c) : S.ui.tab === 'jornadas' ? mesHtml(c) + jornadasHtml(c) : S.ui.tab === 'novedades' ? novedadesColabHtml(c) + comunicadosRecibidosHtml(c)
    : S.ui.tab === 'capacitacion' ? capacitacionHtml(c) : (REAL ? guardadosHtml() : '') + reemplazosHoyHtml(c) + comunicadosHoyHtml(c) + hoyHtml(c);
  return '<div class="' + (REAL ? 'app-colab' : 'demo-colab') + '">' +
    '<div class="telefono">' +
      '<div class="cabecera-app"><p class="fecha-app">' + cap(fechaLarga(S.hoy)) + ', ' + hm(S.ahora) + '</p><h1>Hola, ' + esc(c.nombre) + '</h1></div>' +
      '<div class="pantalla" id="pantalla">' + cuerpo + '</div>' +
      '<nav class="tabs" aria-label="Secciones de la aplicación">' +
        tabs.map(t => '<button type="button" data-a="tab" data-tab="' + t[0] + '" id="tab-' + t[0] + '"' + (S.ui.tab === t[0] ? ' aria-current="true"' : '') + '>' + ICONOS[t[0]] + '<span>' + t[1] + '</span></button>').join('') +
      '</nav>' +
    '</div>' +
    (REAL ? '' : '<aside class="guia">' + guiaHtml(c) + '</aside>') +
  '</div>';
}

function hoyHtml(c) {
  if (REAL && S.ui.fichaje) {
    const f = fichajeHtml();
    if (f) return f;
    /* El turno que se estaba fichando ya no existe (cambió la asignación): se vuelve a la pantalla de hoy. */
    cerrarCamara();
    S.ui.fichaje = null;
  }
  const ts = tramosHoy(S, c.id);
  const pend = pendienteDeclarar(S, c.id);
  const fer = feriadoEl(S, S.hoy);
  let h = pend ? olvidoHtml(pend) : '';
  if (fer && ts.some(j => !j.justif)) h += '<p class="nota info">Hoy es ' + (fer.tipo === 'feriado' ? 'feriado' : 'día no laborable') + ': ' + esc(fer.nombre) + '. Tu turno se registra igual y la liquidación lo distingue.</p>';
  if (!ts.length) return h + '<p class="nota info">Hoy no tenés turnos asignados. Tus jornadas anteriores están en Mis jornadas.</p>' + ausenciaHtml(c);
  const rec = S.ui.recien ? ts.find(j => j.id === S.ui.recien && j.cerrada && !j.justif) : null;
  if (rec) return h + cerradaHtml(c, rec, ev(S, rec));
  const act = tramoActual(S, c.id);
  const lista = ts.length > 1 ? turnosHoyHtml(ts, act) : '';
  if (!act) {
    const ult = ultimoCerrado(S, c.id);
    if (ult) return h + cerradaHtml(c, ult, ev(S, ult)) + lista;
    return h + '<p class="nota info">Hoy figura como ' + esc(ev(S, ts[0]).detalle.toLowerCase()) + '. No hace falta fichar.</p>';
  }
  if (act.entrada == null) return h + lista + sinEntradaHtml(act, ev(S, act)) + ausenciaHtml(c);
  if (S.ui.cierre) return h + formCierreHtml(act);
  return h + lista + enCursoHtml(act, ev(S, act)) + ausenciaHtml(c);
}

function turnosHoyHtml(ts, act) {
  return '<ul class="turnos-hoy" aria-label="Tus turnos de hoy">' + ts.map(j => {
    const e = ev(S, j);
    return '<li' + (act && act.id === j.id ? ' aria-current="true"' : '') + '>' + chip(e.estado) + '<div><p class="dia">' + esc(sedeNombre(S, j.sede)) + '</p><p class="horas-t">' + hm(j.ti) + ' a ' + hm(j.tf) + (j.f !== S.hoy ? ', desde ayer' : '') + '. ' + esc(e.detalle) + '</p></div></li>';
  }).join('') + '</ul>';
}

function ausenciaHtml(c) {
  const l = proximaLicencia(S, c.id);
  if (!l || l.desde <= S.hoy || l.desde > sumarDias(S.hoy, 45)) return '';
  const que = l.tipo === 'vacaciones' ? 'vacaciones' : l.tipo === 'franco' ? 'un franco' : 'una licencia';
  return '<p class="ayuda">Tenés ' + que + ' ' + rango(l.desde, l.hasta) + '.</p>';
}

function olvidoHtml(j) {
  return '<form class="nota info form-nota" data-form="olvido" data-j="' + j.id + '" novalidate>' +
    '<p><strong>El ' + fechaLarga(j.f) + ' no marcaste la salida en ' + esc(sedeNombre(S, j.sede)) + '.</strong> ¿A qué hora terminaste?</p>' +
    '<div class="fila-form"><label class="oculto" for="olvido-hora">Hora en que terminaste</label>' +
    '<input type="time" id="olvido-hora" value="' + hm(j.tf) + '">' +
    '<button class="btn chico primario" type="submit" id="btn-olvido">Avisar a mi supervisor</button></div>' +
    '<p class="error" role="alert">' + esc(S.ui.errores.olvido || '') + '</p>' +
  '</form>';
}

function sinEntradaHtml(j, e) {
  let n = '';
  if (e.enVivo) n = '<p class="nota ' + (e.estado === 'rojo' ? 'falta' : 'obs') + '">Tu turno empezó a las ' + hm(j.ti) + '. Marcá la entrada apenas llegues.</p>';
  if (REAL) {
    const modo = sedeDe(j).verificacion;
    return '<section class="bloque">' +
      '<div><p class="sede">' + esc(sedeNombre(S, j.sede)) + '</p><p class="turno-txt">Tu turno es de ' + hm(j.ti) + ' a ' + hm(j.tf) + '.</p></div>' + n +
      '<button class="btn primario ancho" type="button" data-a="entrada" id="btn-entrada">Marcar entrada</button>' +
      '<p class="ayuda">' + (modo === 'ubicacion' ? 'Al marcar, la aplicación usa la ubicación de tu teléfono para confirmar que estás en la sede.'
        : modo === 'impreso' ? 'Al marcar, vas a leer el QR que está pegado en la sede. La hora la pone el sistema.'
        : 'Al marcar, vas a leer el código de la pantalla de la sede. La hora la pone el sistema.') + '</p>' +
    '</section>';
  }
  return '<section class="bloque">' +
    '<div><p class="sede">' + esc(sedeNombre(S, j.sede)) + '</p><p class="turno-txt">Tu turno es de ' + hm(j.ti) + ' a ' + hm(j.tf) + '.</p></div>' + n +
    '<div class="qr-caja">' + qrSvg() + '<p>QR de ' + esc(sedeNombre(S, j.sede)) + '</p></div>' +
    '<button class="btn primario ancho" type="button" data-a="entrada" id="btn-entrada">Marcar entrada</button>' +
    '<p class="ayuda">En la versión real, este paso lee el QR de la sede y verifica tu ubicación. En esta demo está simulado.</p>' +
  '</section>';
}

function notaEntrada(j, e) {
  if (j.metodoIn === 'supervisor') return '<p class="nota info">Tu supervisor registró tu entrada a las ' + hm(j.entrada) + '.</p>';
  if (e.demora > S.P.rojo) return '<p class="nota falta">Entrada con ' + dur(e.demora) + ' de demora: el turno queda en rojo. Si pasó algo, contalo desde Mis jornadas.</p>';
  if (e.demora > S.P.gracia) return '<p class="nota obs">Entrada con ' + dur(e.demora) + ' de demora: el turno queda en amarillo.</p>';
  return '<p class="nota ok">Llegaste a horario. Buen comienzo.</p>';
}

function enCursoHtml(j, e) {
  const rel = relDe(S, j);
  return '<section class="bloque">' +
    '<div><p class="sede">' + esc(sedeNombre(S, j.sede)) + '</p><p class="turno-txt">Llevás ' + dur(Math.max(0, rel - j.entrada)) + ' de jornada.</p></div>' +
    '<div class="tiempos"><div class="tiempo"><span>Entrada</span><strong>' + hm(j.entrada) + '</strong></div><div class="tiempo"><span>Tu turno termina</span><strong>' + hm(j.tf) + '</strong></div></div>' +
    notaEntrada(j, e) +
    (rel > j.tf ? '<p class="nota info">Tu turno terminó a las ' + hm(j.tf) + '. Cuando termines, cerrá la jornada.</p>' : '') +
    '<button class="btn primario ancho" type="button" data-a="abrir-cierre" id="btn-abrir-cierre">Cerrar jornada</button>' +
  '</section>';
}

function formCierreHtml(j) {
  const k = S.ui.cierre, d = S.ui.drafts;
  const exc = relDe(S, j) - j.tf;
  let medio;
  if (exc > S.P.margen) {
    medio = '<fieldset class="campo"><legend>Registramos ' + dur(exc) + ' de más. ¿Qué pasó?</legend>' +
      '<label class="opcion"><input type="radio" name="que" id="que-extra" value="extra"' + (k.que === 'extra' ? ' checked' : '') + '><span>Me quedé trabajando</span></label>' +
      '<label class="opcion"><input type="radio" name="que" id="que-olvido" value="olvido"' + (k.que === 'olvido' ? ' checked' : '') + '><span>Me olvidé de marcar la salida</span></label></fieldset>';
    if (k.que === 'extra') medio += '<label class="campo" for="cierre-texto">¿En qué te quedaste?<textarea id="cierre-texto" data-draft="cierreTexto" rows="2" maxlength="200">' + esc(d.cierreTexto || '') + '</textarea></label>';
    if (k.que === 'olvido') medio += '<label class="campo" for="cierre-hora">¿A qué hora terminaste?<input type="time" id="cierre-hora" data-draft="cierreHora" value="' + esc(d.cierreHora || hm(j.tf)) + '"></label>';
  } else {
    medio = '<label class="opcion"><input type="checkbox" id="cierre-ok"' + (k.ok ? ' checked' : '') + (k.otras ? ' disabled' : '') + '><span>Confirmo que trabajé de ' + hm(j.entrada) + ' a ' + hm(S.ahora) + '</span></label>' +
      '<button type="button" class="enlace" data-a="otras-horas" id="btn-otras">' + (k.otras ? 'Mis horas coinciden' : 'Mis horas fueron otras') + '</button>';
    if (k.otras) medio += '<label class="campo" for="cierre-texto">Contanos qué fue distinto<textarea id="cierre-texto" data-draft="cierreTexto" rows="2" maxlength="200">' + esc(d.cierreTexto || '') + '</textarea></label>';
  }
  return '<form class="bloque" data-form="cierre" novalidate>' +
    '<div><p class="sede">Cierre de jornada</p><p class="turno-txt">' + esc(sedeNombre(S, j.sede)) + '</p></div>' +
    '<div class="tiempos"><div class="tiempo"><span>Entrada</span><strong>' + hm(j.entrada) + '</strong></div><div class="tiempo"><span>Salida</span><strong>' + hm(S.ahora) + '</strong></div></div>' +
    medio +
    '<p class="error" role="alert">' + esc(k.error || '') + '</p>' +
    '<button class="btn primario ancho" type="submit" id="btn-cerrar">Cerrar jornada</button>' +
    (REAL ? '<p class="ayuda">Al cerrar, la aplicación te pide el código de la sede y registra la salida con la hora del sistema.</p>' : '') +
    '<button class="btn ancho" type="button" data-a="cancelar-cierre" id="btn-cancelar-cierre">Volver</button>' +
  '</form>';
}

function cerradaHtml(c, j, e) {
  const n = esc(c.nombre), sede = sedeNombre(S, j.sede);
  const prox = tramosHoy(S, c.id).filter(t => !t.cerrada && !t.justif)[0] || null;
  let titulo, msj;
  if (j.entrada == null) {
    /* Un turno que terminó sin entrada: no hubo salida que agradecer. */
    titulo = 'Turno sin registrar, ' + n;
    msj = 'No registramos tu entrada en ' + sede + '. Si fuiste y no pudiste fichar, contalo desde Mis jornadas.';
  } else if (j.metodoOut === 'supervisor') {
    titulo = 'Jornada cerrada, ' + n;
    msj = 'Tu supervisor registró la salida a las ' + hm(j.salida) + '.';
  } else if (prox) {
    if (e.estado === 'verde' || e.estado === 'estrella') { titulo = 'Muy bien, ' + n; msj = 'Turno en ' + sede + ' cerrado y a horario.'; }
    else if (e.estado === 'revision') { titulo = 'Gracias, ' + n; msj = 'Tu supervisor va a revisar el tiempo de este turno.'; }
    else if (e.estado === 'amarillo') { titulo = 'Turno cerrado, ' + n; msj = 'Gracias por marcar la salida. Quedó una observación en este turno.'; }
    else { titulo = 'Turno cerrado, ' + n; msj = 'Gracias por marcar la salida. Si pasó algo con la llegada, contalo desde Mis jornadas.'; }
  } else if (e.estado === 'verde' || e.estado === 'estrella') {
    const f = FESTEJOS[((diasEntre(INICIO, j.f) % FESTEJOS.length) + FESTEJOS.length) % FESTEJOS.length];
    titulo = f[0].replace('{n}', n);
    msj = f[1];
  } else if (e.estado === 'revision') {
    titulo = 'Gracias, ' + n;
    msj = 'Tu supervisor va a revisar el tiempo de hoy. Que tengas un buen descanso.';
  } else if (e.estado === 'amarillo') {
    titulo = 'Jornada cerrada, ' + n;
    msj = 'Gracias por marcar la salida. Hoy quedó una observación y mañana arrancamos de nuevo.';
  } else {
    titulo = 'Jornada cerrada, ' + n;
    msj = 'Gracias por marcar la salida. Si hoy pasó algo con la llegada, contalo desde Mis jornadas.';
  }
  if (prox) msj += ' Tu próximo turno de hoy empieza a las ' + hm(prox.ti) + ' en ' + sedeNombre(S, prox.sede) + '.';
  const pos = e.estado === 'rojo' ? 0 : e.estado === 'amarillo' ? 1 : 2;
  const focos = [0, 1, 2].map(i => {
    if (i !== pos) return '<span class="foco"></span>';
    if (e.estado === 'estrella') return '<span class="foco on con-estrella">' + ESTRELLA + '</span>';
    if (e.estado === 'revision') return '<span class="foco on en-revision"></span>';
    return '<span class="foco on ' + (i === 0 ? 'rojo' : i === 1 ? 'ambar' : 'verde') + '"></span>';
  }).join('');
  let lineaRacha = '';
  if (!prox) {
    const r = racha(S, c.id);
    lineaRacha = r >= 2 ? '<p class="racha">Llevás ' + r + ' jornadas seguidas sin observaciones.</p>' : r === 1 ? '<p class="racha">Hoy arranca una racha nueva.</p>' : '';
  }
  const botones = prox
    ? '<button class="btn primario ancho" type="button" data-a="proximo" id="btn-proximo">Ver mi próximo turno</button>'
    : '<button class="btn ancho" type="button" data-a="tab" data-tab="jornadas" id="btn-ver-jornadas">Ver mis jornadas</button>' +
      '<button class="btn ancho" type="button" data-a="tab" data-tab="novedades" id="btn-ir-novedades">Cargar una novedad</button>';
  return '<section class="cierre-ok' + (S.ui.festejo === j.id ? ' festejo' : '') + '">' +
    '<div class="semaforo-v" aria-hidden="true">' + focos + '</div>' +
    '<h2>' + titulo + '</h2>' +
    '<p class="mensaje">' + esc(msj) + '</p>' +
    '<p class="resultado">' + chip(e.estado) + '<span>' + esc(e.detalle) + (j.entrada == null ? ', turno de ' + hm(j.ti) + ' a ' + hm(j.tf) : j.salida == null ? ', con entrada a las ' + hm(j.entrada) : ', de ' + hm(j.entrada) + ' a ' + hm(j.salida)) + ' en ' + esc(sede) + '</span></p>' +
    lineaRacha +
    '<div class="acciones">' + botones + '</div>' +
  '</section>';
}

/* Las semanas que se pueden mirar: desde la primera con datos completos hasta cuatro semanas adelante. */
function semanasCronograma(c) {
  const actual = lunesDe(S.hoy);
  let min;
  if (REAL) {
    /* El servidor manda los turnos desde siete días antes del primero del mes: se muestran solo semanas enteras. */
    const desde = sumarDias(mesDe(S.hoy) + '-01', -7);
    min = dIso(desde) === 1 ? desde : sumarDias(lunesDe(desde), 7);
  } else {
    const fs = S.jornadas.filter(j => j.c === c.id).map(j => j.f).sort();
    min = lunesDe(fs.length ? fs[0] : S.hoy);
  }
  return { actual: actual, min: min < actual ? min : actual, max: sumarDias(actual, 28) };
}
function semanaElegida(c) {
  const r = semanasCronograma(c), l = S.ui.semanaC;
  return l && esFecha(l) && dIso(l) === 1 && l >= r.min && l <= r.max ? l : r.actual;
}
function diaCorto(f) { return DIAS[diaSemana(f)] + ' ' + fechaObj(f).getUTCDate(); }
/* ajeno: la semana de otra persona, vista desde Administración tal como ella la ve en su teléfono. */
function cronogramaHtml(c, ajeno) {
  const r = semanasCronograma(c), lunes = semanaElegida(c), w = semanaColab(S, c.id, lunes);
  const de = ajeno ? ' data-c="' + c.id + '"' : '';
  const esta = lunes === r.actual, dif = diasEntre(r.actual, lunes) / 7;
  const titulo = esta ? 'Esta semana' : dif === -1 ? 'La semana pasada' : dif === 1 ? 'La semana que viene' : dif < 0 ? 'Hace ' + (-dif) + ' semanas' : 'Dentro de ' + dif + ' semanas';
  const luces = w.dias.map(d => {
    const nombre = cap(diaCorto(d.f)) + ': ' + DIA_CRONOGRAMA[d.estado];
    return '<span class="sem-celda">' + (d.estado === 'estrella'
      ? '<span class="luz luz-estrella" role="img" aria-label="' + nombre + '">' + ESTRELLA + '</span>'
      : '<span class="luz luz-' + d.estado + '" role="img" aria-label="' + nombre + '"></span>') + '</span>';
  }).join('');
  const letras = w.dias.map(d => '<span class="sem-dia"' + (d.f === S.hoy ? ' aria-current="date"' : '') + '><b>' + LETRA_DIA[dIso(d.f)] + '</b><span>' + fechaObj(d.f).getUTCDate() + '</span></span>').join('');
  const n = w.tardes.length, lista = enLista(w.tardes.map(diaCorto));
  let nota = '';
  if (w.advertencia) {
    nota = '<p class="nota falta" role="status"><strong>Advertencia por demoras.</strong> ' + (esta ? 'Esta semana' : 'Esa semana') + ' llegaste tarde ' + n + ' días: ' + lista + '.</p>';
  } else if (n && esta) {
    nota = '<p class="nota obs">Llegaste tarde ' + (n === 1 ? 'el ' + lista : n + ' días: ' + lista) + '. Con ' + w.limite + ' llegadas tarde en la semana hay advertencia: el resto de la semana, a horario.</p>';
  } else if (esta && !n && w.dias.some(d => d.estado === 'verde' || d.estado === 'estrella') && !w.dias.some(d => d.estado === 'rojo')) {
    nota = '<p class="nota ok">Hasta ahora, toda la semana a horario. ¡Seguí así!</p>';
  }
  /* Cada horario dice siempre en qué sede es, aunque la persona trabaje en una sola. */
  const filas = w.dias.map(d => {
    const ts = d.turnos.map(t => { const sede = sedeNombre(S, t.sede); return '<p class="det">' + (d.turnos.length > 1 ? chip(t.estado) + ' ' : '') + hm(t.ti) + ' a ' + hm(t.tf) + (sede ? ', ' + esc(sede) : '') + '. ' + esc(t.detalle) + '</p>'; }).join('');
    return '<li class="fila"' + (d.f === S.hoy ? ' aria-current="date"' : '') + '><div class="riel">' + (d.estado === 'libre' ? '<span class="luz luz-libre" role="img" aria-label="Sin turno"></span>' : luz(d.estado)) + '</div>' +
      '<div class="cont"><div class="linea1"><span class="dia">' + cap(diaCorto(d.f)) + pillFeriado(d.f) + '</span>' + (d.f === S.hoy ? '<span class="pill hoy">Hoy</span>' : '') + '</div>' +
      (ts || '<p class="det sin-turno">Sin turnos</p>') + '</div></li>';
  }).join('');
  return '<section class="bloque cronograma-c">' +
    (ajeno ? '' : '<h2 class="titulo-tab">Cronograma</h2>') +
    '<div class="semana-c"><p><b>' + titulo + '</b><span>' + cap(rango(w.lunes, w.domingo)) + '</span></p>' +
      '<div class="botones">' +
        (lunes > r.min ? '<button class="btn chico" type="button" data-a="semana-c" data-d="-7"' + de + ' id="sc-ant">Anterior</button>' : '') +
        (esta ? '' : '<button class="btn chico" type="button" data-a="semana-c" data-d="0"' + de + ' id="sc-hoy">Esta semana</button>') +
        (lunes < r.max ? '<button class="btn chico" type="button" data-a="semana-c" data-d="7"' + de + ' id="sc-sig">Siguiente</button>' : '') +
      '</div></div>' +
    '<div class="sem-luces"><div class="sem-carcasa">' + luces + '</div><div class="sem-dias" aria-hidden="true">' + letras + '</div></div>' +
    '<ul class="leyenda leyenda-c"><li>' + chip('verde') + 'Cumplido</li><li>' + chip('amarillo') + 'Con demora</li><li>' + chip('rojo') + 'Falta</li><li>' + chip('programada') + 'Por venir</li></ul>' +
    nota +
    '<ul class="lista-jornadas lista-semana">' + filas + '</ul>' +
  '</section>';
}

/* Tu mes hasta hoy: las horas que cuentan, las faltas, las llegadas tarde y, si le toca, el presentismo. */
function mesHtml(c) {
  const m = mesPersona(S, c.id, mesDe(S.hoy));
  const dato = (t, v, cls) => '<div' + (cls ? ' class="' + cls + '"' : '') + '><dt>' + t + '</dt><dd>' + v + '</dd></div>';
  let pres = '';
  if (m.regla) {
    const regla = [m.regla.faltas != null ? cuantos(m.regla.faltas, 'falta sin justificar', 'faltas sin justificar') : '', m.regla.tardes != null ? cuantos(m.regla.tardes, 'día con llegada tarde', 'días con llegada tarde') : ''].filter(Boolean).join(' o con ');
    if (m.pierde) pres = '<p class="nota falta">Este mes perdiste el presentismo, por ' + (m.porFaltas ? cuantos(m.faltas.length, 'falta sin justificar', 'faltas sin justificar') : cuantos(m.tardes.length, 'día con llegada tarde', 'días con llegada tarde')) + '.</p>';
    else if (regla) pres = '<p class="nota ok">Por ahora conservás el presentismo. Se pierde con ' + regla + ' en el mes.</p>';
  }
  return '<section class="bloque" id="mi-mes"><h2 class="titulo-tab">Tu mes hasta hoy</h2>' +
    '<dl class="datos-mes">' + dato('Horas', dur(m.horas)) + dato('Turnos', m.turnos) + dato('Faltas', m.faltas.length, m.faltas.length ? 'falta' : '') + dato('Llegadas tarde', m.tardes.length, m.tardes.length ? 'obs' : '') +
      (m.justificadas ? dato('Ausencias', m.justificadas) : '') + (m.extra ? dato('Hora extra', dur(m.extra)) : '') + '</dl>' +
    '<p class="ayuda">Horas que cuentan para tu liquidación, de los turnos ya cerrados. Faltas y llegadas tarde, en días.' +
      (m.revision ? ' ' + (m.revision === 1 ? 'Un turno espera' : m.revision + ' turnos esperan') + ' la revisión de tu supervisor: todavía no ' + (m.revision === 1 ? 'suma' : 'suman') + '.' : '') + '</p>' +
    pres + '</section>';
}
/* Pedir días: vacaciones, franco, licencia o un cambio de turno, y cómo está cada pedido. */
function pedidosColabHtml(c) {
  const d = S.ui.drafts, mios = pedidos(S).filter(p => p.c === c.id && (p.estado === 'pendiente' || p.f >= sumarDias(S.hoy, -90)));
  const lista = mios.map(p => '<li class="pedido"><div><p class="nombre">' + TIPOS_PEDIDO[p.tipo] + ', ' + fechasPedido(p) + '</p>' + (p.texto ? '<p class="sub">' + esc(p.texto) + '</p>' : '') +
      (p.respuesta ? '<p class="sub">Respuesta' + (p.quien ? ' de ' + esc(p.quien) : '') + ': ' + esc(p.respuesta) + '</p>' : '') + '</div>' +
    '<div class="pedido-estado"><span class="pill est-' + p.estado + '">' + ESTADOS_PEDIDO[p.estado] + '</span>' +
      (p.estado === 'pendiente' ? '<button class="enlace" type="button" data-a="pedido-cancelar" data-id="' + p.id + '" id="pc-' + p.id + '">Cancelar</button>' : '') + '</div></li>').join('');
  return '<section class="bloque" id="pedidos"><h2 class="titulo-tab">Pedir días</h2><p class="ayuda">Vacaciones, un franco, una licencia o un cambio de turno. La respuesta llega acá; si te lo aprueban, queda en tu semana.</p>' +
    '<form class="form-pedido" data-form="pedido" novalidate>' +
      '<label class="campo" for="pd-tipo">Qué pedís<select id="pd-tipo" data-draft="pdTipo">' + Object.keys(TIPOS_PEDIDO).map(k => '<option value="' + k + '"' + (k === (d.pdTipo || 'vacaciones') ? ' selected' : '') + '>' + TIPOS_PEDIDO[k] + '</option>').join('') + '</select></label>' +
      '<div class="dos-campos"><label class="campo" for="pd-desde">Desde<input type="date" id="pd-desde" data-draft="pdDesde" value="' + esc(d.pdDesde || '') + '"></label>' +
        '<label class="campo" for="pd-hasta">Hasta<input type="date" id="pd-hasta" data-draft="pdHasta" value="' + esc(d.pdHasta || '') + '"></label></div>' +
      '<label class="campo" for="pd-texto">Detalle<textarea id="pd-texto" data-draft="pdTexto" rows="2" maxlength="280" placeholder="Si es un cambio de turno, contá cuál">' + esc(d.pdTexto || '') + '</textarea></label>' +
      '<p class="error" role="alert">' + esc(S.ui.errores.pedido || '') + '</p>' +
      '<button class="btn primario ancho" type="submit" id="btn-pedido">Enviar el pedido</button></form>' +
    (lista ? '<ul class="pedidos" id="mis-pedidos">' + lista + '</ul>' : '') + '</section>';
}
/* Lo que pidió el equipo y todavía espera respuesta. Nadie responde un pedido propio. */
function pedidosEquipoHtml() {
  const pend = pedidos(S).filter(p => p.estado === 'pendiente').sort((a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0));
  if (!pend.length) return '';
  return '<section class="seccion" id="pedidos-equipo"><h2>Pedidos de días</h2><p class="bajada">Al aprobar vacaciones, un franco o una licencia, queda cargada la ausencia. Un cambio de turno se carga después en Asignaciones.</p><ul class="panel">' +
    pend.map(p => '<li class="renglon"><span class="pill">' + TIPOS_PEDIDO[p.tipo] + '</span><div><p class="nombre">' + esc(nombreCompleto(colab(S, p.c))) + '</p><p class="sub">' + cap(fechasPedido(p)) + '. Lo pidió el ' + fechaMedia(p.f) + '.' + (p.texto ? ' «' + esc(p.texto) + '»' : '') + '</p></div>' +
      (S.yo && S.yo.id === p.c ? '<p class="sub renglon-accion">Lo responde otra persona</p>'
        : '<div class="renglon-accion"><label class="oculto" for="pr-' + p.id + '">Respuesta para ' + esc(colab(S, p.c) ? colab(S, p.c).nombre : '') + '</label><input type="text" id="pr-' + p.id + '" maxlength="200" placeholder="Respuesta, si querés">' +
          '<button class="btn chico primario" type="button" data-a="pedido-aprobar" data-id="' + p.id + '" id="pa-' + p.id + '">Aprobar</button>' +
          '<button class="btn chico" type="button" data-a="pedido-rechazar" data-id="' + p.id + '" id="pn-' + p.id + '">No aprobar</button></div>') + '</li>').join('') +
    '</ul></section>';
}

function jornadasHtml(c) {
  const mes = mesDe(S.hoy);
  const varias = asigsDe(S, c.id).length > 1;
  const js = S.jornadas.filter(j => j.c === c.id && mesDe(j.f) === mes).sort((a, b) => -porInicio(a, b));
  const r = resumenMes(S, c.id, mes), n = racha(S, c.id);
  const filas = js.map(j => {
    const e = ev(S, j);
    let horas = '';
    if (!j.justif && j.entrada != null) {
      const sal = j.rev && j.salidaVal != null ? j.salidaVal : j.salida;
      horas = hm(j.entrada) + ' a ' + (sal == null ? (j.cerrada ? 'sin marcar' : 'en curso') : hm(sal));
    }
    let mas = '';
    if (e.estado === 'rojo' && j.cerrada) {
      if (j.descargo) mas = '<p class="descargo">Tu aviso: ' + esc(j.descargo) + '</p>';
      else if (S.ui.descargo === j.id) {
        mas = '<form class="form-descargo" data-form="descargo" data-j="' + j.id + '" novalidate><label class="oculto" for="descargo-txt">Qué pasó</label>' +
          '<textarea id="descargo-txt" data-draft="descargo" rows="2" maxlength="280" placeholder="Se demoró el colectivo por un corte">' + esc(S.ui.drafts.descargo || '') + '</textarea>' +
          '<p class="error" role="alert">' + esc(S.ui.errores.descargo || '') + '</p>' +
          '<button class="btn chico primario" type="submit" id="btn-descargo">Enviar a mi supervisor</button></form>';
      } else mas = '<button class="enlace" type="button" data-a="abrir-descargo" data-j="' + j.id + '" id="desc-' + j.id + '">Contar qué pasó</button>';
    } else if (e.estado === 'revision') {
      mas = '<p class="descargo">' + (j.salida == null && !j.decl ? 'Avisá desde Hoy a qué hora terminaste.' : 'Tu supervisor define cómo queda.') + '</p>';
    }
    return '<li class="fila"><div class="riel">' + luz(e.estado) + '</div><div class="cont"><div class="linea1"><span class="dia">' + cap(fechaCorta(j.f)) + pillFeriado(j.f) + '</span><span class="horas">' + horas + '</span></div>' +
      (sedeNombre(S, j.sede) ? '<p class="sede-mini">' + esc(sedeNombre(S, j.sede)) + '</p>' : '') + '<p class="det">' + esc(e.detalle) + '</p>' + mas + '</div></li>';
  }).join('');
  return '<section class="bloque">' +
    '<h2 class="titulo-tab">Mis jornadas de ' + nombreMes(S.hoy) + '</h2>' +
    '<ul class="cuentas">' +
      '<li>' + chip('verde', r.verde) + '<span>en verde</span></li>' +
      '<li>' + chip('estrella', r.estrella) + '<span>con estrella</span></li>' +
      '<li>' + chip('amarillo', r.amarillo) + '<span>en amarillo</span></li>' +
      '<li>' + chip('rojo', r.rojo) + '<span>en rojo</span></li>' +
    '</ul>' +
    (n >= 2 ? '<p class="nota ok">Llevás ' + n + ' jornadas seguidas sin observaciones.</p>' : '') +
    (varias ? '<p class="ayuda">Trabajás en más de una sede: cada turno tiene su propia luz.</p>' : '') +
    '<ul class="lista-jornadas">' + filas + '</ul>' +
  '</section>';
}

function novedadesColabHtml(c) {
  const d = S.ui.drafts;
  const tipo = d.novTipo || 'insumos', crit = d.novCrit || 'media';
  const mias = S.novedades.filter(n => n.c === c.id);
  const ids = asigsDe(S, c.id).map(a => a.sede);
  const misSedes = S.sedes.filter(s => ids.indexOf(s.id) >= 0);
  const sedeSel = d.novSede && ids.indexOf(d.novSede) >= 0 ? d.novSede : sedeActual(S, c.id);
  return '<section class="bloque">' +
    '<h2 class="titulo-tab">Novedades</h2>' +
    '<form class="bloque" data-form="novedad" novalidate>' +
      (misSedes.length > 1 ? '<label class="campo" for="nov-sede">¿En qué sede?<select id="nov-sede" data-draft="novSede">' + sedesOp(sedeSel, misSedes) + '</select></label>' : '') +
      '<label class="campo" for="nov-tipo">¿De qué se trata?<select id="nov-tipo" data-draft="novTipo">' +
        Object.keys(TIPOS_NOV).map(k => '<option value="' + k + '"' + (k === tipo ? ' selected' : '') + '>' + TIPOS_NOV[k] + '</option>').join('') + '</select></label>' +
      '<fieldset class="campo"><legend>Urgencia</legend><div class="segmento">' +
        Object.keys(CRITICIDAD).map(k => '<label><input type="radio" name="nov-crit" id="nov-crit-' + k + '" value="' + k + '" data-draft="novCrit"' + (k === crit ? ' checked' : '') + '><span>' + CRITICIDAD[k] + '</span></label>').join('') + '</div></fieldset>' +
      '<label class="campo" for="nov-texto">¿Qué pasó?<textarea id="nov-texto" data-draft="novTexto" rows="3" maxlength="400" placeholder="Se rompió el secador de manos del baño de planta baja">' + esc(d.novTexto || '') + '</textarea></label>' +
      (REAL ? fotosFormHtml() : '<label class="campo" for="nov-foto">Foto, si ayuda a entenderlo<input type="file" id="nov-foto" accept="image/*"></label>') +
      '<p class="error" role="alert">' + esc(S.ui.errores.nov || '') + '</p>' +
      '<button class="btn primario ancho" type="submit" id="btn-nov">Enviar novedad</button>' +
    '</form>' +
    '<h3 class="subtitulo">Mis novedades</h3>' +
    (mias.length ? '<ul class="lista-nov">' + mias.map(n => '<li><div class="linea1"><span class="dia">' + TIPOS_NOV[n.tipo] + '</span><span class="pill est-' + n.estado + '">' + ESTADOS_NOV[n.estado] + '</span></div><p class="det">' + esc(n.texto) + '</p><p class="descargo">' + esc(sedeNombre(S, n.sede)) + ', ' + fechaCorta(n.f) + ' ' + hm(n.m) + (!REAL && n.foto ? '. Con foto: ' + esc(n.foto) : '') + '</p>' + (REAL ? fotosNovedadHtml(n) : '') + '</li>').join('') + '</ul>'
      : '<p class="ayuda">Todavía no cargaste novedades. Cuando veas algo roto o falte un insumo, avisá desde acá.</p>') +
  '</section>';
}

/* Los comunicados que la persona todavía no confirmó, arriba de su día. No interrumpen un fichaje ni el cierre del turno. */
/* Las propuestas de cubrir un turno que le hicieron: arriba de su día, para aceptar o decir que no puede. Si supervisión
   cancela un reemplazo que había aceptado, también lo ve ahí hasta la hora en que empezaba. */
function cuandoReemplazo(x) {
  const j = porId(S, x.j), f = x.f || (j ? j.f : S.hoy), d = diasEntre(S.hoy, f) + Math.floor(x.ti / 1440);
  return (d <= 0 ? 'Hoy' : d === 1 ? 'Mañana' : cap(fechaLarga(sumarDias(S.hoy, d)))) + ' de ' + hm(x.ti) + ' a ' + hm(x.tf) + ' en ' + esc(x.sedeNombre || sedeNombre(S, x.sede));
}
function reemplazoAceptadoTexto(x) {
  const j = porId(S, x.j), f = x.f || (j ? j.f : S.hoy);
  return 'Listo: el turno es tuyo. ' + (diasEntre(S.hoy, f) + Math.floor(x.ti / 1440) > 0 ? 'Ya está en tu cronograma' : 'Ya está en tu día') + ': fichá como siempre al llegar.';
}
function reemplazosHoyHtml(c) {
  if ((REAL && S.ui.fichaje) || S.ui.cierre) return '';
  return (S.reemplazos || []).filter(x => x.c === c.id).map(x => {
    const est = estadoReemplazo(S, x);
    if (est === 'pendiente') return '<section class="comunicado reemplazo" aria-labelledby="re-' + x.id + '" id="reemp-' + x.id + '"><p class="com-de" id="re-' + x.id + '">Te ofrecen cubrir un turno</p>' +
      '<p class="com-texto">' + cuandoReemplazo(x) + '.</p><p class="sub">Te lo ofrece ' + esc(x.porNombre || 'supervisión') + '. Se paga por hora. Si aceptás, el turno queda en tu día y fichás como siempre.</p>' +
      '<div class="botones izq"><button class="btn primario" type="button" data-a="reemplazo-si" data-id="' + x.id + '" id="reemp-si-' + x.id + '">Acepto</button>' +
      '<button class="btn" type="button" data-a="reemplazo-no" data-id="' + x.id + '" id="reemp-no-' + x.id + '">No puedo</button></div></section>';
    if (est === 'cancelado' && !(estadoReemplazo(S, Object.assign({}, x, { estado: 'pendiente' })) === 'vencido'))
      return '<section class="comunicado reemplazo" id="reemp-' + x.id + '"><p class="com-de">Ya no hace falta que cubras el turno</p><p class="com-texto">Supervisión canceló el reemplazo de ' + cuandoReemplazo(x).replace(/^Hoy/, 'hoy').replace(/^Mañana/, 'mañana') + '.</p></section>';
    return '';
  }).join('');
}
function comunicadosHoyHtml(c) {
  if ((REAL && S.ui.fichaje) || S.ui.cierre) return '';
  return comunicadosSinLeer(S, c.id).map(x => '<section class="comunicado" aria-labelledby="com-' + x.id + '"><p class="com-de" id="com-' + x.id + '">Comunicado de ' + esc(autorTexto(x)) + '</p>' +
    '<p class="com-texto">' + esc(x.texto) + '</p><p class="sub">' + cuandoTexto(x) + (x.sede ? '. Para ' + esc(paraQuien(S, x)) : '') + '.</p>' +
    '<button class="btn primario ancho" type="button" data-a="comunicado-leido" data-id="' + x.id + '" id="cl-' + x.id + '">Entendido</button></section>').join('');
}
/* Lo que le mandaron en los últimos meses, para volver a leerlo. */
function comunicadosRecibidosHtml(c) {
  const xs = comunicadosPara(S, c.id).slice(0, 10);
  if (!xs.length) return '';
  return '<section class="bloque" id="mis-comunicados"><h3 class="subtitulo">Comunicados</h3><ul class="lista-nov">' + xs.map(x => {
    const leido = x.leidos.indexOf(c.id) >= 0;
    return '<li><div class="linea1"><span class="dia">' + esc(autorTexto(x)) + '</span>' + (leido ? '' : '<span class="pill est-pendiente">Sin leer</span>') + '</div><p class="det">' + esc(x.texto) + '</p>' +
      '<p class="descargo">' + cuandoTexto(x) + (x.sede ? '. Para ' + esc(paraQuien(S, x)) : '') + '.</p>' +
      (leido ? '' : '<button class="btn chico" type="button" data-a="comunicado-leido" data-id="' + x.id + '" id="cn-' + x.id + '">Entendido</button>') + '</li>';
  }).join('') + '</ul></section>';
}

function capacitacionHtml(c) {
  const r = resumenMes(S, c.id, mesDe(S.hoy));
  const cursos = ['Uso seguro de productos de limpieza', 'Limpieza de áreas críticas', 'Cuidado de máquinas y equipos'];
  return '<section class="bloque">' +
    '<h2 class="titulo-tab">Capacitación</h2>' +
    '<h3 class="subtitulo">Lo que ya suma este mes</h3>' +
    '<ul class="logros">' +
      '<li><b>' + racha(S, c.id) + '</b><span>jornadas seguidas sin observaciones</span></li>' +
      '<li><b>' + r.estrella + '</b><span>estrellas por horas extra verificadas</span></li>' +
      '<li><b>' + r.cerradasPorColab + ' de ' + r.conEntrada + '</b><span>turnos cerrados por vos</span></li>' +
    '</ul>' +
    '<h3 class="subtitulo">Cursos</h3>' +
    '<ul class="lista-nov cursos">' + cursos.map(t => '<li><div class="linea1"><span class="dia">' + t + '</span></div><p class="sin-material">Todavía sin material.</p></li>').join('') + '</ul>' +
  '</section>';
}

function guiaHtml(c) {
  const ts = tramosHoy(S, c.id).filter(j => !j.justif);
  const act = tramoActual(S, c.id) || ultimoCerrado(S, c.id);
  const a0 = asigsDe(S, c.id).filter(a => a.activa)[0];
  const corr = act ? 1440 * diasEntre(act.f, S.hoy) : 0;
  const ti = (act ? act.ti : a0 ? a0.ti : 480) - corr, tf = (act ? act.tf : a0 ? a0.tf : 840) - corr;
  const boton = (min, id) => min >= S.ahora && min <= 1439 ? '<button class="btn chico" type="button" data-a="hora" data-min="' + min + '" id="' + id + '">Poner ' + hm(min) + '</button>' : '';
  const sig = ts.find(j => !j.cerrada && j.entrada == null) || null;
  const sigMin = sig ? sig.ti - 1440 * diasEntre(sig.f, S.hoy) : -1;
  let dos = '';
  if (new Set(ts.map(j => j.sede)).size > 1) {
    dos = '<li><h3>Dos sedes en un día</h3><p>Hoy ' + esc(c.nombre) + ' tiene turnos en ' + Array.from(new Set(ts.map(j => j.sede))).map(id => esc(sedeNombre(S, id))).join(' y ') + '. Cerrá el primero' + (sig ? ', llevá el reloj a las ' + hm(sig.ti) : '') + ' y marcá la entrada en la otra sede. Cada turno tiene su propia luz.</p>' + (sig ? boton(sigMin, 'pr-sede') : '') + '</li>';
  }
  const noct = S.asigs.find(a => a.activa && a.tf > 1440);
  const noche = noct ? '<li><h3>Turno de noche</h3><p>' + esc(colab(S, noct.c).nombre) + ' trabaja de ' + hm(noct.ti) + ' a ' + hm(noct.tf) + ', ' + listaDias(noct.dias) + '. Elegí su teléfono un día que le toque, marcá la entrada y pasá al día siguiente: el turno sigue abierto y se cierra a la mañana.</p></li>' : '';
  return '<h2>Probá el recorrido del colaborador</h2>' +
    '<label class="campo campo-linea" for="sel-colab">Este teléfono es de<select id="sel-colab">' +
      activos(S).map(x => {
        const as = asigsDe(S, x.id).filter(a => a.activa);
        return '<option value="' + x.id + '"' + (x.id === c.id ? ' selected' : '') + '>' + esc(nombreCompleto(x)) + ', ' + (as.length > 1 ? as.length + ' sedes' : hm(as[0].ti) + ' a ' + hm(as[0].tf)) + '</option>';
      }).join('') + '</select></label>' +
    '<ul class="pruebas">' +
      '<li><h3>Cerrar a horario</h3><p>Con el reloj cerca de las ' + hm(tf) + ', tocá Cerrar jornada y confirmá tus horas.</p></li>' +
      dos +
      '<li><h3>Quedarse de más</h3><p>Llevá el reloj a las ' + hm(tf + 80) + ' y cerrá. El turno pasa a control excedente y aparece en Supervisor.</p>' + boton(tf + 80, 'pr-extra') + '</li>' +
      '<li><h3>Olvidar la salida</h3><p>Sin cerrar, pasá al día siguiente. El sistema cierra solo y la app pregunta a qué hora terminaste.</p></li>' +
      '<li><h3>Llegar tarde</h3><p>En un día nuevo, poné las ' + hm(ti + 12) + ' antes de marcar la entrada y queda en amarillo. Con más de ' + S.P.rojo + ' minutos, en rojo.</p>' + boton(ti + 12, 'pr-tarde') + '</li>' +
      noche +
    '</ul>' +
    '<p class="ayuda">El QR y la ubicación están simulados. Los datos son de ejemplo y se guardan solo en este navegador. El resto del equipo ficha solo a medida que avanza el reloj.</p>';
}

/* ---------- Supervisor ---------- */

function casoHtml(j) {
  const c = colab(S, j.c), a = asig(S, j.a), k = S.ui.casos[j.id] || {};
  const sinSalida = j.salida == null;
  const hayExc = sinSalida || j.salida - j.tf > S.P.margen;
  const ops = hayExc ? [['extra', 'Fue hora extra'], ['olvido', 'Olvidó marcar la salida']] : [['ajuste', 'Corregir la salida'], ['ok', 'Mantener el registro']];
  let que = k.que;
  if (!ops.some(o => o[0] === que)) que = hayExc ? (sinSalida || (j.decl && j.decl.tipo === 'olvido') ? 'olvido' : 'extra') : 'ajuste';
  let hora = k.hora;
  if (hora == null) {
    const dicha = j.decl && j.decl.hora != null ? j.decl.hora : null;
    if (que === 'extra') hora = sinSalida ? (dicha != null && dicha > j.tf ? dicha : j.tf + 60) : j.salida;
    else if (que === 'olvido') hora = dicha != null ? dicha : j.tf;
    else hora = j.salida;
  }
  const min = minutosDelDia(S, j.c, j.f), tope = topeDelDia(S, j.c, j.f);
  return '<li class="caso">' +
    '<div class="caso-quien"><p class="nombre">' + esc(nombreCompleto(c)) + '</p><p class="sub">' + cap(fechaLarga(j.f)) + '<br>' + esc(sedeNombre(S, j.sede)) + '</p><p><span class="pill">' + modTexto(a ? a.modalidad : 'fijo') + '</span>' + pillFeriado(j.f) + '</p></div>' +
    '<dl class="caso-datos">' +
      '<div><dt>Turno asignado</dt><dd>' + hm(j.ti) + ' a ' + hm(j.tf) + '</dd></div>' +
      '<div><dt>Entrada</dt><dd>' + hm(j.entrada) + '</dd></div>' +
      '<div><dt>Salida registrada</dt><dd>' + (sinSalida ? 'Sin marcar' : hm(j.salida)) + '</dd></div>' +
      '<div><dt>Tiempo de más</dt><dd>' + (sinSalida ? 'Sin dato, cierre automático' : j.salida > j.tf ? dur(j.salida - j.tf) : 'Ninguno') + '</dd></div>' +
      '<div class="ancho"><dt>Dice el colaborador</dt><dd>' + esc(declTexto(j)) + '</dd></div>' +
      (min > tope * 60 ? '<div class="ancho"><dt>Tope diario</dt><dd>Con este registro suma ' + dur(min) + ' ese día, por encima del tope de ' + tope + ' h.</dd></div>' : '') +
    '</dl>' +
    '<form class="caso-form" data-form="resolver" data-j="' + j.id + '" novalidate>' +
      '<fieldset><legend>Qué pasó</legend>' +
        ops.map(o => '<label class="radio"><input type="radio" name="que-' + j.id + '" id="que-' + j.id + '-' + o[0] + '" value="' + o[0] + '" data-caso="' + j.id + '" data-campo="que"' + (o[0] === que ? ' checked' : '') + '><span>' + o[1] + '</span></label>').join('') +
      '</fieldset>' +
      '<label class="linea" for="val-' + j.id + '">Salida validada<input type="time" id="val-' + j.id + '" data-caso="' + j.id + '" data-campo="hora" value="' + hm(hora) + '"' + (que === 'ok' ? ' disabled' : '') + '></label>' +
      '<p class="error" role="alert">' + esc(k.error || '') + '</p>' +
      '<button class="btn chico primario" type="submit" id="res-' + j.id + '">Resolver</button>' +
    '</form>' +
  '</li>';
}

function detalleHtml(j) {
  const c = colab(S, j.c), e = ev(S, j), p = [], fer = feriadoEl(S, j.f);
  p.push('<strong>' + esc(nombreCompleto(c)) + ', ' + fechaLarga(j.f) + '.</strong> ' + esc(e.detalle) + '.');
  if (!j.justif) {
    p.push('Turno de ' + hm(j.ti) + ' a ' + hm(j.tf) + ' en ' + esc(sedeNombre(S, j.sede)) + '.');
    if (fer) p.push((fer.tipo === 'feriado' ? 'Feriado: ' : 'Día no laborable: ') + esc(fer.nombre) + '.');
    if (j.entrada != null) p.push('Entrada ' + hm(j.entrada) + ' (' + (METODO[j.metodoIn] || METODO.qr) + (REAL ? esc(evidenciaTexto(j.ubiIn)) : '') + ').');
    if (j.cerrada && j.entrada != null) p.push(j.salida == null ? (j.metodoOut === 'declarada' ? 'Salida sin marcar: la persona avisó la hora.' : 'Salida sin marcar (cierre automático).') : 'Salida ' + hm(j.salida) + ' (' + (METODO[j.metodoOut] || METODO.qr) + (REAL ? esc(evidenciaTexto(j.ubiOut)) : '') + ').');
    if (j.rev && j.salidaVal != null && j.salidaVal !== j.salida) p.push('Salida validada por supervisión: ' + hm(j.salidaVal) + '.');
    if (j.decl) p.push('Declaración: ' + esc(declTexto(j)));
    if (j.descargo) p.push('Aviso del colaborador: ' + esc(j.descargo));
  }
  const boton = horasBoton(j, 'detalle');
  return '<div class="detalle" id="detalle-jornada"><p>' + p.join(' ') + '</p>' + (boton ? '<p class="detalle-accion">' + boton + '</p>' : '') + horasForm(j, 'detalle') + '</div>';
}

/* Carga manual de horas: se abre debajo de la inasistencia o del detalle del turno, uno por vez. */
function horasAbierto(j, donde) { const k = S.ui.horas; return !!(k && k.j === j.id && k.donde === donde); }
function horasBoton(j, donde, texto) {
  if (!horasEditables(S, j) || horasAbierto(j, donde)) return '';
  return '<button class="btn chico" type="button" data-a="horas-abrir" data-j="' + j.id + '" data-donde="' + donde + '" id="ha-' + donde + '-' + j.id + '">' + (texto || 'Cargar horas a mano') + '</button>';
}
function horasForm(j, donde) {
  const ed = horasEditables(S, j);
  if (!ed || !horasAbierto(j, donde)) return '';
  const k = S.ui.horas, id = j.id;
  const entVal = k.entrada != null ? k.entrada : j.entrada != null ? j.entrada : j.ti;
  const salVal = k.salida !== undefined ? k.salida : j.salida != null ? j.salida : ed.salidaOpcional && relDe(S, j) < j.tf ? null : j.tf;
  const hora = v => (v == null ? '' : hm(v));
  return '<form class="horas-form" data-form="horas" data-j="' + id + '" novalidate>' +
    '<p>Para el turno en que no pudo fichar. Queda registrado que lo cargaste vos y por qué.</p>' +
    (ed.entrada ? '<label for="hr-in-' + id + '">Entrada<input type="time" id="hr-in-' + id + '" value="' + hora(entVal) + '"></label>'
      : '<p class="horas-fija">Entrada ' + hm(j.entrada) + ', marcada por la persona.</p>') +
    (ed.salida ? '<label for="hr-out-' + id + '">Salida<input type="time" id="hr-out-' + id + '" value="' + hora(salVal) + '"' + (ed.salidaOpcional ? ' aria-describedby="hr-nota-' + id + '"' : '') + '></label>'
      : '<p class="horas-fija">Salida ' + hm(j.salida) + ', marcada por la persona.</p>') +
    '<label for="hr-mot-' + id + '">Motivo<select id="hr-mot-' + id + '">' + Object.keys(MOTIVOS_HORAS).map(m => '<option value="' + m + '"' + (m === k.motivo ? ' selected' : '') + '>' + MOTIVOS_HORAS[m] + '</option>').join('') + '</select></label>' +
    (ed.salida && ed.salidaOpcional ? '<p class="sub" id="hr-nota-' + id + '">Si todavía está trabajando, dejá la salida vacía: la marca después.</p>' : '') +
    '<p class="error" role="alert">' + esc(k.error || '') + '</p>' +
    '<div class="botones"><button class="btn chico primario" type="submit" id="hr-ok-' + id + '">Guardar horas</button><button class="btn chico" type="button" data-a="horas-cerrar" id="hr-no-' + id + '">Cancelar</button></div>' +
  '</form>';
}
/* Lo que la persona escribió en el formulario de horas, en minutos del día (null si quedó vacío). */
function leerHoras(f) {
  const id = f.dataset.j, v = x => { const el = document.getElementById(x + id); return el ? el.value : ''; };
  const n = x => { const t = v(x); return t ? aMin(t) : null; };
  return { entrada: n('hr-in-'), salida: n('hr-out-'), motivo: v('hr-mot-') };
}

function tableroHtml() {
  const mes = mesDe(S.hoy);
  const delMes = S.jornadas.filter(j => mesDe(j.f) === mes);
  const dias = Array.from(new Set(delMes.map(j => j.f))).sort();
  const n = dias.length;
  let h = '<div class="tablero-wrap"><div class="tablero" style="grid-template-columns:max-content repeat(' + n + ',30px)"><div></div>' +
    dias.map(f => {
      const fer = feriadoEl(S, f);
      return '<div class="t-dia' + (fer ? ' fer' : '') + '" title="' + cap(fechaLarga(f)) + (fer ? ', ' + esc(fer.nombre) : '') + '"><span>' + LETRA_DIA[dIso(f)] + '</span>' + fechaObj(f).getUTCDate() + '</div>';
    }).join('');
  for (const c of S.colabs) {
    for (const a of asigsDe(S, c.id)) {
      const mapa = {};
      for (const j of delMes) if (j.a === a.id) mapa[j.f] = j;
      if (!Object.keys(mapa).length) continue;
      h += '<div class="t-nombre">' + esc(nombreCompleto(c)) + '<span>' + esc(sedeNombre(S, a.sede)) + ', ' + hm(a.ti) + ' a ' + hm(a.tf) + '</span></div>' + dias.map((f, i) => {
        const j = mapa[f], cls = 't-celda' + (i === 0 ? ' pri' : '') + (i === n - 1 ? ' ult' : '');
        if (!j) return '<div class="' + cls + '"></div>';
        const e = ev(S, j);
        return '<div class="' + cls + '"><button type="button" class="t-luz" data-a="detalle" data-j="' + j.id + '" id="tl-' + j.id + '" aria-pressed="' + (S.ui.detalle === j.id) + '" aria-label="' + esc(nombreCompleto(c) + ', ' + sedeNombre(S, a.sede) + ', ' + fechaLarga(f) + ': ' + e.detalle) + '">' + luz(e.estado) + '</button></div>';
      }).join('');
    }
  }
  h += '</div></div>';
  h += '<ul class="leyenda">' +
    '<li>' + chip('verde') + 'Correcto</li><li>' + chip('estrella') + 'Hora extra verificada</li><li>' + chip('amarillo') + 'Con observación</li>' +
    '<li>' + chip('rojo') + 'Inasistencia o demora mayor a ' + S.P.rojo + ' min</li><li>' + chip('revision') + 'En revisión</li><li>' + chip('justificada') + 'Justificada</li><li>' + chip('en_curso') + 'En curso</li>' +
    '<li><span class="t-dia fer muestra">F</span>Feriado o día no laborable</li></ul>';
  const jd = S.ui.detalle ? porId(S, S.ui.detalle) : null;
  h += jd ? detalleHtml(jd) : '<p class="detalle" id="detalle-jornada">Tocá una luz para ver el detalle de ese turno.</p>';
  return h;
}

/* Secciones que se pliegan. En la computadora arrancan abiertas y en el teléfono plegadas; lo que cada persona abre o
   pliega queda así en ese equipo (S.ui.abiertas guarda solo lo que difiere de cómo arranca). */
function anchoGrande() { try { return window.matchMedia('(min-width: 901px)').matches; } catch (e) { return true; } }
function abierta(id) { const a = S.ui.abiertas || {}; return Object.prototype.hasOwnProperty.call(a, id) ? a[id] : anchoGrande(); }
function plegable(id, titulo, dato, cuerpo) {
  return '<details class="plegable" id="' + id + '"' + (abierta(id) ? ' open' : '') + '><summary><h3>' + titulo + '</h3>' + (dato ? '<span class="pl-dato">' + dato + '</span>' : '') + '</summary>' +
    '<div class="pl-cuerpo">' + cuerpo + '</div></details>';
}
function porNombreSede(a, b) { return sedeNombre(S, a).localeCompare(sedeNombre(S, b), 'es') || (a < b ? -1 : a > b ? 1 : 0); }

/* Lo urgente, por sede: quién no llegó y, en la versión real, los fichajes para revisar. */
function urgenteHtml(sinIng) {
  const grupos = {}, g = id => grupos[id] || (grupos[id] = { faltan: [], marcas: [] });
  for (const j of sinIng) g(j.sede).faltan.push(j);
  if (REAL) for (const m of S.marcas || []) g(m.sede).marcas.push(m);
  const ids = Object.keys(grupos).sort(porNombreSede);
  const hayMarcas = ids.some(id => grupos[id].marcas.length);
  const cuerpo = ids.map(id => '<div class="urg-sede"><h3>' + esc(sedeNombre(S, id)) + '</h3><ul>' +
    grupos[id].faltan.map(faltaRenglon).join('') + grupos[id].marcas.map(m => marcaRenglon(m)).join('') + '</ul></div>').join('');
  return '<section class="seccion" id="urgente"><h2>Ahora en las sedes</h2>' +
    (cuerpo ? '<p class="bajada">Quién no llegó' + (hayMarcas ? ' y los fichajes para revisar: hechos lejos de la sede, desde un teléfono que no es el de la persona o guardados sin señal sin poder comprobarlos. Si anulás uno, esa marca se borra y el turno vuelve a esperarla' : '') + '.</p><div class="panel urgente">' + cuerpo + '</div>'
      : '<p class="panel vacio">Nadie con demora' + (REAL ? ' y ningún fichaje para revisar' : '') + '. Todo en orden.</p>') + '</section>';
}
function faltaRenglon(j) {
  const e = ev(S, j);
  return '<li class="renglon">' + chip(e.estado) + '<div><p class="nombre">' + esc(nombreCompleto(colab(S, j.c))) + '</p><p class="sub">Turno de ' + hm(j.ti) + ' a ' + hm(j.tf) + (j.f !== S.hoy ? ', desde ayer' : '') + '. ' + esc(e.detalle) + '.' + cubreTexto(j) + '</p></div>' +
    '<div class="renglon-accion"><button class="btn chico" type="button" data-a="asistido" data-j="' + j.id + '" id="ur-' + j.id + '">Fichar entrada</button>' + cubrirBoton(j, 'ur-cub') + '</div></li>';
}

/* ---------- Quién puede cubrir una falta ---------- */
/* Se busca reemplazo para quien no llegó o tiene una ausencia hoy, mientras quede media hora o más de su turno. */
function sePuedeCubrir(j) { return !!(j && (ev(S, j).enVivo || j.justif) && ventanaReemplazo(S, j)); }
function cubreTexto(j) {
  const x = cubiertoPor(S, j.id);
  return x ? ' Lo cubre ' + esc(nombreCompleto(colab(S, x.c))) + ' de ' + hm(x.ti) + ' a ' + hm(x.tf) + '.' : '';
}
function cubrirBoton(j, pre) {
  const cub = cubiertoPor(S, j.id);
  if (!cub && !sePuedeCubrir(j)) return '';
  return '<button class="btn chico" type="button" data-a="cubrir" data-j="' + j.id + '" id="' + pre + '-' + j.id + '">' + (cub ? 'Ver el reemplazo' : 'Buscar quién cubra') + '</button>';
}
/* El horario del reemplazo: el que escribió supervisión o, si no, desde que alguien puede llegar hasta el fin del turno. */
function horarioCubrir(j) {
  const d = S.ui.drafts, w = ventanaReemplazo(S, j) || { ti: j.ti, tf: j.tf };
  const leer = (v, def) => { if (!v) return def; const m = aMin(v); return m == null ? NaN : aRel(j, m); };
  return { ti: leer(d.cubDesde, w.ti), tf: leer(d.cubHasta, w.tf) };
}
/* Si una asignación es un reemplazo de un día, a quién cubre y cuándo. */
function reemplazoTexto(a) {
  if (!a || !a.reemplaza) return '';
  const o = porId(S, a.reemplaza), q = o ? colab(S, o.c) : null;
  return q ? 'reemplazo de ' + nombreCompleto(q) + ' el ' + fechaMedia(a.desde) : 'reemplazo del ' + fechaMedia(a.desde);
}
/* Un reemplazo empezó cuando la persona registró la entrada de ese turno (o el turno ya se cerró). */
function reemplazoEmpezado(x) {
  const t = x.a ? S.jornadas.find(y => y.a === x.a) : null;
  return !!(t && (t.entrada != null || t.cerrada));
}
const ESTADO_CORTO = { pendiente: 'Esperando', aceptado: 'Cubre', rechazado: 'No puede', cubierto: 'Ya cubierto', retirado: 'Retirada', cancelado: 'Cancelado', vencido: 'Venció' };
const ESTADO_PILL = { pendiente: 'est-pendiente', aceptado: 'est-aprobado', rechazado: 'est-rechazado', vencido: 'est-rechazado' };
function propuestaRenglon(x) {
  const est = estadoReemplazo(S, x);
  let acc = '<span></span>';
  if (est === 'pendiente') acc = '<div class="renglon-accion"><button class="btn chico" type="button" data-a="cubrir-retirar" data-id="' + x.id + '" id="cub-ret-' + x.id + '">Retirar</button></div>';
  else if (est === 'aceptado' && !reemplazoEmpezado(x)) acc = '<div class="renglon-accion">' + (S.ui.cubCancelar === x.id
    ? '<button class="btn chico primario" type="button" data-a="cubrir-cancelar-si" data-id="' + x.id + '" id="cub-can-si">Sí, cancelar</button><button class="btn chico" type="button" data-a="cubrir-cancelar-no" id="cub-can-no">No</button>'
    : '<button class="btn chico" type="button" data-a="cubrir-cancelar" data-id="' + x.id + '" id="cub-can-' + x.id + '">Cancelar el reemplazo</button>') + '</div>';
  return '<li class="renglon dos" id="cub-p-' + x.id + '"><div><p class="nombre">' + esc(nombreCompleto(colab(S, x.c))) + '<span class="pill ' + (ESTADO_PILL[est] || '') + '">' + ESTADO_CORTO[est] + '</span></p>' +
    '<p class="sub">De ' + hm(x.ti) + ' a ' + hm(x.tf) + '. ' + TEXTO_REEMPLAZO[est] + '.' + (x.porNombre ? ' Se lo ofreció ' + esc(x.porNombre) + '.' : '') +
    (S.ui.cubCancelar === x.id ? ' Su turno se quita y le avisamos.' : '') + '</p></div>' + acc + '</li>';
}
function candidatoRenglon(k, todas) {
  const u = todas.filter(x => x.c === k.c.id).pop(), est = u ? estadoReemplazo(S, u) : '';
  const antes = est === 'rechazado' ? ' Antes dijo que no podía.' : est === 'vencido' ? ' No respondió a tiempo.' : '';
  const acc = est === 'pendiente' ? '<span class="pill est-pendiente">Esperando respuesta</span>'
    : '<button class="btn chico primario" type="button" data-a="cubrir-ofrecer" data-c="' + k.c.id + '" id="cub-of-' + k.c.id + '">' + (u ? 'Ofrecer de nuevo' : 'Ofrecer') + '</button>';
  return '<li class="renglon dos" id="cub-c-' + k.c.id + '"><div><p class="nombre">' + esc(nombreCompleto(k.c)) + (k.conoce ? '<span class="pill">Conoce la sede</span>' : '') + '</p>' +
    '<p class="sub">' + esc(motivoReemplazo(S, k, porId(S, S.ui.cubrir))) + antes + '</p></div><div class="renglon-accion">' + acc + '</div></li>';
}
/* Quién está libre en el horario elegido. Se vuelve a armar sola al cambiar el horario, sin tocar los campos. */
function cubrirResultadoHtml(j) {
  const hr = horarioCubrir(j), err = errorHorarioReemplazo(S, j, hr.ti, hr.tf);
  let h = '';
  if (err) h += '<p class="error" role="alert">' + esc(err) + '</p>';
  else {
    const cs = candidatosReemplazo(S, j, hr.ti, hr.tf), todas = reemplazosDe(S, j.id);
    h += '<h3 class="subtitulo">Libres en ese horario</h3>' + (cs.length
      ? '<ul class="panel" id="cub-candidatos">' + cs.map(k => candidatoRenglon(k, todas)).join('') + '</ul>'
      : '<p class="panel vacio">No hay nadie libre en ese horario. Probá con un horario más corto.</p>');
  }
  const admin = !REAL || (S.yo && S.yo.rol === 'admin'), base = asig(S, j.a);
  return h + '<p class="nota info">' + (admin && base && base.valor
    ? 'Quien acepta cobra por hora: ' + ARS.format(valorReemplazo(S, base, j.f)) + ' la hora, lo que vale una hora de este turno. Se puede cambiar en Asignaciones.'
    : 'Quien acepta cobra por hora lo que vale una hora de este turno. Administración lo puede cambiar.') +
    ' A cada persona le llega la propuesta, y la primera que acepta se queda con el turno.</p>';
}
function cubrirHtml() {
  const j = S.ui.cubrir ? porId(S, S.ui.cubrir) : null;
  if (!j) return '';
  const c = colab(S, j.c), cub = cubiertoPor(S, j.id), w = ventanaReemplazo(S, j), d = S.ui.drafts;
  const todas = reemplazosDe(S, j.id), orden = todas.slice().reverse().sort((a, b) => (b.estado === 'aceptado') - (a.estado === 'aceptado'));
  let h = '<section class="seccion cubrir" id="cubrir" aria-labelledby="cubrir-titulo"><div class="cubrir-cabeza"><h2 id="cubrir-titulo" tabindex="-1">Quién puede cubrir a ' + esc(nombreCompleto(c)) + '</h2>' +
    '<button class="btn chico" type="button" data-a="cubrir-cerrar" id="cubrir-cerrar">Cerrar</button></div>' +
    '<p class="bajada">' + esc(sedeNombre(S, j.sede)) + ', turno de ' + hm(j.ti) + ' a ' + hm(j.tf) + (j.f !== S.hoy ? ', desde ayer' : '') + '. ' + esc(ev(S, j).detalle) + '.</p>';
  if (cub) h += '<p class="nota ok" id="cub-cubierto">Lo cubre ' + esc(nombreCompleto(colab(S, cub.c))) + ' de ' + hm(cub.ti) + ' a ' + hm(cub.tf) + '. ' +
    (diasEntre(S.hoy, j.f) + Math.floor(cub.ti / 1440) > 0 ? 'Su turno ya está en su cronograma' : 'Su turno ya está en el equipo de hoy') + ' y ficha como siempre.</p>';
  else if (!w) h += '<p class="panel vacio">Este turno ya no se puede cubrir: le queda menos de media hora.</p>';
  else h += '<div class="cub-horario"><label class="campo" for="cub-desde">Desde<input type="time" id="cub-desde" data-draft="cubDesde" value="' + esc(d.cubDesde || hm(w.ti)) + '"></label>' +
      '<label class="campo" for="cub-hasta">Hasta<input type="time" id="cub-hasta" data-draft="cubHasta" value="' + esc(d.cubHasta || hm(w.tf)) + '"></label></div>' +
      '<div id="cub-resultado">' + cubrirResultadoHtml(j) + '</div>';
  if (orden.length) h += '<h3 class="subtitulo">Propuestas</h3><ul class="panel" id="cub-propuestas">' + orden.map(propuestaRenglon).join('') + '</ul>';
  return h + '</section>';
}

/* El equipo de hoy, una lista por sede con sus luces. */
function resumenSedeHoy(js) {
  const n = { curso: 0, falta: 0, viene: 0, fin: 0, inas: 0, just: 0 };
  for (const j of js) {
    const e = ev(S, j);
    if (e.estado === 'justificada') n.just++;
    else if (e.enVivo) n.falta++;
    else if (e.estado === 'programada') n.viene++;
    else if (e.estado === 'en_curso') n.curso++;
    else if (e.inasistencia) n.inas++;
    else n.fin++;
  }
  return [n.curso ? n.curso + ' trabajando' : '', n.falta ? n.falta + ' sin ingresar' : '', n.viene ? n.viene + ' por venir' : '',
    n.fin ? cuantos(n.fin, 'terminó', 'terminaron') : '', n.inas ? cuantos(n.inas, 'faltó', 'faltaron') : '', n.just ? cuantos(n.just, 'con ausencia', 'con ausencia') : ''].filter(Boolean).join(', ');
}
function personaHoyRenglon(j) {
  const e = ev(S, j);
  let marcas = '';
  if (!j.justif && j.entrada != null) {
    marcas = ' Entrada ' + hm(j.entrada) + (j.metodoIn === 'supervisor' ? ', por supervisión' : '') + (REAL ? respaldoCorto(j.ubiIn) : '');
    if (j.salida != null) marcas += '; salida ' + hm(j.salida) + (j.metodoOut === 'supervisor' ? ', por supervisión' : '') + (REAL ? respaldoCorto(j.ubiOut) : '');
    else if (j.cerrada) marcas += '; salida sin marcar';
    marcas += '.';
  }
  const cubrir = cubrirBoton(j, 'eq-cub');
  const accion = !j.cerrada && !j.justif ? '<div class="renglon-accion"><button class="btn chico" type="button" data-a="asistido" data-j="' + j.id + '" id="asis-' + j.id + '">' + (j.entrada == null ? 'Fichar entrada' : 'Fichar salida') + '</button>' + cubrir + '</div>'
    : cubrir ? '<div class="renglon-accion">' + cubrir + '</div>' : '<span></span>';
  const ra = asig(S, j.a), cubre = ra && ra.reemplaza ? reemplazoTexto(ra) : '';
  return '<li class="renglon">' + chip(e.estado) + '<div><p class="nombre">' + esc(nombreCompleto(colab(S, j.c))) + '</p><p class="sub">' + hm(j.ti) + ' a ' + hm(j.tf) + (j.f !== S.hoy ? ', desde ayer' : '') + '. ' + esc(e.detalle) + '.' + marcas +
    cubreTexto(j) + (cubre ? ' Es ' + esc(cubre) + '.' : '') + '</p></div>' + accion + '</li>';
}
function equipoHoyHtml(hoyJs) {
  const porSede = {};
  for (const j of hoyJs) (porSede[j.sede] = porSede[j.sede] || []).push(j);
  const ids = Object.keys(porSede).sort(porNombreSede);
  return '<section class="seccion" id="equipo-hoy"><h2>Equipo de hoy</h2>' + (ids.length
    ? '<div class="plegables">' + ids.map(id => {
        const js = porSede[id];
        const luces = '<span class="chip-luz luces-sede" aria-hidden="true">' + js.slice(0, 12).map(j => luz(ev(S, j).estado)).join('') + (js.length > 12 ? '<b>+' + (js.length - 12) + '</b>' : '') + '</span>';
        return plegable('pl-eq-' + id, esc(sedeNombre(S, id)), luces + '<span>' + resumenSedeHoy(js) + '</span>', '<ul class="panel">' + js.map(personaHoyRenglon).join('') + '</ul>');
      }).join('') + '</div>'
    : '<p class="panel vacio">No hay turnos asignados hoy.</p>') + '</section>';
}

/* Comunicados al equipo: se mandan a todo el personal o a una sede, y cada persona confirma que lo leyó. */
function autorTexto(x) { return x.autor ? x.quien + ', ' + (ROL_TEXTO[x.rolAutor] || 'supervisión') : x.quien; }
function cuandoTexto(x) { return (x.f === S.hoy ? 'Hoy' : x.f === sumarDias(S.hoy, -1) ? 'Ayer' : cap(fechaLarga(x.f))) + ' a las ' + hm(x.m); }
function puedeRetirar(x) { return !REAL || !!(S.yo && (S.yo.rol === 'admin' || x.autor === S.yo.id)); }
function comunicadosSupHtml() {
  const d = S.ui.drafts, lista = comunicados(S), yoId = REAL && S.yo ? S.yo.id : '';
  const sedes = S.sedes.filter(s => s.activa !== false).slice().sort((a, b) => porNombreSede(a.id, b.id));
  const sel = d.coSede && sedes.some(s => s.id === d.coSede) ? d.coSede : '';
  const op = (v, t) => '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + t + '</option>';
  const cuantas = sede => cuantos(destinatarios(S, sede, yoId).length, 'persona', 'personas');
  const form = '<form class="form-comunicado panel relleno" data-form="comunicado" novalidate>' +
    '<label class="campo" for="co-sede">Para<select id="co-sede" data-draft="coSede">' + op('', 'Todo el personal (' + cuantas('') + ')') + sedes.map(s => op(s.id, esc(s.nombre) + ' (' + cuantas(s.id) + ')')).join('') + '</select></label>' +
    '<label class="campo" for="co-texto">Mensaje<textarea id="co-texto" data-draft="coTexto" rows="3" maxlength="500" placeholder="El lunes a las 9 llega el camión de insumos.">' + esc(d.coTexto || '') + '</textarea></label>' +
    '<p class="error" role="alert">' + esc(S.ui.errores.comunicado || '') + '</p>' +
    '<button class="btn primario" type="submit" id="btn-comunicado">Mandar el comunicado</button></form>';
  const items = lista.map(x => {
    const falta = faltanLeer(x), total = x.destinos.length, leyeron = total - falta.length;
    let estado = x.retirado ? 'Retirado.' : !falta.length ? (total === 1 ? 'Ya lo leyó.' : 'Lo leyeron todos.') : !leyeron ? 'Todavía no lo leyó nadie.' : (leyeron === 1 ? 'Lo leyó 1' : 'Lo leyeron ' + leyeron) + ' de ' + total + '.';
    if (!x.retirado && falta.length) {
      const nombres = falta.map(id => nombreCompleto(colab(S, id)) || 'alguien que ya no figura');
      estado += ' Falta que lo ' + (falta.length === 1 ? 'lea ' : 'lean ') + enLista(nombres.length > 6 ? nombres.slice(0, 5).concat([(nombres.length - 5) + ' más']) : nombres) + '.';
    }
    const conf = S.ui.retirar === x.id;
    const accion = x.retirado || !puedeRetirar(x) ? '<span></span>' : '<div class="renglon-accion">' + (conf
      ? '<span class="sub">¿Retirarlo? Deja de verse para quien no lo leyó.</span><button class="btn chico primario" type="button" data-a="comunicado-retirar-si" data-id="' + x.id + '" id="cr-si-' + x.id + '">Sí, retirar</button><button class="btn chico" type="button" data-a="comunicado-retirar-no" id="cr-no-' + x.id + '">No</button>'
      : '<button class="btn chico" type="button" data-a="comunicado-retirar" data-id="' + x.id + '" id="cr-' + x.id + '">Retirar</button>') + '</div>';
    return '<li class="renglon dos' + (x.retirado ? ' retirado' : '') + '" id="co-' + x.id + '"><div><p class="nombre">Para ' + esc(paraQuien(S, x)) + '</p><p class="com-texto">' + esc(x.texto) + '</p>' +
      '<p class="sub">' + esc(autorTexto(x)) + ', ' + cuandoTexto(x).replace(/^Hoy/, 'hoy').replace(/^Ayer/, 'ayer') + '. ' + estado + '</p></div>' + accion + '</li>';
  }).join('');
  const pend = lista.filter(x => !x.retirado && faltanLeer(x).length).length;
  return plegable('pl-comunicados', 'Comunicados', pend ? cuantos(pend, 'con lecturas pendientes', 'con lecturas pendientes') : '',
    '<p class="bajada">Un mensaje para todo el personal o para una sede. Cada persona lo ve al abrir la aplicación y confirma que lo leyó.</p>' + form +
    (items ? '<ul class="panel" id="comunicados-enviados">' + items + '</ul>' : ''));
}

function vistaSupervisor() {
  const mes = mesDe(S.hoy);
  const orden = {};
  S.colabs.forEach((c, i) => { orden[c.id] = i; });
  const hoyJs = tramosDelDia(S).sort((a, b) => orden[a.c] - orden[b.c] || porInicio(a, b));
  const pend = pendientes(S);
  const enCurso = hoyJs.filter(j => ev(S, j).estado === 'en_curso').length;
  const sinIng = hoyJs.filter(j => ev(S, j).enVivo);
  const novAb = S.novedades.filter(n => n.estado !== 'resuelta').length;
  const inasTodas = S.jornadas.filter(j => mesDe(j.f) === mes && j.cerrada && j.entrada == null && !j.justif).sort((a, b) => -porInicio(a, b));
  const inas = inasTodas.slice(0, 8);
  const fer = feriadoEl(S, S.hoy);
  const adv = advertencias(S, lunesDe(S.hoy));

  const novs = S.novedades.map(n => {
    const c = colab(S, n.c);
    return '<li class="renglon"><span class="pill crit-' + n.crit + '">' + CRITICIDAD[n.crit] + '</span>' +
      '<div><p class="nombre">' + TIPOS_NOV[n.tipo] + '</p><p>' + esc(n.texto) + '</p><p class="sub">' + esc(nombreCompleto(c)) + ', ' + esc(sedeNombre(S, n.sede)) + ', ' + fechaCorta(n.f) + ' ' + hm(n.m) + (!REAL && n.foto ? ', con foto' : '') + '</p>' + (REAL ? fotosNovedadHtml(n) : '') + '</div>' +
      '<div class="renglon-accion"><label class="oculto" for="est-' + n.id + '">Estado de la novedad</label><select id="est-' + n.id + '" data-nov="' + n.id + '">' +
        Object.keys(ESTADOS_NOV).map(k => '<option value="' + k + '"' + (k === n.estado ? ' selected' : '') + '>' + ESTADOS_NOV[k] + '</option>').join('') + '</select></div></li>';
  }).join('');

  const bit = S.bitacora.slice(0, 6).map(b => '<li class="renglon dos"><div><p>' + esc(cap(b.texto)) + '</p><p class="sub">Supervisión, ' + fechaCorta(b.f) + ' ' + hm(b.m) + '</p></div>' +
    (b.tipo === 'rev' || b.tipo === 'justif' || b.manual ? '<div class="renglon-accion"><button class="btn chico" type="button" data-a="deshacer" data-b="' + b.id + '" id="des-' + b.id + '">Deshacer</button></div>' : '<span></span>') + '</li>').join('');

  const avisos = S.avisos.map(x => '<li class="renglon dos"><div><p>' + esc(x.texto) + '</p><p class="sub">Administración, ' + fechaCorta(x.f) + ' ' + hm(x.m) + '</p></div>' +
    '<div class="renglon-accion"><button class="btn chico" type="button" data-a="quitar-aviso" data-id="' + x.id + '" id="av-' + x.id + '">Visto</button></div></li>').join('');

  const inasHtml = inas.length ? inas.map(j => '<li class="renglon">' + chip('rojo') + '<div><p class="nombre">' + esc(nombreCompleto(colab(S, j.c))) + '</p><p class="sub">' + cap(fechaLarga(j.f)) + ', ' + esc(sedeNombre(S, j.sede)) + ' de ' + hm(j.ti) + ' a ' + hm(j.tf) + '. ' + (j.descargo ? 'Avisó: ' + esc(j.descargo) : 'Sin aviso del colaborador.') + '</p></div>' +
    '<form class="renglon-accion" data-form="justificar" data-j="' + j.id + '"><label class="oculto" for="mot-' + j.id + '">Motivo</label><select id="mot-' + j.id + '"><option value="aviso">Ausencia con aviso</option><option value="licencia">Licencia</option><option value="franco">Franco</option></select>' +
    '<button class="btn chico" type="submit" id="jus-' + j.id + '">Justificar</button>' + horasBoton(j, 'inas', 'Trabajó: cargar horas') + '</form>' + horasForm(j, 'inas') + '</li>').join('') : '<li class="vacio">No hay inasistencias sin justificar este mes.</li>';

  return '<div class="pagina pagina-sup">' +
    '<div class="titulo-pagina"><h1>Supervisión</h1><p>' + cap(fechaLarga(S.hoy)) + ', ' + hm(S.ahora) + (fer ? '. ' + (fer.tipo === 'feriado' ? 'Feriado: ' : 'Día no laborable: ') + esc(fer.nombre) : '') + '</p></div>' +
    '<ul class="indicadores">' +
      '<li><b>' + pend.length + '</b><span>' + (pend.length === 1 ? 'turno para resolver' : 'turnos para resolver') + '</span></li>' +
      '<li><b>' + enCurso + '</b><span>trabajando ahora</span></li>' +
      '<li><b>' + sinIng.length + '</b><span>con demora, sin ingresar</span></li>' +
      '<li><b>' + novAb + '</b><span>' + (novAb === 1 ? 'novedad abierta' : 'novedades abiertas') + '</span></li>' +
    '</ul>' +
    cubrirHtml() + urgenteHtml(sinIng) +
    pedidosEquipoHtml() +
    equipoHoyHtml(hoyJs) +
    '<section class="seccion" id="seguimiento"><h2>Seguimiento</h2><div class="plegables">' +
      (avisos ? plegable('pl-avisos', 'Avisos de administración', cuantos(S.avisos.length, 'sin ver', 'sin ver'),
        '<p class="bajada">Cambios de tope y asignaciones que lo superan. Quedan acá hasta que los marques como vistos.</p><ul class="panel">' + avisos + '</ul>') : '') +
      plegable('pl-excedente', 'Control excedente de horas', pend.length ? cuantos(pend.length, 'para resolver', 'para resolver') : 'Nada para resolver',
        '<p class="bajada">Cada turno con tiempo de más o sin salida espera acá. Hasta que lo resuelvas no suma horas a la liquidación. En una misma sede, el tiempo de más siempre es hora extra.</p>' +
        '<ul class="panel">' + (pend.length ? pend.map(casoHtml).join('') : '<li class="vacio">No hay turnos para resolver. Todo el tiempo trabajado está validado.</li>') + '</ul>') +
      (adv.length ? plegable('pl-advertencias', 'Advertencias por demoras', cuantos(adv.length, 'persona', 'personas') + ' esta semana', advertenciasHtml(adv)) : '') +
      plegable('pl-inasistencias', 'Inasistencias sin justificar', inasTodas.length ? cuantos(inasTodas.length, 'este mes', 'este mes') : 'Ninguna este mes', '<ul class="panel">' + inasHtml + '</ul>') +
      comunicadosSupHtml() +
      plegable('pl-tablero', 'Tablero de ' + nombreMes(S.hoy), '', '<div class="panel">' + tableroHtml() + '</div>') +
      historialHtml() +
      plegable('pl-novedades', 'Novedades', novAb ? cuantos(novAb, 'abierta', 'abiertas') : '', '<ul class="panel">' + (novs || '<li class="vacio">No hay novedades cargadas.</li>') + '</ul>') +
      plegable('pl-resoluciones', 'Últimas resoluciones', '', '<p class="bajada">Cada corrección queda registrada con fecha y hora, y se puede deshacer.</p><ul class="panel">' + (bit || '<li class="vacio">Todavía no hay resoluciones.</li>') + '</ul>') +
    '</div></section>' +
  '</div>';
}

/* Quienes llegaron tarde en la semana tantos días como para una advertencia. La persona también la ve en su cronograma. */
function advertenciasHtml(lista) {
  return '<p class="bajada">Personas que esta semana llegaron tarde ' + limiteAdvertencia(S) + ' días o más. Cada una lo ve también en su cronograma.</p><ul class="panel">' +
    lista.map(x => '<li class="renglon">' + chip('amarillo', x.tardes.length) + '<div><p class="nombre">' + esc(nombreCompleto(x.c)) + '</p><p class="sub">Llegó tarde ' + enLista(x.dias.map(d => diaCorto(d.f) + ' (' + dur(d.tarde) + ')')) + '.</p></div><span></span></li>').join('') +
    '</ul>';
}

/* Historial de una persona: la ficha para hablar con datos. En la versión real los meses viejos los manda el servidor aparte. */
function personasHistorial() { return S.colabs.filter(c => c.rol === 'colaborador' || asigsDe(S, c.id).length); }
function desdeHistorial() { let m = mesDe(S.hoy); for (let i = 0; i < 5; i++) m = mesAnterior(m); return m + '-01'; }
function historialHtml() {
  const ps = personasHistorial();
  if (!ps.length) return '';
  const sel = ps.find(x => x.id === S.ui.histPersona) || null;
  return plegable('pl-historial', 'Historial de una persona', sel ? esc(nombreCompleto(sel)) : '',
    '<div id="historial"><p class="bajada">Asistencia, demoras, advertencias y novedades de los últimos seis meses, para hablar con datos.</p>' +
    '<label class="campo campo-persona" for="hp-persona">Persona<select id="hp-persona"><option value="">Elegí a alguien</option>' +
      ps.map(x => '<option value="' + x.id + '"' + (sel && x.id === sel.id ? ' selected' : '') + '>' + esc(nombreCompleto(x)) + (x.activa === false ? ' (de baja)' : '') + '</option>').join('') + '</select></label>' +
    (sel ? fichaHtml(sel) : '') + '</div>');
}
function fichaHtml(c) {
  let X = S, desde = desdeHistorial();
  if (REAL) {
    const h = datosHistorial(c.id);
    if (!h || h.cargando) return '<p class="panel vacio" id="ficha">Buscando el historial de ' + esc(c.nombre) + '…</p>';
    if (h.error) return '<p class="panel vacio" id="ficha">' + esc(h.error) + '</p>';
    X = h.S;
    desde = h.desde;
  }
  const H = historialPersona(X, c.id, desde), mesHoy = mesDe(S.hoy);
  const meses = H.meses.filter(m => m.mes === mesHoy || m.turnos || m.justificadas || m.tardes.length);
  const asigs = asigsDe(S, c.id).filter(a => a.activa !== false);
  const turnos = asigs.map(a => esc(sedeNombre(S, a.sede)) + ' de ' + hm(a.ti) + ' a ' + hm(a.tf) + ', ' + listaDias(a.dias)).join('; ');
  const dato = (t, v, cls) => '<div' + (cls ? ' class="' + cls + '"' : '') + '><dt>' + t + '</dt><dd>' + v + '</dd></div>';
  const filas = meses.map(m => '<div class="ficha-mes"><p class="ficha-mes-t">' + cap(nombreMes(m.mes + '-01')) + (m.mes === mesHoy ? ', en curso' : '') + '</p><dl class="datos-mes">' +
    dato('Turnos', m.turnos) + dato('Completos', m.completos) +
    dato('Llegadas tarde', m.tardes.length + (m.tardes.length ? ' <span class="sub">(' + dur(m.demora) + ')</span>' : ''), m.tardes.length ? 'obs' : '') +
    dato('Faltas', m.faltas, m.faltas ? 'falta' : '') + dato('Justificadas', m.justificadas) +
    dato('Horas', dur(m.horas)) + dato('Hora extra', m.extra ? dur(m.extra) : '0') + '</dl></div>').join('');
  const evs = H.eventos.slice(0, 8).map(e => '<li class="renglon dos-c">' + chip(e.tipo === 'falta' ? 'rojo' : e.tipo === 'tarde' ? 'amarillo' : 'justificada') +
    '<div><p class="nombre">' + cap(fechaLarga(e.j.f)) + '</p><p class="sub">' + esc(sedeNombre(S, e.j.sede)) + ' de ' + hm(e.j.ti) + ' a ' + hm(e.j.tf) + '. ' + esc(e.texto) + (/[.!?…]$/.test(e.texto) ? '' : '.') + '</p></div></li>').join('');
  const adv = H.advertencias.map(w => '<li class="renglon dos-c">' + chip('amarillo', w.dias.length) + '<div><p class="nombre">Semana del ' + fechaMedia(w.lunes) + '</p><p class="sub">Llegó tarde ' + enLista(w.dias.map(d => diaCorto(d.f) + ' (' + dur(d.tarde) + ')')) + '.</p></div></li>').join('');
  const novs = H.novedades.slice(0, 5).map(n => '<li class="renglon dos-c"><span class="pill est-' + n.estado + '">' + ESTADOS_NOV[n.estado] + '</span><div><p class="nombre">' + TIPOS_NOV[n.tipo] + ', ' + fechaMedia(n.f) + '</p><p class="sub">' + esc(n.texto) + '</p></div></li>').join('');
  return '<div class="panel ficha" id="ficha">' +
    '<div class="ficha-cabeza"><div><h3>' + esc(nombreCompleto(c)) + '</h3><p class="sub">' + (c.activa === false ? 'Dada de baja. ' : '') + (turnos ? 'Trabaja en ' + turnos + '.' : 'Sin asignaciones vigentes.') + '</p>' +
      (REAL && legajoDe(S, c.id) ? legajoLecturaHtml(legajoDe(S, c.id), false) : '') + '</div>' +
      (REAL ? restablecerHtml(c) : '') + '</div>' +
    filas +
    '<p class="pie-tabla">Turnos: los ya cerrados, sin contar las ausencias justificadas. Completos: en verde o con hora extra verificada. Llegadas tarde: días, con la demora sumada. Horas: las que cuentan para la preliquidación.</p>' +
    '<h4>Advertencias por demoras</h4>' + (adv ? '<ul>' + adv + '</ul>' : '<p class="sub ficha-vacio">Ninguna en estos meses.</p>') +
    '<h4>Faltas, demoras y ausencias</h4>' + (evs ? '<ul>' + evs + '</ul>' : '<p class="sub ficha-vacio">Nada para marcar en estos meses.</p>') +
    '<h4>Novedades que mandó</h4>' + (novs ? '<ul>' + novs + '</ul>' : '<p class="sub ficha-vacio">Ninguna en estos meses.</p>') +
  '</div>';
}

/* ---------- Administración ---------- */

function vistaAdmin() {
  const t = ADMIN_TABS.some(x => x[0] === S.ui.admin) ? S.ui.admin : 'tablero';
  const sinSedes = REAL && !S.sedes.length && (t === 'cronograma' || t === 'personal' || t === 'tablero');
  const cuerpo = sinSedes ? '<p class="panel vacio">Primero cargá una sede en la pestaña Sedes.</p>'
    : t === 'personas' ? adminPersonas() : t === 'sedes' ? adminSedes()
    : t === 'personal' ? adminPersonal() : t === 'licencias' ? adminLicencias() : t === 'feriados' ? adminFeriados() : t === 'reglas' ? adminReglas() : t === 'sueldos' ? adminSueldos() : t === 'preliquidacion' ? adminLiquidacion()
    : t === 'registro' ? adminRegistro() : t === 'cronograma' ? adminCronograma() : adminTablero();
  return '<div class="pagina">' +
    '<div class="titulo-pagina"><h1>Administración</h1><p>' + cap(fechaLarga(S.hoy)) + ', ' + hm(S.ahora) + '</p></div>' +
    (REAL ? alertasPantallasHtml() + primerosPasosHtml() : '') +
    '<nav class="subtabs" aria-label="Secciones de administración">' +
      ADMIN_TABS.map(x => '<button type="button" data-a="admin" data-tab="' + x[0] + '" id="adm-' + x[0] + '"' + (x[0] === t ? ' aria-current="true"' : '') + '>' + x[1] + '</button>').join('') +
    '</nav>' + cuerpo +
  '</div>';
}
function regla(k, titulo, unidad, texto, min, max) {
  return '<div class="regla"><label for="p-' + k + '">' + titulo + '</label><span class="par"><input type="number" id="p-' + k + '" data-param="' + k + '" min="' + min + '" max="' + max + '" value="' + (S.P[k] == null ? '' : S.P[k]) + '"><span>' + unidad + '</span></span><p>' + texto + '</p></div>';
}

function diaGrilla(o, y, alto, col) {
  const esHoy = o.f === S.hoy;
  let estado, cuerpo = '';
  if (!o.franjas.length) estado = '<span class="pill">Sin contrato</span>';
  else if (o.falta) estado = '<span class="pill crit-alta">Falta cubrir</span>';
  else estado = '<span class="pill est-resuelta">Cubierto</span>';
  for (const x of o.franjas) cuerpo += '<div class="g-franja" style="top:' + y(x.ti) + 'px;height:' + (y(x.tf) - y(x.ti)) + 'px"></div>';
  /* Quienes se superponen comparten el ancho en carriles; quien está solo en su horario lo ocupa entero. */
  const grupos = [];
  let g = null;
  for (const p of o.personas) {
    if (!g || p.ti >= g.fin) { g = { fin: 0, carriles: [], bloques: [] }; grupos.push(g); }
    let l = g.carriles.findIndex(t => t <= p.ti);
    if (l < 0) { l = g.carriles.length; g.carriles.push(0); }
    g.carriles[l] = p.tf;
    g.fin = Math.max(g.fin, p.tf);
    g.bloques.push({ p: p, l: l });
  }
  for (const gr of grupos) {
    const n = gr.carriles.length, ancho = 78 / n, angosto = n === 2, vertical = n >= 3;
    for (const b of gr.bloques) {
      const p = b.p, altoB = y(p.tf) - y(p.ti);
      const que = p.lic ? TIPOS_LIC[p.lic.tipo] : modTexto(p.a.modalidad);
      const texto = vertical
        ? '<b>' + esc(corto(p.c)) + '</b>'
        : angosto
          ? '<b>' + esc(p.c ? p.c.nombre : '') + '</b>' + (p.lic ? '<span>' + LIC_CORTA[p.lic.tipo] + '</span>' : '<span>' + hm(p.a.ti) + '</span><span class="tercero">' + hm(p.a.tf) + '</span>')
          : '<b>' + esc(corto(p.c)) + '</b><span>' + hm(p.a.ti) + ' a ' + hm(p.a.tf) + '</span><span class="tercero">' + que + '</span>';
      cuerpo += '<div class="g-pers' + (p.lic ? ' aus' : '') + (angosto ? ' angosto' : '') + (vertical ? ' vertical' : '') + (altoB < 70 ? ' bajo' : '') + (altoB < 40 ? ' minimo' : '') + '" style="top:' + y(p.ti) + 'px;height:' + altoB + 'px;left:' + (b.l * ancho).toFixed(2) + '%;width:' + ancho.toFixed(2) + '%" title="' + esc(nombreCompleto(p.c) + ', ' + hm(p.a.ti) + ' a ' + hm(p.a.tf) + ', ' + que.toLowerCase() + (p.viene ? ', viene del día anterior' : '')) + '">' + texto + '</div>';
    }
  }
  for (const s of o.segmentos) {
    const altoS = y(s.tf) - y(s.ti);
    const dice = (s.falta ? 'Falta ' + s.falta + (s.falta === 1 ? ' persona' : ' personas') : 'Cubierto') + ' de ' + hm(s.ti) + ' a ' + (s.tf === 1440 ? '24:00' : hm(s.tf)) + ': ' + s.pres + ' de ' + s.req;
    cuerpo += '<div class="g-seg ' + (s.falta ? 'falta' : 'ok') + '" style="top:' + y(s.ti) + 'px;height:' + altoS + 'px" title="' + dice + '" aria-label="' + dice + '">' + (altoS >= 16 ? '<b>' + s.pres + '/' + s.req + '</b>' : '') + '</div>';
  }
  return '<div class="g-dia' + (esHoy ? ' hoy' : '') + '" style="grid-column:' + col + '"><div class="g-cab"><span class="g-fecha"><strong>' + cap(fechaCorta(o.f)) + (esHoy ? ', hoy' : '') + '</strong>' + pillFeriado(o.f) + '</span>' + estado + '</div><div class="g-cuerpo" style="height:' + alto + 'px">' + cuerpo + '</div></div>';
}

/* Quienes tienen turnos asignados: la vista por persona muestra su semana como la ven ellos. */
function conTurnos() { return S.colabs.filter(c => c.activa !== false && asigsDe(S, c.id).some(a => a.activa !== false)); }
function vistaCronoSel(v) {
  const b = (k, t) => '<button type="button" data-a="crono-vista" data-v="' + k + '" id="cv-' + k + '" aria-pressed="' + (v === k) + '">' + t + '</button>';
  return '<div class="vista-sel" role="group" aria-label="Cómo ver el cronograma">' + b('sede', 'Por sede') + b('persona', 'Por persona') + '</div>';
}
function cronoPersonaHtml() {
  const ps = conTurnos();
  if (!ps.length) return vistaCronoSel('persona') + '<section class="seccion"><h2>Semana de cada persona</h2><p class="panel vacio">Todavía nadie tiene turnos asignados. Se cargan en ' + (REAL ? 'Asignaciones' : 'Personal y asignaciones') + '.</p></section>';
  const c = ps.find(x => x.id === S.ui.cronoPersona) || ps[0];
  return vistaCronoSel('persona') +
    '<section class="seccion"><h2>Semana de cada persona</h2><p class="bajada">Lo mismo que cada persona ve en su teléfono, en la pestaña Cronograma: lo que ya trabajó y lo que le toca según sus asignaciones, hasta cuatro semanas adelante.</p>' +
      '<label class="campo campo-persona" for="cp-persona">Persona<select id="cp-persona">' + ps.map(x => '<option value="' + x.id + '"' + (x.id === c.id ? ' selected' : '') + '>' + esc(nombreCompleto(x)) + '</option>').join('') + '</select></label>' +
      '<div class="panel relleno vista-telefono" id="crono-persona"><p class="sub">Así lo ve ' + esc(c.nombre) + ':</p>' + cronogramaHtml(c, true) + '</div></section>';
}
function adminCronograma() {
  if (S.ui.cronoVista === 'persona') return cronoPersonaHtml();
  const sede = S.sedes.some(s => s.id === S.ui.sedeGrilla) ? S.ui.sedeGrilla : S.sedes[0].id;
  const lunes = S.ui.semana || lunesDe(S.hoy);
  const dias = SEMANA.map(i => sumarDias(lunes, i - 1));
  const cbs = dias.map(f => coberturaDia(S, sede, f));
  let t0 = 1440, t1 = 0;
  for (const o of cbs) for (const x of o.franjas.concat(o.personas)) { t0 = Math.min(t0, x.ti); t1 = Math.max(t1, x.tf); }
  if (t0 >= t1) { t0 = 480; t1 = 1080; }
  t0 = Math.max(0, Math.floor(t0 / 60) * 60 - 60);
  t1 = Math.min(1440, Math.ceil(t1 / 60) * 60 + 60);
  const largo = t1 - t0 > 900;
  const px = largo ? 0.5 : 0.7, paso = largo ? 120 : 60;
  const alto = Math.round((t1 - t0) * px);
  const y = m => Math.round((Math.min(t1, Math.max(t0, m)) - t0) * px);
  let eje = '';
  for (let h = Math.ceil(t0 / paso) * paso; h <= t1; h += paso) eje += '<span style="top:' + y(h) + 'px">' + (h === 1440 ? '24:00' : hm(h)) + '</span>';

  const selSedes = S.sedes.map(s => {
    const n = dias.filter(f => coberturaDia(S, s.id, f).falta).length;
    return '<button type="button" data-a="sede-grilla" data-sede="' + s.id + '" id="sg-' + s.id + '"' + (s.id === sede ? ' aria-current="true"' : '') + '><b>' + esc(s.nombre) + '</b><span>' + (n ? n + (n === 1 ? ' día con franjas sin cubrir' : ' días con franjas sin cubrir') : 'Semana cubierta') + '</span></button>';
  }).join('');

  const d = S.ui.drafts;
  const franjas = S.franjas.filter(x => x.sede === sede).sort((a, b) => a.ti - b.ti);
  const filasFr = franjas.map(x => {
    const at = 'data-franja="' + x.id + '"';
    return '<li class="fila-flex">' + diasHtml('fr-dia-' + x.id, at + ' data-campo="dia"', x.dias) +
      '<span class="par"><input type="time" id="fr-ti-' + x.id + '" ' + at + ' data-campo="ti" value="' + hm(x.ti) + '" aria-label="Desde"><span>a</span><input type="time" id="fr-tf-' + x.id + '" ' + at + ' data-campo="tf" value="' + hm(x.tf) + '" aria-label="Hasta"></span>' +
      (x.tf > 1440 ? '<span class="pill">Termina al día siguiente</span>' : x.tf - x.ti === 1440 ? '<span class="pill">Las 24 horas</span>' : '') +
      '<span class="par"><input type="number" class="corto" id="fr-dot-' + x.id + '" ' + at + ' data-campo="dot" min="1" max="30" value="' + x.dot + '" aria-label="Personas contratadas"><span>' + (x.dot === 1 ? 'persona' : 'personas') + '</span></span>' +
      '<button class="btn chico empuja" type="button" data-a="quitar-franja" data-id="' + x.id + '" id="fr-q-' + x.id + '">Quitar</button></li>';
  }).join('');
  const formFr = '<form class="form-alta" data-form="franja" novalidate>' +
    '<fieldset class="campo"><legend>Días</legend>' + diasHtml('nf-dia', 'data-draftdia="frDias" data-base="7"', borradorDias('frDias', SEMANA)) + '</fieldset>' +
    '<label class="campo" for="nf-ti">Desde<input type="time" id="nf-ti" data-draft="frTi" value="' + esc(d.frTi || '08:00') + '"></label>' +
    '<label class="campo" for="nf-tf">Hasta<input type="time" id="nf-tf" data-draft="frTf" value="' + esc(d.frTf || '12:00') + '"></label>' +
    '<label class="campo" for="nf-dot">Personas<input type="number" id="nf-dot" data-draft="frDot" min="1" max="30" value="' + esc(d.frDot || '1') + '"></label>' +
    '<button class="btn primario" type="submit" id="btn-franja">Agregar franja contratada</button>' +
    '<p class="error" role="alert">' + esc(S.ui.errores.franja || '') + '</p>' +
  '</form>';

  const hs = huecos(S, 28).map(h => {
    const n = h.fechas.length, cuando = n === 1 ? cap(fechaLarga(h.fechas[0])) + '.' : n + ' días entre el ' + fechaMedia(h.fechas[0]) + ' y el ' + fechaMedia(h.fechas[n - 1]) + '.';
    return '<li class="renglon dos"><div><p class="nombre">' + esc(sedeNombre(S, h.sede)) + ', ' + hm(h.ti) + ' a ' + hm(h.tf) + '</p><p class="sub">Falta ' + h.falta + (h.falta === 1 ? ' persona' : ' personas') + (h.causa === 'sin asignación' ? ', sin asignación' : ': ' + esc(h.causa)) + '. ' + cuando + '</p></div>' +
      '<div class="renglon-accion"><button class="btn chico" type="button" data-a="ver-hueco" data-sede="' + h.sede + '" data-f="' + h.fechas[0] + '">Ver en la grilla</button></div></li>';
  }).join('');

  return vistaCronoSel('sede') + '<section class="seccion" id="grilla-seccion">' +
      '<h2>Grilla por sede</h2><p class="bajada">Cada columna es un día, de lunes a domingo. La banda de color es el horario contratado por el cliente y los bloques son las personas asignadas. La tira de la derecha cuenta las personas asignadas sobre las contratadas: en rojo, falta gente.</p>' +
      '<div class="sedes-sel">' + selSedes + '</div>' +
      '<div class="panel">' +
        '<div class="semana-nav"><strong>Semana ' + rango(dias[0], dias[6]) + '</strong>' +
          '<button class="btn chico" type="button" data-a="semana" data-d="-7" id="sem-ant">Semana anterior</button>' +
          '<button class="btn chico" type="button" data-a="semana" data-d="0" id="sem-hoy">Esta semana</button>' +
          '<button class="btn chico" type="button" data-a="semana" data-d="7" id="sem-sig">Semana siguiente</button></div>' +
        '<div class="grilla-wrap"><div class="grilla" style="--hora:' + Math.round(60 * px) + 'px"><div class="g-eje" style="height:' + alto + 'px">' + eje + '</div>' + cbs.map((o, i) => diaGrilla(o, y, alto, i + 2)).join('') + '</div></div>' +
        '<ul class="leyenda"><li><span class="m-franja"></span>Horario contratado</li><li><span class="m-pers"></span>Persona asignada</li><li><span class="m-pers aus"></span>Con licencia, vacaciones o franco</li><li><span class="m-seg"></span>Asignadas sobre contratadas: cubierto</li><li><span class="m-seg falta"></span>Falta gente</li></ul>' +
      '</div></section>' +
    '<section class="seccion"><h2>Horario contratado en ' + esc(sedeNombre(S, sede)) + '</h2><p class="bajada">Lo que el cliente contrató: días, franja horaria y cuántas personas tienen que estar. Si la hora de fin no es posterior a la de inicio, la franja termina al día siguiente.</p>' +
      '<div class="panel"><ul>' + (filasFr || '<li class="vacio">Esta sede todavía no tiene horario contratado.</li>') + '</ul>' + formFr + '</div></section>' +
    '<section class="seccion"><h2>Franjas sin cubrir en las próximas cuatro semanas</h2><p class="bajada">Todas las sedes, desde hoy. Se cubren con una asignación nueva o una cobertura con fecha desde ' + (REAL ? 'Asignaciones' : 'Personal y asignaciones') + '.</p>' +
      '<ul class="panel">' + (hs || '<li class="vacio">Todo el horario contratado está cubierto.</li>') + '</ul></section>';
}

function adminPersonal() {
  const d = S.ui.drafts;
  /* Los reemplazos de un día se ven mientras se liquidan: el mes en curso y el anterior. */
  const viejo = mesAnterior(mesDe(S.hoy)) + '-01';
  let filas = '';
  for (const c of S.colabs) {
    const n = esc(nombreCompleto(c));
    asigsDe(S, c.id).filter(a => !(a.reemplaza && a.hasta && a.hasta < viejo)).forEach((a, i) => {
      const at = 'data-asig="' + a.id + '"';
      const vig = a.reemplaza ? esc(cap(reemplazoTexto(a)))
        : a.desde || a.hasta ? (a.desde && a.hasta ? cap(rango(a.desde, a.hasta)) : a.desde ? 'Desde el ' + fechaMedia(a.desde) : 'Hasta el ' + fechaMedia(a.hasta)) : 'Permanente';
      filas += '<tr>' +
        '<td>' + (i === 0 && !REAL ? '<input type="text" id="c-nombre-' + c.id + '" data-colab="' + c.id + '" value="' + n + '" maxlength="60" aria-label="Nombre">' : (REAL && i === 0 ? '<span class="nombre">' + n + '</span>' : '<span class="mismo">' + (REAL ? '' : n) + '</span>')) + '</td>' +
        '<td><select id="a-sede-' + a.id + '" ' + at + ' data-campo="sede" aria-label="Sede">' + sedesOp(a.sede) + '</select></td>' +
        '<td>' + diasHtml('a-dia-' + a.id, at + ' data-campo="dia"', a.dias) + '</td>' +
        '<td><span class="par"><input type="time" id="a-ti-' + a.id + '" ' + at + ' data-campo="ti" value="' + hm(a.ti) + '" aria-label="Inicio del turno"><span>a</span><input type="time" id="a-tf-' + a.id + '" ' + at + ' data-campo="tf" value="' + hm(a.tf) + '" aria-label="Fin del turno"></span></td>' +
        '<td><select id="a-mod-' + a.id + '" ' + at + ' data-campo="modalidad" aria-label="Modalidad de pago">' + modOp(a.modalidad) + '</select></td>' +
        '<td><span class="par"><input type="number" id="a-valor-' + a.id + '" ' + at + ' data-campo="valor" value="' + a.valor + '" min="1" step="100" aria-label="' + (a.modalidad === 'hora' ? 'Valor hora' : 'Monto fijo mensual') + '"><span>' + (a.modalidad === 'hora' ? 'por hora' : 'por mes') + '</span></span></td>' +
        '<td>' + vig + '</td>' +
        '<td><label class="tilde"><input type="checkbox" id="a-activa-' + a.id + '" ' + at + ' data-campo="activa"' + (a.activa ? ' checked' : '') + ' aria-label="Asignación activa"></label></td>' +
      '</tr>';
    });
  }
  const al = alertas(S);
  const elegibles = S.colabs.filter(c => c.activa !== false);
  const selC = d.asigColab || (REAL ? (elegibles[0] || {}).id : 'nuevo'), mod = d.asigMod || 'hora';
  const form = '<form class="form-alta" data-form="asig" novalidate>' +
    '<label class="campo" for="as-colab">Colaborador<select id="as-colab" data-draft="asigColab">' + (REAL ? '' : '<option value="nuevo"' + (selC === 'nuevo' ? ' selected' : '') + '>Nuevo colaborador</option>') +
      elegibles.map(c => '<option value="' + c.id + '"' + (c.id === selC ? ' selected' : '') + '>' + esc(nombreCompleto(c)) + '</option>').join('') + '</select></label>' +
    (selC === 'nuevo' ? '<label class="campo" for="as-nombre">Nombre y apellido<input type="text" id="as-nombre" data-draft="asigNombre" maxlength="60" value="' + esc(d.asigNombre || '') + '"></label>' : '') +
    '<label class="campo" for="as-sede">Sede<select id="as-sede" data-draft="asigSede">' + sedesOp(d.asigSede || (S.sedes.filter(s => s.activa !== false)[0] || S.sedes[0]).id) + '</select></label>' +
    '<fieldset class="campo"><legend>Días</legend>' + diasHtml('as-dia', 'data-draftdia="asigDias" data-base="5"', borradorDias('asigDias', [1, 2, 3, 4, 5])) + '</fieldset>' +
    '<label class="campo" for="as-ti">Turno desde<input type="time" id="as-ti" data-draft="asigTi" value="' + esc(d.asigTi || '08:00') + '"></label>' +
    '<label class="campo" for="as-tf">Turno hasta<input type="time" id="as-tf" data-draft="asigTf" value="' + esc(d.asigTf || '14:00') + '"></label>' +
    '<label class="campo" for="as-mod">Modalidad de pago<select id="as-mod" data-draft="asigMod">' + modOp(mod) + '</select></label>' +
    '<label class="campo" for="as-valor">' + (mod === 'hora' ? 'Valor hora' : 'Monto fijo mensual') + '<input type="number" id="as-valor" data-draft="asigValor" min="1" step="100" value="' + esc(d.asigValor || valorSugerido(S, mod, null, selC) || '') + '"></label>' +
    '<label class="campo" for="as-desde">Vigente desde, opcional<input type="date" id="as-desde" data-draft="asigDesde" value="' + esc(d.asigDesde || '') + '"></label>' +
    '<label class="campo" for="as-hasta">Vigente hasta, opcional<input type="date" id="as-hasta" data-draft="asigHasta" value="' + esc(d.asigHasta || '') + '"></label>' +
    '<button class="btn primario" type="submit" id="btn-asig">Agregar asignación</button>' +
    '<p class="error" role="alert">' + esc(S.ui.errores.asig || '') + '</p>' +
  '</form>';
  return '<section class="seccion"><h2>' + (REAL ? 'Asignaciones' : 'Personal y asignaciones') + '</h2><p class="bajada">' + (REAL ? 'Las personas se dan de alta en la pestaña Personas. ' : '') + 'Una asignación es una persona en una sede, con sus días, su turno y su modalidad de pago. Quien trabaja en dos sedes tiene dos, y cada una puede ser fija o por hora. En una misma sede hay una sola: el tiempo de más ahí es hora extra. Un turno que termina antes de la hora en que empieza cruza la medianoche.</p>' +
    '<div class="panel"><div class="tabla-wrap"><table class="tabla-edit"><thead><tr><th>Colaborador</th><th>Sede</th><th>Días</th><th>Turno asignado</th><th>Modalidad</th><th>' + (REAL ? 'Valor' : 'Valor de ejemplo') + '</th><th>Vigencia</th><th>Activa</th></tr></thead><tbody>' + filas + '</tbody></table></div>' +
    (al.length ? '<ul class="alertas">' + al.map(x => '<li class="nota obs">' + esc(x.texto) + '</li>').join('') + '</ul>' : '') +
    form + '</div></section>';
}

function adminLicencias() {
  const d = S.ui.drafts;
  const ls = S.licencias.slice().sort((a, b) => {
    const pa = a.hasta < S.hoy ? 1 : 0, pb = b.hasta < S.hoy ? 1 : 0;
    if (pa !== pb) return pa - pb;
    return pa ? (a.desde < b.desde ? 1 : -1) : (a.desde < b.desde ? -1 : 1);
  });
  const filas = ls.map(l => {
    const c = colab(S, l.c);
    const estado = l.hasta < S.hoy ? '<span class="pill">Terminada</span>' : l.desde <= S.hoy ? '<span class="pill est-en_curso">En curso</span>' : '<span class="pill est-resuelta">Próxima</span>';
    const sedes = asigsDe(S, l.c).filter(a => a.activa).map(a => sedeNombre(S, a.sede)).join(' y ');
    return '<tr><td><span class="nombre">' + esc(nombreCompleto(c)) + '</span></td><td>' + TIPOS_LIC[l.tipo] + '</td><td>' + cap(rango(l.desde, l.hasta)) + '</td><td class="num">' + diasCorridos(l.desde, l.hasta) + '</td><td>' + esc(sedes || 'Sin asignaciones') + '</td><td>' + estado + '</td>' +
      '<td class="num"><button class="btn chico" type="button" data-a="quitar-licencia" data-id="' + l.id + '" id="lic-q-' + l.id + '">Quitar</button></td></tr>';
  }).join('');
  const manana = sumarDias(S.hoy, 1);
  const form = '<form class="form-alta" data-form="licencia" novalidate>' +
    '<label class="campo" for="li-colab">Colaborador<select id="li-colab" data-draft="licColab">' + S.colabs.map(c => '<option value="' + c.id + '"' + (c.id === d.licColab ? ' selected' : '') + '>' + esc(nombreCompleto(c)) + '</option>').join('') + '</select></label>' +
    '<label class="campo" for="li-tipo">Tipo<select id="li-tipo" data-draft="licTipo">' + Object.keys(TIPOS_LIC).map(k => '<option value="' + k + '"' + (k === (d.licTipo || 'vacaciones') ? ' selected' : '') + '>' + TIPOS_LIC[k] + '</option>').join('') + '</select></label>' +
    '<label class="campo" for="li-desde">Primer día<input type="date" id="li-desde" data-draft="licDesde" value="' + esc(d.licDesde || manana) + '"></label>' +
    '<label class="campo" for="li-hasta">Último día<input type="date" id="li-hasta" data-draft="licHasta" value="' + esc(d.licHasta || d.licDesde || manana) + '"></label>' +
    '<button class="btn primario" type="submit" id="btn-licencia">Cargar ausencia</button>' +
    '<p class="error" role="alert">' + esc(S.ui.errores.licencia || '') + '</p>' +
  '</form>';
  return '<section class="seccion"><h2>Licencias y vacaciones</h2><p class="bajada">Al cargar una ausencia, esos días quedan justificados en el semáforo, la persona no tiene que fichar y la grilla muestra su franja sin cubrir para que se pueda asignar un reemplazo.</p>' +
    '<div class="panel"><div class="tabla-wrap"><table><thead><tr><th>Colaborador</th><th>Tipo</th><th>Fechas</th><th class="num">Días corridos</th><th>Sedes que deja sin cubrir</th><th>Estado</th><th class="num">Acción</th></tr></thead><tbody>' +
    (filas || '<tr><td colspan="7">No hay ausencias cargadas.</td></tr>') + '</tbody></table></div>' + form + '</div></section>';
}

function adminFeriados() {
  const d = S.ui.drafts;
  const sugerido = S.P.recFeriado === SUGERIDO.recFeriado && S.P.recNoLab === SUGERIDO.recNoLab;
  const desde = mesDe(S.hoy) + '-01';
  const filas = S.feriados.filter(x => x.f >= desde).map(x => {
    const paso = x.f < S.hoy, imp = paso ? null : impactoFeriado(S, x);
    return '<tr><td><span class="nombre">' + cap(fechaLarga(x.f)) + ' de ' + x.f.slice(0, 4) + '</span></td><td>' + esc(x.nombre) + (x.propio ? ' <span class="pill">Agregado</span>' : '') + (x.nota ? '<span class="sub">' + esc(x.nota) + '</span>' : '') + '</td>' +
      '<td><select id="fe-tipo-' + x.f + '" data-feriado="' + x.f + '" aria-label="Tipo de día">' + Object.keys(TIPOS_FERIADO).map(k => '<option value="' + k + '"' + (k === x.tipo ? ' selected' : '') + '>' + TIPOS_FERIADO[k] + '</option>').join('') + '</select></td>' +
      '<td class="num">' + (paso ? 'Ya pasó' : imp.turnos) + '</td><td class="num">' + (paso ? '' : imp.porHora ? imp.porHora + (imp.porHora === 1 ? ' turno, ' : ' turnos, ') + dur(imp.minHora) : 'Ninguno') + '</td><td class="num">' + (paso ? '' : '<strong>' + ARS.format(imp.recargo) + '</strong>') + '</td>' +
      '<td class="num"><button class="btn chico" type="button" data-a="quitar-feriado" data-f="' + x.f + '" id="fe-q-' + x.f + '">Quitar</button></td></tr>';
  }).join('');
  const form = '<form class="form-alta" data-form="feriado" novalidate>' +
    '<label class="campo" for="fe-f">Fecha<input type="date" id="fe-f" data-draft="ferF" value="' + esc(d.ferF || '') + '"></label>' +
    '<label class="campo" for="fe-nombre">Nombre<input type="text" id="fe-nombre" data-draft="ferNombre" maxlength="80" value="' + esc(d.ferNombre || '') + '"></label>' +
    '<label class="campo" for="fe-tipo">Tipo<select id="fe-tipo" data-draft="ferTipo">' + Object.keys(TIPOS_FERIADO).map(k => '<option value="' + k + '"' + (k === (d.ferTipo || 'feriado') ? ' selected' : '') + '>' + TIPOS_FERIADO[k] + '</option>').join('') + '</select></label>' +
    '<button class="btn primario" type="submit" id="btn-feriado">Agregar fecha</button>' +
    '<p class="error" role="alert">' + esc(S.ui.errores.feriado || '') + '</p>' +
  '</form>';
  return '<section class="seccion"><h2>Tratamiento sugerido para el pago por hora</h2><p class="bajada">El sistema separa las horas trabajadas en feriado y propone cómo pagarlas. La sugerencia sigue el criterio general de la Ley de Contrato de Trabajo: feriado nacional trabajado, pago doble; día no laborable, pago simple. Pueden cambiarla, y conviene validarla con su asesor laboral.</p>' +
      '<div class="panel reglas">' +
        regla('recFeriado', 'Hora trabajada en feriado nacional', '% de recargo', 'Sugerido: ' + SUGERIDO.recFeriado + '. La hora se paga doble.', 0, 300) +
        regla('recNoLab', 'Hora trabajada en día no laborable', '% de recargo', 'Sugerido: ' + SUGERIDO.recNoLab + '. La hora se paga simple.', 0, 300) +
        '<div class="regla"><p class="nombre">Asignaciones fijas</p><p>Se liquidan según convenio. El sistema cuenta sus horas en feriado y las muestra aparte, sin calcular importe.</p>' +
          (sugerido ? '<p><span class="pill est-resuelta">Usando lo sugerido</span></p>' : '<button class="btn chico" type="button" data-a="sugerido" id="btn-sugerido">Volver a lo sugerido</button>') + '</div>' +
      '</div></section>' +
    '<section class="seccion"><h2>Calendario de feriados</h2><p class="bajada">Agenda nacional: lo que queda de 2026 y el calendario 2027 que surge de la Ley 27.399. Faltan los días no laborables con fines turísticos de 2027, que todavía no se publicaron: se agregan desde acá, igual que los feriados provinciales o los asuetos propios. Para cada fecha que viene, el sistema estima, con las asignaciones de hoy, cuántos turnos por hora caen ese día y cuánto suma el recargo.</p>' +
      '<div class="panel"><div class="tabla-wrap"><table class="tabla-fer"><thead><tr><th>Fecha</th><th>Nombre</th><th>Tipo</th><th class="num">Turnos ese día</th><th class="num">Por hora</th><th class="num">Recargo estimado</th><th class="num">Acción</th></tr></thead><tbody>' +
      (filas || '<tr><td colspan="7">No hay fechas cargadas.</td></tr>') + '</tbody></table></div>' + form + '</div></section>';
}

function adminReglas() {
  return '<section class="seccion"><h2>Reglas del semáforo</h2><p class="bajada">Cambiá un valor y todos los turnos se vuelven a calcular, también los de días anteriores.</p>' +
      '<div class="panel reglas">' +
        regla('gracia', 'Gracia de llegada', 'minutos', 'Hasta esta demora el turno sigue en verde.', 0, 180) +
        regla('rojo', 'Demora que pasa a rojo', 'minutos', 'Entre la gracia y este valor queda en amarillo. Por encima, en rojo.', 0, 180) +
        regla('margen', 'Margen de salida', 'minutos', 'Con más tiempo de más que este valor se abre el control excedente.', 0, 180) +
        regla('advertencia', 'Llegadas tarde para una advertencia', 'por semana', 'Con esta cantidad de días con llegada tarde en la misma semana, la persona ve una advertencia en su cronograma y supervisión también.', 1, 7) +
      '</div></section>' +
    '<section class="seccion"><h2>Topes de horas por día</h2><p class="bajada">Se pueden cambiar cuando haga falta. Cada cambio le llega como aviso al supervisor, igual que cada asignación que supera el tope. No bloquean la carga.</p>' +
      '<div class="panel reglas">' +
        regla('topeFijo', 'Tope en asignaciones fijas', 'horas', 'Suma de las horas fijas de una persona en el día.', 1, 24) +
        regla('topeHora', 'Tope para quien trabaja por hora', 'horas', 'Total del día de una persona con algún turno por hora, contando también sus horas fijas.', 1, 24) +
        regla('traslado', 'Tiempo mínimo entre sedes', 'minutos', 'Avisa cuando el fin de un turno y el inicio del siguiente en otra sede quedan más cerca que esto.', 0, 180) +
      '</div></section>';
}

/* ---------- Sueldos: convenio, categorías, antigüedad y presentismo ---------- */

function nombreCategoria(k) { return k ? (k.codigo ? k.codigo + ', ' : '') + k.nombre : ''; }
function aniosTexto(n) { return n == null ? '' : n < 1 ? 'Menos de 1 año' : cuantos(n, 'año', 'años'); }
function catOp(sel) {
  return '<option value=""' + (sel ? '' : ' selected') + '>Sin categoría</option>' +
    categorias(S).map(k => '<option value="' + esc(k.id) + '"' + (k.id === sel ? ' selected' : '') + '>' + esc(nombreCategoria(k)) + '</option>').join('');
}
function campoSueldo(k, titulo, unidad, texto, tipo, extra) {
  const v = sueldosDe(S)[k];
  return '<div class="regla"><label for="su-' + k + '">' + titulo + '</label><span class="par"><input type="' + tipo + '" id="su-' + k + '" data-sueldo="' + k + '" value="' + esc(v == null ? '' : v) + '"' + (extra || '') + '>' +
    (unidad ? '<span>' + unidad + '</span>' : '') + '</span><p>' + texto + '</p></div>';
}
function adminSueldos() {
  const d = S.ui.drafts, cats = categorias(S), personas = S.colabs.filter(c => c.activa !== false);
  const usan = id => personas.filter(c => c.cat === id).length;
  const filasCat = cats.map(k => {
    const n = usan(k.id), id = esc(k.id);
    const entrada = (campo, etiqueta, tipo, extra) => '<label class="oculto" for="ca-' + campo + '-' + id + '">' + etiqueta + ' de ' + esc(nombreCategoria(k)) + '</label>' +
      '<input type="' + tipo + '" id="ca-' + campo + '-' + id + '" data-categoria="' + id + '" data-campo="' + campo + '" value="' + esc(k[campo] == null ? '' : k[campo]) + '"' + extra + '>';
    const quitar = S.ui.quitarCat === k.id
      ? '<span class="botones"><button class="btn chico primario" type="button" data-a="quitar-categoria-si" data-id="' + id + '" id="ca-qs-' + id + '">Sí, quitar</button><button class="btn chico" type="button" data-a="quitar-categoria-no" id="ca-qn-' + id + '">No</button></span>' +
        '<span class="sub">' + cuantos(n, 'persona queda', 'personas quedan') + ' sin categoría.</span>'
      : '<button class="btn chico" type="button" data-a="quitar-categoria" data-id="' + id + '" id="ca-q-' + id + '">Quitar</button>';
    return '<tr><td>' + entrada('codigo', 'Código', 'text', ' class="c-codigo" maxlength="12"') + '</td><td>' + entrada('nombre', 'Nombre', 'text', ' maxlength="60"') + '</td>' +
      '<td class="num">' + entrada('basico', 'Básico', 'number', ' min="0" step="1"') + '</td><td class="num">' + entrada('noRem', 'No remunerativo', 'number', ' min="0" step="1"') + '</td>' +
      '<td class="num">' + cuantos(n, 'persona', 'personas') + '</td><td class="num">' + quitar + '</td></tr>';
  }).join('');
  const formCat = '<form class="form-alta form-cat" data-form="categoria" novalidate>' +
    '<label class="campo" for="nc-codigo">Código<input type="text" id="nc-codigo" maxlength="12" data-draft="catCodigo" placeholder="L1" value="' + esc(d.catCodigo || '') + '"></label>' +
    '<label class="campo" for="nc-nombre">Categoría<input type="text" id="nc-nombre" maxlength="60" data-draft="catNombre" placeholder="Operario de limpieza" value="' + esc(d.catNombre || '') + '"></label>' +
    '<label class="campo" for="nc-basico">Básico por mes<input type="number" id="nc-basico" min="0" step="1" data-draft="catBasico" value="' + esc(d.catBasico || '') + '"></label>' +
    '<label class="campo" for="nc-norem">No remunerativo por mes<input type="number" id="nc-norem" min="0" step="1" data-draft="catNoRem" value="' + esc(d.catNoRem || '') + '"></label>' +
    '<button class="btn primario" type="submit" id="btn-categoria">Agregar categoría</button>' +
    '<p class="error" role="alert">' + esc(S.ui.errores.categoria || '') + '</p></form>';
  const filasPer = personas.map(c => {
    const k = categoria(S, c.cat), anios = c.ingreso ? aniosEntre(c.ingreso, S.hoy) : null, id = esc(c.id);
    return '<tr><td><span class="nombre">' + esc(nombreCompleto(c)) + '</span></td>' +
      '<td><label class="oculto" for="su-cat-' + id + '">Categoría de ' + esc(nombreCompleto(c)) + '</label><select id="su-cat-' + id + '" data-cat-persona="' + id + '">' + catOp(c.cat || null) + '</select></td>' +
      '<td><label class="oculto" for="su-ing-' + id + '">Fecha de ingreso de ' + esc(nombreCompleto(c)) + '</label><input type="date" id="su-ing-' + id + '" data-ingreso="' + id + '" max="' + S.hoy + '" value="' + esc(c.ingreso || '') + '"></td>' +
      '<td>' + (anios == null ? '<span class="sub">Sin fecha de ingreso</span>' : aniosTexto(anios)) + '</td>' +
      '<td class="num">' + (k && k.basico != null ? ARS.format(k.basico) : k ? '<span class="sub">Sin cargar</span>' : '') + '</td></tr>';
  }).join('');
  return '<section class="seccion"><h2>Convenio</h2><p class="bajada">Lo que hace falta para liquidar según convenio: la escala de cada categoría, la antigüedad y el presentismo. La preliquidación lo suma a cada persona que tiene categoría.</p>' +
      '<div class="panel reglas">' +
        campoSueldo('convenio', 'Convenio', '', 'Su número y el sindicato, para saber qué escala está cargada.', 'text', ' class="largo" maxlength="80" placeholder="CCT 144/90, SOTELSYM Mendoza"') +
        campoSueldo('escalaDesde', 'Escala vigente desde', '', 'Desde cuándo rigen los montos de las categorías.', 'date', '') +
      '</div></section>' +
    '<section class="seccion"><h2>Categorías</h2><p class="bajada">La escala del convenio: el básico y el no remunerativo por mes, para la jornada completa. Al cargar una asignación fija se propone el básico de la categoría de la persona. El no remunerativo queda cargado, pero todavía no se suma en la preliquidación.</p>' +
      '<div class="panel">' + (cats.length
        ? '<div class="tabla-wrap"><table class="tabla-edit tabla-cat"><thead><tr><th>Código</th><th>Categoría</th><th class="num">Básico por mes</th><th class="num">No remunerativo</th><th class="num">Personas</th><th class="num"><span class="oculto">Quitar</span></th></tr></thead><tbody>' + filasCat + '</tbody></table></div>'
        : '<p class="vacio">Todavía no hay categorías. Cargá las de la escala del convenio, con su código, su nombre y sus montos.</p>') +
      formCat + '</div></section>' +
    '<section class="seccion"><h2>Antigüedad y presentismo</h2><p class="bajada">Se calculan solos para cada persona con categoría, con sus años de antigüedad y su asistencia del mes. Dejá vacío lo que no corresponda.</p>' +
      '<div class="panel reglas">' +
        campoSueldo('antiguedad', 'Antigüedad', '% por año', 'Por cada año cumplido al último día del mes, sobre lo que cobra en el mes por sus asignaciones.', 'number', ' min="0" max="10" step="0.01"') +
        campoSueldo('presMonto', 'Presentismo', 'pesos por mes', 'El monto que cobra quien no lo pierde en el mes.', 'number', ' min="0" step="1"') +
        campoSueldo('presFaltas', 'Se pierde con faltas', 'sin justificar', 'Cantidad de días con falta sin justificar en el mes que lo hacen perder.', 'number', ' min="1" max="31" step="1"') +
        campoSueldo('presTardes', 'Se pierde con llegadas tarde', 'en el mes', 'Cantidad de días con llegada tarde en el mes que lo hacen perder.', 'number', ' min="1" max="31" step="1"') +
      '</div></section>' +
    '<section class="seccion"><h2>Categoría y antigüedad de cada persona</h2><p class="bajada">La antigüedad sale de la fecha de ingreso. Quien no tiene categoría se liquida solo por sus asignaciones.</p>' +
      '<div class="panel tabla-wrap"><table class="tabla-edit tabla-per"><thead><tr><th>Persona</th><th>Categoría</th><th>Fecha de ingreso</th><th>Antigüedad</th><th class="num">Básico de la categoría</th></tr></thead><tbody>' +
        (filasPer || '<tr><td colspan="5">Todavía no hay personas cargadas.</td></tr>') + '</tbody></table></div></section>';
}

/* ---------- Preliquidación: lo previsto del mes contra lo cumplido ---------- */

/* Porcentaje para mostrar: no dice 100 si todavía falta algo, ni 0 si ya hay algo. */
function porc(x) {
  const n = Math.round(x * 100);
  return (x > 0 && n < 1 ? 1 : x < 1 && n > 99 ? 99 : n) + ' %';
}
/* Una duración con las horas separadas de a miles, para los totales: 1.092 h. */
function durTotal(min) { return dur(min).replace(/^\d{4,}/, n => n.replace(/\B(?=(\d{3})+$)/g, '.')); }
function mesLiq() { return mesesLiquidables(S).indexOf(S.ui.mesLiq) >= 0 ? S.ui.mesLiq : mesDe(S.hoy); }
/* La barra: lo cumplido sobre lo previsto del mes. Mientras el mes corre, la marca señala dónde debería ir con los turnos ya cerrados. */
function barraAvance(t, enCurso, grande) {
  const p = x => Math.max(0, Math.min(100, Math.round(x * 1000) / 10));
  const dice = 'Cumplido ' + porc(t.avance) + ' de lo previsto para el mes' + (enCurso ? '. Con los turnos ya cerrados debería ir en ' + porc(t.esperado) : '') + '.';
  return '<span class="avance' + (grande ? ' grande' : '') + '" role="img" aria-label="' + dice + '" title="' + dice + '"><span class="av-pista">' +
    (enCurso ? '<span class="av-esp" style="width:' + p(t.esperado) + '%"></span>' : '') + '<span class="av-hecho" style="width:' + p(t.avance) + '%"></span></span>' +
    (enCurso && t.esperado > 0 ? '<span class="av-marca" style="left:' + p(t.esperado) + '%"></span>' : '') + '</span>';
}
function avanceCelda(t, enCurso) {
  const pie = '<strong>' + nb(porc(t.avance)) + '</strong>' + (enCurso && (t.cerrados || t.impHoy) ? '<span class="sub">' + nb('debería ir en ' + porc(t.esperado)) + '</span>' : '');
  return barraAvance(t, enCurso) + '<span class="av-pie">' + pie + '</span>';
}
function desviosHtml(v) {
  const ps = v.desvios.map(d => {
    if (d.tipo === 'falta') return '<span class="pill ' + (d.grave ? 'crit-alta' : 'crit-media') + '">Faltan ' + dur(d.min) + '</span>' + (d.inasistencias ? '<span class="sub">' + cuantos(d.inasistencias, 'inasistencia', 'inasistencias') + '</span>' : '');
    if (d.tipo === 'extra') return '<span class="pill">Extra: ' + dur(d.min) + '</span>';
    const que = [d.min ? dur(d.min) + ' de más' : '', d.sinSalida ? d.sinSalida + ' sin salida' : ''].filter(Boolean).join(' y ');
    return '<span class="pill est-en_curso">En revisión: ' + (que || cuantos(d.turnos, 'turno', 'turnos')) + '</span>';
  }).join('');
  if (ps) return '<span class="desvios">' + ps + '</span>';
  return v.cerrados ? '<span class="pill est-resuelta">Al día</span>' : '<span class="sub">Sin turnos cerrados</span>';
}
function situacionTexto(v) {
  if (!v.desvios.length) return v.cerrados ? 'Al día' : 'Sin turnos cerrados';
  return cap(v.desvios.map(d => d.tipo === 'falta' ? 'por debajo' : d.tipo === 'extra' ? 'con horas extra' : 'con turnos en revisión').join(', '));
}
function quienLiq(c, a) {
  return '<span class="nombre">' + esc(nombreCompleto(c)) + '</span><span class="sub">' + esc(sedeNombre(S, a.sede)) + ', ' + modTexto(a.modalidad).toLowerCase() + (a.reemplaza ? ', ' + esc(reemplazoTexto(a)) : '') + '</span><span class="sub">' + ARS.format(a.valor) + (a.modalidad === 'hora' ? ' la hora' : ' al mes') + '</span>';
}
/* Horas en feriado y en día no laborable de una asignación, y qué pasa con ellas: por hora suman recargo; lo fijo va según convenio. */
function feriadoLiq(a, fer) {
  const rec = recargoDe(S, a, fer);
  return (fer.feriado ? dur(fer.feriado) : 'Nada') + (fer.no_laborable ? '<span class="sub">no&nbsp;laborable: ' + nb(dur(fer.no_laborable)) + '</span>' : '') +
    (a.modalidad === 'hora' ? (rec ? '<span class="sub">incluye&nbsp;' + ARS.format(rec) + ' por&nbsp;feriado</span>' : '') : fer.feriado + fer.no_laborable ? '<span class="sub">feriado según&nbsp;convenio</span>' : '');
}
function filaLiq(c, v, enCurso) {
  const a = v.a, r = v.r;
  const chips = [['verde', r.verde], ['estrella', r.estrella], ['amarillo', r.amarillo], ['rojo', r.rojo], ['revision', r.revision]].filter(x => x[1] > 0).map(x => chip(x[0], x[1])).join('');
  return '<tr><td>' + quienLiq(c, a) + '</td>' +
    '<td class="num"><strong>' + ARS.format(v.impMes) + '</strong><span class="sub">' + nb(dur(v.prev) + ' en ' + cuantos(v.turnos, 'turno', 'turnos')) + '</span>' +
      (v.parcial ? '<span class="sub">' + nb('por parte del mes') + '</span>' : '') + (v.justificados ? '<span class="sub">' + nb(cuantos(v.justificados, 'justificado', 'justificados')) + '</span>' : '') + '</td>' +
    '<td class="c-avance">' + avanceCelda(v, enCurso) + '</td>' +
    '<td class="num"><strong>' + ARS.format(v.impCumplido) + '</strong><span class="sub">' + nb(v.cerrados ? dur(v.cumplido) + ' de ' + dur(v.prevHoy) : 'Nada todavía') + '</span></td>' +
    '<td class="num">' + feriadoLiq(a, r.fer) + '</td>' +
    '<td>' + desviosHtml(v) + '</td>' +
    '<td><span class="chips">' + chips + '</span></td></tr>';
}
/* El mes que viene todavía no empezó: de cada asignación se muestra solo lo previsto. */
function filaPrevista(c, v) {
  return '<tr><td>' + quienLiq(c, v.a) + '</td>' +
    '<td class="num"><strong>' + ARS.format(v.impMes) + '</strong>' + (v.parcial ? '<span class="sub">' + nb('por parte del mes') + '</span>' : '') + '</td>' +
    '<td class="num">' + nb(dur(v.prev)) + '<span class="sub">' + nb(cuantos(v.turnos, 'turno', 'turnos')) + '</span></td>' +
    '<td class="num">' + feriadoLiq(v.a, v.fer) + '</td>' +
    '<td class="num">' + (v.justificados ? nb(cuantos(v.justificados, 'turno', 'turnos')) : 'Ninguna') + '</td></tr>';
}
function totalPrevisto(clase, texto, t) {
  return '<tr' + (clase ? ' class="' + clase + '"' : '') + '><td>' + texto + '</td><td class="num"><strong>' + ARS.format(t.impMes) + '</strong></td><td class="num">' + nb(durTotal(t.prev)) + '<span class="sub">' + nb(cuantos(t.turnos, 'turno', 'turnos')) + '</span></td><td colspan="2"></td></tr>';
}
function totalLiq(clase, texto, t, enCurso) {
  return '<tr' + (clase ? ' class="' + clase + '"' : '') + '><td>' + texto + '</td><td class="num"><strong>' + ARS.format(t.impMes) + '</strong></td><td class="c-avance">' + avanceCelda(t, enCurso) + '</td>' +
    '<td class="num"><strong>' + ARS.format(t.impCumplido) + '</strong></td><td colspan="3"></td></tr>';
}
function resumenLiq(P) {
  const t = P.total, sinCumplir = (P.enCurso ? t.impHoy : t.impMes) - t.impCumplido;
  const cifra = (titulo, valor, sub) => '<div><p class="cifra-t">' + titulo + '</p><p class="cifra">' + valor + '</p><p class="sub">' + sub + '</p></div>';
  if (P.futuro) {
    let recargo = 0;
    for (const p of P.personas) for (const v of p.lineas) recargo += recargoDe(S, v.a, v.fer);
    return '<div class="panel liq-resumen"><div class="cifras">' +
        cifra('Previsto del mes', ARS.format(t.impMes), durTotal(t.prev) + ' en ' + cuantos(t.turnos, 'turno', 'turnos')) +
        cifra('Recargo por feriados', ARS.format(recargo), recargo ? 'Ya está incluido en lo previsto' : 'Ningún turno por hora cae en feriado con recargo') +
        cifra('Equipo', cuantos(P.personas.length, 'persona', 'personas'), cuantos(t.lineas, 'asignación', 'asignaciones') + ' con turnos en el mes') +
      '</div><p class="liq-pie">Es lo que le tocaría cobrar al equipo si se cumplen todos los turnos.</p></div>';
  }
  const notas = [
    t.debajo ? '<span class="pill crit-media">' + cuantos(t.debajo, 'asignación por debajo', 'asignaciones por debajo') + '</span>' : '',
    t.conExtra ? '<span class="pill">' + t.conExtra + ' con horas extra</span>' : '',
    t.aRevisar ? '<span class="pill est-en_curso">' + t.aRevisar + ' con turnos en revisión</span>' : ''
  ].filter(Boolean).join('');
  return '<div class="panel liq-resumen"><div class="cifras">' +
      cifra('Previsto del mes', ARS.format(t.impMes), durTotal(t.prev) + ' en ' + cuantos(t.turnos, 'turno', 'turnos')) +
      cifra(P.enCurso ? 'Cumplido hasta hoy' : 'Cumplido', ARS.format(t.impCumplido), t.cerrados ? durTotal(t.cumplido) + ' cumplidas de ' + durTotal(t.prevHoy) : 'Todavía no cerró ningún turno') +
      (P.enCurso
        ? cifra('Previsto a hoy', ARS.format(t.impHoy), t.cerrados ? cuantos(t.cerrados, 'turno cerrado', 'turnos cerrados') + (sinCumplir > 0 ? ', ' + ARS.format(sinCumplir) + ' sin cumplir' : '') : 'Empieza a contar cuando cierra el primer turno')
        : cifra('Sin cumplir', ARS.format(sinCumplir), durTotal(t.falta) + ' de los turnos del mes')) +
    '</div>' + barraAvance(t, P.enCurso, true) +
    '<p class="liq-pie"><strong>' + porc(t.avance) + '</strong> de lo previsto para el mes ' + (P.enCurso ? 'ya está cumplido.' : 'quedó cumplido.') + (P.enCurso && t.cerrados ? ' La marca muestra dónde debería ir con los turnos ya cerrados: ' + porc(t.esperado) + '.' : '') + '</p>' +
    (notas ? '<p class="liq-notas">' + notas + '</p>' : '') + '</div>';
}
/* Por qué se pierde el presentismo: las faltas sin justificar o las llegadas tarde del mes que llegan al límite. */
function motivoPresentismo(pres) {
  const o = [];
  if (pres.porFaltas) o.push(cuantos(pres.faltas.length, 'falta sin justificar', 'faltas sin justificar') + (pres.faltas.length <= 3 ? ' (' + enLista(pres.faltas.map(diaCorto)) + ')' : ''));
  if (pres.porTardes) o.push(cuantos(pres.tardes.length, 'llegada tarde', 'llegadas tarde'));
  return cap(o.join(' y '));
}
/* Lo que suma el convenio a cada persona con categoría: antigüedad y presentismo, aparte de sus asignaciones. */
function convenioLiq(P) {
  const ps = P.personas.filter(p => p.conv);
  if (!ps.length) {
    return '<div class="panel relleno linea-flex"><p>Para sumar antigüedad y presentismo, en la pestaña Sueldos cargá las categorías del convenio y asignale una a cada persona, con su fecha de ingreso.</p>' +
      '<div class="botones"><button class="btn chico" type="button" data-a="admin" data-tab="sueldos" id="liq-ir-sueldos">Ir a Sueldos</button></div></div>';
  }
  const estado = P.futuro ? 'Previsto' : P.enCurso ? 'Se mantiene' : 'Corresponde';
  const filas = ps.map(p => {
    const v = p.conv, pres = v.pres, base = P.futuro ? p.total.impMes : p.total.impCumplido;
    const antig = v.anios == null ? '<span class="sub">Sin fecha de ingreso</span>'
      : aniosTexto(v.anios) + '<span class="sub">' + (v.pct ? nb(String(v.pct).replace('.', ',') + ' % por año: ' + ARS.format(v.antig)) : 'Sin porcentaje cargado') + '</span>';
    const presTxt = !pres.regla ? '<span class="sub">Sin monto cargado</span>'
      : pres.pierde ? '<span class="pill crit-alta">Se pierde</span><span class="sub">' + esc(motivoPresentismo(pres)) + '</span>'
      : '<span class="pill est-resuelta">' + estado + '</span><span class="sub">' + nb(ARS.format(v.presMonto)) + '</span>';
    return '<tr><td><span class="nombre">' + esc(nombreCompleto(p.c)) + '</span><span class="sub">' + esc(nombreCategoria(v.cat)) + '</span></td>' +
      '<td>' + antig + '</td><td>' + presTxt + '</td>' +
      '<td class="num">' + ARS.format(base) + '</td><td class="num"><strong>' + ARS.format(v.total) + '</strong></td><td class="num"><strong>' + ARS.format(base + v.total) + '</strong></td></tr>';
  }).join('');
  const t = P.total, base = ps.reduce((n, p) => n + (P.futuro ? p.total.impMes : p.total.impCumplido), 0);
  const conv = sueldosDe(S).convenio;
  return '<div class="panel"><div class="tabla-wrap"><table class="tabla-conv"><thead><tr><th>Colaborador y categoría</th><th>Antigüedad</th><th>Presentismo</th>' +
      '<th class="num">' + (P.futuro ? 'Previsto de sus asignaciones' : 'Cumplido de sus asignaciones') + '</th><th class="num">Antigüedad y presentismo</th><th class="num">Total</th></tr></thead><tbody>' + filas + '</tbody>' +
      '<tfoot><tr><td>' + cuantos(ps.length, 'persona con categoría', 'personas con categoría') + '</td><td colspan="2"></td><td class="num"><strong>' + ARS.format(base) + '</strong></td><td class="num"><strong>' + ARS.format(t.adicionales) + '</strong></td><td class="num"><strong>' + ARS.format(base + t.adicionales) + '</strong></td></tr></tfoot></table></div>' +
    '<p class="pie-tabla">' + (REAL ? '' : 'Valores de ejemplo. ') + (conv ? esc(conv) + '. ' : '') + 'Antigüedad: el porcentaje por cada año cumplido al último día del mes, sobre lo que cobra en el mes por sus asignaciones. Presentismo: el monto, salvo que en el mes llegue a las faltas sin justificar o a las llegadas tarde que lo hacen perder' + (P.enCurso ? '; mientras el mes corre, puede perderse todavía' : '') + '. Lo no remunerativo de la categoría todavía no se suma.</p></div>';
}
function adminLiquidacion() {
  const ms = mesesLiquidables(S), mes = mesLiq(), actual = mesDe(S.hoy), P = preliquidacion(S, mes), t = P.total, nombre = nombreMes(mes + '-01');
  let filas = '';
  for (const p of P.personas) {
    for (const v of p.lineas) filas += P.futuro ? filaPrevista(p.c, v) : filaLiq(p.c, v, P.enCurso);
    if (p.lineas.length > 1) {
      const texto = 'Total de ' + esc(nombreCompleto(p.c)) + ', ' + p.lineas.length + ' asignaciones';
      filas += P.futuro ? totalPrevisto('subtotal', texto, p.total) : totalLiq('subtotal', texto, p.total, P.enCurso);
    }
  }
  const selector = '<div class="sedes-sel">' + ms.map(m => '<button type="button" data-a="liq-mes" data-mes="' + m + '" id="lm-' + m + '"' + (m === mes ? ' aria-current="true"' : '') + '><b>' + cap(nombreMes(m + '-01')) + '</b><span>' + (m === actual ? 'Mes en curso' : m < actual ? 'Mes cerrado' : 'Mes que viene') + '</span></button>').join('') + '</div>';
  const bajada = P.futuro
    ? 'Estimación del mes que viene: lo que le toca a cada asignación si se cumplen todos sus turnos, con los horarios, las ausencias y los feriados cargados hoy. Se actualiza sola cuando cambiás una asignación.'
    : P.enCurso
      ? 'Lo previsto sale de las asignaciones: los turnos del mes, por su valor. A medida que los turnos se cierran, el avance muestra cuánto ya se cumplió y dónde hay desvíos para corregir. Cuenta los turnos cerrados hasta el ' + fechaLarga(S.hoy) + '.'
      : 'Mes cerrado. Lo previsto son los turnos que le tocaron a cada asignación, y lo cumplido, sus horas validadas. Lo que siga en revisión se resuelve desde Supervisión.';
  const cabeza = '<h2>Preliquidación de ' + nombre + '</h2><p class="bajada">' + bajada + '</p>';
  if (!t.lineas) {
    return '<section class="seccion">' + cabeza + '<div class="liq-barra">' + selector + '</div>' +
      '<p class="panel vacio">' + (P.enCurso || P.futuro ? 'Todavía no hay turnos previstos para ' + nombre + '. Cuando cargues una asignación, acá aparece lo que le toca cobrar en el mes.' : 'No quedaron turnos de ' + nombre + '.') + '</p></section>';
  }
  const ejemplo = REAL ? '' : 'Valores de ejemplo. ';
  const tabla = P.futuro
    ? '<table class="tabla-liq"><thead><tr><th>Colaborador y asignación</th><th class="num">Previsto del mes</th><th class="num">Horas y turnos</th><th class="num">En feriado</th><th class="num">Ausencias cargadas</th></tr></thead><tbody>' + filas + '</tbody>' +
      '<tfoot>' + totalPrevisto('', 'Total del equipo', t) + '</tfoot></table>'
    : '<table class="tabla-liq"><thead><tr><th>Colaborador y asignación</th><th class="num">Previsto del mes</th><th>Avance</th><th class="num">Cumplido</th><th class="num">En feriado</th><th>Desvíos</th><th>Semáforo del mes</th></tr></thead><tbody>' + filas + '</tbody>' +
      '<tfoot>' + totalLiq('', 'Total del equipo', t, P.enCurso) + '</tfoot></table>';
  const pie = P.futuro
    ? ejemplo + 'Por hora: los turnos del mes por el valor hora, más el recargo de feriado. Fijo: el monto mensual, o la parte que le toca si la asignación no cubre todo el mes. Las ausencias cargadas no se esperan: por hora salen de lo previsto, y lo fijo no cambia.'
    : ejemplo + 'Por hora: lo previsto son los turnos del mes por el valor hora, más el recargo de feriado. Fijo: lo previsto es el monto mensual, o la parte que le toca si la asignación no cubre todo el mes; su avance sirve de control, y la liquidación va según convenio. Lo cumplido son las horas validadas de los turnos cerrados, sin descontar los minutos dentro de la tolerancia: un turno en verde cuenta completo. Los turnos justificados no cuentan como faltante. La hora extra y el descuento por inasistencia todavía no suman ni restan importe: figuran en Desvíos. La planilla trae estos datos, el detalle turno por turno y una columna para cargar ajustes.';
  return '<section class="seccion">' + cabeza +
    '<div class="liq-barra">' + selector + '<div class="botones"><button class="btn primario" type="button" data-a="liq-planilla" id="btn-planilla">Descargar planilla de Excel</button>' +
      (P.futuro ? '' : '<button class="btn" type="button" data-a="estudio-planilla" id="btn-estudio">Novedades para el estudio</button>') + '</div></div>' +
    resumenLiq(P) +
    '<div class="panel"><div class="tabla-wrap">' + tabla + '</div><p class="pie-tabla">' + pie + '</p></div></section>' +
    '<section class="seccion" id="liq-convenio"><h2>Antigüedad y presentismo de ' + nombre + '</h2><p class="bajada">Lo que el convenio suma a cada persona con categoría, además de sus asignaciones. Las reglas se cargan en la pestaña Sueldos.</p>' + convenioLiq(P) + '</section>';
}

/* ---------- Administración: tablero del dueño ---------- */

/* En una pantalla: lo urgente, cómo están las sedes ahora y cómo viene el mes en cobertura, faltas, hora extra y costo. */
function adminTablero() {
  const mes = mesDe(S.hoy), sedes = tableroSedes(S, mes), alertas = alertasTablero(S);
  const t = sedes.reduce((o, x) => {
    for (const k of ['trabajando', 'pedidas', 'sinIngresar', 'turnos', 'faltas', 'justificadas', 'extra', 'revision', 'contratadas', 'cubiertas', 'impMes', 'impHoy', 'impCumplido', 'cerrados']) o[k] += x[k];
    return o;
  }, { trabajando: 0, pedidas: 0, sinIngresar: 0, turnos: 0, faltas: 0, justificadas: 0, extra: 0, revision: 0, contratadas: 0, cubiertas: 0, impMes: 0, impHoy: 0, impCumplido: 0, cerrados: 0 });
  t.avance = t.impMes ? t.impCumplido / t.impMes : 0;
  t.esperado = t.impMes ? t.impHoy / t.impMes : 0;
  const pct = (a, b) => (b ? porc(a / b) : '—');
  const cifra = (titulo, valor, sub, extra) => '<div><p class="cifra-t">' + titulo + '</p><p class="cifra">' + valor + '</p><p class="sub">' + sub + '</p>' + (extra || '') + '</div>';
  const irA = a => !a.ir ? '' : a.ir === 'supervisor' ? '<a class="btn chico" href="#supervisor">Ver en Supervisión</a>'
    : '<button class="btn chico" type="button" data-a="admin" data-tab="' + a.ir + '">Ver en ' + (a.ir === 'cronograma' ? 'Cronograma' : a.ir === 'personas' ? 'Personas' : a.ir) + '</button>';
  const avisos = alertas.length
    ? '<ul class="alertas-tablero">' + alertas.map(a => '<li class="nota ' + a.nivel + '"><p>' + esc(a.texto) + '</p>' + irA(a) + '</li>').join('') + '</ul>'
    : '<p class="nota ok">Nada urgente: no falta nadie, no hay fichajes ni turnos esperando y los pedidos están respondidos.</p>';
  const filas = sedes.map(x => {
    const luces = x.hoy.length ? '<span class="chip-luz luces-sede" aria-hidden="true">' + x.hoy.slice(0, 12).map(j => luz(ev(S, j).estado)).join('') + (x.hoy.length > 12 ? '<b>+' + (x.hoy.length - 12) + '</b>' : '') + '</span>' : '';
    const pide = (x.pedidas ? 'El contrato pide ' + x.pedidas + ' a esta hora' : 'Sin horario contratado a esta hora') + (x.sinIngresar ? '; ' + cuantos(x.sinIngresar, 'no llegó', 'no llegaron') : '') + '.';
    return '<tr><th scope="row"><span class="nombre">' + esc(x.sede.nombre) + '</span></th>' +
      '<td data-t="Ahora"><span class="tab-ahora">' + luces + '<strong>' + x.trabajando + ' trabajando</strong></span><span class="sub">' + pide + '</span></td>' +
      '<td class="num" data-t="Cobertura del mes"><strong>' + pct(x.cubiertas, x.contratadas) + '</strong><span class="sub">' + (x.contratadas ? durTotal(x.cubiertas) + ' de ' + durTotal(x.contratadas) : 'Sin horario contratado') + '</span></td>' +
      '<td class="num" data-t="Faltas"><strong>' + x.faltas + '</strong><span class="sub">' + (x.turnos ? 'de ' + cuantos(x.turnos, 'turno', 'turnos') : 'Sin turnos cerrados') + (x.justificadas ? ', ' + cuantos(x.justificadas, 'ausencia', 'ausencias') : '') + '</span></td>' +
      '<td class="num" data-t="Horas extra"><strong>' + (x.extra ? dur(x.extra) : '0') + '</strong>' + (x.revision ? '<span class="sub">' + cuantos(x.revision, 'turno', 'turnos') + ' en revisión</span>' : '') + '</td>' +
      '<td class="c-avance" data-t="Cumplido del mes">' + (x.impMes ? barraAvance(x, true) + '<span class="av-pie"><strong>' + nb(ARS.format(x.impCumplido)) + '</strong><span class="sub">' + nb('de ' + ARS.format(x.impMes)) + '</span></span>' : '<span class="sub">Sin asignaciones con valor</span>') + '</td></tr>';
  }).join('');
  const nombre = nombreMes(mes + '-01');
  return '<section class="seccion" id="tablero"><h2>Cómo viene ' + nombre + '</h2>' + avisos +
      '<div class="panel liq-resumen"><div class="cifras">' +
        cifra('Trabajando ahora', String(t.trabajando), (t.pedidas ? 'El contrato pide ' + t.pedidas + ' a esta hora' : 'Ninguna sede tiene horario contratado a esta hora') + (t.sinIngresar ? '. ' + cuantos(t.sinIngresar, 'persona no llegó', 'personas no llegaron') : '') + '.') +
        cifra('Cobertura del mes', pct(t.cubiertas, t.contratadas), t.contratadas ? durTotal(t.cubiertas) + ' cubiertas de ' + durTotal(t.contratadas) + ' de servicio que pide el contrato hasta hoy.' : 'Falta cargar el horario contratado de cada sede, en Cronograma.') +
        cifra('Faltas sin justificar', String(t.faltas), t.turnos ? pct(t.faltas, t.turnos) + ' de ' + cuantos(t.turnos, 'turno cerrado', 'turnos cerrados') + (t.justificadas ? '. Aparte, ' + cuantos(t.justificadas, 'ausencia justificada', 'ausencias justificadas') : '') + '.' : 'Todavía no cerró ningún turno del mes.') +
        cifra('Horas extra', t.extra ? dur(t.extra) : '0', 'verificadas por supervisión' + (t.revision ? '; ' + cuantos(t.revision, 'turno espera', 'turnos esperan') + ' revisión' : '') + '.') +
        cifra('Cumplido del mes', ARS.format(t.impCumplido), 'de ' + ARS.format(t.impMes) + ' previsto' + (t.impMes ? ', ' + porc(t.avance) : '') + '.') +
      '</div>' + (t.impMes ? barraAvance(t, true, true) + '<p class="liq-pie">La marca muestra dónde debería ir con los turnos ya cerrados: ' + porc(t.esperado) + '. El detalle, en Preliquidación.</p>' : '') + '</div>' +
    '</section>' +
    '<section class="seccion" id="tablero-sedes"><h2>Cada sede</h2><p class="bajada">Ahora: quiénes trabajan y cuántos pide el contrato a esta hora. Cobertura: de las horas de servicio que pide el contrato en el mes (cada hora de cada persona), cuántas quedaron cubiertas. Cumplido: lo de sus asignaciones contra lo previsto, como en la preliquidación.</p>' +
      (filas ? '<div class="panel"><div class="tabla-wrap"><table class="tabla-liq tabla-tablero"><thead><tr><th>Sede</th><th>Ahora</th><th class="num">Cobertura del mes</th><th class="num">Faltas</th><th class="num">Horas extra</th><th>Cumplido del mes</th></tr></thead><tbody>' + filas + '</tbody></table></div></div>'
        : '<p class="panel vacio">Todavía no hay sedes cargadas.</p>') + '</section>' +
    informeHtml();
}
/* Para cada cliente: el informe de cumplimiento de su sede en un mes, en Excel. */
function mesesInforme() { return mesesLiquidables(S).filter(m => m <= mesDe(S.hoy)); }
function informeHtml() {
  const d = S.ui.drafts, sedes = S.sedes.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (!sedes.length) return '';
  const ms = mesesInforme(), sede = sedes.some(s => s.id === d.infSede) ? d.infSede : sedes[0].id, mes = ms.indexOf(d.infMes) >= 0 ? d.infMes : ms[0];
  return '<section class="seccion" id="informe"><h2>Informe para cada cliente</h2><p class="bajada">Por sede y por mes: las horas de servicio que pide el contrato contra las cubiertas, día por día, cada ausencia y cómo se cubrió, y las novedades de la sede. Las ausencias van sin nombres ni motivos, para mandarlo tal cual.</p>' +
    '<div class="panel relleno form-informe"><label class="campo" for="inf-sede">Sede<select id="inf-sede" data-draft="infSede">' + sedes.map(s => '<option value="' + esc(s.id) + '"' + (s.id === sede ? ' selected' : '') + '>' + esc(s.nombre) + (s.activa === false ? ' (de baja)' : '') + '</option>').join('') + '</select></label>' +
      '<label class="campo" for="inf-mes">Mes<select id="inf-mes" data-draft="infMes">' + ms.map(m => '<option value="' + m + '"' + (m === mes ? ' selected' : '') + '>' + cap(nombreMes(m + '-01')) + (m === mesDe(S.hoy) ? ', hasta hoy' : '') + '</option>').join('') + '</select></label>' +
      '<button class="btn primario" type="button" data-a="informe-bajar" id="btn-informe">Descargar el informe en Excel</button></div></section>';
}
/* Las hojas del informe: Resumen, Día por día, Ausencias y Novedades. */
function planillaInforme(sedeId, mes) {
  const X = cumplimientoSede(S, sedeId, mes), s = S.sedes.find(x => x.id === sedeId), h = min => ({ v: Math.round(min / 60 * 100) / 100, e: 'dec' });
  const negr = v => ({ v: v, e: 'negrita' }), titulos = l => l.map(v => ({ v: v, e: 'titulo' }));
  const fin = X.enCurso ? S.hoy : X.dias[X.dias.length - 1].f, periodo = (X.enCurso ? 'Del 1 al ' + fechaMedia(fin) : cap(nombreMes(mes + '-01'))) + ' de ' + mes.slice(0, 4);
  const cuentan = X.dias.filter(x => x.cuenta);
  const resumen = [
    [negr('Informe de cumplimiento')], [negr('Sede'), s ? s.nombre : ''], [negr('Período'), periodo], [negr('Preparado por'), 'Desarrollos Empresariales, el ' + fechaLarga(S.hoy)], [],
    titulos(['Horas de servicio que pide el contrato', 'Horas de servicio cubiertas', 'Cumplimiento', 'Días con servicio', 'Ausencias', 'Ausencias cubiertas por el resto del equipo', 'Novedades de la sede']),
    [h(X.contratadas), h(X.cubiertas), { v: X.contratadas ? X.cubiertas / X.contratadas : 0, e: 'pct' }, cuentan.filter(x => x.pedidas).length, X.ausencias.length, X.ausencias.filter(a => a.pedidas && !a.sinCubrir).length, X.novedades.length], [],
    [{ v: 'Horas de servicio: cada hora de cada persona que pide el contrato; si pide dos personas de 8 a 14, son 12 por día. Cubiertas: en cada momento, la gente que trabajó en la sede, hasta lo que pide el contrato; si pide dos y trabajan tres, cuentan dos.', e: 'nota' }]
  ];
  const dia = [titulos(['Fecha', 'Horas de servicio que pide el contrato', 'Horas de servicio cubiertas', 'Cumplimiento', 'Ausencias', 'Feriado'])]
    .concat(cuentan.map(x => [{ v: x.f, e: 'fecha' }, h(x.pedidas), h(x.cubiertas), { v: x.pedidas ? x.cubiertas / x.pedidas : null, e: 'pct' }, x.ausencias, x.feriado ? x.feriado.nombre : '']));
  const aus = [titulos(['Fecha', 'Turno', 'Horas de servicio que pedía el contrato', 'Horas sin cubrir', 'Cómo se cubrió'])]
    .concat(X.ausencias.map(a => [{ v: a.f, e: 'fecha' }, hm(a.ti) + ' a ' + hm(a.tf), h(a.pedidas), h(a.sinCubrir), a.como]));
  const nov = [titulos(['Fecha', 'Hora', 'Tipo', 'Urgencia', 'Qué pasó', 'Estado'])]
    .concat(X.novedades.map(n => [{ v: n.f, e: 'fecha' }, { v: n.m, e: 'hora' }, TIPOS_NOV[n.tipo] || n.tipo, CRITICIDAD[n.crit] || n.crit, n.texto, ESTADOS_NOV[n.estado] || n.estado]));
  return [
    { nombre: 'Resumen', anchos: [26, 18, 14, 14, 12, 22, 14], filas: resumen },
    { nombre: 'Día por día', anchos: [12, 16, 14, 13, 11, 26], fijas: 1, filas: dia },
    { nombre: 'Ausencias', anchos: [12, 16, 16, 12, 46], fijas: 1, filas: aus },
    { nombre: 'Novedades', anchos: [12, 8, 26, 10, 60, 12], fijas: 1, filas: nov }
  ];
}
function descargarInforme() {
  const sede = $('#inf-sede'), mes = $('#inf-mes');
  if (!sede || !mes) return;
  const s = S.sedes.find(x => x.id === sede.value), slug = sinAcentos(s ? s.nombre : 'sede').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  aviso('Informe descargado: ' + bajarPlanilla(planillaInforme(sede.value, mes.value), 'cumplimiento-' + slug + '-' + mes.value + '.xlsx') + '.');
}

/* Para el estudio contable: una fila por persona con lo del mes, y el detalle de ausencias, faltas y llegadas tarde. */
function planillaEstudio(mes) {
  const N = novedadesEstudio(S, mes), h = min => ({ v: Math.round(min / 60 * 100) / 100, e: 'dec' }), titulos = l => l.map(v => ({ v: v, e: 'titulo' }));
  const dni = c => c.dni || '';
  const filas = [titulos(['DNI', 'Apellido', 'Nombre', 'Categoría', 'Fecha de ingreso', 'Antigüedad, años', 'Turnos cerrados', 'Horas trabajadas', 'De esas, en feriado', 'En día no laborable', 'Horas extra verificadas',
    'Faltas sin justificar, días', 'Llegadas tarde, días', 'Vacaciones, días', 'Licencias, días', 'Francos, días', 'Ausencias con aviso, días', 'Presentismo', 'Por qué lo pierde', 'Turnos en revisión'])]
    .concat(N.map(x => [dni(x.c), x.c.apellido || '', x.c.nombre, x.cat ? [x.cat.codigo, x.cat.nombre].filter(Boolean).join(' ') : '', x.c.ingreso ? { v: x.c.ingreso, e: 'fecha' } : '', x.anios == null ? '' : x.anios,
      x.turnos, h(x.horas), h(x.feriado), h(x.noLaborable), h(x.extra), x.faltas.length, x.tardes.length, x.vacaciones, x.licencia, x.franco, x.avisos.length,
      x.presentismo === 'corresponde' ? 'Corresponde' : x.presentismo === 'pierde' ? 'No corresponde' : 'Sin categoría o sin regla', x.motivoPres, x.revision]));
  const aus = [titulos(['DNI', 'Persona', 'Ausencia', 'Desde', 'Hasta', 'Días en el mes'])];
  const det = [titulos(['DNI', 'Persona', 'Fecha', 'Qué'])];
  for (const x of N) {
    for (const l of x.licencias) aus.push([dni(x.c), nombreCompleto(x.c), TIPOS_LIC[l.tipo] || l.tipo, { v: l.desde, e: 'fecha' }, { v: l.hasta, e: 'fecha' }, l.dias]);
    for (const f of x.avisos) aus.push([dni(x.c), nombreCompleto(x.c), MOTIVOS.aviso, { v: f, e: 'fecha' }, { v: f, e: 'fecha' }, 1]);
    for (const f of x.faltas) det.push([dni(x.c), nombreCompleto(x.c), { v: f, e: 'fecha' }, 'Falta sin justificar']);
    for (const f of x.tardes) det.push([dni(x.c), nombreCompleto(x.c), { v: f, e: 'fecha' }, 'Llegada tarde']);
  }
  const nota = [[{ v: 'Novedades de ' + nombreMes(mes + '-01') + ' de ' + mes.slice(0, 4) + (mes === mesDe(S.hoy) ? ', hasta el ' + fechaLarga(S.hoy) : '') + '. Horas trabajadas: las validadas de los turnos cerrados, como en la preliquidación (los minutos dentro de la tolerancia no se descuentan). La hora extra figura aparte. Faltas y llegadas tarde se cuentan por día.', e: 'nota' }]];
  return [
    { nombre: 'Novedades del mes', anchos: [12, 16, 16, 24, 12, 10, 9, 10, 10, 10, 10, 10, 10, 10, 10, 10, 11, 18, 26, 10], fijas: 1, filtro: true, filas: filas },
    { nombre: 'Ausencias', anchos: [12, 24, 20, 12, 12, 10], fijas: 1, filas: aus },
    { nombre: 'Faltas y llegadas tarde', anchos: [12, 24, 12, 22], fijas: 1, filas: det },
    { nombre: 'Cómo se calcula', anchos: [110], filas: nota }
  ];
}
function descargarEstudio() {
  const mes = mesLiq();
  aviso('Novedades descargadas: ' + bajarPlanilla(planillaEstudio(mes), 'novedades-estudio-' + mes + '.xlsx') + '.');
}

/* La planilla de Excel de la preliquidación: el resumen por asignación con una columna para ajustar, el detalle turno por turno y las referencias. */
function planillaLiquidacion(P) {
  const h2 = min => Math.round(min / 60 * 100) / 100, dec = min => ({ v: h2(min), e: 'dec' }), ent = n => ({ v: n, e: 'entero' });
  const cols = [
    ['colab', 'Colaborador', 26], ['sede', 'Sede', 22], ['mod', 'Modalidad', 11], ['valor', 'Valor por hora o por mes ($)', 14],
    ['turnos', 'Turnos previstos del mes', 10], ['hPrev', 'Horas previstas del mes', 11], ['iPrev', 'Importe previsto del mes ($)', 15],
    ['cerr', 'Turnos cerrados', 9], ['hHoy', 'Horas previstas a la fecha', 11], ['hCum', 'Horas cumplidas', 11], ['hFalta', 'Horas que faltan', 10],
    ['inas', 'Inasistencias', 12], ['just', 'Turnos justificados', 11], ['hFer', 'Horas en feriado', 10], ['hNoLab', 'Horas en día no laborable', 11],
    ['rec', 'Recargo por feriado, ya incluido ($)', 14], ['iCum', 'Importe cumplido ($)', 15], ['av', 'Avance del mes', 9], ['cumpl', 'Cumplimiento a la fecha', 13],
    ['hExtra', 'Horas extra verificadas', 10], ['hRev', 'Horas en revisión', 10], ['sinSal', 'Turnos sin salida', 9], ['sit', 'Situación', 46],
    ['ajuste', 'Ajuste ($)', 13], ['liquidar', 'A liquidar ($)', 15]
  ];
  const L = {};
  cols.forEach((c, i) => { L[c[0]] = columna(i); });
  const razon = (arriba, abajo, n) => 'IF(' + L[abajo] + n + '=0,0,' + L[arriba] + n + '/' + L[abajo] + n + ')';
  const resumen = [cols.map(c => ({ v: c[1], e: 'titulo' }))];
  for (const p of P.personas) for (const v of p.lineas) {
    const n = resumen.length + 1, r = v.r, a = v.a;
    const f = {
      colab: nombreCompleto(p.c), sede: sedeNombre(S, a.sede), mod: modTexto(a.modalidad) + (a.reemplaza ? ', ' + reemplazoTexto(a) : ''), valor: ent(a.valor),
      turnos: v.turnos, hPrev: dec(v.prev), iPrev: ent(v.impMes), cerr: v.cerrados, hHoy: dec(v.prevHoy), hCum: dec(v.cumplido),
      hFalta: { v: Math.round((h2(v.prevHoy) - h2(v.cumplido)) * 100) / 100, e: 'dec', f: L.hHoy + n + '-' + L.hCum + n },
      inas: r.inasistencias, just: v.justificados, hFer: dec(r.fer.feriado), hNoLab: dec(r.fer.no_laborable), rec: ent(recargoFeriado(S, a, r)), iCum: ent(v.impCumplido),
      av: { v: v.avance, e: 'pct', f: razon('iCum', 'iPrev', n) }, cumpl: { v: h2(v.prevHoy) ? h2(v.cumplido) / h2(v.prevHoy) : 0, e: 'pct', f: razon('hCum', 'hHoy', n) },
      hExtra: dec(r.extra), hRev: dec(r.enRevision), sinSal: r.sinSalida, sit: P.futuro ? 'Todavía no empezó' : situacionTexto(v),
      ajuste: { v: null, e: 'ajuste' }, liquidar: { v: v.impCumplido, e: 'entero', f: L.iCum + n + '+' + L.ajuste + n }
    };
    resumen.push(cols.map(c => f[c[0]]));
  }
  const ult = resumen.length, nt = ult + 1, t = P.total;
  const suma = (k, e) => ({ v: resumen.slice(1).reduce((s, fila) => { const c = fila[cols.findIndex(x => x[0] === k)]; return s + (c && typeof c === 'object' ? c.v || 0 : c || 0); }, 0), e: e, f: 'SUM(' + L[k] + '2:' + L[k] + ult + ')' });
  const tot = { colab: { v: 'Total del equipo', e: 'total' }, av: { v: t.avance, e: 'totalPct', f: razon('iCum', 'iPrev', nt) } };
  for (const k of ['turnos', 'cerr', 'inas', 'just', 'sinSal', 'iPrev', 'rec', 'iCum', 'ajuste', 'liquidar']) tot[k] = suma(k, 'totalEntero');
  for (const k of ['hPrev', 'hHoy', 'hCum', 'hFalta', 'hFer', 'hNoLab', 'hExtra', 'hRev']) tot[k] = suma(k, 'totalDec');
  /* Lo guardado da lo mismo que la fórmula: sale de las horas redondeadas que se ven en la planilla. */
  tot.cumpl = { v: tot.hHoy.v ? tot.hCum.v / tot.hHoy.v : 0, e: 'totalPct', f: razon('hCum', 'hHoy', nt) };
  resumen.push(cols.map(c => tot[c[0]] || { v: null, e: 'total' }));

  /* Por persona: lo de sus asignaciones, la antigüedad y el presentismo, con un ajuste y el total a liquidar. El mes que viene no la lleva. */
  const porPersona = [];
  const colsP = [['colab', 'Colaborador', 26], ['cat', 'Categoría', 26], ['ingreso', 'Fecha de ingreso', 12], ['anios', 'Antigüedad, años', 10], ['base', 'Cumplido de sus asignaciones ($)', 15],
    ['pct', 'Antigüedad, % por año', 10], ['antig', 'Antigüedad ($)', 13], ['faltas', 'Faltas sin justificar', 10], ['tardes', 'Llegadas tarde', 10], ['pres', 'Presentismo', 30], ['presM', 'Presentismo ($)', 13],
    ['asig', 'A liquidar de sus asignaciones ($)', 15], ['ajuste', 'Ajuste ($)', 13], ['total', 'Total a liquidar ($)', 15]];
  const LP = {};
  colsP.forEach((c, i) => { LP[c[0]] = columna(i); });
  if (!P.futuro) {
    const hoja = "'Preliquidación'!", rango = k => hoja + '$' + L[k] + '$2:$' + L[k] + '$' + ult;
    porPersona.push(colsP.map(c => ({ v: c[1], e: 'titulo' })));
    for (const p of P.personas) {
      const n = porPersona.length + 1, v = p.conv, pres = v ? v.pres : presentismoDe(S, p.c.id, P.mes);
      const liq = p.total.impCumplido;
      const f = {
        colab: nombreCompleto(p.c), cat: v ? nombreCategoria(v.cat) : null, ingreso: p.c.ingreso ? { v: p.c.ingreso, e: 'fecha' } : null, anios: v && v.anios != null ? v.anios : null,
        base: { v: p.total.impCumplido, e: 'entero', f: 'SUMIF(' + rango('colab') + ',' + LP.colab + n + ',' + rango('iCum') + ')' },
        pct: v && v.pct ? { v: v.pct, e: 'dec' } : null,
        antig: { v: v ? v.antig : 0, e: 'entero', f: 'IF(OR(' + LP.anios + n + '="",' + LP.pct + n + '=""),0,ROUND(' + LP.base + n + '*' + LP.pct + n + '/100*' + LP.anios + n + ',0))' },
        faltas: pres.faltas.length, tardes: pres.tardes.length,
        pres: !v ? 'Sin categoría' : !pres.regla ? 'Sin monto cargado' : pres.pierde ? 'Se pierde: ' + motivoPresentismo(pres).toLowerCase() : P.enCurso ? 'Se mantiene hasta hoy' : 'Corresponde',
        presM: { v: v ? v.presMonto : 0, e: 'entero' },
        asig: { v: liq, e: 'entero', f: 'SUMIF(' + rango('colab') + ',' + LP.colab + n + ',' + rango('liquidar') + ')' },
        ajuste: { v: null, e: 'ajuste' },
        total: { v: liq + (v ? v.total : 0), e: 'entero', f: LP.asig + n + '+' + LP.antig + n + '+' + LP.presM + n + '+' + LP.ajuste + n }
      };
      porPersona.push(colsP.map(c => f[c[0]]));
    }
    const ultP = porPersona.length, sumaP = (k, e) => ({ v: porPersona.slice(1).reduce((s0, fila) => { const c = fila[colsP.findIndex(x => x[0] === k)]; return s0 + (c && typeof c === 'object' ? c.v || 0 : c || 0); }, 0), e: e, f: 'SUM(' + LP[k] + '2:' + LP[k] + ultP + ')' });
    const totP = { colab: { v: 'Total del equipo', e: 'total' } };
    for (const k of ['base', 'antig', 'faltas', 'tardes', 'presM', 'asig', 'ajuste', 'total']) totP[k] = sumaP(k, 'totalEntero');
    porPersona.push(colsP.map(c => totP[c[0]] || { v: null, e: 'total' }));
  }

  const colsT = [['Fecha', 12], ['Día', 11], ['Colaborador', 26], ['Sede', 22], ['Modalidad', 11], ['Entrada prevista', 9], ['Salida prevista', 9], ['Entrada', 9], ['Salida', 9], ['Salida validada', 10],
    ['Horas previstas', 10], ['Horas cumplidas', 10], ['Horas extra verificadas', 10], ['Horas en revisión', 10], ['Semáforo', 13], ['Detalle', 38], ['Feriado', 32], ['Entrada por', 24], ['Salida por', 24]];
  const hm0 = m => (m == null ? null : { v: m, e: 'hora' }), turnos = [];
  for (const p of P.personas) for (const v of p.lineas) {
    const quien = nombreCompleto(p.c), mod = modTexto(v.a.modalidad);
    const linea = (f, sede, ti, tf, resto) => { const x = feriadoEl(S, f); return { f: f, quien: quien, ti: ti, fila: [{ v: f, e: 'fecha' }, cap(DIAS[diaSemana(f)]), quien, sedeNombre(S, sede), mod, hm0(ti), hm0(tf)].concat(resto.slice(0, 9), [x ? x.nombre : null], resto.slice(9)) }; };
    for (const j of S.jornadas) {
      if (j.a !== v.a.id || mesDe(j.f) !== P.mes) continue;
      const e = ev(S, j), hecho = j.cerrada && !j.justif;
      turnos.push(linea(j.f, j.sede, j.ti, j.tf, [hm0(j.entrada), hm0(j.salida), j.rev ? hm0(j.salidaVal) : null, j.justif ? null : dec(j.tf - j.ti), hecho ? dec(acreditado(j, e, S.P).min) : null,
        e.extra ? dec(e.extra) : null, e.enRevision ? dec(e.enRevision) : null, NOMBRE_ESTADO[e.estado] || '', e.detalle, j.metodoIn ? cap(METODO[j.metodoIn] || '') : null, j.metodoOut ? cap(METODO[j.metodoOut] || '') : null]));
    }
    for (const x of v.porVenir) turnos.push(linea(x.f, v.a.sede, x.ti, x.tf, [null, null, null, x.lic ? null : dec(x.tf - x.ti), null, null, null, x.lic ? 'Justificada' : 'Por venir', x.lic ? TIPOS_LIC[x.lic] + ' cargada' : 'Según la asignación de hoy', null, null]));
  }
  turnos.sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : a.quien < b.quien ? -1 : a.quien > b.quien ? 1 : a.ti - b.ti));

  const anio = P.mes.slice(0, 4), cuando = fechaMedia(S.hoy) + ' de ' + S.hoy.slice(0, 4) + ', ' + hm(S.ahora);
  const N = t0 => ({ v: t0, e: 'nota' }), B = t0 => ({ v: t0, e: 'negrita' });
  const refs = [
    [B('Preliquidación de ' + nombreMes(P.mes + '-01') + ' de ' + anio)],
    [N('Estado'), N(P.futuro ? 'Mes que viene. Todavía no empezó: todo es lo previsto con lo cargado hoy.' : P.enCurso ? 'Mes en curso. Cuenta los turnos cerrados hasta el ' + cuando + '.' : 'Mes cerrado.')],
    [N('Planilla generada'), N('El ' + cuando + '.')],
    [],
    [B('Cómo se calcula')],
    [N('Previsto del mes'), N('Los turnos del mes de cada asignación: los que ya quedaron registrados y, si el mes corre, los que faltan según la asignación de hoy.')],
    [N('Por hora'), N('Importe: las horas por el valor hora, más el recargo de feriado (' + S.P.recFeriado + ' % en feriado nacional y ' + S.P.recNoLab + ' % en día no laborable).')],
    [N('Fijo'), N('El importe previsto es el monto mensual, o la parte que le toca si la asignación no cubre todo el mes. El importe cumplido avanza con las horas cumplidas. Sirve de control: la liquidación va según convenio.')],
    [N('Horas cumplidas'), N('Las horas validadas de los turnos cerrados, dentro del horario del turno y sin descontar los minutos de tolerancia (' + S.P.gracia + ' min al llegar y al salir). Un turno en verde o con estrella cuenta completo.')],
    [N('Turnos justificados'), N('Licencia, vacaciones, franco o ausencia con aviso. No cuentan como faltante: por hora salen de lo previsto y en lo fijo se dan por cumplidos.')],
    [N('Horas extra y en revisión'), N('No suman importe. Las extra ya las verificó supervisión. Las que están en revisión esperan que supervisión las resuelva.')],
    [N('Ajuste y A liquidar'), N('La columna Ajuste viene vacía para cargar sumas o descuentos. A liquidar es el importe cumplido más el ajuste.')],
    [N('Semáforo'), N('Verde: turno correcto. Amarillo: llegó o salió fuera de la tolerancia de ' + S.P.gracia + ' min. Rojo: inasistencia o demora mayor a ' + S.P.rojo + ' min. Estrella: hora extra verificada.')]
  ];
  if (!P.futuro) {
    const su = sueldosDe(S);
    refs.push([],
      [B('Por persona')],
      [N('Convenio'), N(su.convenio || 'Sin cargar')],
      [N('Antigüedad'), N(su.antiguedad ? String(su.antiguedad).replace('.', ',') + ' % por cada año cumplido al último día del mes, sobre lo cumplido de sus asignaciones. Solo para quien tiene categoría y fecha de ingreso.' : 'Sin porcentaje cargado.')],
      [N('Presentismo'), N(su.presMonto != null ? ARS.format(su.presMonto) + ' por mes. Se pierde con ' + [su.presFaltas != null ? cuantos(su.presFaltas, 'falta sin justificar', 'faltas sin justificar') : '', su.presTardes != null ? cuantos(su.presTardes, 'llegada tarde', 'llegadas tarde') : ''].filter(Boolean).join(' o con ') + ' en el mes.' : 'Sin monto cargado.')],
      [N('Total a liquidar'), N('Lo que va a liquidar de sus asignaciones (con los ajustes de la hoja Preliquidación), más la antigüedad, el presentismo y el ajuste de esta hoja. Lo no remunerativo de la categoría todavía no se suma.')]);
    if (su.escalaDesde) refs.splice(refs.length - 4, 0, [N('Escala vigente desde'), N(fechaMedia(su.escalaDesde) + ' de ' + su.escalaDesde.slice(0, 4) + '.')]);
  }
  return [
    { nombre: 'Preliquidación', anchos: cols.map(c => c[2]), fijas: 1, filtro: ult, apaisada: true, filas: resumen }].concat(P.futuro ? [] : [
    { nombre: 'Por persona', anchos: colsP.map(c => c[2]), fijas: 1, filtro: porPersona.length - 1, apaisada: true, filas: porPersona }]).concat([
    { nombre: 'Turnos', anchos: colsT.map(c => c[1]), fijas: 1, filtro: true, apaisada: true, filas: [colsT.map(c => ({ v: c[0], e: 'titulo' }))].concat(turnos.map(x => x.fila)) },
    { nombre: 'Referencias', anchos: [28, 110], filas: refs }
  ]);
}
/* Arma la planilla del mes que se está mirando y la baja al equipo. Devuelve el nombre del archivo. */
function descargarPlanilla() {
  const P = preliquidacion(S, mesLiq());
  return bajarPlanilla(planillaLiquidacion(P), 'preliquidacion-' + P.mes + '.xlsx');
}
/* Arma la planilla con la fecha y hora de ahora y la descarga. Devuelve el nombre del archivo. */
function bajarPlanilla(hojas, nombre) {
  const p = S.hoy.split('-').map(Number);
  const bytes = xlsx(hojas, { a: p[0], m: p[1], d: p[2], h: Math.floor(S.ahora / 60), mi: S.ahora % 60 });
  const url = URL.createObjectURL(new Blob([bytes], { type: TIPO_XLSX }));
  const a = document.createElement('a');
  a.href = url; a.download = nombre; a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return nombre;
}

/* ---------- Configuración ---------- */

/* La última vista que se dibujó sin contar Configuración: a esa se vuelve desde ahí. */
let rutaPrevia = null;
/* La que está dibujada ahora: al pasar a otra, la página arranca desde arriba. */
let rutaDibujada = null;

/* Una pantalla en miniatura con los colores de cada apariencia. La de Automático muestra mitad y mitad. */
function muestraTema(t) {
  const una = x => '<span class="tema-muestra ' + x + '"><i></i></span>';
  return '<span class="tema-vista" aria-hidden="true">' + (t === 'telefono' ? una('claro') + una('oscuro') : una(t)) + '</span>';
}
function vistaConfig() {
  const t = temaActual();
  /* En el sitio publicado, la vista anterior puede ser de otra persona que usó este equipo: solo vale si esta también la tiene. */
  const volver = REAL ? (rutasPermitidas().indexOf(rutaPrevia) >= 0 ? rutaPrevia : rutaInicial()) : rutaPrevia || 'colaborador';
  const vistas = REAL ? { colaborador: 'Mi jornada', supervisor: 'Supervisión', administracion: 'Administración' } : { colaborador: 'Colaborador', supervisor: 'Supervisor', administracion: 'Administración' };
  const temas = TEMAS.map(x => '<label><input type="radio" name="tema" value="' + x[0] + '" id="tema-' + x[0] + '"' + (x[0] === t ? ' checked' : '') + '>' +
    '<span class="tema-tarjeta">' + muestraTema(x[0]) + '<span class="tema-nombre">' + x[1] + '</span></span></label>').join('');
  const destinos = [
    ['reglas', 'Reglas', 'Tolerancias del semáforo, topes de horas por día y tiempo entre sedes'],
    ['feriados', 'Feriados', 'Calendario y recargo para el pago por hora'],
    ['sueldos', 'Sueldos', 'Convenio, categorías, antigüedad y presentismo'],
    ['sedes', 'Sedes', 'Ubicación, forma de fichar y pantallas'],
    ['personas', 'Personas', 'Altas, de a una o desde una planilla, roles, claves y teléfonos'],
    ['registro', 'Registro y copia de los datos', 'Quién cambió qué y cuándo, y una copia de todo en Excel']
  ].filter(d => ADMIN_TABS.some(x => x[0] === d[0]));
  const empresa = REAL && S.yo.rol !== 'admin' ? '' :
    '<section class="seccion"><h2>De la empresa</h2><p class="bajada">Lo que vale para todo el equipo se configura en Administración.</p>' +
    '<ul class="panel lista-ir">' + destinos.map(d => '<li><a href="#administracion" data-a="ir-admin" data-tab="' + d[0] + '" id="ir-' + d[0] + '"><b>' + d[1] + '</b><span>' + d[2] + '</span></a></li>').join('') + '</ul></section>';
  return '<div class="pagina config">' +
    '<div class="titulo-pagina"><p><a class="enlace" href="#' + volver + '" id="config-volver">Volver a ' + vistas[volver] + '</a></p><h1>Configuración</h1></div>' +
    '<section class="seccion"><h2 id="config-apariencia">Apariencia</h2><p class="bajada">Elegí cómo se ve la aplicación. Queda guardado en este equipo: en otro teléfono o computadora se elige de nuevo.</p>' +
      '<div class="temas" role="radiogroup" aria-labelledby="config-apariencia">' + temas + '</div>' +
      '<p class="ayuda">Automático usa el modo claro u oscuro que tenga puesto este equipo.</p></section>' +
    (REAL ? cuentaConfigHtml() + legajoConfigHtml() + avisosConfigHtml() + instalarConfigHtml() : '') + empresa +
  '</div>';
}

/* ---------- Dibujo ---------- */

function render() {
  if (REAL && !antesDeDibujar()) return;
  if (!S) return;
  const act = document.activeElement && document.activeElement.id;
  const sc = $('#pantalla'), top = sc ? sc.scrollTop : 0;
  const r = ruta();
  if (!REAL) {
    $('#reloj-fecha').textContent = cap(fechaLarga(S.hoy));
    $('#reloj-hora').value = hm(S.ahora);
    document.querySelectorAll('.roles a, #btn-configuracion').forEach(a => {
      if (a.getAttribute('href') === '#' + r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  $('#vista').innerHTML = r === 'configuracion' ? vistaConfig() : r === 'supervisor' ? vistaSupervisor() : r === 'administracion' ? vistaAdmin() : vistaColab();
  if (r !== 'configuracion') rutaPrevia = r;
  if (rutaDibujada && rutaDibujada !== r) { try { window.scrollTo(0, 0); } catch (e) { /* sin desplazamiento */ } }
  rutaDibujada = r;
  const sc2 = $('#pantalla');
  if (sc2) sc2.scrollTop = S.ui.arriba ? 0 : top;
  S.ui.arriba = false;
  S.ui.festejo = null;
  if (act) {
    const el = document.getElementById(act);
    if (el && el !== document.activeElement) { try { el.focus({ preventScroll: true }); } catch (e) { /* sin foco */ } }
  }
  guardar();
  if (REAL) despuesDeDibujar();
}

function ponerHora(min) {
  if (min == null || isNaN(min)) { aviso('Escribí una hora válida.'); render(); return; }
  if (min < S.ahora) { aviso('El reloj de la demo solo avanza. Para volver atrás, reiniciá la demo o pasá al día siguiente.'); render(); return; }
  S.ahora = Math.min(1439, min);
  tick(S);
  render();
}
/* Lo que la persona declara al cerrar. Si falta algo, deja el mensaje en `k.error` y devuelve null. */
function datosCierre(j, k, d, val) {
  const rel = relDe(S, j), exc = rel - j.tf;
  k.error = '';
  if (exc > S.P.margen) {
    if (k.que === 'extra') return { conf: false, decl: { tipo: 'extra', hora: null, texto: String(d.cierreTexto || '').trim().slice(0, 200) } };
    if (k.que === 'olvido') {
      const h = aRel(j, aMin(val('cierre-hora')));
      if (h == null) k.error = 'Indicá a qué hora terminaste.';
      else if (h <= j.entrada || h > rel) k.error = 'La hora tiene que estar entre tu entrada y ahora.';
      else return { conf: false, decl: { tipo: 'olvido', hora: h, texto: '' } };
    } else k.error = 'Elegí qué pasó con el tiempo de más.';
  } else if (k.otras) {
    const t = String(d.cierreTexto || '').trim();
    if (!t) k.error = 'Contanos qué fue distinto o volvé a confirmar tus horas.';
    else return { conf: false, decl: { tipo: 'otras', hora: null, texto: t.slice(0, 200) } };
  } else if (!k.ok) k.error = 'Confirmá tus horas antes de cerrar.';
  else return { conf: true, decl: null };
  return null;
}
function limpiarColab() { S.ui.cierre = null; S.ui.recien = null; S.ui.descargo = null; S.ui.errores = {}; S.ui.arriba = true; }
function alternarDia(lista, dia, marcado) {
  const l = lista.slice(), i = l.indexOf(dia);
  if (marcado && i < 0) l.push(dia);
  if (!marcado && i >= 0) l.splice(i, 1);
  return l.sort((a, b) => a - b);
}

/* ---------- Eventos ---------- */

document.addEventListener('click', ev0 => {
  const b = ev0.target.closest('[data-a]');
  if (!b) return;
  if (REAL && clicReal(b)) return;
  if (!S) return;
  const a = b.dataset.a, c = colabSel(S);
  const act = c ? tramoActual(S, c.id) : null;
  let subir = false, arriba = false, irCubrir = false;
  if (a === 'tab') { limpiarColab(); S.ui.tab = b.dataset.tab; }
  else if (a === 'entrada') {
    const j = act ? marcarEntrada(S, act.id) : null;
    if (j) aviso('Entrada registrada a las ' + hm(j.entrada) + ' en ' + sedeNombre(S, j.sede) + '.');
  }
  else if (a === 'abrir-cierre') {
    if (act) { act.manual = true; act.tocada = true; }
    S.ui.cierre = { ok: false, otras: false, que: null, error: '' };
    S.ui.drafts.cierreTexto = ''; S.ui.drafts.cierreHora = ''; S.ui.arriba = true;
  }
  else if (a === 'cancelar-cierre') S.ui.cierre = null;
  else if (a === 'otras-horas') { if (S.ui.cierre) { S.ui.cierre.otras = !S.ui.cierre.otras; S.ui.cierre.ok = false; S.ui.cierre.error = ''; } }
  else if (a === 'proximo') { S.ui.recien = null; S.ui.arriba = true; }
  else if (a === 'abrir-descargo') { S.ui.descargo = b.dataset.j; S.ui.drafts.descargo = ''; S.ui.errores.descargo = ''; }
  else if (a === 'hora') { ponerHora(Number(b.dataset.min)); return; }
  else if (a === 'mas') { ponerHora(Math.min(1439, S.ahora + Number(b.dataset.min))); return; }
  else if (a === 'dia') { avanzarDia(S); limpiarColab(); S.ui.detalle = null; S.ui.tab = 'hoy'; S.ui.semana = lunesDe(S.hoy); aviso('Empezó el ' + fechaLarga(S.hoy) + '. Son las ' + hm(S.ahora) + '.'); }
  else if (a === 'reiniciar') { S = sembrar(); aviso('Demo reiniciada con los datos de ejemplo.'); }
  else if (a === 'asistido') {
    const que = fichajeAsistido(S, b.dataset.j);
    if (que) aviso(cap(S.bitacora[0].texto) + '.');
  }
  else if (a === 'detalle') S.ui.detalle = S.ui.detalle === b.dataset.j ? null : b.dataset.j;
  else if (a === 'pedido-cancelar') { const err = cancelarPedido(S, c ? c.id : '', b.dataset.id); aviso(err || 'Pedido cancelado.'); }
  else if (a === 'pedido-aprobar' || a === 'pedido-rechazar') {
    const el = document.getElementById('pr-' + b.dataset.id);
    const err = responderPedido(S, b.dataset.id, a === 'pedido-aprobar' ? 'aprobar' : 'rechazar', el ? el.value : '', 'Supervisión');
    aviso(err || (a === 'pedido-aprobar' ? 'Pedido aprobado. La ausencia ya quedó cargada.' : 'Pedido respondido: no aprobado.'));
  }
  else if (a === 'comunicado-leido') { const err = leerComunicado(S, c ? c.id : '', b.dataset.id); aviso(err || 'Gracias. Quedó registrado que lo leíste.'); }
  else if (a === 'comunicado-retirar') S.ui.retirar = b.dataset.id;
  else if (a === 'comunicado-retirar-no') S.ui.retirar = null;
  else if (a === 'comunicado-retirar-si') { const err = retirarComunicado(S, b.dataset.id, null); S.ui.retirar = null; aviso(err || 'Comunicado retirado. Ya no lo ve quien no lo leyó.'); }
  else if (a === 'cubrir') { S.ui.cubrir = b.dataset.j; S.ui.cubCancelar = null; delete S.ui.drafts.cubDesde; delete S.ui.drafts.cubHasta; irCubrir = true; }
  else if (a === 'cubrir-cerrar') { S.ui.cubrir = null; S.ui.cubCancelar = null; }
  else if (a === 'cubrir-cancelar') S.ui.cubCancelar = b.dataset.id;
  else if (a === 'cubrir-cancelar-no') S.ui.cubCancelar = null;
  else if (a === 'cubrir-ofrecer') {
    const j = porId(S, S.ui.cubrir), h = j ? horarioCubrir(j) : null;
    const err = j ? ofrecerReemplazo(S, j.id, b.dataset.c, h.ti, h.tf) : 'Ese turno ya no está en la lista.';
    aviso(err || 'Se lo ofreciste a ' + nombreCompleto(colab(S, b.dataset.c)) + '. En la demo, elegí su nombre en Colaborador para responder.');
  }
  else if (a === 'cubrir-retirar' || a === 'cubrir-cancelar-si') {
    const x = (S.reemplazos || []).find(z => z.id === b.dataset.id), err = x ? retirarReemplazo(S, x.id) : 'No encontramos esa propuesta.';
    S.ui.cubCancelar = null;
    aviso(err || (a === 'cubrir-retirar' ? 'Propuesta retirada.' : 'Reemplazo cancelado. Le avisamos a ' + nombreCompleto(colab(S, x.c)) + '.'));
  }
  else if (a === 'reemplazo-si' || a === 'reemplazo-no') {
    const x = (S.reemplazos || []).find(z => z.id === b.dataset.id);
    const err = !x || !c || x.c !== c.id ? 'No encontramos esa propuesta.' : responderReemplazo(S, x.id, a === 'reemplazo-si');
    aviso(err || (a === 'reemplazo-si' ? reemplazoAceptadoTexto(x) : 'Gracias por avisar. Supervisión ya lo sabe.'));
  }
  else if (a === 'horas-abrir') S.ui.horas = { j: b.dataset.j, donde: b.dataset.donde, motivo: 'telefono', error: '' };
  else if (a === 'horas-cerrar') S.ui.horas = null;
  else if (a === 'deshacer') { deshacer(S, b.dataset.b); aviso('Resolución deshecha.'); }
  else if (a === 'quitar-aviso') quitarAviso(S, b.dataset.id);
  else if (a === 'admin') { S.ui.admin = b.dataset.tab; S.ui.errores = {}; if (!b.closest('.subtabs')) arriba = true; }
  else if (a === 'ir-admin') { S.ui.admin = b.dataset.tab; S.ui.errores = {}; guardar(); return; } /* es un enlace: la dirección cambia sola y ahí se dibuja */
  else if (a === 'sede-grilla') S.ui.sedeGrilla = b.dataset.sede;
  else if (a === 'semana') { const n = Number(b.dataset.d); S.ui.semana = n ? sumarDias(S.ui.semana || lunesDe(S.hoy), n) : lunesDe(S.hoy); }
  else if (a === 'semana-c') { const n = Number(b.dataset.d), cs = b.dataset.c ? colab(S, b.dataset.c) : colabSel(S); S.ui.semanaC = n && cs ? sumarDias(semanaElegida(cs), n) : null; if (!b.dataset.c) S.ui.arriba = true; }
  else if (a === 'crono-vista') { S.ui.cronoVista = b.dataset.v; S.ui.semanaC = null; }
  else if (a === 'ver-hueco') { S.ui.sedeGrilla = b.dataset.sede; S.ui.semana = lunesDe(b.dataset.f); S.ui.admin = 'cronograma'; S.ui.cronoVista = 'sede'; subir = true; }
  else if (a === 'quitar-franja') { quitarFranja(S, b.dataset.id); aviso('Franja contratada quitada.'); }
  else if (a === 'quitar-licencia') { quitarLicencia(S, b.dataset.id); aviso('Ausencia quitada.'); }
  else if (a === 'quitar-feriado') { quitarFeriado(S, b.dataset.f); aviso('Fecha quitada del calendario.'); }
  else if (a === 'sugerido') { ponerParam(S, 'recFeriado', SUGERIDO.recFeriado); ponerParam(S, 'recNoLab', SUGERIDO.recNoLab); aviso('Tratamiento sugerido aplicado.'); }
  else if (a === 'liq-mes') S.ui.mesLiq = b.dataset.mes;
  else if (a === 'quitar-categoria') {
    const k = b.dataset.id;
    if (S.colabs.some(c => c.cat === k && c.activa !== false)) S.ui.quitarCat = k;
    else { quitarCategoria(S, k); aviso('Categoría quitada.'); }
  }
  else if (a === 'quitar-categoria-no') S.ui.quitarCat = null;
  else if (a === 'quitar-categoria-si') { quitarCategoria(S, b.dataset.id); S.ui.quitarCat = null; aviso('Categoría quitada. Quien la tenía quedó sin categoría.'); }
  else if (a === 'liq-planilla') {
    try { aviso('Planilla descargada: ' + descargarPlanilla() + '.'); } catch (e) { aviso('No pudimos armar la planilla. Probá de nuevo.'); }
  }
  else if (a === 'informe-bajar') { try { descargarInforme(); } catch (e) { aviso('No pudimos armar el informe. Probá de nuevo.'); } }
  else if (a === 'estudio-planilla') { try { descargarEstudio(); } catch (e) { aviso('No pudimos armar la planilla. Probá de nuevo.'); } }
  render();
  if (subir) { const g = $('#grilla-seccion'); if (g) { try { g.scrollIntoView({ block: 'start' }); } catch (e) { /* sin desplazamiento */ } } }
  if (arriba) { try { window.scrollTo(0, 0); } catch (e) { /* sin desplazamiento */ } }
  if (irCubrir) { const t = $('#cubrir-titulo'); if (t) { try { t.scrollIntoView({ block: 'start' }); t.focus({ preventScroll: true }); } catch (e) { /* sin desplazamiento */ } } }
});

document.addEventListener('input', ev0 => {
  const t = ev0.target;
  if (!S || !t.dataset || !t.dataset.draft) return;
  if (t.type === 'radio' && !t.checked) return;
  S.ui.drafts[t.dataset.draft] = t.value;
  guardar();
});

document.addEventListener('change', ev0 => {
  const t = ev0.target;
  if (!S || !t || !t.dataset) return;
  const ds = t.dataset;
  if (t.name === 'tema') { if (t.checked) { ponerTema(t.value); render(); } return; }
  if (t.id === 'cp-persona') { S.ui.cronoPersona = t.value; S.ui.semanaC = null; render(); return; }
  if (t.id === 'hp-persona') { S.ui.histPersona = t.value; if (REAL) pedirHistorial(t.value); else render(); return; }
  if (t.id === 'cub-desde' || t.id === 'cub-hasta') {
    S.ui.drafts[ds.draft] = t.value;
    const el = $('#cub-resultado'), j = porId(S, S.ui.cubrir);
    if (el && j) { el.innerHTML = cubrirResultadoHtml(j); guardar(); } else render();
    return;
  }
  if (REAL && cambioReal(t)) return;
  if (t.id === 'reloj-hora') { ponerHora(aMin(t.value)); return; }
  if (t.id === 'sel-colab') { elegirColab(S, t.value); limpiarColab(); render(); return; }
  if (t.name === 'que' && S.ui.cierre) { S.ui.cierre.que = t.value; S.ui.cierre.error = ''; render(); return; }
  if (t.id === 'cierre-ok' && S.ui.cierre) { S.ui.cierre.ok = t.checked; S.ui.cierre.error = ''; guardar(); return; }
  if (ds.caso) {
    if (ds.campo === 'que') { S.ui.casos[ds.caso] = { que: t.value }; render(); }
    else { const j = porId(S, ds.caso); S.ui.casos[ds.caso] = Object.assign({}, S.ui.casos[ds.caso], { hora: j ? aRel(j, aMin(t.value)) : null, error: '' }); guardar(); }
    return;
  }
  let err = null;
  const avisosAntes = S.avisos.length;
  if (ds.colab) err = editarNombre(S, ds.colab, t.value);
  else if (ds.asig) err = editarAsig(S, ds.asig, ds.campo, t.type === 'checkbox' ? t.checked : t.value, ds.dia);
  else if (ds.franja) err = editarFranja(S, ds.franja, ds.campo, t.type === 'checkbox' ? t.checked : t.value, ds.dia);
  else if (ds.feriado) err = editarFeriado(S, ds.feriado, t.value);
  else if (ds.param) err = ponerParam(S, ds.param, t.value);
  else if (ds.sueldo) err = ponerSueldo(S, ds.sueldo, t.value);
  else if (ds.categoria) err = editarCategoria(S, ds.categoria, ds.campo, t.value);
  else if (ds.catPersona) err = ponerCategoriaPersona(S, ds.catPersona, t.value);
  else if (ds.ingreso) err = ponerIngreso(S, ds.ingreso, t.value);
  if (err !== null) {
    if (err) aviso(err);
    else if (S.avisos.length > avisosAntes) aviso(ds.param ? 'Tope actualizado. Supervisión ya tiene el aviso.' : 'La asignación supera el tope diario. Supervisión ya tiene el aviso.');
    render();
    return;
  }
  if (ds.nov) { estadoNovedad(S, ds.nov, t.value); render(); return; }
  if (ds.draftdia) { S.ui.drafts[ds.draftdia] = alternarDia(borradorDias(ds.draftdia, ds.base === '7' ? SEMANA : [1, 2, 3, 4, 5]), Number(ds.dia), t.checked); guardar(); return; }
  if (ds.draft) {
    if (t.type === 'radio' && !t.checked) return;
    S.ui.drafts[ds.draft] = t.value;
    if (t.id === 'as-mod') { S.ui.drafts.asigValor = ''; render(); return; }
    if (t.id === 'as-colab') { render(); return; }
    if (t.id === 'li-desde' && (!S.ui.drafts.licHasta || S.ui.drafts.licHasta < t.value)) { S.ui.drafts.licHasta = t.value; render(); return; }
    guardar();
  }
});

document.addEventListener('submit', ev0 => {
  const f = ev0.target.closest('form[data-form]');
  if (!f) return;
  ev0.preventDefault();
  if (REAL) { envioReal(f); return; }
  if (!S) return;
  const tipo = f.dataset.form, c = colabSel(S), d = S.ui.drafts;
  const val = id => { const el = document.getElementById(id); return el ? el.value : ''; };
  const limpiar = claves => claves.forEach(k => { delete d[k]; });
  if (tipo === 'cierre') {
    const j = c ? tramoActual(S, c.id) : null, k = S.ui.cierre;
    if (!j || j.entrada == null || !k) { render(); return; }
    const datos = datosCierre(j, k, d, val);
    if (datos) {
      const jc = cerrarJornada(S, j.id, datos);
      S.ui.cierre = null; S.ui.arriba = true;
      if (jc) { S.ui.festejo = jc.id; S.ui.recien = jc.id; }
    }
  }
  else if (tipo === 'olvido') {
    const err = declararOlvido(S, f.dataset.j, aMin(val('olvido-hora')));
    S.ui.errores.olvido = err;
    if (!err) aviso('Enviado. Tu supervisor lo va a revisar.');
  }
  else if (tipo === 'descargo') {
    const err = enviarDescargo(S, f.dataset.j, d.descargo);
    S.ui.errores.descargo = err;
    if (!err) { S.ui.descargo = null; d.descargo = ''; aviso('Enviado a tu supervisor. Gracias por avisar.'); }
  }
  else if (tipo === 'novedad') {
    const archivo = $('#nov-foto');
    const foto = archivo && archivo.files && archivo.files[0] ? archivo.files[0].name : '';
    const err = agregarNovedad(S, c.id, { tipo: d.novTipo || 'insumos', crit: d.novCrit || 'media', texto: d.novTexto, foto: foto, sede: val('nov-sede') });
    S.ui.errores.nov = err;
    if (!err) { d.novTexto = ''; aviso('Novedad enviada. Gracias por avisar.'); }
  }
  else if (tipo === 'resolver') {
    const id = f.dataset.j, marcado = f.querySelector('input[type="radio"]:checked'), j = porId(S, id);
    const que = marcado ? marcado.value : '', hora = aMin(val('val-' + id));
    const err = resolver(S, id, que, hora);
    if (err) S.ui.casos[id] = { que: que, hora: j ? aRel(j, hora) : null, error: err };
    else { delete S.ui.casos[id]; aviso('Resuelto. ' + cap(S.bitacora[0].texto) + '.'); }
  }
  else if (tipo === 'justificar') {
    const err = justificar(S, f.dataset.j, val('mot-' + f.dataset.j));
    aviso(err || cap(S.bitacora[0].texto) + '.');
  }
  else if (tipo === 'pedido') {
    const err = pedirDias(S, c.id, { tipo: val('pd-tipo'), desde: val('pd-desde'), hasta: val('pd-hasta'), texto: val('pd-texto') });
    S.ui.errores.pedido = err;
    if (!err) { limpiar(['pdTipo', 'pdDesde', 'pdHasta', 'pdTexto']); aviso('Pedido enviado. La respuesta te llega acá.'); }
  }
  else if (tipo === 'comunicado') {
    const err = mandarComunicado(S, null, { sede: val('co-sede'), texto: val('co-texto') });
    S.ui.errores.comunicado = err;
    if (!err) { limpiar(['coSede', 'coTexto']); aviso('Comunicado enviado a ' + cuantos(S.comunicados[0].destinos.length, 'persona', 'personas') + '.'); }
  }
  else if (tipo === 'horas') {
    const h = leerHoras(f), err = cargarHoras(S, f.dataset.j, h);
    if (err) S.ui.horas = Object.assign({}, S.ui.horas, h, { error: err });
    else { S.ui.horas = null; aviso(cap(S.bitacora[0].texto) + '.'); }
  }
  else if (tipo === 'asig') {
    const colabId = val('as-colab'), antes = S.avisos.length;
    const err = agregarAsig(S, { colab: colabId, nombre: val('as-nombre'), sede: val('as-sede'), dias: borradorDias('asigDias', [1, 2, 3, 4, 5]), ti: val('as-ti'), tf: val('as-tf'), modalidad: val('as-mod'), valor: val('as-valor'), desde: val('as-desde'), hasta: val('as-hasta') });
    S.ui.errores.asig = err;
    if (!err) {
      limpiar(['asigColab', 'asigNombre', 'asigSede', 'asigDias', 'asigTi', 'asigTf', 'asigMod', 'asigValor', 'asigDesde', 'asigHasta']);
      aviso((colabId === 'nuevo' ? 'Colaborador agregado con su asignación.' : 'Asignación agregada.') + (S.avisos.length > antes ? ' Supera el tope diario: supervisión ya tiene el aviso.' : ''));
    }
  }
  else if (tipo === 'franja') {
    const err = agregarFranja(S, { sede: S.ui.sedeGrilla, dias: borradorDias('frDias', SEMANA), ti: val('nf-ti'), tf: val('nf-tf'), dot: val('nf-dot') });
    S.ui.errores.franja = err;
    if (!err) { limpiar(['frDias', 'frTi', 'frTf', 'frDot']); aviso('Franja contratada agregada.'); }
  }
  else if (tipo === 'licencia') {
    const err = agregarLicencia(S, { colab: val('li-colab'), tipo: val('li-tipo'), desde: val('li-desde'), hasta: val('li-hasta') });
    S.ui.errores.licencia = err;
    if (!err) { limpiar(['licColab', 'licTipo', 'licDesde', 'licHasta']); tick(S); aviso('Ausencia cargada. La grilla ya muestra las franjas que quedan sin cubrir.'); }
  }
  else if (tipo === 'categoria') {
    const err = agregarCategoria(S, { codigo: val('nc-codigo'), nombre: val('nc-nombre'), basico: val('nc-basico'), noRem: val('nc-norem') });
    S.ui.errores.categoria = err;
    if (!err) { limpiar(['catCodigo', 'catNombre', 'catBasico', 'catNoRem']); aviso('Categoría agregada.'); }
  }
  else if (tipo === 'feriado') {
    const err = agregarFeriado(S, { f: val('fe-f'), nombre: val('fe-nombre'), tipo: val('fe-tipo') });
    S.ui.errores.feriado = err;
    if (!err) { limpiar(['ferF', 'ferNombre', 'ferTipo']); aviso('Fecha agregada al calendario.'); }
  }
  render();
});

/* Lo que se abre o se pliega queda así al volver a dibujar (el evento no burbujea: se escucha en la captura). */
document.addEventListener('toggle', ev0 => {
  const d = ev0.target;
  if (!S || !d || !d.classList || !d.classList.contains('plegable') || !d.id) return;
  const a = S.ui.abiertas || (S.ui.abiertas = {});
  if (d.open === anchoGrande()) delete a[d.id]; else a[d.id] = d.open;
  guardar();
}, true);

window.addEventListener('hashchange', render);
/* Si la apariencia se cambió en otra pestaña de este equipo, esta la toma. */
window.addEventListener('storage', e => {
  if (e.key !== CLAVE_TEMA) return;
  aplicarTema(e.newValue);
  if (S && document.getElementById('tema-' + temaActual())) render();
});

/* ---------- Arranque ---------- */

function arrancar(previo) {
  S = valido(previo) ? previo : (cargar() || sembrar());
  if (!S.ui.errores) S.ui.errores = {};
  if (!S.ui.drafts) S.ui.drafts = {};
  if (!S.ui.casos) S.ui.casos = {};
  if (!S.ui.semana) S.ui.semana = lunesDe(S.hoy);
  colabSel(S);
  render();
}
if (REAL) arrancarReal();
else {
  if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(() => S);
  if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(arrancar);
  else arrancar((window.claude && window.claude.hot && window.claude.hot.data) || null);
}

/* Solo en el sitio publicado: instalación en el teléfono y funcionamiento sin conexión. */
(function () {
  const CLAVE_NO = 'plataforma-instalar-no';
  const caja = document.getElementById('instalar');
  const texto = document.getElementById('instalar-texto');
  const si = document.getElementById('instalar-si');
  const no = document.getElementById('instalar-no');
  let pedido = null;
  const instalada = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  const descartado = () => { try { return localStorage.getItem(CLAVE_NO) === '1'; } catch (e) { return false; } };
  function mostrar(modo) {
    if (!caja || instalada() || descartado()) return;
    if (modo === 'android') {
      texto.textContent = 'Podés instalarla en este teléfono y abrirla desde su ícono, como cualquier aplicación.';
      si.hidden = false;
      no.textContent = 'Ahora no';
    } else {
      texto.textContent = modo === 'ios'
        ? 'Para instalarla en el iPhone, tocá Compartir y elegí Agregar a inicio.'
        : 'Para instalarla en el iPhone, abrila en Safari, tocá Compartir y elegí Agregar a inicio.';
      si.hidden = true;
      no.textContent = 'Entendido';
    }
    caja.hidden = false;
  }
  function ocultar(recordar) {
    if (caja) caja.hidden = true;
    if (recordar) { try { localStorage.setItem(CLAVE_NO, '1'); } catch (e) { /* sin almacenamiento, vuelve a aparecer la próxima vez */ } }
  }
  const ua = navigator.userAgent || '';
  const esIos = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const modoIos = /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua) ? 'ios' : 'ios-otro';
  /* Configuración muestra lo mismo que la franja de arriba, también cuando la persona ya la cerró. */
  const alCambiar = () => { if (document.getElementById('instalar-estado') && typeof render === 'function') render(); };
  function instalar() {
    if (!pedido) return false;
    pedido.prompt();
    pedido.userChoice.then(() => { pedido = null; ocultar(false); alCambiar(); }).catch(() => { /* la persona cerró el cuadro */ });
    return true;
  }
  window.instalacion = {
    /* 'instalada', 'lista' (el navegador ya ofrece instalarla), 'ios', 'ios-otro' o 'manual' */
    modo: () => (instalada() ? 'instalada' : pedido ? 'lista' : esIos ? modoIos : 'manual'),
    pedir: instalar
  };
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); pedido = e; mostrar('android'); alCambiar(); });
  window.addEventListener('appinstalled', () => { pedido = null; ocultar(false); alCambiar(); });
  if (si) si.addEventListener('click', instalar);
  if (no) no.addEventListener('click', () => ocultar(true));
  if (esIos) mostrar(modoIos);
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => { /* sin service worker la web funciona igual, pero necesita conexión */ });
    });
    /* Al tocar un aviso con la aplicación abierta, el service worker pide ir a su sección. */
    navigator.serviceWorker.addEventListener('message', e => {
      if (e.data && typeof e.data.ir === 'string' && /^#[a-z]+$/.test(e.data.ir)) location.hash = e.data.ir;
    });
  }
})();
