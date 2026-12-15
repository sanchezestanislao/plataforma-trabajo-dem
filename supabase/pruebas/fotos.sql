-- Pruebas de 019_fotos_en_novedades.sql: la novedad con sus fotos, los límites, que si una foto no sirve no se guarda
-- nada, y quién puede verlas. Sirve con la base en uso: crea sus personas y su sede dentro de la transacción y termina
-- con un error a propósito, así no queda nada guardado y el resultado vuelve en el mensaje
-- ("RESULTADO n pruebas, fallaron: [...]"). Se ejecuta con una sesión de mantenimiento (usuario postgres).
do $$
declare
  res jsonb := '[]'::jsonb;
  v jsonb; e text; n integer; k integer;
  a_col uuid; a_otro uuid; a_sup uuid; p_col integer; p_otro integer; p_sup integer;
  s integer; nid bigint; otra bigint;
  jpg text := encode('\xffd8ffe000104a464946'::bytea || extensions.gen_random_bytes(300), 'base64');
  gif text := encode(convert_to('GIF89a', 'UTF8') || extensions.gen_random_bytes(300), 'base64');
  pesada text := encode('\xffd8ff'::bytea || decode(repeat('ab', 700000), 'hex'), 'base64');
  como_col text; como_otro text; como_sup text;
  nov jsonb;
