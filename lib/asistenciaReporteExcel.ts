// lib/asistenciaReporteExcel.ts
//
// Excel del reporte semanal de asistencias y horas extra. Tres hojas:
//   · Resumen       — los números de la semana y el desglose por obra
//   · Asistencia    — una fila por trabajador, los 7 días en columnas
//   · Sin asistencia — con obra, pero sin un solo día capturado
//   · Sin obra       — activos que no pertenecen a ninguna obra
//
// Los conteos van como NÚMERO, no como texto: la hoja se filtra y se suma.

import ExcelJS from "exceljs"
import {
  type ReporteAsistencia,
  type EstadoDia,
  ETIQUETA,
  fechaCorta,
  nombreArchivo,
} from "./asistenciaReporte"

const BRAND = "FF0174BD"
const HEAD_BG = "FFF1F5F9"
const ZEBRA = "FFF8FAFC"
const BORDER = "FFE2E8F0"
const AMBER = "FFB45309"

// Mismos colores que el PDF y que los cuadritos de la pantalla.
const RELLENO: Record<EstadoDia, string> = {
  present:   "FF16A34A",
  absent:    "FFDC2626",
  half_day:  "FFF59E0B",
  justified: "FF3B82F6",
  bajada:    "FFA855F7",
  descanso:  "FFE2E8F0",
  sin:       "FFF8FAFC",
}
const TINTA: Record<EstadoDia, string> = {
  present:   "FFFFFFFF",
  absent:    "FFFFFFFF",
  half_day:  "FFFFFFFF",
  justified: "FFFFFFFF",
  bajada:    "FFFFFFFF",
  descanso:  "FF64748B",
  sin:       "FFCBD5E1",
}

const thin: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: BORDER } },
  left: { style: "thin", color: { argb: BORDER } },
  bottom: { style: "thin", color: { argb: BORDER } },
  right: { style: "thin", color: { argb: BORDER } },
}

