-- La pantalla de la sede confirma a la vista cada fichaje hecho con su código: cada pocos segundos pregunta qué
-- marcas entraron en su sede desde la última que vio. Devuelve solo el tipo y la hora, sin nombres.
create or replace function public.pantalla_ultimo(p_token text, p_desde bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t dem.pantallas;
  v_desde timestamptz := greatest(to_timestamp(coalesce(p_desde, 0) / 1000.0), dem.reloj() - interval '2 minutes');
begin
  select * into t from dem.pantallas where token_hash = dem.huella(coalesce(p_token, '')) and not revocada;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta pantalla ya no está vinculada.');
  end if;
  return jsonb_build_object('ok', true, 'marcas', (
    select coalesce(jsonb_agg(jsonb_build_object('tipo', x.tipo, 'ts', floor(extract(epoch from x.momento) * 1000)::bigint) order by x.momento), '[]'::jsonb)
      from (select m.tipo, m.momento
              from dem.marcas m join dem.jornadas j on j.id = m.jornada_id
             where j.sede_id = t.sede_id and m.via in ('qr', 'codigo') and not m.anulada and m.momento > v_desde
             order by m.momento desc limit 5) x));
end $$;

revoke all on function public.pantalla_ultimo(text, bigint) from public;
grant execute on function public.pantalla_ultimo(text, bigint) to anon, authenticated;
