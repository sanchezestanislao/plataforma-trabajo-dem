-- Pruebas de 016_pedidos_y_mes_del_colaborador.sql: pedir días, cancelar y responder pedidos, y la regla del presentismo
-- que le llega a cada persona. Sirve con la base en uso: crea sus personas dentro de la transacción y termina con un
-- error a propósito, así no queda nada guardado y el resultado vuelve en el mensaje ("RESULTADO n pruebas, fallaron: [...]").
-- Se ejecuta con una sesión de mantenimiento (usuario postgres).
do $$
declare
  res jsonb := '[]'::jsonb;
  v jsonb; e text;
  a_adm uuid; a_sup uuid; a_col uuid; p_adm integer; p_sup integer; p_col integer;
  hoy date := dem.hoy();
  k integer; x1 bigint; x2 bigint; x3 bigint; x4 bigint;
  como_adm text; como_sup text; como_col text;
begin
  perform set_config('request.jwt.claims', '{}', true);
  a_adm := dem.crear_acceso('99000041', 'clave-prueba-41');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_adm, '99000041', 'Prueba', 'Administración', 'admin', true, false) returning id into p_adm;
  a_sup := dem.crear_acceso('99000042', 'clave-prueba-42');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_sup, '99000042', 'Prueba', 'Supervisión', 'supervisor', true, false) returning id into p_sup;
  a_col := dem.crear_acceso('99000043', 'clave-prueba-43');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_col, '99000043', 'Prueba', 'Colaboradora', 'colaborador', true, false) returning id into p_col;
  como_adm := json_build_object('sub', a_adm, 'role', 'authenticated')::text;
  como_sup := json_build_object('sub', a_sup, 'role', 'authenticated')::text;
  como_col := json_build_object('sub', a_col, 'role', 'authenticated')::text;

  -- Pedir días
  perform set_config('request.jwt.claims', como_col, true);
  begin v := public.pedido_nuevo(jsonb_build_object('tipo', 'otro', 'desde', hoy + 5)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('pide elegir qué', e = 'Elegí qué pedís.'));
  begin v := public.pedido_nuevo(jsonb_build_object('tipo', 'vacaciones', 'desde', hoy + 10, 'hasta', hoy + 5)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('el último día después del primero', e = 'El último día no puede ser anterior al primero.'));
  begin v := public.pedido_nuevo(jsonb_build_object('tipo', 'vacaciones', 'desde', hoy - 40)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('desde hace un mes', e = 'Pedí fechas desde hace un mes hasta dentro de un año.'));
  begin v := public.pedido_nuevo(jsonb_build_object('tipo', 'vacaciones', 'desde', hoy + 1, 'hasta', hoy + 70)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('de hasta 60 días', e = 'Un pedido puede ser de hasta 60 días.'));
  begin v := public.pedido_nuevo(jsonb_build_object('tipo', 'cambio', 'desde', hoy + 3)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('un cambio de turno dice cuál', e = 'Contá qué cambio necesitás.'));
  v := public.pedido_nuevo(jsonb_build_object('tipo', 'vacaciones', 'desde', hoy + 20, 'hasta', hoy + 24, 'texto', ' Viaje. '));
  select id into x1 from dem.pedidos where persona_id = p_col and tipo = 'vacaciones';
  res := res || jsonb_build_array(jsonb_build_array('el pedido queda esperando respuesta y lo ve en su estado',
    (select estado = 'pendiente' and desde = hoy + 20 and hasta = hoy + 24 and texto = 'Viaje.' from dem.pedidos where id = x1)
    and exists (select 1 from jsonb_array_elements(v -> 'estado' -> 'pedidos') p where p ->> 'id' = x1::text and p ->> 'estado' = 'pendiente')));
  v := public.pedido_nuevo(jsonb_build_object('tipo', 'franco', 'desde', hoy + 3));
  select id into x2 from dem.pedidos where persona_id = p_col and tipo = 'franco';
  res := res || jsonb_build_array(jsonb_build_array('un día solo, sin fecha de fin', (select desde = hoy + 3 and hasta = hoy + 3 from dem.pedidos where id = x2)));
  v := public.pedido_nuevo(jsonb_build_object('tipo', 'licencia', 'desde', hoy + 22));
  select id into x3 from dem.pedidos where persona_id = p_col and tipo = 'licencia';
  v := public.pedido_nuevo(jsonb_build_object('tipo', 'cambio', 'desde', hoy + 8, 'texto', 'El martes por el jueves.'));
  select id into x4 from dem.pedidos where persona_id = p_col and tipo = 'cambio';
  begin v := public.sup_pedido(x1, 'aprobar'); e := 'sin error'; exception when others then e := sqlstate; end;
  res := res || jsonb_build_array(jsonb_build_array('un colaborador no responde pedidos', e = 'DEM04'));
  v := public.pedido_cancelar(x2);
  res := res || jsonb_build_array(jsonb_build_array('cancela su pedido', (select estado = 'cancelado' and resuelto_por = p_col from dem.pedidos where id = x2)));
  begin v := public.pedido_cancelar(x2); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('una sola vez', e = 'Ese pedido ya no se puede cancelar.'));

  -- Responder
  perform set_config('request.jwt.claims', como_sup, true);
  begin v := public.pedido_cancelar(x1); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('nadie cancela el pedido de otro', e = 'Ese pedido ya no se puede cancelar.'));
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('supervisión ve los pedidos que esperan respuesta',
    (select count(*) = 3 from jsonb_array_elements(v -> 'pedidos') p where p ->> 'c' = p_col::text and p ->> 'estado' = 'pendiente')));
  v := public.sup_pedido(x1, 'aprobar', 'Que lo disfrutes');
  res := res || jsonb_build_array(jsonb_build_array('al aprobar vacaciones queda cargada la ausencia',
    (select p.estado = 'aprobado' and p.respuesta = 'Que lo disfrutes' and p.resuelto_por = p_sup and l.tipo = 'vacaciones' and l.desde = hoy + 20 and l.hasta = hoy + 24 and l.persona_id = p_col
       from dem.pedidos p join dem.licencias l on l.id = p.licencia_id where p.id = x1)));
  res := res || jsonb_build_array(jsonb_build_array('y queda en el registro',
    exists (select 1 from dem.cambios where que = 'pedido' and autor_id = p_sup and datos ->> 'accion' = 'aprobar' and (datos ->> 'persona')::integer = p_col)));
  begin v := public.sup_pedido(x1, 'rechazar'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('un pedido se responde una sola vez', e = 'Ese pedido ya fue respondido.'));
  begin v := public.sup_pedido(x3, 'aprobar'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('no se aprueba encima de otra ausencia', e = 'Ya tiene una ausencia cargada en esas fechas.'));
  v := public.sup_pedido(x3, 'rechazar', 'Ya estás de vacaciones');
  res := res || jsonb_build_array(jsonb_build_array('se puede no aprobar, con una respuesta',
    (select estado = 'rechazado' and respuesta = 'Ya estás de vacaciones' and licencia_id is null from dem.pedidos where id = x3)));
  v := public.sup_pedido(x4, 'aprobar');
  res := res || jsonb_build_array(jsonb_build_array('un cambio de turno aprobado no carga ninguna ausencia',
    (select estado = 'aprobado' and licencia_id is null from dem.pedidos where id = x4)));
  v := public.pedido_nuevo(jsonb_build_object('tipo', 'franco', 'desde', hoy + 2));
  begin v := public.sup_pedido((select id from dem.pedidos where persona_id = p_sup), 'aprobar'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('nadie responde un pedido propio', e = 'Un pedido tuyo lo responde otra persona de supervisión o administración.'));

  -- La persona ve la respuesta, y la regla del presentismo que le toca, sin el monto
  perform set_config('request.jwt.claims', como_col, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('la persona ve quién le respondió',
    (select p ->> 'estado' = 'aprobado' and p ->> 'quien' = 'Prueba Supervisión' and p ->> 'respuesta' = 'Que lo disfrutes' from jsonb_array_elements(v -> 'pedidos') p where p ->> 'id' = x1::text)
    and (select p ->> 'quien' = '' from jsonb_array_elements(v -> 'pedidos') p where p ->> 'id' = x2::text)));
  res := res || jsonb_build_array(jsonb_build_array('sin categoría no le llega regla de presentismo', v -> 'presentismo' = 'null'::jsonb));
  perform set_config('request.jwt.claims', como_adm, true);
  v := public.admin_sueldos('{"sueldos":{"presMonto":40000,"presFaltas":1,"presTardes":3},"categorias":[{"id":"k1","codigo":"ZZ9","nombre":"Prueba"}]}');
  select id into k from dem.categorias where codigo = 'ZZ9' and activa;
  v := public.admin_sueldos(jsonb_build_object('personasSueldo', jsonb_build_array(jsonb_build_object('id', p_col::text, 'cat', k::text))));
  perform set_config('request.jwt.claims', como_col, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('con categoría le llega solo la regla del presentismo',
    v -> 'presentismo' = '{"faltas":1,"tardes":3}'::jsonb and not (v ? 'sueldos')));

  raise exception 'RESULTADO % pruebas, fallaron: %', jsonb_array_length(res),
    coalesce((select jsonb_agg(x -> 0) from jsonb_array_elements(res) x where (x ->> 1)::boolean is not true), '[]'::jsonb);
end $$;
