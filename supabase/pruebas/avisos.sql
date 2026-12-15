-- Pruebas de 018_avisos_al_telefono.sql: qué avisos se preparan y para quién, que no se repitan, cómo se toman y cómo
-- queda cada uno según lo que contestó el servicio, y la activación desde la aplicación. Sirve con la base en uso: crea
-- sus personas, su sede y sus turnos dentro de la transacción y termina con un error a propósito, así no queda nada
-- guardado y el resultado vuelve en el mensaje ("RESULTADO n pruebas, fallaron: [...]"). Se ejecuta con una sesión de
-- mantenimiento (usuario postgres). Los pedidos a la función avisos no salen: pg_net los manda recién al confirmar.
do $$
declare
  res jsonb := '[]'::jsonb;
  v jsonb; e text; n integer;
  a_col uuid; a_sup uuid; a_adm uuid; p_col integer; p_sup integer; p_adm integer;
  s integer; a1 integer; a2 integer; a3 integer; j1 bigint; j2 bigint; j3 bigint;
  v_ahora timestamptz := date_trunc('minute', now()) + interval '1 minute';  -- el minuto que viene: lo último que corrió queda antes
  v_hoy date;
  m integer;
  p256 text := 'B' || repeat('A', 86);
  aut text := repeat('A', 22);
  como_col text;
