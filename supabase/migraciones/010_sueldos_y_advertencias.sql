-- Sueldos: el convenio, sus categorías con la escala, la regla de antigüedad y la de presentismo, y la categoría
-- y la fecha de ingreso de cada persona. Reglas: cuántas llegadas tarde en una semana dan una advertencia.
-- No borra ni cambia nada de lo cargado: suma columnas, una tabla y dos funciones, y vuelve a crear dem.estado_de
-- para que administración reciba estos datos.

-- Lo del convenio que vale para toda la empresa. Ver dem.sueldos_validos.
alter table dem.config add column if not exists sueldos jsonb not null default '{}'::jsonb;

-- Las categorías del convenio con su escala: básico y no remunerativo por mes, para la jornada completa.
-- Una categoría que se quita deja de ofrecerse, pero no se borra.
create table if not exists dem.categorias (
  id integer generated always as identity primary key,
  codigo text not null default '' check (length(codigo) <= 12),
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  basico integer check (basico between 0 and 1000000000),
  no_rem integer check (no_rem between 0 and 1000000000),
  activa boolean not null default true,
  creada timestamptz not null default now()
);
create unique index if not exists categorias_codigo on dem.categorias (codigo) where activa and codigo <> '';
alter table dem.categorias enable row level security;

alter table dem.personas add column if not exists categoria_id integer references dem.categorias (id);
alter table dem.personas add column if not exists ingreso date;

-- La advertencia salta con dos llegadas tarde en la misma semana, salvo que administración lo cambie en Reglas.
update dem.config set p = p || '{"advertencia":2}'::jsonb where id and not (p ? 'advertencia');

-- Una fecha AAAA-MM-DD que existe en el calendario.
create function dem.fecha_valida(p text) returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
  return to_char(p::date, 'YYYY-MM-DD') = p;
exception when others then
  return false;
end $$;

-- Un número entero de pesos, de 0 a mil millones, escrito solo con cifras.
create function dem.pesos_validos(p text) returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p !~ '^\d{1,10}$' then return false; end if;
  return p::bigint <= 1000000000;
end $$;

