-- Índices para las relaciones que no tenían (lo marcó el revisor de rendimiento de Supabase). Con pocas personas no se
-- nota; con cientos de fichajes por día, cada consulta por sede, persona o autor tendría que recorrer la tabla entera, y
-- también cada vez que se cambia o se borra la fila a la que apuntan. No cambian ningún dato.

create index if not exists asignaciones_sede_id_idx on dem.asignaciones (sede_id);
create index if not exists bitacora_autor_id_idx on dem.bitacora (autor_id);
create index if not exists bitacora_jornada_id_idx on dem.bitacora (jornada_id);
create index if not exists cambios_autor_id_idx on dem.cambios (autor_id);
create index if not exists franjas_sede_id_idx on dem.franjas (sede_id);
create index if not exists jornadas_licencia_id_idx on dem.jornadas (licencia_id);
-- Por sede y día: lo que buscan la pantalla de la sede, los avisos de ausencia y el tablero.
create index if not exists jornadas_sede_id_f_idx on dem.jornadas (sede_id, f);
create index if not exists marcas_autor_id_idx on dem.marcas (autor_id);
create index if not exists marcas_comparte_con_idx on dem.marcas (comparte_con);
create index if not exists marcas_dispositivo_id_idx on dem.marcas (dispositivo_id);
create index if not exists marcas_persona_id_idx on dem.marcas (persona_id);
create index if not exists novedades_persona_id_idx on dem.novedades (persona_id);
create index if not exists novedades_sede_id_idx on dem.novedades (sede_id);
create index if not exists pantallas_sede_id_idx on dem.pantallas (sede_id);
create index if not exists personas_categoria_id_idx on dem.personas (categoria_id);
create index if not exists vinculos_creado_por_idx on dem.vinculos (creado_por);
create index if not exists vinculos_sede_id_idx on dem.vinculos (sede_id);
