'use strict';
/* Corre las reglas en Node: node pruebas/logica.test.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const codigo = fs.readFileSync(path.join(__dirname, '..', 'src', 'logica.js'), 'utf8');
const ctx = vm.createContext({ console });
const nombres = ['ventanaReemplazo', 'errorHorarioReemplazo', 'turnosAlrededor', 'candidatosReemplazo', 'motivoReemplazo', 'ofrecerReemplazo', 'responderReemplazo', 'retirarReemplazo', 'estadoReemplazo', 'valorReemplazo', 'cubiertoPor', 'validarAsig', 'errorCuil', 'cuilConDni', 'cuilTexto', 'revisarLegajo', 'revisarDocumento', 'estadoDocumento', 'textoVence', 'documentosAlerta', 'fechaNumerica', 'evaluar', 'sembrar', 'tick', 'avanzarDia', 'cerrarJornada', 'marcarEntrada', 'resolver', 'deshacer', 'justificar', 'racha', 'resumenMes', 'resumenAsig', 'recargoFeriado', 'pendientes', 'pendienteDeclarar', 'declararOlvido', 'elegirColab', 'tramosHoy', 'tramosDelDia', 'tramoActual', 'ultimoCerrado', 'ev', 'relDe', 'ponerParam', 'agregarAsig', 'editarAsig', 'editarNombre', 'fichajeAsistido', 'agregarNovedad', 'alertas', 'coberturaDia', 'huecos', 'agregarLicencia', 'quitarLicencia', 'proximaLicencia', 'agregarFranja', 'editarFranja', 'quitarFranja', 'activos', 'feriadoEl', 'agregarFeriado', 'editarFeriado', 'quitarFeriado', 'impactoFeriado', 'minutosDelDia', 'topeDelDia', 'quitarAviso', 'hm', 'dur', 'aMin', 'aRel', 'finRel', 'lunesDe', 'diasCorridos', 'listaDias', 'esFecha', 'dIso', 'esPropia', 'vivoHoy', 'colabSel', 'valorSugerido', 'avanceAsig', 'desviosDe', 'preliquidacion', 'mesesLiquidables', 'mesAnterior', 'mesSiguiente', 'acreditado', 'semanaColab', 'estadoDelDia', 'advertencias', 'sueldosDe', 'leerPesos', 'leerPorcentaje', 'ponerSueldo', 'agregarCategoria', 'editarCategoria', 'quitarCategoria', 'ponerCategoriaPersona', 'ponerIngreso', 'aniosEntre', 'presentismoDe', 'convenioPersona', 'pantallasSinSenal', 'horasEditables', 'cargarHoras', 'cerca', 'historialPersona', 'textoCambio', 'leerDias', 'leerHora', 'leerFecha', 'leerRol', 'leerModalidad', 'revisarAlta', 'mesPersona', 'reglaPresentismo', 'pedirDias', 'cancelarPedido', 'responderPedido', 'comunicados', 'destinatarios', 'mandarComunicado', 'leerComunicado', 'retirarComunicado', 'comunicadosPara', 'comunicadosSinLeer', 'faltanLeer', 'paraQuien', 'pedidasAhora', 'tableroSedes', 'alertasTablero', 'cumplimientoSede', 'novedadesEstudio', 'cuantos', 'cerrarVencidas'];
vm.runInContext(codigo + '\nthis.__api = { ' + nombres.join(', ') + ' };', ctx);
const L = ctx.__api;

let ok = 0, mal = 0;
function igual(real, esperado, nombre) {
  const a = JSON.stringify(real), b = JSON.stringify(esperado);
  if (a === b) ok++;
  else { mal++; console.log('FALLA  ' + nombre + '\n   esperado ' + b + '\n   real     ' + a); }
}

/* --- Regla del semáforo --- */
const P = { gracia: 5, rojo: 15, margen: 15 };
const base = { f: '2026-11-26', ti: 480, tf: 840, entrada: 482, salida: 845, cerrada: true, decl: null, rev: null, salidaVal: null, justif: null };
const J = o => Object.assign({}, base, o);
const E = o => L.evaluar(J(o), P, 2040);
igual([E({}).estado, E({}).normales, E({ entrada: 470 }).normales], ['verde', 358, 360], 'a horario es verde y llegar antes no suma');
igual([E({ entrada: 485 }).estado, E({ entrada: 486 }).detalle, E({ entrada: 495 }).estado, E({ entrada: 496 }).estado], ['verde', 'Llegada 6 min tarde', 'amarillo', 'rojo'], 'umbrales de llegada');
igual([E({ salida: 855 }).estado, E({ salida: 856 }).estado, E({ salida: 856 }).enRevision, E({ salida: 856 }).normales], ['verde', 'revision', 16, 358], 'umbral del control excedente');
igual(E({ salida: null }).detalle, 'En revisión: salida sin marcar', 'salida sin marcar queda en revisión');
igual([E({ salida: 910, rev: 'extra', salidaVal: 910 }).estado, E({ salida: 910, rev: 'extra', salidaVal: 910 }).extra], ['estrella', 70], 'extra verificada es estrella');
igual(E({ salida: null, rev: 'olvido', salidaVal: 840 }).detalle, 'Salida sin marcar', 'olvido resuelto es amarillo');
igual([E({ entrada: null, salida: null }).estado, E({ entrada: null, salida: null }).inasistencia], ['rojo', true], 'sin entrada es inasistencia');
igual(E({ entrada: null, salida: null, justif: 'vacaciones' }).detalle, 'Vacaciones', 'vacaciones es un estado neutro');
igual(E({ entrada: 489, salida: 910, rev: 'extra', salidaVal: 910 }).detalle, 'Llegada 9 min tarde. Hora extra verificada: 1 h 10 min', 'llegada tarde con extra sigue amarillo');
const vivo = (rel, o) => L.evaluar(J(Object.assign({ entrada: null, salida: null, cerrada: false }, o)), P, rel);
igual([vivo(470).detalle, vivo(483).estado, vivo(490).estado, vivo(500).estado], ['Turno sin empezar', 'programada', 'amarillo', 'rojo'], 'estados en vivo antes de ingresar');
const noche = o => L.evaluar(Object.assign({ f: '2026-11-29', ti: 1320, tf: 1800, entrada: 1318, salida: 1803, cerrada: true, decl: null, rev: null, salidaVal: null, justif: null }, o), P, 3000);
igual([noche({}).estado, noche({}).normales, noche({ entrada: 1340 }).estado, noche({ salida: 1830 }).detalle], ['verde', 480, 'rojo', 'En revisión: 30 min de más'], 'turno nocturno que cruza la medianoche');
igual([L.hm(1800), L.hm(1439), L.hm(-6), L.finRel(1320, 360), L.finRel(480, 840), L.finRel(0, 0)], ['06:00', '23:59', '23:54', 1800, 840, 1440], 'horas que cruzan la medianoche');
igual([L.aRel({ ti: 1320 }, 370), L.aRel({ ti: 1320 }, 1410), L.aRel({ ti: 480 }, 850), L.aRel({ ti: 480 }, 30)], [1810, 1410, 850, 1470], 'hora del día llevada al tramo');
igual([L.listaDias([1, 2, 3, 4, 5, 6, 7]), L.listaDias([6, 7]), L.listaDias([5, 3]), L.listaDias([1, 2, 3, 4, 5]), L.dIso('2026-11-29'), L.lunesDe('2026-11-29')], ['todos los días', 'los sábados y domingos', 'los miércoles y viernes', 'de lunes a viernes', 7, '2026-11-23'], 'días de la semana');

/* --- Datos de ejemplo --- */
const S = L.sembrar();
const de = (S0, a, f) => S0.jornadas.find(j => j.a === a && j.f === f);
igual(S.jornadas.length, 6 * 19 + 7 + 20 + 7 + 7, 'cantidad de tramos sembrados');
igual(L.ev(S, de(S, 'a1', '2026-11-26')).estado, 'estrella', 'Marta en Centro, jue 26');
igual(L.ev(S, de(S, 'a1', '2026-11-24')).detalle, 'En revisión: 2 h 40 min de más', 'Marta en Centro, mar 24');
igual(L.ev(S, de(S, 'a1', '2026-11-23')).estado, 'verde', 'el feriado del lunes 23 se trabajó');
igual(L.tramosHoy(S, 'c1').map(j => j.a), ['a1', 'a7'], 'Marta tiene dos tramos hoy');
igual(L.pendientes(S).map(j => j.a + ' ' + j.f), ['a6 2026-11-27', 'a2 2026-11-26', 'a1 2026-11-24'], 'tres casos para resolver');
igual(L.racha(S, 'c1'), 1, 'racha de Marta: el día incompleto no cuenta');
igual(L.activos(S).length, 8, 'ocho personas activas');
const h26 = de(S, 'a8', '2026-11-26');
igual([L.ev(S, h26).estado, h26.salida > 1440, L.tramosHoy(S, 'c7').length, L.ultimoCerrado(S, 'c7').id === h26.id], ['verde', true, 1, true], 'el turno de anoche de Hugo cerró hoy a la madrugada');
igual(L.tramosDelDia(S).length, 8, 'equipo de hoy: siete tramos más el nocturno que terminó a la mañana');
igual(!!de(S, 'a9', '2026-11-22'), true, 'Paula trabaja los domingos');
igual(L.alertas(S), [], 'sin alertas de tope en los datos de ejemplo');

/* --- Un día con dos sedes --- */
const S2 = L.sembrar();
L.cerrarJornada(S2, L.tramoActual(S2, 'c1').id, { conf: true });
igual([L.ev(S2, de(S2, 'a1', '2026-11-27')).estado, L.tramoActual(S2, 'c1').a, L.racha(S2, 'c1')], ['verde', 'a7', 1], 'cierra Centro, sigue Parque y la racha espera');
S2.ahora = 900; L.tick(S2);
L.marcarEntrada(S2, de(S2, 'a7', '2026-11-27').id);
S2.ahora = 1082;
L.cerrarJornada(S2, de(S2, 'a7', '2026-11-27').id, { conf: true });
igual([L.ev(S2, de(S2, 'a7', '2026-11-27')).estado, L.racha(S2, 'c1'), L.tramoActual(S2, 'c1')], ['verde', 2, null], 'con los dos tramos en verde el día suma a la racha');
igual([L.minutosDelDia(S2, 'c1', '2026-11-27'), L.topeDelDia(S2, 'c1', '2026-11-27'), L.topeDelDia(S2, 'c6', '2026-11-27')], [363 + 182, 10, 8], 'horas del día y tope que corresponde');

/* --- Turno nocturno en la demo --- */
const S7 = L.sembrar();
L.elegirColab(S7, 'c7');
L.avanzarDia(S7); L.avanzarDia(S7);
igual([S7.hoy, L.hm(S7.ahora), L.tramoActual(S7, 'c7').ti], ['2026-11-29', '21:50', 1320], 'el domingo Hugo entra a las 22:00');
S7.ahora = 1321;
L.marcarEntrada(S7, L.tramoActual(S7, 'c7').id);
L.avanzarDia(S7);
const hn = de(S7, 'a8', '2026-11-29');
igual([S7.hoy, L.hm(S7.ahora), hn.cerrada, L.tramoActual(S7, 'c7').id === hn.id, L.relDe(S7, hn)], ['2026-11-30', '05:50', false, true, 1790], 'el turno nocturno sigue abierto al cambiar el día');
S7.ahora = 362;
L.cerrarJornada(S7, hn.id, { conf: true });
igual([hn.salida, L.ev(S7, hn).estado, L.ev(S7, hn).normales, L.tramoActual(S7, 'c7').f], [1802, 'verde', 479, '2026-11-30'], 'cierra a las 06:02 y queda el turno de esta noche');
L.avanzarDia(S7); L.avanzarDia(S7);
igual(L.ev(S7, de(S7, 'a8', '2026-11-30')).estado, 'verde', 'el turno que no tocó siguió su guion');
const S8 = L.sembrar();
L.elegirColab(S8, 'c7');
for (let i = 0; i < 2; i++) L.avanzarDia(S8);
S8.ahora = 1320; L.marcarEntrada(S8, L.tramoActual(S8, 'c7').id);
L.avanzarDia(S8); L.avanzarDia(S8);
igual(L.ev(S8, de(S8, 'a8', '2026-11-29')).detalle, 'En revisión: salida sin marcar', 'un turno nocturno sin cerrar va a revisión al día subsiguiente');
igual(L.declararOlvido(S8, de(S8, 'a8', '2026-11-29').id, 365), '', 'declara que salió a las 06:05');
igual(de(S8, 'a8', '2026-11-29').decl.hora, 1805, 'la hora declarada queda en el día siguiente');
igual(L.resolver(S8, de(S8, 'a8', '2026-11-29').id, 'olvido', 365), '', 'el supervisor valida la salida de las 06:05');
igual(L.ev(S8, de(S8, 'a8', '2026-11-29')).estado, 'amarillo', 'queda amarillo por salida sin marcar');

/* --- Reglas de asignación y topes --- */
const S3 = L.sembrar();
const nueva = o => Object.assign({ colab: 'c2', sede: 'centro', dias: [1, 2, 3, 4, 5], ti: '14:00', tf: '17:00', modalidad: 'hora', valor: '6500' }, o);
igual(L.agregarAsig(S3, nueva({ sede: 'norte' })), 'Ya tiene una asignación en Sede Norte. En la misma sede, el tiempo de más se registra como hora extra.', 'misma sede: es hora extra');
igual(L.agregarAsig(S3, nueva({ ti: '12:00', tf: '16:00' })), 'Se superpone con su turno de 07:00 a 13:00 en Sede Norte.', 'no se superponen horarios');
igual(L.agregarAsig(S3, nueva({ colab: 'c7', sede: 'norte', dias: [1], ti: '05:00', tf: '09:00' })), 'Se superpone con su turno de 22:00 a 06:00 en Sede Centro.', 'detecta la superposición con un turno que viene de la noche anterior');
igual(L.agregarAsig(S3, nueva({ colab: 'c7', sede: 'norte', dias: [6], ti: '05:00', tf: '09:00' })), '', 'el sábado a la mañana Hugo está libre');
igual(L.agregarAsig(S3, nueva({})), '', 'Diego suma 3 h por hora en Centro: 9 h, dentro del tope de 10');
igual([L.alertas(S3).length, S3.avisos.length], [0, 0], 'sin alertas ni avisos dentro del tope');
igual(L.editarAsig(S3, S3.asigs[S3.asigs.length - 1].id, 'tf', '19:00'), '', 'se extiende a 5 h: 11 h en el día');
igual(L.alertas(S3).map(x => x.texto), ['Diego Rojas suma 11 h de lunes a viernes, por encima del tope de 10 h para quien trabaja por hora.'], 'alerta de tope por hora');
igual(S3.avisos[0].texto, 'Asignación por encima del tope. Diego Rojas suma 11 h de lunes a viernes, por encima del tope de 10 h para quien trabaja por hora.', 'aviso al supervisor por exceso de tope');
igual(L.ponerParam(S3, 'topeHora', '12'), '', 'administración sube el tope por hora');
igual([S3.avisos[0].texto, L.alertas(S3).length], ['Administración cambió el tope diario de quienes trabajan por hora de 10 a 12 h.', 0], 'el cambio de tope avisa al supervisor y la alerta se va');
igual(L.agregarAsig(S3, { colab: 'c6', sede: 'parque', dias: [1, 2], ti: '14:00', tf: '18:00', modalidad: 'fijo', valor: '400000' }), '', 'Néstor suma una asignación fija');
igual(L.alertas(S3).map(x => x.texto), ['Néstor Vega suma 10 h en asignaciones fijas los lunes y martes, por encima del tope de 8 h.'], 'alerta de tope en fijos');
igual(L.ponerParam(S3, 'traslado', '90'), '', 'cambia el mínimo de traslado');
igual(L.alertas(S3).filter(x => x.tipo === 'traslado').length, 3, 'alertas de traslado para Marta, Diego y Néstor');
L.quitarAviso(S3, S3.avisos[0].id);
igual(S3.avisos.length, 2, 'el supervisor marca un aviso como visto');
igual(L.editarAsig(S3, 'a2', 'modalidad', 'fijo'), '', 'cambia la modalidad de una asignación');
igual(S3.asigs[1].valor, 950000, 'cambiar la modalidad repone el valor de referencia');
igual(L.editarAsig(S3, 'a8', 'tf', '07:00'), '', 'el turno nocturno pasa a terminar a las 07:00');
igual([S3.asigs.find(a => a.id === 'a8').tf, L.editarAsig(S3, 'a8', 'ti', '23:00'), S3.asigs.find(a => a.id === 'a8').tf], [1860, '', 1860], 'editar horas conserva el cruce de medianoche');
igual(L.agregarAsig(S3, { colab: 'nuevo', nombre: 'Ana Ruiz', sede: 'norte', dias: [6, 7], ti: '09:00', tf: '13:00', modalidad: 'hora', valor: '7000' }), '', 'persona nueva para el fin de semana');
igual(L.activos(S3).length, 9, 'nueve personas activas');

