# Plataforma de trabajo

Sistema de gestión de una empresa de limpieza y mantenimiento de Mendoza, Argentina: fichaje verificado del personal
por sede, control de jornadas con semáforo, novedades, cronograma de cobertura, licencias, feriados y preliquidación.
Hay dos versiones que salen de las mismas fuentes: la real, que se publica en desarrollo.site y guarda los datos en
Supabase, y una demo con datos de ejemplo. El dueño no es programador: explicar cada cambio por lo que ve la persona
que usa la aplicación, no por el código.

## Comandos

- Armar: `python3 armar.py`. Genera `sitio/` (la versión real, lo que publica el hosting) e `index.html` (la demo en un
  solo archivo, para el artefacto de Claude; no se sube). Correrlo después de cualquier cambio en `src/` y subir `sitio/`
  con las fuentes.
- Reglas: `node pruebas/logica.test.js`
- Demo en el navegador: `node pruebas/navegador.js` (Playwright y Chrome; `CHROME` cambia la ruta)
- Versión real en el navegador: `node pruebas/real.js` (contra el servidor de pruebas; no toca Supabase)
- Instalación, arranque sin conexión y cabeceras del hosting: `node pruebas/sitio.js`
- Base de datos: `supabase/pruebas/base.sql` es un solo bloque que se corre con el conector de Supabase y deshace todo
  lo que hizo; el resultado llega en el mensaje de error final. Está escrito para una base vacía: con la base en uso
  falla desde la primera configuración. `supabase/pruebas/sueldos.sql` (sueldos y la regla de la advertencia),
  `supabase/pruebas/superadmin.sql` (resguardos del superadministrador), `supabase/pruebas/supervision.sql` (horas
  cargadas a mano, clave provisoria e historial), `supabase/pruebas/administracion.sql` (registro, copia y alta desde una
  planilla), `supabase/pruebas/pedidos.sql` (pedidos de días y regla del presentismo), `supabase/pruebas/comunicados.sql`
  (comunicados y la copia con pedidos y comunicados), `supabase/pruebas/avisos.sql` (qué avisos al teléfono se preparan,
  para quién, y cómo queda cada uno), `supabase/pruebas/fotos.sql` (fotos en las novedades: límites y quién las ve) y
  `supabase/pruebas/diferido.sql` (fichajes guardados sin señal), `supabase/pruebas/legajo.sql` (legajo, documentos y
  sus avisos) y `supabase/pruebas/reemplazos.sql` (quién cubre una falta) sí sirven con la base en uso: crean sus
  personas de prueba dentro de la misma transacción.
- Para mirar la versión real en esta computadora: `node pruebas/servidor-falso.js` y abrir la dirección que muestra.

Antes de subir un cambio tienen que pasar las cuatro pruebas de `pruebas/`. GitHub las vuelve a correr solas con cada
cambio que se sube (`.github/workflows/pruebas.yml`, con el Chrome del equipo de GitHub) y además revisa que `sitio/`
esté armado con las fuentes de ese cambio: si algo falla, el cambio queda marcado en rojo y deja las capturas.

## Cómo está hecho

- JavaScript sin framework. Las piezas de terceros están en `src/terceros/`: el generador de QR y el lector de QR (jsQR
  1.4.0, Apache 2.0, sin tocar). Cada uno se arma como archivo aparte con su huella (`CONFIG.qr` y `CONFIG.lector`) y se
  baja recién cuando hace falta. El lector no se guarda de antemano en el teléfono: lo baja solo el equipo que no trae uno.
- `src/logica.js`: reglas, datos de ejemplo y acciones, sin tocar el DOM. Se prueba en Node y es la referencia de las reglas.
- `src/planilla.js`: arma un archivo de Excel (.xlsx) en el navegador, sin librerías: un zip sin comprimir con las
  partes mínimas. Tampoco toca el DOM. `pruebas/planilla-leer.js` vuelve a leer ese archivo en las pruebas. También lee
  la planilla que sube administración (`leerFilas`): la primera hoja de un .xlsx guardado por Excel (comprimido, se abre
  con `DecompressionStream`) o un .csv con punto y coma o comas, en UTF-8 o como lo guarda Excel en Windows.
- `src/vistas.js`: dibuja con plantillas y delega los eventos por atributos (`data-a`, `data-form`, `data-draft`).
  `REAL` vale true en el sitio publicado, donde existe `CONFIG`, y false en la demo. Las vistas van por la dirección:
  `#colaborador`, `#supervisor`, `#administracion` y `#configuracion`, que la tienen todos los roles.
- `src/tema.js`: pone la apariencia elegida (`data-tema` en `<html>`) antes de dibujar. En la demo va dentro de la
  página; en el sitio es un archivo aparte (`tema.<huella>.js`), porque ahí no se admite código dentro de la página.
