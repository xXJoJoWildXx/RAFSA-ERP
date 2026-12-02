// lib/asistenciaReportePdf.ts
//
// PDF del reporte semanal de asistencias y horas extra.
//
// A4 horizontal. La pieza central es una cuadrícula de siete casillas de
// color por trabajador — una por día — porque el patrón de faltas se lee de
// un vistazo y una tabla de números no.
//
// jsPDF escribe en Latin-1: los signos − (U+2212) y … (U+2026) salen como
// basura. Se usan guion normal y "..." a propósito.

import { jsPDF } from "jspdf"
import {
  type ReporteAsistencia,
  type EstadoDia,
  type FilaEmpleado,
  LETRA,
  ETIQUETA,
  fechaCorta,
  diaCorto,
  nombreArchivo,
  num,
} from "./asistenciaReporte"

type RGB = [number, number, number]

const BRAND: RGB = [1, 116, 189]
const INK: RGB = [15, 23, 42]
const MUTED: RGB = [100, 116, 139]
const LINE: RGB = [226, 232, 240]
const HEAD_BG: RGB = [241, 245, 249]

// Mismos colores que los cuadritos de la pantalla de asistencia.
const COLOR: Record<EstadoDia, RGB> = {
  present:   [22, 163, 74],
  absent:    [220, 38, 38],
  half_day:  [245, 158, 11],
  justified: [59, 130, 246],
  bajada:    [168, 85, 247],
  descanso:  [226, 232, 240],
  sin:       [248, 250, 252],
}
/** Texto sobre cada color: blanco salvo en los dos claros. */
const TINTA: Record<EstadoDia, RGB> = {
  present:   [255, 255, 255],
  absent:    [255, 255, 255],
  half_day:  [255, 255, 255],
  justified: [255, 255, 255],
  bajada:    [255, 255, 255],
  descanso:  [100, 116, 139],
  sin:       [203, 213, 225],
}

const M = 10 // margen

