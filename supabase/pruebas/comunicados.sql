-- Pruebas de 017_comunicados.sql: mandar un comunicado a una sede o a todo el personal, confirmar la lectura, retirarlo y
-- la copia de los datos con pedidos y comunicados. Sirve con la base en uso: crea sus personas y su sede dentro de la
-- transacción y termina con un error a propósito, así no queda nada guardado y el resultado vuelve en el mensaje
-- ("RESULTADO n pruebas, fallaron: [...]"). Se ejecuta con una sesión de mantenimiento (usuario postgres).
do $$
declare
  res jsonb := '[]'::jsonb;
  v jsonb; e text;
  a_adm uuid; a_sup uuid; a_c1 uuid; a_c2 uuid; p_adm integer; p_sup integer; p_c1 integer; p_c2 integer;
  s integer; s2 integer; x1 bigint; x2 bigint; x3 bigint;
  como_adm text; como_sup text; como_c1 text; como_c2 text;
begin
  perform set_config('request.jwt.claims', '{}', true);
  a_adm := dem.crear_acceso('99000051', 'clave-prueba-51');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_adm, '99000051', 'Prueba', 'Administración', 'admin', true, false) returning id into p_adm;
  a_sup := dem.crear_acceso('99000052', 'clave-prueba-52');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_sup, '99000052', 'Prueba', 'Supervisión', 'supervisor', true, false) returning id into p_sup;
  a_c1 := dem.crear_acceso('99000053', 'clave-prueba-53');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_c1, '99000053', 'Prueba', 'Uno', 'colaborador', true, false) returning id into p_c1;
  a_c2 := dem.crear_acceso('99000054', 'clave-prueba-54');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_c2, '99000054', 'Prueba', 'Dos', 'colaborador', true, false) returning id into p_c2;
  como_adm := json_build_object('sub', a_adm, 'role', 'authenticated')::text;
  como_sup := json_build_object('sub', a_sup, 'role', 'authenticated')::text;
  como_c1 := json_build_object('sub', a_c1, 'role', 'authenticated')::text;
  como_c2 := json_build_object('sub', a_c2, 'role', 'authenticated')::text;

  -- Una sede con las dos colaboradoras y la supervisión trabajando ahí, y otra sin nadie.
  insert into dem.sedes (nombre, verificacion) values ('Sede de prueba', 'impreso') returning id into s;
  insert into dem.sedes (nombre, verificacion) values ('Sede de prueba vacía', 'impreso') returning id into s2;
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor, activa)
  values (p_c1, s, '{1,2,3,4,5,6,7}', 480, 840, 'hora', 1000, true), (p_c2, s, '{1,2,3,4,5,6,7}', 480, 840, 'hora', 1000, true),
         (p_sup, s, '{1,2,3,4,5,6,7}', 480, 840, 'hora', 1000, true);

  perform set_config('request.jwt.claims', como_c1, true);
  begin v := public.comunicado_nuevo(jsonb_build_object('texto', 'Hola')); e := 'sin error'; exception when others then e := sqlstate; end;
  res := res || jsonb_build_array(jsonb_build_array('un colaborador no manda comunicados', e = 'DEM04'));

  perform set_config('request.jwt.claims', como_sup, true);
  begin v := public.comunicado_nuevo(jsonb_build_object('texto', '   ')); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('pide el texto', e = 'Escribí el comunicado.'));
  begin v := public.comunicado_nuevo(jsonb_build_object('texto', repeat('x', 501))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('hasta 500 letras', e = 'El comunicado puede tener hasta 500 letras.'));
  begin v := public.comunicado_nuevo(jsonb_build_object('texto', 'Hola', 'sede', 'una')); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('a una sede que existe', e = 'Elegí a quién va.'));
  begin v := public.comunicado_nuevo(jsonb_build_object('texto', 'Hola', 'sede', s2::text)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('una sede sin personal no lo recibe', e = 'Nadie tiene turnos en esa sede.'));
  res := res || jsonb_build_array(jsonb_build_array('y un error no deja nada guardado', not exists (select 1 from dem.comunicados where sede_id = s2)));

  v := public.comunicado_nuevo(jsonb_build_object('texto', ' Mañana se corta el agua de 8 a 10. ', 'sede', s::text));
  select id into x1 from dem.comunicados where sede_id = s and autor_id = p_sup;
  res := res || jsonb_build_array(jsonb_build_array('le llega a quien trabaja en la sede, no a quien lo manda',
    (v ->> 'personas')::integer = 2
    and (select array_agg(persona_id order by persona_id) from dem.comunicado_destinos where comunicado_id = x1) = array[least(p_c1, p_c2), greatest(p_c1, p_c2)]
    and (select texto = 'Mañana se corta el agua de 8 a 10.' from dem.comunicados where id = x1)));
  res := res || jsonb_build_array(jsonb_build_array('y queda en el registro',
    exists (select 1 from dem.cambios where que = 'comunicado' and autor_id = p_sup and (datos ->> 'id')::bigint = x1 and (datos ->> 'personas')::integer = 2)));
  v := public.comunicado_nuevo(jsonb_build_object('texto', 'Para todo el personal.'));
  select id into x2 from dem.comunicados where autor_id = p_sup and sede_id is null;
  res := res || jsonb_build_array(jsonb_build_array('a todo el personal le llega a cada persona con turnos, una sola vez',
    exists (select 1 from dem.comunicado_destinos where comunicado_id = x2 and persona_id = p_c1)
    and not exists (select 1 from dem.comunicado_destinos where comunicado_id = x2 and persona_id in (p_sup, p_adm))
    and (select count(*) = count(distinct persona_id) from dem.comunicado_destinos where comunicado_id = x2)));

  perform set_config('request.jwt.claims', como_c1, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('la persona lo recibe en su estado, sin a quién más le llegó',
    exists (select 1 from jsonb_array_elements(v -> 'comunicados') k where k ->> 'id' = x1::text and k -> 'destinos' = jsonb_build_array(p_c1::text)
            and k -> 'leidos' = '[]'::jsonb and k ->> 'quien' = 'Prueba Supervisión' and k ->> 'rolAutor' = 'supervisor' and k ->> 'sede' = s::text)));
  v := public.comunicado_leido(x1);
  v := public.comunicado_leido(x1);
  res := res || jsonb_build_array(jsonb_build_array('confirma que lo leyó, y confirmarlo dos veces no es un error',
    (select leido is not null from dem.comunicado_destinos where comunicado_id = x1 and persona_id = p_c1)
    and exists (select 1 from jsonb_array_elements(v -> 'estado' -> 'comunicados') k where k ->> 'id' = x1::text and k -> 'leidos' = jsonb_build_array(p_c1::text))));

  perform set_config('request.jwt.claims', como_adm, true);
  begin v := public.comunicado_leido(x1); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('nadie confirma uno que no le llegó', e = 'Ese comunicado no es para vos.'));
  v := public.comunicado_nuevo(jsonb_build_object('texto', 'De administración.', 'sede', s::text));
  select id into x3 from dem.comunicados where autor_id = p_adm;
  res := res || jsonb_build_array(jsonb_build_array('el de administración le llega también a la supervisión que trabaja en la sede', (v ->> 'personas')::integer = 3));

  perform set_config('request.jwt.claims', como_sup, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('supervisión ve a quién le llegó cada uno y quién lo leyó',
    exists (select 1 from jsonb_array_elements(v -> 'comunicados') k where k ->> 'id' = x1::text and jsonb_array_length(k -> 'destinos') = 2 and k -> 'leidos' = jsonb_build_array(p_c1::text))));
  begin v := public.comunicado_retirar(x3); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('supervisión no retira el de otra persona', e = 'Lo retira quien lo mandó o administración.'));
  v := public.comunicado_retirar(x1);
  res := res || jsonb_build_array(jsonb_build_array('retira el suyo, y queda en el registro',
    (select retirado is not null and retirado_por = p_sup from dem.comunicados where id = x1)
    and exists (select 1 from dem.cambios where que = 'comunicado_retirar' and (datos ->> 'id')::bigint = x1)));
  begin v := public.comunicado_retirar(x1); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('una sola vez', e = 'Ese comunicado ya no está.'));
  res := res || jsonb_build_array(jsonb_build_array('retirado, supervisión lo sigue viendo como retirado',
    exists (select 1 from jsonb_array_elements(public.estado() -> 'comunicados') k where k ->> 'id' = x1::text and (k ->> 'retirado')::boolean)));

  perform set_config('request.jwt.claims', como_adm, true);
  v := public.comunicado_retirar(x2);
  res := res || jsonb_build_array(jsonb_build_array('administración retira el de cualquiera', (select retirado_por = p_adm from dem.comunicados where id = x2)));

  perform set_config('request.jwt.claims', como_c2, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('a quien lo recibió, uno retirado deja de llegarle',
    (select array_agg(k ->> 'id') from jsonb_array_elements(v -> 'comunicados') k where (k ->> 'id')::bigint in (x1, x2, x3)) = array[x3::text]));

  perform set_config('request.jwt.claims', como_adm, true);
  v := public.admin_copia();
  res := res || jsonb_build_array(jsonb_build_array('la copia de los datos suma los comunicados, con cuántos lo leyeron, y los pedidos',
    v ? 'pedidos' and exists (select 1 from jsonb_array_elements(v -> 'comunicados') k where k ->> 'id' = x1::text and (k ->> 'personas')::integer = 2 and (k ->> 'leyeron')::integer = 1 and k ->> 'retirado' is not null)
    and v ? 'personas' and v ? 'registro'));
  res := res || jsonb_build_array(jsonb_build_array('pedidos y comunicados con seguridad por fila, como el resto de las tablas',
    (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'dem' and c.relname in ('pedidos', 'comunicados', 'comunicado_destinos'))));

  raise exception 'RESULTADO % pruebas, fallaron: %', jsonb_array_length(res),
    coalesce((select jsonb_agg(x -> 0) from jsonb_array_elements(res) x where (x ->> 1)::boolean is not true), '[]'::jsonb);
end $$;