- `src/real.js`: solo la versión real. Ingreso con DNI, llamadas al servidor, fichaje (código, QR, ubicación y teléfono),
  pantalla de la sede (`#pantalla`), personas y sedes. En el fichaje, `abrirCamara` usa el lector de QR del navegador
  (`BarcodeDetector`) donde existe y si no `lectorPropio` (jsQR, con el cuadro achicado a 640 px). Cada cambio corre
  primero sobre una copia del estado con las reglas de `logica.js`, después va al servidor, y la pantalla se vuelve a
  dibujar con el estado que el servidor devuelve.
  `cambiosAdmin` arma lo que cambió y `aplicarAdmin` lo reparte: lo de `CLAVES_SUELDOS` (pestaña Sueldos y la regla
  de la advertencia) va a `admin_sueldos`; lo demás, a `admin_aplicar`. La pantalla se vincula también desde un QR que
  abre `#pantalla=<código>`: el código se saca de la dirección apenas se lee.
- `src/plantilla.html`: lo que va entre `<!--DEMO-->` y `<!--/DEMO-->` es solo de la demo; lo que va dentro de
  `<!--REAL … REAL-->`, solo de la versión real.
- `src/sitio.js`, `src/sw.js`, `src/manifest.webmanifest`: instalación en el teléfono y arranque sin conexión.
  `window.instalacion` le dice a Configuración si este equipo puede instalarla. El service worker solo guarda lo que
  llegó bien (nunca una página en lugar de un archivo) y se instala todo o nada; `sitio/404.html` hace que el hosting
  conteste 404 a lo que no existe en vez de la página principal.
- `supabase/migraciones/`: la base. Todo vive en el esquema `dem`, que la API no expone. La aplicación solo llama a las
  funciones de `public`, y cada una revisa quién llama y con qué rol. Los errores que se le muestran a la persona salen
  con código `DEM01`; `DEM02` es sin sesión o de baja, `DEM03` falta cambiar la clave inicial y `DEM04` sin permiso.
- `supabase/functions/ubicacion/`: función del servidor que convierte el enlace de Compartir de Google Maps
  (maps.app.goo.gl) en coordenadas. Solo lee adónde redirige el enlace corto; no descarga páginas de Google. Se publica
  con el conector de Supabase (`deploy_edge_function`), con `verify_jwt` activado, y además revisa la sesión por su cuenta.
- `supabase/functions/avisos/`: manda los avisos al teléfono. No la llama la aplicación sino la base, con la llave que
  guarda en Vault (`avisos_token`): se publica con `verify_jwt` desactivado y sin esa llave contesta 401. Se conecta a la
  base con `SUPABASE_DB_URL`. `webpush.js` cifra cada aviso y lo firma (Web Push y VAPID, solo con WebCrypto, sin
  librerías). La primera vez genera las claves VAPID: la privada queda en Vault (`avisos_vapid`) y la pública en
  `dem.config.vapid`. Ninguna llave pasa por nadie. Si hubiera que cambiarlas, se borra el secreto `avisos_vapid` y la
  función genera otras cuando vuelve a arrancar; cada equipo lo nota al entrar (`mismaClaveAvisos`) y la persona vuelve
  a activar los avisos.
- El estado que recibe cada persona lo arma `dem.estado_de`. Lo que se le suma va en `dem.estado_mas`, que desde 018
  solo junta funciones: `dem.estado_pedidos_comunicados` (016 y 017), `dem.estado_avisos` (018),
  `dem.estado_diferidas` (020), `dem.estado_legajos` (022) y `dem.estado_reemplazos` (023). Lo que se agregue de ahora
  en más va en una función nueva que `dem.estado_mas` sume, sin copiar `dem.estado_de` entera.
- Supervisión (014): `sup_horas` carga horas a mano y guarda en `dem.bitacora.antes` cómo estaba el turno, para que
  `sup_deshacer` lo devuelva; `sup_restablecer` da una clave provisoria y guarda en `dem.personas.clave_provisoria` cómo
  quedó guardada, así `clave_cambiada` sabe si la persona la cambió; `sup_historial` manda los turnos y novedades de una
  persona desde hace cinco meses, y la pantalla usa del estado de siempre lo que va desde el mes anterior.
- Administración (015): `admin_registro` junta `dem.cambios` y `dem.bitacora` de a 100 líneas (la pantalla las pone en
  palabras con `textoCambio`); `admin_copia` manda todo para la planilla de la copia, sin claves ni secretos;
  `admin_alta_masiva` da de alta a todas las personas de una planilla o a ninguna, con la clave inicial cifrada una sola
  vez (`dem.crear_acceso_cifrada`), sus asignaciones y los avisos de tope. Ninguna de las tres borra nada.
- Colaborador (016): `dem.pedidos` guarda lo que pide cada persona (vacaciones, franco, licencia o cambio de turno).
  `pedido_nuevo` y `pedido_cancelar` son de la persona; `sup_pedido` responde (supervisión y administración, nunca un
  pedido propio): aprobar vacaciones, franco o licencia carga la ausencia en `dem.licencias` (si no se pisa con otra) y
  queda en `dem.cambios`; un cambio de turno aprobado no carga nada. El estado suma `pedidos` (los propios y, para
  supervisión y administración, los del equipo) y `presentismo` (la regla, solo para quien tiene categoría).
