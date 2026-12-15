# Plataforma de trabajo

Sistema de gestión para una empresa de limpieza y mantenimiento: fichaje verificado del personal por sede, control
de jornadas con semáforo, novedades, cronograma de cobertura, licencias, feriados y preliquidación.

De las mismas fuentes salen dos versiones:

- **La real**, la que se publica. Cada persona ingresa con su DNI y su clave, los datos se guardan en el servidor y
  el fichaje se verifica con el código de la sede, la ubicación y el teléfono.
- **La demo**, un solo archivo con datos de ejemplo que se guardan en el navegador. Sirve para mostrar el recorrido
  sin cuentas ni servidor.

## Qué hay en cada carpeta

| Carpeta | Contenido |
| --- | --- |
| `src/` | Las fuentes: plantilla, estilos, reglas (`logica.js`), la planilla de Excel (`planilla.js`), pantallas (`vistas.js`), todo lo que habla con el servidor (`real.js`), la apariencia elegida en cada equipo (`tema.js`) y lo que hace instalable al sitio (`sitio.js`, `sw.js`, `manifest.webmanifest`, tipografía). |
| `sitio/` | La versión real, lista para publicar. La genera `armar.py`: no se edita a mano. |
| `supabase/` | La base de datos: `migraciones/` (tablas y funciones, en orden), `pruebas/` y `config.json` (dirección del proyecto y llave pública). En `functions/ubicacion/`, la función que convierte el enlace de Compartir de Google Maps en coordenadas; en `functions/avisos/`, la que manda los avisos al teléfono. |
| `pruebas/` | Pruebas automáticas de las reglas, de la demo, de la versión real y de la instalación, y el servidor de pruebas. |

## Cómo se arma

```
python3 armar.py
```

Genera `sitio/` y también `index.html` en la raíz, que es la demo en un solo archivo para verla como artefacto en
Claude (ese archivo no se sube). Pide Python 3. Con Pillow instalado (`pip install pillow`) vuelve a dibujar los
íconos; sin Pillow conserva los que ya están.

Después de cambiar algo en `src/` hay que armar de nuevo y subir `sitio/` junto con las fuentes.

## Cómo se prueba

```
node pruebas/logica.test.js     # reglas: semáforo, turnos de noche, feriados, topes, cobertura
node pruebas/navegador.js       # la demo, recorrida en el navegador
node pruebas/real.js            # la versión real, recorrida en el navegador contra el servidor de pruebas
node pruebas/sitio.js           # instalación, arranque sin conexión y cabeceras del hosting
```

