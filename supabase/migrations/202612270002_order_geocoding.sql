-- Añade latitud/longitud opcionales a la creación/edición de pedidos empresariales
-- para que el destino quede geolocalizado y el dashboard pueda dibujarlo en el mapa.
begin;

create or replace function public.create_business_order(
  p_company uuid, p_customer_name text, p_customer_phone text, p_address text, p_neighborhood text, p_city text,
  p_instructions text, p_description text, p_amount numeric, p_method public.payment_method, p_payment public.payment_status,
  p_latitude double precision default null, p_longitude double precision default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_limit int; v_count int; v_lat double precision := p_latitude; v_lng double precision := p_longitude;
begin
  if not public.is_company_admin(p_company) then raise exception 'No autorizado' using errcode='42501'; end if;
  if (v_lat is null) <> (v_lng is null) then v_lat := null; v_lng := null; end if;
  v_limit := public.company_plan_limit(p_company, 'orders');
  if v_limit is not null then
    select count(*) into v_count from public.business_orders where company_id = p_company and created_at >= date_trunc('month', now());
    if v_count >= v_limit then raise exception 'LIMIT_REACHED: alcanzaste el límite mensual de pedidos de tu plan' using errcode='P0001'; end if;
  end if;
  insert into public.business_orders(company_id, customer_name, customer_phone, address, neighborhood, city, delivery_instructions, description, amount_to_collect, payment_method, payment_status, latitude, longitude, created_by, updated_by)
  values(p_company, trim(p_customer_name), trim(p_customer_phone), trim(p_address), nullif(trim(p_neighborhood), ''), trim(p_city), p_instructions, trim(p_description), p_amount, p_method, p_payment, v_lat, v_lng, auth.uid(), auth.uid()) returning id into v_id;
  insert into public.business_order_events(company_id, order_id, actor_user_id, event_type, new_status) values(p_company, v_id, auth.uid(), 'created', 'pending');
  return v_id;
end; $$;

create or replace function public.edit_business_order(
  p_order uuid, p_customer_name text, p_customer_phone text, p_address text, p_neighborhood text, p_city text,
  p_instructions text, p_description text, p_amount numeric, p_method public.payment_method, p_payment public.payment_status,
  p_latitude double precision default null, p_longitude double precision default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_status public.order_status; v_before jsonb; v_after jsonb; v_lat double precision := p_latitude; v_lng double precision := p_longitude;
begin
  select company_id, status, to_jsonb(b) into v_company, v_status, v_before from public.business_orders b where id = p_order for update;
  if v_company is null or not public.is_company_admin(v_company) then raise exception 'No autorizado' using errcode='42501'; end if;
  if v_status in ('delivered', 'not_delivered', 'cancelled') then raise exception 'Pedido cerrado'; end if;
  if (v_lat is null) <> (v_lng is null) then v_lat := null; v_lng := null; end if;
  update public.business_orders
     set customer_name = trim(p_customer_name), customer_phone = trim(p_customer_phone), address = trim(p_address),
         neighborhood = nullif(trim(p_neighborhood), ''), city = trim(p_city), delivery_instructions = p_instructions,
         description = trim(p_description), amount_to_collect = p_amount, payment_method = p_method, payment_status = p_payment,
         latitude = v_lat, longitude = v_lng, updated_by = auth.uid()
   where id = p_order returning to_jsonb(business_orders) into v_after;
  insert into public.business_order_events(company_id, order_id, actor_user_id, event_type, details) values(v_company, p_order, auth.uid(), 'edited', jsonb_build_object('before', v_before, 'after', v_after));
end; $$;

commit;