- Comunicados (017): `dem.comunicados` y `dem.comunicado_destinos`, una fila por persona que lo recibe, con `leido`. Los
  destinatarios quedan fijos al mandarlo. `comunicado_nuevo` (supervisión y administración), `comunicado_leido` (quien lo
  recibió) y `comunicado_retirar` (quien lo mandó o administración; no se borra, queda con `retirado`). En el estado,
  `comunicados` trae a cada persona los suyos con `destinos` y `leidos` solo de ella, y a supervisión y administración,
  los de 30 días con todos los destinatarios. La copia de los datos suma lo que arma `dem.copia_mas` (pedidos y
  comunicados): lo que se le agregue a la copia de ahora en más va ahí, sin copiar `admin_copia` entera.
- Avisos al teléfono (018): `dem.suscripciones` (un equipo con los avisos activados) y `dem.notificaciones` (un aviso por
  fila, con una `clave` única para que no se prepare dos veces y `vence`, después del cual ya no se manda). La tarea
  `dem-avisos` (pg_cron, cada minuto) corre `dem.preparar_notificaciones` y `dem.disparar_avisos`, que llama a la función
  avisos con pg_net si hay algo esperando; la función los toma con `dem.notif_tomar` y devuelve lo que contestó cada
  servicio con `dem.notif_resultado`. `notif_suscribir`, `notif_quitar` y `notif_probar` son de la aplicación. En el
  estado, `push` (la clave pública y cuántos equipos tiene la persona) y, solo para administración, `sistema` (minutos
  desde que corrió el proceso que arma los turnos y si hay avisos que no salen), que el Tablero muestra como alertas.
  En `src/real.js`, `sincronizarAvisos`, `activarAvisos` y `avisosConfigHtml`; `src/sw.js` muestra el aviso y, al
  tocarlo, abre la vista que corresponde.
- Fotos en las novedades (019): `dem.novedad_fotos` (JPEG en bytea, hasta 3 por novedad y 700 KB cada una, hasta 30 por
  persona en un día). `novedad` las recibe en base64 junto con la novedad: se guarda todo o nada. En la versión real,
  `dem.novedades.foto` dice cuántas fotos tiene la novedad (en la demo es el nombre del archivo), así el estado no las
  trae; `novedad_fotos` las manda cuando alguien toca «Ver la foto»: quien mandó la novedad, supervisión y
  administración. En `src/real.js`, `achicarFoto` (1280 px de lado, JPEG, sin los datos de la cámara), `R.novFotos` (las
  elegidas, en memoria y nunca en el teléfono), `fotosFormHtml`, `fotosNovedadHtml` y `verFotos`. La copia en Excel no
  lleva las fotos: quedan en la base y en sus copias diarias.
- Fichar sin señal (020). En el teléfono: `plataforma-guardado` es lo último que mandó el servidor de la propia persona
  (`guardarParaSinSenal`, solo sus datos y solo si ficha: colaborador o supervisión y administración con asignación); se
  borra al salir. Si al abrir no hay conexión, `abrirSinSenal` arranca con eso (`S.sinSenal`, solo la vista del
  colaborador), `completarSinSenal` agrega los turnos de ayer y hoy que faltan según sus asignaciones (con número
  `sin-<asignación>-<día>`) y `cerrarVencidas` (`src/logica.js`) los cierra como el servidor. Si al fichar no hay señal (o
  el servidor no contesta), `guardarSinSenal` deja la marca en `plataforma-fichajes` con un `uid`, la hora del teléfono
  y, si el teléfono no conocía el turno, su asignación y su día; se ve en el día (`aplicarFichajesGuardados`,
  `guardadosHtml`) y `mandarFichajesGuardados` la manda en orden al volver la señal, al abrir y en cada latido. Lo que el
  servidor rechaza queda a la vista en el día (`S.ui.fallasGuardados`). Los fichajes sin mandar sobreviven a salir de la
  aplicación (son de quien los hizo, `quien`) y duran tres días. En la base: `fichar_diferido` corrige la hora por lo
  que estaba corrido el reloj del teléfono al mandarla (`enviado`), comprueba el código de esa hora (pantalla), el del QR
  impreso o la ubicación, vuelve a abrir un turno cerrado como inasistencia y no repite lo que ya estaba (`uid`, o la
  entrada o salida ya cargadas). `dem.marcas` suma `diferida`, `uid`, `codigo_ok` y `desfase_s`; `dem.telefono_de` es el
  teléfono, como en `fichar`. A supervisión y administración, `dem.estado_diferidas` les manda en `diferidas` las que hay
  que revisar (código que no era el de esa hora, reloj corrido más de 2 minutos, lejos u otro teléfono); `unirMarcas` las
  suma a `S.marcas` y `marcaRenglon` dice por qué. Límite conocido: con QR impreso o solo ubicación, la hora es la del
  reloj del teléfono, y uno atrasado a propósito y vuelto a poner antes de recuperar la señal no se nota.
