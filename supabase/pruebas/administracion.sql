-- Pruebas de 015_administracion_registro_copia_y_alta.sql: el registro de cambios, la copia de los datos y el alta de
-- varias personas desde una planilla. Sirve con la base en uso: crea sus personas y su sede dentro de la transacción y
-- termina con un error a propósito, así no queda nada guardado y el resultado vuelve en el mensaje
-- ("RESULTADO n pruebas, fallaron: [...]"). Se ejecuta con una sesión de mantenimiento (usuario postgres).
do $$
declare
  res jsonb := '[]'::jsonb;
  v jsonb; v2 jsonb; e text;
  a_adm uuid; a_sup uuid; p_adm integer; p_sup integer; s integer;
  v_ini text;
  como_adm text; como_sup text;
begin
  perform set_config('request.jwt.claims', '{}', true);
  a_adm := dem.crear_acceso('99000031', 'clave-prueba-31');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_adm, '99000031', 'Prueba', 'Administración', 'admin', true, false) returning id into p_adm;
  a_sup := dem.crear_acceso('99000032', 'clave-prueba-32');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_sup, '99000032', 'Prueba', 'Supervisión', 'supervisor', true, false) returning id into p_sup;
  insert into dem.sedes (nombre, verificacion) values ('Sede de prueba', 'impreso') returning id into s;
  como_adm := json_build_object('sub', a_adm, 'role', 'authenticated')::text;
  como_sup := json_build_object('sub', a_sup, 'role', 'authenticated')::text;
  select clave_inicial into v_ini from dem.config;
  if v_ini is null then raise exception 'Para esta prueba la base tiene que tener la clave inicial definida.'; end if;

  -- Solo administración
  perform set_config('request.jwt.claims', como_sup, true);
  begin v := public.admin_registro(null); e := 'sin error'; exception when others then e := sqlstate; end;
  res := res || jsonb_build_array(jsonb_build_array('supervisión no ve el registro', e = 'DEM04'));
  begin v := public.admin_copia(); e := 'sin error'; exception when others then e := sqlstate; end;
  res := res || jsonb_build_array(jsonb_build_array('ni descarga la copia', e = 'DEM04'));
  begin v := public.admin_alta_masiva('{"personas":[{"dni":"99000039","nombre":"X"}]}'); e := 'sin error'; exception when others then e := sqlstate; end;
  res := res || jsonb_build_array(jsonb_build_array('ni da de alta desde una planilla', e = 'DEM04'));

  -- Alta desde una planilla
  perform set_config('request.jwt.claims', como_adm, true);
  begin v := public.admin_alta_masiva('{"personas":[]}'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('una planilla sin personas', e = 'La planilla no trae personas para dar de alta.'));
  begin
    v := public.admin_alta_masiva(jsonb_build_object('personas', jsonb_build_array(
      jsonb_build_object('dni', '99000033', 'nombre', 'Ana', 'apellido', 'Paz'),
      jsonb_build_object('dni', '99000031', 'nombre', 'Repetida', 'apellido', 'Persona'))));
    e := 'sin error';
  exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('un DNI que ya está frena todo, sin dar de alta a nadie',
    e = 'Ya hay una persona con el DNI 99000031.' and not exists (select 1 from dem.personas where dni = '99000033')
    and not exists (select 1 from auth.users where email = '99000033@dni.invalid')));
  begin
    v := public.admin_alta_masiva(jsonb_build_object('personas', jsonb_build_array(jsonb_build_object('dni', '99000033', 'nombre', 'Ana')),
      'asigs', jsonb_build_array(jsonb_build_object('dni', '99000099', 'sede', s::text, 'dias', '[1]'::jsonb, 'ti', 480, 'tf', 720, 'modalidad', 'hora', 'valor', 7000))));
    e := 'sin error';
  exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('una asignación de alguien que no está entre las altas', e = 'Hay una asignación de un DNI que no está entre las altas.'));

  v := public.admin_alta_masiva(jsonb_build_object(
    'personas', jsonb_build_array(
      jsonb_build_object('dni', '99000033', 'nombre', 'Ana', 'apellido', 'Paz', 'rol', 'colaborador', 'ingreso', '2020-03-01'),
      jsonb_build_object('dni', '99000034', 'nombre', 'Luis', 'apellido', 'Gil', 'rol', 'supervisor')),
    'asigs', jsonb_build_array(
      jsonb_build_object('dni', '99000033', 'sede', s::text, 'dias', '[1,2,3,4,5]'::jsonb, 'ti', 420, 'tf', 660, 'modalidad', 'hora', 'valor', 7000),
      jsonb_build_object('dni', '99000033', 'sede', s::text, 'dias', '[6]'::jsonb, 'ti', 1320, 'tf', 1800, 'modalidad', 'fijo', 'valor', 900000, 'desde', '2026-12-05')),
    'avisos', jsonb_build_array('Asignación por encima del tope. Prueba.')));
  res := res || jsonb_build_array(jsonb_build_array('da de alta a todas, con su rol y su ingreso',
    (v ->> 'personas')::integer = 2 and (v ->> 'asignaciones')::integer = 2
    and (select count(*) = 2 and bool_and(activa and debe_cambiar_clave) from dem.personas where dni in ('99000033', '99000034'))
    and (select rol = 'supervisor' from dem.personas where dni = '99000034')
    and (select ingreso = '2020-03-01' from dem.personas where dni = '99000033')));
  res := res || jsonb_build_array(jsonb_build_array('cada una entra con su DNI y la clave inicial',
    (select bool_and(extensions.crypt(v_ini, u.encrypted_password) = u.encrypted_password) from dem.personas p join auth.users u on u.id = p.auth_id where p.dni in ('99000033', '99000034'))
    and (select count(*) = 2 from auth.identities i join dem.personas p on p.auth_id = i.user_id where p.dni in ('99000033', '99000034'))));
  res := res || jsonb_build_array(jsonb_build_array('con sus asignaciones',
    (select count(*) = 2 from dem.asignaciones a join dem.personas p on p.id = a.persona_id where p.dni = '99000033')
    and exists (select 1 from dem.asignaciones a join dem.personas p on p.id = a.persona_id where p.dni = '99000033' and a.ti = 1320 and a.tf = 1800 and a.desde = '2026-12-05')));
  res := res || jsonb_build_array(jsonb_build_array('el aviso del tope le llega a supervisión', exists (select 1 from dem.avisos where texto = 'Asignación por encima del tope. Prueba.')));
  res := res || jsonb_build_array(jsonb_build_array('y queda en el registro con los nombres, sin los DNI',
    (select datos -> 'personas' -> 0 ->> 'nombre' = 'Ana' and (datos ->> 'asignaciones')::integer = 2 and datos::text not like '%99000033%'
       from dem.cambios where que = 'alta_masiva' and autor_id = p_adm order by id desc limit 1)));

  -- Registro de cambios
  v := public.admin_registro(null);
  res := res || jsonb_build_array(jsonb_build_array('el registro empieza por lo último, con quién lo hizo',
    v -> 'lineas' -> 0 ->> 'que' = 'alta_masiva' and v -> 'lineas' -> 0 ->> 'quien' = 'Prueba Administración' and v -> 'lineas' -> 0 ->> 'fuente' = 'c'));
  res := res || jsonb_build_array(jsonb_build_array('de a 100 líneas, ordenadas',
    jsonb_array_length(v -> 'lineas') <= 100
    and (v ->> 'mas')::boolean = ((select count(*) from dem.cambios) + (select count(*) from dem.bitacora) > 100)
    and (select bool_and((l ->> 'cursor') is not null) from jsonb_array_elements(v -> 'lineas') l)));
  v2 := public.admin_registro(v -> 'lineas' -> 0 ->> 'cursor');
  res := res || jsonb_build_array(jsonb_build_array('y sigue desde donde quedó, sin repetir',
    jsonb_array_length(v -> 'lineas') < 2 or v2 -> 'lineas' -> 0 ->> 'cursor' = v -> 'lineas' -> 1 ->> 'cursor'));
  begin v2 := public.admin_registro('cualquier cosa'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('un cursor roto avisa', e = 'No se pudo seguir el registro. Volvé a abrirlo.'));

  -- Copia de los datos
  v := public.admin_copia();
  res := res || jsonb_build_array(jsonb_build_array('la copia trae todo lo que guarda la base',
    jsonb_array_length(v -> 'personas') = (select count(*) from dem.personas)
    and jsonb_array_length(v -> 'sedes') = (select count(*) from dem.sedes)
    and jsonb_array_length(v -> 'asigs') = (select count(*) from dem.asignaciones)
    and jsonb_array_length(v -> 'jornadas') = (select count(*) from dem.jornadas)
    and jsonb_array_length(v -> 'marcas') = (select count(*) from dem.marcas)
    and jsonb_array_length(v -> 'registro') = (select count(*) from dem.cambios) + (select count(*) from dem.bitacora)));
  res := res || jsonb_build_array(jsonb_build_array('sin claves ni secretos de las sedes',
    v::text not like '%encrypted%' and v::text not like '%secreto%' and v::text not like '%codigo_fijo%' and position(v_ini in v::text) = 0
    and not exists (select 1 from jsonb_array_elements(v -> 'sedes') x where x ? 'fijo')));

  raise exception 'RESULTADO % pruebas, fallaron: %', jsonb_array_length(res),
    coalesce((select jsonb_agg(x -> 0) from jsonb_array_elements(res) x where (x ->> 1)::boolean is not true), '[]'::jsonb);
end $$;
