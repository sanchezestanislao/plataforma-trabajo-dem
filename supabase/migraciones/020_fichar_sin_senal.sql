-- Fichar sin señal. Si al fichar no hay conexión, el teléfono guarda la marca con la hora y la manda sola cuando vuelve
-- la señal (public.fichar_diferido). La hora es la que tenía el teléfono al fichar, corregida por lo que adelantaba o
-- atrasaba su reloj cuando la mandó. Se comprueba como una marca en el momento:
--   pantalla   el código tiene que ser el que mostraba la pantalla a esa hora (hasta un minuto y medio de diferencia)
--   impreso    el código del QR pegado en la sede
--   ubicación  la ubicación que tenía el teléfono al fichar
-- Lo que no se puede comprobar no se pierde: queda en «Fichajes para revisar» con su motivo (código que no era el de esa
-- hora, reloj del teléfono corrido más de 2 minutos), igual que un fichaje lejos de la sede o desde otro teléfono.
-- Si mientras tanto el turno se cerró como inasistencia, la entrada lo vuelve a abrir; si se cerró solo por falta de
-- salida, la salida lo completa. Si la marca ya estaba (supervisión cargó las horas o la persona la mandó dos veces),
-- no se repite.

alter table dem.marcas
  add column diferida boolean not null default false,
  add column uid uuid unique,
  add column codigo_ok boolean,
  add column desfase_s integer;

-- El teléfono con el que se ficha, como en public.fichar: el suyo, otro de ella o uno que usa otra persona.
create or replace function dem.telefono_de(r dem.personas, p_dispositivo text, p_equipo text, p_ahora timestamptz,
  out disp_id integer, out tel text, out comparte integer)
language plpgsql set search_path = '' as $$
declare
  v_huella text;
  v_disp dem.dispositivos;
begin
  tel := 'sin_dato';
  if p_dispositivo is null or length(p_dispositivo) not between 16 and 80 then return; end if;
  v_huella := dem.huella(p_dispositivo);
  select * into v_disp from dem.dispositivos where persona_id = r.id and huella = v_huella;
  if found then
    if v_disp.estado = 'bloqueado' then perform dem.error('Este teléfono no está habilitado para fichar. Hablá con tu supervisor.'); end if;
    update dem.dispositivos set visto = greatest(visto, p_ahora) where id = v_disp.id;
    tel := case when v_disp.estado = 'registrado' then 'registrado' else 'otro' end;
  elsif exists (select 1 from dem.dispositivos where persona_id = r.id) then
    insert into dem.dispositivos (persona_id, huella, nombre, estado, alta, visto)
    values (r.id, v_huella, left(coalesce(p_equipo, ''), 80), 'otro', p_ahora, p_ahora) returning * into v_disp;
    tel := 'otro';
  else
    insert into dem.dispositivos (persona_id, huella, nombre, estado, alta, visto)
    values (r.id, v_huella, left(coalesce(p_equipo, ''), 80), 'registrado', p_ahora, p_ahora) returning * into v_disp;
    tel := 'nuevo';
  end if;
  disp_id := v_disp.id;
  select d.persona_id into comparte from dem.dispositivos d
   where d.huella = v_huella and d.persona_id <> r.id and d.visto > p_ahora - interval '30 days'
   order by d.visto desc limit 1;
  if comparte is not null then tel := 'compartido'; end if;
end $$;

