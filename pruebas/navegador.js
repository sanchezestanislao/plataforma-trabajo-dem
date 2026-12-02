'use strict';
/* Abre el prototipo en Chrome, recorre los flujos principales y guarda capturas. */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { leerPlanilla } = require('./planilla-leer.js');

/* Prueba la demo: el archivo único con datos de ejemplo. La versión real, la que se publica, se recorre con pruebas/real.js. */
const archivo = 'file://' + path.join(__dirname, '..', 'index.html');
const salida = path.join(__dirname, '..', 'capturas');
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

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1320, height: 900 }, locale: 'es-AR' });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errores = [];
  page.on('pageerror', e => errores.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errores.push('console: ' + m.text()); });
  const txt = async s => ((await page.textContent(s)) || '').replace(/ /g, ' ').trim();
  const cap = async (n, opt) => page.screenshot(Object.assign({ path: path.join(salida, n + '.png') }, opt || {}));
  const hora = async h => { await page.fill('#reloj-hora', h); await page.locator('#reloj-hora').blur(); };
  const sinDesborde = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const telefono = { clip: { x: 0, y: 100, width: 760, height: 800 } };
  const fila = t => page.locator('.panel table tbody tr', { hasText: t });
  const plano = async loc => ((await loc.textContent()) || '').replace(/\u00a0/g, ' ');

  await page.goto(archivo, { waitUntil: 'domcontentloaded' });
  igual(await txt('.cabecera-app h1'), 'Hola, Marta', 'saludo inicial');
  igual(await txt('#reloj-fecha'), 'Viernes 27 de noviembre', 'fecha del reloj');
  igual(await txt('#reloj-dia'), 'Pasar al día siguiente', 'el reloj avanza de a un día, sin saltear fines de semana');
  igual(await page.locator('.turnos-hoy li').count(), 2, 'Marta ve sus dos turnos de hoy');
  await cap('01-colaborador');

  // Primer turno: fijo en Sede Centro
  await page.click('#btn-abrir-cierre');
  await page.click('#btn-cerrar');
  igual(await txt('form[data-form="cierre"] .error'), 'Confirmá tus horas antes de cerrar.', 'pide confirmar las horas');
  await page.check('#cierre-ok');
  await page.click('#btn-cerrar');
  igual(await txt('.cierre-ok h2'), 'Muy bien, Marta', 'cierre del primer turno');
  contiene(await txt('.mensaje'), 'Tu próximo turno de hoy empieza a las 15:00 en Sede Parque', 'anuncia el próximo turno');
  await page.waitForTimeout(1100);
  await cap('02-cierre-primer-turno', telefono);

  // Segundo turno: por hora en Sede Parque
  await page.click('#btn-proximo');
  contiene(await txt('.pantalla'), 'QR de Sede Parque', 'pide fichar en la segunda sede');
  await page.click('#pr-sede');
  await page.click('#btn-entrada');
  contiene(await txt('.pantalla'), 'Llegaste a horario', 'entrada a horario en la segunda sede');
  await hora('18:02');
  await page.click('#btn-abrir-cierre');
  await page.check('#cierre-ok');
  await page.click('#btn-cerrar');
  igual(await txt('.cierre-ok h2'), 'Excelente, Marta', 'mensaje de fin de jornada');
  contiene(await txt('.mensaje'), 'Terminamos otra jornada juntos', 'frase de cierre');
  contiene(await txt('.racha'), '2 jornadas seguidas', 'racha con los dos turnos en verde');
  await page.waitForTimeout(1100);
  await cap('03-cierre-del-dia', telefono);

  await page.click('#tab-jornadas');
  igual(await page.locator('.lista-jornadas .fila').count(), 28, 'turnos de noviembre, con el feriado del 23 trabajado');
  contiene(await txt('.lista-jornadas .fila >> nth=0'), 'Sede Parque', 'cada turno nombra su sede');
  igual(await page.locator('.lista-jornadas .pill.fer').count(), 1, 'el turno del lunes 23 lleva la marca de feriado');
  contiene(await page.locator('.lista-jornadas .fila', { hasText: 'Lun 23' }).textContent(), 'Feriado', 'y es la fila del 23');
  await cap('04-mis-jornadas', telefono);
  await page.locator('.lista-jornadas .enlace').first().click();
  await page.fill('#descargo-txt', 'Hubo un corte en el recorrido del colectivo y no llegué a avisar.');
  await page.click('#btn-descargo');
  contiene(await txt('.lista-jornadas'), 'Tu aviso: Hubo un corte en el recorrido', 'descargo enviado');

  await page.click('#tab-novedades');
  igual(await page.locator('#nov-sede').inputValue(), 'parque', 'la novedad propone la sede donde está');
  await page.click('#btn-nov');
  igual(await txt('form[data-form="novedad"] .error'), 'Contá qué pasó antes de enviar.', 'valida la novedad');
  await page.fill('#nov-texto', 'Falta papel en los baños del primer piso.');
  await page.click('label:has(#nov-crit-alta)');
  await page.click('#btn-nov');
  contiene(await txt('.lista-nov'), 'Falta papel en los baños', 'novedad enviada');
  await page.click('#tab-capacitacion');
  contiene(await txt('.logros'), 'turnos cerrados por vos', 'pestaña de capacitación');

  // Supervisor
  await page.goto(archivo + '#supervisor');
  await page.waitForSelector('.titulo-pagina h1');
  igual(await page.locator('.caso').count(), 3, 'tres casos para resolver');
  igual(await page.locator('.seccion table tbody tr').count(), 8, 'siete turnos de hoy y el nocturno que venía de ayer');
  contiene(await page.locator('.seccion table tbody tr', { hasText: 'Hugo Luna' }).textContent(), '22:00 a 06:00, desde ayer', 'el turno de noche figura como iniciado ayer');
  igual(await page.locator('.seccion h2', { hasText: 'Avisos de administración' }).count(), 0, 'sin avisos de administración al empezar');
  await cap('05-supervisor', { fullPage: true });
  const caso = n => page.locator('.caso', { hasText: n });
  contiene(await caso('Marta Giménez').textContent(), 'limpieza profunda del salón', 'declaración de Marta');
  contiene(await caso('Marta Giménez').textContent(), 'suma 8 h 40 min ese día, por encima del tope de 8 h', 'el caso avisa que supera el tope diario');
  await caso('Marta Giménez').locator('button[type="submit"]').click();
  contiene(await txt('#aviso'), 'en Sede Centro: hora extra verificada, 2 h 40 min', 'resolución de hora extra');
  igual(await caso('Diego Rojas').locator('input[type="radio"]:checked').getAttribute('value'), 'olvido', 'sugiere olvido cuando no hay salida');
  await caso('Diego Rojas').locator('input[value="extra"]').check();
  await caso('Diego Rojas').locator('input[type="time"]').fill('12:30');
  await caso('Diego Rojas').locator('button[type="submit"]').click();
  contiene(await caso('Diego Rojas').locator('.error').textContent(), 'posterior a las 13:00', 'valida la hora extra');
  await caso('Diego Rojas').locator('input[value="olvido"]').check();
  await caso('Diego Rojas').locator('button[type="submit"]').click();
  igual(await page.locator('.caso').count(), 1, 'queda un caso');
  igual(await page.locator('.tablero .t-dia.fer').count(), 1, 'el tablero marca el feriado del 23');
  await page.locator('button.t-luz').first().click();
  contiene(await txt('#detalle-jornada'), 'Marta Giménez, lunes 2 de noviembre', 'detalle del tablero');
  await page.locator('button[data-a="asistido"]').first().click();
  contiene(await txt('#aviso'), 'asistida', 'fichaje asistido');
  await page.locator('form[data-form="justificar"] button').first().click();
  contiene(await txt('#aviso'), 'inasistencia justificada', 'justifica una inasistencia');
  await page.locator('button[data-a="deshacer"]').first().click();
  contiene(await txt('#aviso'), 'deshecha', 'deshace una resolución');
  await page.selectOption('#est-n2', 'resuelta');
  igual(await page.locator('#est-n2').inputValue(), 'resuelta', 'cambia el estado de una novedad');

  // Administración: cronograma de siete días
  await page.goto(archivo + '#administracion');
  await page.waitForSelector('.grilla');
  igual(await page.locator('.subtabs button').count(), 7, 'siete secciones de administración');
  igual(await page.locator('.grilla .g-dia').count(), 7, 'la grilla muestra los siete días');
  contiene(await txt('.semana-nav strong'), 'Semana del 23 al 29 de noviembre', 'semana en curso, de lunes a domingo');
  contiene(await txt('.g-dia >> nth=0 >> .g-cab'), 'Feriado', 'el lunes 23 lleva la marca de feriado');
  igual(await page.locator('.g-dia >> nth=0').locator('.g-pers').count(), 4, 'ese feriado igual tiene gente asignada: dos a la mañana y el turno de noche, que termina a las 6 y vuelve a las 22');
  igual(await txt('.g-eje span >> nth=0'), '00:00', 'Centro se ve de 0 a 24');
  igual(await page.locator('.g-dia.hoy .g-seg.falta').count(), 2, 'hoy faltan la tarde y la noche en Centro');
  contiene(await txt('#sg-centro'), '7 días con franjas sin cubrir', 'resumen de la sede en la semana');
  await cap('06-cronograma', { fullPage: true });
  await page.click('#sem-sig');
  contiene(await txt('.semana-nav strong'), 'Semana del 30 de noviembre al 6 de diciembre', 'semana siguiente');
  igual(await page.locator('.g-pers.aus').count(), 5, 'Lucía aparece de vacaciones de lunes a viernes');
  igual(await page.locator('.g-seg.falta').count(), 18, 'franjas sin cubrir de la semana en Centro');
  await page.locator('.grilla-wrap').screenshot({ path: path.join(salida, '07-grilla-con-vacaciones.png') });
  await page.click('#sem-sig');
  contiene(await txt('.g-dia >> nth=0 >> .g-cab'), 'No laborable', 'el lunes 7 de diciembre figura como día no laborable');
  contiene(await txt('.g-dia >> nth=1 >> .g-cab'), 'Feriado', 'y el martes 8 como feriado');
  await page.locator('.grilla-wrap').screenshot({ path: path.join(salida, '08-grilla-feriados-diciembre.png') });
  await page.click('#sem-ant');
  await page.click('#sg-parque');
  igual(await page.locator('.g-seg.falta').count(), 1, 'en Parque solo falta el día de la licencia');
  igual(await page.locator('.g-pers.vertical').count(), 6, 'con tres personas a la vez, los nombres van en vertical');
  await page.locator('.grilla-wrap').screenshot({ path: path.join(salida, '09-grilla-parque.png') });
  igual(await page.locator('.fila-flex').count(), 2, 'Parque tiene dos franjas contratadas');
  igual(await page.locator('.fila-flex >> nth=0').locator('.dias input').count(), 7, 'cada franja se define de lunes a domingo');
  await page.fill('#nf-ti', '20:00');
  await page.fill('#nf-tf', '22:00');
  await page.uncheck('#nf-dia-5');
  await page.click('#btn-franja');
  igual(await page.locator('.fila-flex').count(), 3, 'franja contratada agregada');
  igual(await page.locator('.g-seg.falta').count(), 7, 'la franja nueva queda sin cubrir los seis días que rige');
  await page.fill('#nf-ti', '22:00');
  await page.fill('#nf-tf', '06:00');
  await page.click('#btn-franja');
  igual(await page.locator('.fila-flex').count(), 4, 'una franja puede cruzar la medianoche');
  contiene(await txt('.fila-flex >> nth=3'), 'Termina al día siguiente', 'y lo dice');
  await page.locator('button[data-a="quitar-franja"]').last().click();
  await page.fill('#fr-dot-f4', '3');
  await page.locator('#fr-dot-f4').blur();
  contiene(await txt('.g-dia >> nth=0'), '2/3', 'subir la dotación deja la franja corta');
  await page.locator('button[data-a="quitar-franja"]').last().click();
  igual(await page.locator('.fila-flex').count(), 2, 'franjas quitadas');
  await page.locator('button[data-a="ver-hueco"]').first().click();
  contiene(await txt('.semana-nav strong'), 'Semana del 23 al 29 de noviembre', 'ver en la grilla lleva a la semana del hueco');
  igual(await page.locator('#sg-centro').getAttribute('aria-current'), 'true', 'y a su sede');

  // Administración: personal, asignaciones y topes
  await page.click('#adm-personal');
  igual(await page.locator('.tabla-edit tbody tr').count(), 9, 'nueve asignaciones');
  igual(await page.locator('.tabla-edit tbody tr >> nth=0').locator('.dias input').count(), 7, 'los días de una asignación van de lunes a domingo');
  igual(await page.locator('#a-tf-a8').inputValue(), '06:00', 'el turno de noche muestra su hora de fin');
  igual(await page.locator('.alertas').count(), 0, 'sin avisos de tope en los datos de ejemplo');
  await cap('10-personal', { fullPage: true });
  await page.selectOption('#as-colab', 'c2');
  await page.selectOption('#as-sede', 'norte');
  await page.fill('#as-ti', '14:00');
  await page.fill('#as-tf', '18:00');
  await page.click('#btn-asig');
  contiene(await txt('form[data-form="asig"] .error'), 'En la misma sede, el tiempo de más se registra como hora extra', 'misma sede: hora extra');
  igual(await page.locator('#as-ti').inputValue(), '14:00', 'el formulario conserva lo escrito');
  await page.selectOption('#as-sede', 'centro');
  await page.click('#btn-asig');
  igual(await page.locator('.tabla-edit tbody tr').count(), 10, 'Diego suma una asignación en otra sede');
  igual(await page.locator('.alertas').count(), 0, 'con 10 h queda justo en el tope de quien trabaja por hora');
  const nuevaDiego = page.locator('.tabla-edit tbody tr >> nth=3');
  await nuevaDiego.locator('input[data-campo="tf"]').fill('19:00');
  await nuevaDiego.locator('input[data-campo="tf"]').blur();
  contiene(await txt('#aviso'), 'supera el tope diario. Supervisión ya tiene el aviso', 'pasar el tope avisa');
  contiene(await txt('.alertas'), 'Diego Rojas suma 11 h de lunes a viernes, por encima del tope de 10 h', 'y queda a la vista en administración');
  await page.fill('#as-nombre', 'Ana Ruiz');
  await page.selectOption('#as-mod', 'fijo');
  igual(await page.locator('#as-valor').inputValue(), '950000', 'el alta propone el monto fijo');
  igual(await page.locator('#as-nombre').inputValue(), 'Ana Ruiz', 'el alta conserva el nombre');
  await page.fill('#as-desde', '2026-11-30');
  await page.fill('#as-hasta', '2026-12-04');
  await page.click('#btn-asig');
  igual(await page.locator('.tabla-edit tbody tr').count(), 11, 'persona nueva con cobertura temporal');
  contiene(await txt('.tabla-edit tbody tr >> nth=10'), 'Del 30 de noviembre al 4 de diciembre', 'muestra la vigencia');
  await page.selectOption('#a-mod-a2', 'fijo');
  igual(await page.locator('#a-valor-a2').inputValue(), '950000', 'cambiar modalidad cambia el valor de referencia');
  await page.uncheck('#a-dia-a7-5');
  igual(await page.locator('#a-dia-a7-5').isChecked(), false, 'quita un día de una asignación');
  await page.selectOption('#a-sede-a7', 'centro');
  contiene(await txt('#aviso'), 'Ya tiene una asignación en Sede Centro', 'editar respeta la regla de la sede');
  igual(await page.locator('#a-sede-a7').inputValue(), 'parque', 'y no cambia la sede');

  // Administración: licencias
  await page.click('#adm-licencias');
  igual(await page.locator('.panel table tbody tr').count(), 4, 'cuatro ausencias de ejemplo');
  contiene(await txt('.panel table thead'), 'Días corridos', 'las ausencias se cuentan en días corridos');
  await cap('11-licencias', { fullPage: true });
  await page.selectOption('#li-colab', 'c3');
  await page.fill('#li-desde', '2026-12-04');
  await page.locator('#li-desde').blur();
  await page.click('#btn-licencia');
  igual(await txt('form[data-form="licencia"] .error'), 'Ya tiene una ausencia cargada en esas fechas.', 'no superpone ausencias');
  await page.selectOption('#li-colab', 'c6');
  await page.click('#btn-licencia');
  igual(await page.locator('.panel table tbody tr').count(), 5, 'ausencia cargada');
  await page.locator('button[data-a="quitar-licencia"]').last().click();
  igual(await page.locator('.panel table tbody tr').count(), 4, 'ausencia quitada');

  // Administración: topes con aviso al supervisor
  await page.click('#adm-reglas');
  igual(await page.locator('#p-topeFijo').inputValue(), '8', 'tope de 8 h en fijos');
  igual(await page.locator('#p-topeHora').inputValue(), '10', 'tope de 10 h en por hora');
  await cap('12-reglas', { fullPage: true });
  await page.fill('#p-topeHora', '12');
  await page.locator('#p-topeHora').blur();
  igual(await page.locator('#p-topeHora').inputValue(), '12', 'el tope se puede cambiar');
  contiene(await txt('#aviso'), 'Tope actualizado. Supervisión ya tiene el aviso', 'y el cambio avisa');
  await page.fill('#p-topeFijo', '40');
  await page.locator('#p-topeFijo').blur();
  contiene(await txt('#aviso'), 'Usá un número entre 1 y 24', 'valida el tope');
  await page.fill('#p-rojo', '2');
  await page.locator('#p-rojo').blur();
  contiene(await txt('#aviso'), 'no puede ser menor que la gracia', 'valida las reglas');
  await page.goto(archivo + '#supervisor');
  await page.waitForSelector('.titulo-pagina h1');
  const avisos = page.locator('.seccion', { hasText: 'Avisos de administración' });
  igual(await avisos.locator('.renglon').count(), 2, 'el supervisor recibe los dos avisos');
  contiene(await avisos.textContent(), 'Administración cambió el tope diario de quienes trabajan por hora de 10 a 12 h.', 'el del cambio de tope');
  contiene(await avisos.textContent(), 'Asignación por encima del tope. Diego Rojas suma 11 h', 'y el de la asignación que lo superó');
  await avisos.screenshot({ path: path.join(salida, '13-avisos-supervisor.png') });
  await avisos.locator('button[data-a="quitar-aviso"]').first().click();
  igual(await avisos.locator('.renglon').count(), 1, 'marcar como visto saca el aviso');

  // Administración: feriados y preliquidación, con los datos de ejemplo
  await page.goto(archivo + '#administracion');
  await page.waitForSelector('.subtabs');
  await page.click('#reloj-reiniciar');
  await page.click('#adm-feriados');
  igual(await page.locator('.panel table tbody tr').count(), 21, 'agenda nacional: lo que queda de 2026 y los 16 feriados y el día no laborable de 2027');
  contiene(await plano(fila('Lunes 21 de junio de 2027')), 'Trasladado del 17 de junio', 'los trasladables figuran en el lunes que corresponde');
  contiene(await plano(fila('Sábado 20 de noviembre de 2027')), 'puede cambiar de fecha', 'y el que sigue pendiente lo avisa');
  igual(await page.locator('#p-recFeriado').inputValue(), '100', 'sugiere pagar doble la hora en feriado');
  igual(await page.locator('#p-recNoLab').inputValue(), '0', 'y simple la del día no laborable');
  contiene(await txt('.reglas'), 'Usando lo sugerido', 'indica que rige lo sugerido');
  contiene(await plano(fila('Lunes 23 de noviembre de 2026')), 'Ya pasó', 'el feriado pasado no estima impacto');
  contiene(await plano(fila('Martes 8 de diciembre de 2026')), '3 turnos, 18 h', 'tres turnos por hora caen el 8 de diciembre');
  contiene(await plano(fila('Martes 8 de diciembre de 2026')), '$ 117.000', 'recargo estimado del 8 de diciembre');
  contiene(await plano(fila('Lunes 7 de diciembre de 2026')), '$ 0', 'el día no laborable no suma recargo');
  contiene(await plano(fila('Viernes 25 de diciembre de 2026')), '4 turnos, 21 h', 'en Navidad se suma el turno por hora de Marta');
  await cap('14-feriados', { fullPage: true });
  await page.fill('#p-recFeriado', '50');
  await page.locator('#p-recFeriado').blur();
  contiene(await plano(fila('Martes 8 de diciembre de 2026')), '$ 58.500', 'cambiar el recargo recalcula el impacto');
  await page.click('#btn-sugerido');
  contiene(await plano(fila('Martes 8 de diciembre de 2026')), '$ 117.000', 'vuelve a lo sugerido');
  await page.selectOption('#fe-tipo-2026-12-07', 'feriado');
  contiene(await plano(fila('Lunes 7 de diciembre de 2026')), '$ 117.000', 'tratar el día no laborable como feriado suma el recargo');
  await page.selectOption('#fe-tipo-2026-12-07', 'no_laborable');
  await page.click('#btn-feriado');
  igual(await txt('form[data-form="feriado"] .error'), 'Elegí la fecha.', 'valida la fecha nueva');
  await page.fill('#fe-f', '2026-12-24');
  await page.fill('#fe-nombre', 'Asueto de Nochebuena');
  await page.selectOption('#fe-tipo', 'no_laborable');
  await page.click('#btn-feriado');
  igual(await page.locator('.panel table tbody tr').count(), 22, 'se puede agregar una fecha propia');
  contiene(await plano(fila('Asueto de Nochebuena')), 'Agregado', 'queda marcada como agregada');
  await fila('Asueto de Nochebuena').locator('button').click();
  igual(await page.locator('.panel table tbody tr').count(), 21, 'y quitarla');
  await page.click('#adm-preliquidacion');
  contiene(await txt('.tabla-liq thead'), 'En feriado', 'la preliquidación separa las horas en feriado');
  contiene(await txt('.subtotal >> nth=0'), 'Total de Marta Giménez, 2 asignaciones', 'subtotal por persona con dos asignaciones');
  const liq = n => page.locator('.tabla-liq tbody tr', { hasText: n });
  contiene(await plano(liq('Hugo Luna')), 'feriado según convenio', 'lo fijo queda según convenio');
  contiene(await plano(liq('Lucía Paredes')), 'por feriado', 'lo por hora suma el recargo');
  // Lo previsto del mes contra lo cumplido
  const resumenLiq = async () => plano(page.locator('.liq-resumen'));
  contiene(await resumenLiq(), 'Previsto del mes$ 6.783.500989 h en 161 turnos', 'arriba, lo previsto del mes para todo el equipo: los turnos del mes por su valor');
  contiene(await resumenLiq(), 'Cumplido hasta hoy$ 6.083.132884 h 44 min cumplidas de 904 h', 'lo que ya se cumplió');
  contiene(await resumenLiq(), '90 % de lo previsto para el mes ya está cumplido. La marca muestra dónde debería ir con los turnos ya cerrados: 92 %.', 'y el avance, contra donde debería ir');
  contiene(await resumenLiq(), '8 asignaciones por debajo5 con horas extra3 con turnos en revisión', 'con la cuenta de los desvíos');
  const martaLiq = await plano(liq('Marta Giménez').first());
  contiene(martaLiq, 'Sede Centro, fijo$ 950.000 al mes$ 950.000120 h en 20 turnos1 justificado', 'lo previsto de Marta: su monto del mes, por sus 20 turnos');
  contiene(martaLiq, '85 %debería ir en 90 %$ 811.772101 h 40 min de 108 h', 'su avance: cumplió menos de lo que le tocaba hasta hoy');
  contiene(martaLiq, 'Faltan 6 h 20 min1 inasistenciaExtra: 1 h 10 minEn revisión: 2 h 40 min de más', 'y sus desvíos: lo que faltó, lo que hizo de más y lo que espera revisión');
  contiene(await plano(liq('Hugo Luna')), '91 %debería ir en 91 %$ 863.636160 h de 160 h', 'quien tiene todos sus turnos en verde va exactamente donde debería');
  contiene(await plano(liq('Hugo Luna')), 'Al día', 'y figura al día');
  igual(await liq('Hugo Luna').locator('.avance').getAttribute('aria-label'), 'Cumplido 91 % de lo previsto para el mes. Con los turnos ya cerrados debería ir en 91 %.', 'la barra de avance se puede leer sin verla');
  igual(await page.locator('.sedes-sel button').allTextContents(), ['NoviembreMes en curso', 'DiciembreMes que viene'], 'se puede mirar el mes en curso o el que viene');
  await cap('15-preliquidacion', { fullPage: true });
  // La planilla de Excel
  const [bajada] = await Promise.all([page.waitForEvent('download'), page.click('#btn-planilla')]);
  igual([bajada.suggestedFilename(), await txt('#aviso')], ['preliquidacion-2026-11.xlsx', 'Planilla descargada: preliquidacion-2026-11.xlsx.'], 'la planilla se descarga con el mes en el nombre');
  const planilla = leerPlanilla(fs.readFileSync(await bajada.path())), hp = planilla.hojas['Preliquidación'], ht = planilla.hojas.Turnos;
  igual(Object.keys(planilla.hojas), ['Preliquidación', 'Por persona', 'Turnos', 'Referencias'], 'trae el resumen, el total por persona, el detalle de turnos y las referencias');
  const hpp = planilla.hojas['Por persona'];
  igual([hpp.celdas.A2, hpp.celdas.B2, hpp.celdas.D2, hpp.celdas.E2, hpp.celdas.F2, hpp.celdas.G2, hpp.celdas.H2, hpp.celdas.J2, hpp.celdas.K2, hpp.celdas.N2],
    ['Marta Giménez', 'L1, Operario de limpieza', 7, 909272, 1, 63649, 1, 'Se pierde: 1 falta sin justificar (viernes 20)', 0, 972921], 'por persona: Marta suma sus dos asignaciones y 7 años de antigüedad, y pierde el presentismo por la falta del 20');
  igual([hpp.formulas.E2, hpp.formulas.G2, hpp.formulas.L2, hpp.formulas.N2], ["SUMIF('Preliquidación'!$A$2:$A$10,A2,'Preliquidación'!$Q$2:$Q$10)", 'IF(OR(D2="",F2=""),0,ROUND(E2*F2/100*D2,0))', "SUMIF('Preliquidación'!$A$2:$A$10,A2,'Preliquidación'!$Y$2:$Y$10)", 'L2+G2+K2+M2'],
    'con fórmulas: lo de sus asignaciones sale de la hoja Preliquidación, y el total suma antigüedad, presentismo y ajuste');
  igual([hpp.celdas.A5, hpp.celdas.I5, hpp.celdas.J5, hpp.celdas.A9, hpp.celdas.J9, hpp.celdas.N9, hpp.celdas.A10, hpp.celdas.N10],
    ['Ramón Ortiz', 5, 'Se pierde: 5 llegadas tarde', 'Paula Funes', 'Sin categoría', 234000, 'Total del equipo', 6616198], 'Ramón lo pierde por llegadas tarde, quien no tiene categoría cobra sus asignaciones, y el total del equipo suma todo');
  igual([hp.celdas.A2, hp.celdas.B2, hp.celdas.C2, hp.celdas.D2, hp.celdas.E2, hp.celdas.F2, hp.celdas.G2, hp.celdas.I2, hp.celdas.J2, hp.celdas.Q2, hp.celdas.W2],
    ['Marta Giménez', 'Sede Centro', 'Fijo', 950000, 20, 120, 950000, 108, 101.67, 811772, 'Por debajo, con horas extra, con turnos en revisión'], 'en el resumen, la línea de Marta con los mismos números de la pantalla');
  igual([hp.formulas.K2, hp.formulas.R2, hp.formulas.Y2, 'X2' in hp.celdas, hp.celdas.Y2], ['I2-J2', 'IF(G2=0,0,Q2/G2)', 'Q2+X2', false, 811772], 'con la columna de ajuste vacía, y lo que hay que liquidar como la suma del importe y el ajuste');
  igual([hp.celdas.A11, hp.formulas.G11, hp.celdas.G11, hp.celdas.Q11, hp.formulas.Y11], ['Total del equipo', 'SUM(G2:G10)', 6783500, 6083132, 'SUM(Y2:Y10)'], 'y el total del equipo como suma');
  igual([ht.filas, ht.celdas.A2, ht.celdas.C2, ht.celdas.K2, ht.celdas.L2, ht.celdas.O2, Object.keys(ht.celdas).filter(k => /^O/.test(k) && ht.celdas[k] === 'Por venir').length],
    [166, 46327, 'Hugo Luna', 8, 8, 'Verde', 9], 'en el detalle, un renglón por turno del mes: los 156 ya registrados y los 9 que faltan');
  contiene(planilla.hojas.Referencias.celdas.B2, 'Mes en curso. Cuenta los turnos cerrados hasta el 27 de noviembre de 2026', 'y las referencias dicen hasta cuándo cuenta');
  // Una asignación recién cargada ya tiene su previsto
  await page.click('#adm-personal');
  await page.selectOption('#as-colab', 'c8');
  await page.selectOption('#as-sede', 'norte');
  await page.fill('#as-ti', '15:00');
  await page.fill('#as-tf', '19:00');
  await page.selectOption('#as-mod', 'hora');
  await page.fill('#as-valor', '7000');
  await page.click('#btn-asig');
  await page.click('#adm-preliquidacion');
  contiene(await plano(liq('Sede Norte, por hora').last()), 'Paula FunesSede Norte, por hora$ 7.000 la hora$ 56.0008 h en 2 turnos0 %$ 0Nada todavíaNadaSin turnos cerrados', 'una asignación recién cargada ya figura con lo previsto para lo que queda del mes');
  await page.click('#lm-2026-12');
  contiene(await txt('.seccion > h2'), 'Preliquidación de diciembre', 'el mes que viene se puede mirar antes de que empiece');
  contiene(await resumenLiq(), 'Recargo por feriados$ 309.500Ya está incluido en lo previsto', 'con el recargo de los feriados que caen en los turnos');
  contiene(await plano(liq('Sede Norte, por hora').last()), '$ 700.00092 h23 turnos8 hno laborable: 4 hincluye $ 56.000 por feriadoNinguna', 'y la asignación nueva, con su mes entero: 23 turnos y dos feriados de cuatro horas');
  contiene(await plano(liq('Lucía Paredes')), '$ 819.000114 h19 turnos12 hno laborable: 6 hincluye $ 78.000 por feriado4 turnos', 'las vacaciones ya cargadas salen de lo previsto');
  igual(await page.locator('.tabla-liq .avance').count(), 0, 'del mes que viene solo hay previsto: todavía no hay avance');
  const [bajadaDic] = await Promise.all([page.waitForEvent('download'), page.click('#btn-planilla')]);
  const planillaDic = leerPlanilla(fs.readFileSync(await bajadaDic.path())), hd = planillaDic.hojas['Preliquidación'];
  igual([bajadaDic.suggestedFilename(), hd.celdas.A5, hd.celdas.G5, hd.celdas.Q5, hd.celdas.W5, Object.keys(planillaDic.hojas.Turnos.celdas).filter(k => /^O/.test(k) && planillaDic.hojas.Turnos.celdas[k] === 'Verde').length],
    ['preliquidacion-2026-12.xlsx', 'Lucía Paredes', 819000, 0, 'Todavía no empezó', 0], 'y su planilla sirve de presupuesto del mes: todo previsto, nada cumplido');
  await cap('15b-preliquidacion-mes-que-viene', { fullPage: true });
  igual(Object.keys(planillaDic.hojas), ['Preliquidación', 'Turnos', 'Referencias'], 'la del mes que viene no lleva el total por persona');

  // Sueldos: convenio, categorías, antigüedad y presentismo
  await page.click('#lm-2026-11');
  const conv = page.locator('#liq-convenio');
  contiene(await plano(conv.locator('tr', { hasText: 'Marta Giménez' })), 'Marta GiménezL1, Operario de limpieza7 años1 % por año: $ 63.649Se pierde1 falta sin justificar (viernes 20)$ 909.272$ 63.649$ 972.921', 'la preliquidación muestra la antigüedad y el presentismo de cada persona con categoría');
  contiene(await plano(conv.locator('tr', { hasText: 'Diego Rojas' })), 'Se mantiene$ 45.000', 'quien no faltó ni llegó tarde de más conserva el presentismo');
  igual(await conv.locator('tbody tr', { hasText: 'Paula Funes' }).count(), 0, 'quien no tiene categoría no figura');
  contiene(await plano(conv.locator('tfoot')), '7 personas con categoría$ 5.849.132$ 533.066$ 6.382.198', 'con el total del equipo');
  await page.click('#adm-sueldos');
  igual(await page.locator('.seccion > h2').allTextContents(), ['Convenio', 'Categorías', 'Antigüedad y presentismo', 'Categoría y antigüedad de cada persona'], 'la pestaña Sueldos tiene el convenio, las categorías, las reglas y cada persona');
  igual(await page.locator('.tabla-cat tbody tr').count(), 3, 'con las tres categorías de ejemplo');
  const perSueldo = n => page.locator('.tabla-per tbody tr', { hasText: n });
  contiene(await plano(perSueldo('Diego Rojas')), '10 años$ 1.120.000', 'cada persona con su antigüedad y el básico de su categoría');
  await page.fill('#ca-basico-cat-l3', '1150000');
  await page.locator('#ca-basico-cat-l3').blur();
  contiene(await plano(perSueldo('Diego Rojas')), '$ 1.150.000', 'cambiar el básico de una categoría se ve en cada persona');
  await page.fill('#nc-codigo', 'l1');
  await page.fill('#nc-nombre', 'Otra');
  await page.click('#btn-categoria');
  igual(await txt('form[data-form="categoria"] .error'), 'Ya hay una categoría con ese código.', 'no repite códigos');
  await page.fill('#nc-codigo', 's1');
  await page.fill('#nc-nombre', 'Operario de servicios');
  await page.fill('#nc-basico', '900000');
  await page.click('#btn-categoria');
  igual([await txt('#aviso'), await page.locator('.tabla-cat tbody tr').count(), await page.inputValue('.tabla-cat tbody tr >> nth=3 >> input >> nth=0')], ['Categoría agregada.', 4, 'S1'], 'agrega una categoría, con el código en mayúsculas');
  await page.selectOption('#su-cat-c8', { label: 'S1, Operario de servicios' });
  await page.fill('#su-ing-c8', '2026-12-01');
  await page.locator('#su-ing-c8').blur();
  igual(await txt('#aviso'), 'La fecha de ingreso no puede ser posterior a hoy.', 'la fecha de ingreso no puede ser futura');
  await page.fill('#su-ing-c8', '2026-03-02');
  await page.locator('#su-ing-c8').blur();
  contiene(await plano(perSueldo('Paula Funes')), 'Menos de 1 año$ 900.000', 'Paula queda con su categoría y su fecha de ingreso');
  await cap('29-sueldos', { fullPage: true });
  await page.click('#ca-q-k' + await page.evaluate(() => S.categorias[3].id.slice(1)));
  contiene(await txt('.tabla-cat tbody tr >> nth=3'), '1 persona queda sin categoría.', 'quitar una categoría en uso pide confirmar');
  await page.click('.tabla-cat button[data-a="quitar-categoria-si"]');
  igual([await txt('#aviso'), await page.locator('.tabla-cat tbody tr').count(), await page.inputValue('#su-cat-c8')], ['Categoría quitada. Quien la tenía quedó sin categoría.', 3, ''], 'y quien la tenía queda sin categoría');
  await page.fill('#su-presTardes', '6');
  await page.locator('#su-presTardes').blur();
  await page.fill('#su-antiguedad', '12');
  await page.locator('#su-antiguedad').blur();
  igual(await txt('#aviso'), 'Usá un porcentaje entre 0 y 10.', 'la antigüedad va de 0 a 10 % por año');
  await page.click('#adm-preliquidacion');
  contiene(await plano(conv.locator('tr', { hasText: 'Ramón Ortiz' })), 'Se mantiene$ 45.000', 'con 6 llegadas tarde como límite, Ramón conserva el presentismo');
  await page.click('#adm-personal');
  await page.selectOption('#as-colab', 'c2');
  await page.selectOption('#as-mod', 'fijo');
  igual(await page.inputValue('#as-valor'), '1150000', 'una asignación fija nueva propone el básico de la categoría de la persona');
  await page.selectOption('#as-mod', 'hora');

  // Días siguientes: fin de semana, llegada tarde, horas de más y olvido
  await page.goto(archivo + '#colaborador');
  await page.waitForSelector('.telefono');
  await page.click('#reloj-reiniciar');
  await page.click('#reloj-dia');
  igual(await txt('#reloj-fecha'), 'Sábado 28 de noviembre', 'el día siguiente es sábado');
  contiene(await txt('.pantalla'), 'Hoy no tenés turnos asignados', 'Marta no trabaja el sábado');
  contiene(await txt('.pantalla'), 'no marcaste la salida en Sede Centro', 'pregunta por la salida olvidada del viernes');
  contiene(await txt('.pantalla'), 'Tenés vacaciones del 14 al 23 de diciembre', 'avisa las vacaciones cargadas');
  await page.fill('#olvido-hora', '14:10');
  await page.click('#btn-olvido');
  contiene(await txt('#aviso'), 'Tu supervisor lo va a revisar', 'declara la salida olvidada');
  await page.selectOption('#sel-colab', 'c8');
  contiene(await txt('.pantalla'), 'QR de Sede Centro', 'Paula trabaja el sábado');
  await page.selectOption('#sel-colab', 'c1');
  await page.click('#reloj-dia');
  await page.click('#reloj-dia');
  igual(await txt('#reloj-fecha'), 'Lunes 30 de noviembre', 'lunes');
  igual(await page.locator('.turnos-hoy').count(), 0, 'el lunes Marta tiene un solo turno');
  await page.click('#pr-tarde');
  await page.click('#btn-entrada');
  contiene(await txt('.pantalla'), 'Entrada con 12 min de demora', 'llegada tarde');
  await page.click('#pr-extra');
  await page.click('#btn-abrir-cierre');
  contiene(await txt('form[data-form="cierre"]'), 'Registramos 1 h 20 min de más', 'detecta tiempo de más');
  await page.click('#btn-cerrar');
  igual(await txt('form[data-form="cierre"] .error'), 'Elegí qué pasó con el tiempo de más.', 'pide explicar el tiempo de más');
  await page.check('#que-extra');
  await page.fill('#cierre-texto', 'Me quedé a recibir el pedido de insumos.');
  await page.click('#btn-cerrar');
  igual(await txt('.cierre-ok h2'), 'Gracias, Marta', 'cierre con revisión');
  await page.click('#reloj-dia');
  await page.click('#reloj-dia');
  igual(await txt('#reloj-fecha'), 'Miércoles 2 de diciembre', 'miércoles con dos turnos');
  igual(await page.locator('.turnos-hoy li').count(), 2, 'dos turnos el miércoles');
  await hora('06:00');
  contiene(await txt('#aviso'), 'solo avanza', 'el reloj no retrocede');
  await page.selectOption('#sel-colab', 'c3');
  contiene(await txt('.pantalla'), 'Hoy figura como vacaciones', 'Lucía está de vacaciones y no ficha');
  await page.selectOption('#sel-colab', 'c4');
  igual(await txt('.cabecera-app h1'), 'Hola, Ramón', 'cambia de colaborador');
  await page.reload({ waitUntil: 'domcontentloaded' });
  igual(await txt('.cabecera-app h1'), 'Hola, Ramón', 'conserva el estado al recargar');

  // Feriado trabajado: martes 8 de diciembre
  await page.selectOption('#sel-colab', 'c2');
  for (let i = 0; i < 6; i++) await page.click('#reloj-dia');
  igual(await txt('#reloj-fecha'), 'Martes 8 de diciembre', 'llega al feriado');
  contiene(await txt('.pantalla'), 'Hoy es feriado: Inmaculada Concepción de María', 'la app avisa que es feriado y que se registra igual');
  await page.click('#btn-entrada');
  await hora('13:02');
  await page.click('#btn-abrir-cierre');
  await page.check('#cierre-ok');
  await page.click('#btn-cerrar');
  await page.waitForTimeout(1100);
  await cap('16-feriado-trabajado', telefono);
  await page.goto(archivo + '#supervisor');
  await page.waitForSelector('.titulo-pagina h1');
  contiene(await txt('.titulo-pagina p'), 'Feriado: Inmaculada Concepción de María', 'supervisión ve que hoy es feriado');
  await page.goto(archivo + '#administracion');
  await page.waitForSelector('.subtabs');
  await page.click('#adm-preliquidacion');
  contiene(await txt('.seccion > h2'), 'Preliquidación de diciembre', 'preliquidación del mes en curso');
  igual(await page.locator('.sedes-sel button').allTextContents(), ['NoviembreMes cerrado', 'DiciembreMes en curso', 'EneroMes que viene'], 'al cambiar el mes, noviembre queda como mes cerrado');
  await page.click('#lm-2026-11');
  contiene(await txt('.seccion > h2'), 'Preliquidación de noviembre', 'el mes cerrado se puede volver a mirar para liquidar');
  contiene(await txt('.bajada'), 'Mes cerrado.', 'avisa que está cerrado');
  contiene(await plano(page.locator('.liq-resumen')), 'Sin cumplir$ ', 'y resume cuánto de lo previsto quedó sin cumplir');
  igual([await page.locator('.tabla-liq .avance').count() > 0, await page.locator('.tabla-liq .av-marca').count()], [true, 0], 'ya sin la marca de dónde debería ir');
  await page.click('#lm-2026-12');
  contiene(await plano(liq('Diego Rojas').locator('td >> nth=4')), '6 hno laborable: ', 'las horas del feriado se cuentan aparte de las del día no laborable');
  contiene(await plano(liq('Diego Rojas')), 'incluye $ 39.000 por feriado', 'y el recargo se calcula sobre las 6 h del turno en feriado');
  await page.locator('.tabla-liq').screenshot({ path: path.join(salida, '17-preliquidacion-diciembre.png') });

  // Turno de noche: entra el domingo y cierra el lunes
  await page.goto(archivo + '#colaborador');
  await page.waitForSelector('.telefono');
  await page.click('#reloj-reiniciar');
  await page.selectOption('#sel-colab', 'c7');
  igual(await txt('.cabecera-app h1'), 'Hola, Hugo', 'teléfono de Hugo');
  contiene(await txt('.pruebas'), 'Hugo trabaja de 22:00 a 06:00, los lunes, martes, miércoles, jueves y domingos', 'la guía dice quién tiene turno de noche y cuándo');
  await page.click('#reloj-dia');
  await page.click('#reloj-dia');
  igual(await txt('#reloj-fecha'), 'Domingo 29 de noviembre', 'domingo');
  igual(await page.locator('#reloj-hora').inputValue(), '21:50', 'el reloj arranca cerca del turno de noche');
  contiene(await txt('.pantalla'), 'Tu turno es de 22:00 a 06:00', 'turno nocturno');
  await page.click('#btn-entrada');
  contiene(await txt('.pantalla'), 'Llegaste a horario', 'entrada de noche');
  await page.click('#reloj-dia');
  igual(await txt('#reloj-fecha'), 'Lunes 30 de noviembre', 'pasa la medianoche');
  igual(await page.locator('#reloj-hora').inputValue(), '05:50', 'el reloj queda cerca del fin del turno');
  igual(await page.locator('.turnos-hoy li').count(), 2, 've el turno que viene de anoche y el de esta noche');
  contiene(await txt('.turnos-hoy li >> nth=0'), '22:00 a 06:00, desde ayer. En curso', 'y distingue cuál viene de ayer');
  igual(await page.locator('.pruebas h3', { hasText: 'Dos sedes en un día' }).count(), 0, 'la guía no habla de dos sedes cuando es la misma');
  contiene(await txt('.pantalla'), 'Llevás 8 h de jornada', 'el turno sigue abierto del otro lado de la medianoche');
  await cap('18-turno-de-noche', telefono);
  await hora('06:03');
  await page.click('#btn-abrir-cierre');
  contiene(await txt('form[data-form="cierre"]'), 'Confirmo que trabajé de 21:50 a 06:03', 'confirma las horas del turno nocturno');
  await page.check('#cierre-ok');
  await page.click('#btn-cerrar');
  igual(await txt('.cierre-ok h2'), 'Muy bien, Hugo', 'cierre del turno de noche');
  contiene(await txt('.resultado'), 'Jornada completa, de 21:50 a 06:03', 'queda en verde');
  contiene(await txt('.mensaje'), 'Tu próximo turno de hoy empieza a las 22:00', 'y anuncia el de esta noche');
  await page.click('#tab-jornadas');
  contiene(await txt('.lista-jornadas .fila >> nth=1'), '21:50 a 06:03', 'el turno queda en el día en que empezó');
  await page.goto(archivo + '#supervisor');
  await page.waitForSelector('.titulo-pagina h1');
  contiene(await page.locator('.seccion table tbody tr', { hasText: 'desde ayer' }).first().textContent(), 'Hugo Luna', 'supervisión ve el turno que venía de ayer');
  await page.goto(archivo + '#colaborador');
  await page.waitForSelector('.telefono');
  await page.click('#reloj-reiniciar');
  igual(await txt('.cabecera-app h1'), 'Hola, Marta', 'reinicia la demo');

  // Pantalla mediana: nada se sale de la página
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto(archivo + '#administracion');
  await page.waitForSelector('.subtabs');
  for (const t of ['cronograma', 'personal', 'licencias', 'feriados', 'reglas', 'preliquidacion']) {
    await page.click('#adm-' + t);
    igual(await sinDesborde(), true, t + ' sin desborde horizontal en pantalla mediana');
  }
  await page.click('#adm-cronograma');
  await cap('18b-mediana-cronograma');
  await page.goto(archivo + '#colaborador');
  await page.waitForSelector('.telefono');

  // Celular
  await page.setViewportSize({ width: 390, height: 844 });
  await cap('19-celular', { fullPage: true });
  igual(await sinDesborde(), true, 'colaborador sin desborde horizontal en celular');
  await page.goto(archivo + '#administracion');
  await page.waitForSelector('.subtabs');
  await page.click('#adm-cronograma');
  await page.waitForSelector('.grilla');
  igual(await sinDesborde(), true, 'cronograma sin desborde horizontal en celular');
  await cap('20-celular-cronograma', { fullPage: true });
  await page.click('#adm-personal');
  igual(await sinDesborde(), true, 'asignaciones sin desborde horizontal en celular');
  await page.click('#adm-feriados');
  igual(await sinDesborde(), true, 'feriados sin desborde horizontal en celular');
  await cap('21-celular-feriados', { fullPage: true });
  await page.click('#adm-preliquidacion');
  igual(await sinDesborde(), true, 'preliquidación sin desborde horizontal en celular');
  await cap('21b-celular-preliquidacion', { fullPage: true });
  await page.goto(archivo + '#supervisor');
  await page.waitForSelector('.titulo-pagina h1');
  igual(await sinDesborde(), true, 'supervisión sin desborde horizontal en celular');
  // Configuración y apariencia. El equipo está en modo oscuro: la aplicación igual abre en claro.
  await page.setViewportSize({ width: 1320, height: 900 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(archivo + '#administracion');
  await page.waitForSelector('.subtabs');
  const CLARO = 'rgb(238, 241, 246)', OSCURO = 'rgb(14, 19, 29)';
  const fondo = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const temaPuesto = () => page.evaluate(() => [document.documentElement.getAttribute('data-tema'), localStorage.getItem('plataforma-tema')]);
  const paleta = () => page.evaluate(() => {
    const e = getComputedStyle(document.documentElement);
    return ['--fondo', '--superficie', '--tinta', '--tinta-2', '--linea', '--accion', '--accion-tinta', '--accion-suave', '--carcasa', '--apagada', '--borde-carcasa', '--sobre-carcasa', '--sobre-carcasa-2',
      '--verde', '--ambar', '--rojo', '--estrella', '--rojo-texto', '--verde-suave', '--ambar-suave', '--rojo-suave'].map(k => e.getPropertyValue(k).trim()).join(' ') + ' ' + e.colorScheme;
  });
  const muestras = () => page.$$eval('.tema-muestra', l => l.map(e => getComputedStyle(e).backgroundColor));
  igual([await fondo(), await temaPuesto()], [CLARO, [null, null]], 'con el equipo en modo oscuro, la aplicación abre en claro');
  await page.click('#btn-configuracion');
  await page.waitForSelector('.config');
  igual([await txt('.config h1'), await txt('#config-volver'), await page.getAttribute('#btn-configuracion', 'aria-current')], ['Configuración', 'Volver a Administración', 'page'], 'Configuración se abre desde la barra y sabe a dónde volver');
  igual(await page.locator('.roles a[aria-current="page"]').count(), 0, 'en Configuración ninguna vista queda marcada');
  igual(await page.$$eval('.temas input', l => l.map(i => i.value + (i.checked ? ' elegido' : ''))), ['claro elegido', 'oscuro', 'telefono'], 'ofrece tres apariencias y arranca en claro');
  igual(await page.$$eval('.tema-nombre', l => l.map(e => e.textContent)), ['Claro', 'Oscuro', 'Automático'], 'con sus nombres');
  igual(await muestras(), [CLARO, OSCURO, CLARO, OSCURO], 'cada muestra tiene los colores de su apariencia: claro, oscuro y mitad y mitad');
  igual(await page.locator('.config h2', { hasText: 'Tu cuenta' }).count() + await page.locator('.config h2', { hasText: 'Instalación' }).count(), 0, 'la demo no tiene cuenta ni instalación');
  const clara = await paleta();
  await cap('25-configuracion');
  await page.check('#tema-oscuro');
  igual([await fondo(), await temaPuesto(), await page.isChecked('#tema-oscuro')], [OSCURO, ['oscuro', 'oscuro'], true], 'elegir Oscuro cambia la aplicación en el momento y queda guardado en el equipo');
  igual(await page.evaluate(() => document.activeElement && document.activeElement.id), 'tema-oscuro', 'y el foco sigue en la opción elegida');
  igual(await muestras(), [CLARO, OSCURO, CLARO, OSCURO], 'las muestras no cambian con la apariencia puesta');
  const oscura = await paleta();
  igual(oscura === clara, false, 'la paleta oscura es otra');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.config');
  igual([await fondo(), await page.isChecked('#tema-oscuro'), await txt('#config-volver')], [OSCURO, true, 'Volver a Colaborador'], 'al volver a abrir sigue en oscuro');
  await cap('22-oscuro-configuracion');
  const otra = await ctx.newPage();
  await otra.goto(archivo + '#configuracion', { waitUntil: 'domcontentloaded' });
  await otra.waitForSelector('.config');
  await otra.check('#tema-telefono');
  await page.waitForFunction(() => document.documentElement.getAttribute('data-tema') === 'telefono');
  igual([await page.isChecked('#tema-telefono'), await temaPuesto()], [true, ['telefono', 'telefono']], 'si la apariencia se cambia en otra pestaña, esta la toma');
  await otra.close();
  igual([await fondo(), await paleta() === oscura], [OSCURO, true], 'Automático en un equipo en modo oscuro se ve igual que Oscuro');
  await page.emulateMedia({ colorScheme: 'light' });
  igual([await fondo(), await paleta() === clara], [CLARO, true], 'y en un equipo en modo claro, igual que Claro');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.focus('#tema-telefono');
  await page.keyboard.press('ArrowLeft');
  igual([await page.isChecked('#tema-oscuro'), await temaPuesto()], [true, ['oscuro', 'oscuro']], 'también se elige con las flechas del teclado');

  // Tema oscuro en las pantallas con más color
  await page.goto(archivo + '#administracion');
  await page.waitForSelector('.subtabs');
  await page.click('#adm-cronograma');
  await page.waitForSelector('.grilla');
  await page.click('#sem-sig');
  await cap('22-oscuro-cronograma');
  await page.click('#adm-feriados');
  await cap('23-oscuro-feriados');
  await page.click('#adm-preliquidacion');
  await cap('24-oscuro-preliquidacion');

  // De Configuración a lo que es de la empresa, y de vuelta a la vista de la que se vino
  await page.click('#btn-configuracion');
  await page.waitForSelector('.config');
  await page.check('#tema-claro');
  igual([await fondo(), await temaPuesto(), await paleta() === clara], [CLARO, [null, null], true], 'volver a Claro no deja nada guardado');
  igual(await page.$$eval('.lista-ir b', l => l.map(e => e.textContent)), ['Reglas', 'Feriados', 'Sueldos'], 'lo que es de toda la empresa se alcanza desde Configuración');
  await page.setViewportSize({ width: 1320, height: 500 });
  await page.evaluate(() => window.scrollTo(0, 400));
  igual(await page.evaluate(() => window.scrollY > 0), true, 'la página de Configuración quedó desplazada');
  await page.click('#ir-reglas');
  await page.waitForSelector('#adm-reglas[aria-current="true"]');
  igual([await page.evaluate(() => location.hash), await txt('.pagina .seccion h2 >> nth=0'), await page.evaluate(() => window.scrollY)], ['#administracion', 'Reglas del semáforo', 0], 'Reglas abre esa pestaña de Administración desde arriba');
  await page.setViewportSize({ width: 1320, height: 900 });
  await page.click('.roles a[href="#supervisor"]');
  await page.waitForSelector('.roles a[href="#supervisor"][aria-current="page"]');
  await page.click('#btn-configuracion');
  await page.waitForSelector('.config');
  igual(await txt('#config-volver'), 'Volver a Supervisor', 'Configuración recuerda la vista de la que se vino');
  await page.click('#config-volver');
  await page.waitForSelector('.roles a[href="#supervisor"][aria-current="page"]');
  igual([await txt('.titulo-pagina h1'), await page.evaluate(() => location.hash), await page.getAttribute('#btn-configuracion', 'aria-current')], ['Supervisión', '#supervisor', null], 'y vuelve a ella');

  // Configuración en el celular
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(archivo + '#configuracion');
  await page.waitForSelector('.config');
  const nombresEntran = () => page.$$eval('.tema-nombre', l => l.every(e => { const a = e.getBoundingClientRect(), b = e.closest('.tema-tarjeta').getBoundingClientRect(); return a.left >= b.left + 1 && a.right <= b.right - 1; }));
  igual([await sinDesborde(), await nombresEntran()], [true, true], 'configuración sin desborde horizontal en celular');
  await cap('26-celular-configuracion', { fullPage: true });
  await page.setViewportSize({ width: 320, height: 640 });
  igual([await sinDesborde(), await nombresEntran()], [true, true], 'y en un teléfono angosto también entra');
  await page.goto(archivo + '#colaborador');
  await page.waitForSelector('.telefono');
  igual(await sinDesborde(), true, 'la barra con Configuración no desborda en un teléfono angosto');

  // Cronograma de la semana del colaborador
  const etiquetasTabs = () => page.$$eval('.tabs button span', l => l.map(e => e.textContent + (e.scrollWidth <= e.parentElement.clientWidth ? '' : ' (no entra)')));
  igual(await etiquetasTabs(), ['Hoy', 'Cronograma', 'Mis jornadas', 'Novedades', 'Capacitación'], 'cinco pestañas que entran en un teléfono angosto');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#reloj-reiniciar');
  await page.click('#tab-cronograma');
  const luces = () => page.$$eval('.sem-carcasa .luz', l => l.map(e => e.getAttribute('aria-label')));
  const semana = async () => [await txt('.semana-c b'), await txt('.semana-c p span')];
  igual(await semana(), ['Esta semana', 'Del 23 al 29 de noviembre'], 'el cronograma abre en la semana actual');
  igual(await luces(), ['Lunes 23: cumplido', 'Martes 24: en revisión', 'Miércoles 25: con demora', 'Jueves 26: cumplido con hora extra', 'Viernes 27: en curso', 'Sábado 28: sin turno', 'Domingo 29: sin turno'],
    'una luz por día: verde lo cumplido, amarillo la demora, y lo que no terminó se distingue');
  igual(await page.locator('.lista-semana .fila').count(), 7, 'y el detalle de los siete días');
  contiene(await page.locator('.lista-semana .fila', { hasText: 'Miércoles 25' }).textContent(), '08:00 a 14:00, Sede Centro. Llegada 9 min tarde', 'cada día con sus horarios, su sede y cómo quedó');
  contiene(await txt('.lista-semana .fila[aria-current="date"]'), 'Viernes 27Hoy', 'el día de hoy se distingue');
  igual(await txt('.lista-semana .fila >> nth=5'), 'Sábado 28Sin turnos', 'los días sin turno lo dicen');
  igual(await txt('.cronograma-c .nota'), 'Llegaste tarde el miércoles 25. Con 2 llegadas tarde en la semana hay advertencia: el resto de la semana, a horario.', 'con una llegada tarde, avisa antes de que haya advertencia');
  await cap('27-cronograma', telefono);
  await page.click('#sc-sig');
  igual(await semana(), ['La semana que viene', 'Del 30 de noviembre al 6 de diciembre'], 'pasa a la semana que viene');
  igual(await luces(), ['Lunes 30: por venir', 'Martes 1: por venir', 'Miércoles 2: por venir', 'Jueves 3: por venir', 'Viernes 4: por venir', 'Sábado 5: sin turno', 'Domingo 6: sin turno'], 'lo que viene queda en gris, según sus asignaciones');
  contiene(await page.locator('.lista-semana .fila', { hasText: 'Miércoles 2' }).textContent(), '15:00 a 18:00, Sede Parque. Por venir', 'con cada turno de cada sede');
  await page.click('#sc-hoy');
  await page.click('#sc-ant');
  igual(await semana(), ['La semana pasada', 'Del 16 al 22 de noviembre'], 'y vuelve a la semana pasada');
  for (let i = 0; i < 6; i++) if (await page.locator('#sc-ant').count()) await page.click('#sc-ant');
  igual([(await semana())[1], await page.locator('#sc-ant').count()], ['Del 2 al 8 de noviembre', 0], 'hasta la primera semana con turnos');
  await page.click('#sc-hoy');

  // La segunda llegada tarde de la semana da una advertencia
  await page.click('#tab-hoy');
  await page.click('#btn-abrir-cierre');
  await page.check('#cierre-ok');
  await page.click('#btn-cerrar');
  await page.click('#btn-proximo');
  await hora('15:12');
  await page.click('#btn-entrada');
  contiene(await txt('.pantalla'), 'Entrada con 12 min de demora', 'Marta llega 12 minutos tarde a su segundo turno');
  await page.click('#tab-cronograma');
  igual(await txt('.cronograma-c .nota.falta'), 'Advertencia por demoras. Esta semana llegaste tarde 2 días: miércoles 25 y viernes 27.', 'con la segunda llegada tarde de la semana aparece la advertencia');
  igual((await luces())[4], 'Viernes 27: con demora', 'y el viernes queda en amarillo');
  await cap('28-cronograma-advertencia', telefono);
  await page.setViewportSize({ width: 1320, height: 900 });
  await page.goto(archivo + '#supervisor');
  await page.waitForSelector('.titulo-pagina h1');
  const advSup = page.locator('.seccion', { has: page.locator('h2', { hasText: 'Advertencias por demoras' }) });
  igual(await advSup.locator('.renglon').count(), 1, 'supervisión ve la advertencia');
  contiene(await advSup.textContent(), 'Marta GiménezLlegó tarde miércoles 25 (9 min) y viernes 27 (12 min).', 'con los días y las demoras');
  await page.goto(archivo + '#administracion');
  await page.waitForSelector('.subtabs');
  await page.click('#adm-reglas');
  igual(await page.inputValue('#p-advertencia'), '2', 'la cantidad de llegadas tarde para la advertencia está en Reglas');
  await page.fill('#p-advertencia', '3');
  await page.locator('#p-advertencia').blur();
  await page.goto(archivo + '#supervisor');
  await page.waitForSelector('.titulo-pagina h1');
  igual(await advSup.count(), 0, 'con 3, Marta todavía no tiene advertencia');
  await page.goto(archivo + '#administracion');
  await page.waitForSelector('.subtabs');
  await page.click('#adm-reglas');
  await page.fill('#p-advertencia', '9');
  await page.locator('#p-advertencia').blur();
  igual(await txt('#aviso'), 'Usá un número entre 1 y 7.', 'acepta de 1 a 7 llegadas tarde por semana');
  await page.fill('#p-advertencia', '2');
  await page.locator('#p-advertencia').blur();

  // Administración ve la semana de cada persona, igual que en su teléfono
  await page.click('#adm-cronograma');
  igual([await page.getAttribute('#cv-sede', 'aria-pressed'), await page.locator('#grilla-seccion').count()], ['true', 1], 'el cronograma de administración abre por sede');
  await page.click('#cv-persona');
  await page.waitForSelector('#crono-persona');
  igual([await page.getAttribute('#cv-persona', 'aria-pressed'), await page.inputValue('#cp-persona'), await txt('#crono-persona > .sub')], ['true', 'c1', 'Así lo ve Marta:'], 'por persona arranca con la primera que tiene turnos');
  igual(await luces(), ['Lunes 23: cumplido', 'Martes 24: en revisión', 'Miércoles 25: con demora', 'Jueves 26: cumplido con hora extra', 'Viernes 27: con demora', 'Sábado 28: sin turno', 'Domingo 29: sin turno'],
    'con las mismas luces que Marta ve en su teléfono');
  igual(await txt('#crono-persona .nota.falta'), 'Advertencia por demoras. Esta semana llegaste tarde 2 días: miércoles 25 y viernes 27.', 'y el mismo aviso');
  await page.click('#sc-sig');
  igual([await txt('#crono-persona .semana-c b'), (await luces())[0]], ['La semana que viene', 'Lunes 30: por venir'], 'puede mirar lo que le toca la semana que viene');
  await page.selectOption('#cp-persona', 'c3');
  igual([await txt('#crono-persona > .sub'), await txt('#crono-persona .semana-c b')], ['Así lo ve Lucía:', 'Esta semana'], 'al cambiar de persona vuelve a la semana actual');
  await cap('30-cronograma-por-persona', { fullPage: true });
  await page.click('#cv-sede');
  igual(await page.locator('#grilla-seccion').count(), 1, 'y vuelve a la grilla por sede');

  await browser.close();
  if (errores.length) { mal += errores.length; console.log('Errores en la página:\n' + errores.join('\n')); }
  console.log(ok + ' correctas, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})().catch(e => { console.error('ERROR', e); process.exit(1); });