export async function generateAsistenciaReporteExcel(r: ReporteAsistencia): Promise<void> {
  const wb = new ExcelJS.Workbook()
  wb.creator = "RAFSA ERP"
  wb.created = new Date()

  // ═══════════════ Hoja 1: Resumen ═══════════════
  const ws = wb.addWorksheet("Resumen", { views: [{ showGridLines: false }] })
  ws.columns = [{ width: 38 }, { width: 16 }, { width: 14 }, { width: 14 }, { width: 16 }, { width: 18 }]

  ws.mergeCells("A1:F1")
  const t = ws.getCell("A1")
  t.value = "RAFSA · Asistencia y horas extra"
  t.font = { bold: true, size: 15, color: { argb: "FFFFFFFF" } }
  t.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } }
  t.alignment = { vertical: "middle", horizontal: "left", indent: 1 }
  ws.getRow(1).height = 24

  ws.mergeCells("A2:F2")
  ws.getCell("A2").value =
    `Semana del ${fechaCorta(r.weekStart)} al ${fechaCorta(r.weekEnd)}   ·   ` +
    `Generado: ${new Date().toLocaleDateString("es-MX")} por ${r.generadoPor}`
  ws.getCell("A2").font = { size: 10, color: { argb: "FF475569" } }

  ws.mergeCells("A3:F3")
  ws.getCell("A3").value =
    "Se cuentan lunes a sábado. El domingo es descanso pagado: no suma asistencia ni falta, " +
    "sólo puede traer horas extra. Un día sin registro cuenta como falta, igual que en nómina."
  ws.getCell("A3").font = { size: 10, italic: true, color: { argb: "FF64748B" } }

  const tt = r.totales
  const capturados = Math.max(0, tt.diasEsperados - tt.sinRegistro)
  const cobertura = tt.diasEsperados > 0 ? capturados / tt.diasEsperados : 0

  let fila = 5
  const dato = (rotulo: string, valor: number | string, fmt?: string, destacar = false) => {
    const a = ws.getCell(`A${fila}`)
    a.value = rotulo
    a.font = { size: 11, bold: destacar, color: { argb: "FF334155" } }
    const b = ws.getCell(`B${fila}`)
    b.value = valor
    b.font = { size: 11, bold: true, color: { argb: "FF0F172A" } }
    if (fmt) b.numFmt = fmt
    b.alignment = { horizontal: "right" }
    fila++
  }

  dato("Trabajadores en obra", tt.trabajadores, undefined, true)
  dato("Asistencias", tt.asistencias)
  dato("Faltas", tt.faltas)
  dato("   de ellas, días sin capturar", tt.sinRegistro)
  dato("Medios días", tt.medios)
  dato("Justificadas", tt.justificadas)
  dato("Bajadas", tt.bajadas)
  dato("Horas extra", tt.horasExtra, "0.0")
  dato("   de ellas, en domingo", tt.horasExtraDomingo, "0.0")
  dato("Captura de la semana", cobertura, "0%", true)
  dato("Con obra, sin asistencia capturada", r.sinAsistencia.length, undefined, true)
  dato("Activos sin obra asignada", r.sinObra.length, undefined, true)
  if (r.exentos > 0) dato("   exentos de asistencia (no listados)", r.exentos)
  if (r.altasFueraDeRango > 0)
    dato("Filas cuya alta no cubre la semana", r.altasFueraDeRango)

  fila += 1
  ws.getCell(`A${fila}`).value = "Por obra"
  ws.getCell(`A${fila}`).font = { bold: true, size: 12, color: { argb: "FF0F172A" } }
  fila += 1

  const encRes = ["Obra", "Trabajadores", "Asistencias", "Faltas", "Horas extra"]
  encRes.forEach((h, i) => {
    const c = ws.getCell(fila, i + 1)
    c.value = h
    c.font = { bold: true, size: 10, color: { argb: "FF475569" } }
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD_BG } }
    c.border = thin
    c.alignment = { horizontal: i === 0 ? "left" : "right" }
  })
  fila++

  for (const o of r.obras) {
    const vals: (string | number)[] = [
      o.codigo ? `${o.codigo} · ${o.nombre}` : o.nombre,
      o.filas.length, o.asistencias, o.faltas, o.horasExtra,
    ]
    vals.forEach((v, i) => {
      const c = ws.getCell(fila, i + 1)
      c.value = v
      c.border = thin
      c.alignment = { horizontal: i === 0 ? "left" : "right" }
      if (i === 4) c.numFmt = "0.0"
    })
    fila++
  }

  // ═══════════════ Hoja 2: Asistencia ═══════════════
  const wd = wb.addWorksheet("Asistencia", { views: [{ state: "frozen", ySplit: 1, xSplit: 4 }] })
  wd.columns = [
    { header: "Obra",        key: "obra",  width: 30 },
    { header: "Empleado",    key: "emp",   width: 34 },
    { header: "Puesto",      key: "pue",   width: 24 },
    { header: "Alta cubre la semana", key: "alta", width: 20 },
    ...r.fechas.map((f) => ({
      header: `${f.nombre} ${f.fecha.slice(8)}`,
      key: f.fecha,
      width: 11,
    })),
    { header: "Asistencias",  key: "as",  width: 13 },
    { header: "Faltas",       key: "fa",  width: 10 },
    { header: "Medios días",  key: "md",  width: 12 },
    { header: "Justificadas", key: "ju",  width: 13 },
    { header: "Bajadas",      key: "ba",  width: 10 },
    { header: "Sin registro", key: "sr",  width: 13 },
    { header: "Horas extra",  key: "he",  width: 13 },
    { header: "H. extra domingo", key: "hed", width: 17 },
  ]

  const enc = wd.getRow(1)
  enc.font = { bold: true, size: 10, color: { argb: "FF475569" } }
  enc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD_BG } }
  enc.alignment = { vertical: "middle", horizontal: "center" }
  enc.height = 22
  enc.eachCell((c) => { c.border = thin })

  let rn = 2
  for (const o of r.obras) {
    for (const f of o.filas) {
      const row = wd.getRow(rn)
      row.getCell(1).value = o.codigo ? `${o.codigo} · ${o.nombre}` : o.nombre
      row.getCell(2).value = f.nombre
      row.getCell(3).value = f.puesto ?? ""
      /* "No" = aparece por su asistencia, no por su alta: o se dio de alta
         después y se capturó hacia atrás, o apoyó sin alta en esa obra. */
      row.getCell(4).value = f.altaFueraDeRango ? "No" : "Sí"
      if (f.altaFueraDeRango) {
        row.getCell(4).font = { bold: true, color: { argb: "FFB45309" } }
      }
      row.getCell(4).alignment = { horizontal: "center" }
      row.getCell(4).border = thin

      f.dias.forEach((d, i) => {
        const c = row.getCell(5 + i)
        // El texto dice el estado y las horas; el color lo hace legible de golpe.
        c.value = d.horasExtra > 0
          ? `${ETIQUETA[d.estado]} +${d.horasExtra}h`
          : ETIQUETA[d.estado]
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: RELLENO[d.estado] } }
        c.font = { size: 9, bold: d.horasExtra > 0, color: { argb: TINTA[d.estado] } }
        c.alignment = { horizontal: "center", vertical: "middle" }
        c.border = thin
      })

      const nums = [f.asistencias, f.faltas, f.medios, f.justificadas, f.bajadas, f.sinRegistro, f.horasExtra, f.horasExtraDomingo]
      nums.forEach((v, i) => {
        const c = row.getCell(12 + i)
        c.value = v
        c.alignment = { horizontal: "right" }
        c.border = thin
        if (i >= 6) c.numFmt = "0.0"
      })

      if (rn % 2 === 0) {
        for (const col of [1, 2, 3]) {
          row.getCell(col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } }
        }
      }
      for (const col of [1, 2, 3]) row.getCell(col).border = thin
      rn++
    }
  }

  if (rn > 2) {
    wd.autoFilter = { from: { row: 1, column: 1 }, to: { row: rn - 1, column: 19 } }
  }

  // ═══════════════ Hoja 3: Sin asistencia ═══════════════
  // Pertenecen a una obra pero no se les capturó ni un día: a éstos hay que
  // capturarles la semana, no asignarlos. Por eso van aparte de "Sin obra".
  const wsa = wb.addWorksheet("Sin asistencia", { views: [{ state: "frozen", ySplit: 3 }] })
  wsa.columns = [{ width: 36 }, { width: 24 }, { width: 44 }]

  wsa.mergeCells("A1:C1")
  const ha = wsa.getCell("A1")
  ha.value = "Con obra, sin asistencia capturada"
  ha.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } }
  ha.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AMBER } }
  ha.alignment = { vertical: "middle", horizontal: "left", indent: 1 }
  wsa.getRow(1).height = 22

  wsa.mergeCells("A2:C2")
  wsa.getCell("A2").value =
    "Pertenecen a una obra pero no tienen ni un día registrado en toda la semana. " +
    "No es que hayan faltado: es que no se capturó."
  wsa.getCell("A2").font = { size: 10, italic: true, color: { argb: "FF64748B" } }

  ;["Empleado", "Puesto", "Obra"].forEach((v, i) => {
    const c = wsa.getCell(3, i + 1)
    c.value = v
    c.font = { bold: true, size: 10, color: { argb: "FF475569" } }
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD_BG } }
    c.border = thin
  })

  r.sinAsistencia.forEach((p, i) => {
    const row = wsa.getRow(4 + i)
    row.getCell(1).value = p.nombre
    row.getCell(2).value = p.puesto ?? ""
    row.getCell(3).value = p.obras
    for (const col of [1, 2, 3]) {
      row.getCell(col).border = thin
      if (i % 2 === 1) {
        row.getCell(col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } }
      }
    }
  })

  if (r.sinAsistencia.length === 0) {
    wsa.getCell("A4").value =
      "Ninguno: a todos los que están en una obra se les capturó al menos un día."
    wsa.getCell("A4").font = { size: 10, color: { argb: "FF16A34A" } }
  }

  // ═══════════════ Hoja 4: Sin obra ═══════════════
  const wn = wb.addWorksheet("Sin obra", { views: [{ state: "frozen", ySplit: 3 }] })
  wn.columns = [{ width: 36 }, { width: 28 }]

  wn.mergeCells("A1:B1")
  const h = wn.getCell("A1")
  h.value = "Activos sin obra asignada"
  h.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } }
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AMBER } }
  h.alignment = { vertical: "middle", horizontal: "left", indent: 1 }
  wn.getRow(1).height = 22

  wn.mergeCells("A2:B2")
  wn.getCell("A2").value =
    "Están dados de alta como activos pero no pertenecen a ninguna obra, " +
    "así que no generan asistencia ni horas extra en la semana."
  wn.getCell("A2").font = { size: 10, italic: true, color: { argb: "FF64748B" } }

  const encSin = ["Empleado", "Puesto"]
  encSin.forEach((v, i) => {
    const c = wn.getCell(3, i + 1)
    c.value = v
    c.font = { bold: true, size: 10, color: { argb: "FF475569" } }
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD_BG } }
    c.border = thin
  })

  r.sinObra.forEach((p, i) => {
    const row = wn.getRow(4 + i)
    row.getCell(1).value = p.nombre
    row.getCell(2).value = p.puesto ?? ""
    for (const col of [1, 2]) {
      row.getCell(col).border = thin
      if (i % 2 === 1) {
        row.getCell(col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } }
      }
    }
  })

  if (r.sinObra.length === 0) {
    wn.getCell("A4").value =
      "Ninguno: todos los activos que van a obra están asignados a una."
    wn.getCell("A4").font = { size: 10, color: { argb: "FF16A34A" } }
  }

  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = nombreArchivo(r, "xlsx")
  a.click()
  URL.revokeObjectURL(url)
}
