-- Comunicados al equipo: supervisión o administración manda un mensaje a todo el personal o a una sede, y cada persona
-- confirma que lo leyó. Los destinatarios quedan fijos al mandarlo (quien tiene una asignación vigente en ese momento),
-- así «lo leyeron 12 de 15» no cambia con las altas y bajas. Nada se borra: un comunicado retirado queda con la fecha.
-- También: la copia de los datos suma los pedidos de días y los comunicados (dem.copia_mas, que se vuelve a escribir sola
-- de ahora en más), y dem.pedidos queda con seguridad por fila como el resto de las tablas.

alter table dem.pedidos enable row level security;

create table dem.comunicados (
  id bigint generated always as identity primary key,
  autor_id integer not null references dem.personas (id),
  sede_id integer references dem.sedes (id),          -- vacío: todo el personal
  texto text not null check (length(btrim(texto)) between 1 and 500),
  creado timestamptz not null default now(),
  retirado timestamptz,
  retirado_por integer references dem.personas (id)
);
create index on dem.comunicados (autor_id);
create index on dem.comunicados (sede_id);
create index on dem.comunicados (retirado_por);
create index on dem.comunicados (creado);

create table dem.comunicado_destinos (
  comunicado_id bigint not null references dem.comunicados (id),
  persona_id integer not null references dem.personas (id),
  leido timestamptz,
  primary key (comunicado_id, persona_id)
);
create index on dem.comunicado_destinos (persona_id);

alter table dem.comunicados enable row level security;
alter table dem.comunicado_destinos enable row level security;

-- Supervisión o administración manda un comunicado. Le llega a cada persona activa con una asignación vigente, en la sede
-- elegida o en cualquiera, menos a quien lo manda. Mismas reglas que mandarComunicado (src/logica.js).
create or replace function public.comunicado_nuevo(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('supervisor', 'admin');
  v_texto text := btrim(coalesce(p ->> 'texto', ''));
  v_sede_t text := coalesce(p ->> 'sede', '');
  v_sede integer;
  v_id bigint;
  v_n integer;
  v_hoy date := dem.hoy();
begin
  if v_texto = '' then perform dem.error('Escribí el comunicado.'); end if;
  if length(v_texto) > 500 then perform dem.error('El comunicado puede tener hasta 500 letras.'); end if;
  if v_sede_t !~ '^[0-9]{0,9}$' then perform dem.error('Elegí a quién va.'); end if;
  v_sede := nullif(v_sede_t, '')::integer;
  if v_sede is not null and not exists (select 1 from dem.sedes where id = v_sede and activa) then perform dem.error('Elegí a quién va.'); end if;
  insert into dem.comunicados (autor_id, sede_id, texto, creado) values (r.id, v_sede, v_texto, dem.reloj()) returning id into v_id;
  insert into dem.comunicado_destinos (comunicado_id, persona_id)
  select distinct v_id, a.persona_id
    from dem.asignaciones a join dem.personas q on q.id = a.persona_id
   where a.activa and q.activa and (a.hasta is null or a.hasta >= v_hoy)
     and (v_sede is null or a.sede_id = v_sede) and a.persona_id <> r.id;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    perform dem.error(case when v_sede is null then 'Todavía no hay personas con turnos para recibirlo.' else 'Nadie tiene turnos en esa sede.' end);
  end if;
  insert into dem.cambios (momento, autor_id, que, datos)
  values (dem.reloj(), r.id, 'comunicado', jsonb_build_object('id', v_id, 'sede', v_sede, 'personas', v_n, 'texto', left(v_texto, 80)));
  return jsonb_build_object('ok', true, 'personas', v_n, 'estado', dem.estado_de(r));
end $$;

-- La persona confirma que leyó un comunicado. Confirmarlo dos veces no cambia la hora de la primera.
create or replace function public.comunicado_leido(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r dem.personas := dem.yo();
begin
  update dem.comunicado_destinos set leido = dem.reloj() where comunicado_id = p_id and persona_id = r.id and leido is null;
  if not found and not exists (select 1 from dem.comunicado_destinos where comunicado_id = p_id and persona_id = r.id) then
    perform dem.error('Ese comunicado no es para vos.');
  end if;
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Retirar un comunicado: deja de verse para quien no lo leyó. Lo retira quien lo mandó o administración.
create or replace function public.comunicado_retirar(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('supervisor', 'admin');
  x dem.comunicados;
begin
  select * into x from dem.comunicados where id = p_id for update;
  if not found or x.retirado is not null then perform dem.error('Ese comunicado ya no está.'); end if;
  if x.autor_id <> r.id and r.rol <> 'admin' then perform dem.error('Lo retira quien lo mandó o administración.'); end if;
  update dem.comunicados set retirado = dem.reloj(), retirado_por = r.id where id = x.id;
  insert into dem.cambios (momento, autor_id, que, datos)
  values (dem.reloj(), r.id, 'comunicado_retirar', jsonb_build_object('id', x.id, 'sede', x.sede_id, 'autor', x.autor_id, 'texto', left(x.texto, 80)));
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Lo que se le suma al estado (014, 016): el presentismo y los pedidos como en 016, y los comunicados. Cada persona recibe
-- los que le llegaron en los últimos 60 días y no se retiraron, con sus propios datos de lectura; supervisión y
-- administración, todos los de los últimos 30 días con quiénes los recibieron y quiénes los leyeron.
create or replace function dem.estado_mas(r dem.personas) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'presentismo', (select case when r.categoria_id is not null and nullif(c.sueldos ->> 'presMonto', '') is not null
                            then jsonb_build_object('faltas', c.sueldos -> 'presFaltas', 'tardes', c.sueldos -> 'presTardes') end
                      from dem.config c),
    'pedidos', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id::text, 'c', x.persona_id::text, 'tipo', x.tipo, 'desde', x.desde, 'hasta', x.hasta, 'texto', x.texto,
        'estado', x.estado, 'f', (x.creado at time zone dem.zona())::date, 'respuesta', x.respuesta,
        'quien', coalesce((select btrim(p.nombre || ' ' || p.apellido) from dem.personas p where p.id = x.resuelto_por and x.resuelto_por <> x.persona_id), ''))
        order by x.creado desc, x.id desc), '[]'::jsonb)
      from dem.pedidos x
     where (x.persona_id = r.id and (x.estado = 'pendiente' or x.creado >= dem.reloj() - interval '90 days'))
        or (r.rol in ('supervisor', 'admin') and (x.estado = 'pendiente' or x.resuelto >= dem.reloj() - interval '30 days'))),
    'comunicados', (select coalesce(jsonb_agg(k.j order by k.creado desc, k.id desc), '[]'::jsonb) from (
      select x.id, x.creado, jsonb_build_object(
          'id', x.id::text, 'autor', x.autor_id::text, 'quien', btrim(a.nombre || ' ' || a.apellido), 'rolAutor', a.rol,
          'sede', coalesce(x.sede_id::text, ''), 'texto', x.texto,
          'f', (x.creado at time zone dem.zona())::date, 'm', dem.rel(x.creado, (x.creado at time zone dem.zona())::date),
          'retirado', x.retirado is not null,
          'destinos', case when r.rol in ('supervisor', 'admin')
            then (select coalesce(jsonb_agg(d.persona_id::text order by d.persona_id), '[]'::jsonb) from dem.comunicado_destinos d where d.comunicado_id = x.id)
            else jsonb_build_array(r.id::text) end,
          'leidos', case when r.rol in ('supervisor', 'admin')
            then (select coalesce(jsonb_agg(d.persona_id::text order by d.leido, d.persona_id), '[]'::jsonb) from dem.comunicado_destinos d where d.comunicado_id = x.id and d.leido is not null)
            when exists (select 1 from dem.comunicado_destinos d where d.comunicado_id = x.id and d.persona_id = r.id and d.leido is not null)
            then jsonb_build_array(r.id::text) else '[]'::jsonb end) as j
        from dem.comunicados x join dem.personas a on a.id = x.autor_id
       where (r.rol in ('supervisor', 'admin') and x.creado >= dem.reloj() - interval '30 days')
          or (x.retirado is null and x.creado >= dem.reloj() - interval '60 days'
              and exists (select 1 from dem.comunicado_destinos d where d.comunicado_id = x.id and d.persona_id = r.id))
       order by x.creado desc, x.id desc
       limit 30) k))
