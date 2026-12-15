-- Superadministrador: la cuenta de administración que hizo la primera configuración.
-- Nadie más puede darla de baja, cambiarle el rol, los datos, la clave ni el teléfono; ella misma tampoco puede
-- darse de baja ni dejar de ser administración. Hay uno solo por base y la marca se cambia solo desde la base.

alter table dem.personas add column if not exists superadmin boolean not null default false;
create unique index if not exists personas_un_superadmin on dem.personas (superadmin) where superadmin;
alter table dem.personas add constraint personas_superadmin_activo check (not superadmin or (rol = 'admin' and activa));

-- La primera cuenta de administración, si todavía no hay superadministrador.
update dem.personas set superadmin = true
 where id = (select x.id from dem.personas x where x.rol = 'admin' and x.activa order by x.creada, x.id limit 1)
   and not exists (select 1 from dem.personas y where y.superadmin);

create or replace function dem.yo_json(r dem.personas) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id::text, 'nombre', r.nombre, 'apellido', r.apellido, 'rol', r.rol,
    'debeCambiarClave', r.debe_cambiar_clave, 'superadmin', r.superadmin,
    'colab', exists (select 1 from dem.asignaciones a where a.persona_id = r.id and a.activa))
$$;

-- Primera configuración: igual que en 003_acceso.sql, y la cuenta que crea queda como superadministrador.
create or replace function public.instalar(p_codigo text, p_dni text, p_nombre text, p_apellido text, p_clave text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c dem.config;
  v_dni text := regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g');
  v_cod text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  v_nombre text := btrim(coalesce(p_nombre, ''));
  v_apellido text := btrim(coalesce(p_apellido, ''));
  v_auth uuid;
  n integer;
begin
  perform pg_advisory_xact_lock(74120012);
  if exists (select 1 from dem.personas where rol = 'admin') then
    perform dem.error('La plataforma ya está configurada. Ingresá con tu DNI y tu clave.');
  end if;
  select count(*) into n from dem.intentos where clave = 'i' and momento > now() - interval '15 minutes';
  if n >= 10 then
    return jsonb_build_object('ok', false, 'error', 'Demasiados intentos. Esperá unos minutos y probá de nuevo.');
  end if;
  select * into c from dem.config;
  if c.instalacion_hash is null or c.instalacion_vence is null or c.instalacion_vence < now()
     or v_cod = '' or c.instalacion_hash <> dem.huella(v_cod) then
    insert into dem.intentos (clave) values ('i');
    return jsonb_build_object('ok', false, 'error', 'El código de configuración no es válido o ya venció.');
  end if;
  if v_dni !~ '^[0-9]{6,9}$' then perform dem.error('Escribí tu DNI solo con números, sin puntos.'); end if;
  if v_nombre = '' or length(v_nombre) > 30 or length(v_apellido) > 40 then perform dem.error('Revisá tu nombre y apellido.'); end if;
  if length(coalesce(p_clave, '')) < 8 or length(p_clave) > 72 then perform dem.error('La clave tiene que tener al menos 8 caracteres.'); end if;

  v_auth := dem.crear_acceso(v_dni, p_clave);
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, debe_cambiar_clave, clave_cambiada, superadmin)
  values (v_auth, v_dni, v_nombre, v_apellido, 'admin', false, now(), true);
  update dem.config set instalacion_hash = null, instalacion_vence = null, generado_hasta = dem.hoy() - 1 where id;
  return jsonb_build_object('ok', true);
end $$;