/* --- Horario contratado y cobertura --- */
const S4 = L.sembrar();
const seg = (S0, sede, f) => L.coberturaDia(S0, sede, f).segmentos.map(g => L.hm(g.ti) + '-' + (g.tf === 1440 ? '24:00' : L.hm(g.tf)) + ' ' + g.pres + '/' + g.req).join(', ');
igual(seg(S4, 'centro', '2026-11-27'), '00:00-06:00 1/1, 08:00-14:00 2/2, 14:00-18:00 0/1, 22:00-24:00 0/1', 'Centro hoy: madrugada cubierta, tarde y noche del viernes vacías');
igual(seg(S4, 'centro', '2026-11-28'), '00:00-06:00 0/1, 08:00-14:00 1/2, 14:00-18:00 0/1, 22:00-24:00 0/1', 'Centro el sábado');
igual(seg(S4, 'centro', '2026-11-30'), '00:00-06:00 1/1, 08:00-14:00 1/2, 14:00-18:00 0/1, 22:00-24:00 1/1', 'Centro el lunes, con Lucía de vacaciones');
igual(seg(S4, 'parque', '2026-12-02'), '14:00-15:00 2/2, 15:00-18:00 3/3, 18:00-20:00 2/2', 'Parque un miércoles: el refuerzo suma');
igual([L.coberturaDia(S4, 'centro', '2026-12-08').feriado.nombre, L.coberturaDia(S4, 'centro', '2026-12-08').segmentos.length], ['Inmaculada Concepción de María', 4], 'el feriado también pide cobertura');
const hs = L.huecos(S4, 28).map(h => [h.sede, L.hm(h.ti) + '-' + L.hm(h.tf), h.falta, h.causa, h.fechas.length, h.fechas[0]]);
igual(hs, [
  ['centro', '14:00-18:00', 1, 'sin asignación', 20, '2026-11-27'],
  ['centro', '22:00-06:00', 1, 'sin asignación', 8, '2026-11-27'],
  ['centro', '08:00-18:00', 1, 'sin asignación', 8, '2026-11-28'],
  ['centro', '08:00-14:00', 1, 'Lucía Paredes de vacaciones', 5, '2026-11-30'],
  ['parque', '14:00-20:00', 1, 'Ramón Ortiz con licencia', 1, '2026-12-03'],
  ['centro', '08:00-14:00', 1, 'Marta Giménez de vacaciones', 8, '2026-12-14'],
  ['parque', '15:00-18:00', 1, 'Marta Giménez de vacaciones', 3, '2026-12-16']
], 'franjas sin cubrir de las próximas cuatro semanas, con la noche entera');
igual(L.agregarAsig(S4, { colab: 'c5', sede: 'centro', dias: [5, 6], ti: '22:00', tf: '06:00', modalidad: 'hora', valor: '6500' }), '', 'Carla cubre las noches de viernes y sábado en Centro');
igual(seg(S4, 'centro', '2026-11-28'), '00:00-06:00 1/1, 08:00-14:00 1/2, 14:00-18:00 0/1, 22:00-24:00 1/1', 'las noches del fin de semana quedan cubiertas');
igual(L.alertas(S4).map(x => x.texto), ['Carla Sosa suma 14 h los viernes, por encima del tope de 10 h para quien trabaja por hora.'], 'y el sistema avisa que el viernes supera el tope');
igual(L.agregarFranja(S4, { sede: 'norte', dias: [1, 2, 3, 4, 5, 6, 7], ti: '00:00', tf: '00:00', dot: '1' }), '', 'franja de 24 horas');
igual(seg(S4, 'norte', '2026-11-29'), '00:00-24:00 0/1', 'la franja de 24 horas pide cobertura el domingo');
igual(L.editarFranja(S4, 'f3', 'dot', '3'), '', 'cambia la dotación');
L.quitarFranja(S4, 'f2');
igual(seg(S4, 'centro', '2026-12-07').indexOf('14:00-18:00'), -1, 'quitar una franja la saca de la grilla');

/* --- Feriados en la liquidación --- */
const S9 = L.sembrar();
const l23 = de(S9, 'a3', '2026-11-23'), rL = L.resumenAsig(S9, 'a3', '2026-11');
/* Lo que un turno cerrado da por cumplido: sus minutos validados, sin descontar los que quedan dentro de la tolerancia de 5 minutos. */
const tramoCumplido = (S, j) => {
  const e = L.ev(S, j);
  if (j.entrada == null || !e.normales) return [j.ti, j.ti];
  const sale = j.rev ? j.salidaVal : j.salida == null ? j.tf : j.salida;
  return [j.entrada - j.ti <= 5 ? j.ti : j.entrada, j.tf - sale <= 5 ? j.tf : sale];
};
const solapa = (t, a, b) => Math.max(0, Math.min(t[1], b) - Math.max(t[0], a));
const normL23 = solapa(tramoCumplido(S9, l23), 0, 1440);
igual([L.feriadoEl(S9, '2026-11-23').tipo, L.feriadoEl(S9, '2026-12-07').tipo, L.feriadoEl(S9, '2026-11-24')], ['feriado', 'no_laborable', null], 'agenda nacional cargada');
igual([rL.fer.feriado, rL.fer.no_laborable], [normL23, 0], 'las horas del lunes 23 cuentan como feriado');
igual(L.recargoFeriado(S9, S9.asigs[2], rL), Math.round(normL23 / 60 * 6500), 'recargo sugerido: la hora en feriado se paga doble');
igual(L.avanceAsig(S9, S9.asigs[2], '2026-11').impCumplido, Math.round(rL.acreditados / 60 * 6500) + Math.round(normL23 / 60 * 6500), 'importe cumplido por hora, con el recargo de feriado');
igual(L.ponerParam(S9, 'recFeriado', '50'), '', 'administración cambia el recargo');
igual(L.recargoFeriado(S9, S9.asigs[2], rL), Math.round(normL23 / 60 * 6500 * 0.5), 'recargo al 50%');
const rH = L.resumenAsig(S9, 'a8', '2026-11');
const hDom = de(S9, 'a8', '2026-11-22'), hLun = de(S9, 'a8', '2026-11-23');
igual([rH.fer.feriado, L.recargoFeriado(S9, S9.asigs[7], rH), L.avanceAsig(S9, S9.asigs[7], '2026-11').impMes], [solapa(tramoCumplido(S9, hDom), 1440, 2880) + solapa(tramoCumplido(S9, hLun), 0, 1440), 0, 950000], 'el turno nocturno fijo suma horas de feriado de dos noches, sin recargo: va por convenio');
igual([L.ev(S9, hDom).estado, L.ev(S9, hLun).estado, rH.fer.feriado], ['verde', 'verde', 480], 'y como los dos quedaron en verde, cuentan completos: seis horas de la madrugada y dos de la noche del lunes');
const imp = L.impactoFeriado(S9, L.feriadoEl(S9, '2026-12-08'));
igual([imp.turnos, imp.porHora, imp.minHora], [7, 3, 1080], 'turnos del martes 8 de diciembre');
igual(L.agregarFeriado(S9, { f: '2026-12-08', nombre: 'Otro', tipo: 'feriado' }), 'Esa fecha ya está en el calendario.', 'no duplica fechas');
igual(L.agregarFeriado(S9, { f: '2026-12-24', nombre: 'Asueto de la empresa', tipo: 'no_laborable' }), '', 'agrega una fecha propia');
igual(L.editarFeriado(S9, '2026-12-07', 'feriado'), '', 'cambia el tipo de un día');
L.quitarFeriado(S9, '2026-12-24');
igual(L.feriadoEl(S9, '2026-12-24'), null, 'quita una fecha');

/* --- Preliquidación: lo previsto del mes contra lo cumplido --- */
const SP = L.sembrar();
const asigP = id => SP.asigs.find(a => a.id === id);
const cumplidos = (S, id, mes) => S.jornadas.filter(j => j.a === id && j.f.slice(0, 7) === mes && j.cerrada && !j.justif).reduce((n, j) => { const t = tramoCumplido(S, j); return n + t[1] - t[0]; }, 0);
const vM = L.avanceAsig(SP, asigP('a1'), '2026-11'), cumM = cumplidos(SP, 'a1', '2026-11');
igual([vM.turnos, vM.justificados, vM.prev, vM.prog, vM.cerrados, vM.prevHoy, vM.porVenir.map(x => x.f)], [20, 1, 7200, 7560, 18, 6480, ['2026-11-30']],
  'lo previsto de Marta en noviembre: los 21 días hábiles menos su licencia, con el lunes 30 todavía por venir');
igual([vM.cumplido, vM.falta, vM.impMes, vM.impHoy, vM.impCumplido, vM.parcial], [cumM, 6480 - cumM, 950000, Math.round(950000 * (6480 + 360) / 7560), Math.round(950000 * (cumM + 360) / 7560), false],
  'lo fijo: el monto del mes entero; lo cumplido avanza con las horas cumplidas y la licencia se da por cumplida');
igual([vM.avance < vM.esperado, vM.esperado < 1, vM.avance, vM.esperado], [true, true, vM.impCumplido / 950000, vM.impHoy / 950000], 'con una inasistencia va por detrás de donde debería ir, y el mes todavía no terminó');
const vL = L.avanceAsig(SP, asigP('a3'), '2026-11');
igual([vL.turnos + vL.justificados, vL.porVenir.map(x => x.lic), vL.fer.feriado, vL.impMes], [21, ['vacaciones'], 360, Math.round(vL.prev / 60 * 6500) + 39000],
  'por hora: las vacaciones del lunes 30 salen de lo previsto y el feriado del 23 suma su recargo');
igual([vL.cumplido, vL.impHoy, vL.impCumplido, vL.impCumplido <= vL.impHoy, vL.impHoy <= vL.impMes], [cumplidos(SP, 'a3', '2026-11'), Math.round(vL.prevHoy / 60 * 6500) + 39000, Math.round(cumplidos(SP, 'a3', '2026-11') / 60 * 6500) + L.recargoFeriado(SP, asigP('a3'), vL.r), true, true],
  'lo cumplido son las horas cumplidas por el valor hora, con el feriado trabajado');
L.ponerParam(SP, 'recFeriado', '50');
igual(L.avanceAsig(SP, asigP('a3'), '2026-11').impMes, vL.impMes - 19500, 'cambiar el recargo de feriado cambia lo previsto');
L.ponerParam(SP, 'recFeriado', '100');
const dM = L.desviosDe(vM), vH = L.avanceAsig(SP, asigP('a8'), '2026-11');
igual([dM.map(d => d.tipo), dM[0].min, dM[0].grave, dM[0].inasistencias], [['falta', 'extra', 'revision'], 6480 - cumM, true, 1], 'los desvíos de Marta: lo que faltó, la extra verificada y lo que espera revisión');
igual([vH.r.verde, vH.r.normales < vH.prevHoy, vH.cumplido, vH.falta, vH.avance, L.desviosDe(vH)], [vH.cerrados, true, vH.prevHoy, 0, vH.esperado, []],
  'quien tiene todos sus turnos en verde está al día: los minutos de menos dentro de la tolerancia no se descuentan');
const jT = { f: '2026-11-26', ti: 480, tf: 840, entrada: 487, salida: 838, cerrada: true, decl: null, rev: null, salidaVal: null, justif: null };
const cuenta = cambios => { const j = Object.assign({}, jT, cambios), e = L.evaluar(j, P, 2040); return [e.estado, e.normales, L.acreditado(j, e, P)]; };
igual([cuenta({ entrada: 484 }), cuenta({})], [['verde', 354, { desde: 480, min: 360 }], ['amarillo', 351, { desde: 487, min: 353 }]],
  'un turno en verde cuenta completo; quien llegó fuera de la tolerancia cuenta desde que llegó, sin perder los dos minutos del final');
igual([cuenta({ entrada: 484, salida: null, rev: 'olvido', salidaVal: 840 }), cuenta({ entrada: 480, salida: 815 }), cuenta({ entrada: null, salida: null })],
  [['amarillo', 356, { desde: 480, min: 360 }], ['amarillo', 335, { desde: 480, min: 335 }], ['rojo', 0, { desde: 480, min: 0 }]],
  'olvidarse de marcar la salida no descuenta la llegada dentro de la tolerancia; irse 25 minutos antes, sí; la inasistencia no cumple nada');
const PL = L.preliquidacion(SP, '2026-11');
const sumaP = k => PL.personas.reduce((n, p) => n + p.lineas.reduce((m, v) => m + v[k], 0), 0);
igual([PL.enCurso, PL.personas.length, PL.total.lineas, PL.personas[0].lineas.length, PL.personas[0].total.impMes], [true, 8, 9, 2, 950000 + L.avanceAsig(SP, asigP('a7'), '2026-11').impMes], 'una línea por asignación, agrupadas por persona');
igual([PL.total.impMes, PL.total.impHoy, PL.total.impCumplido, PL.total.prev, PL.total.avance], [sumaP('impMes'), sumaP('impHoy'), sumaP('impCumplido'), sumaP('prev'), sumaP('impCumplido') / sumaP('impMes')], 'el total del equipo es la suma de las líneas');
igual([PL.total.debajo, PL.total.conExtra, PL.total.aRevisar, PL.total.falta], [8, 5, 3, PL.total.prevHoy - PL.total.cumplido], 'y cuenta cuántas asignaciones tienen cada desvío');
igual(L.agregarAsig(SP, { colab: 'c8', sede: 'norte', dias: [1, 2, 3, 4, 5], ti: '15:00', tf: '19:00', modalidad: 'hora', valor: '7000' }), '', 'una asignación nueva, cargada hoy');
const vN = L.avanceAsig(SP, SP.asigs[SP.asigs.length - 1], '2026-11');
igual([vN.turnos, vN.prev, vN.cerrados, vN.impMes, vN.impCumplido, vN.avance, L.desviosDe(vN)], [2, 480, 0, 56000, 0, 0, []], 'apenas se carga ya tiene su previsto del mes: el turno de hoy y el del lunes');
igual(L.preliquidacion(SP, '2026-11').personas.find(p => p.c.id === 'c8').lineas.length, 2, 'y figura en la preliquidación aunque todavía no cerró ningún turno');
igual(L.agregarAsig(SP, { colab: 'nuevo', nombre: 'Ana Prueba', sede: 'norte', dias: [1, 2, 3, 4, 5, 6], ti: '18:00', tf: '22:00', modalidad: 'fijo', valor: '600000' }), '', 'una asignación fija que empieza a fin de mes');
const ana = SP.asigs[SP.asigs.length - 1], vA = L.avanceAsig(SP, ana, '2026-11');
igual([vA.turnos, vA.parcial, vA.impMes], [3, true, Math.round(600000 * 3 / 25)], 'le toca la parte del monto mensual de sus tres turnos sobre los 25 del mes');
const SI = L.sembrar();
const turnosDiego = L.avanceAsig(SI, SI.asigs[1], '2026-11').turnos;
SI.colabs[1].activa = false;
igual([turnosDiego, L.avanceAsig(SI, SI.asigs[1], '2026-11').turnos], [21, 20], 'a quien está de baja no se le prevén los turnos que faltan');
SI.colabs[1].activa = true;
SI.asigs[1].hasta = '2026-11-27';
igual(L.avanceAsig(SI, SI.asigs[1], '2026-11').porVenir.length, 0, 'ni a una asignación cuya vigencia termina hoy');
igual([L.mesAnterior('2027-01'), L.mesSiguiente('2026-12'), L.mesSiguiente('2027-01'), L.mesesLiquidables(SP)], ['2026-12', '2027-01', '2027-02', ['2026-11', '2026-12']], 'se ofrecen el mes en curso y el que viene; el anterior, solo si dejó turnos');
const SD = L.sembrar(), PD = L.preliquidacion(SD, '2026-12'), vD = PD.personas[0].lineas[0], vDL = L.avanceAsig(SD, SD.asigs[2], '2026-12');
igual([PD.futuro, PD.enCurso, vD.turnos, vD.justificados, vD.prev, vD.cerrados, vD.impMes, vD.impCumplido, vD.parcial, vD.porVenir.length], [true, false, 15, 8, 5400, 0, 950000, 0, false, 23],
  'el mes que viene sale entero de las asignaciones: los 23 días hábiles de diciembre de Marta, menos sus ocho de vacaciones');
igual([vDL.turnos, vDL.justificados, vDL.fer, vDL.impMes], [19, 4, { feriado: 720, no_laborable: 360 }, 19 * 6 * 6500 + 12 * 6500], 'y ya cuenta los feriados que caen en sus turnos: el 8 y el 25 de diciembre con recargo, y el 7 sin');
for (let i = 0; i < 5; i++) L.avanzarDia(SP);
igual([SP.hoy, L.mesesLiquidables(SP)], ['2026-12-02', ['2026-11', '2026-12', '2027-01']], 'al cambiar el mes, el anterior queda para liquidar');
const cerrado = L.preliquidacion(SP, '2026-11'), vC = cerrado.personas[0].lineas[0];
igual([cerrado.enCurso, vC.cerrados, vC.prevHoy, vC.impHoy, vC.esperado, vC.porVenir.length, cerrado.total.esperado], [false, 20, 7200, 950000, 1, 0, 1], 'en el mes cerrado cuentan todos los turnos y no queda nada por venir');
igual([L.avanceAsig(SP, ana, '2026-12').parcial, L.avanceAsig(SP, ana, '2026-12').impMes], [false, 600000], 'y la asignación fija nueva, en su primer mes completo, vale el monto entero');

