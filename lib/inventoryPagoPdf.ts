/**
 * Comprobante de un pago de órdenes de inventario, en PDF.
 *
 * Mismo lenguaje visual que el reporte de órdenes: banda marina, línea de
 * marca, tabla con encabezado oscuro y cebra clara.
 *
 * Es un documento de una sola cosa: cuánto se pagó, cuándo, con qué
 * referencia, y qué órdenes quedaron cubiertas con ese dinero. Sirve para
 * cuadrar contra el estado de cuenta del banco, que es de donde nace la
 * necesidad: en el banco se ve una transferencia de $289,061.23 y aquí
 * están las trece órdenes que pagó.
 */

import { money, fechaCorta, fechaLarga } from "@/lib/inventoryOrdersReport"
import { nombreArchivoPago, type PagoConOrdenes } from "@/lib/inventoryPagoDoc"

const NAVY: [number, number, number] = [4, 21, 39]
const BRAND: [number, number, number] = [1, 116, 189]
const INK: [number, number, number] = [30, 41, 59]
const MUTED: [number, number, number] = [110, 123, 136]
const HAIR: [number, number, number] = [214, 224, 233]
const ZEBRA: [number, number, number] = [245, 249, 252]
const AMBER: [number, number, number] = [180, 83, 9]

const PW = 210
const PH = 297
const ML = 14
const CW = PW - ML * 2
const PIE = 22
const BANDA = 24
const TOP_1 = BANDA + 8
const TOP_N = 20

const LOGO = { x0: 0.1116, y0: 0.3916, w: 0.7763, h: 0.2772, ratio: 1748 / 1241 }

