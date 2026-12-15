-- Pruebas de 020_fichar_sin_senal.sql: fichajes guardados sin señal que llegan después. La hora (corregida por el reloj del
-- teléfono), el código de esa hora, lo que queda para revisar, el turno cerrado como inasistencia que se vuelve a abrir,
-- que no se repitan y lo que se rechaza. Sirve con la base en uso: crea sus personas, sedes y turnos dentro de la
-- transacción, con el reloj fijo a las 12:00 de hoy, y termina con un error a propósito, así no queda nada guardado y el
-- resultado vuelve en el mensaje ("RESULTADO n pruebas, fallaron: [...]"). Se ejecuta con una sesión de mantenimiento.
do $$
declare
  res jsonb := '[]'::jsonb;
  v jsonb; e text; n integer;
  a_col uuid; a_sup uuid; a_otro uuid; p_col integer; p_sup integer; p_otro integer;
  s_pan integer; s_imp integer; s_ubi integer; sec bytea; fijo text;
  g integer; j1 bigint; j2 bigint; j3 bigint; j4 bigint; j5 bigint; j6 bigint;
  v_hoy date := (now() at time zone dem.zona())::date;
  v_ahora timestamptz;
  ms bigint;
  u1 text := gen_random_uuid()::text;
  disp text := 'telefono-de-prueba-81-0123456789';
  como_col text; como_sup text; como_otro text;
  base jsonb;
  mid bigint;