/* --- Licencias y vacaciones --- */
const S5 = L.sembrar();
igual(L.agregarLicencia(S5, { colab: 'c3', tipo: 'franco', desde: '2026-12-04', hasta: '2026-12-10' }), 'Ya tiene una ausencia cargada en esas fechas.', 'no superpone ausencias');
igual(L.agregarLicencia(S5, { colab: 'c5', tipo: 'franco', desde: '2026-11-27', hasta: '2026-11-27' }), '', 'franco de Carla para hoy');
igual(L.ev(S5, de(S5, 'a5', '2026-11-27')).detalle, 'Franco', 'el turno de hoy queda justificado');
L.quitarLicencia(S5, S5.licencias[S5.licencias.length - 1].id);
igual(L.ev(S5, de(S5, 'a5', '2026-11-27')).detalle, 'Todavía no ingresó', 'al quitar la ausencia vuelve a esperar el fichaje');
igual([L.proximaLicencia(S5, 'c1').desde, L.diasCorridos('2026-12-14', '2026-12-23')], ['2026-12-14', 10], 'próximas vacaciones de Marta, en días corridos');
L.avanzarDia(S5);
igual([S5.hoy, L.hm(S5.ahora), S5.jornadas.filter(j => j.f === '2026-11-28').map(j => j.a)], ['2026-11-28', '07:50', ['a9']], 'el día siguiente es sábado y trabaja Paula');
igual(L.ev(S5, de(S5, 'a7', '2026-11-27')).estado, 'verde', 'el tramo que el usuario no tocó sigue su guion');
igual(L.ev(S5, de(S5, 'a1', '2026-11-27')).detalle, 'En revisión: salida sin marcar', 'el tramo abierto sin cerrar va a revisión');
L.avanzarDia(S5); L.avanzarDia(S5);
igual([S5.hoy, L.ev(S5, de(S5, 'a3', '2026-11-30')).detalle], ['2026-11-30', 'Vacaciones'], 'el lunes Lucía empieza sus vacaciones');
for (let i = 0; i < 8; i++) L.avanzarDia(S5);
igual([S5.hoy, S5.jornadas.filter(j => j.f === '2026-12-08').length], ['2026-12-08', 7], 'el feriado del 8 de diciembre se trabaja');

/* --- Cronograma de la semana del colaborador --- */
const SC = L.sembrar();
let wc = L.semanaColab(SC, 'c1', '2026-11-23');
igual(wc.dias.map(d => d.estado), ['verde', 'revision', 'amarillo', 'estrella', 'en_curso', 'libre', 'libre'], 'la semana de Marta: lo cumplido, lo que espera revisión, la demora, la estrella y lo que sigue en curso');
igual([wc.lunes, wc.domingo, wc.tardes, wc.limite, wc.advertencia], ['2026-11-23', '2026-11-29', ['2026-11-25'], 2, false], 'una llegada tarde en la semana todavía no es advertencia');
igual(L.semanaColab(SC, 'c1', '2026-11-30').dias.map(d => d.turnos.map(t => t.estado + ' ' + L.hm(t.ti)).join(', ')),
  ['programada 08:00', 'programada 08:00', 'programada 08:00, programada 15:00', 'programada 08:00', 'programada 08:00, programada 15:00', '', ''], 'lo que viene sale de las asignaciones de hoy: un turno por cada una que trabaja ese día');
igual(L.semanaColab(SC, 'c3', '2026-11-30').dias.slice(0, 5).map(d => d.estado + ' ' + d.turnos[0].detalle), ['justificada Vacaciones', 'justificada Vacaciones', 'justificada Vacaciones', 'justificada Vacaciones', 'justificada Vacaciones'], 'las vacaciones cargadas se ven en la semana que viene');
igual([L.estadoDelDia(['verde', 'programada']), L.estadoDelDia(['verde', 'amarillo']), L.estadoDelDia(['rojo', 'amarillo']), L.estadoDelDia(['estrella', 'verde']), L.estadoDelDia(['justificada']), L.estadoDelDia([])],
  ['programada', 'amarillo', 'rojo', 'estrella', 'justificada', 'libre'], 'el color del día: manda lo peor, y si falta algo queda gris');
SC.ahora = 15 * 60 + 12;
L.marcarEntrada(SC, de(SC, 'a7', '2026-11-27').id);
wc = L.semanaColab(SC, 'c1', '2026-11-23');
igual([wc.dias[4].estado, wc.dias[4].tarde, wc.tardes, wc.advertencia], ['amarillo', 12, ['2026-11-25', '2026-11-27'], true], 'la segunda llegada tarde da la advertencia apenas ficha, y el día ya queda en amarillo');
igual(L.advertencias(SC, '2026-11-23').map(x => [x.c.nombre, x.dias.map(d => d.tarde)]), [['Marta', [9, 12]]], 'supervisión ve quién tiene advertencia y con qué demoras');
igual(L.advertencias(SC, '2026-11-16').map(x => [x.c.nombre, x.dias.map(d => d.tarde)]), [['Ramón', [39, 8, 9]]], 'cada semana se cuenta aparte: la del 16, Ramón llegó tarde tres días, una vez con demora grande');
igual(L.ponerParam(SC, 'advertencia', 3), '', 'el límite se cambia en Reglas');
igual([L.semanaColab(SC, 'c1', '2026-11-23').advertencia, L.advertencias(SC, '2026-11-23').length], [false, 0], 'con 3 llegadas tarde por semana, Marta todavía no tiene advertencia');
igual([L.ponerParam(SC, 'advertencia', 0), L.ponerParam(SC, 'advertencia', 8)], ['Usá un número entre 1 y 7.', 'Usá un número entre 1 y 7.'], 'el límite va de 1 a 7');
const SC2 = L.sembrar();
SC2.ahora = 15 * 60 + 25;
L.marcarEntrada(SC2, de(SC2, 'a7', '2026-11-27').id);
igual(L.semanaColab(SC2, 'c1', '2026-11-23').dias[4].estado, 'rojo', 'si en curso la demora ya pasa la de rojo, el día queda en rojo');
const enCursoTarde = L.ev(SC2, de(SC2, 'a7', '2026-11-27'));
igual([enCursoTarde.estado, enCursoTarde.demora], ['en_curso', 25], 'aunque el turno sigue en curso');

/* --- Sueldos: convenio, categorías, antigüedad y presentismo --- */
igual([L.leerPesos('950000'), L.leerPesos('950.000'), L.leerPesos('$ 1.250.000'), L.leerPesos('95.00'), L.leerPesos('-5'), L.leerPesos('1000000001'), L.leerPesos('')], [950000, 950000, 1250000, null, null, null, null], 'lee pesos con o sin puntos de miles, sin centavos');
igual([L.leerPorcentaje('1'), L.leerPorcentaje('1,5'), L.leerPorcentaje('1.25 %'), L.leerPorcentaje('10.5'), L.leerPorcentaje('abc')], [1, 1.5, 1.25, null, null], 'lee porcentajes con coma o punto, hasta 10');
const SU = L.sembrar();
SU.sueldos = undefined;
igual(L.sueldosDe(SU), { convenio: '', escalaDesde: '', antiguedad: null, presMonto: null, presFaltas: null, presTardes: null }, 'sin nada cargado, los datos del convenio están vacíos');
igual([L.ponerSueldo(SU, 'antiguedad', '12'), L.ponerSueldo(SU, 'presMonto', 'mucho'), L.ponerSueldo(SU, 'presFaltas', '0'), L.ponerSueldo(SU, 'escalaDesde', '2026-02-30'), L.ponerSueldo(SU, 'convenio', 'x'.repeat(81))],
  ['Usá un porcentaje entre 0 y 10.', 'Escribí el monto en pesos, sin centavos.', 'Usá un número entre 1 y 31, o dejalo vacío.', 'Elegí una fecha válida.', 'Escribí el nombre del convenio en menos de 80 letras.'], 'revisa cada dato del convenio');
for (const [k, v] of [['convenio', ' CCT 144/90 '], ['antiguedad', '1,5'], ['presMonto', '40.000'], ['presFaltas', '1'], ['presTardes', '']]) L.ponerSueldo(SU, k, v);
igual(SU.sueldos, { convenio: 'CCT 144/90', escalaDesde: '', antiguedad: 1.5, presMonto: 40000, presFaltas: 1, presTardes: null }, 'y los guarda limpios: vacío es que no corresponde');
SU.categorias = [];
igual([L.agregarCategoria(SU, { codigo: 'l1', nombre: 'Operario', basico: '950000', noRem: '' }), L.agregarCategoria(SU, { codigo: 'L1', nombre: 'Otra' }), L.agregarCategoria(SU, { codigo: 'L2', nombre: '' }), L.agregarCategoria(SU, { codigo: 'L2', nombre: 'Calificado', basico: 'mucho' })],
  ['', 'Ya hay una categoría con ese código.', 'Escribí el nombre de la categoría.', 'Escribí los montos en pesos, sin centavos.'], 'agrega categorías sin repetir códigos');
const cat1 = SU.categorias[0];
igual([cat1.codigo, cat1.basico, cat1.noRem], ['L1', 950000, null], 'el código va en mayúsculas y un monto vacío queda vacío');
igual([L.editarCategoria(SU, cat1.id, 'basico', '990000'), cat1.basico, L.editarCategoria(SU, cat1.id, 'nombre', ''), cat1.nombre], ['', 990000, 'Escribí el nombre de la categoría.', 'Operario'], 'cambiar un dato revisa la categoría entera');
igual([L.ponerCategoriaPersona(SU, 'c1', cat1.id), L.ponerCategoriaPersona(SU, 'c1', 'otra'), L.ponerIngreso(SU, 'c1', '2019-03-04'), L.ponerIngreso(SU, 'c1', '2026-11-28')],
  ['', 'Elegí una categoría de la lista.', '', 'La fecha de ingreso no puede ser posterior a hoy.'], 'a cada persona se le pone una categoría de la lista y una fecha de ingreso que ya pasó');
igual([L.aniosEntre('2019-03-04', '2026-03-03'), L.aniosEntre('2019-03-04', '2026-03-04'), L.aniosEntre('2024-02-29', '2025-02-28'), L.aniosEntre('2026-01-01', '2025-12-31')], [6, 7, 0, 0], 'los años de antigüedad se cumplen el día del aniversario');
const prs = L.presentismoDe(SU, 'c1', '2026-11');
igual([prs.faltas, prs.tardes, prs.porFaltas, prs.porTardes, prs.pierde, prs.monto], [['2026-11-20'], ['2026-11-10', '2026-11-25'], true, false, true, 40000], 'Marta pierde el presentismo de noviembre por la falta del 20; las llegadas tarde se cuentan por día');
const PSU = L.preliquidacion(SU, '2026-11'), psm = PSU.personas.find(x => x.c.id === 'c1');
igual([psm.conv.anios, psm.conv.base, psm.conv.antig, psm.conv.presMonto, psm.conv.total, PSU.conConvenio], [7, psm.total.impCumplido, Math.round(psm.total.impCumplido * 1.5 / 100 * 7), 0, Math.round(psm.total.impCumplido * 1.5 / 100 * 7), 1],
  'la antigüedad se calcula sobre lo cumplido de sus asignaciones, por los años al último día del mes, y solo quien tiene categoría suma algo');
const PSD = L.preliquidacion(SU, '2026-12'), psd = PSD.personas.find(x => x.c.id === 'c1');
igual([psd.conv.base, psd.conv.antig, psd.conv.presMonto], [psd.total.impMes, Math.round(psd.total.impMes * 1.5 / 100 * 7), 40000], 'en el mes que viene, sobre lo previsto y con el presentismo que corresponde si no falta');
igual([PSU.total.adicionales, PSU.total.impCumplido === L.preliquidacion(L.sembrar(), '2026-11').total.impCumplido], [psm.conv.total, true], 'lo del convenio va aparte: no cambia lo cumplido de las asignaciones');
L.quitarCategoria(SU, cat1.id);
igual([SU.categorias.length, SU.colabs[0].cat, SU.colabs[0].ingreso, L.preliquidacion(SU, '2026-11').conConvenio], [0, null, '2019-03-04', 0], 'quitar una categoría deja a quien la tenía sin categoría, con su fecha de ingreso');
const SSV = L.sembrar();
igual([L.valorSugerido(SSV, 'fijo', null, 'c2'), L.valorSugerido(SSV, 'hora', null, 'c2'), L.valorSugerido(SSV, 'fijo', null, 'c8')], [1120000, 6500, 950000], 'una asignación fija propone el básico de la categoría de la persona; sin categoría, el valor de siempre');

/* --- Supervisión --- */
const S6 = L.sembrar();
const m24 = de(S6, 'a1', '2026-11-24');
igual(L.resolver(S6, m24.id, 'extra', 830), 'Para hora extra, la salida validada tiene que ser posterior a las 14:00.', 'validación de hora extra');
igual(L.resolver(S6, m24.id, 'extra', 1000), '', 'resuelve hora extra');
igual(S6.bitacora[0].texto, 'Marta Giménez, mar 24 en Sede Centro: hora extra verificada, 2 h 40 min', 'queda en la bitácora con la sede');
L.deshacer(S6, S6.bitacora[0].id);
igual(L.ev(S6, m24).estado, 'revision', 'deshacer reabre el caso');
igual(L.justificar(S6, de(S6, 'a7', '2026-11-20').id, 'aviso'), '', 'justifica una inasistencia');
igual(L.fichajeAsistido(S6, de(S6, 'a5', '2026-11-27').id), 'entrada', 'fichaje asistido de entrada');
igual(L.agregarNovedad(S6, 'c1', { tipo: 'insumos', crit: 'alta', texto: 'Falta papel.' }), '', 'novedad sin elegir sede');
igual(S6.novedades[0].sede, 'centro', 'la novedad toma la sede donde está la persona');
L.elegirColab(S6, 'c3');
igual(L.tramosHoy(S6, 'c3')[0].manual, true, 'elegir un colaborador lo deja en manos del usuario');
L.elegirColab(S6, 'c1');
igual(L.tramosHoy(S6, 'c3')[0].manual, false, 'al soltarlo sin tocarlo vuelve a su guion');
igual(L.ponerParam(S6, 'topeFijo', '30'), 'Usá un número entre 1 y 24.', 'valida el tope');
const cal = L.sembrar().feriados;
igual([cal.filter(x => x.f.slice(0, 4) === '2027' && x.tipo === 'feriado').length, cal.filter(x => x.f.slice(0, 4) === '2027' && x.tipo === 'no_laborable').map(x => x.f)], [16, ['2027-03-25']], 'calendario 2027: 16 feriados nacionales y el Jueves Santo no laborable');
igual([cal.every(x => L.esFecha(x.f)), cal.every((x, i) => !i || cal[i - 1].f < x.f)], [true, true], 'fechas válidas, ordenadas y sin repetir');
igual(['2027-06-21', '2027-08-16', '2027-10-11'].map(f => L.dIso(f)), [1, 1, 1], 'los feriados trasladados de 2027 caen en lunes');
igual(cal.filter(x => x.f.slice(0, 4) === '2026').map(x => x.f + ' ' + x.tipo), ['2026-11-23 feriado', '2026-12-07 no_laborable', '2026-12-08 feriado', '2026-12-25 feriado'], 'lo que queda de 2026');
const ST = L.sembrar();
igual(L.ponerParam(ST, 'topeFijo', '5'), '', 'administración baja el tope de fijos');
igual(ST.avisos[0].texto, 'Administración cambió el tope diario de las asignaciones fijas de 8 a 5 h. Con las asignaciones actuales quedan por encima: Marta Giménez, Ramón Ortiz, Néstor Vega y Hugo Luna.', 'el aviso nombra a quienes quedan por encima del tope nuevo');
igual(L.alertas(ST).filter(x => x.tipo === 'tope').map(x => x.c), ['c1', 'c4', 'c6', 'c7'], 'cada alerta dice de quién es');
igual([L.ponerParam(ST, 'topeFijo', '5'), ST.avisos.length], ['', 1], 'guardar el mismo tope no repite el aviso');

