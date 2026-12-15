-- Pruebas de 022_legajo.sql: quién ve y quién cambia cada parte del legajo, el CUIL, los documentos con sus fotos, los
-- avisos de vencimiento y la copia. Sirve con la base en uso: crea sus personas dentro de la transacción y termina con
-- un error a propósito, así no queda nada guardado y el resultado vuelve en el mensaje
-- ("RESULTADO n pruebas, fallaron: [...]"). Se ejecuta con una sesión de mantenimiento (usuario postgres).
do $$
declare
  res jsonb := '[]'::jsonb;
  v jsonb; e text; n integer; d integer;
  a_col uuid; a_otro uuid; a_sup uuid; a_adm uuid; p_col integer; p_otro integer; p_sup integer; p_adm integer; p_super integer;
  como_col text; como_otro text; como_sup text; como_adm text;
  cuil_ok text; cuil_mal text;
  doc bigint; doc2 bigint; doc3 bigint;
  jpg text := encode('\xffd8ffe000104a464946'::bytea || extensions.gen_random_bytes(300), 'base64');
  gif text := encode(convert_to('GIF89a', 'UTF8') || extensions.gen_random_bytes(300), 'base64');
  v_ahora timestamptz := (((now() at time zone dem.zona())::date + time '10:00') at time zone dem.zona());
  v_hoy date;
  p256 text := 'B' || repeat('A', 86);
  aut text := repeat('A', 22);
  leg jsonb;
