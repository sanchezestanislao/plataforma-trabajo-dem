-- Avisos al teléfono (Web Push). Cada persona los activa en Configuración, en cada teléfono o computadora que use. Cada
-- minuto la base prepara lo que hay que avisar (dem.preparar_notificaciones) y, si hay algo, llama a la función avisos
-- (supabase/functions/avisos), que cifra cada aviso y lo manda al servicio de avisos del navegador. Las claves con las que
-- el servidor firma los avisos (VAPID) las genera esa función la primera vez y quedan en Vault, igual que la llave con la
-- que la base la llama: ninguna sale del servidor.
--   recordatorio   a quien tiene el turno, media hora antes
--   sin_entrada    a quien tiene el turno, si 10 minutos después de la hora no registró la entrada
--   ausencia       en ese mismo momento, a supervisión (a administración si no hay nadie en supervisión)
--   pantalla       a administración, si la pantalla de una sede no se conecta (una vez por día y pantalla)
--   sistema        a administración, si el proceso que arma los turnos de cada día dejó de correr (una vez por día)
--   prueba         el que pide cada persona desde Configuración
-- Solo se prepara un aviso para quien tiene un equipo con los avisos activados.

create extension if not exists pg_net with schema extensions;

alter table dem.config add column vapid text, add column avisos_url text;
update dem.config set avisos_url = 'https://zaiqjrxohqbxrsqynjjr.supabase.co/functions/v1/avisos' where id;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'avisos_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'avisos_token', 'Llave con la que la base llama a la función avisos');
  end if;
end $$;

-- Cada teléfono o computadora con los avisos activados. Un mismo navegador es de quien ingresó último.
create table dem.suscripciones (
  id bigint generated always as identity primary key,
  persona_id integer not null references dem.personas (id),
  endpoint text not null unique check (length(endpoint) <= 1000),
  p256dh text not null,
  auth text not null,
  equipo text not null default '' check (length(equipo) <= 120),
  alta timestamptz not null default now(),
  usada timestamptz,
  fallos integer not null default 0,
  activa boolean not null default true
);
create index on dem.suscripciones (persona_id) where activa;

create table dem.notificaciones (
  id bigint generated always as identity primary key,
  persona_id integer not null references dem.personas (id),
  tipo text not null check (tipo in ('recordatorio', 'sin_entrada', 'ausencia', 'pantalla', 'sistema', 'prueba')),
  clave text not null unique,                 -- el mismo aviso no se prepara dos veces
  titulo text not null,
  cuerpo text not null,
  url text not null default '',
  creado timestamptz not null default now(),
  vence timestamptz not null,                 -- después de esto ya no sirve mandarlo
  estado text not null default 'pendiente' check (estado in ('pendiente', 'enviando', 'enviado', 'sin_destino', 'vencido', 'error')),
  intentos integer not null default 0,
  tomado timestamptz,
  enviado timestamptz,
  detalle text not null default ''
);
create index on dem.notificaciones (estado) where estado in ('pendiente', 'enviando');
create index on dem.notificaciones (persona_id);

alter table dem.suscripciones enable row level security;
alter table dem.notificaciones enable row level security;

