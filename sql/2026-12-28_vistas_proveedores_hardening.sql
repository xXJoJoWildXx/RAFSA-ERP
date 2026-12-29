-- 2026-12-28 · Vistas de proveedores: security_invoker y permisos
--
-- Las vistas NO aceptan policies. Comprobado en Postgres:
--
--   alter table proveedores_facturas_pago_v enable row level security;
--     ERROR: ALTER action ENABLE ROW SECURITY cannot be performed on
--            relation "..."  DETAIL: This operation is not supported for views.
--
--   create policy p on proveedores_facturas_pago_v for select ...;
--     ERROR: "proveedores_facturas_pago_v" is not a table
--
-- Lo que sí se controla en una vista son dos cosas, y las dos estaban flojas.
--
-- 1) security_invoker. Las dos vistas son de postgres y corren con SUS
--    permisos, no con los de quien consulta: se saltan el RLS de las tablas
--    de abajo. Hoy no cambia nada, porque todos los select de esas tablas
--    son 'true' (lo verifiqué una por una: facturas, items, pagos,
--    proveedores, obras, entidades, envíos, renglones, productos, rentas).
--    Pero el día que se restrinja cualquiera de ellas, la vista seguiría
--    entregando todo y la restricción no serviría de nada. Esto no arregla
--    una fuga de hoy; evita una de mañana.
--
--    Verifiqué que es seguro prenderlo: ninguna ruta de app/api consulta
--    estas vistas, los seis consumidores usan el cliente del navegador con
--    sesión (rol authenticated), y 'anon' no tiene ningún permiso sobre
--    ellas, así que no hay lectura que se pueda quedar vacía.
--
-- 2) Los permisos. authenticated tenía INSERT, UPDATE, DELETE y TRUNCATE
--    sobre las dos. No son explotables (una tiene JOINs y la otra un UNION,
--    así que Postgres no las considera actualizables), pero son permisos
--    que nadie usa y que no deberían estar.

begin;

alter view proveedores_facturas_pago_v set (security_invoker = on);
alter view proveedores_egresos_por_obra set (security_invoker = on);

revoke all on proveedores_facturas_pago_v from authenticated;
grant select on proveedores_facturas_pago_v to authenticated;

revoke all on proveedores_egresos_por_obra from authenticated;
grant select on proveedores_egresos_por_obra to authenticated;

commit;

-- Comprobación. Las dos deben decir security_invoker = on y, en permisos,
-- sólo SELECT para authenticated.
--
-- select c.relname,
--        (select option_value from pg_options_to_table(c.reloptions)
--         where option_name='security_invoker') as security_invoker
-- from pg_class c join pg_namespace n on n.oid=c.relnamespace
-- where n.nspname='public'
--   and c.relname in ('proveedores_facturas_pago_v','proveedores_egresos_por_obra');
--
-- select table_name, privilege_type from information_schema.role_table_grants
-- where table_schema='public' and grantee='authenticated'
--   and table_name in ('proveedores_facturas_pago_v','proveedores_egresos_por_obra')
-- order by 1,2;
--
-- Y que las pantallas de Proveedores (Facturas, Finanzas, Directorio, el
-- detalle del proveedor) y el tab de Egresos de una obra sigan cargando.
