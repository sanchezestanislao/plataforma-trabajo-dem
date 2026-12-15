-- Pruebas de 014_supervision_horas_y_claves.sql: cargar horas a mano (y deshacerlo), la clave provisoria de un colaborador
-- y el historial de una persona. Sirve con la base en uso: crea sus personas, su sede y sus turnos dentro de la transacción
-- y termina con un error a propósito, así no queda nada guardado y el resultado vuelve en el mensaje
-- ("RESULTADO n pruebas, fallaron: [...]"). Se ejecuta con una sesión de mantenimiento (usuario postgres).
do $$
declare
  res jsonb := '[]'::jsonb;
  v jsonb; e text; clave text;
  a_sup uuid; a_col uuid; a_adm uuid; p_sup integer; p_col integer; p_adm integer;
  s integer; a integer; a2 integer; j1 bigint; j2 bigint; j3 bigint; j4 bigint; b bigint;
  d0 date := dem.hoy() - 3;
  como_sup text; como_col text;
begin
  perform set_config('request.jwt.claims', '{}', true);
  a_sup := dem.crear_acceso('99000021', 'clave-prueba-21');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_sup, '99000021', 'Prueba', 'Supervisión', 'supervisor', true, false) returning id into p_sup;
  a_col := dem.crear_acceso('99000022', 'clave-prueba-22');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_col, '99000022', 'Prueba', 'Colaboradora', 'colaborador', true, false) returning id into p_col;
  a_adm := dem.crear_acceso('99000023', 'clave-prueba-23');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_adm, '99000023', 'Prueba', 'Administración', 'admin', true, false) returning id into p_adm;
  como_sup := json_build_object('sub', a_sup, 'role', 'authenticated')::text;
  como_col := json_build_object('sub', a_col, 'role', 'authenticated')::text;

  -- Una sede y dos asignaciones inactivas (así no generan turnos nuevos), con sus turnos de días pasados:
  -- j1, una inasistencia; j2, entrada marcada por la persona y cerrada sola; j3, una inasistencia de noche; j4, mañana.
  insert into dem.sedes (nombre, verificacion) values ('Sede de prueba', 'impreso') returning id into s;
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor, activa)
  values (p_col, s, '{1,2,3,4,5,6,7}', 480, 840, 'hora', 7000, false) returning id into a;
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor, activa)
  values (p_col, s, '{1,2,3,4,5,6,7}', 1320, 1800, 'hora', 7000, false) returning id into a2;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf, cerrada) values (a, p_col, s, d0, 480, 840, true) returning id into j1;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf, entrada, metodo_in, metodo_out, cerrada)
  values (a, p_col, s, d0 - 1, 480, 840, dem.instante(d0 - 1, 485), 'qr', 'auto', true) returning id into j2;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf, cerrada) values (a2, p_col, s, d0 - 2, 1320, 1800, true) returning id into j3;
  insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf) values (a, p_col, s, dem.hoy() + 1, 480, 840) returning id into j4;

  -- Cargar horas a mano
  perform set_config('request.jwt.claims', como_col, true);
  begin v := public.sup_horas(j1, 485, 840, 'telefono'); e := 'sin error'; exception when others then e := sqlstate; end;
  res := res || jsonb_build_array(jsonb_build_array('un colaborador no carga horas', e = 'DEM04'));
  perform set_config('request.jwt.claims', como_sup, true);
  begin v := public.sup_horas(j1, 485, 840, 'nada'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('pide el motivo', e = 'Elegí el motivo.'));
  begin v := public.sup_horas(j1, 485, 470, 'telefono'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('la salida después de la entrada', e = 'La salida tiene que ser posterior a la entrada de las 08:05.'));
  begin v := public.sup_horas(j1, 485, null, 'telefono'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('en un turno cerrado la salida hace falta', e = 'Indicá la hora de salida.'));
  begin v := public.sup_horas(j1, 200, 840, 'telefono'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('la entrada cerca del turno', e = 'La entrada tiene que estar dentro del turno, de 08:00 a 14:00, o hasta 3 horas antes.'));
  begin v := public.sup_horas(j4, 485, 840, 'telefono'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('un turno que no empezó no admite carga', e = 'Ese turno ya no admite carga manual.'));

  v := public.sup_horas(j1, 485, 840, 'telefono');
  res := res || jsonb_build_array(jsonb_build_array('carga la entrada y la salida de una inasistencia',
    (select entrada = dem.instante(d0, 485) and salida = dem.instante(d0, 840) and metodo_in = 'supervisor' and metodo_out = 'supervisor' and cerrada
       from dem.jornadas where id = j1)));
  res := res || jsonb_build_array(jsonb_build_array('con dos marcas de quien las cargó',
    (select count(*) = 2 and bool_and(via = 'supervisor' and autor_id = p_sup and revisada and not anulada) from dem.marcas where jornada_id = j1)));
  select id into b from dem.bitacora where jornada_id = j1 order by id desc limit 1;
  res := res || jsonb_build_array(jsonb_build_array('queda en la bitácora con el motivo y lo de antes',
    (select texto = 'Prueba Colaboradora, ' || dem.fecha_corta(d0) || ' en Sede de prueba: horas cargadas a mano, de 08:05 a 14:00 (no le anduvo el teléfono)'
            and autor_id = p_sup and antes is not null and jsonb_array_length(antes -> 'marcas') = 2 from dem.bitacora where id = b)));
  res := res || jsonb_build_array(jsonb_build_array('el estado la marca como carga manual',
    (select (x ->> 'manual')::boolean from jsonb_array_elements(v -> 'estado' -> 'bitacora') x where x ->> 'id' = b::text)));

  v := public.sup_deshacer(b);
  res := res || jsonb_build_array(jsonb_build_array('deshacerla devuelve la inasistencia',
    (select entrada is null and salida is null and metodo_in is null and metodo_out is null and cerrada from dem.jornadas where id = j1)
    and (select bool_and(anulada) from dem.marcas where jornada_id = j1)
    and not exists (select 1 from dem.bitacora where id = b)));

  v := public.sup_horas(j2, null, 735, 'senal');
  res := res || jsonb_build_array(jsonb_build_array('con la entrada de la persona, carga solo la salida',
    (select entrada = dem.instante(d0 - 1, 485) and metodo_in = 'qr' and salida = dem.instante(d0 - 1, 735) and metodo_out = 'supervisor' from dem.jornadas where id = j2)
    and (select texto like '%: salida cargada a mano, a las 12:15 (no había señal ni internet)' from dem.bitacora where jornada_id = j2 order by id desc limit 1)));
  v := public.sup_horas(j2, 470, 740, 'senal');
  res := res || jsonb_build_array(jsonb_build_array('corrige lo que cargó supervisión, sin tocar la marca de la persona',
    (select entrada = dem.instante(d0 - 1, 485) and metodo_in = 'qr' and salida = dem.instante(d0 - 1, 740) from dem.jornadas where id = j2)));
  v := public.sup_horas(j3, 1310, 365, 'olvido');
  res := res || jsonb_build_array(jsonb_build_array('en un turno de noche la salida es la del día siguiente',
    (select entrada = dem.instante(d0 - 2, 1310) and salida = dem.instante(d0 - 2, 1805) from dem.jornadas where id = j3)));

  -- Clave provisoria
  clave := public.sup_restablecer(p_col) ->> 'clave';
  res := res || jsonb_build_array(jsonb_build_array('da una clave provisoria de 8 números que sirve para entrar',
    clave ~ '^[0-9]{8}$'
    and (select extensions.crypt(clave, encrypted_password) = encrypted_password from auth.users where id = a_col)
    and (select p.debe_cambiar_clave and p.clave_provisoria = u.encrypted_password from dem.personas p join auth.users u on u.id = p.auth_id where p.id = p_col)));
  res := res || jsonb_build_array(jsonb_build_array('y queda registrado quién la restableció',
    exists (select 1 from dem.cambios where que = 'restablecer' and autor_id = p_sup and (datos ->> 'persona')::integer = p_col)));
  begin v := public.sup_restablecer(p_adm); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('no la de administración', e = 'Supervisión restablece solo la clave de un colaborador.'));
  begin v := public.sup_restablecer(p_sup); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni la propia', e = 'Tu propia clave se cambia desde Configuración, con Cambiar clave.'));

  perform set_config('request.jwt.claims', como_col, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('la persona sabe que entró con una provisoria', (v -> 'yo' ->> 'provisoria')::boolean and (v -> 'yo' ->> 'debeCambiarClave')::boolean));
  begin v := public.clave_cambiada(); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('no puede quedarse con la provisoria', e = 'Elegí una clave distinta de la provisoria.'));
  perform dem.poner_clave(a_col, 'otra-clave-22');
  v := public.clave_cambiada();
  res := res || jsonb_build_array(jsonb_build_array('con una clave nueva sigue como siempre',
    (select not debe_cambiar_clave and clave_provisoria is null from dem.personas where id = p_col)));
  begin v := public.sup_historial(p_col); e := 'sin error'; exception when others then e := sqlstate; end;
  res := res || jsonb_build_array(jsonb_build_array('un colaborador no ve historiales', e = 'DEM04'));

  -- Historial
  perform set_config('request.jwt.claims', como_sup, true);
  v := public.sup_historial(p_col);
  res := res || jsonb_build_array(jsonb_build_array('el historial va desde el primer día de hace cinco meses',
    (v ->> 'desde')::date = (date_trunc('month', dem.hoy()) - interval '5 months')::date));
  res := res || jsonb_build_array(jsonb_build_array('con los turnos de la persona hasta hoy',
    jsonb_array_length(v -> 'jornadas') = (select count(*) from dem.jornadas where persona_id = p_col and f between (v ->> 'desde')::date and dem.hoy())
    and not exists (select 1 from jsonb_array_elements(v -> 'jornadas') x where x ->> 'id' = j4::text)
    and exists (select 1 from jsonb_array_elements(v -> 'jornadas') x where x ->> 'id' = j3::text and (x ->> 'salida')::integer = 1805)));
  begin v := public.sup_historial(-1); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('una persona que no existe', e = 'No se encontró la persona.'));

  raise exception 'RESULTADO % pruebas, fallaron: %', jsonb_array_length(res),
    coalesce((select jsonb_agg(x -> 0) from jsonb_array_elements(res) x where (x ->> 1)::boolean is not true), '[]'::jsonb);
end $$;