-- Una marca guardada sin señal. p: uid (lo arma el teléfono, para no repetirla), jornada (o asig y f, si el teléfono no
-- conocía el turno), tipo, codigo, via, lat, lon, precision, dispositivo, equipo, datos (los de la salida, como en
-- fichar), momento (milisegundos del reloj del teléfono al fichar) y enviado (los del reloj del teléfono al mandarla).
create or replace function public.fichar_diferido(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.yo();
  j dem.jornadas;
  s dem.sedes;
  v_ahora timestamptz := dem.reloj();
  v_uid uuid;
  v_tipo text := p ->> 'tipo';
  v_cod text := regexp_replace(coalesce(p ->> 'codigo', ''), '[^0-9A-Za-z]', '', 'g');
  v_desfase double precision;
  v_momento timestamptz;
  v_lat double precision;
  v_lon double precision;
  v_prec double precision;
  v_via text;
  v_ok boolean;
  v_dist double precision;
  v_geo text;
  v_t record;
  v_paso bigint;
  v_decl jsonb;
  v_conf boolean := false;
  v_hora integer;
  v_revisar boolean;
  i integer;
begin
  v_uid := case when (p ->> 'uid') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (p ->> 'uid')::uuid end;
  if v_uid is null or v_tipo is null or v_tipo not in ('entrada', 'salida')
     or coalesce(p ->> 'momento', '') !~ '^[0-9]{10,15}$' or coalesce(p ->> 'enviado', '') !~ '^[0-9]{10,15}$' then
    perform dem.error('No se entendió el pedido.');
  end if;
  if exists (select 1 from dem.marcas where uid = v_uid) then
    return jsonb_build_object('ok', true, 'repetida', true, 'estado', dem.estado_de(r));
  end if;

  -- La hora: la del teléfono al fichar, corregida por lo que estaba corrido su reloj al mandarla.
  v_desfase := (p ->> 'enviado')::bigint / 1000.0 - extract(epoch from v_ahora);
  v_momento := to_timestamp((p ->> 'momento')::bigint / 1000.0 - v_desfase);
  if v_momento > v_ahora + interval '1 minute' then perform dem.error('La hora de ese fichaje es posterior a ahora.'); end if;
  if v_momento < v_ahora - interval '3 days' then
    perform dem.error('Ese fichaje quedó guardado en el teléfono hace más de tres días. Pedile a tu supervisor que cargue las horas.');
  end if;

  perform dem.asegurar(true);
  if (p ->> 'jornada') ~ '^[0-9]{1,18}$' then
    select * into j from dem.jornadas where id = (p ->> 'jornada')::bigint for update;
  elsif (p ->> 'asig') ~ '^[0-9]{1,9}$' and (p ->> 'f') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    select * into j from dem.jornadas
     where asignacion_id = (p ->> 'asig')::integer and f = (p ->> 'f')::date and persona_id = r.id for update;
  end if;
  if j.id is null or j.persona_id <> r.id then perform dem.error('No encontramos ese turno.'); end if;
  if j.justif is not null then perform dem.error('Ese turno figura justificado: no hace falta fichar.'); end if;
  select * into s from dem.sedes where id = j.sede_id;

  -- Si la marca ya está, por otro lado, no se repite.
  if v_tipo = 'entrada' and j.entrada is not null then
    return jsonb_build_object('ok', true, 'yaEstaba', true, 'estado', dem.estado_de(r));
  end if;
  if v_tipo = 'salida' then
    if j.entrada is null then perform dem.error('Primero tiene que estar registrada la entrada.'); end if;
    if j.salida is not null or j.decl is not null or j.rev is not null or j.metodo_out = 'declarada' then
      return jsonb_build_object('ok', true, 'yaEstaba', true, 'estado', dem.estado_de(r));
    end if;
  end if;
  if v_tipo = 'entrada' and v_momento not between dem.instante(j.f, j.ti - 180) and dem.instante(j.f, j.tf) then
    perform dem.error('Ese fichaje de entrada no corresponde al horario del turno.');
  end if;
  if v_tipo = 'salida' and (v_momento <= j.entrada or v_momento > dem.instante(j.f, j.tf + 360)) then
    perform dem.error('Ese fichaje de salida no corresponde al horario del turno.');
  end if;

  v_lat := case when (p ->> 'lat') ~ '^-?[0-9]+(\.[0-9]+)?$' then (p ->> 'lat')::double precision end;
  v_lon := case when (p ->> 'lon') ~ '^-?[0-9]+(\.[0-9]+)?$' then (p ->> 'lon')::double precision end;
  v_prec := case when (p ->> 'precision') ~ '^[0-9]+(\.[0-9]+)?$' then (p ->> 'precision')::double precision end;
  if v_lat is null or v_lon is null or v_lat not between -90 and 90 or v_lon not between -180 and 180 then
    v_lat := null; v_lon := null;
  end if;

  if s.verificacion = 'pantalla' then
    v_via := case when p ->> 'via' = 'qr' then 'qr' else 'codigo' end;
    v_paso := floor(extract(epoch from v_momento) / 30)::bigint;
    v_ok := false;
    for i in -3..3 loop
      if v_cod <> '' and dem.totp(s.secreto, v_paso + i) = v_cod then v_ok := true; end if;
    end loop;
  elsif s.verificacion = 'impreso' then
    v_via := 'impreso';
    v_ok := v_cod <> '' and lower(v_cod) = s.codigo_fijo;
  else
    v_via := 'ubicacion';
    v_ok := null;
    if v_lat is null then
      perform dem.error('Para fichar en esta sede hace falta la ubicación, y ese fichaje se guardó sin ella. Pedile a tu supervisor que cargue las horas.');
    end if;
  end if;

  if s.lat is null then
    v_geo := 'sin_sede';
  elsif v_lat is null then
    v_geo := 'sin_dato';
  else
    v_dist := dem.distancia(s.lat, s.lon, v_lat, v_lon);
    v_geo := case
      when v_dist <= s.radio_m + least(coalesce(v_prec, 0), 100) then 'ok'
      when v_dist - coalesce(v_prec, 0) > s.radio_m then 'lejos'
      else 'imprecisa' end;
  end if;

  select * into v_t from dem.telefono_de(r, p ->> 'dispositivo', p ->> 'equipo', v_ahora);

  if v_tipo = 'entrada' then
    -- Si el turno se había cerrado como inasistencia, vuelve a abrirse con la entrada.
    update dem.jornadas set entrada = v_momento, metodo_in = v_via, cerrada = false, metodo_out = null where id = j.id;
  else
    if jsonb_typeof(p -> 'datos') = 'object' then
      v_conf := coalesce((p -> 'datos' ->> 'conf')::boolean, false);
      if jsonb_typeof(p -> 'datos' -> 'decl') = 'object' then
        if coalesce(p -> 'datos' -> 'decl' ->> 'tipo', '') not in ('extra', 'olvido', 'otras') then perform dem.error('Elegí qué pasó con tus horas.'); end if;
        v_hora := case when (p -> 'datos' -> 'decl' ->> 'hora') ~ '^[0-9]{1,4}$' then (p -> 'datos' -> 'decl' ->> 'hora')::integer end;
        if p -> 'datos' -> 'decl' ->> 'tipo' = 'olvido' then
          if v_hora is null or v_hora <= dem.rel(j.entrada, j.f) or v_hora > dem.rel(v_momento, j.f) then
            perform dem.error('La hora tiene que estar entre tu entrada y la salida.');
          end if;
        else
          v_hora := null;
        end if;
        v_decl := jsonb_build_object('tipo', p -> 'datos' -> 'decl' ->> 'tipo', 'hora', v_hora, 'texto', left(coalesce(p -> 'datos' -> 'decl' ->> 'texto', ''), 200));
        v_conf := false;
      end if;
    end if;
    update dem.jornadas set salida = v_momento, metodo_out = v_via, cerrada = true, conf = v_conf, decl = v_decl where id = j.id;
  end if;

  insert into dem.marcas (jornada_id, persona_id, tipo, momento, via, lat, lon, precision_m, distancia_m, geo,
                          dispositivo_id, dispositivo, comparte_con, autor_id, diferida, uid, codigo_ok, desfase_s)
  values (j.id, r.id, v_tipo, v_momento, v_via, v_lat, v_lon, v_prec, v_dist, v_geo,
          v_t.disp_id, v_t.tel, v_t.comparte, r.id, true, v_uid, v_ok, round(v_desfase)::integer);
  v_revisar := v_ok is false or abs(v_desfase) > 120 or v_geo = 'lejos' or v_t.tel in ('otro', 'compartido');

  return jsonb_build_object('ok', true, 'tipo', v_tipo, 'jornada', j.id::text, 'hora', dem.rel(v_momento, j.f),
    'revisar', v_revisar, 'estado', dem.estado_de(r));
end $$;

-- Para supervisión y administración: las marcas guardadas sin señal que hay que revisar, con lo que no se pudo comprobar.
-- La pantalla las suma a «Fichajes para revisar» (las que ya estaban ahí por otro motivo, también se completan).
create or replace function dem.estado_diferidas(r dem.personas) returns jsonb language sql stable set search_path = '' as $$
  select case when r.rol not in ('supervisor', 'admin') then '{}'::jsonb else jsonb_build_object('diferidas', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id::text, 'j', m.jornada_id::text, 'c', m.persona_id::text, 'sede', j.sede_id::text, 'tipo', m.tipo,
      'f', (m.momento at time zone dem.zona())::date,
      'm', dem.rel(m.momento, (m.momento at time zone dem.zona())::date),
      'geo', m.geo, 'dist', round(m.distancia_m), 'tel', m.dispositivo, 'con', m.comparte_con::text,
      'dif', true, 'cod', m.codigo_ok, 'reloj', m.desfase_s) order by m.id desc), '[]'::jsonb)
      from dem.marcas m join dem.jornadas j on j.id = m.jornada_id
     where m.diferida and not m.revisada and not m.anulada and m.momento >= dem.reloj() - interval '21 days'
       and (m.codigo_ok is false or abs(coalesce(m.desfase_s, 0)) > 120 or m.geo = 'lejos' or m.dispositivo in ('otro', 'compartido')))) end
$$;

create or replace function dem.estado_mas(r dem.personas) returns jsonb language sql stable set search_path = '' as $$
  select dem.estado_pedidos_comunicados(r) || dem.estado_avisos(r) || dem.estado_diferidas(r)
$$;

revoke all on function public.fichar_diferido(jsonb) from public, anon;
grant execute on function public.fichar_diferido(jsonb) to authenticated;
