"use client"

/**
 * Registro del pago de órdenes de inventario.
 *
 * Un pago casi nunca cubre una sola orden: se transfieren $400,000 y eso
 * liquida diez. Por eso el popup arranca por la selección de órdenes y el
 * monto sale de ahí, no al revés.
 *
 * El monto no se escribe: es la suma de lo elegido. Un pago que no empata
 * con sus órdenes deja la cuenta sin forma de cerrarse después, así que en
 * vez de permitir el descuadre y avisarlo, no se permite. Para cambiar el
 * monto se cambia la selección.
 *
 * Lo que debe una orden es el total de SUS FACTURAS, con IVA, que es lo que
 * de verdad sale del banco. El módulo ya obliga a que el CFDI cuadre con el
 * total de la orden con IVA para poder completarla, así que las dos cifras
 * coinciden; se usa la factura porque es el documento que se paga.
 */

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  Banknote, Check, Loader2, Search, X,
} from "lucide-react"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { supabase } from "@/lib/supabaseClient"
import { logActivity } from "@/lib/activityLog"

type OrdenPagable = {
  id: string
  folio: string
  destino: string
  fecha: string
  monto: number
  facturas: number
}

const money = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(n) || 0)

const r2 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100

/** Sin acentos y en minúsculas, para que "gibons" encuentre "GIBBONS". */
const norm = (t: string) =>
  (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()

function hoyISO(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" })
}

export function InventoryPagoModal({
  open,
  onOpenChange,
  onGuardado,
  userId,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onGuardado: () => void
  userId: string | null
}) {
  const [cargando, setCargando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [ordenes, setOrdenes] = useState<OrdenPagable[]>([])
  const [elegidas, setElegidas] = useState<Set<string>>(new Set())
  const [busqueda, setBusqueda] = useState("")

  const [fecha, setFecha] = useState(hoyISO())
  const [metodo, setMetodo] = useState("Transferencia")
  const [referencia, setReferencia] = useState("")
  const [nota, setNota] = useState("")

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      /* Sólo completadas: son las entregadas y facturadas, las únicas que
         tienen un monto cierto que pagar. */
      const [ordRes, pagRes] = await Promise.all([
        supabase
          .from("inventory_orders")
          .select("id, folio, supplier_name, created_at, obras(name), inventory_order_invoices(amount)")
          .eq("status", "completed")
          .order("created_at", { ascending: false }),
        supabase.from("inventory_order_payment_items").select("order_id"),
      ])
      if (ordRes.error) throw ordRes.error
      if (pagRes.error) throw pagRes.error

      const yaPagadas = new Set(
        ((pagRes.data ?? []) as { order_id: string }[]).map((p) => p.order_id),
      )

      const lista: OrdenPagable[] = ((ordRes.data ?? []) as any[])
        .filter((o) => !yaPagadas.has(o.id))
        .map((o) => {
          const facturas = (o.inventory_order_invoices ?? []) as { amount: number }[]
          const obra = Array.isArray(o.obras) ? o.obras[0] : o.obras
          return {
            id: o.id,
            folio: o.folio,
            destino: obra?.name || o.supplier_name || "Sin destino",
            fecha: String(o.created_at ?? "").slice(0, 10),
            monto: r2(facturas.reduce((s, f) => s + (Number(f.amount) || 0), 0)),
            facturas: facturas.length,
          }
        })

      setOrdenes(lista)
    } catch (e: any) {
      console.error(e)
      setError(e?.message || "No se pudieron cargar las órdenes.")
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setElegidas(new Set())
    setBusqueda("")
    setFecha(hoyISO())
    setMetodo("Transferencia")
    setReferencia("")
    setNota("")
    setError(null)
    void cargar()
  }, [open, cargar])

  const visibles = useMemo(() => {
    const q = norm(busqueda.trim())
    if (!q) return ordenes
    return ordenes.filter((o) => norm(o.folio).includes(q) || norm(o.destino).includes(q))
  }, [ordenes, busqueda])

  const suma = useMemo(
    () => r2(ordenes.filter((o) => elegidas.has(o.id)).reduce((s, o) => s + o.monto, 0)),
    [ordenes, elegidas],
  )

  /* El monto ES la suma de lo elegido. No se edita: un pago que no empata
     con sus órdenes deja la cuenta sin forma de cerrarse después, así que en
     lugar de permitir el descuadre y avisarlo, no se permite. Para cambiar
     el monto se cambia la selección. */
  const monto = suma
  const puedeGuardar = elegidas.size > 0 && monto > 0 && !guardando

  function alternar(id: string) {
    setElegidas((prev) => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  function todas() {
    setElegidas((prev) =>
      visibles.every((o) => prev.has(o.id))
        ? new Set([...prev].filter((id) => !visibles.some((o) => o.id === id)))
        : new Set([...prev, ...visibles.map((o) => o.id)]),
    )
  }

  const guardar = async () => {
    if (!puedeGuardar) return
    setGuardando(true)
    setError(null)

    const seleccionadas = ordenes.filter((o) => elegidas.has(o.id))

    const { data: pago, error: errPago } = await supabase
      .from("inventory_order_payments")
      .insert({
        amount: monto,
        paid_on: fecha,
        method: metodo.trim() || null,
        reference: referencia.trim() || null,
        note: nota.trim() || null,
        created_by: userId,
      })
      .select("id")
      .single()

    if (errPago || !pago) {
      console.error(errPago)
      setGuardando(false)
      setError(errPago?.message || "No se pudo registrar el pago.")
      return
    }

    const { error: errItems } = await supabase.from("inventory_order_payment_items").insert(
      seleccionadas.map((o) => ({ payment_id: pago.id, order_id: o.id, amount: o.monto })),
    )

    if (errItems) {
      console.error(errItems)
      /* El pago sin sus órdenes no sirve de nada y ensuciaría la cuenta:
         se deshace. El índice único es lo que suele rechazar aquí, cuando
         alguien más pagó una de estas órdenes mientras el popup estaba
         abierto. */
      await supabase.from("inventory_order_payments").delete().eq("id", pago.id)
      setGuardando(false)
      setError(
        errItems.code === "23505"
          ? "Alguna de estas órdenes ya fue pagada mientras tenías el popup abierto. Vuelve a abrirlo para ver la lista al día."
          : errItems.message || "No se pudieron asociar las órdenes al pago.",
      )
      return
    }

    /* Queda en la bitácora para que la cancelación de un pago no aparezca
       después sin su registro. No se espera: si falla, el pago ya quedó. */
    void logActivity({
      event_type: "inventory.pago_registrado",
      entity_type: "inventory_order_payment",
      entity_id: pago.id,
      entity_label: `${money(monto)} · ${seleccionadas.length} ${seleccionadas.length === 1 ? "orden" : "órdenes"}`,
      metadata: {
        monto,
        ordenes: seleccionadas.length,
        pagado_el: fecha,
        metodo: metodo.trim() || null,
        referencia: referencia.trim() || null,
      },
    }).catch(() => {})

    setGuardando(false)
    onGuardado()
    onOpenChange(false)
  }

  const inputCls =
    "bg-slate-900 border-slate-700 text-slate-200 placeholder:text-slate-600 focus:border-[#0174bd]/60"

  return (
    <Dialog open={open} onOpenChange={(v: boolean) => !guardando && onOpenChange(v)}>
      <DialogContent className="sm:max-w-3xl bg-slate-800 border-slate-700 text-slate-100 max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Banknote className="w-4 h-4 text-emerald-400" />
            Registrar pago
          </DialogTitle>
          <DialogDescription className="text-slate-400">
            Elige las órdenes que cubre este pago. El monto es la suma de lo que elijas.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {/* Buscador */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <Input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por folio o destino…"
                className={`pl-9 ${inputCls}`}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={todas}
              disabled={visibles.length === 0}
              className="cursor-pointer border-slate-600 bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-slate-100 shrink-0"
            >
              {visibles.length > 0 && visibles.every((o) => elegidas.has(o.id))
                ? "Quitar todas"
                : "Elegir todas"}
            </Button>
          </div>

          {/* Lista */}
          <div className="rounded-xl border border-slate-700/60 bg-slate-900/40 overflow-hidden">
            {cargando ? (
              <div className="py-10 text-center text-slate-500">
                <Loader2 className="w-5 h-5 mx-auto mb-2 animate-spin text-slate-600" />
                Cargando órdenes…
              </div>
            ) : visibles.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                {ordenes.length === 0
                  ? "No hay órdenes completadas pendientes de pago."
                  : "Ninguna orden coincide con la búsqueda."}
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-700/40">
                {visibles.map((o) => {
                  const marcada = elegidas.has(o.id)
                  return (
                    <label
                      key={o.id}
                      className={`flex items-center gap-3 px-4 py-2.5 cursor-pointer transition-colors ${
                        marcada ? "bg-[#0174bd]/10" : "hover:bg-slate-700/30"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={marcada}
                        onChange={() => alternar(o.id)}
                        className="w-4 h-4 accent-[#0174bd] cursor-pointer shrink-0"
                      />
                      <span className="font-mono text-xs text-[#4da8e8] w-32 shrink-0">{o.folio}</span>
                      <span className="text-sm text-slate-300 flex-1 truncate">{o.destino}</span>
                      <span className="text-[11px] text-slate-500 shrink-0">{o.fecha}</span>
                      <span className="text-sm font-semibold text-slate-200 w-28 text-right shrink-0">
                        {money(o.monto)}
                      </span>
                    </label>
                  )
                })}
              </div>
            )}
          </div>

          {/* Cuadre */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div
              className={`rounded-lg border p-3 ${
                elegidas.size > 0
                  ? "border-emerald-500/40 bg-emerald-500/10"
                  : "border-slate-700/60 bg-slate-900/40"
              }`}
            >
              <p className="text-[11px] text-slate-500 uppercase tracking-wide">
                Monto del pago · {elegidas.size}{" "}
                {elegidas.size === 1 ? "orden" : "órdenes"}
              </p>
              <p className="text-2xl font-bold text-slate-100 mt-0.5">{money(suma)}</p>
            </div>

            <div className="rounded-lg border border-slate-700/60 bg-slate-900/40 p-3">
              <label className="text-[11px] text-slate-500 uppercase tracking-wide">
                Fecha del pago
              </label>
              <Input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className={`mt-1 h-9 ${inputCls}`}
              />
            </div>
          </div>

          {/* Datos del pago */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-slate-400">Método</label>
              <Input
                value={metodo}
                onChange={(e) => setMetodo(e.target.value)}
                placeholder="Transferencia"
                className={inputCls}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-slate-400">Referencia</label>
              <Input
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
                placeholder="Folio bancario"
                className={inputCls}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-slate-400">Nota (opcional)</label>
            <Input value={nota} onChange={(e) => setNota(e.target.value)} className={inputCls} />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
              <X className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <DialogFooter className="border-t border-slate-700/60 pt-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={guardando}
            className="cursor-pointer border-slate-600 bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-slate-100"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void guardar()}
            disabled={!puedeGuardar}
            className="cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40"
          >
            {guardando ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Guardando…
              </>
            ) : (
              <>
                <Check className="w-4 h-4 mr-2" />
                Registrar pago
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
