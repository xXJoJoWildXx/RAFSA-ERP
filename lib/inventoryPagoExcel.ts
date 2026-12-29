/**
 * Comprobante de un pago de órdenes de inventario, en Excel (.xlsx)
 *
 * El PDF es para presentar; esto es para pegar en la conciliación. Una sola
 * hoja: los datos del pago arriba y una fila por orden cubierta abajo, con
 * filtros, para poder cruzar contra el estado de cuenta.
 *
 * ExcelJS se importa dinámicamente para no pesar en el bundle principal.
 */

import { fechaLarga } from "@/lib/inventoryOrdersReport"
import { nombreArchivoPago, type PagoConOrdenes } from "@/lib/inventoryPagoDoc"

const MONEY = '"$"#,##0.00'
const FECHA = "dd/mm/yyyy"

const C = {
  blue: "FF1F71B5",
  navy: "FF041527",
  grayHdr: "FFDBDEE2",
  rowAlt: "FFF6F8FA",
  white: "FFFFFFFF",
  ink: "FF212529",
  muted: "FF6E7B88",
  amber: "FFCC6A18",
  amberBg: "FFFFF8E7",
  box: "FFF4F6F8",
}

type Cell = any

const fillCell = (cell: Cell, argb: string) => {
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb } }
}
const borderAll = (cell: Cell, argb = "FFC8CDD3") => {
  cell.border = {
    top: { style: "thin", color: { argb } },
    left: { style: "thin", color: { argb } },
    bottom: { style: "thin", color: { argb } },
    right: { style: "thin", color: { argb } },
  }
}

const LAST = 5

export async function generateInventoryPagoExcel(p: PagoConOrdenes): Promise<void> {
  const ExcelJS = (await import("exceljs")).default
  const wb = new ExcelJS.Workbook()
  wb.creator = "RAFSA ERP"
  wb.created = new Date(p.registradoEl)

  const ws = wb.addWorksheet("Pago", { views: [{ showGridLines: false }] })
  ws.columns = [{ width: 18 }, { width: 38 }, { width: 34 }, { width: 14 }, { width: 18 }]

  let r = 1

  // ── Título ──
  ws.mergeCells(r, 1, r, LAST)
  const t = ws.getCell(r, 1)
  t.value = "COMPROBANTE DE PAGO DE ÓRDENES DE INVENTARIO"
  t.font = { bold: true, size: 14, color: { argb: C.white } }
  fillCell(t, C.navy)
  t.alignment = { horizontal: "left", vertical: "middle", indent: 1 }
  ws.getRow(r).height = 26
  r += 2

  // ── Datos del pago ──
  const campos: [string, any, string | undefined][] = [
    ["Importe pagado", p.monto, MONEY],
    ["Fecha del pago", new Date(`${p.pagadoEl}T00:00:00`), FECHA],
    ["Método", p.metodo || "No especificado", undefined],
    ["Referencia", p.referencia || "Sin referencia", undefined],
    ["Órdenes cubiertas", p.ordenes.length, undefined],
    ["Registrado por", `${p.registradoPor} · ${fechaLarga(p.registradoEl)}`, undefined],
  ]
  if (p.nota) campos.push(["Nota", p.nota, undefined])

  for (const [etiqueta, valor, fmt] of campos) {
    const a = ws.getCell(r, 1)
    a.value = etiqueta
    a.font = { bold: true, size: 10, color: { argb: C.muted } }
    fillCell(a, C.box)
    borderAll(a)

    ws.mergeCells(r, 2, r, LAST)
    const b = ws.getCell(r, 2)
    b.value = valor
    if (fmt) b.numFmt = fmt
    b.font = {
      bold: etiqueta === "Importe pagado",
      size: etiqueta === "Importe pagado" ? 13 : 10,
      color: { argb: C.ink },
    }
    b.alignment = { horizontal: "left", vertical: "middle", indent: 1, wrapText: etiqueta === "Nota" }
    borderAll(b)
    r++
  }
  r += 1

  // ── Las órdenes ──
  const titulos = ["FOLIO", "OBRA", "PROVEEDOR", "FECHA", "IMPORTE"]
  const alineaciones = ["left", "left", "left", "center", "right"]
  titulos.forEach((titulo, j) => {
    const cell = ws.getCell(r, j + 1)
    cell.value = titulo
    cell.font = { bold: true, size: 10, color: { argb: C.white } }
    fillCell(cell, C.blue)
    cell.alignment = { horizontal: alineaciones[j] as any, vertical: "middle" }
    borderAll(cell)
  })
  const filaHeader = r
  r++

  let alt = false
  for (const o of p.ordenes) {
    const valores: [any, string | undefined][] = [
      [o.folio ?? "—", undefined],
      [o.obra ?? "—", undefined],
      [o.proveedor ?? "—", undefined],
      [o.fecha ? new Date(o.fecha) : "", o.fecha ? FECHA : undefined],
      [o.importe, MONEY],
    ]
    valores.forEach(([valor, fmt], j) => {
      const cell = ws.getCell(r, j + 1)
      cell.value = valor
      if (fmt) cell.numFmt = fmt
      cell.font = { size: 10, bold: j === 4, color: { argb: C.ink } }
      cell.alignment = { horizontal: alineaciones[j] as any }
      if (alt) fillCell(cell, C.rowAlt)
      borderAll(cell)
    })
    alt = !alt
    r++
  }

  if (p.ordenes.length > 0) {
    const etiqueta = ws.getCell(r, 4)
    etiqueta.value = "SUMA"
    etiqueta.font = { bold: true, size: 10, color: { argb: C.white } }
    fillCell(etiqueta, C.navy)
    etiqueta.alignment = { horizontal: "right" }
    const tot = ws.getCell(r, 5)
    tot.value = p.sumaOrdenes
    tot.numFmt = MONEY
    tot.font = { bold: true, size: 11, color: { argb: C.white } }
    fillCell(tot, C.navy)
    tot.alignment = { horizontal: "right" }
    ws.autoFilter = { from: { row: filaHeader, column: 1 }, to: { row: r - 1, column: LAST } }
    r++

    /* La diferencia sólo aparece cuando existe. Un renglón "Diferencia
       $0.00" en todos los comprobantes enseña a ignorarlo, y entonces no
       sirve el día que sí hay. */
    if (Math.abs(p.diferencia) >= 0.01) {
      r++
      ws.mergeCells(r, 1, r, LAST)
      const nota = ws.getCell(r, 1)
      nota.value =
        p.diferencia > 0
          ? `El pago es mayor que la suma de las órdenes por ${p.diferencia.toLocaleString("es-MX", { style: "currency", currency: "MXN" })}. Puede ser un anticipo, un cargo bancario o una orden que faltó agregar.`
          : `El pago es menor que la suma de las órdenes por ${Math.abs(p.diferencia).toLocaleString("es-MX", { style: "currency", currency: "MXN" })}. Puede ser un descuento del proveedor o una orden de más en la selección.`
      nota.font = { italic: true, size: 10, color: { argb: C.amber } }
      fillCell(nota, C.amberBg)
      nota.alignment = { wrapText: true, vertical: "top" }
      ws.getRow(r).height = 28
    }
  } else {
    ws.mergeCells(r, 1, r, LAST)
    const cell = ws.getCell(r, 1)
    cell.value = "Este pago no tiene órdenes asociadas."
    cell.font = { italic: true, size: 10, color: { argb: C.muted } }
  }

  const buffer = await wb.xlsx.writeBuffer()
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = nombreArchivoPago(p, "xlsx")
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