-- Alta o edición de una persona: igual que en 006_administracion.sql, con los resguardos del superadministrador.
create or replace function public.admin_persona(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('admin');
  q dem.personas;
  c dem.config;
  v_dni text := regexp_replace(coalesce(p ->> 'dni', ''), '[^0-9]', '', 'g');
  v_nombre text := btrim(coalesce(p ->> 'nombre', ''));
  v_apellido text := btrim(coalesce(p ->> 'apellido', ''));
  v_rol text := coalesce(p ->> 'rol', 'colaborador');
  v_activa boolean := coalesce((p ->> 'activa')::boolean, true);
  v_auth uuid;
begin
  if v_dni !~ '^[0-9]{6,9}$' then perform dem.error('Escribí el DNI solo con números, sin puntos.'); end if;
  if v_nombre = '' then perform dem.error('Escribí el nombre.'); end if;
  if length(v_nombre) > 30 or length(v_apellido) > 40 then perform dem.error('El nombre es demasiado largo.'); end if;
  if v_rol not in ('colaborador', 'supervisor', 'admin') then perform dem.error('Elegí el rol.'); end if;
  select * into c from dem.config;

  if dem.entero(p ->> 'id') is not null then
    select * into q from dem.personas where id = dem.entero(p ->> 'id') for update;
    if not found then perform dem.error('No se encontró la persona.'); end if;
    if q.superadmin and q.id <> r.id then
      perform dem.error('Los datos del superadministrador se cambian solo desde su propia cuenta.');
    end if;
    if exists (select 1 from dem.personas where dni = v_dni and id <> q.id) then perform dem.error('Ya hay otra persona con ese DNI.'); end if;
    if q.rol = 'admin' and (v_rol <> 'admin' or not v_activa)
       and not exists (select 1 from dem.personas where rol = 'admin' and activa and id <> q.id) then
      perform dem.error('Tiene que quedar al menos una persona activa con rol de administración.');
    end if;
    if q.superadmin and (v_rol <> 'admin' or not v_activa) then
      perform dem.error('El superadministrador no se puede dar de baja ni cambiar de rol.');
    end if;
    update dem.personas set dni = v_dni, nombre = v_nombre, apellido = v_apellido, rol = v_rol, activa = v_activa where id = q.id;
    if q.auth_id is not null and v_dni <> q.dni then perform dem.cambiar_dni(q.auth_id, v_dni); end if;
    if q.auth_id is not null and q.activa and not v_activa then perform dem.cerrar_sesiones(q.auth_id); end if;
  else
    if c.clave_inicial is null then perform dem.error('Antes de dar de alta personas, definí la clave inicial.'); end if;
    if exists (select 1 from dem.personas where dni = v_dni) then perform dem.error('Ya hay una persona con ese DNI.'); end if;
    v_auth := dem.crear_acceso(v_dni, c.clave_inicial);
    insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, creada)
    values (v_auth, v_dni, v_nombre, v_apellido, v_rol, true, dem.reloj());
  end if;
  insert into dem.cambios (momento, autor_id, que, datos) values (dem.reloj(), r.id, 'persona', p - 'dni');
  perform dem.asegurar(true);
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Vuelve la clave de una persona a la inicial y le pide cambiarla en el próximo ingreso.
-- La del superadministrador no: con la clave inicial, que conoce todo el equipo, otro podría entrar con su cuenta.
create or replace function public.admin_restablecer(p_persona integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('admin');
  q dem.personas;
  c dem.config;
begin
  select * into c from dem.config;
  select * into q from dem.personas where id = p_persona for update;
  if not found then perform dem.error('No se encontró la persona.'); end if;
  if q.id = r.id then perform dem.error('Tu propia clave se cambia desde Configuración, con Cambiar clave.'); end if;
  if q.superadmin then perform dem.error('La clave del superadministrador se cambia solo desde su propia cuenta.'); end if;
  if c.clave_inicial is null then perform dem.error('Primero definí la clave inicial.'); end if;
  if q.auth_id is null then
    update dem.personas set auth_id = dem.crear_acceso(q.dni, c.clave_inicial), debe_cambiar_clave = true where id = q.id;
  else
    perform dem.poner_clave(q.auth_id, c.clave_inicial);
    update dem.personas set debe_cambiar_clave = true where id = q.id;
  end if;
  insert into dem.cambios (momento, autor_id, que, datos) values (dem.reloj(), r.id, 'restablecer', jsonb_build_object('persona', q.id));
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Teléfono registrado de una persona: liberarlo (el próximo que use queda registrado) o aceptar el nuevo.
create or replace function public.admin_telefono(p_persona integer, p_accion text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('admin');
  v_nuevo integer;
begin
  if exists (select 1 from dem.personas where id = p_persona and superadmin and id <> r.id) then
    perform dem.error('El teléfono del superadministrador se cambia solo desde su propia cuenta.');
  end if;
  if p_accion = 'liberar' then
    delete from dem.dispositivos where persona_id = p_persona;
  elsif p_accion = 'aceptar' then
    select id into v_nuevo from dem.dispositivos where persona_id = p_persona and estado = 'otro' order by visto desc limit 1;
    if v_nuevo is null then perform dem.error('No hay un teléfono nuevo para aceptar.'); end if;
    delete from dem.dispositivos where persona_id = p_persona and id <> v_nuevo;
    update dem.dispositivos set estado = 'registrado' where id = v_nuevo;
  else
    perform dem.error('Elegí qué hacer con el teléfono.');
  end if;
  insert into dem.cambios (momento, autor_id, que, datos) values (dem.reloj(), r.id, 'telefono', jsonb_build_object('persona', p_persona, 'accion', p_accion));
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- La clave genérica de las altas. Quien todavía no la cambió pasa a tener la nueva, salvo el superadministrador.
create or replace function public.admin_clave_inicial(p_clave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('admin');
  q record;
begin
  if p_clave is null or length(p_clave) < 6 or length(p_clave) > 40 or p_clave <> btrim(p_clave) then
    perform dem.error('La clave inicial tiene que tener entre 6 y 40 caracteres, sin espacios al principio ni al final.');
  end if;
  update dem.config set clave_inicial = p_clave where id;
  for q in select auth_id from dem.personas where debe_cambiar_clave and auth_id is not null and not superadmin loop
    perform dem.poner_clave(q.auth_id, p_clave);
  end loop;
  insert into dem.cambios (momento, autor_id, que, datos) values (dem.reloj(), r.id, 'clave_inicial', null);
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Igual que en 010_sueldos_y_advertencias.sql, más la marca del superadministrador en la lista de personas.
create or replace function dem.estado_de(r dem.personas) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_ahora timestamptz := dem.reloj();
  v_hoy date := dem.hoy();
  v_staff boolean := r.rol in ('supervisor', 'admin');
  v_admin boolean := r.rol = 'admin';
  v_desde date;
  c dem.config;
  o jsonb;
begin
  select * into c from dem.config;
  v_desde := case when v_staff then (date_trunc('month', v_hoy) - interval '1 month')::date
                  else (date_trunc('month', v_hoy) - interval '7 days')::date end;

  o := jsonb_build_object(
    'v', 1,
    'yo', dem.yo_json(r),
    'hoy', v_hoy,
    'ahora', dem.rel(v_ahora, v_hoy),
    'ts', floor(extract(epoch from v_ahora) * 1000)::bigint,
    'P', c.p,
    'ref', c.ref);

  o := o || jsonb_build_object('sedes', (
    select coalesce(jsonb_agg(
      case when v_admin then jsonb_build_object(
        'id', s.id::text, 'nombre', s.nombre, 'verificacion', s.verificacion, 'activa', s.activa,
        'direccion', s.direccion, 'lat', s.lat, 'lon', s.lon, 'radio', s.radio_m, 'fijo', s.codigo_fijo,
        'pantallas', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', t.id::text, 'nombre', t.nombre,
            'hace', case when t.vista is null then null else floor(extract(epoch from (v_ahora - t.vista)) / 60)::integer end)
            order by t.id), '[]'::jsonb)
            from dem.pantallas t where t.sede_id = s.id and not t.revocada))
      else jsonb_build_object('id', s.id::text, 'nombre', s.nombre, 'verificacion', s.verificacion, 'activa', s.activa) end
      order by s.nombre, s.id), '[]'::jsonb)
      from dem.sedes s
     where v_admin
        or (v_staff and (s.activa or exists (select 1 from dem.jornadas j where j.sede_id = s.id and j.f >= v_desde)))
        or exists (select 1 from dem.asignaciones a where a.sede_id = s.id and a.persona_id = r.id)));

  o := o || jsonb_build_object('colabs', (
    select coalesce(jsonb_agg(
      case when v_admin then jsonb_build_object(
        'id', p.id::text, 'nombre', p.nombre, 'apellido', p.apellido, 'rol', p.rol, 'activa', p.activa,
        'dni', p.dni, 'acceso', case when p.debe_cambiar_clave then 'pendiente' else 'activo' end,
        'uso', (p.ultimo_uso at time zone dem.zona())::date,
        'tel', (
          select jsonb_build_object('nombre', d.nombre, 'desde', (d.alta at time zone dem.zona())::date)
            from dem.dispositivos d where d.persona_id = p.id and d.estado = 'registrado'
           order by d.alta limit 1),
        'telOtros', (select count(*) from dem.dispositivos x where x.persona_id = p.id and x.estado = 'otro'),
        'cat', p.categoria_id::text, 'ingreso', p.ingreso, 'superadmin', p.superadmin)
      else jsonb_build_object('id', p.id::text, 'nombre', p.nombre, 'apellido', p.apellido, 'rol', p.rol, 'activa', p.activa) end
      order by p.apellido, p.nombre, p.id), '[]'::jsonb)
      from dem.personas p
     where v_staff or p.id = r.id));

  o := o || jsonb_build_object('asigs', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id::text, 'c', a.persona_id::text, 'sede', a.sede_id::text, 'dias', to_jsonb(a.dias),
      'ti', a.ti, 'tf', a.tf, 'modalidad', a.modalidad, 'valor', case when v_admin then a.valor else 0 end,
      'activa', a.activa, 'desde', a.desde, 'hasta', a.hasta) order by a.id), '[]'::jsonb)
      from dem.asignaciones a
     where v_staff or a.persona_id = r.id));

  o := o || jsonb_build_object('franjas', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id::text, 'sede', x.sede_id::text, 'dias', to_jsonb(x.dias), 'ti', x.ti, 'tf', x.tf, 'dot', x.dot)
      order by x.id), '[]'::jsonb)
      from dem.franjas x where v_staff));

  o := o || jsonb_build_object('licencias', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', l.id::text, 'c', l.persona_id::text, 'tipo', l.tipo, 'desde', l.desde, 'hasta', l.hasta) order by l.desde, l.id), '[]'::jsonb)
      from dem.licencias l
     where l.hasta >= v_hoy - 90 and (v_staff or l.persona_id = r.id)));

  o := o || jsonb_build_object('feriados', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'f', x.f, 'nombre', x.nombre, 'tipo', x.tipo, 'nota', x.nota, 'propio', x.propio) order by x.f), '[]'::jsonb)
      from dem.feriados x where x.f >= date_trunc('month', v_desde)::date));

  o := o || jsonb_build_object('jornadas', (
    select coalesce(jsonb_agg(x.o order by x.f, x.ti, x.id), '[]'::jsonb)
      from (
        select j.f, j.ti, j.id, jsonb_strip_nulls(jsonb_build_object(
          'id', j.id::text, 'a', j.asignacion_id::text, 'c', j.persona_id::text, 'f', j.f, 'sede', j.sede_id::text,
          'ti', j.ti, 'tf', j.tf,
          'entrada', case when j.entrada is null then null else dem.rel(j.entrada, j.f) end,
          'salida', case when j.salida is null then null else dem.rel(j.salida, j.f) end,
          'metodoIn', j.metodo_in, 'metodoOut', j.metodo_out,
          'cerrada', j.cerrada, 'conf', j.conf, 'decl', j.decl, 'rev', j.rev, 'salidaVal', j.salida_val,
          'justif', j.justif, 'lic', j.licencia_id::text, 'descargo', j.descargo,
          'ubiIn', (select jsonb_build_object('g', m.geo, 'd', round(m.distancia_m), 't', m.dispositivo)
                      from dem.marcas m where m.jornada_id = j.id and m.tipo = 'entrada' and not m.anulada and m.via <> 'supervisor'
                     order by m.id desc limit 1),
          'ubiOut', (select jsonb_build_object('g', m.geo, 'd', round(m.distancia_m), 't', m.dispositivo)
                       from dem.marcas m where m.jornada_id = j.id and m.tipo = 'salida' and not m.anulada and m.via <> 'supervisor'
                      order by m.id desc limit 1))) as o
          from dem.jornadas j
         where (v_staff and j.f >= v_desde)
            or (j.persona_id = r.id and (j.f >= v_desde
                 or (j.cerrada and j.entrada is not null and j.salida is null and j.rev is null and j.decl is null and j.justif is null)))
      ) x));

  o := o || jsonb_build_object('novedades', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', n.id::text, 'c', n.persona_id::text, 'sede', n.sede_id::text, 'tipo', n.tipo, 'crit', n.crit, 'texto', n.texto,
      'foto', n.foto, 'f', (n.creada at time zone dem.zona())::date,
      'm', dem.rel(n.creada, (n.creada at time zone dem.zona())::date), 'estado', n.estado) order by n.creada desc, n.id desc), '[]'::jsonb)
      from dem.novedades n
     where (v_staff or n.persona_id = r.id) and (n.estado <> 'resuelta' or n.creada >= v_ahora - interval '60 days')));

  if v_staff then
    o := o || jsonb_build_object(
      'bitacora', (
        select coalesce(jsonb_agg(x.o order by x.id desc), '[]'::jsonb)
          from (select b.id, jsonb_build_object(
                  'id', b.id::text, 'f', (b.creada at time zone dem.zona())::date,
                  'm', dem.rel(b.creada, (b.creada at time zone dem.zona())::date),
                  'tipo', b.tipo, 'j', b.jornada_id::text, 'texto', b.texto) as o
                  from dem.bitacora b order by b.id desc limit 40) x),
      'avisos', (
        select coalesce(jsonb_agg(x.o order by x.id desc), '[]'::jsonb)
          from (select v.id, jsonb_build_object(
                  'id', v.id::text, 'f', (v.creado at time zone dem.zona())::date,
                  'm', dem.rel(v.creado, (v.creado at time zone dem.zona())::date), 'texto', v.texto) as o
                  from dem.avisos v order by v.id desc limit 20) x),
      'marcas', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', m.id::text, 'j', m.jornada_id::text, 'c', m.persona_id::text, 'sede', j.sede_id::text, 'tipo', m.tipo,
          'f', (m.momento at time zone dem.zona())::date,
          'm', dem.rel(m.momento, (m.momento at time zone dem.zona())::date),
          'geo', m.geo, 'dist', round(m.distancia_m), 'tel', m.dispositivo, 'con', m.comparte_con::text) order by m.id desc), '[]'::jsonb)
          from dem.marcas m join dem.jornadas j on j.id = m.jornada_id
         where not m.revisada and not m.anulada and m.momento >= v_ahora - interval '21 days'
           and (m.geo = 'lejos' or m.dispositivo in ('otro', 'compartido'))));
  else
    o := o || jsonb_build_object('bitacora', '[]'::jsonb, 'avisos', '[]'::jsonb, 'marcas', '[]'::jsonb);
  end if;

  if v_admin then
    o := o || jsonb_build_object(
      'claveInicial', c.clave_inicial is not null,
      'sueldos', c.sueldos,
      'categorias', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', k.id::text, 'codigo', k.codigo, 'nombre', k.nombre, 'basico', k.basico, 'noRem', k.no_rem)
          order by k.codigo, k.nombre, k.id), '[]'::jsonb)
          from dem.categorias k where k.activa));
  end if;
  return o;
end $$;
