/**
 * Datos de un pago de órdenes de inventario para su comprobante.
 *
 * Vive aparte del PDF y del Excel porque los dos piden exactamente lo mismo
 * y la consulta no es trivial: el pago, sus renglones, y de cada renglón la
 * orden con su obra. Tenerla dos veces garantizaba que un día dijeran cosas
 * distintas.
 */

import { supabase } from "@/lib/supabaseClient"

export type PagoOrdenDoc = {
  folio: string | null
  obra: string | null
  proveedor: string | null
  fecha: string | null
  importe: number
}

export type PagoConOrdenes = {
  id: string
  monto: number
  pagadoEl: string
  metodo: string | null
  referencia: string | null
  nota: string | null
  registradoPor: string
  registradoEl: string
  ordenes: PagoOrdenDoc[]
  sumaOrdenes: number
  /** monto - sumaOrdenes. Distinto de cero significa que el pago no empata
   *  con lo que cubren sus órdenes, y el documento lo tiene que decir. */
  diferencia: number
}

const n = (v: unknown) => Number(v) || 0
const r2 = (v: number) => Math.round(v * 100) / 100

export async function cargarPagoConOrdenes(pagoId: string): Promise<PagoConOrdenes> {
  const [cab, det] = await Promise.all([
    supabase
      .from("inventory_order_payments_v")
      .select("*")
      .eq("id", pagoId)
      .single(),
    supabase
      .from("inventory_order_payment_items")
      .select("order_id, amount, inventory_orders(folio, supplier_name, created_at, obras(name))")
      .eq("payment_id", pagoId),
  ])

  if (cab.error) throw new Error(cab.error.message)
  if (det.error) throw new Error(det.error.message)
  if (!cab.data) throw new Error("El pago ya no existe.")

  const p = cab.data as any

  const ordenes: PagoOrdenDoc[] = ((det.data ?? []) as any[]).map((row) => {
    // PostgREST devuelve la relación como objeto o como arreglo según el
    // caso; hay que aguantar las dos.
    const o = Array.isArray(row.inventory_orders) ? row.inventory_orders[0] : row.inventory_orders
    const ob = Array.isArray(o?.obras) ? o.obras[0] : o?.obras
    return {
      folio: o?.folio ?? null,
      obra: ob?.name ?? null,
      proveedor: o?.supplier_name ?? null,
      fecha: o?.created_at ?? null,
      importe: r2(n(row.amount)),
    }
  })

  ordenes.sort((a, b) => (a.folio ?? "").localeCompare(b.folio ?? "", "es", { numeric: true }))

  const monto = r2(n(p.amount))
  const sumaOrdenes = r2(ordenes.reduce((s, x) => s + x.importe, 0))

  return {
    id: p.id,
    monto,
    pagadoEl: p.paid_on,
    metodo: p.method ?? null,
    referencia: p.reference ?? null,
    nota: p.note ?? null,
    registradoPor: p.registrado_por ?? "Sistema",
    registradoEl: p.created_at,
    ordenes,
    sumaOrdenes,
    diferencia: r2(monto - sumaOrdenes),
  }
}

/** Nombre del archivo. Lleva la fecha y la referencia cuando la hay, para
 *  que dos comprobantes del mismo día no se pisen en la carpeta. */
export function nombreArchivoPago(p: PagoConOrdenes, ext: "pdf" | "xlsx"): string {
  const ref = (p.referencia ?? "").replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "")
  return `RAFSA_pago_ordenes_${p.pagadoEl}${ref ? `_${ref}` : ""}.${ext}`
}
