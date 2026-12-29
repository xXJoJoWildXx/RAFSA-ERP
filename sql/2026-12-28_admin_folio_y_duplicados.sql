-- 2026-12-28 · Pagos de administración: folio del documento y candado de duplicados
--
-- Correr DESPUÉS de 2026-12-28_pago_administracion.sql.
--
-- El folio que se muestra es el NOMBRE DEL ARCHIVO, y eso lo puede cambiar
-- cualquiera: basta renombrar el PDF para volver a subir el mismo pago. El
-- documento, en cambio, trae un número propio que no se puede tocar. En los
-- comprobantes de la empresa aparece con distintos nombres:
--
--   · recibo SUA-SIPARE de Banamex → "número de autorización" (396459),
--     "Folio SUA" (521415) y la línea de captura
--   · acuse del SAT               → "número de operación" (261750163021)
--
-- Lo comprobé en los comprobantes reales: entre dos recibos del mismo mes,
-- los tres números cambian. Sirven como identidad del documento.
--
-- Por eso el candado va en dos niveles, con dos índices separados:
--
--   1. folio_documento — el número del propio documento. Caza el mismo pago
--      aunque le cambien el nombre al archivo. Es el candado de verdad.
--
--   2. folio — el nombre del archivo. Caza el descuido común (subir dos
--      veces el mismo PDF) y además evita dos renglones con el mismo folio
--      a la vista, que confundiría a quien revisa.
--
-- Los dos excluyen las canceladas: si un pago se cancela, el documento se
-- tiene que poder volver a cargar.
--
-- folio_documento admite NULL a propósito. Si la IA no logra leer el número
-- (un escaneo malo), el pago se registra igual y queda el candado del nombre
-- del archivo. Bloquear la carga por eso dejaría un pago real sin registrar,
-- que es peor que un duplicado posible. Los NULL no chocan entre sí en un
-- índice único, así que varios sin número conviven sin problema.

begin;

alter table proveedores_facturas
  add column if not exists folio_documento text;

comment on column proveedores_facturas.folio_documento is
  'Pagos de administración: el número del propio documento (autorización, folio SUA, número de operación). Extraído por IA. Es la identidad real del comprobante, a diferencia del nombre del archivo.';

-- Mismo documento, aunque le hayan cambiado el nombre al archivo.
create unique index if not exists proveedores_facturas_admin_folio_doc_uidx
  on proveedores_facturas (lower(btrim(folio_documento)))
  where es_administracion
    and folio_documento is not null
    and btrim(folio_documento) <> ''
    and status <> 'cancelada';

-- Mismo archivo. btrim + lower para que "SUA_OCT.pdf" y "sua_oct .pdf" no
-- se cuelen como dos.
create unique index if not exists proveedores_facturas_admin_folio_uidx
  on proveedores_facturas (lower(btrim(folio)))
  where es_administracion
    and folio is not null
    and btrim(folio) <> ''
    and status <> 'cancelada';

commit;

-- Comprobación. Si alguna devuelve filas, hay duplicados PREVIOS que los
-- índices no habrían dejado crear; hay que resolverlos antes de que el
-- create index corra (si falla, es por esto).
--
-- select lower(btrim(folio_documento)) as folio_doc, count(*)
-- from proveedores_facturas
-- where es_administracion and folio_documento is not null
--   and btrim(folio_documento) <> '' and status <> 'cancelada'
-- group by 1 having count(*) > 1;
--
-- select lower(btrim(folio)) as folio, count(*)
-- from proveedores_facturas
-- where es_administracion and folio is not null
--   and btrim(folio) <> '' and status <> 'cancelada'
-- group by 1 having count(*) > 1;