/* --- Lo que la versión real le pide a las reglas --- */
igual([['qr', 'codigo', 'impreso', 'ubicacion'].map(L.esPropia), ['supervisor', 'auto', 'declarada', null].map(L.esPropia)], [[true, true, true, true], [false, false, false, false]], 'marcas que hace la propia persona');
const SR = L.sembrar();
const jr = de(SR, 'a1', '2026-11-27');
SR.ahora = 845;
L.cerrarJornada(SR, jr.id, { conf: true }, 'codigo');
const antesR = L.resumenMes(SR, 'c1', '2026-11').cerradasPorColab;
jr.metodoOut = 'declarada';
igual([jr.salida, antesR - L.resumenMes(SR, 'c1', '2026-11').cerradasPorColab], [845, 1], 'un cierre con el código de la sede cuenta como cerrado por la persona; uno avisado, no');
const SV = L.sembrar();
const tarde = { id: 'jx', a: 'a4', c: 'c4', f: '2026-11-26', sede: 'parque', ti: 840, tf: 1200, entrada: 838, salida: null, cerrada: false, justif: null };
igual([L.vivoHoy(SV, tarde), L.vivoHoy(SV, Object.assign({}, tarde, { cerrada: true, salida: 1205 })), L.vivoHoy(SV, Object.assign({}, tarde, { cerrada: true, salida: 1450 })), L.vivoHoy(SV, Object.assign({}, tarde, { f: '2026-11-25' }))],
  [true, false, true, false], 'un turno de ayer sigue vivo si quedó abierto o cerró pasada la medianoche, aunque no sea nocturno');
const SY = L.sembrar();
SY.real = true; SY.yo = { id: 'c3' }; SY.ui.colab = 'c1';
igual([L.colabSel(SY).id, SY.ui.colab], ['c3', 'c1'], 'en la versión real el teléfono es de quien ingresó');
SY.yo = { id: 'c99' };
igual(L.colabSel(SY), null, 'y quien no tiene asignaciones activas no tiene pantalla de fichaje');
for (const a of SY.asigs) if (a.c === 'c3') a.activa = false;
SY.yo = { id: 'c3' };
igual(L.colabSel(SY), null, 'tampoco quien las tiene todas inactivas');
const SG = L.sembrar();
igual([L.valorSugerido(SG, 'hora'), L.valorSugerido(SG, 'fijo')], [6500, 950000], 'con valores de referencia, se proponen esos');
SG.ref = { hora: 0, fijo: 0 };
SG.asigs.find(a => a.id === 'a9').valor = 7200;
igual([L.valorSugerido(SG, 'hora'), L.valorSugerido(SG, 'hora', 'a9'), L.valorSugerido(SG, 'otra')], [7200, 6500, 0], 'sin referencia, se propone el valor de la última asignación de esa modalidad');
igual([L.editarAsig(SG, 'a1', 'modalidad', 'hora'), SG.asigs.find(a => a.id === 'a1').valor], ['', 7200], 'al pasar una asignación a por hora toma ese valor en lugar de dejar el monto mensual');
SG.asigs = SG.asigs.filter(a => a.modalidad !== 'fijo' || a.id === 'a4');
igual([L.editarAsig(SG, 'a2', 'modalidad', 'fijo'), SG.asigs.find(a => a.id === 'a2').valor], ['', 950000], 'y a fijo, el de otra asignación fija');
SG.asigs = SG.asigs.filter(a => a.modalidad !== 'fijo');
igual([L.editarAsig(SG, 'a3', 'modalidad', 'fijo'), SG.asigs.find(a => a.id === 'a3').valor], ['', 6500], 'si no hay de dónde tomarlo, conserva el valor y queda para corregir');

/* --- Carga manual de horas por supervisión --- */
{
  const SH = L.sembrar();
  const falta = de(SH, 'a1', '2026-11-20');
  igual(L.horasEditables(SH, falta), { entrada: true, salida: true, salidaOpcional: false }, 'una inasistencia admite cargar la entrada y la salida');
  igual([
    L.cargarHoras(SH, falta.id, { entrada: 485, salida: null, motivo: 'telefono' }),
    L.cargarHoras(SH, falta.id, { entrada: 200, salida: 840, motivo: 'telefono' }),
    L.cargarHoras(SH, falta.id, { entrada: 485, salida: 840, motivo: '' }),
    L.cargarHoras(SH, falta.id, { entrada: 485, salida: 470, motivo: 'telefono' }),
    L.cargarHoras(SH, falta.id, { entrada: 485, salida: 1230, motivo: 'telefono' })
  ], ['Indicá la hora de salida.', 'La entrada tiene que estar dentro del turno, de 08:00 a 14:00, o hasta 3 horas antes.', 'Elegí el motivo.',
    'La salida tiene que ser posterior a la entrada de las 08:05.', 'La salida puede ser hasta 6 horas después del fin del turno, a las 14:00.'], 'valida las horas y el motivo antes de cargar');
  igual([L.cargarHoras(SH, falta.id, { entrada: 485, salida: 840, motivo: 'telefono' }), L.ev(SH, falta).estado, falta.metodoIn, falta.metodoOut, SH.bitacora[0].texto, SH.bitacora[0].manual],
    ['', 'verde', 'supervisor', 'supervisor', 'Marta Giménez, vie 20 en Sede Centro: horas cargadas a mano, de 08:05 a 14:00 (no le anduvo el teléfono)', true],
    'la inasistencia pasa a turno trabajado y queda en la bitácora con el motivo');
  igual(L.horasEditables(SH, falta), { entrada: true, salida: true, salidaOpcional: false }, 'lo que cargó supervisión se puede corregir');
  L.deshacer(SH, SH.bitacora[0].id);
  igual([L.ev(SH, falta).inasistencia, falta.entrada, falta.metodoIn, falta.cerrada], [true, null, null, true], 'deshacer la carga devuelve el turno a inasistencia');

  const curso = SH.jornadas.find(j => j.a === 'a1' && j.f === SH.hoy);
  igual(L.horasEditables(SH, curso), { entrada: false, salida: true, salidaOpcional: false }, 'con la entrada marcada por la persona, solo se carga la salida');
  igual([L.cargarHoras(SH, curso.id, { entrada: null, salida: 850, motivo: 'senal' }), L.cargarHoras(SH, curso.id, { entrada: null, salida: 840, motivo: 'senal' }), curso.entrada, curso.salida, curso.cerrada, SH.bitacora[0].texto],
    ['La salida no puede ser más tarde que ahora.', '', 482, 840, true, 'Marta Giménez, vie 27 en Sede Centro: salida cargada a mano, a las 14:00 (no había señal ni internet)'], 'la salida no puede quedar en el futuro y la entrada de la persona no se toca');
  const sinEntrada = SH.jornadas.find(j => j.a === 'a5' && j.f === SH.hoy);
  igual([L.horasEditables(SH, sinEntrada).salidaOpcional, L.cargarHoras(SH, sinEntrada.id, { entrada: 835, salida: null, motivo: 'pantalla' }), sinEntrada.entrada, sinEntrada.cerrada, SH.bitacora[0].texto],
    [true, '', 835, false, 'Carla Sosa, vie 27 en Sede Parque: entrada cargada a mano, a las 13:55 (no andaba la pantalla o el QR)'], 'en un turno abierto se puede cargar solo la entrada: la salida la marca después');
  igual([L.horasEditables(SH, SH.jornadas.find(j => j.a === 'a7' && j.f === SH.hoy)), L.horasEditables(SH, SH.jornadas.find(j => j.a === 'a2' && j.f === SH.hoy))], [null, null], 'ni un turno que no empezó ni uno con las dos marcas de la persona');
  const noche = de(SH, 'a8', '2026-11-25');
  Object.assign(noche, { entrada: null, salida: null, metodoIn: null, metodoOut: null, cerrada: true });
  igual([L.cargarHoras(SH, noche.id, { entrada: 1310, salida: 365, motivo: 'olvido' }), noche.entrada, noche.salida, L.ev(SH, noche).estado], ['', 1310, 1805, 'verde'], 'en un turno de noche la salida es la del día siguiente');
  igual([L.cerca(30, 1320), L.cerca(1410, 480), L.cerca(600, 1320)], [1470, -30, 600], 'cada hora se ubica en el día más cercano al turno; en un empate, el más temprano');
}

/* --- Historial de una persona --- */
{
  const SH = L.sembrar();
  const H = L.historialPersona(SH, 'c1', '2026-06-01'), nov = H.meses[0];
  igual([H.meses.length, nov.mes, nov.turnos, nov.completos, nov.tardes, nov.demora, nov.faltas, nov.justificadas, nov.horas, nov.extra, nov.revision],
    [6, '2026-11', 24, 19, ['2026-11-10', '2026-11-25'], 20, 2, 2, 7000, 70, 1], 'el mes de Marta: turnos cerrados, completos, llegadas tarde por día, faltas, ausencias justificadas, horas y hora extra');
  igual(H.eventos.map(e => e.j.f + ' ' + e.tipo), ['2026-11-25 tarde', '2026-11-20 falta', '2026-11-20 falta', '2026-11-18 justificada', '2026-11-18 justificada', '2026-11-10 tarde'], 'lo último que pasó, de lo más nuevo a lo más viejo');
  igual([H.eventos[0].texto, H.eventos[1].texto, H.eventos[3].texto], ['Llegó 9 min tarde', 'Falta sin justificar, sin aviso', 'Ausencia justificada: licencia'], 'cada hecho dice qué pasó');
  igual(H.advertencias, [], 'sin advertencias: llegó tarde en semanas distintas');
  de(SH, 'a1', '2026-11-26').entrada = 495;
  igual(L.historialPersona(SH, 'c1', '2026-06-01').advertencias.map(w => [w.lunes, w.dias.map(d => d.f)]), [['2026-11-23', ['2026-11-25', '2026-11-26']]], 'dos llegadas tarde en la misma semana son una advertencia');
  igual(L.historialPersona(SH, 'c1', '2026-06-01').novedades.length, SH.novedades.filter(n => n.c === 'c1').length, 'trae las novedades que mandó');
}

/* --- Registro de cambios en palabras --- */
{
  const SR = L.sembrar();
  const T = (que, datos) => L.textoCambio(SR, { fuente: 'c', que: que, datos: datos });
  igual([T('persona', { nombre: 'Ana', apellido: 'Paz', rol: 'colaborador' }), T('persona', { id: '7', nombre: 'Ana', apellido: 'Paz', rol: 'supervisor', activa: true }), T('persona', { id: '7', nombre: 'Ana', apellido: 'Paz', rol: 'colaborador', activa: false })],
    ['Dio de alta a Ana Paz (colaborador)', 'Cambió los datos de Ana Paz (supervisión)', 'Dio de baja a Ana Paz'], 'altas, cambios y bajas de personas');
  igual([T('restablecer', { persona: 'c1' }), T('restablecer', { persona: 'c1', provisoria: true }), T('telefono', { persona: 'c2', accion: 'liberar' }), T('telefono', { persona: 'zz', accion: 'aceptar' })],
    ['Restableció la clave de Marta Giménez, que vuelve a la inicial', 'Restableció la clave de Marta Giménez con una clave provisoria', 'Liberó el teléfono de Diego Rojas', 'Aceptó el teléfono nuevo de una persona que ya no figura'], 'claves y teléfonos, con el nombre de la persona');
  igual(T('aplicar', { asigs: [{ id: 'a77', c: 'c1', sede: 'norte', dias: [1, 2, 3, 4, 5], ti: 420, tf: 900, modalidad: 'hora' }, { id: '12', c: 'c2', sede: 'centro', dias: [6, 7], ti: 480, tf: 840, activa: false }],
      licencias: [{ c: 'c3', tipo: 'vacaciones', desde: '2026-12-01', hasta: '2026-12-15' }], feriadosQuitar: ['2026-12-08'], P: { gracia: 10, topeFijo: 9 } }),
    'Asignó a Marta Giménez en Sede Norte, de 07:00 a 15:00, de lunes a viernes, por hora. Cambió la asignación de Diego Rojas en Sede Centro: de 08:00 a 14:00, los sábados y domingos, inactiva. Cargó vacaciones de Lucía Paredes del 1 de diciembre al 15 de diciembre. Quitó del calendario el 8 de diciembre. Cambió las reglas: tolerancia de llegada, 10 min; tope diario fijo, 9 h',
    'un cambio de asignaciones, ausencias, feriados y reglas, en una sola línea');
  igual([T('sueldos', { reglas: { advertencia: 3 }, categorias: [{ id: 'k9', codigo: 'A', nombre: 'Peón' }], personasSueldo: [{ id: 'c1' }] }), T('alta_masiva', { personas: [{ nombre: 'Ana', apellido: 'Paz' }, { nombre: 'Luis', apellido: 'Gil' }], asignaciones: 1 }), T('clave_inicial', null), T('otra_cosa', {})],
    ['Cambió la advertencia por demoras: 3 días con llegada tarde en la semana. Agregó la categoría A Peón. Cambió la categoría o la fecha de ingreso de Marta Giménez', 'Dio de alta a 2 personas desde una planilla, con 1 asignación: Ana Paz y Luis Gil', 'Cambió la clave inicial', 'Cambio en otra cosa'],
    'sueldos, altas desde una planilla y lo que no se conoce');
  igual(L.textoCambio(SR, { fuente: 'b', texto: 'marta Giménez, vie 27 en Sede Centro: hora extra verificada, 40 min' }), 'Marta Giménez, vie 27 en Sede Centro: hora extra verificada, 40 min', 'lo de supervisión ya viene en palabras');
}

