-- Quién puede cubrir una falta. Ante un turno de hoy sin entrada (una falta o una ausencia), supervisión le ofrece el
-- turno a una o a varias personas libres (public.reemplazo_ofrecer). A cada una le llega un aviso; la primera que acepta
-- (public.reemplazo_responder) se lo queda: una asignación de un día (dem.asignaciones.reemplaza dice qué turno cubre),
-- por hora, al valor de la hora del turno que cubre (dem.valor_reemplazo), con su turno ya armado. Las otras propuestas
-- se cierran. Supervisión retira una propuesta que espera respuesta o cancela un reemplazo que no empezó
-- (public.reemplazo_retirar). Una propuesta sin respuesta vence a la hora en que empieza el reemplazo.

alter table dem.asignaciones add column reemplaza bigint references dem.jornadas (id) on delete set null;
create index on dem.asignaciones (reemplaza);

create table dem.reemplazos (
  id bigint generated always as identity primary key,
  jornada_id bigint not null references dem.jornadas (id) on delete cascade,   -- el turno que hay que cubrir
  persona_id integer not null references dem.personas (id),                    -- a quién se le ofrece
  ti smallint not null,                                                        -- minutos desde el día de ese turno
  tf smallint not null,
  ofrecido_por integer references dem.personas (id) on delete set null,
  creado timestamptz not null default now(),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aceptado', 'rechazado', 'cubierto', 'retirado', 'cancelado')),
  respondido timestamptz,
  asignacion_id integer references dem.asignaciones (id) on delete set null,
  check (tf > ti and tf - ti <= 1440)
);
create index on dem.reemplazos (jornada_id);
create index on dem.reemplazos (persona_id);
create index on dem.reemplazos (ofrecido_por);
create index on dem.reemplazos (asignacion_id);
create unique index reemplazos_pendiente on dem.reemplazos (jornada_id, persona_id) where estado = 'pendiente';
alter table dem.reemplazos enable row level security;

-- Lo que vale una hora del turno que se cubre: por hora, su valor; fijo, el monto del mes repartido en las horas de su
-- horario en ese mes.
create or replace function dem.valor_reemplazo(a dem.asignaciones, p_f date) returns integer language sql stable set search_path = '' as $$
  select case when a.modalidad = 'hora' then a.valor else greatest(1, coalesce(round(a.valor * 60.0 / nullif((
    select count(*) from generate_series(date_trunc('month', p_f::timestamp), date_trunc('month', p_f::timestamp) + interval '1 month' - interval '1 day', interval '1 day') g
     where extract(isodow from g)::smallint = any (a.dias)) * (a.tf - a.ti), 0)), a.valor))::integer end
$$;

-- Por qué una persona no puede cubrir ese horario: una ausencia ese día, u otro turno que se cruce contando el tiempo de
-- traslado entre sedes (los registrados y, si todavía no se armaron, los que tocan según sus asignaciones). Una ausencia
-- o una inasistencia no la ocupan. Null: libre.
create or replace function dem.ocupada(p_persona integer, p_sede integer, p_f date, p_ti integer, p_tf integer) returns text
language sql stable set search_path = '' as $$
  with c as (select coalesce((p ->> 'traslado')::integer, 30) as tras from dem.config)
  select case
    when exists (select 1 from dem.licencias l where l.persona_id = p_persona and l.desde <= p_f and p_f <= l.hasta)
      then 'Tiene una ausencia cargada ese día.'
    when exists (select 1 from dem.jornadas j, c
                  where j.persona_id = p_persona and j.justif is null and not (j.cerrada and j.entrada is null) and j.f between p_f - 1 and p_f + 1
                    and dem.instante(j.f, j.ti) < dem.instante(p_f, p_tf + case when j.sede_id = p_sede then 0 else c.tras end)
                    and dem.instante(p_f, p_ti) < dem.instante(j.f, greatest(j.tf, coalesce(dem.rel(j.salida, j.f), 0)) + case when j.sede_id = p_sede then 0 else c.tras end))
      or exists (select 1 from dem.asignaciones a, c, generate_series(-1, 1) d
                  where a.persona_id = p_persona and a.activa and extract(isodow from p_f + d)::smallint = any (a.dias)
                    and (a.desde is null or p_f + d >= a.desde) and (a.hasta is null or p_f + d <= a.hasta)
                    and not exists (select 1 from dem.jornadas x where x.asignacion_id = a.id and x.f = p_f + d)
                    and not exists (select 1 from dem.licencias l where l.persona_id = p_persona and l.desde <= p_f + d and p_f + d <= l.hasta)
                    and dem.instante(p_f + d, a.ti) < dem.instante(p_f, p_tf + case when a.sede_id = p_sede then 0 else c.tras end)
                    and dem.instante(p_f, p_ti) < dem.instante(p_f + d, a.tf + case when a.sede_id = p_sede then 0 else c.tras end))
      then 'Tiene otro turno en ese horario.'
  end
