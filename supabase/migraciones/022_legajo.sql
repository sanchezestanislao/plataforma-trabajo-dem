-- Legajo de cada persona: CUIL, contacto de emergencia, talles y documentos con vencimiento, con fotos opcionales.
-- Administración lo ve y lo cambia todo (el del superadministrador, solo él). Cada persona ve el suyo y puede cambiar su
-- contacto de emergencia y sus talles; supervisión ve el contacto de emergencia y los talles de todos. Nada de salud
-- hasta la consulta legal. Un documento avisa 30 días antes de vencer y el día que vence, a administración y a la
-- persona (dem.preparar_avisos_documentos, que dem.preparar_notificaciones suma desde acá). Nada se borra: un documento
-- quitado queda marcado y sus fotos se vacían.

create table dem.legajos (
  persona_id integer primary key references dem.personas (id),
  cuil text check (cuil ~ '^[0-9]{11}$'),
  emergencia_nombre text not null default '' check (length(emergencia_nombre) <= 60),
  emergencia_telefono text not null default '' check (emergencia_telefono ~ '^[0-9 +()-]{0,20}$'),
  emergencia_vinculo text not null default '' check (length(emergencia_vinculo) <= 30),
  talle_superior text not null default '' check (length(talle_superior) <= 10),
  talle_inferior text not null default '' check (length(talle_inferior) <= 10),
  calzado text not null default '' check (length(calzado) <= 10),
  actualizado timestamptz not null default now(),
  actualizado_por integer references dem.personas (id) on delete set null
);
create index on dem.legajos (actualizado_por);

create table dem.documentos (
  id bigint generated always as identity primary key,
  persona_id integer not null references dem.personas (id),
  tipo text not null check (length(btrim(tipo)) between 1 and 60),
  vence date,                                  -- sin fecha: no vence
  nota text not null default '' check (length(nota) <= 140),
  creado timestamptz not null default now(),
  creado_por integer references dem.personas (id) on delete set null,
  quitado boolean not null default false
);
create index on dem.documentos (persona_id);
create index on dem.documentos (creado_por);
create index on dem.documentos (vence) where not quitado;

-- Hasta dos fotos por documento (frente y dorso). Cambiarlas vacía las anteriores en vez de borrarlas.
create table dem.documento_fotos (
  id bigint generated always as identity primary key,
  documento_id bigint not null references dem.documentos (id),
  datos bytea not null check (octet_length(datos) <= 700000),
  quitada boolean not null default false,
  creada timestamptz not null default now()
);
create index on dem.documento_fotos (documento_id);

alter table dem.legajos enable row level security;
alter table dem.documentos enable row level security;
alter table dem.documento_fotos enable row level security;

-- Los avisos nuevos: documentos por vencer (022) y ofertas para cubrir un turno (023).
alter table dem.notificaciones drop constraint notificaciones_tipo_check;
alter table dem.notificaciones add constraint notificaciones_tipo_check
  check (tipo in ('recordatorio', 'sin_entrada', 'ausencia', 'pantalla', 'sistema', 'prueba', 'documento', 'cobertura'));

-- El CUIL de una persona: 11 números, empieza con 20, 23, 24, 25, 26 o 27 y el último es el dígito verificador.
create or replace function dem.cuil_valido(p text) returns boolean language sql immutable set search_path = '' as $$
  select case when coalesce(p, '') !~ '^2[034567][0-9]{9}$' then false else (
    select case when s % 11 = 0 then d = 0 when s % 11 = 1 then false else d = 11 - s % 11 end
      from (select substr(p, 11, 1)::integer as d,
                   substr(p, 1, 1)::integer * 5 + substr(p, 2, 1)::integer * 4 + substr(p, 3, 1)::integer * 3 + substr(p, 4, 1)::integer * 2 +
                   substr(p, 5, 1)::integer * 7 + substr(p, 6, 1)::integer * 6 + substr(p, 7, 1)::integer * 5 + substr(p, 8, 1)::integer * 4 +
                   substr(p, 9, 1)::integer * 3 + substr(p, 10, 1)::integer * 2 as s) x) end
