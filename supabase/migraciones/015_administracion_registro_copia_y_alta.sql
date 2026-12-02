-- Administración: el registro de cambios a la vista, una copia de los datos para guardar en Excel y el alta de varias
-- personas desde una planilla. Ninguna función borra nada.

-- Registro de cambios: lo que hizo administración (dem.cambios) y lo que resolvió supervisión (dem.bitacora), de lo más
-- nuevo a lo más viejo, de a 100. p_antes es el «cursor» de la última línea que ya se mostró; la pantalla arma el texto
-- de cada cambio con textoCambio (src/logica.js).
create or replace function public.admin_registro(p_antes text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('admin');
  v_m timestamptz;
  v_f text;
  v_id bigint;
  o jsonb;
begin
  if p_antes is not null then
    begin
      v_m := split_part(p_antes, '|', 1)::timestamptz;
      v_f := split_part(p_antes, '|', 2);
      v_id := split_part(p_antes, '|', 3)::bigint;
    exception when others then
      perform dem.error('No se pudo seguir el registro. Volvé a abrirlo.');
    end;
  end if;
  with todo as (
    select c.momento, 'c'::text as fuente, c.id, c.autor_id, c.que, c.datos, null::text as texto from dem.cambios c
    union all
    select b.creada, 'b'::text, b.id, b.autor_id, b.tipo, null::jsonb, b.texto from dem.bitacora b
  ), pagina as (
    select * from todo
     where p_antes is null or (momento, fuente, id) < (v_m, v_f, v_id)
     order by momento desc, fuente desc, id desc limit 101
  )
  select jsonb_build_object('ok', true,
    'lineas', coalesce((
      select jsonb_agg(jsonb_build_object(
          'fuente', x.fuente, 'id', x.id::text, 'f', (x.momento at time zone dem.zona())::date,
          'm', dem.rel(x.momento, (x.momento at time zone dem.zona())::date),
          'quien', coalesce(nullif(btrim(p.nombre || ' ' || p.apellido), ''), 'Alguien que ya no figura'),
          'que', x.que, 'datos', x.datos, 'texto', x.texto,
          'cursor', to_char(x.momento at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || x.fuente || '|' || x.id)
          order by x.momento desc, x.fuente desc, x.id desc)
        from (select * from pagina order by momento desc, fuente desc, id desc limit 100) x
        left join dem.personas p on p.id = x.autor_id), '[]'::jsonb),
    'mas', (select count(*) > 100 from pagina)) into o;
  return o;
end $$;

-- Copia de los datos, para guardarla fuera de Supabase: personas, sedes, asignaciones, turnos, fichajes, ausencias,
-- novedades, categorías y el registro. Sin claves ni secretos de las sedes. La pantalla arma la planilla.
create or replace function public.admin_copia() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('admin');
  z text := dem.zona();
begin
  perform dem.asegurar(true);
  return jsonb_build_object('ok', true,
    'hecha', to_char(dem.reloj() at time zone z, 'YYYY-MM-DD HH24:MI'),
    'personas', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id::text, 'dni', p.dni, 'nombre', p.nombre, 'apellido', p.apellido, 'rol', p.rol, 'activa', p.activa,
        'cat', p.categoria_id::text, 'ingreso', p.ingreso, 'alta', (p.creada at time zone z)::date,
        'acceso', case when p.debe_cambiar_clave then 'pendiente' else 'activo' end) order by p.apellido, p.nombre, p.id), '[]'::jsonb)
        from dem.personas p),
    'sedes', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id::text, 'nombre', s.nombre, 'direccion', s.direccion, 'lat', s.lat, 'lon', s.lon, 'radio', s.radio_m,
        'verificacion', s.verificacion, 'activa', s.activa) order by s.nombre, s.id), '[]'::jsonb)
        from dem.sedes s),
    'asigs', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', a.id::text, 'c', a.persona_id::text, 'sede', a.sede_id::text, 'dias', to_jsonb(a.dias), 'ti', a.ti, 'tf', a.tf,
        'modalidad', a.modalidad, 'valor', a.valor, 'activa', a.activa, 'desde', a.desde, 'hasta', a.hasta) order by a.id), '[]'::jsonb)
        from dem.asignaciones a),
    'jornadas', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', j.id::text, 'a', j.asignacion_id::text, 'c', j.persona_id::text, 'f', j.f, 'sede', j.sede_id::text,
        'ti', j.ti, 'tf', j.tf,
        'entrada', case when j.entrada is null then null else dem.rel(j.entrada, j.f) end,
        'salida', case when j.salida is null then null else dem.rel(j.salida, j.f) end,
        'metodoIn', j.metodo_in, 'metodoOut', j.metodo_out, 'cerrada', j.cerrada, 'conf', j.conf, 'decl', j.decl,
        'rev', j.rev, 'salidaVal', j.salida_val, 'justif', j.justif, 'descargo', j.descargo)) order by j.f, j.ti, j.id), '[]'::jsonb)
        from dem.jornadas j),
    'marcas', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id::text, 'j', m.jornada_id::text, 'c', m.persona_id::text, 'tipo', m.tipo,
        'momento', to_char(m.momento at time zone z, 'YYYY-MM-DD HH24:MI:SS'), 'via', m.via, 'lat', m.lat, 'lon', m.lon,
        'precision', m.precision_m, 'distancia', round(m.distancia_m), 'geo', m.geo, 'tel', m.dispositivo,
        'autor', m.autor_id::text, 'revisada', m.revisada, 'anulada', m.anulada) order by m.momento, m.id), '[]'::jsonb)
        from dem.marcas m),
    'licencias', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id::text, 'c', l.persona_id::text, 'tipo', l.tipo, 'desde', l.desde, 'hasta', l.hasta) order by l.desde, l.id), '[]'::jsonb)
        from dem.licencias l),
    'novedades', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', n.id::text, 'c', n.persona_id::text, 'sede', n.sede_id::text, 'tipo', n.tipo, 'crit', n.crit, 'texto', n.texto,
        'momento', to_char(n.creada at time zone z, 'YYYY-MM-DD HH24:MI'), 'estado', n.estado) order by n.creada, n.id), '[]'::jsonb)
        from dem.novedades n),
    'categorias', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', k.id::text, 'codigo', k.codigo, 'nombre', k.nombre, 'basico', k.basico, 'noRem', k.no_rem, 'activa', k.activa)
        order by k.codigo, k.nombre, k.id), '[]'::jsonb)
        from dem.categorias k),
    'registro', (select coalesce(jsonb_agg(jsonb_build_object(
        'fuente', x.fuente, 'momento', to_char(x.momento at time zone z, 'YYYY-MM-DD HH24:MI'),
        'quien', coalesce(nullif(btrim(p.nombre || ' ' || p.apellido), ''), 'Alguien que ya no figura'),
        'que', x.que, 'datos', x.datos, 'texto', x.texto) order by x.momento, x.fuente, x.id), '[]'::jsonb)
        from (select c.momento, 'c'::text as fuente, c.id, c.autor_id, c.que, c.datos, null::text as texto from dem.cambios c
              union all
              select b.creada, 'b'::text, b.id, b.autor_id, b.tipo, null::jsonb, b.texto from dem.bitacora b) x
        left join dem.personas p on p.id = x.autor_id));