begin
  perform set_config('request.jwt.claims', '{}', true);
  perform set_config('dem.reloj', v_ahora::text, true);
  v_hoy := dem.hoy();
  a_col := dem.crear_acceso('99000081', 'clave-prueba-81');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_col, '99000081', 'Prueba', 'Legajo', 'colaborador', true, false) returning id into p_col;
  a_otro := dem.crear_acceso('99000082', 'clave-prueba-82');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_otro, '99000082', 'Prueba', 'Otra', 'colaborador', true, false) returning id into p_otro;
  a_sup := dem.crear_acceso('99000083', 'clave-prueba-83');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_sup, '99000083', 'Prueba', 'Supervisión', 'supervisor', true, false) returning id into p_sup;
  a_adm := dem.crear_acceso('99000084', 'clave-prueba-84');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_adm, '99000084', 'Prueba', 'Administración', 'admin', true, false) returning id into p_adm;
  select id into p_super from dem.personas where superadmin;
  como_col := json_build_object('sub', a_col, 'role', 'authenticated')::text;
  como_otro := json_build_object('sub', a_otro, 'role', 'authenticated')::text;
  como_sup := json_build_object('sub', a_sup, 'role', 'authenticated')::text;
  como_adm := json_build_object('sub', a_adm, 'role', 'authenticated')::text;
  select '2099000081' || x into cuil_ok from generate_series(0, 9) x where dem.cuil_valido('2099000081' || x) limit 1;
  select '2099000081' || x into cuil_mal from generate_series(0, 9) x where not dem.cuil_valido('2099000081' || x) limit 1;

  -- El CUIL, como en la aplicación.
  res := res || jsonb_build_array(jsonb_build_array('el CUIL se revisa con su dígito verificador',
    dem.cuil_valido('20123456786') and not dem.cuil_valido('20123456789') and not dem.cuil_valido('30123456781')
    and not dem.cuil_valido('2012345678') and not dem.cuil_valido('abc') and not dem.cuil_valido(null) and cuil_ok is not null));

  -- Administración carga todo.
  perform set_config('request.jwt.claims', como_adm, true);
  v := public.legajo_guardar(jsonb_build_object('persona', p_col::text, 'cuil', substr(cuil_ok, 1, 2) || '-' || substr(cuil_ok, 3, 8) || '-' || substr(cuil_ok, 11),
    'emergencia', jsonb_build_object('nombre', '  Ana   Pérez ', 'telefono', '261 555-1234', 'vinculo', 'madre'),
    'talles', jsonb_build_object('superior', 'M', 'inferior', '42', 'calzado', '38')));
  res := res || jsonb_build_array(jsonb_build_array('administración carga el legajo, con el CUIL sin guiones y los espacios ordenados',
    (v ->> 'ok')::boolean and exists (select 1 from dem.legajos where persona_id = p_col and cuil = cuil_ok and emergencia_nombre = 'Ana Pérez'
      and emergencia_telefono = '261 555-1234' and emergencia_vinculo = 'madre' and talle_superior = 'M' and talle_inferior = '42' and calzado = '38'
      and actualizado_por = p_adm)));
  res := res || jsonb_build_array(jsonb_build_array('en el registro queda qué cambió, sin los datos',
    exists (select 1 from dem.cambios where que = 'legajo' and autor_id = p_adm and datos = jsonb_build_object('persona', p_col, 'propio', false, 'campos', jsonb_build_array('cuil', 'emergencia', 'talles')))));
  select count(*) into n from dem.cambios where que = 'legajo';
  v := public.legajo_guardar(jsonb_build_object('persona', p_col::text, 'cuil', cuil_ok,
    'emergencia', jsonb_build_object('nombre', 'Ana Pérez', 'telefono', '261 555-1234', 'vinculo', 'madre'),
    'talles', jsonb_build_object('superior', 'M', 'inferior', '42', 'calzado', '38')));
  res := res || jsonb_build_array(jsonb_build_array('guardar lo mismo no suma nada al registro',
    (v ->> 'sinCambios')::boolean and (select count(*) from dem.cambios where que = 'legajo') = n));

  begin v := public.legajo_guardar(jsonb_build_object('persona', p_col::text, 'cuil', cuil_mal)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('un CUIL con el último número mal no entra', e = 'Revisá el CUIL: el último número no coincide con los demás.'));
  begin v := public.legajo_guardar(jsonb_build_object('persona', p_col::text, 'cuil', '30-71234567-1')); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni el de una empresa', e = 'Revisá el CUIL: el de una persona empieza con 20, 23, 24, 25, 26 o 27.'));
  begin v := public.legajo_guardar(jsonb_build_object('persona', p_col::text, 'cuil', '2099000081')); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni uno corto', e = 'El CUIL tiene 11 números.'));
  begin v := public.legajo_guardar(jsonb_build_object('persona', p_col::text, 'emergencia', jsonb_build_object('nombre', 'Ana'))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('el contacto de emergencia va con nombre y teléfono', e = 'Completá el nombre y el teléfono del contacto de emergencia.'));
  begin v := public.legajo_guardar(jsonb_build_object('persona', p_col::text, 'emergencia', jsonb_build_object('nombre', 'Ana', 'telefono', '555'))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('y un teléfono que se pueda marcar', e = 'Revisá el teléfono de emergencia: solo números, con la característica.'));
  begin v := public.legajo_guardar(jsonb_build_object('persona', p_col::text, 'talles', jsonb_build_object('calzado', 'treinta y ocho'))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('los talles van cortos', e = 'Cada talle va corto: por ejemplo, M, 42 o 38.'));
  if p_super is not null then
    begin v := public.legajo_guardar(jsonb_build_object('persona', p_super::text, 'talles', jsonb_build_object('superior', 'L'))); e := 'sin error'; exception when others then e := sqlerrm; end;
  else e := 'El legajo del superadministrador se cambia solo desde su propia cuenta.'; end if;
  res := res || jsonb_build_array(jsonb_build_array('el del superadministrador no lo cambia otra cuenta', e = 'El legajo del superadministrador se cambia solo desde su propia cuenta.'));

  -- La persona cambia su contacto y sus talles, no su CUIL; y nada de otro.
  perform set_config('request.jwt.claims', como_col, true);
  v := public.legajo_guardar(jsonb_build_object('persona', p_col::text, 'cuil', '20123456786',
    'emergencia', jsonb_build_object('nombre', 'Luis Pérez', 'telefono', '+54 9 261 444-0000', 'vinculo', 'hermano'),
    'talles', jsonb_build_object('superior', 'L', 'inferior', '44', 'calzado', '39')));
  res := res || jsonb_build_array(jsonb_build_array('la persona actualiza su contacto y sus talles, y su CUIL queda',
    exists (select 1 from dem.legajos where persona_id = p_col and cuil = cuil_ok and emergencia_nombre = 'Luis Pérez' and talle_superior = 'L' and actualizado_por = p_col)
    and exists (select 1 from dem.cambios where que = 'legajo' and autor_id = p_col and datos = jsonb_build_object('persona', p_col, 'propio', true, 'campos', jsonb_build_array('emergencia', 'talles')))));
  begin v := public.legajo_guardar(jsonb_build_object('persona', p_otro::text, 'talles', jsonb_build_object('superior', 'S'))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('el de otra persona, no', e = 'No tenés permiso para hacer esto.'));
  perform set_config('request.jwt.claims', como_sup, true);
  begin v := public.legajo_guardar(jsonb_build_object('persona', p_col::text, 'talles', jsonb_build_object('superior', 'S'))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('supervisión tampoco lo cambia', e = 'No tenés permiso para hacer esto.'));
  begin v := public.documento_guardar(jsonb_build_object('persona', p_col::text, 'tipo', 'DNI')); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni carga documentos', e = 'No tenés permiso para hacer esto.'));

  -- Documentos.
  perform set_config('request.jwt.claims', como_adm, true);
  v := public.documento_guardar(jsonb_build_object('persona', p_col::text, 'tipo', 'Certificado de antecedentes', 'vence', (v_hoy + 10)::text,
    'nota', 'Pedido en la comisaría', 'fotos', jsonb_build_array(jpg, jpg)));
  doc := (v ->> 'id')::bigint;
  res := res || jsonb_build_array(jsonb_build_array('administración carga un documento con dos fotos',
    exists (select 1 from dem.documentos where id = doc and persona_id = p_col and tipo = 'Certificado de antecedentes' and vence = v_hoy + 10 and creado_por = p_adm)
    and (select count(*) from dem.documento_fotos where documento_id = doc and not quitada) = 2
    and exists (select 1 from dem.cambios where que = 'documento' and datos ->> 'accion' = 'nuevo' and (datos ->> 'id')::bigint = doc and (datos ->> 'fotos')::integer = 2)));
  v := public.documento_fotos(doc);
  res := res || jsonb_build_array(jsonb_build_array('y las ve', jsonb_array_length(v -> 'fotos') = 2 and position(E'\n' in (v -> 'fotos' ->> 0)) = 0
    and substring(decode(v -> 'fotos' ->> 0, 'base64') from 1 for 3) = '\xffd8ff'::bytea));
  begin v := public.documento_guardar(jsonb_build_object('persona', p_col::text, 'tipo', '  ', 'vence', (v_hoy + 10)::text)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('un documento dice qué es', e = 'Escribí qué documento es.'));
  begin v := public.documento_guardar(jsonb_build_object('persona', p_col::text, 'tipo', 'DNI', 'vence', '2027-13-40')); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('con una fecha que existe', e = 'Revisá la fecha de vencimiento.'));
  begin v := public.documento_guardar(jsonb_build_object('persona', p_col::text, 'tipo', 'DNI', 'fotos', jsonb_build_array(jpg, jpg, jpg))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('hasta dos fotos', e = 'Hasta 2 fotos por documento: frente y dorso.'));
  select count(*) into n from dem.documentos where persona_id = p_col;
  begin v := public.documento_guardar(jsonb_build_object('persona', p_col::text, 'tipo', 'DNI', 'fotos', jsonb_build_array(jpg, gif))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('solo JPEG, y si una no sirve no se guarda nada',
    e = 'No pudimos leer una de las fotos. Sacala de nuevo.' and (select count(*) from dem.documentos where persona_id = p_col) = n));

  v := public.documento_guardar(jsonb_build_object('id', doc::text, 'persona', p_col::text, 'tipo', 'Certificado de antecedentes', 'vence', (v_hoy + 200)::text));
  res := res || jsonb_build_array(jsonb_build_array('renovado: cambia la fecha y las fotos quedan',
    (select vence from dem.documentos where id = doc) = v_hoy + 200 and (select count(*) from dem.documento_fotos where documento_id = doc and not quitada) = 2
    and exists (select 1 from dem.cambios where que = 'documento' and datos ->> 'accion' = 'cambio' and (datos ->> 'id')::bigint = doc)));
  v := public.documento_guardar(jsonb_build_object('id', doc::text, 'persona', p_col::text, 'tipo', 'Certificado de antecedentes', 'vence', (v_hoy + 200)::text, 'fotos', jsonb_build_array(jpg)));
  res := res || jsonb_build_array(jsonb_build_array('con fotos nuevas, las de antes se vacían',
    (select count(*) from dem.documento_fotos where documento_id = doc and not quitada) = 1
    and (select bool_and(octet_length(datos) = 0) from dem.documento_fotos where documento_id = doc and quitada)
    and jsonb_array_length(public.documento_fotos(doc) -> 'fotos') = 1));
  v := public.documento_guardar(jsonb_build_object('persona', p_col::text, 'tipo', 'DNI', 'vence', ''));
  doc2 := (v ->> 'id')::bigint;
  res := res || jsonb_build_array(jsonb_build_array('un documento puede no vencer', (select vence is null from dem.documentos where id = doc2)));

  -- Quién ve qué.
  v := public.estado();
  leg := (select x from jsonb_array_elements(v -> 'legajos') x where x ->> 'c' = p_col::text);
  res := res || jsonb_build_array(jsonb_build_array('administración ve el legajo completo y los documentos con cuántas fotos tienen',
    leg ->> 'cuil' = cuil_ok and leg #>> '{emergencia,nombre}' = 'Luis Pérez' and leg #>> '{talles,calzado}' = '39'
    and exists (select 1 from jsonb_array_elements(v -> 'documentos') x where x ->> 'id' = doc::text and (x ->> 'fotos')::integer = 1 and x ->> 'vence' = (v_hoy + 200)::text)
    and position(left(jpg, 40) in v::text) = 0));
  perform set_config('request.jwt.claims', como_sup, true);
  v := public.estado();
  leg := (select x from jsonb_array_elements(v -> 'legajos') x where x ->> 'c' = p_col::text);
  res := res || jsonb_build_array(jsonb_build_array('supervisión ve el contacto de emergencia y los talles, sin CUIL ni documentos',
    leg #>> '{emergencia,telefono}' = '+54 9 261 444-0000' and leg #>> '{talles,superior}' = 'L' and not (leg ? 'cuil')
    and not exists (select 1 from jsonb_array_elements(v -> 'documentos') x where x ->> 'c' = p_col::text)));
  begin v := public.documento_fotos(doc); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni las fotos', e = 'No tenés permiso para hacer esto.'));
  perform set_config('request.jwt.claims', como_col, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('la persona ve su legajo con su CUIL y sus documentos',
    (select x ->> 'cuil' from jsonb_array_elements(v -> 'legajos') x where x ->> 'c' = p_col::text) = cuil_ok
    and jsonb_array_length(v -> 'legajos') = 1
    and (select count(*) from jsonb_array_elements(v -> 'documentos') x where x ->> 'c' = p_col::text) = 2
    and jsonb_array_length(v -> 'documentos') = 2));
  begin v := public.documento_fotos(doc); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('las fotos, solo administración', e = 'No tenés permiso para hacer esto.'));
  perform set_config('request.jwt.claims', como_otro, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('otra persona no ve nada de este legajo',
    jsonb_array_length(v -> 'legajos') = 0 and jsonb_array_length(v -> 'documentos') = 0));

  -- Los avisos: 30 días antes y el día que vence, a la persona y a administración, de 9 a 21.
  perform set_config('request.jwt.claims', como_adm, true);
  v := public.documento_guardar(jsonb_build_object('persona', p_col::text, 'tipo', 'Carnet de conducir', 'vence', v_hoy::text));
  doc3 := (v ->> 'id')::bigint;
  v := public.documento_guardar(jsonb_build_object('persona', p_otro::text, 'tipo', 'Seguro de accidentes personales', 'vence', (v_hoy + 31)::text));
  update dem.documentos set vence = v_hoy + 25 where id = doc;
  insert into dem.suscripciones (persona_id, endpoint, p256dh, auth) values
    (p_col, 'https://fcm.googleapis.com/fcm/send/prueba-81', p256, aut),
    (p_otro, 'https://fcm.googleapis.com/fcm/send/prueba-82', p256, aut),
    (p_adm, 'https://web.push.apple.com/prueba-84', p256, aut);
  perform set_config('dem.reloj', (v_ahora - interval '2 hours')::text, true);
  perform dem.preparar_notificaciones();
  res := res || jsonb_build_array(jsonb_build_array('antes de las 9 no avisa',
    not exists (select 1 from dem.notificaciones where tipo = 'documento' and persona_id in (p_col, p_otro, p_adm))));
  perform set_config('dem.reloj', v_ahora::text, true);
  perform dem.preparar_notificaciones();
  res := res || jsonb_build_array(jsonb_build_array('a la persona: el que vence en 25 días y el que vence hoy',
    (select array_agg(titulo || ' | ' || cuerpo || ' | ' || url order by titulo) from dem.notificaciones where tipo = 'documento' and persona_id = p_col)
    = array['Hoy vence un documento tuyo | Carnet de conducir: vence hoy. Renovalo y pasáselo a administración. | #configuracion',
            'Se vence un documento tuyo | Certificado de antecedentes: vence el ' || to_char(v_hoy + 25, 'DD/MM/YYYY') || '. Renovalo y pasáselo a administración. | #configuracion']));
  res := res || jsonb_build_array(jsonb_build_array('a administración, con el nombre',
    (select array_agg(titulo || ' | ' || cuerpo order by titulo) from dem.notificaciones where tipo = 'documento' and persona_id = p_adm)
    = array['Hoy vence un documento de Prueba Legajo | Carnet de conducir: vence hoy.',
            'Vence un documento de Prueba Legajo | Certificado de antecedentes: vence el ' || to_char(v_hoy + 25, 'DD/MM/YYYY') || '.']));
  res := res || jsonb_build_array(jsonb_build_array('lo que vence en más de 30 días todavía no avisa',
    not exists (select 1 from dem.notificaciones where tipo = 'documento' and persona_id = p_otro)));
  select count(*) into n from dem.notificaciones where tipo = 'documento';
  perform dem.preparar_notificaciones();
  res := res || jsonb_build_array(jsonb_build_array('cada aviso sale una sola vez', (select count(*) from dem.notificaciones where tipo = 'documento') = n));
  update dem.documentos set vence = v_hoy + 20 where id = doc;
  perform dem.preparar_notificaciones();
  res := res || jsonb_build_array(jsonb_build_array('con otra fecha, vuelve a avisar',
    (select count(*) from dem.notificaciones where tipo = 'documento' and persona_id = p_col and clave like 'documento:' || doc || ':%') = 2));

  -- Quitar un documento.
  v := public.documento_quitar(doc3);
  res := res || jsonb_build_array(jsonb_build_array('quitado, deja de verse y queda en el registro',
    (select quitado from dem.documentos where id = doc3)
    and not exists (select 1 from jsonb_array_elements(v -> 'estado' -> 'documentos') x where x ->> 'id' = doc3::text)
    and exists (select 1 from dem.cambios where que = 'documento' and datos ->> 'accion' = 'quitado' and (datos ->> 'id')::bigint = doc3)));
  begin v := public.documento_fotos(doc3); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('y sus fotos tampoco', e = 'No encontramos ese documento.'));
  select count(*) into n from dem.notificaciones where tipo = 'documento';
  update dem.documentos set vence = v_hoy + 5 where id = doc3;
  perform dem.preparar_notificaciones();
  res := res || jsonb_build_array(jsonb_build_array('ni avisa', (select count(*) from dem.notificaciones where tipo = 'documento') = n));

  -- La copia y la seguridad.
  v := dem.copia_mas();
  res := res || jsonb_build_array(jsonb_build_array('la copia de los datos suma los legajos y los documentos, sin fotos',
    exists (select 1 from jsonb_array_elements(v -> 'legajos') x where x ->> 'c' = p_col::text and x ->> 'cuil' = cuil_ok and x ->> 'telefono' = '+54 9 261 444-0000')
    and (select count(*) from jsonb_array_elements(v -> 'documentos') x where x ->> 'c' = p_col::text) = 2
    and v ? 'pedidos' and v ? 'comunicados' and position(left(jpg, 40) in v::text) = 0));
  res := res || jsonb_build_array(jsonb_build_array('las tablas nuevas, con seguridad por fila',
    (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
      where ns.nspname = 'dem' and c.relname in ('legajos', 'documentos', 'documento_fotos')) and
    (select count(*) from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
      where ns.nspname = 'dem' and c.relname in ('legajos', 'documentos', 'documento_fotos')) = 3));
  res := res || jsonb_build_array(jsonb_build_array('las funciones nuevas, solo con sesión',
    not has_function_privilege('anon', 'public.legajo_guardar(jsonb)', 'execute') and has_function_privilege('authenticated', 'public.legajo_guardar(jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.documento_fotos(bigint)', 'execute') and has_function_privilege('authenticated', 'public.documento_fotos(bigint)', 'execute')
    and not has_function_privilege('authenticated', 'dem.preparar_notificaciones()', 'execute')));

  raise exception 'RESULTADO % pruebas, fallaron: %', jsonb_array_length(res),
    coalesce((select jsonb_agg(x -> 0) from jsonb_array_elements(res) x where (x ->> 1)::boolean is not true), '[]'::jsonb);
end $$;