begin
  perform set_config('request.jwt.claims', '{}', true);
  a_col := dem.crear_acceso('99000071', 'clave-prueba-71');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_col, '99000071', 'Prueba', 'Fotos', 'colaborador', true, false) returning id into p_col;
  a_otro := dem.crear_acceso('99000072', 'clave-prueba-72');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_otro, '99000072', 'Prueba', 'Otra', 'colaborador', true, false) returning id into p_otro;
  a_sup := dem.crear_acceso('99000073', 'clave-prueba-73');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_sup, '99000073', 'Prueba', 'Supervisión', 'supervisor', true, false) returning id into p_sup;
  insert into dem.sedes (nombre, verificacion) values ('Sede de prueba fotos', 'ubicacion') returning id into s;
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor, activa)
  values (p_col, s, '{1,2,3,4,5,6,7}', 480, 720, 'hora', 1000, true);
  como_col := json_build_object('sub', a_col, 'role', 'authenticated')::text;
  como_otro := json_build_object('sub', a_otro, 'role', 'authenticated')::text;
  como_sup := json_build_object('sub', a_sup, 'role', 'authenticated')::text;
  nov := jsonb_build_object('tipo', 'equipo', 'crit', 'media', 'texto', 'Se rompió la aspiradora', 'sede', s::text);

  -- La novedad con dos fotos.
  perform set_config('request.jwt.claims', como_col, true);
  v := public.novedad(nov || jsonb_build_object('fotos', jsonb_build_array(jpg, jpg)));
  select id into nid from dem.novedades where persona_id = p_col order by id desc limit 1;
  res := res || jsonb_build_array(jsonb_build_array('la novedad se guarda con sus fotos, en orden',
    (select foto from dem.novedades where id = nid) = '2'
    and (select array_agg(orden::integer order by orden) from dem.novedad_fotos where novedad_id = nid) = array[1, 2]
    and (select bool_and(substring(datos from 1 for 3) = '\xffd8ff'::bytea) from dem.novedad_fotos where novedad_id = nid)));
  res := res || jsonb_build_array(jsonb_build_array('el estado dice cuántas fotos tiene, sin traerlas',
    exists (select 1 from jsonb_array_elements(v -> 'estado' -> 'novedades') x where x ->> 'id' = nid::text and x ->> 'foto' = '2')
    and position(left(translate(jpg, E'\n', ''), 40) in (v -> 'estado')::text) = 0));

  v := public.novedad(nov);
  res := res || jsonb_build_array(jsonb_build_array('sin fotos, como siempre',
    (select foto = '' and not exists (select 1 from dem.novedad_fotos f where f.novedad_id = x.id)
       from dem.novedades x where x.persona_id = p_col order by x.id desc limit 1)));

  -- Los límites, y que si una foto no sirve no se guarda nada.
  select count(*) into n from dem.novedades where persona_id = p_col;
  select count(*) into k from dem.novedad_fotos;
  begin v := public.novedad(nov || jsonb_build_object('fotos', jsonb_build_array(jpg, jpg, jpg, jpg))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('hasta 3 fotos por novedad', e = 'Podés mandar hasta 3 fotos por novedad.'));
  begin v := public.novedad(nov || jsonb_build_object('fotos', jsonb_build_array(jpg, gif))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('solo JPEG', e = 'No pudimos leer una de las fotos. Sacala de nuevo.'));
  begin v := public.novedad(nov || jsonb_build_object('fotos', jsonb_build_array('esto no es una foto %%%'))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni algo que no se puede leer', e = 'No pudimos leer una de las fotos. Sacala de nuevo.'));
  begin v := public.novedad(nov || jsonb_build_object('fotos', jsonb_build_array(pesada))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni una foto demasiado pesada', e = 'Una de las fotos es muy pesada. Sacala de nuevo.'));
  res := res || jsonb_build_array(jsonb_build_array('si una foto no sirve, no queda ni la novedad ni las otras fotos',
    (select count(*) from dem.novedades where persona_id = p_col) = n and (select count(*) from dem.novedad_fotos) = k));

  -- Quién las ve.
  v := public.novedad_fotos(nid);
  res := res || jsonb_build_array(jsonb_build_array('quien la mandó ve sus fotos, enteras y en orden',
    jsonb_array_length(v -> 'fotos') = 2 and v -> 'fotos' ->> 0 = translate(jpg, E'\n', '') and decode(v -> 'fotos' ->> 1, 'base64') = decode(jpg, 'base64')));
  perform set_config('request.jwt.claims', como_sup, true);
  v := public.novedad_fotos(nid);
  res := res || jsonb_build_array(jsonb_build_array('supervisión también', jsonb_array_length(v -> 'fotos') = 2));
  perform set_config('request.jwt.claims', como_otro, true);
  begin v := public.novedad_fotos(nid); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('otro colaborador no', e = 'No encontramos esa novedad.'));
  begin v := public.novedad_fotos(-1); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni una que no existe', e = 'No encontramos esa novedad.'));

  -- Hasta 30 fotos por persona en un día.
  perform set_config('request.jwt.claims', como_col, true);
  for n in 1..9 loop
    insert into dem.novedades (persona_id, sede_id, tipo, crit, texto, foto) values (p_col, s, 'otra', 'baja', 'Prueba ' || n, '3') returning id into otra;
    insert into dem.novedad_fotos (novedad_id, orden, datos) select otra, o, decode(jpg, 'base64') from generate_series(1, 3) o;
  end loop;
  begin v := public.novedad(nov || jsonb_build_object('fotos', jsonb_build_array(jpg, jpg))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('hasta 30 fotos por persona en un día',
    e = 'Llegaste al límite de fotos por hoy. Mandá la novedad sin foto y contá lo que pasó.'));
  v := public.novedad(nov || jsonb_build_object('fotos', jsonb_build_array(jpg)));
  res := res || jsonb_build_array(jsonb_build_array('la que entra justo, entra', (v ->> 'ok')::boolean));

  res := res || jsonb_build_array(jsonb_build_array('la tabla nueva, con seguridad por fila',
    (select c.relrowsecurity from pg_class c join pg_namespace ns on ns.oid = c.relnamespace where ns.nspname = 'dem' and c.relname = 'novedad_fotos')));
  res := res || jsonb_build_array(jsonb_build_array('las fotos se piden solo con sesión',
    not has_function_privilege('anon', 'public.novedad_fotos(bigint)', 'execute')
    and has_function_privilege('authenticated', 'public.novedad_fotos(bigint)', 'execute')));

  raise exception 'RESULTADO % pruebas, fallaron: %', jsonb_array_length(res),
    coalesce((select jsonb_agg(x -> 0) from jsonb_array_elements(res) x where (x ->> 1)::boolean is not true), '[]'::jsonb);
end $$;
