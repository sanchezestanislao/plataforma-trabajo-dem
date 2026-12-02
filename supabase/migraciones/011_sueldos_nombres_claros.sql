-- Corrige admin_sueldos (010): el parámetro se llama p, igual que la columna de reglas de dem.config, y la base no
-- sabía a cuál se refería al guardar la advertencia y los datos del convenio. Ahora cada uno lleva su nombre completo.

-- Lo que administración cambia en la pestaña Sueldos y la regla nueva de Reglas, en una sola operación.
--   reglas           { advertencia }                        llegadas tarde por semana para una advertencia
--   sueldos          { convenio, escalaDesde, antiguedad, presMonto, presFaltas, presTardes }
--   categorias       [{ id, codigo, nombre, basico, noRem }] sin id numérico es una categoría nueva
--   categoriasQuitar [id]                                    quien la tenía queda sin categoría
--   personasSueldo   [{ id, cat, ingreso }]
create or replace function public.admin_sueldos(p jsonb) returns jsonb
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
    update dem.config c set p = c.p || jsonb_build_object('advertencia', v::integer) where c.id;
  end if;

  if jsonb_typeof(p -> 'sueldos') = 'object' then
    update dem.config c set sueldos = dem.sueldos_validos(admin_sueldos.p -> 'sueldos') where c.id;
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