- Legajo (022): `dem.legajos` (CUIL, contacto de emergencia y talles), `dem.documentos` (tipo, vencimiento y nota; uno
  quitado queda con `quitado`) y `dem.documento_fotos` (hasta 2 JPEG; cambiarlas o quitar el documento las vacía, sin
  borrar filas). `legajo_guardar` (administración, todo, salvo el legajo del superadministrador si no es el propio; cada
  persona, su contacto y sus talles), `documento_guardar`, `documento_quitar` y `documento_fotos` (administración). El
  estado suma `legajos` y `documentos` (`dem.estado_legajos`): administración, todo sin las fotos; supervisión, contacto y
  talles; cada persona, lo suyo. Desde 022, `dem.preparar_notificaciones` solo suma funciones: `dem.preparar_avisos_turnos`
  (lo de 018) y `dem.preparar_avisos_documentos` (30 días antes y el día que vence, de 9 a 21). Lo que se agregue de
  avisos va en una función nueva que esa sume. La copia suma `legajos` y `documentos`. En `src/real.js`, `legajoAdminHtml`
  (Personas, botón Legajo), `legajoConfigHtml` (Configuración) y `legajoLecturaHtml` (historial de supervisión); las
  reglas, en `src/logica.js`: `errorCuil`, `revisarLegajo`, `revisarDocumento`, `estadoDocumento` y `documentosAlerta`.
- Quién cubre una falta (023): `dem.reemplazos` (una propuesta por persona; `estado` pendiente, aceptado, rechazado,
  cubierto, retirado o cancelado, y vence a la hora en que empieza) y `dem.asignaciones.reemplaza` (el turno que cubre
  una asignación de un día). `reemplazo_ofrecer` (supervisión y administración: turno de ayer o de hoy sin entrada, con
  media hora o más por delante; horario dentro del turno, desde ahora; a alguien libre según `dem.ocupada`, que cuenta el
  traslado y no cuenta ausencias ni inasistencias), `reemplazo_responder` (la persona: la primera que acepta se queda
  con una asignación por hora al valor de `dem.valor_reemplazo`, su turno armado si es de hoy, y las demás propuestas
  pasan a `cubierto`; queda en `dem.cambios`) y `reemplazo_retirar` (retira una pendiente o cancela una aceptada que no
  empezó: la asignación queda inactiva y `dem.asegurar(true)` se lleva su turno). Ninguna trae un DELETE. Avisos al
  teléfono con tipo `cobertura`. El estado suma `reemplazos` (a supervisión y administración, los de turnos de ayer y
  hoy; a cada persona, los suyos), `asigsReemplazo` (qué asignaciones son reemplazos; `adoptar` lo pone en
  `reemplaza`) y `sedesGeo` (dónde queda cada sede, para medir distancias). Las reglas, en `src/logica.js`:
  `ventanaReemplazo`, `turnosAlrededor`, `candidatosReemplazo`, `motivoReemplazo`, `errorHorarioReemplazo`,
  `ofrecerReemplazo`, `responderReemplazo`, `retirarReemplazo` y `valorReemplazo`. En `src/vistas.js`, `cubrirHtml`
  (panel arriba de Supervisión, que al cambiar el horario rehace solo `#cub-resultado`), `cubrirBoton` (en lo urgente
  y en el equipo de hoy) y `reemplazosHoyHtml` (arriba del día del colaborador).
- La vista de supervisión (`vistaSupervisor`): arriba lo urgente por sede (`urgenteHtml`: quién no llegó y los fichajes
  para revisar), después los pedidos de días, el equipo de hoy por sede y «Seguimiento». Las secciones que se pliegan
  salen de `plegable()`: en pantallas de más de 900 px arrancan abiertas y en el teléfono plegadas, y lo que cada persona
  cambia queda en `S.ui.abiertas` (solo lo que difiere de cómo arranca), que se guarda al escuchar `toggle` en la captura.
- Tablero e informes (sin cambios en la base: todo sale del estado que ya recibe administración): la pestaña Tablero,
  la primera de Administración (`adminTablero`), usa `alertasTablero`, `tableroSedes` y `cumplimientoSede`, en
  `src/logica.js`. `planillaInforme` arma el informe para el cliente y `planillaEstudio` (botón de Preliquidación) las
  novedades para el estudio, con `novedadesEstudio`.
- Sueldos en la base: `dem.config.sueldos` (convenio, antigüedad y presentismo), `dem.categorias` (una categoría quitada
  queda con `activa` en falso, no se borra) y `categoria_id` e `ingreso` en `dem.personas`. Solo administración los
  recibe en el estado. La regla de la advertencia vive en `dem.config.p`, pero la guarda `admin_sueldos`.
- Superadministrador: `dem.personas.superadmin`. Hay uno solo (índice único) y la base no lo deja de baja ni con otro
  rol (restricción). Lo recibe la cuenta que crea `instalar`. `admin_persona`, `admin_restablecer` y `admin_telefono`
  rechazan los cambios de otra cuenta sobre él, y `admin_clave_inicial` no le cambia la clave. En la pantalla,
  `permisosPersona` (`src/real.js`) decide qué botones tiene cada fila de Personas. La marca se pasa solo desde la base,
  en dos pasos dentro de una transacción: `update dem.personas set superadmin = false where superadmin;` y después
  `update dem.personas set superadmin = true where id = <nuevo>;`. Si el superadministrador se olvida la clave, nadie se
  la puede restablecer desde la aplicación: desde la base, `select dem.poner_clave(auth_id, '<provisoria>') from
  dem.personas where superadmin;` y `update dem.personas set debe_cambiar_clave = true where superadmin;`, y la
  provisoria se le pasa a él.
