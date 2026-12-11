-- 2026-12-10 · Pago de órdenes de inventario
--
-- Un pago cubre VARIAS órdenes: se transfieren $400,000 y eso liquida diez
-- órdenes. Por eso el pago es su propia entidad y las órdenes se le cuelgan,
-- en vez de guardar un "pagado" suelto en cada orden.
--
-- El monto que debe una orden es el total de SUS FACTURAS (con IVA), que es
-- lo que de verdad se desembolsa. No se guarda aquí: se calcula al momento
-- de pagar y se congela en payment_items, porque si después se corrige una
-- factura el pago que ya se hizo no cambia.
--
-- "Pagada" no es un estado de la orden: la orden sigue completada. Es la
-- existencia de un renglón en payment_items. Así el ciclo de la orden
-- (pendiente → entregada → completada) y el del dinero no se enredan.

begin;

create table if not exists inventory_order_payments (
  id          uuid primary key default gen_random_uuid(),
  amount      numeric not null check (amount > 0),
  paid_on     date not null default hoy_cdmx(),
  method      text,
  reference   text,
  note        text,
  created_by  uuid references app_users(id),
  created_at  timestamptz not null default now()
);

comment on column inventory_order_payments.amount is
  'Monto del pago. Debe cuadrar con la suma de sus órdenes; la pantalla no deja guardar un descuadre.';

create table if not exists inventory_order_payment_items (
  payment_id uuid not null references inventory_order_payments(id) on delete cascade,
  order_id   uuid not null references inventory_orders(id) on delete restrict,
  -- Monto de la orden AL MOMENTO del pago. Congelado a propósito.
  amount     numeric not null check (amount >= 0),
  primary key (payment_id, order_id)
);

-- Una orden no se paga dos veces. Es la regla que sostiene todo lo demás:
-- sin ella, dos pagos simultáneos podrían liquidar la misma orden.
create unique index if not exists inventory_order_payment_items_orden_unica
  on inventory_order_payment_items (order_id);

create index if not exists inventory_order_payment_items_payment_idx
  on inventory_order_payment_items (payment_id);

alter table inventory_order_payments       enable row level security;
alter table inventory_order_payment_items  enable row level security;

drop policy if exists inventory_order_payments_authenticated_all on inventory_order_payments;
create policy inventory_order_payments_authenticated_all
  on inventory_order_payments for all to authenticated
  using (true) with check (true);

drop policy if exists inventory_order_payment_items_authenticated_all on inventory_order_payment_items;
create policy inventory_order_payment_items_authenticated_all
  on inventory_order_payment_items for all to authenticated
  using (true) with check (true);

commit;

-- Comprobación: ninguna orden pagada dos veces. Debe devolver 0 filas.
--
-- select order_id, count(*) from inventory_order_payment_items
-- group by order_id having count(*) > 1;
