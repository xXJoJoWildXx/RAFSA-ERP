-- 2026-12-28 · Policies para pagos de administración
--
-- Correr DESPUÉS de 2026-12-28_pago_administracion.sql.
--
-- proveedores_facturas ya tiene sus cuatro policies, y las columnas nuevas
-- las heredan: no hace falta una tabla nueva ni repetirlas. El problema es
-- otro. Las policies de insert y update dejan pasar a 'almacen', porque una
-- factura de proveedor la captura almacén. Un pago de administración (IMSS,
-- SAT) no: ése es trabajo de admin/user, y en la pantalla así está. La base
-- no lo sabía.
--
-- Peor: es_administracion es sólo una bandera, y ponerla en true libera a la
-- fila del requisito de tener proveedor. Sin esto, almacén podía crear pagos
-- de administración y convertir facturas de proveedor en pagos.
--
-- Van como RESTRICTIVE a propósito. Las permissive se suman entre sí (OR);
-- las restrictive se exigen todas (AND). Así se agrega el candado sin tocar
-- las policies que ya existen, y las facturas de proveedor siguen igual:
-- en ellas es_administracion es false y la condición se cumple sola.

begin;

-- ── proveedores_facturas ──

drop policy if exists proveedores_facturas_admin_insert on proveedores_facturas;
create policy proveedores_facturas_admin_insert
  on proveedores_facturas as restrictive for insert to authenticated
  with check (
    not es_administracion
    or current_app_role() = any (array['admin'::text, 'user'::text])
  );

drop policy if exists proveedores_facturas_admin_update on proveedores_facturas;
create policy proveedores_facturas_admin_update
  on proveedores_facturas as restrictive for update to authenticated
  using (
    not es_administracion
    or current_app_role() = any (array['admin'::text, 'user'::text])
  )
  with check (
    not es_administracion
    or current_app_role() = any (array['admin'::text, 'user'::text])
  );

-- El borrado ya era sólo de admin; esto lo deja explícito para que si algún
-- día se abre el delete general, los pagos de administración no se vayan
-- con él.
drop policy if exists proveedores_facturas_admin_delete on proveedores_facturas;
create policy proveedores_facturas_admin_delete
  on proveedores_facturas as restrictive for delete to authenticated
  using (
    not es_administracion
    or current_app_role() = 'admin'::text
  );

-- ── storage: el comprobante ──
-- El modal sube el PDF antes de analizarlo y, si cancelas, lo borra para no
-- dejar basura en el bucket. Pero proveedores_docs_delete es sólo de admin,
-- así que a un 'user' el borrado le fallaba callado y el archivo se quedaba
-- huérfano. Esta policy permite borrar únicamente lo que uno mismo subió,
-- que es exactamente el caso de cancelar, sin dejarle tocar comprobantes
-- ajenos ni los de facturas ya pagadas.
drop policy if exists proveedores_docs_delete_propio on storage.objects;
create policy proveedores_docs_delete_propio
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'proveedores-docs'::text
    and owner = auth.uid()
    and current_app_role() = any (array['admin'::text, 'user'::text])
  );

commit;

-- Comprobación: deben aparecer las tres restrictive en proveedores_facturas
-- y la nueva de storage.
--
-- select tablename, policyname, permissive, cmd
-- from pg_policies
-- where policyname like '%admin_insert%' or policyname like '%admin_update%'
--    or policyname like '%admin_delete%' or policyname = 'proveedores_docs_delete_propio'
-- order by tablename, cmd;