- `supabase/config.json`: dirección del proyecto y llave pública. Ahí nunca va una llave privada.
- `pruebas/servidor-falso.js`: copia de trabajo de las funciones de la base, con los datos en memoria. Si cambia una
  función en `supabase/migraciones/`, se cambia también ahí. Ahí `M.pedidos` es el registro de llamadas al servidor; los
  pedidos de días están en `M.pedidosDias`. Los avisos al teléfono no salen de ahí: se guardan en `M.notificaciones`.
  Renueva las sesiones como Supabase: una llave de renovación ya usada vuelve a servir dentro de los 10 segundos o si es
  la anterior a la vigente (la respuesta pudo perderse); si no, cierra la sesión. Su reloj es el de la computadora
  corrido (`srv.reloj`); para fichar sin señal, las pruebas ponen el del teléfono igual con `page.clock.setSystemTime`,
  y `srv.codigoEn(sede, momento)` da el código de la pantalla en otro momento.
- `sitio/` es salida de `armar.py`: no se edita a mano.
- Los horarios de los turnos se guardan en minutos desde las 00:00 del día en que empieza el tramo. Un turno de noche
  termina pasado el minuto 1440 y pertenece al día en que empezó. Las marcas reales se guardan como instantes y se
  convierten a esos minutos, en hora de Mendoza, al leerlas.

## Reglas del negocio ya decididas

- La modalidad de pago (fijo o por hora) va en la asignación, que es una persona en una sede. Una sola asignación
  por sede (salvo un reemplazo de un día): el tiempo de más en la misma sede es hora extra.
- Semáforo por tramo: verde (correcto), amarillo (llegó o salió tarde), rojo (inasistencia o demora mayor a
  15 minutos), estrella (hora extra verificada por el supervisor). Los umbrales están en `S.P`.
- El tiempo de más que supera el margen abre un control excedente, que resuelve el supervisor: hora extra u
  olvido de marcar la salida. Hasta que se resuelve no suma horas.
- Se trabaja todos los días, las 24 horas. Los feriados se trabajan y se distinguen en la liquidación. Recargo
  sugerido para el pago por hora: 100 % en feriado nacional y 0 % en día no laborable, editable. Lo fijo se
  liquida según convenio y está sin definir.
- Topes diarios: 8 h en asignaciones fijas y 10 h para quien trabaja por hora. Se pueden cambiar; cambiarlos o
  superarlos avisa al supervisor y no bloquea la carga.
- Cierre de jornada con mensaje alentador y confirmación de horas por el propio colaborador.
- Ingreso con DNI y clave. Administración da de alta a cada persona con una clave inicial común, que la persona
  tiene que cambiar en su primer ingreso. Roles: colaborador, supervisión y administración. Con la protección de claves
  filtradas de Supabase activada, una clave que apareció en filtraciones de otros sitios no se acepta al cambiarla
  (`weak_password` con el motivo `pwned`), con el aviso en castellano.
- Supervisión restablece la clave de un colaborador desde su historial: recibe una clave provisoria de 8 números, que
  se ve una sola vez, y la persona la tiene que cambiar al entrar. Nunca la de supervisión o administración. Si la
  persona tenía la aplicación abierta, vuelve al ingreso con el motivo.
- Carga manual de horas: para el turno en que la persona no pudo fichar, supervisión carga la entrada y la salida (la
  salida puede esperar si el turno sigue abierto) con un motivo. Desde Inasistencias o desde el detalle de un turno.
  Nunca pisa una marca de la propia persona, queda en la bitácora con quién lo hizo y se puede deshacer. La entrada va
  desde 3 horas antes del turno hasta su fin; la salida, hasta 6 horas después del fin y nunca después de ahora.
- Historial de una persona (Supervisión): sus últimos seis meses, mes por mes (turnos cerrados, completos, días con
  llegada tarde y demora sumada, faltas, ausencias justificadas, horas como en la preliquidación y hora extra), las
  semanas con advertencia, lo último que pasó y las novedades que mandó. Se calcula con `historialPersona`.
- Registro de cambios (Administración, pestaña Registro): quién hizo cada cambio y cuándo, agrupado por día, con lo de
  administración y lo que resolvió supervisión. Lo que supervisión deshace sale del registro. Ahí mismo, «Descargar una
  copia en Excel» baja una hoja por tema (personas, legajos, documentos, sedes, asignaciones, turnos con su estado,
  fichajes, ausencias, pedidos, novedades, comunicados, categorías y el registro).
- Alta de varias personas (Administración, Personas): planilla modelo con DNI, Nombre, Apellido, Rol, Sede, Días,
  Entrada, Salida, Modalidad, Valor, Desde, Categoría e Ingreso (solo DNI y Nombre son obligatorias). Una fila por persona,
  una por sede si trabaja en más de una. `revisarAlta` revisa cada fila con las mismas reglas que a mano y muestra los
  errores antes de cargar; con un solo error no se carga nada. Sin valor, se propone el de siempre (`valorSugerido`).
  Cada persona entra con su DNI y la clave inicial.