/* --- Alta de varias personas desde una planilla --- */
{
  igual([L.leerDias('Lunes a viernes'), L.leerDias('lun-vie'), L.leerDias('L M X J V'), L.leerDias('sábados y domingos'), L.leerDias('lun, mié, vie'), L.leerDias('vie a lun'), L.leerDias('todos'), L.leerDias('fines de semana'), L.leerDias('')],
    [[1, 2, 3, 4, 5], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5], [6, 7], [1, 3, 5], [1, 5, 6, 7], [1, 2, 3, 4, 5, 6, 7], null, null], 'los días, como se escriben');
  igual([L.leerHora('07:00'), L.leerHora('7'), L.leerHora('7.30'), L.leerHora('22 hs'), L.leerHora(0.25), L.leerHora(46353.9375), L.leerHora(8), L.leerHora(7.3), L.leerHora('25:00'), L.leerHora('mañana')],
    [420, 420, 450, 1320, 360, 1350, 480, 450, null, null], 'las horas, escritas o como las guarda Excel');
  igual([L.leerFecha('31/12/2026'), L.leerFecha('1/3/26'), L.leerFecha('2026-12-31'), L.leerFecha(46353), L.leerFecha('31/02/2026'), L.leerFecha(12)], ['2026-12-31', '2026-03-01', '2026-12-31', '2026-11-27', null, null], 'las fechas, escritas o como las guarda Excel');
  igual([L.leerRol(''), L.leerRol('Supervisión'), L.leerRol('ADMINISTRADORA'), L.leerRol('jefe'), L.leerModalidad('Por hora'), L.leerModalidad('fijo'), L.leerModalidad('')], ['colaborador', 'supervisor', 'admin', null, 'hora', 'fijo', null], 'el rol y la modalidad');

  const SA = L.sembrar();
  SA.colabs[0].dni = '30111222';
  const cab = ['DNI', 'Nombre', 'Apellido', 'Rol', 'Sede', 'Días', 'Entrada', 'Salida', 'Modalidad', 'Valor'];
  const R1 = L.revisarAlta(SA, [[], cab,
    ['40.111.222', 'Ana', 'Paz', '', 'Sede Norte', 'lunes a viernes', '07:00', '11:00', 'por hora', '7.000'],
    [40111222, 'Ana', 'Paz', '', 'Sede Parque', 'lunes a viernes', '12:00', '16:00', 'fijo', ''],
    ['40222333', 'Luis', 'Gil', 'supervisión', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', '', '', '']]);
  igual([R1.errores, R1.filas.map(r => r.n), R1.personas.map(p => [p.dni, p.nombre, p.rol]), R1.asigs.map(a => [a.dni, a.sede, a.ti, a.tf, a.modalidad, a.valor]), R1.avisos],
    [0, [3, 4, 5], [['40111222', 'Ana', 'colaborador'], ['40222333', 'Luis', 'supervisor']], [['40111222', 'norte', 420, 660, 'hora', 7000], ['40111222', 'parque', 720, 960, 'fijo', 950000]], []],
    'una persona en dos sedes va en dos filas con el mismo DNI; sin horario, se da de alta sin asignación; sin valor, el que se propone siempre');
  const R2 = L.revisarAlta(SA, [cab,
    ['30111222', 'Marta', 'Giménez', '', '', '', '', '', '', ''],
    ['1234', 'Sin', 'Dni', '', '', '', '', '', '', ''],
    ['40333444', 'Rosa', 'Ríos', 'jefa', 'Sede Sur', 'lunes a viernes', '07:00', '15:00', 'fijo', '900000'],
    ['40444555', 'Pedro', 'Sol', '', 'Sede Norte', 'los findes', '7', '15', 'fijo', '900000'],
    ['40555666', 'Eva', 'Luz', '', 'Sede Norte', 'lunes a viernes', '06:00', '12:00', 'por hora', '7000'],
    ['40555666', 'Eva', 'Luz', '', 'Sede Centro', 'lunes a viernes', '10:00', '14:00', 'por hora', '7000'],
    ['40666777', 'Teo', 'Mar', '', 'Sede Norte', 'lunes a viernes', '07:00', '15:00', 'fijo', '900000'],
    ['40666777', 'Otro', 'Nombre', '', 'Sede Norte', 'sábados', '07:00', '11:00', 'fijo', '900000']]);
  igual(R2.filas.map(r => r.errores), [
    ['Ya está cargado ese DNI, con Marta Giménez'], ['DNI: escribilo solo con números, sin puntos'],
    ['Rol: escribí colaborador, supervisión o administración', 'No hay una sede «Sede Sur»'], ['Días: escribilos como «lunes a viernes» o «lun, mié, vie»'],
    [], ['Se superpone con su turno de 06:00 a 12:00 en Sede Norte.'], [], ['El mismo DNI figura con otro nombre en la fila 8']],
    'cada fila con lo que hay que corregir, con las mismas reglas que a mano');
  igual(R2.errores, 6, 'y cuántas filas tienen algo para corregir');
  igual([L.revisarAlta(SA, [['Documento', 'Nombres']]).faltan, L.revisarAlta(SA, [['Nombre', 'Sede'], ['Ana', 'Sede Norte']]).faltan, L.revisarAlta(SA, [[], ['', '']]).vacia], [[], ['DNI'], true], 'reconoce los títulos sin importar cómo se escriban, y avisa si falta uno obligatorio');
  const R3 = L.revisarAlta(SA, [cab, ['40777888', 'Ana', 'Paz', '', 'Sede Norte', 'lunes a viernes', '06:00', '17:00', 'fijo', '900000']]);
  igual([R3.errores, R3.avisos], [0, ['Asignación por encima del tope. Ana Paz suma 11 h en asignaciones fijas de lunes a viernes, por encima del tope de 8 h.']], 'pasar el tope no frena el alta: supervisión recibe el aviso, como a mano');
}

/* --- El mes de la persona y los pedidos de días --- */
{
  const SP = L.sembrar();
  const m1 = L.mesPersona(SP, 'c1', '2026-11');
  igual([m1.horas, m1.turnos, m1.faltas, m1.tardes, m1.justificadas, m1.extra, m1.revision, m1.regla, m1.pierde, m1.porFaltas],
    [7000, 24, ['2026-11-20'], ['2026-11-10', '2026-11-25'], 2, 70, 1, { faltas: 1, tardes: 3 }, true, true], 'el mes de Marta: horas que cuentan, faltas y llegadas tarde por día, y pierde el presentismo por la falta del 20');
  igual([L.reglaPresentismo(SP, 'c1'), L.reglaPresentismo(Object.assign({}, SP, { yo: { id: 'c1' }, presentismo: null }), 'c1'), L.reglaPresentismo(Object.assign({}, SP, { yo: { id: 'c1' }, presentismo: { faltas: 2, tardes: null } }), 'c1')],
    [{ faltas: 1, tardes: 3 }, null, { faltas: 2, tardes: null }], 'la regla del presentismo: en la versión real la manda el servidor para quien ingresó');
  SP.colabs.find(c => c.id === 'c1').cat = null;
  igual(L.mesPersona(SP, 'c1', '2026-11').regla, null, 'sin categoría no hay presentismo para mostrar');

  igual([
    L.pedirDias(SP, 'c2', { tipo: 'otro', desde: '2026-12-10' }),
    L.pedirDias(SP, 'c2', { tipo: 'vacaciones', desde: '2026-12-10', hasta: '2026-12-01' }),
    L.pedirDias(SP, 'c2', { tipo: 'vacaciones', desde: '2026-10-01' }),
    L.pedirDias(SP, 'c2', { tipo: 'vacaciones', desde: '2026-12-01', hasta: '2027-02-15' }),
    L.pedirDias(SP, 'c2', { tipo: 'cambio', desde: '2026-12-10', texto: ' ' })
  ], ['Elegí qué pedís.', 'El último día no puede ser anterior al primero.', 'Pedí fechas desde hace un mes hasta dentro de un año.', 'Un pedido puede ser de hasta 60 días.', 'Contá qué cambio necesitás.'], 'revisa el pedido antes de mandarlo');
  igual([L.pedirDias(SP, 'c2', { tipo: 'vacaciones', desde: '2026-12-21', hasta: '2026-12-24', texto: 'Viaje.' }), SP.pedidos[0].estado, SP.pedidos[0].hasta], ['', 'pendiente', '2026-12-24'], 'un pedido de vacaciones queda esperando respuesta');
  igual(L.pedirDias(SP, 'c2', { tipo: 'franco', desde: '2026-12-18' }), '', 'un día solo, sin fecha de fin');
  igual([SP.pedidos[0].desde, SP.pedidos[0].hasta], ['2026-12-18', '2026-12-18'], 'termina el mismo día');
  igual([L.cancelarPedido(SP, 'c3', SP.pedidos[0].id), L.cancelarPedido(SP, 'c2', SP.pedidos[0].id), SP.pedidos[0].estado, L.cancelarPedido(SP, 'c2', SP.pedidos[0].id)],
    ['Ese pedido ya no se puede cancelar.', '', 'cancelado', 'Ese pedido ya no se puede cancelar.'], 'cada uno cancela solo sus pedidos, mientras esperan respuesta');
  const vac = SP.pedidos.find(p => p.tipo === 'vacaciones' && p.c === 'c2');
  igual([L.responderPedido(SP, vac.id, 'aprobar', 'Que lo disfrutes', 'Supervisión'), vac.estado, vac.respuesta, SP.licencias.some(l => l.c === 'c2' && l.tipo === 'vacaciones' && l.desde === '2026-12-21' && l.hasta === '2026-12-24')],
    ['', 'aprobado', 'Que lo disfrutes', true], 'al aprobar vacaciones queda cargada la ausencia');
  igual(L.responderPedido(SP, vac.id, 'rechazar'), 'Ese pedido ya fue respondido.', 'un pedido se responde una sola vez');
  L.pedirDias(SP, 'c2', { tipo: 'licencia', desde: '2026-12-22' });
  igual(L.responderPedido(SP, SP.pedidos[0].id, 'aprobar'), 'Ya tiene una ausencia cargada en esas fechas.', 'no se aprueba encima de otra ausencia');
  igual([L.responderPedido(SP, SP.pedidos[0].id, 'rechazar', 'Ya estás de vacaciones esos días'), SP.pedidos[0].estado], ['', 'rechazado'], 'se puede no aprobar, con una respuesta');
  L.pedirDias(SP, 'c2', { tipo: 'cambio', desde: '2026-12-15', texto: 'El martes por el jueves.' });
  const antes = SP.licencias.length;
  igual([L.responderPedido(SP, SP.pedidos[0].id, 'aprobar'), SP.pedidos[0].estado, SP.licencias.length], ['', 'aprobado', antes], 'un cambio de turno aprobado no carga ninguna ausencia');
  igual(L.responderPedido(Object.assign({}, SP, { yo: { id: 'c3' } }), 'p1', 'aprobar'), 'Un pedido tuyo lo responde otra persona de supervisión o administración.', 'nadie responde un pedido propio');
  igual([L.textoCambio(SP, { fuente: 'c', que: 'pedido', datos: { persona: 'c2', tipo: 'vacaciones', desde: '2026-12-21', hasta: '2026-12-24', accion: 'aprobar' } }),
         L.textoCambio(SP, { fuente: 'c', que: 'pedido', datos: { persona: 'c3', tipo: 'franco', desde: '2026-12-11', hasta: '2026-12-11', accion: 'rechazar' } })],
    ['Aprobó las vacaciones de Diego Rojas del 21 de diciembre al 24 de diciembre', 'No aprobó el franco de Lucía Paredes el viernes 11 de diciembre'], 'y queda en el registro');
}

/* --- Comunicados al equipo --- */
{
  const SC = L.sembrar();
  igual([L.comunicadosSinLeer(SC, 'c1').length, L.comunicadosSinLeer(SC, 'c7').map(x => x.id), L.faltanLeer(SC.comunicados[0])], [0, ['k1'], ['c7', 'c8']],
    'el comunicado de ejemplo: Marta y Lucía ya lo leyeron, faltan Hugo y Paula');
  igual(L.destinatarios(SC, 'centro', ''), ['c1', 'c3', 'c7', 'c8'], 'a una sede le llega a quien tiene una asignación vigente ahí');
  igual(L.destinatarios(SC, '', 'c2').length, 7, 'a todo el personal le llega a cada persona una sola vez, menos a quien lo manda');
  SC.asigs.find(a => a.id === 'a9').hasta = '2026-11-26';
  SC.colabs.find(c => c.id === 'c7').activa = false;
  igual(L.destinatarios(SC, 'centro', ''), ['c1', 'c3'], 'ni a quien está de baja ni a quien terminó su asignación');
  SC.colabs.find(c => c.id === 'c7').activa = true;
  SC.asigs.find(a => a.id === 'a9').hasta = null;
  igual([L.mandarComunicado(SC, null, { sede: '', texto: '  ' }), L.mandarComunicado(SC, null, { sede: '', texto: 'x'.repeat(501) }), L.mandarComunicado(SC, null, { sede: 'otra', texto: 'Hola' })],
    ['Escribí el comunicado.', 'El comunicado puede tener hasta 500 letras.', 'Elegí a quién va.'], 'revisa el comunicado antes de mandarlo');
  SC.sedes.push({ id: 'sur', nombre: 'Sede Sur' });
  igual(L.mandarComunicado(SC, null, { sede: 'sur', texto: 'Hola' }), 'Nadie tiene turnos en esa sede.', 'una sede sin personal no lo recibe');
  const diego = SC.colabs.find(c => c.id === 'c2');
  igual([L.mandarComunicado(SC, Object.assign({ rol: 'supervisor' }, diego), { sede: 'norte', texto: ' Mañana se corta el agua de 8 a 10. ' }), SC.comunicados[0].texto, SC.comunicados[0].destinos, SC.comunicados[0].quien, SC.comunicados[0].f],
    ['', 'Mañana se corta el agua de 8 a 10.', ['c6'], 'Diego Rojas', '2026-11-27'], 'quien lo manda no se lo manda a sí mismo');
  const k = SC.comunicados[0];
  igual([L.comunicadosSinLeer(SC, 'c6').length, L.leerComunicado(SC, 'c6', k.id), L.comunicadosSinLeer(SC, 'c6').length, L.leerComunicado(SC, 'c6', k.id), k.leidos],
    [1, '', 0, '', ['c6']], 'la persona lo confirma una vez y deja de verlo arriba de su día');
  igual(L.leerComunicado(SC, 'c1', k.id), 'Ese comunicado no es para vos.', 'nadie confirma uno que no le llegó');
  igual([L.retirarComunicado(SC, 'k1', { id: 'c2', rol: 'supervisor' }), L.retirarComunicado(SC, 'k1', { id: 'c9', rol: 'admin' }), L.comunicadosSinLeer(SC, 'c7').length, L.retirarComunicado(SC, 'k1')],
    ['Lo retira quien lo mandó o administración.', '', 0, 'Ese comunicado ya no está.'], 'lo retira quien lo mandó o administración, y deja de verse');
  igual([L.paraQuien(SC, k), L.paraQuien(SC, { sede: '' })], ['Sede Norte', 'todo el personal'], 'dice para quién fue');
  igual([L.textoCambio(SC, { fuente: 'c', que: 'comunicado', datos: { sede: 'norte', personas: 1, texto: 'Mañana se corta el agua de 8 a 10.' } }),
         L.textoCambio(SC, { fuente: 'c', que: 'comunicado', datos: { sede: null, personas: 8, texto: 'x'.repeat(80) } }).slice(0, 52) + L.textoCambio(SC, { fuente: 'c', que: 'comunicado', datos: { sede: null, personas: 8, texto: 'x'.repeat(80) } }).slice(-3),
         L.textoCambio(SC, { fuente: 'c', que: 'comunicado_retirar', datos: { sede: null, autor: 'c2', texto: 'Hola' } })],
    ['Mandó un comunicado a Sede Norte (una persona): «Mañana se corta el agua de 8 a 10.»', 'Mandó un comunicado a todo el personal (8 personas):x…»', 'Retiró el comunicado de Diego Rojas a todo el personal: «Hola»'], 'y queda en el registro');
}

/* --- Tablero del dueño, informe de cumplimiento y novedades para el estudio --- */
{
  const SEM = [1, 2, 3, 4, 5, 6, 7];
  const jor = (id, c, f, x) => Object.assign({ id: id, a: 'a-' + c, c: c, f: f, sede: 's1', ti: 480, tf: 720, entrada: null, salida: null, cerrada: true, justif: null, decl: null, rev: null, salidaVal: null }, x || {});
  const ST = { hoy: '2026-11-03', ahora: 600, P: { gracia: 5, rojo: 15, margen: 15, topeFijo: 8, topeHora: 10, recFeriado: 100, recNoLab: 0, advertencia: 2 }, ref: { hora: 0, fijo: 0 },
    sedes: [{ id: 's1', nombre: 'Sede Uno' }], colabs: [{ id: 'c1', nombre: 'Ana', apellido: 'Paz' }, { id: 'c2', nombre: 'Beto', apellido: 'Ríos' }],
    asigs: [{ id: 'a-c1', c: 'c1', sede: 's1', dias: SEM, ti: 480, tf: 720, modalidad: 'hora', valor: 1000, activa: true }, { id: 'a-c2', c: 'c2', sede: 's1', dias: [7], ti: 480, tf: 720, modalidad: 'hora', valor: 1000, activa: true }],
    franjas: [{ id: 'f1', sede: 's1', dias: SEM, ti: 480, tf: 720, dot: 1 }], licencias: [], feriados: [], bitacora: [], avisos: [], pedidos: [],
    novedades: [{ id: 'n1', c: 'c1', sede: 's1', tipo: 'insumos', crit: 'media', texto: 'Faltan bolsas.', f: '2026-11-02', m: 600, estado: 'abierta' }],
    jornadas: [jor('j1', 'c1', '2026-11-01', { entrada: 480, salida: 720 }), jor('j1b', 'c2', '2026-11-01', { entrada: 480, salida: 720 }),
               jor('j2', 'c1', '2026-11-02'), jor('j2b', 'c2', '2026-11-02', { entrada: 478, salida: 722 }),
               jor('j3', 'c1', '2026-11-03', { entrada: 485, cerrada: false })] };
  const C = L.cumplimientoSede(ST, 's1', '2026-11');
  igual([C.contratadas, C.cubiertas, C.dias[0].cubiertas, C.dias[1].cubiertas, C.dias[2].pedidas, C.dias[2].cubiertas, C.dias[3].cuenta],
    [600, 595, 240, 240, 120, 115, false], 'cobertura: lo que pide el contrato contra quién trabajó, hasta lo que pide, y el mes en curso hasta ahora');
  igual(C.ausencias.map(a => [a.f, a.pedidas, a.sinCubrir, a.como]), [['2026-11-02', 240, 0, 'Lo cubrió el resto del equipo.']], 'una falta que cubrió otra persona');
  ST.jornadas = ST.jornadas.filter(j => j.id !== 'j2b');
  igual(L.cumplimientoSede(ST, 's1', '2026-11').ausencias[0].como, 'Quedó sin cubrir: 4 h.', 'y una que quedó sin cubrir');
  igual([C.novedades.length, L.cumplimientoSede(ST, 's1', '2026-12').contratadas], [1, 0], 'con las novedades de la sede, y nada del mes que viene');
  igual([L.pedidasAhora(ST, 's1'), L.pedidasAhora(Object.assign({}, ST, { ahora: 780 }), 's1')], [1, 0], 'cuántas personas pide el contrato a esta hora');
  const T = L.tableroSedes(ST, '2026-11')[0];
  igual([T.trabajando, T.pedidas, T.faltas, T.turnos, T.contratadas, T.cubiertas], [1, 1, 1, 3, 600, 355], 'el tablero de cada sede: quién trabaja ahora, las faltas y la cobertura del mes');

  const SD = L.sembrar();
  igual(L.alertasTablero(SD).map(a => [a.nivel, a.ir, a.texto]), [
    ['obs', 'cronograma', 'Hoy el contrato pide más gente de la asignada en Sede Centro: 14:00 a 18:00 y 22:00 a 06:00.'],
    ['obs', 'supervisor', '3 turnos con tiempo de más o sin salida esperan que supervisión lo resuelva. Hasta entonces no suman horas.'],
    ['info', 'supervisor', 'Un pedido de días espera respuesta.'],
    ['falta', 'supervisor', 'Una novedad urgente sigue sin resolver.']], 'las alertas del tablero, cada una con adónde ir');
  const sinIng = L.sembrar();
  sinIng.ahora = 14 * 60 + 40;
  igual(L.alertasTablero(sinIng)[0], { nivel: 'falta', ir: 'supervisor', texto: 'Carla Sosa no llegó a su turno en Sede Parque.' }, 'arriba de todo, quién no llegó');
  const N = L.novedadesEstudio(SD, '2026-11'), marta = N.find(x => x.c.id === 'c1'), paula = N.find(x => x.c.id === 'c8');
  igual([N.length, marta.faltas, marta.licencia, marta.presentismo, marta.motivoPres, marta.anios, paula.presentismo],
    [8, ['2026-11-20'], 1, 'pierde', '1 falta sin justificar', 7, null], 'novedades para el estudio: una fila por persona, con faltas, ausencias en días y el presentismo');
  igual(N.find(x => x.c.id === 'c3').licencias.map(l => [l.tipo, l.dias]), [['vacaciones', 1]], 'las vacaciones que siguen el mes que viene cuentan solo los días de este mes');
}

/* --- Quién puede cubrir una falta (023) --- */
{
  const lun = [1, 2, 3, 4, 5], A = (id, c, sede, dias, ti, tf, modalidad, valor) => ({ id: id, c: c, sede: sede, dias: dias, ti: ti, tf: tf, modalidad: modalidad, valor: valor, activa: true, desde: null, hasta: null });
  const J = (id, a, c, sede, ti, tf, o) => Object.assign({ id: id, a: a, c: c, f: '2026-12-14', sede: sede, ti: ti, tf: tf, entrada: null, salida: null, cerrada: false, justif: null, rev: null, decl: null, salidaVal: null, conf: false }, o || {});
  const SR = {
    hoy: '2026-12-14', ahora: 860, sig: 100, P: { gracia: 5, rojo: 15, margen: 15, topeFijo: 8, topeHora: 10, traslado: 30 }, yo: { id: 's9' },
    sedes: [{ id: 's1', nombre: 'Sede Centro', lat: -32.8895, lon: -68.8458 }, { id: 's2', nombre: 'Sede Norte', lat: -32.8612, lon: -68.8352 }, { id: 's3', nombre: 'Sede Lejana', lat: -33.0, lon: -68.9 }],
    colabs: ['Ana', 'Luis', 'Eva', 'Juan', 'Rita', 'Pablo', 'Sol'].map((n, i) => ({ id: 'c' + (i + 1), nombre: n, apellido: 'Prueba', activa: true })),
    asigs: [A('a1', 'c1', 's1', lun, 840, 1320, 'fijo', 950000), A('a2', 'c2', 's1', lun, 360, 540, 'hora', 6000), A('a3', 'c3', 's2', [1, 2, 3, 4, 5, 6, 7], 600, 780, 'fijo', 900000),
            A('a4', 'c4', 's3', [1], 900, 1200, 'hora', 7000), A('a5', 'c5', 's2', lun, 480, 720, 'fijo', 900000), A('a7', 'c7', 's2', [1], 360, 720, 'hora', 6500)],
    jornadas: [J('j1', 'a1', 'c1', 's1', 840, 1320), J('j2', 'a2', 'c2', 's1', 360, 540, { entrada: 358, salida: 542, cerrada: true }), J('j3', 'a3', 'c3', 's2', 600, 780, { entrada: 601 }),
               J('j4', 'a4', 'c4', 's3', 900, 1200), J('j7', 'a7', 'c7', 's2', 360, 720, { entrada: 362, salida: 725, cerrada: true })],
    licencias: [{ id: 'l1', c: 'c5', tipo: 'vacaciones', desde: '2026-12-10', hasta: '2026-12-20' }], feriados: [], reemplazos: []
  };
  const j1 = SR.jornadas[0];
  igual(L.ventanaReemplazo(SR, j1), { ti: 915, tf: 1320 }, 'un turno que empezó sin entrada se cubre desde dentro de 45 minutos, al cuarto de hora');
  igual([L.ventanaReemplazo(Object.assign({}, SR, { ahora: 600 }), j1), L.ventanaReemplazo(Object.assign({}, SR, { ahora: 1300 }), j1),
         L.ventanaReemplazo(SR, Object.assign({}, j1, { cerrada: true })), L.ventanaReemplazo(SR, Object.assign({}, j1, { cerrada: true, justif: 'vacaciones' }))],
    [{ ti: 840, tf: 1320 }, null, null, { ti: 915, tf: 1320 }], 'sin empezar, su horario; si queda menos de media hora o ya es una inasistencia, no; una ausencia de hoy, sí');
  const cands = L.candidatosReemplazo(SR, j1, 915, 1320);
  igual(cands.map(x => [x.c.id, x.conoce, x.pasaTope, x.minutos]), [['c2', true, false, 587], ['c3', false, true, 585], ['c7', false, true, 770]],
    'libres en ese horario: primero quien conoce la sede, después quien no pasa su tope y quien está más cerca');
  igual([L.motivoReemplazo(SR, cands[0], j1), /^Hoy trabajó en Sede Norte hasta las 13:00, a 3,\d km\. Con este turno suma 9 h 45 min hoy: pasa su tope de 8 h\.$/.test(L.motivoReemplazo(SR, cands[1], j1))],
    ['Hoy trabajó en esta sede hasta las 09:02.', true], 'y por qué aparece cada uno');
  igual(L.candidatosReemplazo(SR, j1, 1230, 1320).map(x => x.c.id), ['c2', 'c3', 'c7', 'c4'], 'quien termina otro turno a tiempo para llegar a otra sede, también, más abajo por la distancia');
  igual(L.candidatosReemplazo(SR, j1, 1215, 1320).filter(x => x.c.id === 'c4').length, 0, 'contando el traslado entre sedes');
  igual(L.candidatosReemplazo(SR, j1, 1230, 1320).filter(x => x.c.id === 'c5' || x.c.id === 'c6').length, 0, 'y nunca quien tiene una ausencia o no tiene asignaciones');
  igual(L.turnosAlrededor(Object.assign({}, SR, { jornadas: [J('jx', 'a3', 'c3', 's2', 600, 780, { cerrada: true })] }), 'c3', '2026-12-14').map(x => x.ti), [-840, 2040],
    'una inasistencia no ocupa a la persona: cuentan sus turnos de ayer y de mañana');
  igual([L.errorHorarioReemplazo(SR, j1, 915, NaN), L.errorHorarioReemplazo(SR, j1, 2220, 1320), L.errorHorarioReemplazo(SR, j1, 1200, 1000), L.errorHorarioReemplazo(SR, j1, 915, 1320)],
    ['Revisá el horario.', 'El horario tiene que estar dentro del turno, de 14:00 a 22:00.', 'Revisá el horario: la hora de fin va después de la de inicio.', ''], 'el horario se revisa antes de mandarlo, con un motivo claro');
  igual([L.ofrecerReemplazo(SR, 'j1', 'c2', 840, 1320), L.ofrecerReemplazo(SR, 'j1', 'c2', 900, 1400), L.ofrecerReemplazo(SR, 'j1', 'c2', 915, 930), L.ofrecerReemplazo(SR, 'j1', 'c4', 915, 1320)],
    ['Elegí una hora de inicio que todavía no pasó.', 'El horario tiene que estar dentro del turno, de 14:00 a 22:00.', 'El reemplazo tiene que ser de media hora o más.', 'Esa persona no está libre en ese horario.'],
    'el horario va dentro del turno, desde ahora, de media hora o más, y a alguien libre');
  igual([L.ofrecerReemplazo(SR, 'j1', 'c2', 915, 1320), L.ofrecerReemplazo(SR, 'j1', 'c3', 915, 1320), L.ofrecerReemplazo(SR, 'j1', 'c7', 915, 1320), L.ofrecerReemplazo(SR, 'j1', 'c2', 915, 1320)],
    ['', '', '', 'Ya se lo ofreciste: espera su respuesta.'], 'se le ofrece a varias personas a la vez, una sola vez a cada una');
  const [r2, r3, r7] = SR.reemplazos;
  igual([L.responderReemplazo(SR, r3.id, false), r3.estado], ['', 'rechazado'], 'quien no puede, lo dice');
  igual(L.valorReemplazo(SR, SR.asigs[0], '2026-12-14'), 5163, 'la hora de un turno fijo: el monto del mes repartido en las horas de su horario (23 días de 8 h en diciembre)');
  igual(L.responderReemplazo(SR, r2.id, true), '', 'la primera que acepta, se lo queda');
  const nueva = SR.asigs[SR.asigs.length - 1], jn = SR.jornadas[SR.jornadas.length - 1];
  igual([nueva.c, nueva.sede, nueva.dias, nueva.ti, nueva.tf, nueva.modalidad, nueva.valor, nueva.desde, nueva.hasta, nueva.reemplaza, jn.a, jn.c, jn.f],
    ['c2', 's1', [1], 915, 1320, 'hora', 5163, '2026-12-14', '2026-12-14', 'j1', nueva.id, 'c2', '2026-12-14'], 'queda como una asignación de un día, por hora, con su turno de hoy');
  igual([r7.estado, L.responderReemplazo(SR, r7.id, true), L.estadoReemplazo(SR, r2), L.cubiertoPor(SR, 'j1').c], ['cubierto', 'Ya lo cubrió otra persona. Gracias igual.', 'aceptado', 'c2'],
    'las otras propuestas se cierran');
  igual(L.ofrecerReemplazo(SR, 'j1', 'c3', 915, 1320), 'Ese turno ya lo cubre Luis Prueba.', 'y no se ofrece más');
  igual(L.validarAsig(SR, Object.assign({}, nueva, { valor: 6000 }), nueva.id), '', 'la asignación del reemplazo se puede cambiar aunque la persona ya trabaje en esa sede');
  igual([L.retirarReemplazo(SR, r2.id), r2.estado, nueva.activa, SR.jornadas.indexOf(jn)], ['', 'cancelado', false, -1], 'un reemplazo que no empezó se puede cancelar');
  SR.reemplazos.push({ id: 'rx', j: 'j1', c: 'c3', f: '2026-12-14', ti: 855, tf: 1320, estado: 'pendiente' });
  igual([L.estadoReemplazo(SR, SR.reemplazos[3]), L.responderReemplazo(SR, 'rx', true)], ['vencido', 'Esa propuesta ya venció.'], 'una propuesta sin respuesta vence a la hora en que empieza');
  // El turno de noche: pasada la medianoche, el reemplazo va en el día siguiente y su turno se arma ese día.
  const SN = Object.assign({}, SR, { ahora: 1430, reemplazos: [], asigs: SR.asigs.concat([A('a8', 'c6', 's1', lun, 1320, 1800, 'hora', 8000)]),
    jornadas: SR.jornadas.concat([J('j8', 'a8', 'c6', 's1', 1320, 1800)]) });
  const j8 = SN.jornadas[SN.jornadas.length - 1], nJ = SN.jornadas.length;
  igual([L.ventanaReemplazo(SN, j8), L.ofrecerReemplazo(SN, 'j8', 'c2', 1500, 1800), L.responderReemplazo(SN, SN.reemplazos[0].id, true)], [{ ti: 1485, tf: 1800 }, '', ''],
    'el turno de noche se cubre pasada la medianoche');
  const an = SN.asigs[SN.asigs.length - 1];
  igual([an.desde, an.dias, an.ti, an.tf, an.valor, SN.jornadas.length === nJ], ['2026-12-15', [2], 60, 360, 8000, true], 'queda en el día siguiente, y su turno lo arma ese día');
  igual(L.ventanaReemplazo(Object.assign({}, SN, { hoy: '2026-12-15', ahora: 30 }), Object.assign({}, j8, { cerrada: true, justif: 'vacaciones' })), { ti: 1515, tf: 1800 },
    'la ausencia del turno de anoche también se cubre');
}

/* --- Legajo: CUIL, contacto de emergencia, talles y documentos con vencimiento (022) --- */
{
  igual([L.errorCuil(''), L.errorCuil('20-12345678-6'), L.errorCuil('27 25.123.456-7'.replace('7', '7')), L.errorCuil('20123456789')],
    ['', '', L.errorCuil('27-25123456-7'), 'Revisá el CUIL: el último número no coincide con los demás.'], 'el CUIL se revisa con su dígito verificador, con guiones, puntos o espacios');
  igual([L.errorCuil('2012345678'), L.errorCuil('30123456781'), L.errorCuil('20-1234567A-6')],
    ['El CUIL tiene 11 números.', 'Revisá el CUIL: el de una persona empieza con 20, 23, 24, 25, 26 o 27.', 'El CUIL tiene 11 números.'], 'y su forma');
  igual([L.cuilConDni('20123456786', '12345678'), L.cuilConDni('20-12345678-6', '87654321'), L.cuilConDni('27045678904', '4567890'), L.cuilTexto('20123456786')],
    [true, false, true, '20-12345678-6'], 'el CUIL lleva el DNI adentro, con un cero adelante si tiene siete números');
  const em = (n, t, v) => ({ nombre: n, telefono: t, vinculo: v });
  igual(L.revisarLegajo({ cuil: '20-12345678-6', emergencia: em('Ana Pérez', '261 555-1234', 'madre'), talles: { superior: 'M', inferior: '42', calzado: '38' } }, '12345678'),
    { error: '', aviso: '' }, 'un legajo completo y correcto');
  igual(L.revisarLegajo({ cuil: '20-12345678-6', emergencia: em('', '', '') }, '11111111').aviso, 'Ojo: el CUIL no tiene adentro el DNI 11111111. Revisá que sea el de esta persona.',
    'un CUIL que no lleva el DNI avisa, pero no frena');
  igual([L.revisarLegajo({ emergencia: em('Ana', '', '') }).error, L.revisarLegajo({ emergencia: em('', '2615551234', '') }).error,
         L.revisarLegajo({ emergencia: em('Ana', '555', '') }).error, L.revisarLegajo({ talles: { calzado: 'treinta y ocho' } }).error, L.revisarLegajo({}).error],
    ['Completá el nombre y el teléfono del contacto de emergencia.', 'Completá el nombre y el teléfono del contacto de emergencia.',
     'Revisá el teléfono de emergencia: solo números, con la característica.', 'Cada talle va corto: por ejemplo, M, 42 o 38.', ''],
    'el contacto de emergencia va con nombre y teléfono, y los talles cortos; la persona sin CUIL no lo cambia');
  igual([L.revisarDocumento({ tipo: ' ', vence: '2027-01-10' }), L.revisarDocumento({ tipo: 'DNI' }), L.revisarDocumento({ tipo: 'DNI', noVence: true }),
         L.revisarDocumento({ tipo: 'Certificado de antecedentes', vence: '2027-01-10', nota: 'x'.repeat(141) })],
    ['Escribí qué documento es.', 'Poné la fecha de vencimiento, o marcá que no vence.', '', 'La nota va corta: hasta 140 letras.'], 'un documento lleva qué es y cuándo vence, o que no vence');
  const hoy = '2026-12-14', doc = v => ({ vence: v });
  igual(['2026-12-13', '2026-12-14', '2027-01-13', '2027-01-14', null].map(v => L.estadoDocumento(doc(v), hoy)),
    ['vencido', 'por-vencer', 'por-vencer', 'vigente', 'sin-vencimiento'], 'vence en los próximos 30 días, el día que vence incluido');
  igual(['2026-12-13', '2026-12-14', '2027-01-13', '2027-01-14', null].map(v => L.textoVence(doc(v), hoy)),
    ['Venció el 13/12/2026', 'Vence hoy', 'Vence el 13/01/2027', 'Vigente hasta el 14/01/2027', 'Sin vencimiento'], 'y cómo se lee');
  const SL = { hoy: hoy, colabs: [{ id: 'c1', nombre: 'Ana', apellido: 'Pérez', activa: true }, { id: 'c2', nombre: 'Luis', apellido: 'Gómez', activa: true }, { id: 'c3', nombre: 'Eva', apellido: 'Ríos', activa: false }],
    documentos: [{ id: 'd1', c: 'c1', tipo: 'Certificado de antecedentes', vence: '2027-01-10' }, { id: 'd2', c: 'c2', tipo: 'Carnet de conducir', vence: '2027-06-01' },
                 { id: 'd3', c: 'c3', tipo: 'DNI', vence: '2026-12-01' }, { id: 'd4', c: 'c2', tipo: 'DNI', vence: null }] };
  igual(L.documentosAlerta(SL).map(x => x.id), ['d1'], 'solo lo vencido o por vencer de las personas activas');
  SL.sedes = []; SL.jornadas = []; SL.marcas = []; SL.novedades = []; SL.pedidos = []; SL.asigs = []; SL.franjas = []; SL.licencias = []; SL.feriados = []; SL.P = { gracia: 5, rojo: 15, margen: 15, advertencia: 2 }; SL.ahora = 600;
  const alerta = () => L.alertasTablero(SL).filter(a => a.ir === 'personas').map(a => [a.nivel, a.texto]);
  igual(alerta(), [['obs', 'Vence el documento «Certificado de antecedentes» de Ana Pérez el 10/01/2027.']], 'el tablero avisa el documento por vencer, con adónde ir');
  SL.documentos[1].vence = '2026-12-10';
  igual(alerta(), [['falta', 'Un documento venció y otro vence en los próximos 30 días: están en el legajo de cada persona.']], 'y lo vencido, en rojo');
}

/* --- Pantallas de sede que no se conectan --- */
{
  const base = { hoy: '2026-11-27', ahora: 600, jornadas: [{ id: 'j1', sede: 's1', f: '2026-11-27', ti: 480, tf: 840 }],
    sedes: [{ id: 's1', nombre: 'Centro', verificacion: 'pantalla', activa: true, pantallas: [{ id: 't1', nombre: 'Recepción', hace: 45 }] },
            { id: 's2', nombre: 'Parque', verificacion: 'pantalla', activa: true, pantallas: [{ id: 't2', nombre: 'Hall', hace: 45 }, { id: 't3', nombre: 'Nueva', hace: null }] }] };
  igual(L.pantallasSinSenal(base).map(x => [x.sede.id, x.pantalla.id, x.conTurno]), [['s1', 't1', true]], 'avisa la pantalla que no se conecta hace más de 30 minutos si hay un turno de esa sede ahora');
  igual(L.pantallasSinSenal(Object.assign({}, base, { ahora: 400 })).length, 0, 'un turno que empieza en más de una hora todavía no la necesita');
  igual(L.pantallasSinSenal(Object.assign({}, base, { ahora: 425 })).length, 1, 'uno que empieza en la próxima hora, sí');
  base.sedes[1].pantallas[0].hace = 1500;
  igual(L.pantallasSinSenal(base).map(x => x.pantalla.id), ['t1', 't2'], 'más de un día sin conectarse se avisa siempre');
  base.sedes[1].activa = false;
  igual(L.pantallasSinSenal(base).map(x => x.pantalla.id), ['t1'], 'una sede de baja no avisa');
}

/* --- Piezas de la versión real que no necesitan navegador (src/real.js) --- */
const real = donde => {
  const c = vm.createContext({ console, CONFIG: { url: 'https://datos.ejemplo.com.ar', clave: 'sb_publishable_ejemplo', qr: 'qr.js' }, location: Object.assign({ origin: 'https://app.ejemplo.com.ar', pathname: '/', hash: '', search: '' }, donde) });
  vm.runInContext(codigo + '\n' + fs.readFileSync(path.join(__dirname, '..', 'src', 'real.js'), 'utf8') + '\nthis.__real = { API, leerUbicacion, leerCodigoQR, cambiosAdmin, distanciaTexto, evidenciaTexto, respaldoCorto, enlaceQR, clonar, esDireccionPantalla, enlaceVinculo, CLAVES_SUELDOS, permisosPersona };', c);
  return c.__real;
};
const R = real({ hostname: 'app.ejemplo.com.ar' });
igual([R.API.url, real({ hostname: 'localhost', origin: 'http://localhost:8765' }).API.url], ['https://datos.ejemplo.com.ar', 'http://localhost:8765'], 'publicada, la aplicación habla con su servidor de datos; en la computadora de desarrollo, con el servidor de pruebas');
igual([R.leerUbicacion('-32.8895, -68.8458'), R.leerUbicacion(' -32.8895   -68.8458 '), R.leerUbicacion('-32.8895;-68.8458'), R.leerUbicacion('')],
  [{ lat: '-32.8895', lon: '-68.8458' }, { lat: '-32.8895', lon: '-68.8458' }, { lat: '-32.8895', lon: '-68.8458' }, { lat: '', lon: '' }], 'lee coordenadas escritas a mano, y acepta que falten');
igual([R.leerUbicacion('https://www.google.com/maps/place/X/@-32.8911,-68.8869,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d-32.8908!4d-68.8872'), R.leerUbicacion('https://www.google.com/maps/@-32.8911,-68.8869,17z'), R.leerUbicacion('https://maps.google.com/?q=-32.8895,-68.8458'), R.leerUbicacion('https://www.google.com/maps/search/?api=1&query=-32.8895%2C-68.8458')],
  [{ lat: '-32.8908', lon: '-68.8872' }, { lat: '-32.8911', lon: '-68.8869' }, { lat: '-32.8895', lon: '-68.8458' }, { lat: '-32.8895', lon: '-68.8458' }], 'lee enlaces de Google Maps: prefiere el punto del lugar al centro del mapa');
igual([R.leerUbicacion('frente a la plaza'), R.leerUbicacion('95, 10'), R.leerUbicacion('-32.8895'), R.leerUbicacion('Av. San Martín 1100, Mendoza')], [null, null, null, null], 'y rechaza lo que no es una ubicación');
igual([R.leerUbicacion('https://share.google/sJIzX73O8LNmVxDjO'), R.leerUbicacion('https://maps.app.goo.gl/AbCdEf123456'), R.leerUbicacion('https://www.google.com/maps/place/Plaza+Independencia')], [null, null, null], 'los enlaces cortos de Compartir no traen la ubicación adentro: no hay nada que leer');
igual([R.leerUbicacion('(-32.8895, -68.8458)'), R.leerUbicacion('-32,8895, -68,8458'), R.leerUbicacion('-32,8895 -68,8458'), R.leerUbicacion('-32,8895;-68,8458')],
  [{ lat: '-32.8895', lon: '-68.8458' }, { lat: '-32.8895', lon: '-68.8458' }, { lat: '-32.8895', lon: '-68.8458' }, { lat: '-32.8895', lon: '-68.8458' }], 'acepta paréntesis y coma decimal');
/* Casos públicos: la oficina de Google en Zúrich es 47°21'56.0"N 8°31'29.3"E y su código plus, 8FVC9G8F+6W; la fuente Merlion de
   Singapur está en 1.286785, 103.854503 y es 6PH57VP3+PR6; la sede de Google es 849VCWC8+R9, o CWC8+R9 Mountain View. */
const cerca = (u, lat, lon, tol) => !!u && Math.abs(Number(u.lat) - lat) <= tol && Math.abs(Number(u.lon) - lon) <= tol;
igual([cerca(R.leerUbicacion('47°21\'56.0"N 8°31\'29.3"E'), 47.365556, 8.524806, 0.000002), R.leerUbicacion('32°53\'22.2"S 68°50\'44.9"W'), R.leerUbicacion('68°50\'44.9"O 32°53\'22.2"S')],
  [true, { lat: '-32.8895', lon: '-68.845806' }, { lat: '-32.8895', lon: '-68.845806' }], 'lee grados, minutos y segundos, con sur y oeste en negativo y en cualquier orden');
igual([cerca(R.leerUbicacion('8FVC9G8F+6W'), 47.365556, 8.524806, 0.00013), cerca(R.leerUbicacion('6PH57VP3+PR6'), 1.286785, 103.854503, 0.00003), cerca(R.leerUbicacion('849vcwc8+r9'), 37.4220, -122.0841, 0.0002)],
  [true, true, true], 'lee el código plus completo de un lugar');
igual([R.leerUbicacion('7VP3+PR6 Singapore', { lat: 1.35, lon: 103.82 }), R.leerUbicacion('CWC8+R9 Mountain View, California', { lat: 37.39, lon: -122.08 }), R.leerUbicacion('9G8F+6W Zurich', { lat: 47.41, lon: 8.47 })],
  [R.leerUbicacion('6PH57VP3+PR6'), R.leerUbicacion('849VCWC8+R9'), R.leerUbicacion('8FVC9G8F+6W')], 'y el acortado, completándolo con un lugar cercano');
const enMendoza = R.leerUbicacion('4563+XX Mendoza');
igual([Math.abs(Number(enMendoza.lat) + 32.8895) < 0.5 && Math.abs(Number(enMendoza.lon) + 68.8458) < 0.5, R.leerUbicacion('8FVC9G8F+'), R.leerUbicacion('ABCD+12'), R.leerUbicacion('9G8+6W')], [true, null, null, null], 'sin otra referencia, un código acortado se busca cerca de Mendoza; uno mal escrito no se lee');
igual([R.leerCodigoQR('https://app.ejemplo.com.ar/#q=12.123456'), R.leerCodigoQR('#q=3.a1b2c3d4e5f6a7b8c9'), R.leerCodigoQR('https://app.ejemplo.com.ar/#colaborador'), R.leerCodigoQR('https://otra.com/?q=hola')],
  [{ sede: '12', codigo: '123456' }, { sede: '3', codigo: 'a1b2c3d4e5f6a7b8c9' }, null, null], 'del QR de una sede saca la sede y el código');
igual(R.leerCodigoQR(R.enlaceQR('7', '654321')), { sede: '7', codigo: '654321' }, 'y lee lo mismo que escribe la pantalla de la sede');
igual([R.distanciaTexto(42.4), R.distanciaTexto(999), R.distanciaTexto(1000), R.distanciaTexto(6699)], ['42 m', '999 m', '1 km', '6,7 km'], 'distancias en metros o en kilómetros');
igual([R.evidenciaTexto({ g: 'ok', d: 12, t: 'registrado' }), R.evidenciaTexto({ g: 'lejos', d: 6699, t: 'otro' }), R.evidenciaTexto({ g: 'sin_dato', t: 'compartido' }), R.evidenciaTexto(null), R.respaldoCorto({ g: 'sin_dato' }), R.respaldoCorto({ g: 'ok' })],
  [', ubicación a 12 m de la sede', ', ubicación a 6,7 km de la sede, fuera del radio, otro teléfono', ', sin ubicación, teléfono de otra persona', '', ', sin ubicación', ''], 'respaldo de una marca, en palabras');
const A0 = L.sembrar();
A0.avisos = [{ id: '9', f: A0.hoy, m: 600, texto: 'viejo' }];
igual(R.cambiosAdmin(A0, R.clonar(A0)), {}, 'sin cambios, no hay nada que mandar al servidor');
const B0 = R.clonar(A0);
L.editarAsig(B0, 'a2', 'tf', '14:00');
igual(L.agregarAsig(B0, { colab: 'c8', sede: 'norte', dias: [6], ti: '15:00', tf: '18:00', modalidad: 'hora', valor: '7000' }), '', 'una asignación nueva sobre la copia');
L.editarFranja(B0, 'f3', 'dot', '3');
L.quitarFranja(B0, 'f5');
L.agregarFranja(B0, { sede: 'norte', dias: [6], ti: '08:00', tf: '12:00', dot: '1' });
L.agregarLicencia(B0, { colab: 'c2', tipo: 'franco', desde: '2026-12-10', hasta: '2026-12-10' });
L.quitarLicencia(B0, 'l3');
L.agregarFeriado(B0, { f: '2026-12-24', nombre: 'Asueto', tipo: 'no_laborable' });
L.editarFeriado(B0, '2026-12-08', 'no_laborable');
L.quitarFeriado(B0, '2026-12-25');
L.ponerParam(B0, 'topeFijo', '6');
const dif = R.cambiosAdmin(A0, B0);
igual([dif.asigs.map(a => [/^[0-9]/.test(a.id) || a.id === 'a2' ? a.id : 'nueva', a.c, a.tf]), dif.franjas.map(x => [x.id === 'f3' ? 'f3' : 'nueva', x.dot]), dif.franjasQuitar, dif.licencias.map(l => [l.c, l.tipo]), dif.licenciasQuitar],
  [[['a2', 'c2', 840], ['nueva', 'c8', 1080]], [['f3', 3], ['nueva', 1]], ['f5'], [['c2', 'franco']], ['l3']], 'a administración le manda solo lo que cambió: asignaciones, franjas y ausencias');
igual([dif.feriados.map(x => x.f + ' ' + x.tipo), dif.feriadosQuitar, dif.P.topeFijo, dif.avisos.length, /cambió el tope diario/.test(dif.avisos[0])],
  [['2026-12-08 no_laborable', '2026-12-24 no_laborable'], ['2026-12-25'], 6, 1, true], 'y feriados, reglas y el aviso nuevo para supervisión, sin repetir los que ya estaban');
igual([Object.keys(dif).filter(k => R.CLAVES_SUELDOS.indexOf(k) >= 0), 'advertencia' in dif.P], [[], false], 'sin cambios de sueldos, todo va a admin_aplicar');
const C0 = R.clonar(A0);
L.ponerParam(C0, 'advertencia', '3');
L.ponerSueldo(C0, 'presMonto', '50000');
L.agregarCategoria(C0, { codigo: 'S1', nombre: 'Servicios', basico: '900000' });
L.editarCategoria(C0, 'cat-l2', 'basico', '1000000');
L.quitarCategoria(C0, 'cat-l3');
L.ponerIngreso(C0, 'c3', '2024-02-01');
const difS = R.cambiosAdmin(A0, C0);
igual([Object.keys(difS).sort(), difS.reglas, difS.sueldos.presMonto, difS.categorias.map(k => [k.id === 'cat-l2' ? k.id : 'nueva', k.codigo, k.basico]), difS.categoriasQuitar, difS.personasSueldo],
  [['categorias', 'categoriasQuitar', 'personasSueldo', 'reglas', 'sueldos'], { advertencia: 3 }, 50000, [['cat-l2', 'L2', 1000000], ['nueva', 'S1', 900000]], ['cat-l3'], [{ id: 'c2', cat: null, ingreso: '2016-08-01' }, { id: 'c3', cat: 'cat-l1', ingreso: '2024-02-01' }]],
  'los cambios de sueldos y de la regla de la advertencia van aparte, para admin_sueldos: quien tenía la categoría quitada queda sin categoría');
igual([R.esDireccionPantalla('#pantalla'), R.esDireccionPantalla('pantalla=12345678'), R.esDireccionPantalla('#pantalla=123'), R.esDireccionPantalla('#colaborador'), R.enlaceVinculo('12345678')],
  [true, true, false, false, 'https://app.ejemplo.com.ar/#pantalla=12345678'], 'la pantalla de la sede se abre con su dirección, también con el código de vinculación del QR');
{
  const todo = { editar: true, rol: true, baja: true, clave: true, telefono: true };
  const yoSuper = { id: '1', rol: 'admin', superadmin: true }, yoOtro = { id: '4', rol: 'admin' };
  const superadmin = { id: '1', rol: 'admin', superadmin: true }, otraAdmin = { id: '4', rol: 'admin', superadmin: false }, colab = { id: '7', rol: 'colaborador' };
  igual(R.permisosPersona(yoOtro, superadmin), { editar: false, rol: false, baja: false, clave: false, telefono: false },
    'otra cuenta de administración no puede editar, dar de baja, cambiar el rol, restablecer la clave ni tocar el teléfono del superadministrador');
  igual(R.permisosPersona(yoSuper, superadmin), { editar: true, rol: false, baja: false, clave: false, telefono: true },
    'el superadministrador corrige sus datos, pero no se da de baja ni se cambia el rol, y su clave la cambia desde Configuración');
  igual([R.permisosPersona(yoSuper, otraAdmin), R.permisosPersona(yoOtro, colab)], [todo, todo], 'con el resto de las personas, administración puede todo');
  igual(R.permisosPersona(yoOtro, otraAdmin), { editar: true, rol: true, baja: false, clave: false, telefono: true }, 'nadie se da de baja ni restablece su propia clave desde Personas');
}

/* --- La planilla de Excel que se arma en el navegador (src/planilla.js) --- */
const { leerPlanilla } = require('./planilla-leer.js');
const ctxP = vm.createContext({ console, TextEncoder, TextDecoder, Blob, Response, DecompressionStream });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'planilla.js'), 'utf8') + '\nthis.__p = { xlsx, columna, serieFecha, crc32, leerFilas, leerCsv };', ctxP);
const PX = ctxP.__p;
igual([PX.columna(0), PX.columna(25), PX.columna(26), PX.columna(701), PX.columna(702)], ['A', 'Z', 'AA', 'ZZ', 'AAA'], 'letras de las columnas');
igual([PX.serieFecha('1900-03-01'), PX.serieFecha('2026-11-27')], [61, 46353], 'las fechas, como las cuenta Excel');
igual(PX.crc32(new TextEncoder().encode('123456789')), 0xCBF43926, 'suma de control de los archivos del zip');
const bytesP = PX.xlsx([
  { nombre: 'Uno: dos/tres', anchos: [20, 10], fijas: 1, filtro: 2, filas: [
    [{ v: 'Quién', e: 'titulo' }, { v: 'Importe', e: 'titulo' }, { v: 'Fecha', e: 'titulo' }, { v: 'Hora', e: 'titulo' }, { v: 'Con ajuste', e: 'titulo' }],
    ['Pérez & <Hijos>', { v: 1234.5, e: 'dec' }, { v: '2026-11-27', e: 'fecha' }, { v: 1803, e: 'hora' }, { v: 1234.5, e: 'dec', f: 'B2+0' }],
    [{ v: 'Total', e: 'total' }, { v: 1234.5, e: 'totalDec', f: 'SUM(B2:B2)' }, null, '', { v: null, e: 'ajuste' }, 0]] },
  { nombre: 'Notas', filas: [['  con espacios  '], [], ['Pérez & <Hijos>']] }
], { a: 2026, m: 11, d: 27, h: 14, mi: 5 });
const pl = leerPlanilla(Buffer.from(bytesP)), h1 = pl.hojas['Uno  dos tres'], crudo = Buffer.from(bytesP).toString('utf8');
igual(pl.archivos, ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml'],
  'el archivo es un zip sano con las partes de una planilla, y el nombre de la hoja sale sin los signos que Excel no admite');