begin
  v_ahora := dem.instante(v_hoy, 720);
  perform set_config('request.jwt.claims', '{}', true);
  perform set_config('dem.reloj', v_ahora::text, true);
  ms := (extract(epoch from v_ahora) * 1000)::bigint;
  a_col := dem.crear_acceso('99000081', 'clave-prueba-81');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_col, '99000081', 'Prueba', 'Sin Señal', 'colaborador', true, false) returning id into p_col;
  a_sup := dem.crear_acceso('99000082', 'clave-prueba-82');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_sup, '99000082', 'Prueba', 'Supervisión', 'supervisor', true, false) returning id into p_sup;
  a_otro := dem.crear_acceso('99000083', 'clave-prueba-83');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_otro, '99000083', 'Prueba', 'Otra', 'colaborador', true, false) returning id into p_otro;
  como_col := json_build_object('sub', a_col, 'role', 'authenticated')::text;
  como_sup := json_build_object('sub', a_sup, 'role', 'authenticated')::text;
  como_otro := json_build_object('sub', a_otro, 'role', 'authenticated')::text;

  insert into dem.sedes (nombre, verificacion, lat, lon) values ('Prueba con pantalla', 'pantalla', -32.8895, -68.8458) returning id, secreto into s_pan, sec;
  insert into dem.sedes (nombre, verificacion, lat, lon) values ('Prueba con QR impreso', 'impreso', -32.8908, -68.8872) returning id, codigo_fijo into s_imp, fijo;
  insert into dem.sedes (nombre, verificacion, lat, lon) values ('Prueba con ubicación', 'ubicacion', -32.9261, -68.8017) returning id into s_ubi;
  -- Turnos de hoy, cada uno con su asignación (todos los días, con el mismo horario): j1 de 10 a 14 en curso; j2 de 6 a 11,
  -- ya terminado; j3 de 8 a 16 con QR impreso; j4 de 8 a 16 por ubicación; j5 de 11 a 15; j6 de 15 a 17, que no empezó.
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor) values (p_col, s_pan, '{1,2,3,4,5,6,7}', 600, 840, 'hora', 1000) returning id into g;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf) values (g, p_col, s_pan, v_hoy, 600, 840) returning id into j1;
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor) values (p_col, s_pan, '{1,2,3,4,5,6,7}', 360, 660, 'hora', 1000) returning id into g;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf) values (g, p_col, s_pan, v_hoy, 360, 660) returning id into j2;
  base := jsonb_build_object('asig', g::text, 'f', v_hoy::text);
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor) values (p_col, s_imp, '{1,2,3,4,5,6,7}', 480, 960, 'hora', 1000) returning id into g;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf) values (g, p_col, s_imp, v_hoy, 480, 960) returning id into j3;
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor) values (p_col, s_ubi, '{1,2,3,4,5,6,7}', 480, 960, 'hora', 1000) returning id into g;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf) values (g, p_col, s_ubi, v_hoy, 480, 960) returning id into j4;
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor) values (p_col, s_pan, '{1,2,3,4,5,6,7}', 660, 900, 'hora', 1000) returning id into g;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf) values (g, p_col, s_pan, v_hoy, 660, 900) returning id into j5;
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor) values (p_col, s_pan, '{1,2,3,4,5,6,7}', 900, 1020, 'hora', 1000) returning id into g;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf) values (g, p_col, s_pan, v_hoy, 900, 1020) returning id into j6;

  perform set_config('request.jwt.claims', como_col, true);
  -- Entrada guardada a las 09:58 con el código que mostraba la pantalla a esa hora; llega a las 12:00.
  v := public.fichar_diferido(jsonb_build_object('uid', u1, 'jornada', j1::text, 'tipo', 'entrada', 'via', 'qr',
    'codigo', dem.totp(sec, floor((ms - 122 * 60000) / 30000.0)::bigint), 'lat', -32.8895, 'lon', -68.8458, 'precision', 12,
    'dispositivo', disp, 'equipo', 'Android, Chrome', 'momento', ms - 122 * 60000, 'enviado', ms));
  res := res || jsonb_build_array(jsonb_build_array('la entrada guardada llega con la hora en que se fichó y el código de esa hora',
    (v ->> 'ok')::boolean and not (v ->> 'revisar')::boolean
    and (select dem.rel(entrada, f) = 598 and metodo_in = 'qr' and not cerrada from dem.jornadas where id = j1)
    and (select diferida and codigo_ok and desfase_s = 0 and geo = 'ok' and dispositivo = 'nuevo' and uid = u1::uuid
           from dem.marcas where jornada_id = j1 and tipo = 'entrada')));
  v := public.fichar_diferido(jsonb_build_object('uid', u1, 'jornada', j1::text, 'tipo', 'entrada', 'codigo', '000000',
    'momento', ms - 120 * 60000, 'enviado', ms));
  res := res || jsonb_build_array(jsonb_build_array('si el teléfono la manda dos veces, queda una sola',
    (v ->> 'repetida')::boolean and (select count(*) from dem.marcas where jornada_id = j1) = 1));
  v := public.fichar_diferido(jsonb_build_object('uid', gen_random_uuid()::text, 'jornada', j1::text, 'tipo', 'entrada', 'codigo', '000000',
    'momento', ms - 60 * 60000, 'enviado', ms));
  res := res || jsonb_build_array(jsonb_build_array('si la entrada ya estaba, no se repite',
    (v ->> 'yaEstaba')::boolean and (select count(*) from dem.marcas where jornada_id = j1) = 1));
  -- Salida a las 11:55 con un código equivocado: entra, pero queda para revisar.
  v := public.fichar_diferido(jsonb_build_object('uid', gen_random_uuid()::text, 'jornada', j1::text, 'tipo', 'salida', 'via', 'codigo',
    'codigo', '000000', 'lat', -32.8895, 'lon', -68.8458, 'dispositivo', disp, 'datos', jsonb_build_object('conf', true),
    'momento', ms - 5 * 60000, 'enviado', ms));
  res := res || jsonb_build_array(jsonb_build_array('una salida con un código que no era el de esa hora entra, para revisar',
    (v ->> 'ok')::boolean and (v ->> 'revisar')::boolean
    and (select cerrada and conf and dem.rel(salida, f) = 715 and metodo_out = 'codigo' from dem.jornadas where id = j1)
    and (select codigo_ok is false and dispositivo = 'registrado' from dem.marcas where jornada_id = j1 and tipo = 'salida')));

  -- El turno de 6 a 11 terminó sin entrada: el servidor lo cerró como inasistencia. Las marcas guardadas lo completan.
  perform dem.asegurar(true);
  res := res || jsonb_build_array(jsonb_build_array('sin señal en todo el turno, el servidor lo cierra como inasistencia',
    (select cerrada and entrada is null from dem.jornadas where id = j2)));
  v := public.fichar_diferido(base || jsonb_build_object('uid', gen_random_uuid()::text, 'tipo', 'entrada', 'via', 'codigo',
    'codigo', dem.totp(sec, floor((ms - 359 * 60000) / 30000.0)::bigint), 'dispositivo', disp, 'momento', ms - 359 * 60000, 'enviado', ms));
  res := res || jsonb_build_array(jsonb_build_array('la entrada guardada lo vuelve a abrir, aunque el teléfono no conociera el turno',
    (v ->> 'ok')::boolean and (select not cerrada and dem.rel(entrada, f) = 361 from dem.jornadas where id = j2)));
  v := public.fichar_diferido(base || jsonb_build_object('uid', gen_random_uuid()::text, 'tipo', 'salida', 'via', 'codigo',
    'codigo', dem.totp(sec, floor((ms - 61 * 60000) / 30000.0)::bigint), 'dispositivo', disp, 'datos', jsonb_build_object('conf', true),
    'momento', ms - 61 * 60000, 'enviado', ms));
  res := res || jsonb_build_array(jsonb_build_array('y la salida lo cierra con sus horas',
    (v ->> 'ok')::boolean and not (v ->> 'revisar')::boolean and (select cerrada and conf and dem.rel(salida, f) = 659 from dem.jornadas where id = j2)));

  -- QR impreso y solo ubicación.
  v := public.fichar_diferido(jsonb_build_object('uid', gen_random_uuid()::text, 'jornada', j3::text, 'tipo', 'entrada', 'codigo', upper(fijo),
    'lat', -32.8908, 'lon', -68.8872, 'dispositivo', disp, 'momento', ms - 30 * 60000, 'enviado', ms));
  res := res || jsonb_build_array(jsonb_build_array('con QR impreso, el código de la sede',
    (v ->> 'ok')::boolean and (select codigo_ok and via = 'impreso' from dem.marcas where jornada_id = j3)));
  begin
    v := public.fichar_diferido(jsonb_build_object('uid', gen_random_uuid()::text, 'jornada', j4::text, 'tipo', 'entrada', 'dispositivo', disp,
      'momento', ms - 30 * 60000, 'enviado', ms));
    e := 'sin error';
  exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('en una sede por ubicación, sin ubicación no entra',
    e = 'Para fichar en esta sede hace falta la ubicación, y ese fichaje se guardó sin ella. Pedile a tu supervisor que cargue las horas.'));
  v := public.fichar_diferido(jsonb_build_object('uid', gen_random_uuid()::text, 'jornada', j4::text, 'tipo', 'entrada', 'dispositivo', disp,
    'lat', -32.8895, 'lon', -68.8458, 'precision', 10, 'momento', ms - 30 * 60000, 'enviado', ms));
  res := res || jsonb_build_array(jsonb_build_array('y lejos de la sede entra, para revisar',
    (v ->> 'ok')::boolean and (v ->> 'revisar')::boolean and (select geo = 'lejos' and codigo_ok is null from dem.marcas where jornada_id = j4)));

  -- El reloj del teléfono adelantado 10 minutos: la hora se corrige y queda para revisar.
  v := public.fichar_diferido(jsonb_build_object('uid', gen_random_uuid()::text, 'jornada', j5::text, 'tipo', 'entrada', 'via', 'codigo',
    'codigo', dem.totp(sec, floor(ms / 30000.0)::bigint), 'lat', -32.8895, 'lon', -68.8458, 'dispositivo', disp,
    'momento', ms + 600000, 'enviado', ms + 600000));
  res := res || jsonb_build_array(jsonb_build_array('con el reloj del teléfono corrido, la hora se corrige y queda para revisar',
    (v ->> 'ok')::boolean and (v ->> 'revisar')::boolean
    and (select dem.rel(momento, v_hoy) = 720 and desfase_s = 600 and codigo_ok from dem.marcas where jornada_id = j5)));

  -- Lo que no entra.
  begin
    v := public.fichar_diferido(jsonb_build_object('uid', gen_random_uuid()::text, 'jornada', j6::text, 'tipo', 'entrada', 'codigo', '1',
      'momento', ms - 4 * 86400000::bigint, 'enviado', ms));
    e := 'sin error';
  exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('lo guardado hace más de tres días',
    e = 'Ese fichaje quedó guardado en el teléfono hace más de tres días. Pedile a tu supervisor que cargue las horas.'));
  begin
    v := public.fichar_diferido(jsonb_build_object('uid', gen_random_uuid()::text, 'jornada', j6::text, 'tipo', 'entrada', 'codigo', '1',
      'momento', ms + 5 * 60000, 'enviado', ms));
    e := 'sin error';
  exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('una hora que todavía no llegó', e = 'La hora de ese fichaje es posterior a ahora.'));
  begin
    v := public.fichar_diferido(jsonb_build_object('uid', gen_random_uuid()::text, 'jornada', j6::text, 'tipo', 'entrada', 'codigo', '1',
      'momento', ms - 4 * 3600000, 'enviado', ms));
    e := 'sin error';
  exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('una entrada lejos del horario del turno', e = 'Ese fichaje de entrada no corresponde al horario del turno.'));
  begin
    v := public.fichar_diferido(jsonb_build_object('uid', gen_random_uuid()::text, 'jornada', j6::text, 'tipo', 'salida', 'codigo', '1',
      'momento', ms - 60000, 'enviado', ms));
    e := 'sin error';
  exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('una salida sin entrada', e = 'Primero tiene que estar registrada la entrada.'));
  begin
    v := public.fichar_diferido(jsonb_build_object('jornada', j6::text, 'tipo', 'entrada', 'momento', ms, 'enviado', ms));
    e := 'sin error';
  exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('un pedido sin su número', e = 'No se entendió el pedido.'));
  perform set_config('request.jwt.claims', como_otro, true);
  begin
    v := public.fichar_diferido(jsonb_build_object('uid', gen_random_uuid()::text, 'jornada', j6::text, 'tipo', 'entrada', 'codigo', '1',
      'momento', ms - 60000, 'enviado', ms));
    e := 'sin error';
  exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni el turno de otra persona', e = 'No encontramos ese turno.'));

  -- Lo que ve supervisión, y anular una entrada guardada.
  perform set_config('request.jwt.claims', como_col, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('a quien trabaja no le llega la lista para revisar', not (v ? 'diferidas')));
  perform set_config('request.jwt.claims', como_sup, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('supervisión recibe las guardadas sin señal que hay que revisar, con el motivo',
    (select count(*) from jsonb_array_elements(v -> 'diferidas') x where x ->> 'c' = p_col::text) = 3
    and exists (select 1 from jsonb_array_elements(v -> 'diferidas') x where x ->> 'j' = j1::text and x ->> 'tipo' = 'salida' and x -> 'cod' = 'false'::jsonb and (x ->> 'dif')::boolean)
    and exists (select 1 from jsonb_array_elements(v -> 'diferidas') x where x ->> 'j' = j5::text and (x ->> 'reloj')::integer = 600)
    and exists (select 1 from jsonb_array_elements(v -> 'diferidas') x where x ->> 'j' = j4::text and x ->> 'geo' = 'lejos')));
  select id into mid from dem.marcas where jornada_id = j2 and tipo = 'entrada';
  v := public.sup_marca(mid, 'anular');
  res := res || jsonb_build_array(jsonb_build_array('si supervisión anula la entrada guardada, el turno vuelve a ser inasistencia',
    (select cerrada and entrada is null and salida is null from dem.jornadas where id = j2)));

  res := res || jsonb_build_array(jsonb_build_array('solo con sesión',
    not has_function_privilege('anon', 'public.fichar_diferido(jsonb)', 'execute')
    and has_function_privilege('authenticated', 'public.fichar_diferido(jsonb)', 'execute')));

  raise exception 'RESULTADO % pruebas, fallaron: %', jsonb_array_length(res),
    coalesce((select jsonb_agg(x -> 0) from jsonb_array_elements(res) x where (x ->> 1)::boolean is not true), '[]'::jsonb);
end $$;
