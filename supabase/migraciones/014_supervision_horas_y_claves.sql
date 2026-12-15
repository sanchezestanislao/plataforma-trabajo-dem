-- Supervisión: carga manual de horas (con deshacer), restablecer la clave de un colaborador con una clave provisoria
-- e historial de una persona de los últimos seis meses. Además, dem.estado_mas: lo que las próximas migraciones
-- le sumen al estado va ahí, sin volver a escribir dem.estado_de entero.

alter table dem.bitacora add column antes jsonb;
alter table dem.personas add column clave_provisoria text;

-- La hora del día (en minutos) más cercana a la referencia: un turno de noche toma la salida del día siguiente.
-- En un empate gana la más temprana, igual que cerca() en src/logica.js.
create or replace function dem.cerca(p_min integer, p_ref integer) returns integer language sql immutable set search_path = '' as $$
  select x from (values (p_min - 1440), (p_min), (p_min + 1440)) v (x) order by abs(x - p_ref), x limit 1
$$;

-- Carga manual de horas: para el turno en que la persona no pudo fichar. Completa lo que falta o corrige lo que cargó
-- supervisión o el cierre automático; nunca pisa una marca de la propia persona. p_entrada y p_salida son horas del día
-- en minutos; la salida puede quedar vacía si el turno sigue abierto. Guarda cómo estaba el turno, para deshacerlo.
create or replace function public.sup_horas(p_jornada bigint, p_entrada integer, p_salida integer, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('supervisor', 'admin');
  j dem.jornadas;
  v_ya integer;
  v_ed_in boolean;
  v_ed_out boolean;
  v_in integer;
  v_out integer;
  v_id bigint;
  v_marcas jsonb := '[]'::jsonb;
  v_motivo text := case p_motivo when 'telefono' then 'no le anduvo el teléfono' when 'senal' then 'no había señal ni internet'
    when 'pantalla' then 'no andaba la pantalla o el QR' when 'olvido' then 'se olvidó de fichar' when 'otro' then 'otro motivo' end;
begin
  perform dem.asegurar(true);
  select * into j from dem.jornadas where id = p_jornada for update;
  if not found or j.justif is not null then perform dem.error('Ese turno ya no admite carga manual.'); end if;
  v_ya := dem.rel(dem.reloj(), j.f);
  v_ed_in := j.entrada is null or j.metodo_in not in ('qr', 'codigo', 'impreso', 'ubicacion');
  v_ed_out := j.salida is null or j.metodo_out not in ('qr', 'codigo', 'impreso', 'ubicacion');
  if v_ya < j.ti or not (v_ed_in or v_ed_out) then perform dem.error('Ese turno ya no admite carga manual.'); end if;
  if v_motivo is null then perform dem.error('Elegí el motivo.'); end if;
  v_in := case when j.entrada is null then null else dem.rel(j.entrada, j.f) end;
  if v_ed_in then
    if p_entrada is null or p_entrada not between 0 and 1439 then perform dem.error('Indicá la hora de entrada.'); end if;
    v_in := dem.cerca(p_entrada, j.ti);
    if v_in < j.ti - 180 or v_in >= j.tf then
      perform dem.error('La entrada tiene que estar dentro del turno, de ' || dem.hm(j.ti) || ' a ' || dem.hm(j.tf) || ', o hasta 3 horas antes.');
    end if;
    if v_in > v_ya then perform dem.error('La entrada no puede ser más tarde que ahora.'); end if;
    if not v_ed_out and v_in >= dem.rel(j.salida, j.f) then
      perform dem.error('La entrada tiene que ser anterior a la salida de las ' || dem.hm(dem.rel(j.salida, j.f)) || '.');
    end if;
  end if;
  if v_ed_out then
    if p_salida is null then
      if not (v_ed_in and not j.cerrada) then perform dem.error('Indicá la hora de salida.'); end if;
    else
      if p_salida not between 0 and 1439 then perform dem.error('Indicá la hora de salida.'); end if;
      v_out := dem.cerca(p_salida, j.tf);
      if v_out <= v_in then perform dem.error('La salida tiene que ser posterior a la entrada de las ' || dem.hm(v_in) || '.'); end if;
      if v_out > j.tf + 360 then
        perform dem.error('La salida puede ser hasta 6 horas después del fin del turno, a las ' || dem.hm(j.tf) || '.');
      end if;
      if v_out > v_ya then perform dem.error('La salida no puede ser más tarde que ahora.'); end if;
    end if;
  end if;

  if v_ed_in then
    update dem.jornadas set entrada = dem.instante(j.f, v_in), metodo_in = 'supervisor' where id = j.id;
    insert into dem.marcas (jornada_id, persona_id, tipo, momento, via, geo, dispositivo, autor_id, revisada)
    values (j.id, j.persona_id, 'entrada', dem.instante(j.f, v_in), 'supervisor', 'sin_dato', 'sin_dato', r.id, true) returning id into v_id;
    v_marcas := v_marcas || to_jsonb(v_id);
  end if;
  if v_out is not null then
    update dem.jornadas set salida = dem.instante(j.f, v_out), metodo_out = 'supervisor', cerrada = true, conf = false, decl = null,
           rev = null, salida_val = null
     where id = j.id;
    insert into dem.marcas (jornada_id, persona_id, tipo, momento, via, geo, dispositivo, autor_id, revisada)
    values (j.id, j.persona_id, 'salida', dem.instante(j.f, v_out), 'supervisor', 'sin_dato', 'sin_dato', r.id, true) returning id into v_id;
    v_marcas := v_marcas || to_jsonb(v_id);
  end if;
  insert into dem.bitacora (creada, tipo, jornada_id, autor_id, texto, antes)
  values (dem.reloj(), 'asistido', j.id, r.id,
    dem.quien_donde(j) || ': ' || case
      when v_ed_in and v_out is not null then 'horas cargadas a mano, de ' || dem.hm(v_in) || ' a ' || dem.hm(v_out)
      when v_ed_in then 'entrada cargada a mano, a las ' || dem.hm(v_in)
      else 'salida cargada a mano, a las ' || dem.hm(v_out) end || ' (' || v_motivo || ')',
    jsonb_build_object('entrada', j.entrada, 'salida', j.salida, 'metodo_in', j.metodo_in, 'metodo_out', j.metodo_out,
      'cerrada', j.cerrada, 'conf', j.conf, 'decl', j.decl, 'rev', j.rev, 'salida_val', j.salida_val, 'marcas', v_marcas));
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Igual que en 005_supervision.sql, más deshacer una carga manual: el turno vuelve a como estaba y sus marcas quedan anuladas.
create or replace function public.sup_deshacer(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('supervisor', 'admin');
  b dem.bitacora;
begin
  select * into b from dem.bitacora where id = p_id for update;
  if not found then perform dem.error('Esa resolución ya no está.'); end if;
  if b.tipo = 'rev' then
    update dem.jornadas set rev = null, salida_val = null where id = b.jornada_id;
  elsif b.tipo = 'justif' then
    update dem.jornadas set justif = null where id = b.jornada_id and licencia_id is null;
  elsif b.tipo = 'asistido' and b.antes is not null then
    update dem.jornadas set
      entrada = (b.antes ->> 'entrada')::timestamptz, salida = (b.antes ->> 'salida')::timestamptz,
      metodo_in = b.antes ->> 'metodo_in', metodo_out = b.antes ->> 'metodo_out',
      cerrada = (b.antes ->> 'cerrada')::boolean, conf = (b.antes ->> 'conf')::boolean,
      decl = case when jsonb_typeof(b.antes -> 'decl') = 'object' then b.antes -> 'decl' end,
      rev = b.antes ->> 'rev', salida_val = (b.antes ->> 'salida_val')::smallint
     where id = b.jornada_id;
    update dem.marcas set anulada = true
     where id in (select m::bigint from jsonb_array_elements_text(b.antes -> 'marcas') as t (m));
    perform dem.asegurar(true);
  else
    perform dem.error('Eso no se puede deshacer.');
  end if;
  delete from dem.bitacora where id = b.id;
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Supervisión restablece la clave de un colaborador, en el momento y en la sede: la cuenta recibe una clave provisoria
-- de 8 números, que se ve una sola vez y que la persona tiene que cambiar al entrar. Nunca la de supervisión o administración.
create or replace function public.sup_restablecer(p_persona integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('supervisor', 'admin');
  q dem.personas;
  v_clave text := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 100000000)::text, 8, '0');
  v_hash text;
begin
  select * into q from dem.personas where id = p_persona for update;
  if not found then perform dem.error('No se encontró la persona.'); end if;
  if q.id = r.id then perform dem.error('Tu propia clave se cambia desde Configuración, con Cambiar clave.'); end if;
  if q.rol <> 'colaborador' or q.superadmin then perform dem.error('Supervisión restablece solo la clave de un colaborador.'); end if;
  if not q.activa then perform dem.error('Esa persona está dada de baja: primero hay que reactivarla en Personas.'); end if;
  if q.auth_id is null then
    update dem.personas set auth_id = dem.crear_acceso(q.dni, v_clave) where id = q.id returning * into q;
  else
    perform dem.poner_clave(q.auth_id, v_clave);
  end if;
  select encrypted_password into v_hash from auth.users where id = q.auth_id;
  update dem.personas set debe_cambiar_clave = true, clave_provisoria = v_hash where id = q.id;
  insert into dem.cambios (momento, autor_id, que, datos)
  values (dem.reloj(), r.id, 'restablecer', jsonb_build_object('persona', q.id, 'provisoria', true));
  return jsonb_build_object('ok', true, 'clave', v_clave, 'estado', dem.estado_de(r));
end $$;

-- Igual que en 003_acceso.sql, más la clave provisoria: si la clave guardada es la misma que dejó supervisión, no cambió.
create or replace function public.clave_cambiada() returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.yo(true);
  v_hash text;
  v_ini text;
begin
  select encrypted_password into v_hash from auth.users where id = r.auth_id;
  select clave_inicial into v_ini from dem.config;
  if v_ini is not null and v_hash is not null and extensions.crypt(v_ini, v_hash) = v_hash then
    perform dem.error('Elegí una clave distinta de la inicial.');
  end if;
  if r.clave_provisoria is not null and v_hash = r.clave_provisoria then
    perform dem.error('Elegí una clave distinta de la provisoria.');
  end if;
  update dem.personas set debe_cambiar_clave = false, clave_cambiada = now(), clave_provisoria = null where id = r.id returning * into r;
  perform dem.asegurar(false);
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Igual que en 012_superadministrador.sql, más si la persona entró con una clave provisoria (la pantalla de la clave lo dice).
create or replace function dem.yo_json(r dem.personas) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id::text, 'nombre', r.nombre, 'apellido', r.apellido, 'rol', r.rol,
    'debeCambiarClave', r.debe_cambiar_clave, 'superadmin', r.superadmin, 'provisoria', r.clave_provisoria is not null,
    'colab', exists (select 1 from dem.asignaciones a where a.persona_id = r.id and a.activa))
