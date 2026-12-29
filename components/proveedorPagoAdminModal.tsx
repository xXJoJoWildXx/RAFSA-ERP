"use client"

/**
 * Alta de un PAGO DE ADMINISTRACIÓN.
 *
 * No son facturas de proveedor: son los pagos de la empresa —cuotas del
 * IMSS, declaraciones del SAT, servicios— que llegan como un PDF suelto,
 * sin XML y sin folio fiscal. Por eso aquí no se parsea un CFDI: se sube el
 * PDF, la IA lee el importe y la persona lo confirma.
 *
 * El folio es el NOMBRE DEL ARCHIVO, que es la convención con la que la
 * empresa los identifica (SUA_OCT_2026_H68). Va de solo lectura a propósito:
 * si se pudiera escribir, el nombre del archivo y el folio se separarían y
 * se perdería la forma de encontrar el documento.
 *
 * Destino: por defecto gasto general. Si el pago es de una obra se elige
 * empresa y luego obra, y entonces SÍ entra en los egresos de esa obra,
 * clasificado como "administración" para poder separarlo del material.
 *
 * El PDF se sube ANTES de analizarlo, porque la función que lo lee trabaja
 * sobre Storage. Si la persona cancela, el archivo se borra: si no, cada
 * cancelación dejaría basura en el bucket.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Building2, Check, FileText, HardHat, Loader2, Sparkles, TriangleAlert, Upload, X,
} from "lucide-react"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { supabase } from "@/lib/supabaseClient"

const BUCKET = "proveedores-docs"

type Empresa = { id: string; name: string }
type Obra = { id: string; name: string; empresa_id: string | null }
type EntidadPropia = { id: string; nombre_corto: string | null; razon_social: string | null }

const money = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(n) || 0)

function hoyISO(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" })
}

/** Los campos de PostgrestError no son enumerables: console.error imprime {}. */
const detalle = (e: any) =>
  e?.message || e?.details || e?.hint || e?.code || "error desconocido"

/** Un pago de administración vence a 2 semanas de su emisión.
 *  Se calcula sobre las partes de la fecha, no con new Date(cadena), que
 *  interpreta "2026-12-28" como UTC y recorre el día en México. */
const DIAS_DE_CREDITO = 14
function masDosSemanas(fechaISO: string): string {
  const [a, m, d] = fechaISO.split("-").map(Number)
  if (!a || !m || !d) return ""
  return new Date(Date.UTC(a, m - 1, d + DIAS_DE_CREDITO)).toISOString().slice(0, 10)
}

const fechaLarga = (iso: string) =>
  iso
    ? new Date(`${iso}T12:00:00`).toLocaleDateString("es-MX", {
        day: "numeric", month: "long", year: "numeric",
      })
    : ""

/** El folio es el nombre del archivo sin la extensión. */
function folioDesdeArchivo(nombre: string): string {
  return nombre.replace(/\.pdf$/i, "").trim()
}