Las tres últimas usan [Playwright](https://playwright.dev) y Chrome. Si Chrome no está en `/usr/bin/google-chrome`,
indicar la ruta con la variable `CHROME`.

GitHub corre las cuatro solas con cada cambio que se sube (`.github/workflows/pruebas.yml`) y revisa que `sitio/` esté
armado con las fuentes de ese cambio. Si algo falla, el cambio queda marcado en rojo y las capturas quedan para mirar.

`pruebas/real.js` no toca la base de verdad: levanta `pruebas/servidor-falso.js`, que contesta igual que el servidor
real con los datos en memoria. Ese mismo servidor sirve para mirar la versión real en la computadora:

```
node pruebas/servidor-falso.js
```

Muestra la dirección para abrir y un código de primera configuración de prueba.

La base tiene su propia prueba, `supabase/pruebas/base.sql`: un solo bloque que crea datos, recorre los casos y
deshace todo al terminar. Está escrita para una base vacía; `sueldos.sql`, `superadmin.sql`, `supervision.sql`,
`administracion.sql`, `pedidos.sql`, `comunicados.sql`, `avisos.sql`, `fotos.sql`, `diferido.sql`, `legajo.sql` y
`reemplazos.sql` sirven con la base en uso.

## Cómo se publica

En cualquier hosting de archivos estáticos, con estos dos datos:

- Carpeta de salida: `sitio`
- Comando de armado: ninguno

Lo que está en la rama `main` es lo que queda publicado. El sitio pide conexión segura (HTTPS): sin ella el teléfono
no deja usar la cámara ni la ubicación, ni instalar la aplicación.

## Cómo se pone en marcha

1. Quien administra el sistema genera un **código de primera configuración**, que sirve una sola vez.
2. Con ese código, el dueño abre el sitio y crea la cuenta de administración con su DNI y una clave. Esa cuenta es
   el superadministrador: nadie más la puede dar de baja ni cambiarle el rol, los datos o la clave.
3. En Administración: carga las sedes con su ubicación (se pega el enlace que da Google Maps al tocar Compartir),
   define la clave inicial, da de alta a las personas y carga las asignaciones.
4. En cada sede que use pantalla: Administración pide un código de vinculación, y en la tablet o computadora de la
   sede se abre el sitio terminado en `#pantalla` y se escribe ese código.

## Cómo se vincula la pantalla de una sede

En Administración, pestaña Sedes, la sede tiene que estar en «QR que cambia» (una sede con QR impreso o solo ubicación
se pasa con el botón «Pasar a QR que cambia»). «Vincular una pantalla» muestra un QR y un código de ocho números que
valen 15 minutos. En la tablet o computadora que queda en la sede se abre la cámara y se apunta a ese QR: se abre la
pantalla de la sede con el código puesto, se le pone un nombre y se toca Vincular. Sin cámara, se entra a la dirección
del sitio terminada en `#pantalla` y se escribe el código.

## Cómo se verifica un fichaje

Cada sede elige una de tres formas:

- **Pantalla en la sede** (la recomendada). Muestra un QR y un código de seis números que cambian cada 30 segundos.
  La persona lee el QR o escribe el código. Una foto del código deja de servir en menos de un minuto y medio.
- **QR impreso**. Siempre el mismo. Sirve donde no se puede dejar una pantalla, pero una foto del cartel también
  funciona: por eso pesa más lo que sigue.
- **Solo ubicación**. El fichaje se acepta si el teléfono está dentro del radio de la sede.

En los tres casos el servidor pone la hora y guarda la ubicación del teléfono y qué teléfono fue. Fichar lejos de la
sede, desde un teléfono que no es el habitual o desde el de otra persona no bloquea: queda en «Fichajes para revisar»
y supervisión lo da por bueno o lo anula.

## Cómo se lee la preliquidación

- **Previsto del mes**: lo que le toca a cada asignación si cumple todos sus turnos. Sale de los turnos ya
  registrados más los que faltan según la asignación de hoy, así que aparece apenas se carga un horario.
- **Avance**: lo cumplido sobre lo previsto. La marca de la barra muestra dónde debería ir con los turnos ya cerrados.
- **Desvíos**: lo que faltó (inasistencias, llegadas o salidas fuera de la tolerancia), la hora extra verificada y
  lo que espera revisión de supervisión.
- Se puede mirar el mes en curso, el cerrado y el que viene. **Descargar planilla de Excel** baja el resumen por
  asignación con una columna para ajustes, el detalle turno por turno y las referencias.

Por hora, el importe son las horas por el valor hora, más el recargo de feriado. En lo fijo es el monto mensual (o la
parte que le toca si la asignación no cubre todo el mes) y avanza con las horas cumplidas: sirve de control, la
liquidación va según convenio. Los minutos de menos dentro de la tolerancia no se descuentan, y la hora extra figura
en horas, sin importe, hasta que se defina su valor.

## Cronograma del colaborador

La pestaña Cronograma muestra la semana de cada persona: los turnos que ya pasaron con su luz del semáforo y los que
vienen en gris, según sus asignaciones. Si en la semana llegó tarde dos días (se cambia en Reglas), ve una advertencia,
y supervisión también la ve en su pantalla.

Debajo de la semana, **Pedir días**: vacaciones, un franco, una licencia o un cambio de turno. Supervisión los ve arriba
de su pantalla y aprueba o no, con una respuesta. Al aprobarse, vacaciones, franco y licencia quedan cargados como
ausencia; un cambio de turno se carga después en Asignaciones.

En Mis jornadas, **Tu mes hasta hoy**: horas que cuentan para la liquidación, turnos, faltas y llegadas tarde. Si la
persona tiene categoría y hay regla de presentismo, ve si lo conserva o lo perdió.

## Supervisión en el teléfono

La vista de supervisión empieza por lo urgente: **Ahora en las sedes** muestra, sede por sede, quién no llegó y los
fichajes para revisar. Después vienen los pedidos de días y el **Equipo de hoy**, una lista por sede con sus luces y un
resumen (cuántos trabajan, cuántos no ingresaron, cuántos vienen). Lo demás está en **Seguimiento**: en el teléfono
arranca plegado y cada parte dice cuántas cosas tiene; en la computadora arranca abierto. Lo que se abre o se pliega
queda así en ese equipo.

## Quién cubre una falta

Cuando alguien no llega o tiene una ausencia hoy, en lo urgente y en el equipo de hoy aparece **Buscar quién cubra**. La
aplicación propone a quien está libre en ese horario, contando el traslado entre sedes: primero quien ya trabaja en esa
sede, después quien no pasaría su tope del día y quien está más cerca, y dice por qué aparece cada persona. Supervisión
ajusta el horario (arranca desde que alguien alcanza a llegar hasta el fin del turno) y le ofrece el turno a una o a
varias personas. A cada una le llega la propuesta arriba de su día (y en el teléfono, si activó los avisos): la primera
que acepta se queda con el turno y lo ficha como siempre. Quien cubre cobra por hora lo que vale una hora del turno que
cubre; administración lo puede cambiar en Asignaciones, donde el reemplazo figura con su fecha y a quién cubrió. Una
propuesta sin respuesta vence a la hora en que empieza. Supervisión la puede retirar antes, y cancelar un reemplazo
aceptado mientras no empezó: a la persona le llega el aviso.

## Comunicados al equipo

En Supervisión, Seguimiento, **Comunicados**: un mensaje para todo el personal o para una sede. Cada persona con turnos
ahí lo ve arriba de su día, en el teléfono, hasta que toca «Entendido», y lo puede volver a leer en Novedades. Quien lo
mandó ve quién lo leyó y quién falta. Si hubo un error, se retira: deja de verse para quien no lo leyó.

## Fichar sin señal

En un sótano o una sede sin señal, la aplicación abre igual con el día de la persona (lo último que bajó con conexión) y
deja fichar con el código o el QR de la sede. La marca queda guardada en el teléfono con su hora y se manda sola cuando
vuelve la señal. El servidor la comprueba como si fuera en el momento: el código tiene que ser el que mostraba la
pantalla a esa hora. Lo que no se puede comprobar (un código equivocado, el reloj del teléfono corrido, lejos de la sede)
no se pierde: va a «Fichajes para revisar» de supervisión, con el motivo. Lo guardado hace más de tres días ya no entra.

## Novedades con fotos y lector de QR

- Al mandar una novedad se pueden sumar hasta 3 fotos, sacadas en el momento o elegidas de la galería. El teléfono las
  achica antes de mandarlas (y les saca los datos que agrega la cámara, como dónde se sacó). Las ven quien mandó la
  novedad, supervisión y administración, con «Ver la foto».
- Para fichar, la aplicación lee el QR con la cámara en cualquier teléfono, también en iPhone. Donde el navegador no
  trae lector propio, la aplicación baja el suyo la primera vez que abre la cámara.

## Supervisión: horas a mano, historial y claves

- Si a alguien no le anduvo el teléfono, supervisión carga la entrada y la salida a mano, con un motivo, desde
  Inasistencias («Trabajó: cargar horas») o desde el detalle del turno en el tablero. Nunca pisa una marca hecha por la
  persona, queda registrado quién la cargó y se puede deshacer desde Últimas resoluciones.
- Historial de una persona: los últimos seis meses, mes por mes, con las advertencias, lo último que pasó y las
  novedades que mandó.
- Desde el historial, supervisión restablece la clave de un colaborador: ve una clave provisoria de 8 números una sola
  vez, y la persona elige una nueva al entrar. La clave de supervisión y la de administración se restablecen desde
  Personas.

## Administración: alta desde una planilla, registro y copia

- Alta de varias personas: en Personas, «Bajar la planilla modelo», completar una fila por persona (una por sede si
  trabaja en más de una) y «Subir la planilla completa». La aplicación muestra fila por fila lo que va a cargar y lo que
  hay que corregir; con un error no se carga nada. Cada persona entra con su DNI y la clave inicial.
- Registro: quién hizo cada cambio y cuándo, de lo más nuevo a lo más viejo, con lo que resolvió supervisión.
- Copia de los datos: en Registro, «Descargar una copia en Excel» baja una hoja por tema para guardar fuera de la
  plataforma, con los pedidos de días y los comunicados. Tiene DNI y ubicaciones. No reemplaza las copias diarias de
  Supabase.

## Tablero, informe para cada cliente y novedades para el estudio

- **Tablero** (la primera pestaña de Administración): arriba, lo que hay que mirar ya, cada cosa con un botón para ir
  adonde se resuelve. Después, cómo viene el mes: quiénes trabajan ahora contra lo que pide el contrato, la cobertura,
  las faltas, las horas extra y lo cumplido contra lo previsto, en total y sede por sede.
- **Informe para cada cliente**: en el Tablero se elige la sede y el mes y se descarga un Excel con las horas de
  servicio que pide el contrato contra las cubiertas, día por día, cada ausencia y cómo se cubrió, y las novedades de la
  sede. Las ausencias van sin nombres ni motivos, para mandarlo tal cual.
- **Novedades para el estudio**: en Preliquidación, junto a la planilla, un Excel con una fila por persona (DNI, horas,
  horas extra, faltas, llegadas tarde, ausencias y presentismo) y el detalle. El formato se ajusta a lo que pida el
  estudio contable.

## Legajo y capacitación

- **Legajo**: en Administración, Personas, botón Legajo. CUIL (se revisa que esté bien escrito), contacto de emergencia,
  talles y los documentos con su vencimiento, una nota y hasta dos fotos. Cada documento avisa 30 días antes de vencer y
  el día que vence, a administración y a la persona, y el Tablero lo muestra. Cada persona ve su legajo en Configuración
  y actualiza su contacto y sus talles; supervisión ve el contacto y los talles en el historial. Nada de salud hasta la
  consulta legal.
- **Capacitación**: en el teléfono del colaborador, los tres cursos con su título. El material se sube cuando esté.

## Sueldos

En Administración, pestaña Sueldos: el convenio, sus categorías con el básico y el no remunerativo, la regla de
antigüedad y la de presentismo, y la categoría y la fecha de ingreso de cada persona. La preliquidación suma a cada
persona con categoría su antigüedad y su presentismo (que se pierde con las faltas o llegadas tarde que diga la regla),
y la planilla trae una hoja Por persona con el total a liquidar. Lo no remunerativo se guarda, pero todavía no se suma.

## Configuración y apariencia

**Configuración** está en la barra de arriba, al lado de Salir, para todas las personas:

- **Apariencia**: Claro, Oscuro o Automático (igual que el teléfono o la computadora). La aplicación abre en claro
  aunque el equipo esté en modo oscuro. Lo que se elige queda guardado en ese equipo, no en la cuenta: en otro
  teléfono se elige de nuevo.
- **Tu cuenta**: nombre, rol y Cambiar clave.
- **Tu legajo**: el contacto de emergencia y los talles, que cada persona mantiene al día. El CUIL y los documentos los
  carga administración.
- **Avisos**: se activan en cada teléfono o computadora y llegan aunque la aplicación esté cerrada. Quien trabaja
  recibe uno media hora antes de su turno y otro si pasaron 10 minutos sin registrar la entrada; supervisión, quién no
  la registró; administración, si la pantalla de una sede deja de conectarse o si se frena el proceso que arma los
  turnos de cada día. Al tocar un aviso se abre la aplicación donde hay que mirar. En iPhone llegan solo con la
  aplicación instalada (Compartir, Agregar a inicio). «Mandarme un aviso de prueba» sirve para revisar ese equipo.
- **Instalación**: cómo instalarla en ese equipo, con el botón Instalar cuando el navegador lo ofrece.
- **De la empresa**, solo para administración: accesos a Reglas, Feriados, Sueldos, Sedes y Personas.

## Seguridad

- Las tablas viven en un esquema que la API no expone. La aplicación solo puede llamar a funciones, y cada función
  revisa quién llama y qué rol tiene. El asesor de seguridad de Supabase avisa que esas funciones corren con permisos
  propios (`SECURITY DEFINER`): es a propósito, son la única puerta de entrada.
- Las cuentas se crean solo desde Administración. El DNI se guarda en el servicio de ingreso como una dirección que
  no existe, así que nunca se manda un correo y nadie puede pedir una clave nueva por mail.
- El sitio publicado solo acepta código de sus propios archivos y solo puede hablar con su servidor de datos
  (cabeceras en `sitio/_headers`).
- `supabase/config.json` lleva la llave pública, que está pensada para ir en la aplicación. Las llaves privadas del
  proyecto no van en este repositorio.
- Con la protección de claves filtradas de Supabase activada (plan Pro, en Authentication, proveedor Email), nadie puede
  elegir una clave que apareció en filtraciones de otros sitios: la aplicación lo explica en castellano.
- Las llaves de los avisos al teléfono las genera el propio servidor y quedan guardadas en su caja fuerte (Vault): la
  que firma los avisos y la que usa la base para llamar a la función que los manda. No las ve nadie.

## Qué falta

- Preliquidación de meses anteriores al último cerrado.
- Definiciones del negocio: liquidación de lo fijo según convenio, valor de la hora extra, descuento por inasistencia
  y pago del traslado entre sedes. Y confirmar las reglas de la preliquidación que hoy están en uso, y la del pago de
  un reemplazo (por hora, al valor de la hora del turno que cubre).
- Cargar el convenio de SOTELSYM (CCT 144/90) y ajustar con él la antigüedad, el presentismo, lo no remunerativo y la
  jornada parcial.

## Licencias de terceros

- La tipografía Overpass se distribuye bajo SIL Open Font License 1.1 (`src/tipografia/LICENCIA-Overpass.txt`).
- El generador de QR es `qrcode-generator` de Kazuhiko Arase, bajo licencia MIT (`src/terceros/qrcode-generator.js`).
- El lector de QR es `jsQR` 1.4.0 de Cosmo Wolfe y Jefff Nelson, bajo Apache License 2.0 (`src/terceros/jsQR.js`, licencia en
  `src/terceros/LICENCIA-jsQR.txt`, que también se publica en `sitio/terceros/`).
