-- 2026-12-28 · Pagos de administración
--
-- Los pagos de administración (IMSS/SUA, SAT, servicios de la empresa) viven
-- en proveedores_facturas junto con las facturas de proveedor, no en una
-- tabla aparte. La razón es práctica: así heredan tal cual el registro de
-- pagos, el saldo, el vencimiento y la pantalla de Facturas. Lo único que
-- los distingue es la bandera es_administracion.
--
-- Dos cosas que hay que abrir para que quepan:
--
--   1. proveedor_id pasa a ser opcional. Un pago al IMSS no tiene proveedor
--      en el directorio, y meterlo como uno ensuciaría el catálogo y los
--      reportes por proveedor. El CHECK amarra que sólo un pago de
--      administración puede ir sin proveedor.
--
--   2. obra_id en la factura. En las facturas de proveedor la obra vive en
--      cada partida, porque una factura puede repartirse entre varias. Un
--      pago de administración no tiene partidas: o es gasto general (sin
--      obra) o es de UNA obra. Por eso va en la factura.

begin;

-- ── 1) Columnas nuevas ──
alter table proveedores_facturas
  alter column proveedor_id drop not null;

alter table proveedores_facturas
  add column if not exists es_administracion boolean not null default false;

alter table proveedores_facturas
  add column if not exists obra_id uuid references obras(id) on delete set null;

comment on column proveedores_facturas.es_administracion is
  'Pago de administración (IMSS, SAT, servicios). No tiene proveedor del directorio.';
comment on column proveedores_facturas.obra_id is
  'Sólo pagos de administración: la obra a la que se carga. NULL = gasto general.';

-- Sin proveedor sólo se vale si es pago de administración.
alter table proveedores_facturas
  drop constraint if exists proveedores_facturas_proveedor_o_admin;
alter table proveedores_facturas
  add constraint proveedores_facturas_proveedor_o_admin
  check (proveedor_id is not null or es_administracion);

-- Una obra cargada sólo tiene sentido en un pago de administración: en una
-- factura de proveedor la obra la llevan las partidas.
alter table proveedores_facturas
  drop constraint if exists proveedores_facturas_obra_solo_admin;
alter table proveedores_facturas
  add constraint proveedores_facturas_obra_solo_admin
  check (obra_id is null or es_administracion);

create index if not exists proveedores_facturas_admin_idx
  on proveedores_facturas (es_administracion) where es_administracion;

create index if not exists proveedores_facturas_obra_idx
  on proveedores_facturas (obra_id) where obra_id is not null;

-- ── 2) Vista de la pantalla de Facturas ──
-- El JOIN a proveedores pasa a LEFT: con INNER, un pago de administración
-- (sin proveedor) desaparecería de la lista sin avisar.
create or replace view proveedores_facturas_pago_v as
 SELECT f.id,
    f.proveedor_id,
    COALESCE(pr.razon_social, 'Administración'::text) AS proveedor,
    COALESCE(pr.nombre_comercial, pr.razon_social, 'Administración'::text) AS proveedor_corto,
    f.entidad_propia_id,
    ep.nombre_corto AS entidad_propia,
    f.serie,
    f.folio,
    COALESCE(NULLIF(TRIM(BOTH FROM concat_ws('-'::text, f.serie, f.folio)), ''::text), 'sin folio'::text) AS folio_completo,
    f.uuid_fiscal,
    f.fecha,
    f.moneda,
    f.total,
    f.monto_pagado,
    f.saldo,
    f.estado_pago,
    f.pagada_at,
    f.fecha_vencimiento,
    f.status,
        CASE
            WHEN f.fecha_vencimiento IS NULL THEN NULL::integer
            ELSE f.fecha_vencimiento - timezone('America/Mexico_City'::text, now())::date
        END AS dias_restantes,
        CASE
            WHEN f.estado_pago = 'pagada'::text THEN 'pagada'::text
            WHEN f.fecha_vencimiento IS NULL THEN 'sin_fecha'::text
            WHEN f.fecha_vencimiento < timezone('America/Mexico_City'::text, now())::date THEN 'vencida'::text
            WHEN f.fecha_vencimiento = timezone('America/Mexico_City'::text, now())::date THEN 'vence_hoy'::text
            WHEN f.fecha_vencimiento <= (timezone('America/Mexico_City'::text, now())::date + 5) THEN 'por_vencer'::text
            ELSE 'en_tiempo'::text
        END AS estado_vencimiento,
    ( SELECT count(*) AS count
           FROM proveedores_facturas_pagos p
          WHERE p.factura_id = f.id) AS num_pagos,
    ( SELECT max(p.fecha_pago) AS max
           FROM proveedores_facturas_pagos p
          WHERE p.factura_id = f.id) AS ultimo_pago_at,
    -- Columnas nuevas AL FINAL: CREATE OR REPLACE VIEW sólo permite
    -- agregarlas ahí. Intercaladas, la sentencia se rechaza.
    f.es_administracion,
    f.obra_id,
    ob.name AS obra
   FROM proveedores_facturas f
     LEFT JOIN proveedores pr ON pr.id = f.proveedor_id
     LEFT JOIN proveedores_entidades_propias ep ON ep.id = f.entidad_propia_id
     LEFT JOIN obras ob ON ob.id = f.obra_id
  WHERE f.status <> 'cancelada'::text;