end $$;

-- Igual que dem.crear_acceso, pero con la clave ya cifrada: en un alta de muchas personas con la clave inicial,
-- se cifra una sola vez (cifrarla lleva su tiempo, a propósito) y todas las cuentas nuevas la comparten hasta que
-- cada persona elige la suya en el primer ingreso.
create or replace function dem.crear_acceso_cifrada(p_dni text, p_cifrada text) returns uuid language plpgsql set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
  v_correo text := p_dni || '@dni.invalid';
begin
  perform set_config('dem.alta', '1', true);
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_correo,
      p_cifrada, now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text, 'email',
      jsonb_build_object('sub', v_id::text, 'email', v_correo, 'email_verified', true, 'phone_verified', false),
      now(), now(), now());
  perform set_config('dem.alta', '', true);
  return v_id;
end $$;

-- Alta de varias personas desde una planilla, todas o ninguna. La pantalla ya revisó cada fila con las mismas reglas que
-- el alta y las asignaciones a mano (revisarAlta, en src/logica.js); acá se revisa de nuevo lo que la base exige.
-- p: { personas: [{ dni, nombre, apellido, rol, cat, ingreso }], asigs: [{ dni, sede, dias, ti, tf, modalidad, valor, desde }],
--      avisos: [texto] }. Cada persona entra con su DNI y la clave inicial, y la cambia en su primer ingreso.
create or replace function public.admin_alta_masiva(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('admin');
  c dem.config;
  x jsonb;
  v_cifrada text;
  v_dni text;
  v_nombre text;
  v_apellido text;
  v_rol text;
  v_cat integer;
  v_ingreso date;
  v_id integer;
  v_ids jsonb := '{}'::jsonb;
  v_nuevas jsonb := '[]'::jsonb;
  v_asigs integer := 0;
  v_ahora timestamptz := dem.reloj();
begin
  select * into c from dem.config;
  if c.clave_inicial is null then perform dem.error('Antes de dar de alta personas, definí la clave inicial.'); end if;
  if jsonb_typeof(p -> 'personas') is distinct from 'array' or jsonb_array_length(p -> 'personas') = 0 then
    perform dem.error('La planilla no trae personas para dar de alta.');
  end if;
  if jsonb_array_length(p -> 'personas') > 500 then perform dem.error('Cargá hasta 500 personas por vez.'); end if;
  v_cifrada := extensions.crypt(c.clave_inicial, extensions.gen_salt('bf', 10));

  for x in select * from jsonb_array_elements(p -> 'personas') loop
    v_dni := regexp_replace(coalesce(x ->> 'dni', ''), '[^0-9]', '', 'g');
    v_nombre := btrim(coalesce(x ->> 'nombre', ''));
    v_apellido := btrim(coalesce(x ->> 'apellido', ''));
    v_rol := coalesce(nullif(x ->> 'rol', ''), 'colaborador');
    if v_dni !~ '^[0-9]{6,9}$' then perform dem.error('Hay un DNI mal escrito: ' || coalesce(x ->> 'dni', '') || '.'); end if;
    if v_nombre = '' or length(v_nombre) > 30 or length(v_apellido) > 40 then
      perform dem.error('Revisá el nombre de quien tiene DNI ' || v_dni || '.');
    end if;
    if v_rol not in ('colaborador', 'supervisor', 'admin') then perform dem.error('Revisá el rol de quien tiene DNI ' || v_dni || '.'); end if;
    if v_ids ? v_dni or exists (select 1 from dem.personas where dni = v_dni) then
      perform dem.error('Ya hay una persona con el DNI ' || v_dni || '.');
    end if;
    v_cat := dem.entero(x ->> 'cat');
    if v_cat is not null and not exists (select 1 from dem.categorias where id = v_cat and activa) then
      perform dem.error('No se encontró la categoría de quien tiene DNI ' || v_dni || '.');
    end if;
    v_ingreso := null;
    if nullif(x ->> 'ingreso', '') is not null then
      if not dem.fecha_valida(x ->> 'ingreso') then perform dem.error('Revisá la fecha de ingreso de quien tiene DNI ' || v_dni || '.'); end if;
      v_ingreso := (x ->> 'ingreso')::date;
    end if;
    insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, creada, categoria_id, ingreso)
    values (dem.crear_acceso_cifrada(v_dni, v_cifrada), v_dni, v_nombre, v_apellido, v_rol, true, v_ahora, v_cat, v_ingreso)
    returning id into v_id;
    v_ids := v_ids || jsonb_build_object(v_dni, v_id);
    v_nuevas := v_nuevas || jsonb_build_array(jsonb_build_object('id', v_id::text, 'nombre', v_nombre, 'apellido', v_apellido, 'rol', v_rol));
  end loop;

  for x in select * from jsonb_array_elements(coalesce(p -> 'asigs', '[]'::jsonb)) loop
    v_dni := regexp_replace(coalesce(x ->> 'dni', ''), '[^0-9]', '', 'g');
    if not v_ids ? v_dni then perform dem.error('Hay una asignación de un DNI que no está entre las altas.'); end if;
    if (x ->> 'modalidad') is null or (x ->> 'modalidad') not in ('fijo', 'hora') then perform dem.error('Elegí fijo o por hora.'); end if;
    if not exists (select 1 from dem.sedes where id = dem.entero(x ->> 'sede') and activa) then perform dem.error('Elegí una sede de la lista.'); end if;
    if nullif(x ->> 'desde', '') is not null and not dem.fecha_valida(x ->> 'desde') then perform dem.error('Revisá las fechas de vigencia.'); end if;
    insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor, activa, desde, creada, modificada)
    values ((v_ids ->> v_dni)::integer, dem.entero(x ->> 'sede'), dem.dias_de(x -> 'dias'), (x ->> 'ti')::smallint, (x ->> 'tf')::smallint,
            x ->> 'modalidad', (x ->> 'valor')::integer, true, nullif(x ->> 'desde', '')::date, v_ahora, v_ahora);
    v_asigs := v_asigs + 1;
  end loop;

  insert into dem.avisos (creado, texto)
  select v_ahora, left(v, 600) from jsonb_array_elements_text(coalesce(p -> 'avisos', '[]'::jsonb)) v where btrim(v) <> '';
  insert into dem.cambios (momento, autor_id, que, datos)
  values (v_ahora, r.id, 'alta_masiva', jsonb_build_object('personas', v_nuevas, 'asignaciones', v_asigs));
  perform dem.asegurar(true);
  return jsonb_build_object('ok', true, 'personas', jsonb_array_length(v_nuevas), 'asignaciones', v_asigs, 'estado', dem.estado_de(r));
end $$;

revoke all on function public.admin_registro(text) from public, anon;
revoke all on function public.admin_copia() from public, anon;
revoke all on function public.admin_alta_masiva(jsonb) from public, anon;
grant execute on function public.admin_registro(text) to authenticated;
grant execute on function public.admin_copia() to authenticated;
grant execute on function public.admin_alta_masiva(jsonb) to authenticated;
