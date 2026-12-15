-- Pruebas de 012_superadministrador.sql: nadie más que el superadministrador cambia su cuenta, y él no se da de baja.
-- Sirve con la base en uso: dentro de la transacción la marca pasa a una cuenta de prueba, se crean las otras y todo
-- termina con un error a propósito, así no queda nada guardado y el resultado vuelve en el mensaje
-- ("RESULTADO n pruebas, fallaron: [...]"). Se ejecuta con una sesión de mantenimiento (usuario postgres).
do $$
declare
  res jsonb := '[]'::jsonb;
  v jsonb; e text;
  v_real integer;
  a_sa uuid; a_adm uuid; a_col uuid; p_sa integer; p_adm integer; p_col integer;
  mensaje constant text := 'Los datos del superadministrador se cambian solo desde su propia cuenta.';
begin
  perform set_config('request.jwt.claims', '{}', true);

  -- La base en uso: un solo superadministrador, activo, de administración y la primera cuenta de administración
  res := res || jsonb_build_array(jsonb_build_array('hay un solo superadministrador, activo y de administración',
    (select count(*) = 1 and bool_and(rol = 'admin' and activa) from dem.personas where superadmin)));
  select id into v_real from dem.personas where superadmin;
  res := res || jsonb_build_array(jsonb_build_array('es la primera cuenta de administración',
    v_real = (select id from dem.personas where rol = 'admin' order by creada, id limit 1)));

  -- Cuentas de prueba. Mientras dura la transacción, la marca pasa a una de ellas.
  update dem.personas set superadmin = false where id = v_real;
  a_sa := dem.crear_acceso('99000011', 'clave-prueba-11');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave, superadmin)
  values (a_sa, '99000011', 'Prueba', 'Superadministración', 'admin', true, false, true) returning id into p_sa;
  a_adm := dem.crear_acceso('99000012', 'clave-prueba-12');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_adm, '99000012', 'Prueba', 'Administración', 'admin', true, false) returning id into p_adm;
  a_col := dem.crear_acceso('99000013', 'clave-prueba-13');
  insert into dem.personas (auth_id, dni, nombre, apellido, rol, activa, debe_cambiar_clave)
  values (a_col, '99000013', 'Prueba', 'Colaboradora', 'colaborador', true, true) returning id into p_col;

  -- Otra cuenta de administración no puede tocar al superadministrador
  perform set_config('request.jwt.claims', json_build_object('sub', a_adm, 'role', 'authenticated')::text, true);
  begin v := public.admin_persona(jsonb_build_object('id', p_sa::text, 'dni', '99000011', 'nombre', 'Prueba', 'apellido', 'Superadministración', 'rol', 'admin', 'activa', false)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('otra administración no lo da de baja', e = mensaje));
  begin v := public.admin_persona(jsonb_build_object('id', p_sa::text, 'dni', '99000011', 'nombre', 'Prueba', 'apellido', 'Superadministración', 'rol', 'colaborador')); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni le cambia el rol', e = mensaje));
  begin v := public.admin_persona(jsonb_build_object('id', p_sa::text, 'dni', '99000019', 'nombre', 'Prueba', 'apellido', 'Superadministración', 'rol', 'admin')); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni el DNI con el que ingresa', e = mensaje));
  begin v := public.admin_persona(jsonb_build_object('id', p_sa::text, 'dni', '99000011', 'nombre', 'Otro', 'apellido', 'Nombre', 'rol', 'admin')); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni el nombre', e = mensaje));
  begin v := public.admin_restablecer(p_sa); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni le restablece la clave', e = 'La clave del superadministrador se cambia solo desde su propia cuenta.'));
  begin v := public.admin_telefono(p_sa, 'liberar'); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni le libera el teléfono', e = 'El teléfono del superadministrador se cambia solo desde su propia cuenta.'));
  res := res || jsonb_build_array(jsonb_build_array('el superadministrador sigue igual',
    (select activa and rol = 'admin' and superadmin and dni = '99000011' and nombre = 'Prueba' and not debe_cambiar_clave from dem.personas where id = p_sa)
    and (select email = '99000011@dni.invalid' and extensions.crypt('clave-prueba-11', encrypted_password) = encrypted_password from auth.users where id = a_sa)));
  v := public.admin_persona(jsonb_build_object('id', p_col::text, 'dni', '99000013', 'nombre', 'Otra', 'apellido', 'Colaboradora', 'rol', 'colaborador'));
  res := res || jsonb_build_array(jsonb_build_array('con el resto de las personas sigue pudiendo', (select nombre = 'Otra' from dem.personas where id = p_col)));

  -- La clave inicial nueva no le llega, aunque figurara con la clave pendiente. Las cuentas reales que todavía no
  -- cambiaron la clave quedan fuera de esta prueba, para que su clave no cambie ni dentro de la transacción.
  update dem.personas set debe_cambiar_clave = false where debe_cambiar_clave and id not in (p_sa, p_adm, p_col);
  update dem.personas set debe_cambiar_clave = true where id = p_sa;
  v := public.admin_clave_inicial('otra-inicial-99');
  res := res || jsonb_build_array(jsonb_build_array('la clave inicial nueva no le llega al superadministrador',
    (select extensions.crypt('clave-prueba-11', encrypted_password) = encrypted_password from auth.users where id = a_sa)
    and (select extensions.crypt('otra-inicial-99', encrypted_password) = encrypted_password from auth.users where id = a_col)));
  update dem.personas set debe_cambiar_clave = false where id = p_sa;

  -- La base lo sostiene aunque una función se equivoque
  begin update dem.personas set activa = false where id = p_sa; e := 'sin error'; exception when others then e := sqlstate; end;
  res := res || jsonb_build_array(jsonb_build_array('la base no deja al superadministrador de baja', e = '23514'));
  begin update dem.personas set rol = 'supervisor' where id = p_sa; e := 'sin error'; exception when others then e := sqlstate; end;
  res := res || jsonb_build_array(jsonb_build_array('ni con otro rol', e = '23514'));
  begin update dem.personas set superadmin = true where id = p_adm; e := 'sin error'; exception when others then e := sqlstate; end;
  res := res || jsonb_build_array(jsonb_build_array('ni con dos superadministradores', e = '23505'));

  -- El superadministrador corrige sus datos, pero no se da de baja ni se cambia el rol
  perform set_config('request.jwt.claims', json_build_object('sub', a_sa, 'role', 'authenticated')::text, true);
  v := public.estado();
  res := res || jsonb_build_array(jsonb_build_array('el estado marca al superadministrador',
    (v -> 'yo' ->> 'superadmin')::boolean
    and (select bool_and((x ->> 'superadmin')::boolean = (x ->> 'id' = p_sa::text)) from jsonb_array_elements(v -> 'colabs') x)));
  v := public.admin_persona(jsonb_build_object('id', p_sa::text, 'dni', '99000011', 'nombre', 'Corregido', 'apellido', 'Superadministración', 'rol', 'admin'));
  res := res || jsonb_build_array(jsonb_build_array('el superadministrador corrige su nombre', (select nombre = 'Corregido' and superadmin from dem.personas where id = p_sa)));
  begin v := public.admin_persona(jsonb_build_object('id', p_sa::text, 'dni', '99000011', 'nombre', 'Corregido', 'apellido', 'Superadministración', 'rol', 'admin', 'activa', false)); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('no se da de baja', e = 'El superadministrador no se puede dar de baja ni cambiar de rol.'));
  begin v := public.admin_persona(jsonb_build_object('id', p_sa::text, 'dni', '99000011', 'nombre', 'Corregido', 'apellido', 'Superadministración', 'rol', 'supervisor')); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('ni se cambia el rol', e = 'El superadministrador no se puede dar de baja ni cambiar de rol.'));
  begin v := public.admin_restablecer(p_sa); e := 'sin error'; exception when others then e := sqlerrm; end;
  res := res || jsonb_build_array(jsonb_build_array('su clave se cambia desde Configuración', e = 'Tu propia clave se cambia desde Configuración, con Cambiar clave.'));
  v := public.admin_persona(jsonb_build_object('id', p_adm::text, 'dni', '99000012', 'nombre', 'Prueba', 'apellido', 'Administración', 'rol', 'admin', 'activa', false));
  res := res || jsonb_build_array(jsonb_build_array('y sí puede dar de baja a otra cuenta de administración', (select not activa from dem.personas where id = p_adm)));

  raise exception 'RESULTADO % pruebas, fallaron: %', jsonb_array_length(res),
    coalesce((select jsonb_agg(x -> 0) from jsonb_array_elements(res) x where (x ->> 1)::boolean is not true), '[]'::jsonb);
end $$;