$$;

-- Historial de una persona: sus turnos y sus novedades desde el primer día de hace cinco meses. La pantalla los resume
-- con las mismas reglas que el resto (historialPersona, en src/logica.js).
create or replace function public.sup_historial(p_persona integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('supervisor', 'admin');
  v_hoy date := dem.hoy();
  v_desde date := (date_trunc('month', v_hoy) - interval '5 months')::date;
begin
  if not exists (select 1 from dem.personas where id = p_persona) then perform dem.error('No se encontró la persona.'); end if;
  return jsonb_build_object('ok', true, 'desde', v_desde,
    'jornadas', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', j.id::text, 'a', j.asignacion_id::text, 'c', j.persona_id::text, 'f', j.f, 'sede', j.sede_id::text,
        'ti', j.ti, 'tf', j.tf,
        'entrada', case when j.entrada is null then null else dem.rel(j.entrada, j.f) end,
        'salida', case when j.salida is null then null else dem.rel(j.salida, j.f) end,
        'metodoIn', j.metodo_in, 'metodoOut', j.metodo_out,
        'cerrada', j.cerrada, 'conf', j.conf, 'decl', j.decl, 'rev', j.rev, 'salidaVal', j.salida_val,
        'justif', j.justif, 'lic', j.licencia_id::text, 'descargo', j.descargo)) order by j.f, j.ti, j.id), '[]'::jsonb)
        from dem.jornadas j
       where j.persona_id = p_persona and j.f between v_desde and v_hoy),
    'novedades', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', n.id::text, 'c', n.persona_id::text, 'sede', n.sede_id::text, 'tipo', n.tipo, 'crit', n.crit, 'texto', n.texto,
        'foto', n.foto, 'f', (n.creada at time zone dem.zona())::date,
        'm', dem.rel(n.creada, (n.creada at time zone dem.zona())::date), 'estado', n.estado) order by n.creada desc, n.id desc), '[]'::jsonb)
        from dem.novedades n
       where n.persona_id = p_persona and n.creada >= dem.instante(v_desde, 0)));
end $$;

-- Lo que las próximas migraciones le sumen al estado. Por ahora, nada.
create or replace function dem.estado_mas(r dem.personas) returns jsonb language sql stable set search_path = '' as $$
  select '{}'::jsonb
$$;

-- Igual que en 012_superadministrador.sql, más la marca de las cargas manuales en la bitácora (se pueden deshacer)
-- y, al final, lo que sume dem.estado_mas.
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
                  'tipo', b.tipo, 'j', b.jornada_id::text, 'texto', b.texto, 'manual', b.antes is not null) as o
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
  return o || dem.estado_mas(r);
end $$;

revoke all on function public.sup_horas(bigint, integer, integer, text) from public, anon;
revoke all on function public.sup_restablecer(integer) from public, anon;
revoke all on function public.sup_historial(integer) from public, anon;
grant execute on function public.sup_horas(bigint, integer, integer, text) to authenticated;
grant execute on function public.sup_restablecer(integer) to authenticated;
grant execute on function public.sup_historial(integer) to authenticated;