export function generateAsistenciaReportePdf(r: ReporteAsistencia): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()

  // Anchos sumados a mano para que la última columna cierre en el margen.
  const W_EMP = 70, W_PUE = 45, W_DIA = 14, W_AS = 18, W_FA = 18, W_HE = 28
  const X_EMP = M
  const X_PUE = X_EMP + W_EMP
  const X_DIAS = X_PUE + W_PUE
  const X_AS = X_DIAS + W_DIA * 7
  const X_FA = X_AS + W_AS
  const X_HE = X_FA + W_FA
  const DER = X_HE + W_HE // = pageW - M

  let y = 0
  let pagina = 0

  function pie() {
    doc.setFont("helvetica", "normal")
    doc.setFontSize(7)
    doc.setTextColor(...MUTED)
    /* ½, · y — sí existen en la codificación de jsPDF (CP1252); el que no
       existe es el signo menos U+2212, que no se usa aquí. */
    doc.text(
      "A asistió   F falta   ½ medio día   J justificada   B bajada   · sin registro   — domingo, descanso pagado" +
      "        Un día sin registro cuenta como falta, igual que en nómina." +
      (r.altasFueraDeRango > 0
        ? "        * su alta en la obra no cubre esta semana; aparece por su asistencia."
        : ""),
      M,
      pageH - 6,
    )
    doc.text(`Página ${pagina}`, DER, pageH - 6, { align: "right" })
  }

  function encabezado() {
    if (pagina > 0) { pie(); doc.addPage() }
    pagina++

    doc.setFillColor(...BRAND)
    doc.rect(0, 0, pageW, 17, "F")
    doc.setTextColor(255, 255, 255)
    doc.setFont("helvetica", "bold")
    doc.setFontSize(13)
    doc.text("RAFSA - Asistencia y horas extra", M, 8)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(9)
    doc.text(`Semana del ${fechaCorta(r.weekStart)} al ${fechaCorta(r.weekEnd)}`, M, 13.5)
    doc.setFontSize(8)
    doc.text(
      `Generado: ${new Date().toLocaleDateString("es-MX")} - ${r.generadoPor}`,
      DER, 8, { align: "right" },
    )
    doc.text("Lunes a sábado se cuentan; domingo es descanso pagado", DER, 13.5, { align: "right" })

    doc.setTextColor(...INK)
    y = 23
  }

  /** Tarjetas grandes con los números de la semana. */
  function resumen() {
    const t = r.totales
    const capturados = Math.max(0, t.diasEsperados - t.sinRegistro)
    const cobertura = t.diasEsperados > 0 ? Math.round((capturados / t.diasEsperados) * 100) : 0

    const tarjetas: { rotulo: string; valor: string; color: RGB }[] = [
      { rotulo: "Trabajadores en obra", valor: String(t.trabajadores), color: BRAND },
      { rotulo: "Asistencias",          valor: num(t.asistencias),     color: COLOR.present },
      { rotulo: "Faltas",               valor: num(t.faltas),          color: COLOR.absent },
      { rotulo: "Horas extra",          valor: `${num(t.horasExtra)} h`, color: [234, 88, 12] },
      { rotulo: "Días sin capturar",    valor: String(t.sinRegistro),  color: [100, 116, 139] },
      { rotulo: "Captura de la semana", valor: `${cobertura}%`,        color: cobertura >= 90 ? COLOR.present : [234, 88, 12] },
    ]

    const hueco = 3
    const ancho = (DER - M - hueco * (tarjetas.length - 1)) / tarjetas.length
    const alto = 18

    tarjetas.forEach((c, i) => {
      const x = M + i * (ancho + hueco)
      doc.setFillColor(248, 250, 252)
      doc.setDrawColor(...LINE)
      doc.roundedRect(x, y, ancho, alto, 1.6, 1.6, "FD")
      // Franja de color a la izquierda: identifica la tarjeta sin leerla.
      doc.setFillColor(...c.color)
      doc.rect(x, y, 1.6, alto, "F")

      doc.setTextColor(...MUTED)
      doc.setFont("helvetica", "normal")
      doc.setFontSize(6.6)
      doc.text(c.rotulo.toUpperCase(), x + 4, y + 5.6)

      doc.setTextColor(...c.color)
      doc.setFont("helvetica", "bold")
      doc.setFontSize(14)
      doc.text(c.valor, x + 4, y + 14)
    })

    y += alto + 7
    doc.setTextColor(...INK)
  }

  function encabezadoTabla() {
    doc.setFillColor(...HEAD_BG)
    doc.rect(M, y, DER - M, 9, "F")
    doc.setFont("helvetica", "bold")
    doc.setFontSize(7)
    doc.setTextColor(...MUTED)

    doc.text("EMPLEADO", X_EMP + 2, y + 5.8)
    doc.text("PUESTO", X_PUE + 2, y + 5.8)

    r.fechas.forEach((f, i) => {
      const cx = X_DIAS + i * W_DIA + W_DIA / 2
      if (f.esDomingo) doc.setTextColor(148, 163, 184)
      doc.text(f.nombre.toUpperCase(), cx, y + 4, { align: "center" })
      doc.setFont("helvetica", "normal")
      doc.setFontSize(5.8)
      doc.text(diaCorto(f.fecha), cx, y + 7.6, { align: "center" })
      doc.setFont("helvetica", "bold")
      doc.setFontSize(7)
      doc.setTextColor(...MUTED)
    })

    doc.text("ASIST.", X_AS + W_AS - 2, y + 5.8, { align: "right" })
    doc.text("FALTAS", X_FA + W_FA - 2, y + 5.8, { align: "right" })
    doc.text("HORAS EXTRA", X_HE + W_HE - 2, y + 5.8, { align: "right" })

    y += 9
    doc.setTextColor(...INK)
  }

  function bandaObra(nombre: string, sub: string) {
    doc.setFillColor(...BRAND)
    doc.roundedRect(M, y, DER - M, 8, 1.2, 1.2, "F")
    doc.setTextColor(255, 255, 255)
    doc.setFont("helvetica", "bold")
    doc.setFontSize(9)
    doc.text(nombre, M + 3, y + 5.5)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(7.5)
    doc.text(sub, DER - 3, y + 5.5, { align: "right" })
    y += 8
    doc.setTextColor(...INK)
  }

  /** Alto de un renglón de trabajador. */
  const ALTO = 8.5

  function renglon(f: FilaEmpleado, par: boolean) {
    if (par) {
      doc.setFillColor(250, 251, 253)
      doc.rect(M, y, DER - M, ALTO, "F")
    }

    doc.setFont("helvetica", f.rol === "director_obra" ? "bold" : "normal")
    doc.setFontSize(7.6)
    doc.setTextColor(...INK)
    /* Marca a quien entró por su asistencia y no por su alta: el dato es
       real, pero el alta en la obra no cubre la semana. */
    const marca = f.altaFueraDeRango ? " *" : ""
    doc.text(recortar(doc, f.nombre, W_EMP - 4 - (marca ? 3 : 0)) + marca, X_EMP + 2, y + 5.6)

    doc.setFont("helvetica", "normal")
    doc.setFontSize(6.8)
    doc.setTextColor(...MUTED)
    doc.text(recortar(doc, f.puesto || "-", W_PUE - 4), X_PUE + 2, y + 5.6)

    // Las siete casillas de color.
    f.dias.forEach((d, i) => {
      const x = X_DIAS + i * W_DIA
      const cx = x + W_DIA / 2
      const bw = W_DIA - 3
      const bh = ALTO - 2.6

      doc.setFillColor(...COLOR[d.estado])
      if (d.estado === "sin") {
        doc.setDrawColor(...LINE)
        doc.roundedRect(x + 1.5, y + 1.3, bw, bh, 1, 1, "FD")
      } else {
        doc.roundedRect(x + 1.5, y + 1.3, bw, bh, 1, 1, "F")
      }

      doc.setTextColor(...TINTA[d.estado])
      doc.setFont("helvetica", "bold")
      doc.setFontSize(7)
      // Sin horas extra la letra va al centro; con ellas sube para dejarles sitio.
      doc.text(LETRA[d.estado], cx, d.horasExtra > 0 ? y + 4.4 : y + 5.7, { align: "center" })

      if (d.horasExtra > 0) {
        // El naranja de las horas extra se lee sobre cualquiera de los fondos.
        doc.setTextColor(d.estado === "descanso" || d.estado === "sin" ? 234 : 255,
                         d.estado === "descanso" || d.estado === "sin" ? 88 : 255,
                         d.estado === "descanso" || d.estado === "sin" ? 12 : 255)
        doc.setFontSize(5.4)
        doc.text(`+${num(d.horasExtra)}h`, cx, y + 7.2, { align: "center" })
      }
    })

    doc.setFont("helvetica", "normal")
    doc.setFontSize(7.6)
    doc.setTextColor(...INK)
    doc.text(num(f.asistencias), X_AS + W_AS - 2, y + 5.6, { align: "right" })

    if (f.faltas > 0) { doc.setFont("helvetica", "bold"); doc.setTextColor(...COLOR.absent) }
    doc.text(num(f.faltas), X_FA + W_FA - 2, y + 5.6, { align: "right" })

    doc.setFont("helvetica", f.horasExtra > 0 ? "bold" : "normal")
    doc.setTextColor(...(f.horasExtra > 0 ? ([234, 88, 12] as RGB) : MUTED))
    const he = f.horasExtra > 0
      ? `${num(f.horasExtra)} h${f.horasExtraDomingo > 0 ? ` (dom ${num(f.horasExtraDomingo)})` : ""}`
      : "-"
    doc.text(he, X_HE + W_HE - 2, y + 5.6, { align: "right" })

    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.1)
    doc.line(M, y + ALTO, DER, y + ALTO)

    y += ALTO
    doc.setTextColor(...INK)
  }

  function espacio(necesario: number) {
    if (y + necesario > pageH - 12) {
      encabezado()
      return true
    }
    return false
  }

  // ───────────────────────── armado ─────────────────────────
  encabezado()
  resumen()

  if (r.obras.length === 0) {
    doc.setFont("helvetica", "normal")
    doc.setFontSize(10)
    doc.setTextColor(...MUTED)
    doc.text("No hay obras con personal asignado en esta semana.", M, y + 6)
    y += 14
  }

  for (const o of r.obras) {
    // Banda + encabezado + al menos un renglón, o se parte feo.
    if (espacio(8 + 9 + ALTO)) { /* encabezado ya reinició y */ }

    const titulo = o.codigo ? `${o.codigo} - ${o.nombre}` : o.nombre
    bandaObra(
      titulo,
      `${o.filas.length} ${o.filas.length === 1 ? "trabajador" : "trabajadores"}  ·  ` +
      `${num(o.asistencias)} asist.  ·  ${num(o.faltas)} faltas  ·  ${num(o.horasExtra)} h extra`,
    )
    encabezadoTabla()

    o.filas.forEach((f, i) => {
      if (espacio(ALTO)) {
        bandaObra(`${titulo} (continúa)`, "")
        encabezadoTabla()
      }
      renglon(f, i % 2 === 1)
    })

    y += 5
  }

  /* Dos bloques distintos al cierre, a propósito separados: al primero hay
     que capturarle la semana, al segundo hay que asignarlo a una obra. Son
     dos acciones diferentes y mezclarlos obliga a leer renglón por renglón
     para saber cuál es cuál. */
  type Pendiente = { nombre: string; puesto: string | null; nota?: string }

  function bloqueLista(
    titulo: string,
    derecha: string,
    explicacion: string,
    color: RGB,
    gente: Pendiente[],
  ) {
    if (gente.length === 0) return
    espacio(30)

    doc.setFillColor(...color)
    doc.roundedRect(M, y, DER - M, 8, 1.2, 1.2, "F")
    doc.setTextColor(255, 255, 255)
    doc.setFont("helvetica", "bold")
    doc.setFontSize(9)
    doc.text(titulo, M + 3, y + 5.5)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(7.5)
    doc.text(derecha, DER - 3, y + 5.5, { align: "right" })
    y += 8

    doc.setTextColor(...MUTED)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(7)
    doc.text(explicacion, M + 2, y + 4.5)
    y += 7.5

    // Tres columnas: la lista suele ser larga y en una sola se iría de hojas.
    const cols = 3
    const ancho = (DER - M) / cols
    const altoFila = 6
    let i = 0
    while (i < gente.length) {
      if (espacio(altoFila)) {
        doc.setTextColor(...MUTED)
        doc.setFont("helvetica", "bold")
        doc.setFontSize(8)
        doc.text(`${titulo} (continúa)`, M, y + 4)
        y += 7
      }
      for (let c = 0; c < cols && i < gente.length; c++, i++) {
        const p = gente[i]
        const x = M + c * ancho
        doc.setFont("helvetica", "normal")
        doc.setFontSize(7.4)
        doc.setTextColor(...INK)
        doc.text(recortar(doc, p.nombre, ancho - 6), x + 2, y + 4.2)
        const bajo = p.nota ?? p.puesto
        if (bajo) {
          doc.setFontSize(6.2)
          doc.setTextColor(...MUTED)
          doc.text(recortar(doc, bajo, ancho - 6), x + 2, y + 7.4)
        }
      }
      y += altoFila + 3
    }
    y += 2
  }

  // ── Con obra, pero sin un solo día capturado ──
  bloqueLista(
    "Con obra, sin asistencia capturada",
    `${r.sinAsistencia.length} ${r.sinAsistencia.length === 1 ? "persona" : "personas"}  ·  falta capturarles la semana`,
    "Pertenecen a una obra pero no tienen ni un día registrado en toda la semana. No es que hayan faltado: es que no se capturó.",
    [180, 83, 9],
    r.sinAsistencia.map((p) => ({ nombre: p.nombre, puesto: p.puesto, nota: p.obras })),
  )

  // ── Activos sin obra ──
  bloqueLista(
    "Activos sin obra asignada",
    `${r.sinObra.length} ${r.sinObra.length === 1 ? "persona" : "personas"}  ·  no pertenecen a ninguna obra`,
    "Están dados de alta como activos pero no pertenecen a ninguna obra, así que no generan asistencia ni horas extra." +
      (r.exentos > 0
        ? `   No se incluyen ${r.exentos} de puesto exento de asistencia (Administración), que no van a obra.`
        : ""),
    [71, 85, 105],
    r.sinObra.map((p) => ({ nombre: p.nombre, puesto: p.puesto })),
  )

  pie()
  doc.save(nombreArchivo(r, "pdf"))
}

/**
 * Recorta a lo ancho disponible.
 *
 * No se usa splitTextToSize(...)[0]: ése corta en silencio y deja el nombre
 * a medias sin avisar. Aquí se recorta con puntos, que sí se ve.
 */
function recortar(doc: jsPDF, texto: string, ancho: number): string {
  const t = texto || ""
  if (doc.getTextWidth(t) <= ancho) return t
  let corte = t
  while (corte.length > 1 && doc.getTextWidth(corte + "...") > ancho) {
    corte = corte.slice(0, -1)
  }
  return corte + "..."
}