-- Solo los servicios de avisos de los navegadores (Chrome y Android, Firefox, Safari y Edge).
create or replace function dem.servicio_avisos(p text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(length(p) <= 1000 and p ~ '^https://(fcm\.googleapis\.com|(updates\.)?push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/', false)
$$;

-- «hace 45 min», «hace 3 h», «hace más de un día»
create or replace function dem.hace(p interval) returns text language sql immutable set search_path = '' as $$
  select case when p >= interval '1 day' then 'hace más de un día'
              when p >= interval '1 hour' then 'hace ' || floor(extract(epoch from p) / 3600)::integer || ' h'
              else 'hace ' || floor(extract(epoch from p) / 60)::integer || ' min' end
$$;

-- La persona activa los avisos en este equipo (la suscripción que da el navegador). Hasta 5 equipos por persona: si
-- activa uno más, el más viejo deja de recibir.
create or replace function public.notif_suscribir(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.yo();
  v_endpoint text := btrim(coalesce(p ->> 'endpoint', ''));
  v_p256dh text := btrim(coalesce(p ->> 'p256dh', ''));
  v_auth text := btrim(coalesce(p ->> 'auth', ''));
begin
  if not dem.servicio_avisos(v_endpoint) then perform dem.error('Este navegador no tiene un servicio de avisos conocido.'); end if;
  if v_p256dh !~ '^[A-Za-z0-9_-]{86,88}$' or v_auth !~ '^[A-Za-z0-9_-]{21,24}$' then perform dem.error('No se pudieron activar los avisos. Probá de nuevo.'); end if;
  insert into dem.suscripciones (persona_id, endpoint, p256dh, auth, equipo)
  values (r.id, v_endpoint, v_p256dh, v_auth, left(btrim(coalesce(p ->> 'equipo', '')), 120))
  on conflict (endpoint) do update
    set persona_id = excluded.persona_id, p256dh = excluded.p256dh, auth = excluded.auth, equipo = excluded.equipo,
        alta = now(), fallos = 0, activa = true;
  update dem.suscripciones set activa = false
   where id in (select id from dem.suscripciones where persona_id = r.id and activa order by alta desc, id desc offset 5);
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Deja de mandar avisos a este equipo (al desactivarlos o al salir de la aplicación).
create or replace function public.notif_quitar(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r dem.personas := dem.yo(true);
begin
  update dem.suscripciones set activa = false where endpoint = btrim(coalesce(p ->> 'endpoint', '')) and persona_id = r.id and activa;
  return jsonb_build_object('ok', true);
end $$;

-- Un aviso de prueba a los equipos de quien lo pide, al momento.
create or replace function public.notif_probar() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r dem.personas := dem.yo();
begin
  if not exists (select 1 from dem.suscripciones where persona_id = r.id and activa) then perform dem.error('Primero activá los avisos en este equipo.'); end if;
  insert into dem.notificaciones (persona_id, tipo, clave, titulo, cuerpo, url, vence)
  values (r.id, 'prueba', 'prueba:' || r.id || ':' || floor(extract(epoch from clock_timestamp()) * 1000)::bigint,
          'Aviso de prueba', 'Así te van a llegar los avisos de la Plataforma de trabajo.', '#configuracion', now() + interval '10 minutes');
  perform dem.disparar_avisos();
  return jsonb_build_object('ok', true);
end $$;

-- Lo que hay que avisar ahora. Corre cada minuto; cada aviso tiene su clave, así que repetirlo no duplica nada.
create or replace function dem.preparar_notificaciones() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_ahora timestamptz := dem.reloj();
  v_hoy date := dem.hoy();
  v_n integer := 0;
  v_k integer;
  v_c dem.config;
begin
  -- Media hora antes del turno.
  insert into dem.notificaciones (persona_id, tipo, clave, titulo, cuerpo, url, vence)
  select j.persona_id, 'recordatorio', 'recordatorio:' || j.id, 'Tu turno empieza a las ' || dem.hm(j.ti),
         'En ' || s.nombre || '. Acordate de fichar la entrada al llegar.', '#colaborador', dem.instante(j.f, j.ti)
    from dem.jornadas j join dem.sedes s on s.id = j.sede_id
   where j.f between v_hoy - 1 and v_hoy and j.entrada is null and not j.cerrada and j.justif is null
     and dem.instante(j.f, j.ti) > v_ahora + interval '20 minutes' and dem.instante(j.f, j.ti) <= v_ahora + interval '30 minutes'
     and exists (select 1 from dem.suscripciones x where x.persona_id = j.persona_id and x.activa)
  on conflict (clave) do nothing;
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  -- Diez minutos después de la hora, sin entrada: a la persona.
  insert into dem.notificaciones (persona_id, tipo, clave, titulo, cuerpo, url, vence)
  select j.persona_id, 'sin_entrada', 'sin_entrada:' || j.id, 'Tu turno empezó a las ' || dem.hm(j.ti),
         'Todavía no registraste la entrada en ' || s.nombre || '. Si ya llegaste, fichá ahora; si no vas a poder ir, avisale a supervisión.',
         '#colaborador', dem.instante(j.f, j.tf)
    from dem.jornadas j join dem.sedes s on s.id = j.sede_id
   where j.f between v_hoy - 1 and v_hoy and j.entrada is null and not j.cerrada and j.justif is null
     and dem.instante(j.f, j.ti) <= v_ahora - interval '10 minutes' and dem.instante(j.f, j.ti) > v_ahora - interval '40 minutes'
     and exists (select 1 from dem.suscripciones x where x.persona_id = j.persona_id and x.activa)
  on conflict (clave) do nothing;
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  -- En ese mismo momento, a supervisión; si no hay nadie en supervisión, a administración.
  insert into dem.notificaciones (persona_id, tipo, clave, titulo, cuerpo, url, vence)
  select q.id, 'ausencia', 'ausencia:' || j.id || ':' || q.id, btrim(p.nombre || ' ' || p.apellido) || ' no registró la entrada',
         'Turno de ' || dem.hm(j.ti) || ' a ' || dem.hm(j.tf) || ' en ' || s.nombre || '. Empezó hace ' || floor(extract(epoch from (v_ahora - dem.instante(j.f, j.ti))) / 60)::integer || ' min.',
         '#supervisor', dem.instante(j.f, j.tf)
    from dem.jornadas j join dem.personas p on p.id = j.persona_id join dem.sedes s on s.id = j.sede_id
    join dem.personas q on q.activa and q.id <> j.persona_id
     and q.rol = case when exists (select 1 from dem.personas z where z.rol = 'supervisor' and z.activa) then 'supervisor' else 'admin' end
   where j.f between v_hoy - 1 and v_hoy and j.entrada is null and not j.cerrada and j.justif is null
     and dem.instante(j.f, j.ti) <= v_ahora - interval '10 minutes' and dem.instante(j.f, j.ti) > v_ahora - interval '40 minutes'
     and exists (select 1 from dem.suscripciones x where x.persona_id = q.id and x.activa)
  on conflict (clave) do nothing;
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  -- Una pantalla que no se conecta, como el aviso de arriba de todo en Administración (pantallasSinSenal).
  insert into dem.notificaciones (persona_id, tipo, clave, titulo, cuerpo, url, vence)
  select a.id, 'pantalla', 'pantalla:' || t.id || ':' || v_hoy || ':' || a.id, 'La pantalla de ' || s.nombre || ' no se conecta',
         '«' || coalesce(nullif(t.nombre, ''), 'Sin nombre') || '» no se conecta ' || dem.hace(v_ahora - t.vista) || '. Revisá que esté prendida, enchufada y con internet.',
         '#administracion', v_ahora + interval '12 hours'
    from dem.pantallas t join dem.sedes s on s.id = t.sede_id
    join dem.personas a on a.rol = 'admin' and a.activa
   where not t.revocada and s.activa and s.verificacion = 'pantalla' and t.vista is not null
     and (t.vista < v_ahora - interval '1 day'
          or (t.vista < v_ahora - interval '30 minutes'
              and exists (select 1 from dem.jornadas j where j.sede_id = s.id and j.f = v_hoy and j.justif is null
                            and v_ahora between dem.instante(j.f, j.ti - 60) and dem.instante(j.f, j.tf))))
     and exists (select 1 from dem.suscripciones x where x.persona_id = a.id and x.activa)
  on conflict (clave) do nothing;
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  -- El proceso que arma los turnos de cada día (cron dem-asegurar) dejó de correr o falla.
  select * into v_c from dem.config;
  if v_c.asegurado is null or v_c.asegurado < v_ahora - interval '30 minutes'
     or exists (select 1 from cron.job_run_details d join cron.job c on c.jobid = d.jobid
                 where c.jobname = 'dem-asegurar' and d.status = 'failed' and d.start_time > v_ahora - interval '1 hour') then
    insert into dem.notificaciones (persona_id, tipo, clave, titulo, cuerpo, url, vence)
    select a.id, 'sistema', 'sistema:' || v_hoy || ':' || a.id, 'Los turnos del día no se están armando',
           'El proceso automático que arma los turnos no corre bien' || coalesce(' desde ' || dem.hace(v_ahora - v_c.asegurado), '') ||
           '. Sin él nadie puede fichar. Avisale a quien mantiene la plataforma.', '#administracion', v_ahora + interval '12 hours'
      from dem.personas a
     where a.rol = 'admin' and a.activa and exists (select 1 from dem.suscripciones x where x.persona_id = a.id and x.activa)
    on conflict (clave) do nothing;
    get diagnostics v_k = row_count; v_n := v_n + v_k;
  end if;
  return v_n;
end $$;

-- Si hay avisos esperando, llama a la función avisos con la llave de Vault. El pedido sale al terminar la transacción.
create or replace function dem.disparar_avisos() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text := (select avisos_url from dem.config);
  v_llave text := (select decrypted_secret from vault.decrypted_secrets where name = 'avisos_token');
begin
  if v_url is null or v_llave is null then return; end if;
  if not exists (select 1 from dem.notificaciones where estado = 'pendiente' and vence > now()) then return; end if;
  perform net.http_post(url := v_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-avisos', v_llave), timeout_milliseconds := 30000);
end $$;

-- Para la función avisos: toma hasta p_n avisos pendientes con los equipos activos de cada persona. Un aviso que quedó
-- tomado más de 5 minutos (la función se cortó) vuelve a esperar; uno vencido ya no se manda.
create or replace function dem.notif_tomar(p_n integer) returns jsonb
language plpgsql set search_path = '' as $$
declare o jsonb;
begin
  update dem.notificaciones set estado = 'pendiente' where estado = 'enviando' and tomado < now() - interval '5 minutes';
  update dem.notificaciones set estado = 'vencido' where estado = 'pendiente' and vence <= now();
  with t as (
    select n.id from dem.notificaciones n where n.estado = 'pendiente' order by n.id limit p_n for update skip locked
  ), u as (
    update dem.notificaciones n set estado = 'enviando', tomado = now(), intentos = n.intentos + 1 from t where n.id = t.id returning n.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'clave', u.clave, 'titulo', u.titulo, 'cuerpo', u.cuerpo, 'url', u.url, 'vence', u.vence,
      'urgente', u.tipo in ('recordatorio', 'sin_entrada', 'ausencia'),
      'subs', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth) order by s.id), '[]'::jsonb)
                 from dem.suscripciones s where s.persona_id = u.persona_id and s.activa)) order by u.id), '[]'::jsonb)
    into o from u;
  return o;
