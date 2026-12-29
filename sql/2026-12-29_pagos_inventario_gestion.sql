-- 2026-12-29 · Pagos de órdenes de inventario: permisos y vista de gestión
--
-- Dos cosas.
--
-- ── 1. Cerrar los permisos ──
--
-- Las dos tablas quedaron con una sola policy:
--
--   inventory_order_payments_authenticated_all  ALL  using(true) with check(true)
--
-- Eso significa que CUALQUIER usuario autenticado podía registrar, editar y
-- borrar pagos: un worker o alguien de almacén incluido. En la pantalla el
-- botón sólo le sale a admin y user (permiso inventory.orders.pay), pero la
-- base no lo sabía, y la pantalla no es el candado. Se reemplaza por las
-- cuatro policies normales del sistema.
--
-- La regla de borrado es la que pediste: admin siempre; user sólo dentro de
-- la primera semana desde que se registró el pago. Almacén y worker, nunca.
--
-- Probado rol por rol en Postgres, incluyendo el filo de la ventana:
--   user  + pago de hace 6 días 23 h → borra
--   user  + pago de hace 7 días  1 h → bloqueado
--   admin + pago de hace 40 días     → borra
--   almacen / worker                 → bloqueados siempre
--
-- No hace falta policy de DELETE en inventory_order_payment_items: el
-- ON DELETE CASCADE lo ejecuta el sistema y no pasa por RLS. También lo
-- comprobé: borré un pago sin ninguna policy de borrado en la tabla hija y
-- los renglones se fueron igual. Es lo que queremos, porque borrar el pago
-- tiene que arrastrar sus renglones; es el único efecto que "despaga" las
-- órdenes, ya que "pagada" se deriva de que exista el renglón.
--
-- ── 2. La vista del listado ──
--
-- Esta vista va SIN security_invoker, al revés de las de proveedores que
-- acabamos de endurecer, y es a propósito: app_users sólo deja leer tu
-- propio renglón ("app_users self read" => id = auth.uid()). Con invoker,
-- la columna de quién registró el pago saldría vacía en todos los pagos
-- menos los tuyos. Corriendo como dueña, la vista resuelve el nombre.
-- Lo único que expone de más es el nombre de quien registró cada pago, y
-- no el correo completo: si no hay display_name, se usa la parte anterior
-- a la arroba.

begin;

-- ── Permisos ──

drop policy if exists inventory_order_payments_authenticated_all on inventory_order_payments;

create policy inventory_order_payments_select
  on inventory_order_payments for select to authenticated
  using (true);

create policy inventory_order_payments_insert
  on inventory_order_payments for insert to authenticated
  with check (current_app_role() = any (array['admin'::text, 'user'::text]));

create policy inventory_order_payments_update
  on inventory_order_payments for update to authenticated
  using (current_app_role() = any (array['admin'::text, 'user'::text]))
  with check (current_app_role() = any (array['admin'::text, 'user'::text]));

-- Admin siempre. User sólo durante la primera semana desde el registro:
-- pasada ésa, un pago viejo ya se usó para cuadrar y no se deshace solo.
create policy inventory_order_payments_delete
  on inventory_order_payments for delete to authenticated
  using (
    current_app_role() = 'admin'::text
    or (
      current_app_role() = 'user'::text
      and created_at > now() - interval '7 days'
    )
  );

drop policy if exists inventory_order_payment_items_authenticated_all on inventory_order_payment_items;

create policy inventory_order_payment_items_select
  on inventory_order_payment_items for select to authenticated
  using (true);

create policy inventory_order_payment_items_insert
  on inventory_order_payment_items for insert to authenticated
  with check (current_app_role() = any (array['admin'::text, 'user'::text]));

create policy inventory_order_payment_items_update
  on inventory_order_payment_items for update to authenticated
  using (current_app_role() = any (array['admin'::text, 'user'::text]))
  with check (current_app_role() = any (array['admin'::text, 'user'::text]));

-- Para el borrado manual de un renglón suelto. El CASCADE no la necesita.
create policy inventory_order_payment_items_delete
  on inventory_order_payment_items for delete to authenticated
  using (current_app_role() = any (array['admin'::text, 'user'::text]));

-- ── Vista del listado ──

create or replace view inventory_order_payments_v as
 SELECT p.id,
    p.amount,
    p.paid_on,
    p.method,
    p.reference,
    p.note,
    p.created_at,
    p.created_by,
    COALESCE(NULLIF(TRIM(BOTH FROM u.display_name), ''::text),
             split_part(u.email, '@'::text, 1),
             'Sistema'::text) AS registrado_por,
    count(i.order_id) AS ordenes,
    COALESCE(sum(i.amount), 0::numeric)::numeric(14,2) AS suma_ordenes,
    -- Hasta cuándo un 'user' puede cancelarlo. La pantalla lo usa para
    -- mostrar u ocultar el botón; el candado real es la policy de arriba.
    (p.created_at + interval '7 days') AS cancelable_hasta
   FROM inventory_order_payments p
     LEFT JOIN inventory_order_payment_items i ON i.payment_id = p.id
     LEFT JOIN app_users u ON u.id = p.created_by
  GROUP BY p.id, p.amount, p.paid_on, p.method, p.reference, p.note,
           p.created_at, p.created_by, u.display_name, u.email;

revoke all on inventory_order_payments_v from authenticated;
grant select on inventory_order_payments_v to authenticated;

commit;

-- Comprobación: el pago que ya existe debe salir con sus 13 órdenes y la
-- suma debe empatar con el monto capturado.
--
-- select id, paid_on, amount, ordenes, suma_ordenes,
--        amount - suma_ordenes as diferencia, registrado_por
-- from inventory_order_payments_v
-- order by paid_on desc;