async function cargarLogo(): Promise<string | null> {
  try {
    const res = await fetch("/brand/rafsa-logo.png")
    if (!res.ok) return null
    const blob = await res.blob()
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(reader.result as string)
      reader.onerror = () => reject(null)
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

function recortar(doc: any, texto: string, anchoMax: number): string {
  if (doc.getTextWidth(texto) <= anchoMax) return texto
  let t = texto
  while (t.length > 1 && doc.getTextWidth(t + "...") > anchoMax) t = t.slice(0, -1)
  return t + "..."
}

export async function generateInventoryPagoPdf(p: PagoConOrdenes): Promise<void> {
  const { default: jsPDF } = await import("jspdf")
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
  const logo = await cargarLogo()
  let pagina = 1

  const encabezado = () => {
    doc.setFillColor(...NAVY)
    doc.rect(0, 0, PW, BANDA, "F")
    doc.setFillColor(...BRAND)
    doc.rect(0, BANDA, PW, 1.4, "F")

    if (logo) {
      const altoMarca = 12
      const alto = altoMarca / LOGO.h
      const ancho = alto * LOGO.ratio
      doc.addImage(logo, "PNG", ML - LOGO.x0 * ancho, 6 - LOGO.y0 * alto, ancho, alto, "rafsa-logo", "FAST")
    } else {
      doc.setFont("helvetica", "bold")
      doc.setFontSize(15)
      doc.setTextColor(255, 255, 255)
      doc.text("RAFSA", ML, 14)
      doc.setFont("helvetica", "normal")
      doc.setFontSize(7)
      doc.setTextColor(150, 185, 215)
      doc.text("INDUSTRIAL COATINGS", ML, 19)
    }

    doc.setFont("helvetica", "bold")
    doc.setFontSize(11)
    doc.setTextColor(255, 255, 255)
    doc.text("COMPROBANTE DE PAGO DE ÓRDENES", PW - ML, 12.5, { align: "right" })

    doc.setFont("helvetica", "normal")
    doc.setFontSize(8.5)
    doc.setTextColor(150, 185, 215)
    doc.text(fechaLarga(p.pagadoEl), PW - ML, 18.5, { align: "right" })
  }

  const pie = () => {
    doc.setDrawColor(...HAIR)
    doc.setLineWidth(0.3)
    doc.line(ML, PH - 16, PW - ML, PH - 16)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(7)
    doc.setTextColor(...MUTED)
    doc.text(
      `Pago del ${fechaCorta(p.pagadoEl)}  ·  Registrado el ${fechaLarga(p.registradoEl)} por ${p.registradoPor}`,
      ML,
      PH - 11,
    )
    doc.text(`Página ${pagina}`, PW - ML, PH - 11, { align: "right" })
  }

  let y = TOP_1
  encabezado()
  pie()

  const asegurar = (alto: number) => {
    if (y + alto <= PH - PIE) return false
    doc.addPage()
    pagina += 1
    pie()
    y = TOP_N
    return true
  }

  const seccion = (titulo: string, nota?: string) => {
    asegurar(nota ? 16 : 13)
    doc.setFillColor(...BRAND)
    doc.rect(ML, y, 2.4, 6.4, "F")
    doc.setFont("helvetica", "bold")
    doc.setFontSize(10.5)
    doc.setTextColor(...INK)
    doc.text(titulo.toUpperCase(), ML + 5, y + 5)
    if (nota) {
      doc.setFont("helvetica", "normal")
      doc.setFontSize(7)
      doc.setTextColor(...MUTED)
      doc.text(nota, ML + 5, y + 9.6)
      y += 14
    } else {
      y += 10.5
    }
  }

  // ── El dato grueso: cuánto se pagó ──
  doc.setFillColor(250, 252, 254)
  doc.setDrawColor(...HAIR)
  doc.setLineWidth(0.3)
  doc.roundedRect(ML, y, CW, 26, 2, 2, "FD")
  doc.setFillColor(...BRAND)
  doc.rect(ML, y + 3, 1.4, 20, "F")

  doc.setFont("helvetica", "normal")
  doc.setFontSize(7.5)
  doc.setTextColor(...MUTED)
  doc.text("IMPORTE PAGADO", ML + 6, y + 8)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(20)
  doc.setTextColor(...INK)
  doc.text(money(p.monto), ML + 6, y + 18)

  // A la derecha, los datos con los que se busca en el banco.
  const datos: { etiqueta: string; valor: string }[] = [
    { etiqueta: "FECHA DEL PAGO", valor: fechaLarga(p.pagadoEl) },
    { etiqueta: "MÉTODO", valor: p.metodo || "No especificado" },
    { etiqueta: "REFERENCIA", valor: p.referencia || "Sin referencia" },
  ]
  let yd = y + 7
  for (const d of datos) {
    doc.setFont("helvetica", "normal")
    doc.setFontSize(6.5)
    doc.setTextColor(...MUTED)
    doc.text(d.etiqueta, PW - ML - 6, yd, { align: "right" })
    doc.setFont("helvetica", "bold")
    doc.setFontSize(8)
    doc.setTextColor(...INK)
    doc.text(recortar(doc, d.valor, 70), PW - ML - 6, yd + 4, { align: "right" })
    yd += 7
  }
  y += 30

  if (p.nota) {
    doc.setFont("helvetica", "normal")
    doc.setFontSize(8)
    doc.setTextColor(...MUTED)
    const lineas = doc.splitTextToSize(`Nota: ${p.nota}`, CW) as string[]
    asegurar(lineas.length * 4 + 3)
    doc.text(lineas, ML, y)
    y += lineas.length * 4 + 3
  }

  // ── Las órdenes cubiertas ──
  seccion(
    `Órdenes cubiertas (${p.ordenes.length})`,
    "Estas órdenes quedaron pagadas con el importe de arriba",
  )

  const COLS = [
    { t: "FOLIO", w: 26, al: "left" as const },
    { t: "OBRA", w: 54, al: "left" as const },
    { t: "PROVEEDOR", w: 50, al: "left" as const },
    { t: "FECHA", w: 22, al: "center" as const },
    { t: "IMPORTE", w: CW - 152, al: "right" as const },
  ]

  const encabezadoTabla = () => {
    doc.setFillColor(...NAVY)
    doc.rect(ML, y, CW, 7, "F")
    doc.setFont("helvetica", "bold")
    doc.setFontSize(7)
    doc.setTextColor(255, 255, 255)
    let x = ML + 2.5
    for (const c of COLS) {
      const px = c.al === "right" ? x + c.w - 5 : c.al === "center" ? x + c.w / 2 - 2.5 : x
      doc.text(c.t, px, y + 4.6, { align: c.al === "left" ? "left" : c.al })
      x += c.w
    }
    y += 7
  }

  encabezadoTabla()

  let zebra = false
  for (const o of p.ordenes) {
    if (asegurar(6.5)) {
      encabezadoTabla()
      zebra = false
    }
    if (zebra) {
      doc.setFillColor(...ZEBRA)
      doc.rect(ML, y, CW, 6.2, "F")
    }
    doc.setFont("helvetica", "normal")
    doc.setFontSize(7.6)
    doc.setTextColor(...INK)

    const celdas = [
      o.folio ?? "—",
      o.obra ?? "—",
      o.proveedor ?? "—",
      o.fecha ? fechaCorta(o.fecha) : "—",
      money(o.importe),
    ]
    let x = ML + 2.5
    celdas.forEach((texto, i) => {
      const c = COLS[i]
      const ancho = c.w - 5
      const t = recortar(doc, String(texto), ancho)
      const px = c.al === "right" ? x + c.w - 5 : c.al === "center" ? x + c.w / 2 - 2.5 : x
      doc.text(t, px, y + 4.2, { align: c.al === "left" ? "left" : c.al })
      x += c.w
    })
    y += 6.2
    zebra = !zebra
  }

  // ── Totales ──
  asegurar(9)
  doc.setFillColor(...NAVY)
  doc.rect(ML, y, CW, 8, "F")
  doc.setFont("helvetica", "bold")
  doc.setFontSize(8.5)
  doc.setTextColor(255, 255, 255)
  doc.text("SUMA DE LAS ÓRDENES", ML + 2.5, y + 5.4)
  doc.text(money(p.sumaOrdenes), PW - ML - 2.5, y + 5.4, { align: "right" })
  y += 11

  /* Si el pago no empata con lo que cubren sus órdenes, el documento lo
     tiene que decir: quien cuadra contra el banco necesita saber que la
     diferencia es real y no un error de captura suyo. */
  if (Math.abs(p.diferencia) >= 0.01) {
    const texto =
      p.diferencia > 0
        ? `El pago es ${money(p.diferencia)} MAYOR que la suma de las órdenes que cubre. ` +
          `Puede ser un anticipo, un cargo bancario o una orden que faltó agregar.`
        : `El pago es ${money(Math.abs(p.diferencia))} MENOR que la suma de las órdenes que cubre. ` +
          `Puede ser un descuento del proveedor o una orden de más en la selección.`
    const lineas = doc.splitTextToSize(texto, CW - 10) as string[]
    const alto = lineas.length * 3.8 + 5
    asegurar(alto + 2)
    doc.setFillColor(255, 251, 235)
    doc.setDrawColor(252, 211, 77)
    doc.setLineWidth(0.3)
    doc.roundedRect(ML, y, CW, alto, 1.5, 1.5, "FD")
    doc.setFont("helvetica", "normal")
    doc.setFontSize(7.4)
    doc.setTextColor(...AMBER)
    doc.text(lineas, ML + 4, y + 4.5)
    doc.setTextColor(...INK)
    y += alto + 3
  }

  doc.save(nombreArchivoPago(p, "pdf"))
}