igual([h1.celdas.A2, h1.celdas.B2, h1.celdas.C2, h1.celdas.D2, h1.celdas.E2, h1.formulas.E2, h1.formulas.B3, h1.celdas.F3, 'C3' in h1.celdas, 'D3' in h1.celdas],
  ['Pérez & <Hijos>', 1234.5, 46353, 363 / 1440, 1234.5, 'B2+0', 'SUM(B2:B2)', 0, false, false], 'textos, números, fechas, horas y fórmulas con su valor ya calculado');
igual([crudo.split('Pérez &amp; &lt;Hijos&gt;').length - 1, /<t xml:space="preserve">  con espacios  <\/t>/.test(crudo), /uniqueCount="8"/.test(crudo)], [1, true, true], 'cada texto se guarda una sola vez, sin romper el archivo con signos ni perder espacios');
igual([/<pane ySplit="1" topLeftCell="A2"/.test(h1.xml), /<autoFilter ref="A1:F2"\/>/.test(h1.xml), /<col min="2" max="2" width="10" customWidth="1"\/>/.test(h1.xml)], [true, true, true], 'títulos fijos, filtros y anchos de columna');

/* --- La función del servidor que convierte el enlace de Compartir de Google Maps en coordenadas --- */
const pedidosAGoogle = [];
let respuestas = {};
const ctxF = vm.createContext({
  console, URL, Request, Response, AbortController, setTimeout, clearTimeout,
  Deno: { serve(f) { ctxF.atender = f; }, env: { get: k => (k === 'SUPABASE_URL' ? 'https://datos.ejemplo.com.ar' : undefined) } },
  fetch: async (u, o) => {
    /* El servicio de ingreso: reconoce una sola sesión. */
    if (u === 'https://datos.ejemplo.com.ar/auth/v1/user') return new Response('{}', { status: o.headers.Authorization === 'Bearer sesion.de.prueba' && o.headers.apikey === 'sb_publishable_ejemplo' ? 200 : 401 });
    pedidosAGoogle.push(u + ' ' + o.redirect);
    const r = respuestas[u];
    if (!r) throw new Error('sin red');
    return new Response(r.cuerpo || null, { status: r.estado, headers: r.destino ? { location: r.destino } : {} });
  }
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'supabase', 'functions', 'ubicacion', 'index.ts'), 'utf8'), ctxF);
const pedirUbicacion = async (enlace, metodo, cabeceras) => {
  const cab = cabeceras || { Authorization: 'Bearer sesion.de.prueba', apikey: 'sb_publishable_ejemplo' };
  const r = await ctxF.atender(new Request('https://servidor.ejemplo/functions/v1/ubicacion', metodo === 'OPTIONS' ? { method: 'OPTIONS' } : { method: metodo || 'POST', headers: cab, body: metodo === 'GET' ? undefined : JSON.stringify({ enlace: enlace }) }));
  return [r.status, metodo !== 'OPTIONS' && metodo !== 'GET' ? await r.json() : null, r.headers.get('access-control-allow-origin')];
};
/* Lo que contestó Google de verdad para un enlace compartido desde Google Maps: el punto del lugar va en !3d y !4d; lo que sigue a la arroba es el centro del mapa. */
const DESTINO = 'https://www.google.com/maps/place/Cl%C3%ADnica+del+Pilar+Dalvian/@-32.874068,-68.8877066,17z/data=!4m6!3m5!1s0x967e091d0358d1cb:0xebb220873f616fc8!8m2!3d-32.8740725!4d-68.8851317!16s%2Fg%2F11nvmqxqvn?entry=tts&g_ep=EgoyMDI2MTEyMy4wIOC7DCoASAFQAw%3D%3D';
(async () => {
  respuestas = {
    'https://maps.app.goo.gl/o9TK4y9btVsLxUmq8': { estado: 302, destino: DESTINO },
    'https://maps.app.goo.gl/SoloMapa?g_st=ic': { estado: 302, destino: 'https://www.google.com/maps/@-32.8911,-68.8869,17z?entry=tts' },
    'https://maps.app.goo.gl/Buscado': { estado: 301, destino: 'https://www.google.com/maps/search/-32.889500,+-68.845800?entry=tts' },
    'https://maps.app.goo.gl/SinPunto': { estado: 302, destino: 'https://www.google.com/maps/place/Un+lugar/data=!4m2!3m1!1s0x0:0x1?entry=gps' },
    'https://maps.app.goo.gl/Borrado': { estado: 404 },
    'https://maps.app.goo.gl/Pagina': { estado: 200, cuerpo: '<html>!3d-1.5!4d-2.5</html>' },
    'https://maps.app.goo.gl/AOtroSitio': { estado: 302, destino: 'https://otro-sitio.com.ar/maps/@-32.1,-68.1,17z' },
    'https://goo.gl/maps/Viejo': { estado: 302, destino: 'https://maps.app.goo.gl/o9TK4y9btVsLxUmq8' }
  };
  igual(await pedirUbicacion('https://maps.app.goo.gl/o9TK4y9btVsLxUmq8'), [200, { ok: true, lat: -32.8740725, lon: -68.8851317, exacto: true }, '*'], 'del enlace de Compartir saca el punto del lugar, no el centro del mapa');
  igual((await pedirUbicacion('maps.app.goo.gl/o9TK4y9btVsLxUmq8'))[1], { ok: true, lat: -32.8740725, lon: -68.8851317, exacto: true }, 'aunque llegue sin https adelante');
  igual((await pedirUbicacion('https://goo.gl/maps/Viejo'))[1], { ok: true, lat: -32.8740725, lon: -68.8851317, exacto: true }, 'y también el formato viejo, que pasa por otro enlace corto');
  igual([(await pedirUbicacion('https://maps.app.goo.gl/SoloMapa?g_st=ic'))[1], (await pedirUbicacion('https://maps.app.goo.gl/Buscado'))[1]],
    [{ ok: true, lat: -32.8911, lon: -68.8869, exacto: false }, { ok: true, lat: -32.8895, lon: -68.8458, exacto: true }], 'si solo hay centro del mapa lo marca como no exacto; unas coordenadas buscadas sí lo son');
  igual([(await pedirUbicacion('https://maps.app.goo.gl/SinPunto'))[1], (await pedirUbicacion('https://maps.app.goo.gl/Borrado'))[1], (await pedirUbicacion('https://maps.app.goo.gl/Pagina'))[1], (await pedirUbicacion('https://maps.app.goo.gl/NoContesta'))[1]],
    [{ ok: false, motivo: 'sin_ubicacion' }, { ok: false, motivo: 'no_existe' }, { ok: false, motivo: 'sin_ubicacion' }, { ok: false, motivo: 'red' }], 'explica por qué no pudo: sin punto, enlace borrado, respuesta que no es un salto o sin red');
  igual((await pedirUbicacion('https://maps.app.goo.gl/AOtroSitio'))[1], { ok: false, motivo: 'sin_ubicacion' }, 'no acepta coordenadas de un sitio que no es Google');
  const antesDe = pedidosAGoogle.length;
  igual([(await pedirUbicacion('https://www.google.com/maps/place/X/@-32.1,-68.1,17z'))[1], (await pedirUbicacion('https://share.google/sJIzX73O8LNmVxDjO'))[1], (await pedirUbicacion('https://servidor-interno.local/admin'))[1], (await pedirUbicacion('https://goo.gl/otra-cosa'))[1], (await pedirUbicacion(''))[1]],
    [{ ok: false, motivo: 'enlace' }, { ok: false, motivo: 'enlace' }, { ok: false, motivo: 'enlace' }, { ok: false, motivo: 'enlace' }, { ok: false, motivo: 'enlace' }], 'solo atiende enlaces cortos de Google Maps');
  igual(pedidosAGoogle.length, antesDe, 'y para los demás no sale a buscar nada');
  igual(pedidosAGoogle.every(x => /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\/\S+ manual$/.test(x)), true, 'nunca descarga una página de Google Maps ni sigue el salto por su cuenta');
  igual([(await pedirUbicacion('', 'OPTIONS')).slice(0, 1).concat((await pedirUbicacion('', 'OPTIONS'))[2]), (await pedirUbicacion('', 'GET'))[0]], [[200, '*'], 405], 'contesta la consulta previa del navegador y rechaza lo que no es un pedido de la aplicación');
  const sinSesion = pedidosAGoogle.length, mio = 'https://maps.app.goo.gl/o9TK4y9btVsLxUmq8';
  igual([await pedirUbicacion(mio, 'POST', { apikey: 'sb_publishable_ejemplo' }), await pedirUbicacion(mio, 'POST', { Authorization: 'Bearer otra.sesion.vencida', apikey: 'sb_publishable_ejemplo' }), await pedirUbicacion(mio, 'POST', { Authorization: 'Bearer sb_publishable_ejemplo', apikey: 'sb_publishable_ejemplo' })],
    [[401, { ok: false, motivo: 'sesion' }, '*'], [401, { ok: false, motivo: 'sesion' }, '*'], [401, { ok: false, motivo: 'sesion' }, '*']], 'sin una sesión abierta de verdad no atiende: ni con la llave pública sola, ni con una sesión vencida');
  igual(pedidosAGoogle.length, sinSesion, 'y no sale a buscar nada');

  /* --- Apariencia: lo que hace src/tema.js al abrir la página, antes de dibujar --- */
  const codigoTema = fs.readFileSync(path.join(__dirname, '..', 'src', 'tema.js'), 'utf8');
  const alAbrir = guardado => {
    const puesto = [];
    const entorno = { document: { documentElement: { setAttribute: (k, v) => puesto.push(k + '=' + v) } } };
    if (guardado instanceof Error) entorno.localStorage = { getItem() { throw guardado; } };
    else if (guardado !== undefined) entorno.localStorage = { getItem: k => (k === 'plataforma-tema' ? guardado : 'otra cosa') };
    vm.runInContext(codigoTema, vm.createContext(entorno));
    return puesto;
  };
  igual([alAbrir(null), alAbrir('claro'), alAbrir('dark'), alAbrir('')], [[], [], [], []], 'sin nada guardado la aplicación abre en claro, y un valor desconocido no cambia nada');
  igual([alAbrir('oscuro'), alAbrir('telefono')], [['data-tema=oscuro'], ['data-tema=telefono']], 'la apariencia elegida en el equipo se pone al abrir');
  igual([alAbrir(new Error('almacenamiento bloqueado')), alAbrir(undefined)], [[], []], 'si el navegador no deja leer lo guardado, abre en claro sin romperse');
  igual(/<\/script/i.test(codigoTema), false, 'ese código puede ir dentro de la página de la demo');
  const estilos = fs.readFileSync(path.join(__dirname, '..', 'src', 'estilos.css'), 'utf8');
  const bloque = sel => { const i = estilos.indexOf(sel + '{'); return i < 0 ? null : estilos.slice(i + sel.length + 1, estilos.indexOf('}', i)).replace(/\s+/g, ' ').trim(); };
  igual([bloque(':root[data-tema="telefono"]') !== null, bloque(':root[data-tema="telefono"]') === bloque(':root[data-tema="oscuro"],.tema-muestra.oscuro')], [true, true], 'Automático en un equipo oscuro usa exactamente los mismos colores que Oscuro');

  /* --- Leer la planilla que sube administración (src/planilla.js) --- */
  {
    const zlib = require('zlib');
    const propia = PX.xlsx([{ nombre: 'Personas', filas: [['DNI', 'Nombre', 'Entrada'], [30111222, 'Pérez & <Hijos>', { v: 420, e: 'hora' }], [], ['', 'Ana']] }, { nombre: 'Otra', filas: [['no se lee']] }], { a: 2026, m: 11, d: 27, h: 14, mi: 5 });
    igual(await PX.leerFilas(propia), [['DNI', 'Nombre', 'Entrada'], [30111222, 'Pérez & <Hijos>', 420 / 1440], [], ['', 'Ana']], 'lee la primera hoja de una planilla, con sus filas vacías en su lugar');
    /* Como la guarda Excel: comprimida, con los textos en partes y una celda escrita adentro. */
    const partes = {
      '[Content_Types].xml': '<?xml version="1.0"?><Types/>',
      'xl/workbook.xml': '<workbook xmlns:r="x"><sheets><sheet name="Hoja1" sheetId="1" r:id="rId3"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="styles.xml"/><Relationship Target="worksheets/hoja.xml" Id="rId3"/></Relationships>',
      'xl/sharedStrings.xml': '<sst><si><t>DNI</t></si><si><r><rPr><b/></rPr><t>Nom</t></r><r><t xml:space="preserve">bre </t></r></si><si><t>José &amp; Cía</t><rPh><t>no</t></rPh></si></sst>',
      'xl/worksheets/hoja.xml': '<worksheet><sheetData><row r="1" spans="1:2"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
        '<row r="3"><c r="A3"><v>40111222</v></c><c r="C3" t="inlineStr"><is><t>escrita</t></is></c><c r="D3" t="b"><v>1</v></c><c r="E3" s="2"/></row><row r="4"><c r="B4" t="s"><v>2</v></c></row></sheetData></worksheet>'
    };
    const zip = [], central = [];
    let lugar = 0;
    for (const nombre of Object.keys(partes)) {
      const datos = Buffer.from(partes[nombre]), comp = zlib.deflateRawSync(datos), n = Buffer.from(nombre);
      const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(20, 4); loc.writeUInt16LE(8, 8); loc.writeUInt32LE(zlib.crc32(datos), 14); loc.writeUInt32LE(comp.length, 18); loc.writeUInt32LE(datos.length, 22); loc.writeUInt16LE(n.length, 26);
      const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(8, 10); cen.writeUInt32LE(zlib.crc32(datos), 16); cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(datos.length, 24); cen.writeUInt16LE(n.length, 28); cen.writeUInt32LE(lugar, 42);
      zip.push(loc, n, comp); central.push(cen, n);
      lugar += 30 + n.length + comp.length;
    }
    const cd = Buffer.concat(central), fin = Buffer.alloc(22);
    fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(central.length / 2, 8); fin.writeUInt16LE(central.length / 2, 10); fin.writeUInt32LE(cd.length, 12); fin.writeUInt32LE(lugar, 16);
    igual(await PX.leerFilas(new Uint8Array(Buffer.concat(zip.concat([cd, fin])))), [['DNI', 'Nombre '], [], [40111222, '', 'escrita', true, ''], ['', 'José & Cía']], 'y una guardada por Excel, comprimida y con los textos partidos');
    igual(await PX.leerFilas(Buffer.from('DNI;Nombre;Días\r\n30.111.222;"Giménez; Marta";"lunes a viernes"\r\n;"Dice ""hola""";\r\n')), [['DNI', 'Nombre', 'Días'], ['30.111.222', 'Giménez; Marta', 'lunes a viernes'], ['', 'Dice "hola"', ''], ['']], 'un .csv con punto y coma, comillas y acentos');
    igual(await PX.leerFilas(Buffer.from([0x44, 0x4e, 0x49, 0x2c, 0x44, 0xed, 0x61, 0x73])), [['DNI', 'Días']], 'y uno guardado por Excel en Windows, con comas');
    let roto = '';
    try { await PX.leerFilas(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])); } catch (e) { roto = e.message; }
    igual(roto, 'El archivo no es una planilla de Excel.', 'un archivo que no es una planilla avisa sin romperse');
  }

  /* --- Turnos que terminaron, cerrados como en el servidor (sirve para armar el día sin señal) --- */
  {
    const T = { hoy: '2026-11-27', ahora: 600, P: P, jornadas: [
      { id: 'v1', f: '2026-11-27', ti: 480, tf: 540, entrada: null, salida: null, cerrada: false, justif: null },
      { id: 'v2', f: '2026-11-27', ti: 480, tf: 720, entrada: null, salida: null, cerrada: false, justif: null },
      { id: 'v3', f: '2026-11-26', ti: 1200, tf: 1500, entrada: 1200, salida: null, cerrada: false, justif: null },
      { id: 'v4', f: '2026-11-27', ti: 240, tf: 420, entrada: 245, salida: null, cerrada: false, justif: null },
      { id: 'v5', f: '2026-11-27', ti: 300, tf: 360, entrada: null, salida: null, cerrada: true, justif: 'vacaciones' }
    ] };
    L.cerrarVencidas(T);
    igual(T.jornadas.map(j => [j.id, j.cerrada, j.metodoOut || null]), [['v1', true, null], ['v2', false, null], ['v3', true, 'auto'], ['v4', false, null], ['v5', true, null]],
      'sin señal, el teléfono cierra los turnos que terminaron como el servidor: sin entrada al terminar, sin salida seis horas después');
  }

  const cuenta = {};
  for (const j of S.jornadas) { const e = L.ev(S, j).estado; cuenta[e] = (cuenta[e] || 0) + 1; }
  console.log('Estados sembrados:', JSON.stringify(cuenta));
  console.log(ok + ' correctas, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})().catch(e => { console.error('ERROR', e); process.exit(1); });