$$;

create or replace function dem.limpio(p text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'))
$$;

-- Guarda el legajo de una persona. Administración, todo; la persona, su contacto de emergencia y sus talles.
create or replace function public.legajo_guardar(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.yo();
  t dem.personas;
  v dem.legajos;
  v_propio boolean;
  v_cuil text;
  v_nombre text := dem.limpio(p #>> '{emergencia,nombre}');
  v_tel text := dem.limpio(p #>> '{emergencia,telefono}');
  v_vinculo text := dem.limpio(p #>> '{emergencia,vinculo}');
  v_sup text := dem.limpio(p #>> '{talles,superior}');
  v_inf text := dem.limpio(p #>> '{talles,inferior}');
  v_cal text := dem.limpio(p #>> '{talles,calzado}');
  v_campos text[] := '{}';
begin
  select * into t from dem.personas where id = dem.entero(p ->> 'persona');
  if t.id is null then perform dem.error('No encontramos a esa persona.'); end if;
  v_propio := t.id = r.id;
  if not v_propio then perform dem.exigir('admin'); end if;
  if t.superadmin and not v_propio then perform dem.error('El legajo del superadministrador se cambia solo desde su propia cuenta.'); end if;
  select * into v from dem.legajos where persona_id = t.id;

  -- El CUIL lo carga administración. Si no viene, queda el que estaba.
  v_cuil := v.cuil;
  if r.rol = 'admin' and p ? 'cuil' then
    v_cuil := nullif(regexp_replace(coalesce(p ->> 'cuil', ''), '[\s.-]', '', 'g'), '');
    if v_cuil is not null and v_cuil !~ '^[0-9]{11}$' then perform dem.error('El CUIL tiene 11 números.'); end if;
    if v_cuil is not null and not dem.cuil_valido(v_cuil) then
      perform dem.error(case when v_cuil !~ '^2[034567]' then 'Revisá el CUIL: el de una persona empieza con 20, 23, 24, 25, 26 o 27.'
                             else 'Revisá el CUIL: el último número no coincide con los demás.' end);
    end if;
  end if;
  if length(v_nombre) > 60 then perform dem.error('El nombre del contacto de emergencia es muy largo.'); end if;
  if v_tel <> '' and (v_tel !~ '^[0-9 +()-]{6,20}$' or length(regexp_replace(v_tel, '[^0-9]', '', 'g')) < 6) then
    perform dem.error('Revisá el teléfono de emergencia: solo números, con la característica.');
  end if;
  if (v_nombre = '') <> (v_tel = '') then perform dem.error('Completá el nombre y el teléfono del contacto de emergencia.'); end if;
  if length(v_vinculo) > 30 then perform dem.error('El vínculo es muy largo: por ejemplo, «madre» o «pareja».'); end if;
  if greatest(length(v_sup), length(v_inf), length(v_cal)) > 10 then perform dem.error('Cada talle va corto: por ejemplo, M, 42 o 38.'); end if;

  if v_cuil is distinct from v.cuil then v_campos := v_campos || 'cuil'::text; end if;
  if (v_nombre, v_tel, v_vinculo) is distinct from (coalesce(v.emergencia_nombre, ''), coalesce(v.emergencia_telefono, ''), coalesce(v.emergencia_vinculo, '')) then
    v_campos := v_campos || 'emergencia'::text;
  end if;
  if (v_sup, v_inf, v_cal) is distinct from (coalesce(v.talle_superior, ''), coalesce(v.talle_inferior, ''), coalesce(v.calzado, '')) then
    v_campos := v_campos || 'talles'::text;
  end if;
  if cardinality(v_campos) = 0 then return jsonb_build_object('ok', true, 'sinCambios', true, 'estado', dem.estado_de(r)); end if;

  insert into dem.legajos (persona_id, cuil, emergencia_nombre, emergencia_telefono, emergencia_vinculo, talle_superior, talle_inferior, calzado, actualizado, actualizado_por)
  values (t.id, v_cuil, v_nombre, v_tel, v_vinculo, v_sup, v_inf, v_cal, dem.reloj(), r.id)
  on conflict (persona_id) do update set cuil = excluded.cuil, emergencia_nombre = excluded.emergencia_nombre,
    emergencia_telefono = excluded.emergencia_telefono, emergencia_vinculo = excluded.emergencia_vinculo,
    talle_superior = excluded.talle_superior, talle_inferior = excluded.talle_inferior, calzado = excluded.calzado,
    actualizado = excluded.actualizado, actualizado_por = excluded.actualizado_por;
  -- En el registro, qué cambió, no los datos.
  insert into dem.cambios (momento, autor_id, que, datos)
  values (dem.reloj(), r.id, 'legajo', jsonb_build_object('persona', t.id, 'propio', v_propio, 'campos', to_jsonb(v_campos)));
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Carga o cambia un documento del legajo. Las fotos llegan en base64 (JPEG, hasta dos): si vienen, reemplazan a las que
-- tenía; si no vienen, quedan las de antes.
create or replace function public.documento_guardar(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('admin');
  t dem.personas;
  d dem.documentos;
  v_id bigint := dem.entero(p ->> 'id');
  v_tipo text := dem.limpio(p ->> 'tipo');
  v_nota text := dem.limpio(p ->> 'nota');
  v_vence date;
  v_fotos jsonb := p -> 'fotos';
  v_datos bytea;
  x jsonb;
begin
  select * into t from dem.personas where id = dem.entero(p ->> 'persona');
  if t.id is null then perform dem.error('No encontramos a esa persona.'); end if;
  if t.superadmin and t.id <> r.id then perform dem.error('El legajo del superadministrador se cambia solo desde su propia cuenta.'); end if;
  if v_tipo = '' then perform dem.error('Escribí qué documento es.'); end if;
  if length(v_tipo) > 60 then perform dem.error('El nombre del documento es muy largo.'); end if;
  if length(v_nota) > 140 then perform dem.error('La nota va corta: hasta 140 letras.'); end if;
  if coalesce(p ->> 'vence', '') <> '' then
    if (p ->> 'vence') !~ '^\d{4}-\d{2}-\d{2}$' then perform dem.error('Revisá la fecha de vencimiento.'); end if;
    begin v_vence := (p ->> 'vence')::date; exception when others then perform dem.error('Revisá la fecha de vencimiento.'); end;
  end if;
  if v_fotos is not null and jsonb_typeof(v_fotos) <> 'array' then v_fotos := null; end if;
  if v_fotos is not null and jsonb_array_length(v_fotos) > 2 then perform dem.error('Hasta 2 fotos por documento: frente y dorso.'); end if;

  if v_id is not null then
    select * into d from dem.documentos where id = v_id and persona_id = t.id and not quitado;
    if d.id is null then perform dem.error('No encontramos ese documento.'); end if;
    update dem.documentos set tipo = v_tipo, vence = v_vence, nota = v_nota where id = d.id;
  else
    insert into dem.documentos (persona_id, tipo, vence, nota, creado, creado_por)
    values (t.id, v_tipo, v_vence, v_nota, dem.reloj(), r.id) returning id into v_id;
  end if;

  if v_fotos is not null then
    update dem.documento_fotos set datos = '\x'::bytea, quitada = true where documento_id = v_id and not quitada;
    for x in select * from jsonb_array_elements(v_fotos) loop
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
      insert into dem.documento_fotos (documento_id, datos, creada) values (v_id, v_datos, dem.reloj());
    end loop;
  end if;

  insert into dem.cambios (momento, autor_id, que, datos)
  values (dem.reloj(), r.id, 'documento', jsonb_build_object('persona', t.id, 'id', v_id, 'tipo', v_tipo, 'vence', v_vence,
    'accion', case when d.id is null then 'nuevo' else 'cambio' end,
    'fotos', (select count(*) from dem.documento_fotos f where f.documento_id = v_id and not f.quitada)));
  return jsonb_build_object('ok', true, 'id', v_id::text, 'estado', dem.estado_de(r));
end $$;

-- Quita un documento del legajo: deja de verse y de avisar, y sus fotos se vacían. Queda en el registro.
create or replace function public.documento_quitar(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('admin');
  d dem.documentos;
  t dem.personas;
begin
  select * into d from dem.documentos where id = p_id and not quitado;
  if d.id is null then perform dem.error('No encontramos ese documento.'); end if;
  select * into t from dem.personas where id = d.persona_id;
  if t.superadmin and t.id <> r.id then perform dem.error('El legajo del superadministrador se cambia solo desde su propia cuenta.'); end if;
  update dem.documentos set quitado = true where id = d.id;
  update dem.documento_fotos set datos = '\x'::bytea, quitada = true where documento_id = d.id and not quitada;
  insert into dem.cambios (momento, autor_id, que, datos)
  values (dem.reloj(), r.id, 'documento', jsonb_build_object('persona', d.persona_id, 'id', d.id, 'tipo', d.tipo, 'accion', 'quitado'));
  return jsonb_build_object('ok', true, 'estado', dem.estado_de(r));
end $$;

-- Las fotos de un documento, en base64, solo para administración.
create or replace function public.documento_fotos(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r dem.personas := dem.exigir('admin');
  d dem.documentos;
begin
  select * into d from dem.documentos where id = p_id and not quitado;
  if d.id is null then perform dem.error('No encontramos ese documento.'); end if;
  return jsonb_build_object('ok', true, 'fotos', (
    select coalesce(jsonb_agg(translate(encode(f.datos, 'base64'), E'\n', '') order by f.id), '[]'::jsonb)
      from dem.documento_fotos f where f.documento_id = d.id and not f.quitada));
end $$;

-- Lo que suma el legajo al estado. Administración: todo (sin las fotos); supervisión: contacto de emergencia y talles;
-- cada persona: el suyo y sus documentos.
create or replace function dem.estado_legajos(r dem.personas) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'legajos', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'c', l.persona_id::text,
        'cuil', case when r.rol = 'admin' or l.persona_id = r.id then l.cuil end,
        'emergencia', jsonb_build_object('nombre', l.emergencia_nombre, 'telefono', l.emergencia_telefono, 'vinculo', l.emergencia_vinculo),
        'talles', jsonb_build_object('superior', l.talle_superior, 'inferior', l.talle_inferior, 'calzado', l.calzado),
        'actualizado', (l.actualizado at time zone dem.zona())::date)) order by l.persona_id), '[]'::jsonb)
      from dem.legajos l
     where r.rol in ('admin', 'supervisor') or l.persona_id = r.id),
    'documentos', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id::text, 'c', d.persona_id::text, 'tipo', d.tipo, 'vence', d.vence, 'nota', d.nota,
        'fotos', (select count(*) from dem.documento_fotos f where f.documento_id = d.id and not f.quitada)) order by d.vence nulls last, d.id), '[]'::jsonb)
      from dem.documentos d
     where not d.quitado and (r.rol = 'admin' or d.persona_id = r.id)))
$$;

create or replace function dem.estado_mas(r dem.personas) returns jsonb language sql stable set search_path = '' as $$
  select dem.estado_pedidos_comunicados(r) || dem.estado_avisos(r) || dem.estado_diferidas(r) || dem.estado_legajos(r)
$$;

-- Los avisos de los documentos: 30 días antes de vencer y el día que vence, a administración y a la persona, de 9 a 21.
create or replace function dem.preparar_avisos_documentos() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_ahora timestamptz := dem.reloj();
  v_hoy date := dem.hoy();
  v_hora integer := extract(hour from v_ahora at time zone dem.zona())::integer;
  v_n integer := 0;
  v_k integer;
begin
  if v_hora < 9 or v_hora >= 21 then return 0; end if;
  insert into dem.notificaciones (persona_id, tipo, clave, titulo, cuerpo, url, vence)
  select q.id, 'documento',
         'documento:' || d.id || ':' || d.vence || ':' || case when d.vence = v_hoy then 'hoy' else '30' end || ':' || q.id,
         case when q.id = d.persona_id then case when d.vence = v_hoy then 'Hoy vence un documento tuyo' else 'Se vence un documento tuyo' end
              else case when d.vence = v_hoy then 'Hoy vence un documento de ' else 'Vence un documento de ' end || btrim(p.nombre || ' ' || p.apellido) end,
         d.tipo || ': ' || case when d.vence = v_hoy then 'vence hoy' else 'vence el ' || to_char(d.vence, 'DD/MM/YYYY') end || '.' ||
           case when q.id = d.persona_id then ' Renovalo y pasáselo a administración.' else '' end,
         case when q.id = d.persona_id then '#configuracion' else '#administracion' end,
         v_ahora + interval '12 hours'
    from dem.documentos d
    join dem.personas p on p.id = d.persona_id and p.activa
    join dem.personas q on q.activa and (q.id = d.persona_id or q.rol = 'admin')
   where not d.quitado and d.vence between v_hoy and v_hoy + 30
     and exists (select 1 from dem.suscripciones x where x.persona_id = q.id and x.activa)
  on conflict (clave) do nothing;
  get diagnostics v_k = row_count; v_n := v_n + v_k;
  return v_n;
end $$;

-- Lo que hay que avisar cada minuto: lo de los turnos (018) y lo de los documentos. Lo que se sume de ahora en más va en
-- una función nueva que esta sume.
alter function dem.preparar_notificaciones() rename to preparar_avisos_turnos;
create or replace function dem.preparar_notificaciones() returns integer
language sql security definer set search_path = '' as $$
  select dem.preparar_avisos_turnos() + dem.preparar_avisos_documentos()
$$;

-- La copia de los datos suma los legajos y los documentos (sin fotos).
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
      from dem.comunicados x),
    'legajos', (select coalesce(jsonb_agg(jsonb_build_object(
        'c', l.persona_id::text, 'cuil', l.cuil, 'emergencia', l.emergencia_nombre, 'telefono', l.emergencia_telefono,
        'vinculo', l.emergencia_vinculo, 'superior', l.talle_superior, 'inferior', l.talle_inferior, 'calzado', l.calzado,
        'actualizado', to_char(l.actualizado at time zone dem.zona(), 'YYYY-MM-DD HH24:MI')) order by l.persona_id), '[]'::jsonb)
      from dem.legajos l),
    'documentos', (select coalesce(jsonb_agg(jsonb_build_object(
        'c', d.persona_id::text, 'tipo', d.tipo, 'vence', d.vence, 'nota', d.nota,
        'fotos', (select count(*) from dem.documento_fotos f where f.documento_id = d.id and not f.quitada),
        'cargado', to_char(d.creado at time zone dem.zona(), 'YYYY-MM-DD HH24:MI')) order by d.persona_id, d.vence nulls last, d.id), '[]'::jsonb)
      from dem.documentos d where not d.quitado))
$$;

revoke all on function public.legajo_guardar(jsonb) from public, anon;
revoke all on function public.documento_guardar(jsonb) from public, anon;
revoke all on function public.documento_quitar(bigint) from public, anon;
revoke all on function public.documento_fotos(bigint) from public, anon;
grant execute on function public.legajo_guardar(jsonb) to authenticated;
grant execute on function public.documento_guardar(jsonb) to authenticated;
grant execute on function public.documento_quitar(bigint) to authenticated;
grant execute on function public.documento_fotos(bigint) to authenticated;
revoke all on function dem.preparar_avisos_documentos() from public, anon, authenticated;
revoke all on function dem.preparar_notificaciones() from public, anon, authenticated;