$$;

-- Supervisión o administración le ofrece a una persona cubrir un turno de hoy sin entrada, en un horario dentro del turno.
create or replace function public.reemplazo_ofrecer(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('supervisor', 'admin');
  j dem.jornadas;
  c dem.personas;
  s dem.sedes;
  v_ti integer;
  v_tf integer;
  v_ahora integer;
  v_id bigint;
  v_otro text;
begin
  perform dem.asegurar();
  begin
    v_ti := (p ->> 'ti')::integer;
    v_tf := (p ->> 'tf')::integer;
  exception when others then
    perform dem.error('Revisá el horario.');
  end;
  select * into j from dem.jornadas where id = dem.entero(p ->> 'jornada');
  if j.id is null then perform dem.error('No encontramos ese turno.'); end if;
  v_ahora := dem.rel(dem.reloj(), j.f);
  if j.entrada is not null then perform dem.error('Esa persona ya registró la entrada: no hace falta cubrirla.'); end if;
  if (j.cerrada and j.justif is null) or j.f < dem.hoy() - 1 or j.f > dem.hoy() or greatest(j.ti, v_ahora) + 30 > j.tf then
    perform dem.error('Ese turno ya no se puede cubrir.');
  end if;
  select btrim(x.nombre || ' ' || x.apellido) into v_otro
    from dem.reemplazos z join dem.personas x on x.id = z.persona_id where z.jornada_id = j.id and z.estado = 'aceptado';
  if v_otro is not null then perform dem.error('Ese turno ya lo cubre ' || v_otro || '.'); end if;
  if v_ti is null or v_tf is null then perform dem.error('Revisá el horario.'); end if;
  if v_ti < j.ti or v_ti >= j.tf or v_tf > j.tf then perform dem.error('El horario tiene que estar dentro del turno, de ' || dem.hm(j.ti) || ' a ' || dem.hm(j.tf) || '.'); end if;
  if v_tf <= v_ti then perform dem.error('Revisá el horario: la hora de fin va después de la de inicio.'); end if;
  if v_ti < v_ahora then perform dem.error('Elegí una hora de inicio que todavía no pasó.'); end if;
  if v_tf - v_ti < 30 then perform dem.error('El reemplazo tiene que ser de media hora o más.'); end if;
  select * into c from dem.personas where id = dem.entero(p ->> 'persona') and activa;
  if c.id is null then perform dem.error('No encontramos a esa persona.'); end if;
  if c.id = j.persona_id then perform dem.error('Es la persona de ese turno.'); end if;
  if exists (select 1 from dem.reemplazos z where z.jornada_id = j.id and z.persona_id = c.id and z.estado = 'pendiente') then
    perform dem.error('Ya se lo ofreciste: espera su respuesta.');
  end if;
  if dem.ocupada(c.id, j.sede_id, j.f, v_ti, v_tf) is not null then perform dem.error('Esa persona no está libre en ese horario.'); end if;
  select * into s from dem.sedes where id = j.sede_id;
  insert into dem.reemplazos (jornada_id, persona_id, ti, tf, ofrecido_por, creado)
  values (j.id, c.id, v_ti, v_tf, r.id, dem.reloj()) returning id into v_id;
  insert into dem.notificaciones (persona_id, tipo, clave, titulo, cuerpo, url, vence)
  select c.id, 'cobertura', 'reemplazo:' || v_id,
         'Te ofrecen cubrir un turno ' || case when j.f + v_ti / 1440 = dem.hoy() then 'hoy' else 'mañana' end,
         'De ' || dem.hm(v_ti) || ' a ' || dem.hm(v_tf) || ' en ' || s.nombre || '. Abrí la aplicación para aceptarlo o decir que no podés.',
         '#colaborador', dem.instante(j.f, v_ti)
   where exists (select 1 from dem.suscripciones x where x.persona_id = c.id and x.activa);
  perform dem.disparar_avisos();
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- La persona acepta o dice que no puede. La primera que acepta se queda con el turno; las demás propuestas se cierran.
create or replace function public.reemplazo_responder(p_id bigint, p_acepta boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.yo();
  z dem.reemplazos;
  j dem.jornadas;
  a dem.asignaciones;
  s dem.sedes;
  v_f date;
  v_ti integer;
  v_tf integer;
  v_asig integer;
  v_motivo text;
  v_aus text;
begin
  select * into z from dem.reemplazos where id = p_id and persona_id = r.id;
  if z.id is null then perform dem.error('No encontramos esa propuesta.'); end if;
  -- De a una respuesta por turno: si dos aceptan a la vez, la segunda ve que ya está cubierto.
  select * into j from dem.jornadas where id = z.jornada_id for update;
  select * into z from dem.reemplazos where id = p_id;
  if z.estado = 'cubierto' or (z.estado = 'pendiente' and exists (select 1 from dem.reemplazos x where x.jornada_id = z.jornada_id and x.estado = 'aceptado')) then
    perform dem.error('Ya lo cubrió otra persona. Gracias igual.');
  end if;
  if z.estado in ('retirado', 'cancelado') then perform dem.error('Supervisión ya no necesita que lo cubras.'); end if;
  if z.estado <> 'pendiente' then perform dem.error('Ya respondiste esta propuesta.'); end if;
  if dem.reloj() >= dem.instante(j.f, z.ti) then perform dem.error('Esa propuesta ya venció.'); end if;
  select * into s from dem.sedes where id = j.sede_id;
  select btrim(nombre || ' ' || apellido) into v_aus from dem.personas where id = j.persona_id;

  if not p_acepta then
    update dem.reemplazos set estado = 'rechazado', respondido = dem.reloj() where id = z.id;
    insert into dem.notificaciones (persona_id, tipo, clave, titulo, cuerpo, url, vence)
    select z.ofrecido_por, 'cobertura', 'reemplazo-no:' || z.id, btrim(r.nombre || ' ' || r.apellido) || ' no puede cubrir',
           'El turno de ' || dem.hm(z.ti) || ' a ' || dem.hm(z.tf) || ' en ' || s.nombre || '. Ofrecéselo a otra persona.', '#supervisor', dem.instante(j.f, z.tf)
     where z.ofrecido_por is not null and exists (select 1 from dem.suscripciones x where x.persona_id = z.ofrecido_por and x.activa);
    perform dem.disparar_avisos();
    return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
  end if;

  v_motivo := dem.ocupada(r.id, j.sede_id, j.f, z.ti, z.tf);
  if v_motivo is not null then
    perform dem.error(case when v_motivo like 'Tiene una ausencia%' then 'Tenés una ausencia cargada ese día.' else 'Ya tenés otro turno en ese horario.' end);
  end if;
  select * into a from dem.asignaciones where id = j.asignacion_id;
  -- El reemplazo va en el día en que empieza: si arranca pasada la medianoche, al día siguiente.
  v_f := j.f + z.ti / 1440;
  v_ti := z.ti - 1440 * (z.ti / 1440);
  v_tf := z.tf - 1440 * (z.ti / 1440);
  insert into dem.asignaciones (persona_id, sede_id, dias, ti, tf, modalidad, valor, activa, desde, hasta, creada, modificada, reemplaza)
  values (r.id, j.sede_id, array[extract(isodow from v_f)::smallint], v_ti, v_tf, 'hora', dem.valor_reemplazo(a, j.f), true, v_f, v_f,
          dem.reloj(), dem.reloj(), j.id)
  returning id into v_asig;
  -- Su turno queda armado si es de hoy; si arranca mañana, lo arma el proceso de cada día, como todos.
  if v_f <= dem.hoy() then
    insert into dem.jornadas (asignacion_id, persona_id, sede_id, f, ti, tf) values (v_asig, r.id, j.sede_id, v_f, v_ti, v_tf)
    on conflict (asignacion_id, f) do nothing;
  end if;
  update dem.reemplazos set estado = 'aceptado', respondido = dem.reloj(), asignacion_id = v_asig where id = z.id;
  update dem.reemplazos set estado = 'cubierto', respondido = dem.reloj() where jornada_id = z.jornada_id and estado = 'pendiente' and id <> z.id;
  insert into dem.cambios (momento, autor_id, que, datos)
  values (dem.reloj(), r.id, 'reemplazo', jsonb_build_object('persona', r.id, 'ausente', j.persona_id, 'sede', j.sede_id, 'f', v_f, 'ti', v_ti, 'tf', v_tf,
    'por', z.ofrecido_por, 'jornada', j.id, 'asignacion', v_asig));
  insert into dem.notificaciones (persona_id, tipo, clave, titulo, cuerpo, url, vence)
  select z.ofrecido_por, 'cobertura', 'reemplazo-si:' || z.id, btrim(r.nombre || ' ' || r.apellido) || ' cubre a ' || v_aus,
         'De ' || dem.hm(z.ti) || ' a ' || dem.hm(z.tf) || ' en ' || s.nombre || '.', '#supervisor', dem.instante(j.f, z.tf)
   where z.ofrecido_por is not null and exists (select 1 from dem.suscripciones x where x.persona_id = z.ofrecido_por and x.activa);
  perform dem.disparar_avisos();
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Supervisión retira una propuesta que espera respuesta, o cancela un reemplazo aceptado que todavía no empezó: su
-- asignación de un día queda inactiva y el proceso del día se lleva su turno.
create or replace function public.reemplazo_retirar(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('supervisor', 'admin');
  z dem.reemplazos;
  j dem.jornadas;
  t dem.jornadas;
  s dem.sedes;
begin
  select * into z from dem.reemplazos where id = p_id;
  if z.id is null then perform dem.error('No encontramos esa propuesta.'); end if;
  if z.estado = 'pendiente' then
    update dem.reemplazos set estado = 'retirado', respondido = dem.reloj() where id = z.id;
    return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
  end if;
  if z.estado <> 'aceptado' then perform dem.error('Esa propuesta ya no está esperando respuesta.'); end if;
  select * into j from dem.jornadas where id = z.jornada_id;
  select * into t from dem.jornadas where asignacion_id = z.asignacion_id order by f limit 1;
  if t.id is not null and (t.entrada is not null or t.cerrada) then perform dem.error('El reemplazo ya empezó: no se puede cancelar.'); end if;
  update dem.asignaciones set activa = false, modificada = dem.reloj() where id = z.asignacion_id;
  update dem.reemplazos set estado = 'cancelado', respondido = dem.reloj() where id = z.id;
  perform dem.asegurar(true);
  select * into s from dem.sedes where id = j.sede_id;
  insert into dem.cambios (momento, autor_id, que, datos)
  values (dem.reloj(), r.id, 'reemplazo_cancelado', jsonb_build_object('persona', z.persona_id, 'ausente', j.persona_id, 'sede', j.sede_id,
    'f', j.f + z.ti / 1440, 'ti', z.ti - 1440 * (z.ti / 1440), 'tf', z.tf - 1440 * (z.ti / 1440), 'jornada', j.id, 'asignacion', z.asignacion_id));
  insert into dem.notificaciones (persona_id, tipo, clave, titulo, cuerpo, url, vence)
  select z.persona_id, 'cobertura', 'reemplazo-cancelado:' || z.id, 'Ya no hace falta que cubras el turno',
         'El de ' || dem.hm(z.ti) || ' a ' || dem.hm(z.tf) || ' en ' || s.nombre || '. Gracias igual.', '#colaborador', dem.instante(j.f, z.ti)
   where exists (select 1 from dem.suscripciones x where x.persona_id = z.persona_id and x.activa);
  perform dem.disparar_avisos();
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Lo que suma al estado: las propuestas (a supervisión y administración, las de los turnos de ayer y hoy; a cada persona,
-- las suyas), qué asignaciones son reemplazos de un día (todas: así la pantalla no las confunde con las de siempre) y,
-- para medir distancias, dónde queda cada sede.
create or replace function dem.estado_reemplazos(r dem.personas) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'reemplazos', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', z.id::text, 'j', z.jornada_id::text, 'c', z.persona_id::text, 'f', j.f, 'ti', z.ti, 'tf', z.tf, 'sede', j.sede_id::text,
        'sedeNombre', s.nombre, 'por', z.ofrecido_por::text, 'porNombre', btrim(q.nombre || ' ' || q.apellido),
        'estado', case when z.estado = 'pendiente' and dem.reloj() >= dem.instante(j.f, z.ti) then 'vencido' else z.estado end,
        'a', z.asignacion_id::text)) order by z.creado, z.id), '[]'::jsonb)
      from dem.reemplazos z join dem.jornadas j on j.id = z.jornada_id join dem.sedes s on s.id = j.sede_id
      left join dem.personas q on q.id = z.ofrecido_por
     where j.f >= dem.hoy() - 1 and (r.rol in ('supervisor', 'admin') or z.persona_id = r.id)),
    'asigsReemplazo', (select coalesce(jsonb_object_agg(a.id::text, a.reemplaza::text), '{}'::jsonb)
      from dem.asignaciones a
     where a.reemplaza is not null and (r.rol in ('supervisor', 'admin') or a.persona_id = r.id)),
    'sedesGeo', case when r.rol in ('supervisor', 'admin') then (
      select coalesce(jsonb_object_agg(s.id::text, jsonb_build_array(s.lat, s.lon)), '{}'::jsonb) from dem.sedes s where s.lat is not null)
      else '{}'::jsonb end)
$$;

create or replace function dem.estado_mas(r dem.personas) returns jsonb language sql stable set search_path = '' as $$
  select dem.estado_pedidos_comunicados(r) || dem.estado_avisos(r) || dem.estado_diferidas(r) || dem.estado_legajos(r) || dem.estado_reemplazos(r)
$$;

revoke all on function public.reemplazo_ofrecer(jsonb) from public, anon;
revoke all on function public.reemplazo_responder(bigint, boolean) from public, anon;
revoke all on function public.reemplazo_retirar(bigint) from public, anon;
grant execute on function public.reemplazo_ofrecer(jsonb) to authenticated;
grant execute on function public.reemplazo_responder(bigint, boolean) to authenticated;
grant execute on function public.reemplazo_retirar(bigint) to authenticated;
