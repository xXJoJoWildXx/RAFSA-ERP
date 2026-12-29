"use client"

/**
 * Pagos de órdenes de inventario.
 *
 * Un pago casi nunca es de una orden: se le transfiere al proveedor una
 * cantidad que cubre diez o quince. En la pantalla de Órdenes eso se veía
 * sólo como una marca de "pagada" en cada renglón, y el pago en sí —el
 * movimiento de dinero que hay que cuadrar contra el banco— no existía en
 * ningún lado. Aquí sí: cada renglón es un pago, y al abrirlo están las
 * órdenes que cubrió.
 *
 * Cancelar un pago borra su registro, y como el estado "pagada" de una orden
 * se deriva de que exista el renglón del pago, las órdenes vuelven solas a
 * quedar por pagar. No hay bandera que limpiar aparte.
 */

import { Fragment, useState, useMemo, useEffect, useCallback } from "react"
import { supabase } from "@/lib/supabaseClient"
import { useAuth } from "@/lib/auth-context"
import { logActivity } from "@/lib/activityLog"
import { can } from "@/lib/permissions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import { formatCurrency, formatDate } from "@/lib/inventory"
import { generateInventoryPagoPdf } from "@/lib/inventoryPagoPdf"
import { generateInventoryPagoExcel } from "@/lib/inventoryPagoExcel"
import type { PagoConOrdenes } from "@/lib/inventoryPagoDoc"
import { cargarPagoConOrdenes } from "@/lib/inventoryPagoDoc"
import {
  Banknote, Search, Loader2, ChevronDown, Trash2, FileText, FileSpreadsheet,
  AlertTriangle, Building2, HardHat, Receipt, CalendarDays, X,
} from "lucide-react"

type PagoFila = {
  id: string
  amount: number
  paid_on: string
  method: string | null
  reference: string | null
  note: string | null
  created_at: string
  registrado_por: string
  ordenes: number
  suma_ordenes: number
  cancelable_hasta: string
}

type OrdenDelPago = {
  order_id: string
  amount: number
  folio: string | null
  proveedor: string | null
  obra: string | null
  fecha: string | null
}

/** Los campos de PostgrestError no son enumerables: console.error imprime {}. */
const detalle = (e: any) =>
  e?.message || e?.details || e?.hint || e?.code || "error desconocido"

const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  })

