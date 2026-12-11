/**
 * Permisos de la plataforma.
 *
 * Única fuente de verdad de QUIÉN PUEDE QUÉ. Las pantallas no preguntan
 * "¿soy admin?" sino "¿puedo editar el inventario?". La diferencia importa:
 * si preguntaran por el rol, cada permiso nuevo obligaría a tocar las 18
 * pantallas, y al entrar un cuarto rol habría que revisarlas todas otra vez.
 * Así, la regla vive aquí y nada más.
 *
 * Los roles:
 *   admin   → control total
 *   user    → personal de administración: captura y mantiene al día la
 *             información, pero con permisos recortados
 *   almacen → almacén: surte órdenes y sube facturas
 *   worker  → director de obra: asistencia y su obra
 */

export type AppRole = "admin" | "user" | "almacen" | "worker"

/** Capacidades. El nombre dice la acción, no la pantalla. */
export type Capability =
  // ── Inventario ──
  | "inventory.view"
  | "inventory.products.create"
  | "inventory.products.edit"
  | "inventory.products.delete"
  | "inventory.products.import"
  | "inventory.orders.view"
  | "inventory.orders.create"
  | "inventory.orders.delete"
  /** Descargar el reporte de órdenes del periodo: gasto por obra y consumo
   *  de artículos. Es información de costos, no de operación de almacén. */
  | "inventory.orders.report"
  /** Registrar el pago de órdenes de inventario. Admin y Administración. */
  | "inventory.orders.pay"
  // ── Estado de cuenta ──
  /** Borrar pagos y movimientos registrados en meses anteriores.
   *  Sin esta capacidad, sólo se puede tocar lo registrado este mes. */
  | "payments.delete.anyMonth"
  // ── Proveedores ──
  /** Borrar una factura de proveedor. Revierte inventario y tira los
   *  recordatorios: no es captura, es corrección. */
  | "suppliers.invoices.delete"
  /** Borrar un envío a obra. Regresa el material al almacén. */
  | "suppliers.shipments.delete"
  // ── Obras y empresas ──
  /** Borrar una obra: arrastra en cascada estimaciones, facturas, nóminas,
   *  asistencia, documentos y estado de cuenta. Sólo admin. */
  | "obras.delete"
  /** Borrar una empresa, con TODAS sus obras detrás. Sólo admin. */
  | "empresas.delete"
  // ── Nómina ──
  /** La pestaña de Administración: horas extra del personal de oficina.
   *  Es información de sueldos, no de captura diaria. */
  | "nomina.administracion.view"
  /** Escribir el aguinaldo calculado en los expedientes. La base también
   *  lo exige: aguinaldo_aplicar() rechaza a quien no sea admin. */
  | "nomina.aguinaldo.apply"
  /** Borrar una corrida guardada. Es el registro de lo que se pagó esa
   *  semana: se consulta meses después y no se repone. */
  | "nomina.corridas.delete"
  // ── Documentos de obra ──
  /** Eliminar un documento de la obra (contrato, cotización, etc.).
   *  Es de oficina: el director de obra no borra el contrato. */
  | "obra.documents.delete"
  // ── Secciones del panel ──
  | "projects.view"
  | "employees.view"
  | "nomina.view"
  | "suppliers.view"
  | "activities.view"
  | "documents.view"
  /** El tablero financiero de la empresa: resultado, márgenes y egresos
   *  consolidados. Es información de dirección, no de operación. */
  | "finanzas.view"

/**
 * Lo que NO puede cada rol. Se declara por excepción y no por lista blanca
 * a propósito: al agregar una capacidad nueva, nadie se queda sin ella por
 * olvido; el permiso se quita cuando de verdad se quiere quitar.
 */
const DENEGADAS: Record<AppRole, Capability[]> = {
  admin: [],

  // Administración: ve el inventario pero no lo toca. El catálogo de
  // artículos lo mantiene almacén.
  user: [
    "nomina.administracion.view",
    "finanzas.view",
    "obras.delete",
    "empresas.delete",
    "inventory.products.create",
    "inventory.products.edit",
    "inventory.products.delete",
    "inventory.products.import",
    // Cierre de mes: lo registrado en meses pasados ya no se toca
    "payments.delete.anyMonth",
    // Captura facturas, pero corregir un error borrando es de admin
    "suppliers.invoices.delete",
    "suppliers.shipments.delete",
    // Las corridas guardadas son el registro de lo pagado: se consultan
    // meses después y no se reponen. Borrarlas es de admin.
    "nomina.corridas.delete",
  ],

  almacen: [
    "nomina.administracion.view",
    "nomina.aguinaldo.apply",
    "nomina.corridas.delete",
    "finanzas.view",
    // Surte las órdenes; el gasto por obra y su pago son de oficina
    "inventory.orders.report",
    "inventory.orders.pay",
    "obras.delete",
    "empresas.delete",
    "payments.delete.anyMonth",
    "suppliers.invoices.delete",
    "suppliers.shipments.delete",
    "obra.documents.delete",
    "projects.view",
    "employees.view",
    "nomina.view",
    "suppliers.view",
    "activities.view",
    "documents.view",
  ],

  worker: [
    "nomina.administracion.view",
    "nomina.aguinaldo.apply",
    "nomina.corridas.delete",
    "finanzas.view",
    "obras.delete",
    "empresas.delete",
    "payments.delete.anyMonth",
    "suppliers.invoices.delete",
    "suppliers.shipments.delete",
    "obra.documents.delete",
    "inventory.view",
    "inventory.products.create",
    "inventory.products.edit",
    "inventory.products.delete",
    "inventory.products.import",
    "inventory.orders.view",
    "inventory.orders.create",
    "inventory.orders.delete",
    "inventory.orders.report",
    "inventory.orders.pay",
    "projects.view",
    "employees.view",
    "nomina.view",
    "suppliers.view",
    "activities.view",
    "documents.view",
  ],
}

/** ¿Este rol puede hacer esto? Sin rol (sesión cargando) → no. */
export function can(role: string | null | undefined, cap: Capability): boolean {
  const r = String(role ?? "").toLowerCase() as AppRole
  if (!r) return false
  const denegadas = DENEGADAS[r]
  if (!denegadas) return false // rol desconocido: nada, por seguridad
  return !denegadas.includes(cap)
}

/** Varias capacidades a la vez: todas deben cumplirse. */
export function canAll(role: string | null | undefined, caps: Capability[]): boolean {
  return caps.every((c) => can(role, c))
}

/** Panel al que pertenece cada rol. */
export function homePathFor(role: string | null | undefined): string {
  switch (String(role ?? "").toLowerCase()) {
    case "admin":
      return "/admin"
    case "user":
      return "/user"
    case "almacen":
      return "/almacen"
    case "worker":
      return "/worker"
    default:
      return "/login"
  }
}