begin
  perform set_config('request.jwt.claims', '{}', true);
  perform set_config('dem.reloj', v_ahora::text, true);
  v_hoy := dem.hoy();
  m := dem.rel(v_ahora, v_hoy);
  a_col := dem.crear_acceso('99000061', 'clave-prueba-61');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_col, '99000061', 'Prueba', 'Colaboradora', 'colaborador', true, false) returning id into p_col;
  a_sup := dem.crear_acceso('99000062', 'clave-prueba-62');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_sup, '99000062', 'Prueba', 'Supervisión', 'supervisor', true, false) returning id into p_sup;
  a_adm := dem.crear_acceso('99000063', 'clave-prueba-63');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_adm, '99000063', 'Prueba', 'Administración', 'admin', true, false) returning id into p_adm;
  como_col := json_build_object('sub', a_col, 'role', 'authenticated')::text;

  -- Una sede con pantalla que no se conecta hace 45 minutos y tres turnos de hoy: uno que empieza en 25 minutos, uno que
  -- empezó hace 15 sin entrada y otro que empezó hace 15 con entrada. Cada asignación tiene el horario de su turno.
  insert into dem.sedes (nombre, verificacion) values ('Sede de prueba', 'pantalla') returning id into s;
  insert into dem.pantallas (sede_id, token_hash, nombre, vista) values (s, dem.huella('pantalla-prueba-61'), 'Recepción', v_ahora - interval '45 minutes');
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor, activa)
  values (p_col, s, '{1,2,3,4,5,6,7}', m + 25, m + 265, 'hora', 1000, true) returning id into a1;
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor, activa)
  values (p_sup, s, '{1,2,3,4,5,6,7}', m - 15, m + 225, 'hora', 1000, true) returning id into a2;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf) values (a1, p_col, s, v_hoy, m + 25, m + 265) returning id into j1;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf) values (a2, p_sup, s, v_hoy, m - 15, m + 225) returning id into j2;
  -- La colaboradora también tiene un turno empezado sin entrada, en otra asignación.
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor, activa)
  values (p_col, s, '{1,2,3,4,5,6,7}', m - 15, m - 5, 'hora', 1000, false) returning id into a3;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf) values (a3, p_col, s, v_hoy, m - 15, m + 225) returning id into j3;
  update dem.jornadas set entrada = v_ahora - interval '14 minutes', metodo_in = 'supervisor' where id = j2;

  -- Sin equipos con avisos activados, no se prepara nada para estas personas.
  perform dem.preparar_notificaciones();
  res := res || jsonb_build_array(jsonb_build_array('sin un equipo activado no se prepara ningún aviso',
    not exists (select 1 from dem.notificaciones where persona_id in (p_col, p_sup, p_adm))));

  insert into dem.suscripciones (persona_id, endpoint, p256dh, auth) values
    (p_col, 'https://fcm.googleapis.com/fcm/send/prueba-61', p256, aut),
    (p_sup, 'https://web.push.apple.com/prueba-62', p256, aut),
    (p_adm, 'https://updates.push.services.mozilla.com/wpush/v2/prueba-63', p256, aut);
  perform dem.preparar_notificaciones();
  res := res || jsonb_build_array(jsonb_build_array('media hora antes del turno, el recordatorio',
    exists (select 1 from dem.notificaciones where persona_id = p_col and tipo = 'recordatorio' and clave = 'recordatorio:' || j1
              and titulo = 'Tu turno empieza a las ' || dem.hm(m + 25) and cuerpo like 'En Sede de prueba.%' and url = '#colaborador')));
  res := res || jsonb_build_array(jsonb_build_array('diez minutos después sin entrada, a la persona',
    exists (select 1 from dem.notificaciones where persona_id = p_col and tipo = 'sin_entrada' and clave = 'sin_entrada:' || j3)));
  res := res || jsonb_build_array(jsonb_build_array('y a supervisión, con el nombre, la sede y el turno',
    exists (select 1 from dem.notificaciones where persona_id = p_sup and tipo = 'ausencia' and clave = 'ausencia:' || j3 || ':' || p_sup
              and titulo = 'Prueba Colaboradora no registró la entrada' and cuerpo like 'Turno de % en Sede de prueba. Empezó hace 15 min.' and url = '#supervisor')));
  res := res || jsonb_build_array(jsonb_build_array('con supervisión, administración no recibe las ausencias',
    not exists (select 1 from dem.notificaciones where persona_id = p_adm and tipo = 'ausencia')));
  res := res || jsonb_build_array(jsonb_build_array('quien ya registró la entrada no genera avisos',
    not exists (select 1 from dem.notificaciones where clave like '%:' || j2 or clave like '%:' || j2 || ':%')));
  res := res || jsonb_build_array(jsonb_build_array('la pantalla que no se conecta con turnos en la sede, a administración',
    exists (select 1 from dem.notificaciones where persona_id = p_adm and tipo = 'pantalla' and titulo = 'La pantalla de Sede de prueba no se conecta'
              and cuerpo = '«Recepción» no se conecta hace 45 min. Revisá que esté prendida, enchufada y con internet.')));
  select count(*) into n from dem.notificaciones where persona_id in (p_col, p_sup, p_adm);
  perform dem.preparar_notificaciones();
  res := res || jsonb_build_array(jsonb_build_array('cada aviso se prepara una sola vez',
    (select count(*) from dem.notificaciones where persona_id in (p_col, p_sup, p_adm)) = n and n = 4));

  -- La función avisos toma los pendientes con los equipos de cada persona y después informa qué contestó cada servicio.
  update dem.notificaciones set estado = 'vencido' where estado = 'pendiente' and persona_id not in (p_col, p_sup, p_adm);
  v := dem.notif_tomar(100);
  res := res || jsonb_build_array(jsonb_build_array('toma los avisos con los equipos de cada persona',
    jsonb_array_length(v) = 4
    and (select bool_and(jsonb_array_length(x -> 'subs') = 1) from jsonb_array_elements(v) x)
    and (select bool_and(x ->> 'urgente' = (case when x ->> 'clave' like 'pantalla:%' then 'false' else 'true' end)) from jsonb_array_elements(v) x)
    and not exists (select 1 from dem.notificaciones where persona_id in (p_col, p_sup, p_adm) and estado <> 'enviando')));
  res := res || jsonb_build_array(jsonb_build_array('un aviso tomado no se vuelve a tomar', jsonb_array_length(dem.notif_tomar(100)) = 0));
  perform dem.notif_resultado((select jsonb_agg(jsonb_build_object('id', x -> 'id', 'subs', jsonb_build_array(jsonb_build_object('id', x -> 'subs' -> 0 -> 'id',
      'codigo', case when (x ->> 'clave') like 'ausencia:%' then 410 when (x ->> 'clave') like 'pantalla:%' then 500 else 201 end)))) from jsonb_array_elements(v) x));
  res := res || jsonb_build_array(jsonb_build_array('lo que el servicio tomó queda enviado',
    (select bool_and(estado = 'enviado' and enviado is not null) from dem.notificaciones where persona_id = p_col)
    and (select usada is not null and fallos = 0 from dem.suscripciones where persona_id = p_col)));
  res := res || jsonb_build_array(jsonb_build_array('un equipo que ya no existe deja de recibir',
    (select not activa from dem.suscripciones where persona_id = p_sup)));
  res := res || jsonb_build_array(jsonb_build_array('ante otro error, se reintenta',
    (select estado = 'pendiente' and intentos = 1 and detalle = '500' from dem.notificaciones where persona_id = p_adm and tipo = 'pantalla')
    and (select activa and fallos = 1 from dem.suscripciones where persona_id = p_adm)));
  v := dem.notif_tomar(100);
  perform dem.notif_resultado((select jsonb_agg(jsonb_build_object('id', x -> 'id', 'subs', '[]'::jsonb)) from jsonb_array_elements(v) x where jsonb_array_length(x -> 'subs') = 0));
  res := res || jsonb_build_array(jsonb_build_array('sin ningún equipo activo, el aviso queda sin destino',
    (select estado = 'sin_destino' from dem.notificaciones where persona_id = p_sup and tipo = 'ausencia')));

  -- Desde la aplicación: activar, probar y quitar.
  perform set_config('request.jwt.claims', como_col, true);
  begin v := public.notif_suscribir(jsonb_build_object('endpoint', 'https://ejemplo.com/x', 'p256dh', p256, 'auth', aut)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('solo servicios de avisos conocidos', e = 'Este navegador no tiene un servicio de avisos conocido.'));
  begin v := public.notif_suscribir(jsonb_build_object('endpoint', 'https://fcm.googleapis.com/fcm/send/otra', 'p256dh', 'x', 'auth', aut)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('con las claves del navegador', e = 'No se pudieron activar los avisos. Probá de nuevo.'));
  v := public.notif_suscribir(jsonb_build_object('endpoint', 'https://web.push.apple.com/prueba-62', 'p256dh', p256, 'auth', aut));
  res := res || jsonb_build_array(jsonb_build_array('un navegador es de quien ingresó último',
    (select persona_id = p_col and activa from dem.suscripciones where endpoint = 'https://web.push.apple.com/prueba-62')));
  -- Dentro de una transacción todas las altas tienen la misma hora: el orden lo da el número de cada fila.
  for n in 1..6 loop
    v := public.notif_suscribir(jsonb_build_object('endpoint', 'https://fcm.googleapis.com/fcm/send/equipo-' || n, 'p256dh', p256, 'auth', aut, 'equipo', 'Android, Chrome'));
  end loop;
  res := res || jsonb_build_array(jsonb_build_array('hasta 5 equipos por persona: los más viejos dejan de recibir',
    (select count(*) from dem.suscripciones where persona_id = p_col and activa) = 5
    and not (select activa from dem.suscripciones where endpoint = 'https://fcm.googleapis.com/fcm/send/prueba-61')
    and (select activa from dem.suscripciones where endpoint = 'https://fcm.googleapis.com/fcm/send/equipo-6')
    and (v -> 'estado' -> 'push' ->> 'equipos')::integer = 5));
  v := public.notif_probar();
  res := res || jsonb_build_array(jsonb_build_array('el aviso de prueba',
    exists (select 1 from dem.notificaciones where persona_id = p_col and tipo = 'prueba' and estado = 'pendiente' and url = '#configuracion')));
  v := public.notif_quitar(jsonb_build_object('endpoint', 'https://fcm.googleapis.com/fcm/send/equipo-6'));
  res := res || jsonb_build_array(jsonb_build_array('al quitarlo, ese equipo deja de recibir',
    not (select activa from dem.suscripciones where endpoint = 'https://fcm.googleapis.com/fcm/send/equipo-6')));
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('el estado trae la clave pública y cuántos equipos tiene, y nada del sistema',
    v -> 'push' ? 'vapid' and (v -> 'push' ->> 'equipos')::integer = 4 and v -> 'sistema' = 'null'::jsonb and jsonb_typeof(v -> 'avisos') = 'array'));
  perform set_config('request.jwt.claims', json_build_object('sub', a_adm, 'role', 'authenticated')::text, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('a administración le dice si los procesos automáticos andan',
    (v -> 'sistema' ->> 'asegurado')::integer between 0 and 30 and v -> 'sistema' ? 'avisosError' and v -> 'sistema' ? 'avisosFalla'));

  -- Si el proceso que arma los turnos deja de correr, administración recibe un aviso, una vez por día.
  perform set_config('dem.reloj', (v_ahora + interval '2 hours')::text, true);
  perform dem.preparar_notificaciones();
  perform dem.preparar_notificaciones();
  res := res || jsonb_build_array(jsonb_build_array('si se frena el proceso que arma los turnos, avisa a administración',
    (select count(*) from dem.notificaciones where persona_id = p_adm and tipo = 'sistema') = 1
    and (select cuerpo like 'El proceso automático que arma los turnos no corre bien desde hace % h. Sin él nadie puede fichar.%' from dem.notificaciones where persona_id = p_adm and tipo = 'sistema')));
  res := res || jsonb_build_array(jsonb_build_array('las tablas nuevas, con seguridad por fila',
    (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace ns on ns.oid = c.relnamespace where ns.nspname = 'dem' and c.relname in ('suscripciones', 'notificaciones'))));
  res := res || jsonb_build_array(jsonb_build_array('y los avisos se preparan cada minuto',
    exists (select 1 from cron.job where jobname = 'dem-avisos' and schedule = '* * * * *' and active)));

  raise exception 'RESULTADO % pruebas, fallaron: %', jsonb_array_length(res),
    coalesce((select jsonb_agg(x -> 0) from jsonb_array_elements(res) x where (x ->> 1)::boolean is not true), '[]'::jsonb);
end $$;