- Legajo de cada persona (Administración, Personas, botón Legajo): CUIL (se revisa su dígito verificador; si no lleva el
  DNI adentro avisa, pero no frena), contacto de emergencia (nombre y teléfono van juntos, con el vínculo), talles
  (remera, pantalón y calzado) y documentos con fecha de vencimiento (o que no vencen), una nota y hasta 2 fotos. Cada
  documento avisa 30 días antes de vencer y el día que vence, a administración y a la persona, y el Tablero lo muestra.
  La persona ve su legajo en Configuración y actualiza su contacto y sus talles; supervisión ve el contacto y los talles
  en el historial. Las fotos, solo administración. Nada de salud hasta la consulta legal.
- Capacitación (colaborador): los tres cursos con su título y «Todavía sin material» hasta que haya material para subir.
- La cuenta de la primera configuración (la del dueño) es el superadministrador: nadie más puede darla de baja ni
  cambiarle el rol, los datos, la clave o el teléfono, y ella tampoco puede darse de baja ni cambiarse el rol.
- Fichaje verificado. Cada sede elige cómo: un código que cambia cada 30 segundos en una pantalla de la sede (lo
  recomendado), un QR impreso fijo o solo la ubicación. Siempre se guardan la hora del servidor, la ubicación y el
  teléfono. Fichar lejos de la sede, desde otro teléfono o desde el teléfono de otra persona no bloquea: queda en
  «Fichajes para revisar» para que supervisión lo dé por bueno o lo anule.
- El QR se lee con la cámara dentro de la aplicación en cualquier teléfono, también en iPhone. Si la cámara no se puede
  abrir (sin permiso o sin cámara), se escribe el código de la pantalla o se usa la cámara del teléfono, cuyo enlace trae
  de vuelta a la aplicación con el fichaje listo.
- Fotos en las novedades: hasta 3 por novedad, sacadas en el momento o elegidas de la galería. Se achican en el teléfono
  antes de mandarlas y se pueden quitar antes de enviar. Las ven quien mandó la novedad, supervisión y administración.
- Fichar sin señal: sin conexión la aplicación abre igual con el día de la persona y deja fichar con el código o el QR de
  la sede (o la ubicación, donde ficha así). La marca queda guardada en el teléfono con su hora y se manda sola cuando
  vuelve la señal; el servidor la comprueba como si fuera en el momento. Lo que no puede comprobar (un código que no era el
  de esa hora, el reloj del teléfono corrido, lejos de la sede, otro teléfono) va a «Fichajes para revisar», guardado sin
  señal y con el motivo. Si el turno se había cerrado como inasistencia, la entrada lo vuelve a abrir. Lo guardado hace
  más de tres días ya no entra: lo carga supervisión.
- Un turno sin entrada pasa a inasistencia cuando termina. Con entrada y sin salida, el sistema lo cierra solo seis
  horas después del fin del turno y la persona declara a qué hora terminó.
- El valor de una asignación nueva no trae números de ejemplo: se propone el último cargado para esa modalidad.
- Preliquidación: una asignación tiene su previsto del mes apenas se carga (sus turnos por su valor: los ya
  registrados más los que faltan según la asignación de hoy). A medida que los turnos se cierran, el avance compara
  lo cumplido con lo previsto y marca los desvíos: lo que faltó, la hora extra verificada y lo que espera revisión.
  Se mira el mes en curso, el cerrado y el que viene, y se descarga en una planilla de Excel con el detalle turno
  por turno y una columna para ajustes. Los cálculos están en `avanceAsig` y `preliquidacion`, en `src/logica.js`.
  En uso hasta que el dueño las confirme: los minutos de menos dentro de la tolerancia no se descuentan (un turno en
  verde cuenta completo); lo fijo avanza con las horas cumplidas y, si la asignación no cubre todo el mes, le toca
  la parte de ese tramo; un turno justificado no se espera (por hora sale de lo previsto, en lo fijo se da por
  cumplido); la hora extra figura en horas y no suma importe.
- La ubicación de una sede se carga pegando el enlace que da Google Maps al tocar Compartir. También se aceptan
  coordenadas, el enlace largo, el código plus y «Usar mi ubicación actual».
- Una sede con QR impreso o solo ubicación se pasa a QR que cambia desde su ficha, con confirmación. Vincular una
  pantalla muestra un QR que abre la vinculación con el código puesto, más la dirección y el código para escribirlos.
- La pantalla de la sede no se desvincula desde ella misma (solo desde Sedes). Confirma a la vista cada fichaje hecho
  con su código («Entrada registrada, 07:45», sin nombres): pregunta cada 5 segundos con `pantalla_ultimo`. Si una
  pantalla no se conecta hace más de 30 minutos con turnos en su sede (o más de un día), Administración lo ve arriba
  de todo (`pantallasSinSenal`). En Sedes hay una guía para dejarla fija en Android, iPad y computadora.
- Cronograma del colaborador: su semana de lunes a domingo, con los turnos registrados hasta hoy y los que tocan según
  sus asignaciones desde mañana. Colores del semáforo: verde cumplido, gris por venir, amarillo con demora, rojo falta
  sin justificar o demora mayor al límite de rojo (un turno en curso al que llegó tarde ya pinta el día). Con `P.advertencia`
  días con llegada tarde en la semana (2, se cambia en Reglas entre 1 y 7) hay advertencia: la ve la persona en su
  cronograma y supervisión en su vista. Se mira hasta cuatro semanas adelante y hacia atrás hasta donde hay datos.
  Cada horario dice en qué sede es, aunque la persona trabaje en una sola (en Mis jornadas también).
  Administración ve la misma semana de cada persona en Cronograma, «Por persona» (`cronogramaHtml(c, true)`).