$$;

-- Lo que se le suma a la copia de los datos (015): los pedidos de días y los comunicados, con cuántos lo recibieron y
-- cuántos lo leyeron. Lo que se agregue a la copia de ahora en más va acá.
create or replace function dem.copia_mas() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'pedidos', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id::text, 'c', x.persona_id::text, 'tipo', x.tipo, 'desde', x.desde, 'hasta', x.hasta, 'texto', x.texto,
        'estado', x.estado, 'momento', to_char(x.creado at time zone dem.zona(), 'YYYY-MM-DD HH24:MI'),
        'resuelto', to_char(x.resuelto at time zone dem.zona(), 'YYYY-MM-DD HH24:MI'), 'quien', x.resuelto_por::text,
        'respuesta', x.respuesta) order by x.creado, x.id), '[]'::jsonb)
      from dem.pedidos x),
    'comunicados', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id::text, 'autor', x.autor_id::text, 'sede', x.sede_id::text, 'texto', x.texto,
        'momento', to_char(x.creado at time zone dem.zona(), 'YYYY-MM-DD HH24:MI'),
        'retirado', to_char(x.retirado at time zone dem.zona(), 'YYYY-MM-DD HH24:MI'),
        'personas', (select count(*) from dem.comunicado_destinos d where d.comunicado_id = x.id),
        'leyeron', (select count(*) from dem.comunicado_destinos d where d.comunicado_id = x.id and d.leido is not null))
        order by x.creado, x.id), '[]'::jsonb)
      from dem.comunicados x))
$$;

-- La copia de 015, igual, con lo que suma dem.copia_mas.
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
        left join dem.personas p on p.id = x.autor_id)) || dem.copia_mas();
end $$;

revoke all on function public.comunicado_nuevo(jsonb) from public, anon;
revoke all on function public.comunicado_leido(bigint) from public, anon;
revoke all on function public.comunicado_retirar(bigint) from public, anon;
grant execute on function public.comunicado_nuevo(jsonb) to authenticated;
grant execute on function public.comunicado_leido(bigint) to authenticated;
grant execute on function public.comunicado_retirar(bigint) to authenticated;
