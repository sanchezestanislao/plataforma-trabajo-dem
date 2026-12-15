-- Pruebas de 023_reemplazos.sql: quién está libre para cubrir un turno, la propuesta con su aviso, la primera que acepta
-- se queda con el turno (también pasada la medianoche), quien no puede, retirar y cancelar, y los permisos. Sirve con la
-- base en uso: crea sus personas y sus sedes dentro de la transacción y termina con un error a propósito, así no queda
-- nada guardado y el resultado vuelve en el mensaje ("RESULTADO n pruebas, fallaron: [...]"). Se ejecuta con una sesión
-- de mantenimiento (usuario postgres).
do $$
declare
  res jsonb := '[]'::jsonb;
  v jsonb; e text; n integer;
  a_aus uuid; a_c1 uuid; a_c2 uuid; a_c3 uuid; a_ocu uuid; a_lic uuid; a_sup uuid; a_aus2 uuid;
  p_aus integer; p_c1 integer; p_c2 integer; p_c3 integer; p_ocu integer; p_lic integer; p_sup integer; p_aus2 integer;
  como_c1 text; como_c2 text; como_c3 text; como_sup text;
  s1 integer; s2 integer; asig_aus integer; asig_aus2 integer;
  j bigint; j2 bigint; z1 bigint; z2 bigint; z3 bigint; z4 bigint; zn bigint; nueva integer;
  v_hoy date;
  v_ahora timestamptz := (((now() at time zone dem.zona())::date + time '14:20') at time zone dem.zona());
  v_antes timestamptz;
  p256 text := 'B' || repeat('A', 86);
  aut text := repeat('A', 22);
  ofrece jsonb;