- Sueldos (pestaña de Administración): convenio, categorías con básico y no remunerativo por mes para la jornada
  completa, regla de antigüedad (porcentaje por año) y de presentismo (monto; se pierde con N faltas sin justificar o
  N llegadas tarde en el mes, contadas por día), y la categoría y la fecha de ingreso de cada persona. Arranca vacío.
  Solo quien tiene categoría suma algo, aparte de sus asignaciones: antigüedad sobre lo cumplido de sus asignaciones
  (el mes que viene, sobre lo previsto) por los años cumplidos al último día del mes, y presentismo si no lo pierde.
  Lo no remunerativo se guarda pero todavía no se suma. La planilla trae la hoja Por persona, con fórmulas que toman
  lo de cada asignación de la hoja Preliquidación. Una asignación fija nueva propone el básico de la categoría.
  En uso hasta que el dueño pase el convenio (CCT 144/90, SOTELSYM Mendoza) y se ajusten las reglas.
- Tu mes (Mis jornadas del colaborador): horas que cuentan para la liquidación, turnos, faltas y llegadas tarde (en
  días), ausencias justificadas, hora extra y lo que espera revisión. Con categoría y regla de presentismo, si lo conserva
  o lo perdió. Se calcula con `mesPersona`.
- Pedir días (Cronograma del colaborador): vacaciones, franco, licencia o cambio de turno (este pide el detalle), desde
  hace un mes hasta dentro de un año, de hasta 60 días y con hasta 10 esperando respuesta. La persona puede cancelarlo
  mientras espera. Supervisión los ve arriba de su vista y aprueba o no, con una respuesta opcional que la persona ve con
  quién respondió. Al aprobarse, vacaciones, franco y licencia quedan cargados como ausencia; un cambio de turno se carga
  después en Asignaciones.
- Supervisión en el teléfono: primero «Ahora en las sedes» (quién no llegó, con demora, y los fichajes para revisar, por
  sede), después los pedidos de días y el equipo de hoy, una lista por sede con sus luces y un resumen (trabajando, sin
  ingresar, por venir, terminaron, faltaron, con ausencia). Lo demás va en «Seguimiento», plegado en el teléfono y
  abierto en la computadora: avisos de administración, control excedente, advertencias, inasistencias, comunicados,
  tablero, historial, novedades y últimas resoluciones, cada uno con su cantidad a la vista.
- Quién cubre una falta (Supervisión): para quien no llegó o tiene una ausencia hoy, mientras quede media hora o más de
  su turno, «Buscar quién cubra» propone a quien está libre en ese horario contando el traslado (con asignaciones
  vigentes, sin ausencia ese día): primero quien conoce la sede (tiene o tuvo turnos ahí), después quien no pasaría su
  tope del día, por cercanía y por lo que trabajó ese día, con el motivo de cada una. El horario arranca 45 minutos
  después de ahora (redondeado al cuarto de hora) o al inicio del turno, y va hasta su fin. Supervisión ofrece a una o a
  varias personas; la propuesta les llega arriba de su día y, si activaron los avisos, al teléfono. La primera que
  acepta se queda con el turno (una asignación por hora, de un día, que ficha como siempre); las demás ven que ya está
  cubierto. Se paga por hora al valor de la hora del turno que cubre (fijo: el monto del mes repartido en las horas de
  su horario ese mes) y administración lo puede cambiar en Asignaciones. En uso hasta que el dueño la confirme. Una
  propuesta sin respuesta vence a la hora en que empieza; supervisión la retira o cancela el reemplazo mientras no
  empezó, y la persona se entera. Un reemplazo que empieza pasada la medianoche va en el día siguiente.
- Comunicados: supervisión o administración manda un mensaje (hasta 500 letras) a todo el personal o a una sede. Le llega
  a cada persona activa con una asignación vigente (en esa sede, si eligió una), menos a quien lo manda. La persona lo
  ve arriba de su día hasta que toca «Entendido» (no interrumpe un fichaje ni el cierre del turno) y lo puede volver a leer
  en Novedades. Quien lo mandó ve quién lo leyó y quién falta. Lo retira quien lo mandó o administración: deja de verse
  para quien no lo leyó. Queda en el registro de cambios y en la copia de los datos.
- Tablero del dueño (Administración, primera pestaña): arriba las alertas, cada una con adónde ir (quién no llegó, el
  contrato pide más gente de la asignada hoy, fichajes para revisar, turnos para resolver, pedidos sin respuesta,
  novedades urgentes, advertencias). Después cinco cifras del mes (trabajando ahora contra lo que pide el contrato,
  cobertura, faltas sin justificar, horas extra y cumplido contra previsto) y una fila por sede. En el teléfono, cada
  sede es una tarjeta.