-- Los datos del convenio, revisados. Lo que no vale corta con un mensaje para la persona.
create function dem.sueldos_validos(p jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_convenio text := btrim(coalesce(p ->> 'convenio', ''));
  v_desde text := coalesce(p ->> 'escalaDesde', '');
  v_antig text := coalesce(p ->> 'antiguedad', '');
  v_monto text := coalesce(p ->> 'presMonto', '');
  v_faltas text := coalesce(p ->> 'presFaltas', '');
  v_tardes text := coalesce(p ->> 'presTardes', '');
begin
  if length(v_convenio) > 80 then perform dem.error('Escribí el nombre del convenio en menos de 80 letras.'); end if;
  if v_desde <> '' and not dem.fecha_valida(v_desde) then perform dem.error('Elegí una fecha válida.'); end if;
  if v_antig <> '' and not (case when v_antig ~ '^\d{1,2}(\.\d{1,2})?$' then v_antig::numeric <= 10 else false end) then
    perform dem.error('Usá un porcentaje entre 0 y 10.');
  end if;
  if v_monto <> '' and not dem.pesos_validos(v_monto) then perform dem.error('Escribí el monto en pesos, sin centavos.'); end if;
  if (v_faltas <> '' and not (case when v_faltas ~ '^\d{1,2}$' then v_faltas::integer between 1 and 31 else false end))
     or (v_tardes <> '' and not (case when v_tardes ~ '^\d{1,2}$' then v_tardes::integer between 1 and 31 else false end)) then
    perform dem.error('Usá un número entre 1 y 31, o dejalo vacío.');
  end if;
  return jsonb_build_object(
    'convenio', v_convenio,
    'escalaDesde', v_desde,
    'antiguedad', case when v_antig = '' then null else to_jsonb(v_antig::numeric) end,
    'presMonto', case when v_monto = '' then null else to_jsonb(v_monto::integer) end,
    'presFaltas', case when v_faltas = '' then null else to_jsonb(v_faltas::integer) end,
    'presTardes', case when v_tardes = '' then null else to_jsonb(v_tardes::integer) end);
end $$;

-- Lo que administración cambia en la pestaña Sueldos y la regla nueva de Reglas, en una sola operación.
--   reglas           { advertencia }                        llegadas tarde por semana para una advertencia
--   sueldos          { convenio, escalaDesde, antiguedad, presMonto, presFaltas, presTardes }
--   categorias       [{ id, codigo, nombre, basico, noRem }] sin id numérico es una categoría nueva
--   categoriasQuitar [id]                                    quien la tenía queda sin categoría
--   personasSueldo   [{ id, cat, ingreso }]
create function public.admin_sueldos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('admin');
  x jsonb;
  v text;
  v_id integer;
  v_codigo text;
  v_nombre text;
  v_basico text;
  v_norem text;
  v_quitar integer[] := array(select dem.entero(q) from jsonb_array_elements_text(coalesce(p -> 'categoriasQuitar', '[]'::jsonb)) q);
begin
  if jsonb_typeof(p -> 'reglas') = 'object' and (p -> 'reglas') ? 'advertencia' then
    v := coalesce(p -> 'reglas' ->> 'advertencia', '');
    if not (case when v ~ '^\d{1,2}$' then v::integer between 1 and 7 else false end) then perform dem.error('Usá un número entre 1 y 7.'); end if;
    update dem.config set p = p || jsonb_build_object('advertencia', v::integer) where id;
  end if;

  if jsonb_typeof(p -> 'sueldos') = 'object' then
    update dem.config set sueldos = dem.sueldos_validos(p -> 'sueldos') where id;
  end if;

  for x in select * from jsonb_array_elements(coalesce(p -> 'categorias', '[]'::jsonb)) loop
    v_codigo := upper(btrim(coalesce(x ->> 'codigo', '')));
    v_nombre := btrim(coalesce(x ->> 'nombre', ''));
    v_basico := coalesce(x ->> 'basico', '');
    v_norem := coalesce(x ->> 'noRem', '');
    if v_nombre = '' then perform dem.error('Escribí el nombre de la categoría.'); end if;
    if length(v_nombre) > 60 or length(v_codigo) > 12 then perform dem.error('El código o el nombre de la categoría es demasiado largo.'); end if;
    if (v_basico <> '' and not dem.pesos_validos(v_basico)) or (v_norem <> '' and not dem.pesos_validos(v_norem)) then
      perform dem.error('Escribí los montos en pesos, sin centavos.');
    end if;
    v_id := dem.entero(x ->> 'id');
    if v_codigo <> '' and exists (select 1 from dem.categorias k where k.activa and k.codigo = v_codigo
                                   and k.id is distinct from v_id and not (k.id = any (v_quitar))) then
      perform dem.error('Ya hay una categoría con ese código.');
    end if;
    if v_id is not null then
      update dem.categorias set codigo = v_codigo, nombre = v_nombre,
          basico = nullif(v_basico, '')::integer, no_rem = nullif(v_norem, '')::integer
       where id = v_id and activa;
      if not found then perform dem.error('No se encontró la categoría.'); end if;
    else
      insert into dem.categorias (codigo, nombre, basico, no_rem)
      values (v_codigo, v_nombre, nullif(v_basico, '')::integer, nullif(v_norem, '')::integer);
    end if;
  end loop;

  if array_length(v_quitar, 1) > 0 then
    update dem.personas set categoria_id = null where categoria_id = any (v_quitar);
    update dem.categorias set activa = false where id = any (v_quitar);
  end if;

  for x in select * from jsonb_array_elements(coalesce(p -> 'personasSueldo', '[]'::jsonb)) loop
    v_id := dem.entero(x ->> 'cat');
    if (x ->> 'cat') is not null and (v_id is null or not exists (select 1 from dem.categorias k where k.id = v_id and k.activa)) then
      perform dem.error('Elegí una categoría de la lista.');
    end if;
    v := coalesce(x ->> 'ingreso', '');
    if v <> '' then
      if not dem.fecha_valida(v) then perform dem.error('Elegí una fecha válida.'); end if;
      if v::date > dem.hoy() then perform dem.error('La fecha de ingreso no puede ser posterior a hoy.'); end if;
    end if;
    update dem.personas set categoria_id = v_id, ingreso = nullif(v, '')::date where id = dem.entero(x ->> 'id');
    if not found then perform dem.error('No se encontró la persona.'); end if;
  end loop;

  insert into dem.cambios (momento, autor_id, que, datos) values (dem.reloj(), r.id, 'sueldos', p);
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

revoke all on function dem.fecha_valida(text) from public;
revoke all on function dem.pesos_validos(text) from public;
revoke all on function dem.sueldos_validos(jsonb) from public;
revoke all on function public.admin_sueldos(jsonb) from public, anon;
grant execute on function public.admin_sueldos(jsonb) to authenticated;

-- Igual que en 002_base.sql, más lo de sueldos para administración: la categoría y la fecha de ingreso de cada
-- persona, los datos del convenio y las categorías vigentes.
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
        'cat', p.categoria_id::text, 'ingreso', p.ingreso)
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