begin
  perform set_config('request.jwt.claims', '{}', true);
  perform set_config('dem.reloj', v_ahora::text, true);
  v_hoy := dem.hoy();
  v_antes := v_ahora - interval '1 day';
  insert into dem.sedes (nombre, verificacion, lat, lon) values ('Sede de prueba Centro', 'ubicacion', -32.8895, -68.8458) returning id into s1;
  insert into dem.sedes (nombre, verificacion, lat, lon) values ('Sede de prueba Norte', 'ubicacion', -32.8612, -68.8352) returning id into s2;
  a_aus := dem.crear_acceso('99000091', 'clave-prueba-91');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave) values (a_aus, '99000091', 'Prueba', 'Ausente', 'colaborador', true, false) returning id into p_aus;
  a_c1 := dem.crear_acceso('99000092', 'clave-prueba-92');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave) values (a_c1, '99000092', 'Prueba', 'Cubre', 'colaborador', true, false) returning id into p_c1;
  a_c2 := dem.crear_acceso('99000093', 'clave-prueba-93');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave) values (a_c2, '99000093', 'Prueba', 'NoPuede', 'colaborador', true, false) returning id into p_c2;
  a_c3 := dem.crear_acceso('99000094', 'clave-prueba-94');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave) values (a_c3, '99000094', 'Prueba', 'Tarde', 'colaborador', true, false) returning id into p_c3;
  a_ocu := dem.crear_acceso('99000095', 'clave-prueba-95');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave) values (a_ocu, '99000095', 'Prueba', 'Ocupada', 'colaborador', true, false) returning id into p_ocu;
  a_lic := dem.crear_acceso('99000096', 'clave-prueba-96');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave) values (a_lic, '99000096', 'Prueba', 'Vacaciones', 'colaborador', true, false) returning id into p_lic;
  a_sup := dem.crear_acceso('99000097', 'clave-prueba-97');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave) values (a_sup, '99000097', 'Prueba', 'Supervisión', 'supervisor', true, false) returning id into p_sup;
  a_aus2 := dem.crear_acceso('99000098', 'clave-prueba-98');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave) values (a_aus2, '99000098', 'Prueba', 'Noche', 'colaborador', true, false) returning id into p_aus2;
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor, activa, creada, modificada)
  values (p_aus, s1, '{1,2,3,4,5,6,7}', 840, 1320, 'fijo', 950000, true, v_antes, v_antes) returning id into asig_aus;
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor, activa, creada, modificada) values
    (p_c1, s1, '{1,2,3,4,5,6,7}', 360, 540, 'hora', 6000, true, v_antes, v_antes),
    (p_c2, s2, '{1,2,3,4,5,6,7}', 600, 780, 'fijo', 900000, true, v_antes, v_antes),
    (p_c3, s2, '{1,2,3,4,5,6,7}', 360, 600, 'hora', 6500, true, v_antes, v_antes),
    (p_ocu, s2, '{1,2,3,4,5,6,7}', 900, 1200, 'hora', 7000, true, v_antes, v_antes),
    (p_lic, s1, '{1,2,3,4,5,6,7}', 480, 720, 'fijo', 900000, true, v_antes, v_antes);
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor, activa, creada, modificada)
  values (p_aus2, s1, '{1,2,3,4,5,6,7}', 1320, 1800, 'hora', 8000, true, v_antes, v_antes) returning id into asig_aus2;
  insert into dem.licencias (persona_id, tipo, desde, hasta) values (p_lic, 'vacaciones', v_hoy - 2, v_hoy + 5);
  perform dem.asegurar(true);
  select id into j from dem.jornadas where asignacion_id = asig_aus and f = v_hoy;
  select id into j2 from dem.jornadas where asignacion_id = asig_aus2 and f = v_hoy;
  insert into dem.suscripciones (persona_id, endpoint, p256dh, auth) values
    (p_c1, 'https://fcm.googleapis.com/fcm/send/prueba-92', p256, aut), (p_sup, 'https://web.push.apple.com/prueba-97', p256, aut);
  como_c1 := json_build_object('sub', a_c1, 'role', 'authenticated')::text;
  como_c2 := json_build_object('sub', a_c2, 'role', 'authenticated')::text;
  como_c3 := json_build_object('sub', a_c3, 'role', 'authenticated')::text;
  como_sup := json_build_object('sub', a_sup, 'role', 'authenticated')::text;
  ofrece := jsonb_build_object('jornada', j::text, 'ti', 915, 'tf', 1320);

  res := res || jsonb_build_array(jsonb_build_array('el turno de la persona que no llegó está armado', j is not null and j2 is not null));
  res := res || jsonb_build_array(jsonb_build_array('la hora de un turno fijo: el mes repartido en las horas de su horario',
    dem.valor_reemplazo((select a from dem.asignaciones a where id = asig_aus), v_hoy)
      = round(950000 * 60.0 / ((select count(*) from generate_series(date_trunc('month', v_hoy::timestamp), date_trunc('month', v_hoy::timestamp) + interval '1 month' - interval '1 day', interval '1 day')) * 480))::integer
    and dem.valor_reemplazo((select a from dem.asignaciones a where id = asig_aus2), v_hoy) = 8000));
  res := res || jsonb_build_array(jsonb_build_array('quién está libre: sin turno que se cruce, contando el traslado, y sin ausencia (una inasistencia no ocupa)',
    dem.ocupada(p_c1, s1, v_hoy, 915, 1320) is null and dem.ocupada(p_c2, s1, v_hoy, 915, 1320) is null
    and dem.ocupada(p_ocu, s1, v_hoy, 915, 1320) = 'Tiene otro turno en ese horario.'
    and dem.ocupada(p_ocu, s1, v_hoy, 1230, 1320) is null and dem.ocupada(p_ocu, s1, v_hoy, 1215, 1320) = 'Tiene otro turno en ese horario.'
    and dem.ocupada(p_lic, s1, v_hoy, 915, 1320) = 'Tiene una ausencia cargada ese día.'
    and dem.ocupada(p_c3, s2, v_hoy, 540, 600) is null));

  -- Supervisión ofrece el turno.
  perform set_config('request.jwt.claims', como_sup, true);
  v := public.reemplazo_ofrecer(ofrece || jsonb_build_object('persona', p_c1::text));
  select id into z1 from dem.reemplazos where jornada_id = j and persona_id = p_c1;
  res := res || jsonb_build_array(jsonb_build_array('supervisión le ofrece el turno a una persona libre',
    (v ->> 'ok')::boolean and exists (select 1 from dem.reemplazos where id = z1 and ti = 915 and tf = 1320 and ofrecido_por = p_sup and estado = 'pendiente')));
  res := res || jsonb_build_array(jsonb_build_array('y le llega un aviso, que vence a la hora en que empieza',
    exists (select 1 from dem.notificaciones where clave = 'reemplazo:' || z1 and persona_id = p_c1 and tipo = 'cobertura' and titulo = 'Te ofrecen cubrir un turno hoy'
      and cuerpo = 'De 15:15 a 22:00 en Sede de prueba Centro. Abrí la aplicación para aceptarlo o decir que no podés.' and vence = dem.instante(v_hoy, 915))));
  v := public.reemplazo_ofrecer(ofrece || jsonb_build_object('persona', p_c2::text));
  v := public.reemplazo_ofrecer(ofrece || jsonb_build_object('persona', p_c3::text));
  select id into z2 from dem.reemplazos where jornada_id = j and persona_id = p_c2;
  select id into z3 from dem.reemplazos where jornada_id = j and persona_id = p_c3;
  res := res || jsonb_build_array(jsonb_build_array('se le ofrece a varias personas a la vez', z2 is not null and z3 is not null));
  begin v := public.reemplazo_ofrecer(ofrece || jsonb_build_object('persona', p_c1::text)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('una sola vez a cada una', e = 'Ya se lo ofreciste: espera su respuesta.'));
  begin v := public.reemplazo_ofrecer(ofrece || jsonb_build_object('persona', p_ocu::text)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('no a quien tiene otro turno', e = 'Esa persona no está libre en ese horario.'));
  begin v := public.reemplazo_ofrecer(ofrece || jsonb_build_object('persona', p_lic::text)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni a quien está de vacaciones', e = 'Esa persona no está libre en ese horario.'));
  begin v := public.reemplazo_ofrecer(jsonb_build_object('jornada', j::text, 'ti', 850, 'tf', 1320, 'persona', p_ocu::text)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('desde una hora que no pasó', e = 'Elegí una hora de inicio que todavía no pasó.'));
  begin v := public.reemplazo_ofrecer(jsonb_build_object('jornada', j::text, 'ti', 900, 'tf', 1400, 'persona', p_ocu::text)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('dentro del turno', e = 'El horario tiene que estar dentro del turno, de 14:00 a 22:00.'));
  begin v := public.reemplazo_ofrecer(jsonb_build_object('jornada', j::text, 'ti', 1200, 'tf', 1000, 'persona', p_ocu::text)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('con el fin después del inicio', e = 'Revisá el horario: la hora de fin va después de la de inicio.'));
  begin v := public.reemplazo_ofrecer(jsonb_build_object('jornada', j::text, 'ti', 900, 'tf', 920, 'persona', p_ocu::text)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('de media hora o más', e = 'El reemplazo tiene que ser de media hora o más.'));
  begin v := public.reemplazo_ofrecer(ofrece || jsonb_build_object('persona', p_aus::text)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni a la persona del turno', e = 'Es la persona de ese turno.'));
  perform set_config('request.jwt.claims', como_c1, true);
  begin v := public.reemplazo_ofrecer(ofrece || jsonb_build_object('persona', p_c2::text)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ofrecer es de supervisión y administración', e = 'No tenés permiso para hacer esto.'));

  -- Lo que ve cada uno.
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('la persona ve su propuesta, con la sede y quién la ofrece',
    jsonb_array_length(v -> 'reemplazos') = 1
    and exists (select 1 from jsonb_array_elements(v -> 'reemplazos') x where x ->> 'id' = z1::text and x ->> 'sedeNombre' = 'Sede de prueba Centro'
      and x ->> 'porNombre' = 'Prueba Supervisión' and x ->> 'estado' = 'pendiente' and (x ->> 'ti')::integer = 915)
    and v -> 'sedesGeo' = '{}'::jsonb));
  perform set_config('request.jwt.claims', como_sup, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('supervisión ve todas las propuestas del turno y dónde queda cada sede',
    (select count(*) from jsonb_array_elements(v -> 'reemplazos') x where x ->> 'j' = j::text) = 3
    and v -> 'sedesGeo' -> s1::text = '[-32.8895, -68.8458]'::jsonb));

  -- No puede: avisa a supervisión.
  perform set_config('request.jwt.claims', como_c2, true);
  v := public.reemplazo_responder(z2, false);
  res := res || jsonb_build_array(jsonb_build_array('quien no puede, lo dice, y supervisión se entera',
    (select estado from dem.reemplazos where id = z2) = 'rechazado'
    and exists (select 1 from dem.notificaciones where clave = 'reemplazo-no:' || z2 and persona_id = p_sup and titulo = 'Prueba NoPuede no puede cubrir')));
  begin v := public.reemplazo_responder(z2, true); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('y no responde dos veces', e = 'Ya respondiste esta propuesta.'));
  begin v := public.reemplazo_responder(z1, true); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni responde una propuesta de otra persona', e = 'No encontramos esa propuesta.'));

  -- La primera que acepta se queda con el turno.
  perform set_config('request.jwt.claims', como_c1, true);
  v := public.reemplazo_responder(z1, true);
  select asignacion_id into nueva from dem.reemplazos where id = z1;
  res := res || jsonb_build_array(jsonb_build_array('acepta: queda una asignación de un día, por hora, al valor de la hora del turno que cubre',
    exists (select 1 from dem.asignaciones a where a.id = nueva and a.persona_id = p_c1 and a.sede_id = s1 and a.dias = array[extract(isodow from v_hoy)::smallint]
      and a.ti = 915 and a.tf = 1320 and a.modalidad = 'hora' and a.valor = dem.valor_reemplazo((select x from dem.asignaciones x where x.id = asig_aus), v_hoy)
      and a.desde = v_hoy and a.hasta = v_hoy and a.reemplaza = j and a.activa)));
  res := res || jsonb_build_array(jsonb_build_array('con su turno de hoy ya armado',
    exists (select 1 from dem.jornadas where asignacion_id = nueva and f = v_hoy and persona_id = p_c1 and ti = 915 and tf = 1320 and entrada is null)
    and exists (select 1 from jsonb_array_elements(v -> 'estado' -> 'jornadas') x where x ->> 'a' = nueva::text)
    and v -> 'estado' -> 'asigsReemplazo' ->> nueva::text = j::text));
  res := res || jsonb_build_array(jsonb_build_array('las otras propuestas se cierran, y supervisión se entera',
    (select estado from dem.reemplazos where id = z1) = 'aceptado' and (select estado from dem.reemplazos where id = z3) = 'cubierto'
    and exists (select 1 from dem.notificaciones where clave = 'reemplazo-si:' || z1 and persona_id = p_sup and titulo = 'Prueba Cubre cubre a Prueba Ausente')));
  res := res || jsonb_build_array(jsonb_build_array('y queda en el registro',
    exists (select 1 from dem.cambios where que = 'reemplazo' and autor_id = p_c1 and (datos ->> 'ausente')::integer = p_aus and (datos ->> 'por')::integer = p_sup
      and (datos ->> 'asignacion')::integer = nueva)));
  perform set_config('request.jwt.claims', como_c3, true);
  begin v := public.reemplazo_responder(z3, true); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('quien llega tarde ve que ya está cubierto', e = 'Ya lo cubrió otra persona. Gracias igual.'));
  perform set_config('request.jwt.claims', como_sup, true);
  begin v := public.reemplazo_ofrecer(ofrece || jsonb_build_object('persona', p_ocu::text)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('y no se ofrece más', e = 'Ese turno ya lo cubre Prueba Cubre.'));

  -- Cancelar un reemplazo que no empezó, y retirar una propuesta.
  v := public.reemplazo_retirar(z1);
  res := res || jsonb_build_array(jsonb_build_array('supervisión cancela un reemplazo que no empezó: su turno se va y la persona se entera',
    (select estado from dem.reemplazos where id = z1) = 'cancelado' and not (select activa from dem.asignaciones where id = nueva)
    and not exists (select 1 from dem.jornadas where asignacion_id = nueva)
    and exists (select 1 from dem.notificaciones where clave = 'reemplazo-cancelado:' || z1 and persona_id = p_c1)
    and exists (select 1 from dem.cambios where que = 'reemplazo_cancelado' and (datos ->> 'asignacion')::integer = nueva)));
  v := public.reemplazo_ofrecer(ofrece || jsonb_build_object('persona', p_c1::text));
  select max(id) into z4 from dem.reemplazos where jornada_id = j and persona_id = p_c1;
  v := public.reemplazo_retirar(z4);
  res := res || jsonb_build_array(jsonb_build_array('y retira una propuesta que espera respuesta', (select estado from dem.reemplazos where id = z4) = 'retirado'));
  perform set_config('request.jwt.claims', como_c1, true);
  begin v := public.reemplazo_responder(z4, true); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('una propuesta retirada ya no se acepta', e = 'Supervisión ya no necesita que lo cubras.'));

  -- Una propuesta sin respuesta vence a la hora en que empieza.
  perform set_config('request.jwt.claims', como_sup, true);
  v := public.reemplazo_ofrecer(jsonb_build_object('jornada', j::text, 'ti', 900, 'tf', 1320, 'persona', p_c2::text));
  select max(id) into zn from dem.reemplazos where jornada_id = j and persona_id = p_c2;
  perform set_config('dem.reloj', (v_ahora + interval '45 minutes')::text, true);
  perform set_config('request.jwt.claims', como_c2, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('sin respuesta a tiempo, figura como vencida',
    exists (select 1 from jsonb_array_elements(v -> 'reemplazos') x where x ->> 'id' = zn::text and x ->> 'estado' = 'vencido')));
  begin v := public.reemplazo_responder(zn, true); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('y ya no se acepta', e = 'Esa propuesta ya venció.'));

  -- Pasada la medianoche: el reemplazo va al día siguiente.
  perform set_config('dem.reloj', (v_ahora + interval '9 hours 30 minutes')::text, true);
  perform set_config('request.jwt.claims', como_sup, true);
  v := public.reemplazo_ofrecer(jsonb_build_object('jornada', j2::text, 'ti', 1500, 'tf', 1800, 'persona', p_c1::text));
  select max(id) into zn from dem.reemplazos where jornada_id = j2 and persona_id = p_c1;
  res := res || jsonb_build_array(jsonb_build_array('el aviso dice que es mañana',
    exists (select 1 from dem.notificaciones where clave = 'reemplazo:' || zn and titulo = 'Te ofrecen cubrir un turno mañana' and cuerpo like 'De 01:00 a 06:00 en %')));
  perform set_config('request.jwt.claims', como_c1, true);
  v := public.reemplazo_responder(zn, true);
  select asignacion_id into nueva from dem.reemplazos where id = zn;
  res := res || jsonb_build_array(jsonb_build_array('un reemplazo que arranca pasada la medianoche queda en el día siguiente',
    exists (select 1 from dem.asignaciones a where a.id = nueva and a.desde = v_hoy + 1 and a.hasta = v_hoy + 1 and a.ti = 60 and a.tf = 360
      and a.dias = array[extract(isodow from v_hoy + 1)::smallint] and a.valor = 8000)
    and not exists (select 1 from dem.jornadas where asignacion_id = nueva)));
  perform dem.generar_dia(v_hoy + 1);
  res := res || jsonb_build_array(jsonb_build_array('y su turno lo arma el proceso de ese día, como todos',
    exists (select 1 from dem.jornadas where asignacion_id = nueva and f = v_hoy + 1 and ti = 60 and tf = 360 and persona_id = p_c1)));

  res := res || jsonb_build_array(jsonb_build_array('la tabla nueva, con seguridad por fila',
    (select c.relrowsecurity from pg_class c join pg_namespace ns on ns.oid = c.relnamespace where ns.nspname = 'dem' and c.relname = 'reemplazos')));
  res := res || jsonb_build_array(jsonb_build_array('las funciones nuevas, solo con sesión',
    not has_function_privilege('anon', 'public.reemplazo_ofrecer(jsonb)', 'execute') and has_function_privilege('authenticated', 'public.reemplazo_ofrecer(jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.reemplazo_responder(bigint, boolean)', 'execute')
    and not has_function_privilege('anon', 'public.reemplazo_retirar(bigint)', 'execute')));

  raise exception 'RESULTADO % pruebas, fallaron: %', jsonb_array_length(res),
    coalesce((select jsonb_agg(x -> 0) from jsonb_array_elements(res) x where (x ->> 1)::boolean is not true), '[]'::jsonb);
end $$;