- Cobertura e informe para el cliente: las horas de servicio son cada hora de cada persona que pide el horario
  contratado. Cubiertas: en cada momento, la gente que trabajó en la sede (lo que cuenta para la liquidación más la hora
  extra verificada; un turno en curso, hasta ahora), hasta lo que pide el contrato. El informe (Tablero, «Informe para
  cada cliente») es por sede y por mes, propone el mes cerrado y trae Resumen, Día por día, Ausencias (sin nombres ni
  motivos, con cómo se cubrió cada una) y Novedades de la sede.
- Novedades para el estudio (Preliquidación, junto a la planilla): una fila por persona con DNI, categoría, ingreso,
  antigüedad, horas (las de feriado y día no laborable aparte), horas extra, faltas y llegadas tarde en días, vacaciones,
  licencias y francos en días del mes, ausencias con aviso y el presentismo; más el detalle de ausencias, faltas y
  llegadas tarde. El formato se ajusta cuando el estudio diga cómo lo quiere.
- Avisos al teléfono: cada persona los activa en Configuración, en cada teléfono o computadora que use (hasta 5; si
  activa uno más, el más viejo deja de recibir). En iPhone llegan solo con la aplicación instalada (Agregar a inicio). Al
  salir de la aplicación, ese equipo deja de recibir. Quien trabaja recibe uno media hora antes de su turno y otro si pasan
  10 minutos de la hora sin que registre la entrada; supervisión, en ese mismo momento, quién no la registró (si no hay
  nadie en supervisión, administración). Administración recibe si la pantalla de una sede no se conecta (con la misma regla
  del aviso de arriba de todo, una vez por día y pantalla) y si se frena el proceso que arma los turnos de cada día (una
  vez por día); eso mismo, y los avisos que no salen, aparecen como alertas en el Tablero. Un aviso que no salió a tiempo
  no se manda tarde. Al tocarlo se abre la aplicación donde hay que mirar. «Mandarme un aviso de prueba» prueba el equipo.
- Configuración está en la barra de arriba, para todos los roles: apariencia, la cuenta (ahí está Cambiar clave), los
  avisos, la instalación en el equipo y, para administración, accesos a Reglas, Feriados, Sueldos, Sedes, Personas y
  Registro.
- Apariencia: la aplicación se ve en claro aunque el equipo esté en modo oscuro. Cada persona puede elegir Claro,
  Oscuro o Automático (sigue al equipo). Se guarda en el equipo (`localStorage`, clave `plataforma-tema`), no en la
  cuenta, y vale también para la pantalla de ingreso.

## Convenciones

- Texto de la interfaz en español rioplatense, con voseo, frases cortas y sin jerga técnica. El personal usa
  teléfonos modestos: la vista del colaborador tiene que seguir siendo liviana y simple.
- Diseño: tipografía Overpass, acento cobalto, y el semáforo siempre como luces sobre una carcasa oscura. Los
  colores y medidas salen de las variables de `:root` en `src/estilos.css`. La paleta oscura está dos veces (elegida
  y automática): se cambian juntas, y `pruebas/logica.test.js` revisa que sigan iguales.
- Cada regla nueva lleva su prueba en `pruebas/logica.test.js`. Cada flujo nuevo lleva su paso en
  `pruebas/navegador.js` si es de la demo o en `pruebas/real.js` si es de la versión real.
- Cada cambio en la base es un archivo nuevo en `supabase/migraciones/`, aplicado con el conector. Supabase le pide
  confirmación al dueño cuando el SQL borra algo o cambia filas en masa, y también cuando una función nueva trae un
  DELETE adentro (pasó con 014): avisarle antes, juntar esos cambios en uno y aplicarlo cuando esté para aprobarlo
  (el pedido vence a los 2 minutos).
- Toda relación nueva (foreign key) lleva su índice: el revisor de rendimiento de Supabase lo marca, y 021 agregó los
  que faltaban.
- Desde la API, Supabase rechaza cualquier UPDATE o DELETE sin WHERE. En `dem.config`, que tiene una sola fila, usar
  `where id`.
- Nunca cargar datos de personas reales para probar. Las pruebas usan el servidor de pruebas o cuentas descartables
  que se borran al terminar.

## Pendiente

- La preliquidación llega hasta el último mes cerrado: el servidor manda los turnos desde el primer día del mes
  anterior. Para ver meses más viejos hace falta pedirlos aparte. La planilla va sin comprimir.
- Supervisión recibe todos los turnos del mes en cada actualización: cuando haya mucho personal conviene mandar solo
  los cambios.
- El formato del archivo de novedades para el estudio, cuando el estudio contable lo pida. El informe para el cliente
  llega hasta el último mes cerrado, como la preliquidación.
- Por definir con el dueño: liquidación de lo fijo según convenio, valor de la hora extra, descuento por
  inasistencia y pago del traslado entre sedes. También, confirmar las reglas de la preliquidación que están en uso y la
  del pago de un reemplazo.
- Con el convenio de SOTELSYM: cargar la escala, revisar la base de la antigüedad y del presentismo, cómo se suma lo no
  remunerativo y qué pasa con la jornada parcial. Decidir si la plataforma calcula el recibo completo (aportes y
  contribuciones) o prepara las novedades para el estudio contable.
- Antes de cargar a todo el personal: consulta legal por el uso de DNI y ubicación. La protección de claves filtradas
  de Supabase ya está activada (plan Pro, Authentication, proveedor Email).