export function InventoryPagos({ headerRight }: { headerRight?: React.ReactNode }) {
  const { user } = useAuth()
  const puedePagar = can(user?.role, "inventory.orders.pay")

  const [pagos, setPagos] = useState<PagoFila[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [busqueda, setBusqueda] = useState("")

  const [abierto, setAbierto] = useState<string | null>(null)
  const [ordenes, setOrdenes] = useState<Record<string, OrdenDelPago[]>>({})
  const [cargandoOrdenes, setCargandoOrdenes] = useState(false)

  const [porCancelar, setPorCancelar] = useState<PagoFila | null>(null)
  const [cancelando, setCancelando] = useState(false)
  const [descargando, setDescargando] = useState<string | null>(null)

  // ── carga ──
  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    const { data, error: e } = await supabase
      .from("inventory_order_payments_v")
      .select("*")
      .order("paid_on", { ascending: false })
      .order("created_at", { ascending: false })
    if (e) setError(`No se pudieron cargar los pagos: ${detalle(e)}`)
    setPagos(
      ((data ?? []) as any[]).map((p) => ({
        ...p,
        amount: Number(p.amount) || 0,
        ordenes: Number(p.ordenes) || 0,
        suma_ordenes: Number(p.suma_ordenes) || 0,
      })),
    )
    setCargando(false)
  }, [])

  useEffect(() => { void cargar() }, [cargar])

  /** Las órdenes de un pago se piden al abrirlo, no antes: son catorce
   *  consultas que casi nadie despliega. */
  const abrir = useCallback(
    async (id: string) => {
      if (abierto === id) { setAbierto(null); return }
      setAbierto(id)
      if (ordenes[id]) return
      setCargandoOrdenes(true)
      const { data, error: e } = await supabase
        .from("inventory_order_payment_items")
        .select("order_id, amount, inventory_orders(folio, supplier_name, created_at, obras(name))")
        .eq("payment_id", id)
      if (e) {
        setError(`No se pudieron cargar las órdenes del pago: ${detalle(e)}`)
        setCargandoOrdenes(false)
        return
      }
      const filas: OrdenDelPago[] = ((data ?? []) as any[]).map((r) => {
        const o = Array.isArray(r.inventory_orders) ? r.inventory_orders[0] : r.inventory_orders
        const ob = Array.isArray(o?.obras) ? o.obras[0] : o?.obras
        return {
          order_id: r.order_id,
          amount: Number(r.amount) || 0,
          folio: o?.folio ?? null,
          proveedor: o?.supplier_name ?? null,
          obra: ob?.name ?? null,
          fecha: o?.created_at ?? null,
        }
      })
      filas.sort((a, b) => (a.folio ?? "").localeCompare(b.folio ?? "", "es", { numeric: true }))
      setOrdenes((m) => ({ ...m, [id]: filas }))
      setCargandoOrdenes(false)
    },
    [abierto, ordenes],
  )

  // ── filtro ──
  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    if (!q) return pagos
    return pagos.filter((p) =>
      [p.reference, p.method, p.note, p.registrado_por, p.paid_on, String(p.amount)]
        .some((v) => (v ?? "").toString().toLowerCase().includes(q)),
    )
  }, [pagos, busqueda])

  const totales = useMemo(() => ({
    pagos: filtrados.length,
    monto: filtrados.reduce((s, p) => s + p.amount, 0),
    ordenes: filtrados.reduce((s, p) => s + p.ordenes, 0),
  }), [filtrados])

  /** Quién puede cancelar: admin siempre, user sólo la primera semana.
   *  Esto decide lo que se VE; el candado de verdad es la policy de la
   *  base, que rechaza el borrado aunque alguien llame la API directo. */
  const puedeCancelar = useCallback(
    (p: PagoFila) => {
      if (!puedePagar) return false
      if (user?.role === "admin") return true
      if (user?.role !== "user") return false
      return new Date(p.cancelable_hasta).getTime() > Date.now()
    },
    [puedePagar, user?.role],
  )

  // ── cancelar ──
  const cancelar = async () => {
    if (!porCancelar) return
    setCancelando(true)
    setError(null)
    const p = porCancelar
    const { error: e, count } = await supabase
      .from("inventory_order_payments")
      .delete({ count: "exact" })
      .eq("id", p.id)

    if (e) {
      setCancelando(false)
      setError(`No se pudo cancelar el pago: ${detalle(e)}`)
      return
    }
    /* Un borrado que RLS no permite no da error: borra 0 filas y responde
       bien. Sin revisar el conteo, la pantalla diría "cancelado" y el pago
       seguiría ahí. */
    if (!count) {
      setCancelando(false)
      setPorCancelar(null)
      setError(
        "El pago no se canceló: ya pasó la semana en la que puedes hacerlo. Pídele a un administrador que lo cancele.",
      )
      return
    }

    await logActivity({
      event_type: "inventory.pago_cancelado",
      entity_type: "inventory_order_payment",
      entity_id: p.id,
      entity_label: `${formatCurrency(p.amount)} · ${p.ordenes} ${p.ordenes === 1 ? "orden" : "órdenes"}`,
      metadata: {
        monto: p.amount,
        ordenes: p.ordenes,
        pagado_el: p.paid_on,
        referencia: p.reference,
      },
    }).catch(() => {})

    setCancelando(false)
    setPorCancelar(null)
    setAviso(
      `Pago cancelado. ${p.ordenes === 1 ? "La orden volvió" : `Las ${p.ordenes} órdenes volvieron`} a quedar por pagar.`,
    )
    setOrdenes((m) => { const n = { ...m }; delete n[p.id]; return n })
    setAbierto(null)
    void cargar()
  }

  // ── descargas ──
  const descargar = async (p: PagoFila, formato: "pdf" | "xlsx") => {
    setDescargando(p.id + formato)
    setError(null)
    try {
      const doc: PagoConOrdenes = await cargarPagoConOrdenes(p.id)
      if (formato === "pdf") await generateInventoryPagoPdf(doc)
      else await generateInventoryPagoExcel(doc)
    } catch (e: any) {
      setError(`No se pudo generar el comprobante: ${e?.message ?? String(e)}`)
    } finally {
      setDescargando(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* ── Encabezado ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 flex items-center justify-center">
              <Banknote className="w-5 h-5 text-emerald-400" />
            </div>
            Pagos de órdenes
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Cada renglón es un pago al proveedor. Ábrelo para ver las órdenes que cubrió.
          </p>
        </div>
        {headerRight && (
          <div className="flex items-center gap-2 flex-wrap sm:justify-end">{headerRight}</div>
        )}
      </div>

      {/* ── Totales ── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: "Pagado", valor: formatCurrency(totales.monto), icon: Banknote, color: "#22c55e", bg: "rgba(34,197,94,0.12)" },
          { label: totales.pagos === 1 ? "Pago" : "Pagos", valor: String(totales.pagos), icon: Receipt, color: "#4da8e8", bg: "rgba(1,116,189,0.14)" },
          { label: "Órdenes cubiertas", valor: String(totales.ordenes), icon: HardHat, color: "#8b5cf6", bg: "rgba(139,92,246,0.12)" },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-slate-700/60 bg-slate-800/40 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0" style={{ background: k.bg }}>
              <k.icon className="w-5 h-5" style={{ color: k.color }} />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-500">{k.label}</p>
              <p className="text-lg font-bold text-slate-100 tabular-nums truncate">{k.valor}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── Avisos ── */}
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-200 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {aviso && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-300">
          <span className="flex-1">{aviso}</span>
          <button onClick={() => setAviso(null)} className="text-emerald-400 hover:text-emerald-200 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ── Buscador ── */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
        <Input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por referencia, método, nota o monto…"
          className="pl-9 bg-slate-800/60 border-slate-700 text-slate-200 placeholder:text-slate-500"
        />
      </div>

      {/* ── Tabla ── */}
      <div className="rounded-xl border border-slate-700/60 bg-slate-800/40 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-slate-700/60 hover:bg-transparent">
              <TableHead className="text-slate-400 font-semibold text-xs">Pagado el</TableHead>
              <TableHead className="text-slate-400 font-semibold text-xs text-right">Monto</TableHead>
              <TableHead className="text-slate-400 font-semibold text-xs text-center">Órdenes</TableHead>
              <TableHead className="text-slate-400 font-semibold text-xs">Método</TableHead>
              <TableHead className="text-slate-400 font-semibold text-xs">Referencia</TableHead>
              <TableHead className="text-slate-400 font-semibold text-xs">Registró</TableHead>
              <TableHead className="text-slate-400 font-semibold text-xs text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cargando ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12 text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Cargando pagos…
                </TableCell>
              </TableRow>
            ) : filtrados.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12 text-slate-500">
                  {busqueda
                    ? "Ningún pago coincide con la búsqueda."
                    : "Todavía no hay pagos registrados. Se registran desde la pantalla de Órdenes."}
                </TableCell>
              </TableRow>
            ) : (
              filtrados.map((p) => {
                const open = abierto === p.id
                const cuadra = Math.abs(p.amount - p.suma_ordenes) < 0.01
                return (
                  <Fragment key={p.id}>
                    <TableRow
                      className="border-slate-700/40 hover:bg-slate-700/20 transition-colors cursor-pointer"
                      onClick={() => void abrir(p.id)}
                    >
                      <TableCell className="text-slate-200">
                        <span className="inline-flex items-center gap-1.5">
                          <ChevronDown
                            className={`w-3.5 h-3.5 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}
                          />
                          <CalendarDays className="w-3.5 h-3.5 text-slate-500" />
                          {formatDate(p.paid_on)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-bold text-slate-100 tabular-nums">
                        {formatCurrency(p.amount)}
                        {!cuadra && (
                          <span
                            className="ml-1.5 text-[11px] text-amber-400"
                            title={`Las órdenes suman ${formatCurrency(p.suma_ordenes)}`}
                          >
                            ≠
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        <span className="inline-flex items-center justify-center min-w-[1.75rem] px-1.5 py-0.5 rounded-md bg-violet-500/15 text-violet-300 text-xs font-semibold tabular-nums">
                          {p.ordenes}
                        </span>
                      </TableCell>
                      <TableCell className="text-slate-400 text-sm">{p.method || "—"}</TableCell>
                      <TableCell className="text-slate-400 text-sm font-mono text-[12px]">
                        {p.reference || "—"}
                      </TableCell>
                      <TableCell className="text-slate-400 text-sm">{p.registrado_por}</TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => void descargar(p, "pdf")}
                            disabled={descargando === p.id + "pdf"}
                            title="Comprobante en PDF"
                            className="p-1.5 rounded-md text-slate-500 hover:text-[#4da8e8] hover:bg-slate-700/40 cursor-pointer disabled:opacity-40"
                          >
                            {descargando === p.id + "pdf"
                              ? <Loader2 className="w-4 h-4 animate-spin" />
                              : <FileText className="w-4 h-4" />}
                          </button>
                          <button
                            onClick={() => void descargar(p, "xlsx")}
                            disabled={descargando === p.id + "xlsx"}
                            title="Comprobante en Excel"
                            className="p-1.5 rounded-md text-slate-500 hover:text-emerald-400 hover:bg-slate-700/40 cursor-pointer disabled:opacity-40"
                          >
                            {descargando === p.id + "xlsx"
                              ? <Loader2 className="w-4 h-4 animate-spin" />
                              : <FileSpreadsheet className="w-4 h-4" />}
                          </button>
                          {puedeCancelar(p) && (
                            <button
                              onClick={() => setPorCancelar(p)}
                              title="Cancelar el pago"
                              className="p-1.5 rounded-md text-slate-500 hover:text-red-400 hover:bg-slate-700/40 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>

                    {open && (
                      <TableRow className="border-slate-700/40 hover:bg-transparent">
                        <TableCell colSpan={7} className="bg-slate-900/40 p-0">
                          <div className="px-5 py-4 space-y-3">
                            {p.note && (
                              <p className="text-xs text-slate-400">
                                <span className="text-slate-500">Nota:</span> {p.note}
                              </p>
                            )}
                            <p className="text-[11px] text-slate-500">
                              Registrado el {fechaHora(p.created_at)} por {p.registrado_por}
                            </p>

                            {cargandoOrdenes && !ordenes[p.id] ? (
                              <p className="text-sm text-slate-500 py-3">
                                <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
                                Cargando las órdenes…
                              </p>
                            ) : (
                              <div className="rounded-lg border border-slate-700/60 overflow-hidden">
                                <table className="w-full text-xs">
                                  <thead>
                                    <tr className="bg-slate-800/70 text-slate-400">
                                      <th className="text-left font-semibold px-3 py-2">Folio</th>
                                      <th className="text-left font-semibold px-3 py-2">Obra</th>
                                      <th className="text-left font-semibold px-3 py-2">Proveedor</th>
                                      <th className="text-left font-semibold px-3 py-2">Fecha</th>
                                      <th className="text-right font-semibold px-3 py-2">Importe</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {(ordenes[p.id] ?? []).map((o) => (
                                      <tr key={o.order_id} className="border-t border-slate-700/40">
                                        <td className="px-3 py-2 font-mono text-[#4da8e8]">{o.folio ?? "—"}</td>
                                        <td className="px-3 py-2 text-slate-300">
                                          <span className="inline-flex items-center gap-1.5">
                                            <Building2 className="w-3 h-3 text-slate-600" />
                                            {o.obra ?? "—"}
                                          </span>
                                        </td>
                                        <td className="px-3 py-2 text-slate-400">{o.proveedor ?? "—"}</td>
                                        <td className="px-3 py-2 text-slate-500">{formatDate(o.fecha)}</td>
                                        <td className="px-3 py-2 text-right text-slate-200 tabular-nums">
                                          {formatCurrency(o.amount)}
                                        </td>
                                      </tr>
                                    ))}
                                    <tr className="border-t border-slate-700 bg-slate-800/50">
                                      <td colSpan={4} className="px-3 py-2 text-right font-semibold text-slate-300">
                                        Suma de las órdenes
                                      </td>
                                      <td className="px-3 py-2 text-right font-bold text-slate-100 tabular-nums">
                                        {formatCurrency(p.suma_ordenes)}
                                      </td>
                                    </tr>
                                    {!cuadra && (
                                      <tr className="border-t border-amber-500/30 bg-amber-500/10">
                                        <td colSpan={4} className="px-3 py-2 text-right text-amber-300">
                                          Diferencia contra el monto del pago
                                        </td>
                                        <td className="px-3 py-2 text-right font-bold text-amber-300 tabular-nums">
                                          {formatCurrency(p.amount - p.suma_ordenes)}
                                        </td>
                                      </tr>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* ── Confirmación de cancelación ── */}
      <Dialog open={!!porCancelar} onOpenChange={(v) => { if (!v && !cancelando) setPorCancelar(null) }}>
        <DialogContent className="max-w-md bg-slate-800 border-slate-700 text-slate-200">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-100">
              <AlertTriangle className="w-5 h-5 text-red-400" />
              Cancelar este pago
            </DialogTitle>
          </DialogHeader>
          {porCancelar && (
            <div className="space-y-3 text-sm">
              <div className="rounded-lg border border-slate-700 bg-slate-900/50 p-3 space-y-1">
                <p className="text-xl font-bold text-slate-100 tabular-nums">
                  {formatCurrency(porCancelar.amount)}
                </p>
                <p className="text-xs text-slate-400">
                  Pagado el {formatDate(porCancelar.paid_on)}
                  {porCancelar.reference ? ` · ${porCancelar.reference}` : ""}
                </p>
              </div>
              <p className="text-slate-300">
                {porCancelar.ordenes === 1
                  ? "La orden que cubría volverá a quedar por pagar."
                  : `Las ${porCancelar.ordenes} órdenes que cubría volverán a quedar por pagar.`}
                {" "}El registro del pago se borra y no se puede recuperar.
              </p>
              {user?.role === "user" && (
                <p className="text-[12px] text-slate-500">
                  Puedes cancelarlo porque no ha pasado una semana desde que se registró.
                  Después de eso sólo un administrador puede hacerlo.
                </p>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              className="cursor-pointer border-slate-600 bg-slate-800/60 text-slate-200 hover:bg-slate-700 hover:text-white"
              onClick={() => setPorCancelar(null)}
              disabled={cancelando}
            >
              No cancelar
            </Button>
            <Button
              className="cursor-pointer bg-red-600 hover:bg-red-700 text-white"
              onClick={() => void cancelar()}
              disabled={cancelando}
            >
              {cancelando
                ? <><Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> Cancelando…</>
                : <><Trash2 className="w-4 h-4 mr-1.5" /> Sí, cancelar el pago</>}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