end $$;

-- Para la función avisos: lo que contestó el servicio de cada equipo. 2xx: enviado; 404 o 410: ese equipo ya no recibe;
-- otro error: se reintenta hasta tres veces, y un equipo que falla cinco veces seguidas deja de recibir.
create or replace function dem.notif_resultado(p jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  x jsonb; s jsonb; v_ok boolean; v_hay boolean; v_codigo integer;
begin
  for x in select * from jsonb_array_elements(p) loop
    v_ok := false; v_hay := false;
    for s in select * from jsonb_array_elements(coalesce(x -> 'subs', '[]'::jsonb)) loop
      v_hay := true;
      v_codigo := coalesce((s ->> 'codigo')::integer, 0);
      if v_codigo between 200 and 299 then
        v_ok := true;
        update dem.suscripciones set usada = now(), fallos = 0 where id = (s ->> 'id')::bigint;
      elsif v_codigo in (404, 410) then
        update dem.suscripciones set activa = false where id = (s ->> 'id')::bigint;
      else
        update dem.suscripciones set fallos = fallos + 1, activa = fallos + 1 < 5 where id = (s ->> 'id')::bigint;
      end if;
    end loop;
    update dem.notificaciones n
       set estado = case when v_ok then 'enviado' when not v_hay then 'sin_destino' when n.intentos < 3 then 'pendiente' else 'error' end,
           enviado = case when v_ok then now() end,
           detalle = coalesce((select string_agg(coalesce(s2 ->> 'codigo', '0'), ',') from jsonb_array_elements(coalesce(x -> 'subs', '[]'::jsonb)) s2), '')
     where n.id = (x ->> 'id')::bigint;
  end loop;
end $$;

-- El estado de cada persona suma, de ahora en más, funciones propias: lo de 016 y 017 queda en
-- dem.estado_pedidos_comunicados, lo de los avisos en dem.estado_avisos, y dem.estado_mas los junta.
alter function dem.estado_mas(dem.personas) rename to estado_pedidos_comunicados;

-- La clave pública para activar los avisos y cuántos equipos los tienen activados; a administración, además, si el
-- proceso que arma los turnos corre (minutos desde la última vez), si hay avisos que no salen y si falla el que los prepara.
create or replace function dem.estado_avisos(r dem.personas) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'push', jsonb_build_object('vapid', c.vapid,
      'equipos', (select count(*) from dem.suscripciones s where s.persona_id = r.id and s.activa)),
    'sistema', case when r.rol = 'admin' then jsonb_build_object(
      'asegurado', case when c.asegurado is null then null else floor(extract(epoch from (dem.reloj() - c.asegurado)) / 60)::integer end,
      'avisosError', (select count(*) from dem.notificaciones n where n.estado = 'error' and n.creado > dem.reloj() - interval '1 day'),
      'avisosDemorados', (select count(*) from dem.notificaciones n where n.estado in ('pendiente', 'enviando')
                             and n.creado < dem.reloj() - interval '10 minutes' and n.vence > dem.reloj()),
      'avisosFalla', exists (select 1 from cron.job_run_details d join cron.job j on j.jobid = d.jobid
                              where j.jobname = 'dem-avisos' and d.status = 'failed' and d.start_time > now() - interval '30 minutes')) end)
    from dem.config c
$$;

create or replace function dem.estado_mas(r dem.personas) returns jsonb language sql stable set search_path = '' as $$
  select dem.estado_pedidos_comunicados(r) || dem.estado_avisos(r)
$$;

revoke all on function public.notif_suscribir(jsonb) from public, anon;
revoke all on function public.notif_quitar(jsonb) from public, anon;
revoke all on function public.notif_probar() from public, anon;
grant execute on function public.notif_suscribir(jsonb) to authenticated;
grant execute on function public.notif_quitar(jsonb) to authenticated;
grant execute on function public.notif_probar() to authenticated;

-- Cada minuto: preparar los avisos y, si hay alguno, mandarlos.
select cron.schedule('dem-avisos', '* * * * *', $$select dem.preparar_notificaciones(); select dem.disparar_avisos();$$);
