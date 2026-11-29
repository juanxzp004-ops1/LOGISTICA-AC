-- Añade coordenadas geográficas a los pedidos empresariales para permitir
-- la optimización de rutas por cercanía (vecino más cercano) desde la app móvil.
-- Las coordenadas son opcionales: si el geocodificador no resuelve una dirección,
-- el pedido se conserva sin coordenadas y se ordena al final de la ruta.
begin;

alter table public.business_orders
  add column latitude double precision,
  add column longitude double precision;

alter table public.business_orders
  add constraint business_orders_coords_consistent
  check ((latitude is null) = (longitude is null));

commit;
