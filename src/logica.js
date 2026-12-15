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
