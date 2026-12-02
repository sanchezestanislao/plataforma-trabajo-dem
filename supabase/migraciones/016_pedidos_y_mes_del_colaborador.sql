-- Colaborador: pedir días (vacaciones, franco, licencia o un cambio de turno) y ver su mes, con el presentismo si le toca.
-- Supervisión o administración responde cada pedido; al aprobar vacaciones, un franco o una licencia queda cargada la
-- ausencia. Nada se borra: un pedido cancelado o respondido queda con su estado.

create table dem.pedidos (
  id bigint generated always as identity primary key,
  persona_id integer not null references dem.personas (id),
  tipo text not null check (tipo in ('vacaciones', 'franco', 'licencia', 'cambio')),
  desde date not null,
  hasta date not null check (hasta >= desde),
  texto text not null default '' check (length(texto) <= 280),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado', 'cancelado')),
  creado timestamptz not null default now(),
  resuelto timestamptz,
  resuelto_por integer references dem.personas (id) on delete set null,
  respuesta text not null default '' check (length(respuesta) <= 200),
  licencia_id integer references dem.licencias (id) on delete set null
);
create index on dem.pedidos (persona_id);
create index on dem.pedidos (resuelto_por);
create index on dem.pedidos (licencia_id);
create index on dem.pedidos (estado) where estado = 'pendiente';

-- La persona pide días. Desde hace un mes (una licencia que ya pasó) hasta dentro de un año, de hasta 60 días, y no más de
-- 10 esperando respuesta. Un cambio de turno tiene que decir cuál. Mismas reglas que pedirDias (src/logica.js).
create or replace function public.pedido_nuevo(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.yo();
  v_hoy date := dem.hoy();
  v_tipo text := p ->> 'tipo';
  v_desde date;
  v_hasta date;
  v_texto text := btrim(coalesce(p ->> 'texto', ''));
begin
  if v_tipo is null or v_tipo not in ('vacaciones', 'franco', 'licencia', 'cambio') then perform dem.error('Elegí qué pedís.'); end if;
  if not dem.fecha_valida(p ->> 'desde') or not dem.fecha_valida(coalesce(nullif(p ->> 'hasta', ''), p ->> 'desde')) then
    perform dem.error('Elegí las fechas.');
  end if;
  v_desde := (p ->> 'desde')::date;
  v_hasta := coalesce(nullif(p ->> 'hasta', ''), p ->> 'desde')::date;
  if v_hasta < v_desde then perform dem.error('El último día no puede ser anterior al primero.'); end if;
  if v_desde < v_hoy - 30 or v_hasta > v_hoy + 365 then perform dem.error('Pedí fechas desde hace un mes hasta dentro de un año.'); end if;
  if v_hasta - v_desde > 60 then perform dem.error('Un pedido puede ser de hasta 60 días.'); end if;
  if v_tipo = 'cambio' and v_texto = '' then perform dem.error('Contá qué cambio necesitás.'); end if;
  if length(v_texto) > 280 then perform dem.error('El detalle es demasiado largo.'); end if;
  if (select count(*) from dem.pedidos where persona_id = r.id and estado = 'pendiente') >= 10 then
    perform dem.error('Ya tenés 10 pedidos esperando respuesta.');
  end if;
  insert into dem.pedidos (persona_id, tipo, desde, hasta, texto, creado) values (r.id, v_tipo, v_desde, v_hasta, v_texto, dem.reloj());
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Quien pidió puede cancelar su pedido mientras espera respuesta.
create or replace function public.pedido_cancelar(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r dem.personas := dem.yo();
begin
  update dem.pedidos set estado = 'cancelado', resuelto = dem.reloj(), resuelto_por = r.id
   where id = p_id and persona_id = r.id and estado = 'pendiente';
  if not found then perform dem.error('Ese pedido ya no se puede cancelar.'); end if;
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Supervisión o administración aprueba o no un pedido, con una respuesta si quiere. Al aprobar vacaciones, un franco o una
-- licencia, se carga la ausencia (salvo que ya tenga una en esas fechas). Nadie responde un pedido propio.
create or replace function public.sup_pedido(p_id bigint, p_accion text, p_respuesta text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('supervisor', 'admin');
  x dem.pedidos;
  v_lic integer;
begin
  select * into x from dem.pedidos where id = p_id for update;
  if not found or x.estado <> 'pendiente' then perform dem.error('Ese pedido ya fue respondido.'); end if;
  if p_accion is null or p_accion not in ('aprobar', 'rechazar') then perform dem.error('Elegí qué hacer con el pedido.'); end if;
  if x.persona_id = r.id then perform dem.error('Un pedido tuyo lo responde otra persona de supervisión o administración.'); end if;
  if p_accion = 'aprobar' and x.tipo <> 'cambio' then
    if exists (select 1 from dem.licencias l where l.persona_id = x.persona_id and l.desde <= x.hasta and x.desde <= l.hasta) then
      perform dem.error('Ya tiene una ausencia cargada en esas fechas.');
    end if;
    insert into dem.licencias (persona_id, tipo, desde, hasta) values (x.persona_id, x.tipo, x.desde, x.hasta) returning id into v_lic;
  end if;
  update dem.pedidos set estado = case when p_accion = 'aprobar' then 'aprobado' else 'rechazado' end, resuelto = dem.reloj(), resuelto_por = r.id,
         respuesta = left(btrim(coalesce(p_respuesta, '')), 200), licencia_id = v_lic
   where id = x.id;
  insert into dem.cambios (momento, autor_id, que, datos)
  values (dem.reloj(), r.id, 'pedido', jsonb_build_object('persona', x.persona_id, 'tipo', x.tipo, 'desde', x.desde, 'hasta', x.hasta, 'accion', p_accion));
  perform dem.asegurar(true);
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Lo que se le suma al estado (014): la regla del presentismo que le toca a quien ingresó, sin el monto (solo si tiene
-- categoría y el convenio tiene monto), y los pedidos: los propios de los últimos 90 días o pendientes y, para
-- supervisión y administración, los del equipo pendientes o respondidos en los últimos 30 días.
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
        or (r.rol in ('supervisor', 'admin') and (x.estado = 'pendiente' or x.resuelto >= dem.reloj() - interval '30 days'))))
$$;

revoke all on function public.pedido_nuevo(jsonb) from public, anon;
revoke all on function public.pedido_cancelar(bigint) from public, anon;
revoke all on function public.sup_pedido(bigint, text, text) from public, anon;
grant execute on function public.pedido_nuevo(jsonb) to authenticated;
grant execute on function public.pedido_cancelar(bigint) to authenticated;
grant execute on function public.sup_pedido(bigint, text, text) to authenticated;
