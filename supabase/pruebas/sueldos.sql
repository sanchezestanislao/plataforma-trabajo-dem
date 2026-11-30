-- Pruebas de lo que suma 010_sueldos_y_advertencias.sql: la pestaña Sueldos y la regla de la advertencia.
-- Sirve con la base en uso: crea dos personas de prueba dentro de la transacción y termina con un error a propósito,
-- así no queda nada guardado y el resultado vuelve en el mensaje ("RESULTADO n pruebas, fallaron: [...]").
-- Se ejecuta con una sesión de mantenimiento (usuario postgres).
do $$
declare
  res jsonb := '[]'::jsonb;
  v jsonb; e text;
  a_adm uuid; a_col uuid; p_adm integer; p_col integer; k integer; k2 integer;
begin
  perform set_config('request.jwt.claims', '{}', true);
  a_adm := dem.crear_acceso('99000001', 'clave-prueba-1');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_adm, '99000001', 'Prueba', 'Administración', 'admin', true, false) returning id into p_adm;
  a_col := dem.crear_acceso('99000002', 'clave-prueba-2');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_col, '99000002', 'Prueba', 'Colaboradora', 'colaborador', true, false) returning id into p_col;

  -- Quien no es de administración no cambia ni recibe nada de sueldos
  perform set_config('request.jwt.claims', json_build_object('sub', a_col, 'role', 'authenticated')::text, true);
  begin v := public.admin_sueldos('{"sueldos":{"convenio":"x"}}'); e := 'sin error'; exception when others then e := sqlstate; end;
  res := res || jsonb_build_array(jsonb_build_array('solo administración cambia sueldos', e = 'DEM04'));
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('el colaborador no recibe sueldos', not (v ? 'sueldos') and not (v ? 'categorias')
    and not exists (select 1 from jsonb_array_elements(v -> 'colabs') x where x ? 'cat' or x ? 'ingreso')));
  res := res || jsonb_build_array(jsonb_build_array('la regla de la advertencia está cargada', (v -> 'P' ->> 'advertencia')::integer between 1 and 7));

  perform set_config('request.jwt.claims', json_build_object('sub', a_adm, 'role', 'authenticated')::text, true);

  -- Regla de la advertencia
  v := public.admin_sueldos('{"reglas":{"advertencia":3}}');
  res := res || jsonb_build_array(jsonb_build_array('se cambia la advertencia', (select (p ->> 'advertencia')::integer = 3 from dem.config)
    and (v -> 'estado' -> 'P' ->> 'advertencia')::integer = 3));
  begin v := public.admin_sueldos('{"reglas":{"advertencia":9}}'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('advertencia fuera de rango', e = 'Usá un número entre 1 y 7.'));
  begin v := public.admin_sueldos('{"reglas":{"advertencia":"dos"}}'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('advertencia que no es número', e = 'Usá un número entre 1 y 7.'));
  v := public.admin_aplicar('{"P":{"gracia":6}}');
  res := res || jsonb_build_array(jsonb_build_array('admin_aplicar conserva la advertencia', (select (p ->> 'advertencia')::integer = 3 and (p ->> 'gracia')::integer = 6 from dem.config)));

  -- Datos del convenio
  v := public.admin_sueldos('{"sueldos":{"convenio":" CCT 144/90 ","escalaDesde":"2026-11-01","antiguedad":1.5,"presMonto":40000,"presFaltas":1,"presTardes":null}}');
  res := res || jsonb_build_array(jsonb_build_array('el convenio se guarda limpio',
    (select sueldos from dem.config) = '{"convenio":"CCT 144/90","escalaDesde":"2026-11-01","antiguedad":1.5,"presMonto":40000,"presFaltas":1,"presTardes":null}'::jsonb
    and v -> 'estado' -> 'sueldos' = (select sueldos from dem.config)));
  begin v := public.admin_sueldos('{"sueldos":{"antiguedad":12}}'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('antigüedad fuera de rango', e = 'Usá un porcentaje entre 0 y 10.'));
  begin v := public.admin_sueldos('{"sueldos":{"antiguedad":"uno"}}'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('antigüedad que no es número', e = 'Usá un porcentaje entre 0 y 10.'));
  begin v := public.admin_sueldos('{"sueldos":{"escalaDesde":"2026-02-30"}}'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('fecha que no existe', e = 'Elegí una fecha válida.'));
  begin v := public.admin_sueldos('{"sueldos":{"presMonto":"12.5"}}'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('monto con centavos', e = 'Escribí el monto en pesos, sin centavos.'));
  begin v := public.admin_sueldos('{"sueldos":{"presTardes":0}}'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('límite de llegadas tarde', e = 'Usá un número entre 1 y 31, o dejalo vacío.'));
  res := res || jsonb_build_array(jsonb_build_array('un error no guarda nada', (select (sueldos ->> 'antiguedad')::numeric = 1.5 from dem.config)));

  -- Categorías
  v := public.admin_sueldos('{"categorias":[{"id":"k1","codigo":"zz1","nombre":" Prueba uno ","basico":950000,"noRem":60000}]}');
  select id into k from dem.categorias where codigo = 'ZZ1' and activa;
  res := res || jsonb_build_array(jsonb_build_array('alta de categoría', k is not null
    and exists (select 1 from jsonb_array_elements(v -> 'estado' -> 'categorias') x
                 where x ->> 'id' = k::text and x ->> 'nombre' = 'Prueba uno' and (x ->> 'basico')::integer = 950000 and (x ->> 'noRem')::integer = 60000)));
  begin v := public.admin_sueldos('{"categorias":[{"codigo":"ZZ1","nombre":"Otra"}]}'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('código repetido', e = 'Ya hay una categoría con ese código.'));
  begin v := public.admin_sueldos('{"categorias":[{"codigo":"ZZ2","nombre":"Otra","basico":"9.5"}]}'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('monto de categoría inválido', e = 'Escribí los montos en pesos, sin centavos.'));
  begin v := public.admin_sueldos('{"categorias":[{"codigo":"ZZ2","nombre":"  "}]}'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('categoría sin nombre', e = 'Escribí el nombre de la categoría.'));
  v := public.admin_sueldos(jsonb_build_object('categorias', jsonb_build_array(jsonb_build_object('id', k::text, 'codigo', 'ZZ1', 'nombre', 'Prueba uno', 'basico', 990000))));
  res := res || jsonb_build_array(jsonb_build_array('cambio de categoría', (select basico = 990000 and no_rem is null from dem.categorias where id = k)));

  -- Categoría y fecha de ingreso de una persona
  v := public.admin_sueldos(jsonb_build_object('personasSueldo', jsonb_build_array(jsonb_build_object('id', p_col::text, 'cat', k::text, 'ingreso', '2019-03-04'))));
  res := res || jsonb_build_array(jsonb_build_array('categoría e ingreso de una persona', (select categoria_id = k and ingreso = '2019-03-04' from dem.personas where id = p_col)
    and exists (select 1 from jsonb_array_elements(v -> 'estado' -> 'colabs') x where x ->> 'id' = p_col::text and x ->> 'cat' = k::text and x ->> 'ingreso' = '2019-03-04')));
  begin v := public.admin_sueldos(jsonb_build_object('personasSueldo', jsonb_build_array(jsonb_build_object('id', p_col::text, 'cat', null, 'ingreso', '2099-01-01')))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ingreso futuro', e = 'La fecha de ingreso no puede ser posterior a hoy.'));
  begin v := public.admin_sueldos(jsonb_build_object('personasSueldo', jsonb_build_array(jsonb_build_object('id', p_col::text, 'cat', '999999999', 'ingreso', null)))); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('categoría que no existe', e = 'Elegí una categoría de la lista.'));

  -- Quitar una categoría: deja de ofrecerse, no se borra, y quien la tenía queda sin categoría pero con su fecha de ingreso
  v := public.admin_sueldos(jsonb_build_object('categoriasQuitar', jsonb_build_array(k::text)));
  res := res || jsonb_build_array(jsonb_build_array('quitar una categoría', (select not activa from dem.categorias where id = k)
    and (select categoria_id is null and ingreso = '2019-03-04' from dem.personas where id = p_col)
    and not exists (select 1 from jsonb_array_elements(v -> 'estado' -> 'categorias') x where x ->> 'id' = k::text)));
  v := public.admin_sueldos('{"categorias":[{"codigo":"ZZ1","nombre":"Prueba nueva"}]}');
  select id into k2 from dem.categorias where codigo = 'ZZ1' and activa;
  res := res || jsonb_build_array(jsonb_build_array('el código de una categoría quitada se vuelve a usar', k2 is not null and k2 <> k));
  res := res || jsonb_build_array(jsonb_build_array('cada cambio queda registrado', (select count(*) >= 6 from dem.cambios where que = 'sueldos' and autor_id = p_adm)));

  raise exception 'RESULTADO % pruebas, fallaron: %', jsonb_array_length(res),
    coalesce((select jsonb_agg(x -> 0) from jsonb_array_elements(res) x where (x ->> 1)::boolean is not true), '[]'::jsonb);
end $$;
