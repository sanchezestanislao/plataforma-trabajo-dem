-- Fotos en las novedades. Quien manda una novedad puede sumarle hasta 3 fotos de lo que pasó. La aplicación las achica
-- en el teléfono antes de mandarlas (JPEG de hasta 1280 px de lado, sin los datos que agrega la cámara, como dónde se
-- sacó) y la base las guarda aparte de la novedad, junto con ella o ninguna. El estado no las trae: la novedad dice en
-- dem.novedades.foto cuántas tiene, y cada foto se pide recién cuando alguien la quiere ver (public.novedad_fotos). Las
-- ven quien mandó la novedad, supervisión y administración: los mismos que ven la novedad.

create table dem.novedad_fotos (
  id bigint generated always as identity primary key,
  novedad_id bigint not null references dem.novedades (id),
  orden smallint not null check (orden between 1 and 3),
  datos bytea not null check (octet_length(datos) between 100 and 700000),
  creada timestamptz not null default now(),
  unique (novedad_id, orden)
);
create index on dem.novedad_fotos (creada);
alter table dem.novedad_fotos enable row level security;

-- La misma novedad de siempre, con sus fotos. La foto llega en base64 y tiene que ser un JPEG: es lo que manda la
-- aplicación. Hasta 30 fotos por persona en un día, para que nadie llene la base por error.
create or replace function public.novedad(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.yo();
  t text := btrim(coalesce(p ->> 'texto', ''));
  v_sede integer := case when (p ->> 'sede') ~ '^[0-9]+$' then (p ->> 'sede')::integer else null end;
  v_fotos jsonb := case when jsonb_typeof(p -> 'fotos') = 'array' then p -> 'fotos' else '[]'::jsonb end;
  v_n integer;
  v_id bigint;
  v_datos bytea;
  v_i integer := 0;
  x jsonb;
begin
  if coalesce(p ->> 'tipo', '') not in ('infra', 'equipo', 'insumos', 'otra') then perform dem.error('Elegí de qué se trata.'); end if;
  if coalesce(p ->> 'crit', '') not in ('baja', 'media', 'alta') then perform dem.error('Elegí la urgencia.'); end if;
  if t = '' then perform dem.error('Contá qué pasó antes de enviar.'); end if;
  v_n := jsonb_array_length(v_fotos);
  if v_n > 3 then perform dem.error('Podés mandar hasta 3 fotos por novedad.'); end if;
  if v_n > 0 and (select count(*) from dem.novedad_fotos f join dem.novedades n on n.id = f.novedad_id
                   where n.persona_id = r.id and f.creada > now() - interval '1 day') + v_n > 30 then
    perform dem.error('Llegaste al límite de fotos por hoy. Mandá la novedad sin foto y contá lo que pasó.');
  end if;
  if v_sede is not null and not exists (select 1 from dem.sedes where id = v_sede) then v_sede := null; end if;
  if v_sede is not null and r.rol = 'colaborador'
     and not exists (select 1 from dem.asignaciones a where a.persona_id = r.id and a.sede_id = v_sede) then
    v_sede := null;
  end if;
  if v_sede is null then
    select a.sede_id into v_sede from dem.asignaciones a where a.persona_id = r.id order by a.activa desc, a.id limit 1;
  end if;
  insert into dem.novedades (persona_id, sede_id, tipo, crit, texto, foto, creada)
  values (r.id, v_sede, p ->> 'tipo', p ->> 'crit', left(t, 400), case when v_n > 0 then v_n::text else '' end, dem.reloj())
  returning id into v_id;
  for x in select * from jsonb_array_elements(v_fotos) loop
    v_i := v_i + 1;
    v_datos := null;
    begin
      v_datos := decode(coalesce(x #>> '{}', ''), 'base64');
    exception when others then
      v_datos := null;
    end;
    if v_datos is null or octet_length(v_datos) < 100 or substring(v_datos from 1 for 3) <> '\xffd8ff'::bytea then
      perform dem.error('No pudimos leer una de las fotos. Sacala de nuevo.');
    end if;
    if octet_length(v_datos) > 700000 then perform dem.error('Una de las fotos es muy pesada. Sacala de nuevo.'); end if;
    insert into dem.novedad_fotos (novedad_id, orden, datos) values (v_id, v_i, v_datos);
  end loop;
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Las fotos de una novedad, en base64 y en orden, para quien la mandó, supervisión y administración.
create or replace function public.novedad_fotos(p_novedad bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.yo();
  n dem.novedades;
begin
  select * into n from dem.novedades where id = p_novedad;
  if n.id is null or (n.persona_id <> r.id and r.rol not in ('supervisor', 'admin')) then
    perform dem.error('No encontramos esa novedad.');
  end if;
  return jsonb_build_object('ok', true, 'fotos', (
    select coalesce(jsonb_agg(translate(encode(f.datos, 'base64'), E'\n', '') order by f.orden), '[]'::jsonb)
      from dem.novedad_fotos f where f.novedad_id = n.id));
end $$;

revoke all on function public.novedad_fotos(bigint) from public, anon;
grant execute on function public.novedad_fotos(bigint) to authenticated;