-- ── 3) Egresos por obra: cuarta fuente ──
-- Un pago de administración asignado a una obra es gasto de esa obra y debe
-- verse junto al material, las rentas y los servicios. Entra con su propio
-- concepto_tipo, 'administracion', para poder separarlo en los reportes.
create or replace view proveedores_egresos_por_obra as
 SELECT e.obra_id,
    o.name AS obra,
    'material'::text AS concepto_tipo,
    pr.id AS proveedor_id,
    pr.razon_social AS proveedor,
    e.fecha,
    e.folio AS referencia,
    p.descripcion,
    i.cantidad,
    i.costo_unitario,
    i.importe
   FROM proveedores_envios_items i
     JOIN proveedores_envios e ON e.id = i.envio_id
     JOIN proveedores_productos p ON p.id = i.producto_id
     JOIN proveedores pr ON pr.id = p.proveedor_id
     JOIN obras o ON o.id = e.obra_id
  WHERE e.status = 'enviado'::text
UNION ALL
 SELECT re.obra_id,
    o.name AS obra,
    'renta'::text AS concepto_tipo,
    pr.id AS proveedor_id,
    pr.razon_social AS proveedor,
    COALESCE(re.en_obra_desde, re.periodo_inicio, f.fecha::date) AS fecha,
    COALESCE(NULLIF(TRIM(BOTH FROM concat_ws('-'::text, f.serie, f.folio)), ''::text), re.contrato) AS referencia,
    re.descripcion,
    1::numeric(14,3) AS cantidad,
    re.importe::numeric(14,4) AS costo_unitario,
    re.importe
   FROM proveedores_rentas re
     JOIN proveedores pr ON pr.id = re.proveedor_id
     JOIN obras o ON o.id = re.obra_id
     LEFT JOIN proveedores_facturas_items it ON it.id = re.factura_item_id
     LEFT JOIN proveedores_facturas f ON f.id = it.factura_id
  WHERE re.obra_id IS NOT NULL AND re.status <> 'cancelada'::text
UNION ALL
 SELECT it.obra_id,
    o.name AS obra,
    'servicio'::text AS concepto_tipo,
    pr.id AS proveedor_id,
    pr.razon_social AS proveedor,
    f.fecha::date AS fecha,
    COALESCE(f.serie, ''::text) || COALESCE(f.folio, ''::text) AS referencia,
    it.descripcion,
    it.cantidad::numeric(14,3) AS cantidad,
    it.valor_unitario AS costo_unitario,
    it.importe
   FROM proveedores_facturas_items it
     JOIN proveedores_facturas f ON f.id = it.factura_id
     JOIN proveedores pr ON pr.id = f.proveedor_id
     JOIN obras o ON o.id = it.obra_id
  WHERE it.kind = 'service'::text AND it.obra_id IS NOT NULL AND f.status = 'procesada'::text
UNION ALL
 SELECT f.obra_id,
    o.name AS obra,
    'administracion'::text AS concepto_tipo,
    NULL::uuid AS proveedor_id,
    'Administración'::text AS proveedor,
    f.fecha::date AS fecha,
    COALESCE(f.folio, 'sin folio'::text) AS referencia,
    COALESCE(NULLIF(TRIM(BOTH FROM f.notas), ''::text), 'Pago de administración'::text) AS descripcion,
    1::numeric(14,3) AS cantidad,
    f.total::numeric(14,4) AS costo_unitario,
    -- El cast NO es cosmético: la vista ya declara importe numeric(14,2) y
    -- proveedores_facturas.total es numeric sin precisión. Sin esto el UNION
    -- cambia el tipo de la columna y CREATE OR REPLACE se rechaza.
    f.total::numeric(14,2) AS importe
   FROM proveedores_facturas f
     JOIN obras o ON o.id = f.obra_id
  WHERE f.es_administracion AND f.obra_id IS NOT NULL AND f.status <> 'cancelada'::text;

commit;

-- Comprobaciones. Las dos deben devolver 0 filas.
--
-- Facturas sin proveedor que no sean de administración:
-- select id from proveedores_facturas
-- where proveedor_id is null and not es_administracion;
--
-- Obra cargada en una factura de proveedor:
-- select id from proveedores_facturas
-- where obra_id is not null and not es_administracion;