export function ProveedorPagoAdminModal({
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
  const inputFile = useRef<HTMLInputElement>(null)

  const [archivo, setArchivo] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  /** Ruta en Storage del PDF ya subido. Si se cancela, se borra. */
  const [rutaSubida, setRutaSubida] = useState<string | null>(null)

  const [analizando, setAnalizando] = useState(false)
  const [avisoIA, setAvisoIA] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [monto, setMonto] = useState("")
  const [fechaEmision, setFechaEmision] = useState(hoyISO())
  const [nota, setNota] = useState("")
  /** El número impreso en el documento. A diferencia del nombre del archivo,
   *  éste no se puede cambiar, así que es la identidad real del pago. */
  const [folioDocumento, setFolioDocumento] = useState("")
  /** Si ya existe este pago, aquí va cómo se llama el que ya está cargado. */
  const [duplicado, setDuplicado] = useState<string | null>(null)

  const [destino, setDestino] = useState<"general" | "obra">("general")
  const [empresaId, setEmpresaId] = useState("")
  const [obraId, setObraId] = useState("")
  const [entidadId, setEntidadId] = useState("")

  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [obras, setObras] = useState<Obra[]>([])
  const [entidades, setEntidades] = useState<EntidadPropia[]>([])

  const folio = archivo ? folioDesdeArchivo(archivo.name) : ""

  // ── catálogos ──
  useEffect(() => {
    if (!open) return
    ;(async () => {
      const [emp, obr, ent] = await Promise.all([
        supabase.from("empresas").select("id, name").order("name"),
        supabase
          .from("obras")
          .select("id, name, empresa_id")
          .not("status", "eq", "closed")
          .order("name"),
        supabase
          .from("proveedores_entidades_propias")
          .select("id, nombre_corto, razon_social")
          .order("nombre_corto"),
      ])
      setEmpresas((emp.data as Empresa[]) ?? [])
      setObras((obr.data as Obra[]) ?? [])
      setEntidades((ent.data as EntidadPropia[]) ?? [])
    })()
  }, [open])

  const limpiar = useCallback(() => {
    setArchivo(null)
    setPreviewUrl((u) => { if (u) URL.revokeObjectURL(u); return null })
    setRutaSubida(null)
    setAnalizando(false)
    setAvisoIA(null)
    setGuardando(false)
    setError(null)
    setMonto("")
    setFechaEmision(hoyISO())
    setNota("")
    setFolioDocumento("")
    setDuplicado(null)
    setDestino("general")
    setEmpresaId("")
    setObraId("")
    setEntidadId("")
    if (inputFile.current) inputFile.current.value = ""
  }, [])

  useEffect(() => { if (open) limpiar() }, [open, limpiar])

  /** ¿Este pago ya está cargado? Devuelve cómo identificar al que ya existe.
   *
   *  El índice único de la base es el candado de verdad; esto sólo sirve
   *  para avisar antes y no después de subir y analizar el PDF.
   *
   *  Va con ilike porque el índice es sobre lower(btrim(...)). Hay que
   *  escapar % y _ : los nombres de estos archivos traen guión bajo
   *  (SUA_OCT_2026_H68) y sin escapar, _ comodín haría que cualquier
   *  nombre parecido se reportara como duplicado. */
  const buscarDuplicado = useCallback(
    async (campo: "folio" | "folio_documento", valor: string): Promise<string | null> => {
      const v = valor.trim()
      if (!v) return null
      const patron = v.replace(/([\\%_])/g, "\\$1")
      const { data, error } = await supabase
        .from("proveedores_facturas")
        .select("folio, fecha")
        .eq("es_administracion", true)
        .neq("status", "cancelada")
        .ilike(campo, patron)
        .limit(1)
      if (error) {
        // No bloqueamos por esto: la base tiene el índice único.
        console.error("[pago admin] revisión de duplicado:", detalle(error))
        return null
      }
      const ya = data?.[0] as { folio: string | null; fecha: string | null } | undefined
      if (!ya) return null
      const cuando = ya.fecha
        ? new Date(ya.fecha).toLocaleDateString("es-MX", {
            day: "numeric", month: "short", year: "numeric",
          })
        : "sin fecha"
      return `${ya.folio ?? "sin folio"} · ${cuando}`
    },
    [],
  )

  /** Borra el PDF subido. Se llama al cancelar y al cambiar de archivo. */
  const borrarSubido = useCallback(async (ruta: string | null) => {
    if (!ruta) return
    await supabase.storage.from(BUCKET).remove([ruta]).catch(() => {})
  }, [])

  const elegirArchivo = useCallback(
    async (f: File | null) => {
      setError(null)
      setAvisoIA(null)
      setDuplicado(null)
      setFolioDocumento("")
      await borrarSubido(rutaSubida)
      setRutaSubida(null)

      if (!f) { setArchivo(null); setPreviewUrl(null); return }

      // Sólo PDF, como pidió la operación: estos comprobantes no traen XML.
      const esPdf =
        f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
      if (!esPdf) {
        setError("Sólo se aceptan archivos PDF.")
        setArchivo(null)
        setPreviewUrl(null)
        if (inputFile.current) inputFile.current.value = ""
        return
      }

      // Revisar por nombre ANTES de subir: si ya está, no tiene caso gastar
      // el almacenamiento ni la llamada a la IA.
      const repetidoPorNombre = await buscarDuplicado("folio", folioDesdeArchivo(f.name))
      if (repetidoPorNombre) {
        setArchivo(f)
        setPreviewUrl((u) => { if (u) URL.revokeObjectURL(u); return URL.createObjectURL(f) })
        setDuplicado(repetidoPorNombre)
        return
      }

      setArchivo(f)
      setPreviewUrl((u) => { if (u) URL.revokeObjectURL(u); return URL.createObjectURL(f) })

      // ── subir y analizar ──
      setAnalizando(true)
      try {
        const ruta = `administracion/${hoyISO()}/${crypto.randomUUID()}.pdf`
        const { error: eUp } = await supabase.storage
          .from(BUCKET)
          .upload(ruta, f, { contentType: "application/pdf", upsert: false })
        if (eUp) throw new Error(`No se pudo subir el PDF: ${eUp.message}`)
        setRutaSubida(ruta)

        const { data, error: eFn } = await supabase.functions.invoke(
          "extract-admin-invoice",
          { body: { bucket: BUCKET, object_path: ruta, file_name: f.name } },
        )
        if (eFn) throw new Error(eFn.message)
        if ((data as any)?.error) throw new Error((data as any).error)

        const d = (data as any)?.datos ?? {}
        if (d.total != null && Number(d.total) > 0) {
          setMonto(String(Number(d.total)))
        } else {
          setAvisoIA("No se pudo leer el importe del PDF. Captúralo a mano.")
        }
        if (d.fecha_emision) setFechaEmision(String(d.fecha_emision).slice(0, 10))
        if (d.concepto && !nota) setNota(String(d.concepto))

        /* El número del propio documento. Es lo que de verdad distingue un
           pago de otro: el archivo se puede renombrar, esto no. */
        const fd = d.folio_documento ? String(d.folio_documento).trim() : ""
        if (fd) {
          setFolioDocumento(fd)
          const repetido = await buscarDuplicado("folio_documento", fd)
          if (repetido) setDuplicado(repetido)
        }
      } catch (e: any) {
        console.error(e)
        /* El archivo ya quedó subido: el aviso no borra nada, sólo avisa que
           el monto hay que capturarlo. Perder el PDF obligaría a repetir. */
        setAvisoIA(
          `No se pudo analizar el documento (${e?.message || "error"}). Captura el monto a mano.`,
        )
      } finally {
        setAnalizando(false)
      }
    },
    [rutaSubida, borrarSubido, nota, buscarDuplicado],
  )

  const obrasDeEmpresa = useMemo(
    () => (empresaId ? obras.filter((o) => o.empresa_id === empresaId) : []),
    [obras, empresaId],
  )

  const montoNum = Number(String(monto).replace(/[^0-9.]/g, "")) || 0
  const destinoListo = destino === "general" || (!!empresaId && !!obraId)
  const vencimiento = fechaEmision ? masDosSemanas(fechaEmision) : ""
  const puedeGuardar =
    !!archivo && !!rutaSubida && !!folio && montoNum > 0 && !!fechaEmision &&
    destinoListo && !duplicado && !analizando && !guardando

  const cancelar = async () => {
    if (guardando) return
    await borrarSubido(rutaSubida)
    onOpenChange(false)
  }

  const guardar = async () => {
    if (!puedeGuardar || !archivo || !rutaSubida) return
    setGuardando(true)
    setError(null)

    const { error: eIns } = await supabase.from("proveedores_facturas").insert({
      es_administracion: true,
      proveedor_id: null,
      obra_id: destino === "obra" ? obraId : null,
      entidad_propia_id: entidadId || null,
      folio,
      folio_documento: folioDocumento.trim() || null,
      fecha: `${fechaEmision}T12:00:00`,
      /* Vence a 2 semanas de la emisión. Las facturas de proveedor no: ahí
         el vencimiento se captura a mano según los días de crédito de cada
         proveedor. Esta regla es sólo para administración. */
      fecha_vencimiento: vencimiento || null,
      moneda: "MXN",
      subtotal: montoNum,
      iva: 0,
      total: montoNum,
      pdf_object_path: rutaSubida,
      file_name: archivo.name,
      /* Nace PROCESADA, no "por revisar". Una factura de proveedor pasa por
         revisión para repartir sus partidas entre obras; un pago de
         administración no tiene partidas que repartir y el destino ya se
         eligió aquí. Además el botón de pagar sólo aparece en las
         procesadas: con "por_revisar" quedaría imposible de pagar. */
      status: "procesada",
      procesada_at: new Date().toISOString(),
      estado_pago: "pendiente",
      monto_pagado: 0,
      notas: nota.trim() || null,
      created_by: userId,
    })

    if (eIns) {
      console.error(eIns)
      setGuardando(false)
      /* 23505 = índice único. Pasa si dos personas capturan el mismo pago a
         la vez, o si la revisión previa no lo alcanzó a ver. */
      if ((eIns as any)?.code === "23505") {
        setDuplicado("ya registrado")
        setError(
          "Este pago ya está registrado. El mismo comprobante no se puede subir dos veces.",
        )
      } else {
        setError(`No se pudo registrar el pago: ${detalle(eIns)}`)
      }
      return
    }

    setGuardando(false)
    onGuardado()
    onOpenChange(false)
  }

  const inputCls =
    "bg-slate-900 border-slate-700 text-slate-200 placeholder:text-slate-600 focus:border-[#0174bd]/60"
  const selectCls =
    "w-full h-9 rounded-md px-3 text-sm bg-slate-900 border border-slate-700 text-slate-200 cursor-pointer focus:border-[#0174bd]/60 outline-none"

  return (
    <Dialog open={open} onOpenChange={(v: boolean) => { if (!v) void cancelar() }}>
      <DialogContent className="sm:max-w-5xl bg-slate-800 border-slate-700 text-slate-100 max-h-[92vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-amber-400" />
            Pago de administración
          </DialogTitle>
          <DialogDescription className="text-slate-400">
            Sube el PDF del comprobante. Se lee el importe solo y queda pendiente de pago.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto grid lg:grid-cols-2 gap-4 pr-1">
          {/* ── Izquierda: el documento ── */}
          <div className="flex flex-col gap-2 min-h-[22rem]">
            {!archivo ? (
              <button
                type="button"
                onClick={() => inputFile.current?.click()}
                className="flex-1 rounded-xl border-2 border-dashed border-slate-600 bg-slate-900/40
                           flex flex-col items-center justify-center gap-2 text-slate-500
                           hover:border-[#0174bd]/60 hover:text-slate-300 transition-colors cursor-pointer"
              >
                <Upload className="w-8 h-8" />
                <span className="text-sm font-medium">Elegir el PDF del comprobante</span>
                <span className="text-xs">Sólo PDF</span>
              </button>
            ) : (
              <>
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate flex-1">{archivo.name}</span>
                  <button
                    type="button"
                    onClick={() => void elegirArchivo(null)}
                    className="text-slate-500 hover:text-red-400 cursor-pointer shrink-0"
                  >
                    cambiar
                  </button>
                </div>
                <iframe
                  src={previewUrl ?? ""}
                  title="Comprobante"
                  className="flex-1 w-full rounded-xl border border-slate-700 bg-white min-h-[20rem]"
                />
              </>
            )}
            <input
              ref={inputFile}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => void elegirArchivo(e.target.files?.[0] ?? null)}
            />
          </div>

          {/* ── Derecha: los datos ── */}
          <div className="space-y-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-slate-400">Número de factura</label>
              <Input
                value={folio}
                readOnly
                placeholder="Sale del nombre del archivo"
                className={`${inputCls} font-mono text-[13px] opacity-80 cursor-default`}
              />
              <p className="text-[11px] text-slate-500">
                Es el nombre del archivo, para poder encontrar el documento después.
              </p>
            </div>

            {duplicado && (
              <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 text-[12px] text-red-300">
                <TriangleAlert className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                <span>
                  Este pago ya está registrado{duplicado !== "ya registrado" && (
                    <> como <span className="font-medium">{duplicado}</span></>
                  )}. No se puede subir dos veces.
                </span>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-slate-400 flex items-center gap-1.5">
                Número del documento
                {analizando && (
                  <span className="inline-flex items-center gap-1 text-[#4da8e8]">
                    <Loader2 className="w-3 h-3 animate-spin" /> buscándolo…
                  </span>
                )}
                {!analizando && folioDocumento && (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <Sparkles className="w-3 h-3" /> detectado
                  </span>
                )}
              </label>
              <Input
                value={folioDocumento}
                onChange={(e) => setFolioDocumento(e.target.value)}
                readOnly={!!folioDocumento && !analizando}
                placeholder="Autorización, folio SUA o número de operación"
                className={`${inputCls} font-mono text-[13px]${
                  folioDocumento && !analizando ? " opacity-80 cursor-default" : ""
                }`}
              />
              <p className="text-[11px] text-slate-500">
                {folioDocumento
                  ? "Viene impreso en el documento. Es lo que evita registrar dos veces el mismo pago."
                  : "No se encontró en el documento. Captúralo si lo tienes; si no, se usa el nombre del archivo."}
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-slate-400 flex items-center gap-1.5">
                Monto
                {analizando && (
                  <span className="inline-flex items-center gap-1 text-[#4da8e8]">
                    <Loader2 className="w-3 h-3 animate-spin" /> leyendo el PDF…
                  </span>
                )}
                {!analizando && monto && (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <Sparkles className="w-3 h-3" /> detectado
                  </span>
                )}
              </label>
              <Input
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                inputMode="decimal"
                placeholder="0.00"
                className={`${inputCls} text-lg font-bold h-10`}
              />
              {montoNum > 0 && (
                <p className="text-[11px] text-slate-500">{money(montoNum)}</p>
              )}
            </div>

            {avisoIA && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[12px] text-amber-300">
                <TriangleAlert className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                <span>{avisoIA}</span>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-slate-400">Fecha de emisión</label>
              <Input
                type="date"
                value={fechaEmision}
                onChange={(e) => setFechaEmision(e.target.value)}
                className={inputCls}
              />
              {vencimiento && (
                <p className="text-[11px] text-slate-500">
                  Vence el{" "}
                  <span className="text-slate-300 font-medium">{fechaLarga(vencimiento)}</span>
                  {" "}· {DIAS_DE_CREDITO} días después de la emisión
                </p>
              )}
            </div>

            {/* ── Destino del gasto ── */}
            <div className="rounded-xl border border-slate-700/60 bg-slate-900/40 p-3 space-y-2.5">
              <label className="text-xs text-slate-400">Destino del gasto</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDestino("general")}
                  className={`flex items-center justify-center gap-1.5 h-9 rounded-md text-sm font-medium cursor-pointer transition-colors border ${
                    destino === "general"
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                      : "bg-slate-800/60 border-slate-700 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  Gasto general
                </button>
                <button
                  type="button"
                  onClick={() => setDestino("obra")}
                  className={`flex items-center justify-center gap-1.5 h-9 rounded-md text-sm font-medium cursor-pointer transition-colors border ${
                    destino === "obra"
                      ? "bg-[#0174bd]/20 border-[#0174bd]/50 text-[#4da8e8]"
                      : "bg-slate-800/60 border-slate-700 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <HardHat className="w-3.5 h-3.5" />
                  Cargar a obra
                </button>
              </div>

              {destino === "obra" && (
                <div className="space-y-2 pt-0.5">
                  <select
                    value={empresaId}
                    onChange={(e) => { setEmpresaId(e.target.value); setObraId("") }}
                    className={selectCls}
                  >
                    <option value="">Empresa…</option>
                    {empresas.map((e) => (
                      <option key={e.id} value={e.id}>{e.name}</option>
                    ))}
                  </select>
                  <select
                    value={obraId}
                    onChange={(e) => setObraId(e.target.value)}
                    disabled={!empresaId}
                    className={`${selectCls} disabled:opacity-40 disabled:cursor-default`}
                  >
                    <option value="">
                      {empresaId ? "Obra…" : "Elige primero la empresa"}
                    </option>
                    {obrasDeEmpresa.map((o) => (
                      <option key={o.id} value={o.id}>{o.name}</option>
                    ))}
                  </select>
                  {empresaId && obrasDeEmpresa.length === 0 && (
                    <p className="text-[11px] text-amber-400">
                      Esa empresa no tiene obras activas.
                    </p>
                  )}
                  <p className="text-[11px] text-slate-500">
                    Entra en los egresos de la obra, clasificado como administración.
                  </p>
                </div>
              )}
            </div>

            {entidades.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-slate-400">Entidad que paga (opcional)</label>
                <select
                  value={entidadId}
                  onChange={(e) => setEntidadId(e.target.value)}
                  className={selectCls}
                >
                  <option value="">Sin especificar</option>
                  {entidades.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nombre_corto || e.razon_social}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-slate-400">Nota</label>
              <Input
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                placeholder="Concepto del pago"
                className={inputCls}
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
                <X className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>
        </div>

        {/* Pie propio: el diseño pide los botones abajo a la derecha. */}
        <div className="flex justify-end gap-2 border-t border-slate-700/60 pt-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => void cancelar()}
            disabled={guardando}
            className="cursor-pointer border-slate-600 bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-slate-100"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void guardar()}
            disabled={!puedeGuardar}
            className="cursor-pointer bg-amber-600 hover:bg-amber-500 text-white disabled:opacity-40"
          >
            {guardando ? (
              <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Subiendo…</>
            ) : (
              <><Check className="w-4 h-4 mr-2" />Subir</>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
