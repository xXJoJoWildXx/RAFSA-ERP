// lib/asistenciaReporte.ts
//
// Datos del reporte semanal de asistencias y horas extra.
//
// Cubre TODAS las obras vivas de la semana, agrupadas por obra, y cierra con
// los trabajadores activos que no están dados de alta en ninguna: ésos no
// tienen registro de nada y justo por eso hay que verlos, son los que se
// escapan de la captura.
//
// La semana corre de lunes a domingo. Los seis primeros días son los que
// cuentan asistencia o falta; el domingo es descanso pagado y sólo puede
// traer horas extra (ver lib/payroll/asistencia.ts).
//
// Un día SIN registro cuenta como falta, igual que en los dos calculadores
// de nómina. Si no contara, un trabajador sin capturar se vería perfecto.

import { supabase } from "@/lib/supabaseClient"
import { esDomingo } from "@/lib/payroll/asistencia"

export type EstadoDia =
  | "present"
  | "absent"
  | "half_day"
  | "justified"
  | "bajada"
  | "descanso"
  | "sin"

export type DiaReporte = {
  fecha: string
  /** Lun, Mar, …  */
  nombre: string
  esDomingo: boolean
  estado: EstadoDia
  horasExtra: number
}

export type FilaEmpleado = {
  employeeId: string
  nombre: string
  puesto: string | null
  rol: string | null
  /* La asistencia es de la semana, pero su alta en la obra no la cubre: o se
     dio de alta después y se capturó hacia atrás, o anduvo apoyando sin alta.
     Se reporta igual — la asistencia es el hecho — pero se marca. */
  altaFueraDeRango: boolean
  dias: DiaReporte[]
  asistencias: number
  faltas: number
  medios: number
  justificadas: number
  bajadas: number
  sinRegistro: number
  horasExtra: number
  /** Horas extra capturadas en domingo, dentro del total de arriba. */
  horasExtraDomingo: number
}

export type ObraReporte = {
  obraId: string
  nombre: string
  codigo: string | null
  estado: string
  filas: FilaEmpleado[]
  asistencias: number
  faltas: number
  horasExtra: number
}

export type SinObra = {
  employeeId: string
  nombre: string
  puesto: string | null
}

/** Pertenece a una obra, pero no se le capturó ni un día en la semana. */
export type SinAsistencia = {
  employeeId: string
  nombre: string
  puesto: string | null
  /** Obra(s) a las que pertenece, para saber a quién reclamarle la captura. */
  obras: string
}

export type ReporteAsistencia = {
  weekStart: string
  weekEnd: string
  etiquetaSemana: string
  generadoPor: string
  fechas: { fecha: string; nombre: string; esDomingo: boolean }[]
  obras: ObraReporte[]
  /* Dos situaciones distintas y se separan a propósito: a uno hay que
     capturarle la semana, al otro hay que asignarlo a una obra. */
  sinAsistencia: SinAsistencia[]
  sinObra: SinObra[]
  /** Exentos de asistencia (Administración) que se dejaron fuera de sinObra. */
  exentos: number
  /** Cuántas filas entraron por asistencia sin un alta que cubra la semana. */
  altasFueraDeRango: number
  totales: {
    trabajadores: number
    asistencias: number
    faltas: number
    medios: number
    justificadas: number
    bajadas: number
    sinRegistro: number
    horasExtra: number
    horasExtraDomingo: number
    /** Días que se debieron capturar (trabajadores × 6). */
    diasEsperados: number
  }
}

const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"]
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

export function fechaCorta(iso: string): string {
  const d = new Date(iso + "T00:00:00")
  if (Number.isNaN(d.getTime())) return iso
  return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`
}

export function diaCorto(iso: string): string {
  const d = new Date(iso + "T00:00:00")
  if (Number.isNaN(d.getTime())) return iso
  return `${d.getDate()} ${MESES[d.getMonth()]}`
}

/** Letra con la que se pinta cada estado en la cuadrícula. */
export const LETRA: Record<EstadoDia, string> = {
  present: "A",
  absent: "F",
  half_day: "½",
  justified: "J",
  bajada: "B",
  descanso: "—",
  sin: "·",
}

export const ETIQUETA: Record<EstadoDia, string> = {
  present: "Asistió",
  absent: "Falta",
  half_day: "Medio día",
  justified: "Justificada",
  bajada: "Bajada",
  descanso: "Descanso",
  sin: "Sin registro",
}

export function nombreArchivo(r: ReporteAsistencia, ext: string): string {
  return `RAFSA_asistencia_${r.weekStart}_a_${r.weekEnd}.${ext}`
}

function sumarDias(weekStart: string): { fecha: string; nombre: string; esDomingo: boolean }[] {
  const out: { fecha: string; nombre: string; esDomingo: boolean }[] = []
  const base = new Date(weekStart + "T00:00:00Z")
  for (let i = 0; i < 7; i++) {
    const d = new Date(base)
    d.setUTCDate(base.getUTCDate() + i)
    const fecha = d.toISOString().split("T")[0]
    out.push({ fecha, nombre: DIAS[d.getUTCDay()], esDomingo: d.getUTCDay() === 0 })
  }
  return out
}

/**
 * Arma el reporte de la semana.
 *
 * @param weekStart Lunes de la semana, 'yyyy-mm-dd'.
 * @param weekEnd   Domingo de la semana, 'yyyy-mm-dd'.
 */
export async function cargarReporteAsistencia(
  weekStart: string,
  weekEnd: string,
  etiquetaSemana: string,
  generadoPor: string,
): Promise<ReporteAsistencia> {
  const fechas = sumarDias(weekStart)

  /* Todas las obras. No se filtran las completadas aquí: el reporte es de una
     semana que YA pasó, y una obra que se cerró después sigue teniendo su
     asistencia real de esa semana. Abajo se descarta la que no tuvo nada. */
  const { data: obrasData, error: errObras } = await supabase
    .from("obras")
    .select("id, name, code, status")
    .order("name")
  if (errObras) throw errObras

  const obras = (obrasData ?? []) as { id: string; name: string; code: string | null; status: string }[]
  const obraIds = obras.map((o) => o.id)

  /* Todas las asignaciones de esas obras. El traslape con la semana se
     decide abajo, porque el puesto (role_on_site) sirve aunque el alta no
     cubra la semana. */
  const { data: asigData, error: errAsig } = await supabase
    .from("obra_assignments")
    .select("obra_id, employee_id, role_on_site, assigned_from, assigned_to")
    .in("obra_id", obraIds.length ? obraIds : ["00000000-0000-0000-0000-000000000000"])
  if (errAsig) throw errAsig

  const asignaciones = (asigData ?? []) as {
    obra_id: string
    employee_id: string
    role_on_site: string | null
    assigned_from: string | null
    assigned_to: string | null
  }[]

  /* Sólo empleados ACTIVOS: a un dado de baja no se le reclama asistencia. */
  const { data: empData, error: errEmp } = await supabase
    .from("employees")
    .select("id, full_name, position_title, status")
    .eq("status", "active")
    .order("full_name")
  if (errEmp) throw errEmp

  const empleados = (empData ?? []) as {
    id: string
    full_name: string
    position_title: string | null
  }[]
  const empById = new Map(empleados.map((e) => [e.id, e]))

  /* Puestos exentos de asistencia — hoy es Administración. Nunca van a obra,
     así que listarlos como "sin asignar" sería ruido permanente. Se usa la
     bandera del catálogo y no el nombre del puesto: si mañana marcan otro
     rol como exento, el reporte lo respeta sin tocar código. */
  const { data: exRoles, error: errEx } = await supabase
    .from("employee_roles")
    .select("employee_id, employee_roles_catalog!inner(attendance_exempt)")
    .eq("employee_roles_catalog.attendance_exempt", true)
  if (errEx) throw errEx
  const exentosIds = new Set(
    ((exRoles ?? []) as { employee_id: string | null }[])
      .map((r) => r.employee_id)
      .filter((v): v is string => !!v),
  )

  const { data: attData, error: errAtt } = await supabase
    .from("obra_attendance")
    .select("obra_id, employee_id, date, status, overtime_hours")
    .gte("date", weekStart)
    .lte("date", weekEnd)
  if (errAtt) throw errAtt

  const asistencia = (attData ?? []) as {
    obra_id: string
    employee_id: string
    date: string
    status: string
    overtime_hours: number | null
  }[]

  // Índice por obra+empleado+fecha para no recorrer el arreglo entero por día.
  const porClave = new Map<string, { status: string; overtime_hours: number | null }>()
  for (const a of asistencia) {
    porClave.set(`${a.obra_id}|${a.employee_id}|${a.date}`, a)
  }

  const conObra = new Set<string>()
  const obrasReporte: ObraReporte[] = []

  /* Quién pertenece a cada obra en ESTA semana.
   *
   * No basta con las altas. assigned_from guarda cuándo se CREÓ el registro,
   * no cuándo entró la persona: en la práctica se da de alta hoy y se captura
   * la asistencia de semanas anteriores hacia atrás. También hay quien apoya
   * en otra obra sin alta ahí. En los dos casos la asistencia existe, y la
   * asistencia es justo lo que este reporte reporta.
   *
   * Entonces la plantilla es la UNIÓN de dos cosas: las altas que traslapan
   * la semana, y cualquiera con asistencia registrada en esa obra esa semana.
   */
  type Miembro = { rol: string | null; porAsignacion: boolean }
  const plantilla = new Map<string, Map<string, Miembro>>()
  const rolDe = new Map<string, string | null>() // obra|emp -> puesto

  const traslapa = (desde: string | null, hasta: string | null) =>
    (!desde || desde <= weekEnd) && (!hasta || hasta >= weekStart)

  for (const a of asignaciones) {
    rolDe.set(`${a.obra_id}|${a.employee_id}`, a.role_on_site)
    if (!traslapa(a.assigned_from, a.assigned_to)) continue
    if (!plantilla.has(a.obra_id)) plantilla.set(a.obra_id, new Map())
    plantilla.get(a.obra_id)!.set(a.employee_id, { rol: a.role_on_site, porAsignacion: true })
  }

  for (const a of asistencia) {
    if (!a.obra_id || !a.employee_id) continue
    if (!plantilla.has(a.obra_id)) plantilla.set(a.obra_id, new Map())
    const m = plantilla.get(a.obra_id)!
    if (m.has(a.employee_id)) continue // ya entró por su alta
    m.set(a.employee_id, {
      rol: rolDe.get(`${a.obra_id}|${a.employee_id}`) ?? null,
      porAsignacion: false,
    })
  }

  let altasFueraDeRango = 0

  for (const o of obras) {
    const miembros = plantilla.get(o.id)
    const filas: FilaEmpleado[] = []

    for (const [employeeId, info] of miembros ?? []) {
      const emp = empById.get(employeeId)
      if (!emp) continue // inactivo o borrado
      conObra.add(emp.id)
      const asig = { employee_id: employeeId, role_on_site: info.rol }
      if (!info.porAsignacion) altasFueraDeRango++

      const dias: DiaReporte[] = []
      let asistencias = 0, faltas = 0, medios = 0, justificadas = 0
      let bajadas = 0, sinRegistro = 0, horasExtra = 0, horasExtraDomingo = 0

      for (const f of fechas) {
        const rec = porClave.get(`${o.id}|${emp.id}|${f.fecha}`)
        const he = Number(rec?.overtime_hours) || 0
        horasExtra += he
        if (f.esDomingo) horasExtraDomingo += he

        let estado: EstadoDia
        if (f.esDomingo) {
          // El domingo no es asistencia ni falta: se paga igual.
          estado = "descanso"
        } else if (!rec) {
          estado = "sin"
          sinRegistro += 1
          faltas += 1 // sin registro cuenta como falta, igual que en nómina
        } else {
          estado = (rec.status as EstadoDia) ?? "sin"
          if (estado === "present") asistencias += 1
          else if (estado === "bajada") { bajadas += 1; asistencias += 1 }
          else if (estado === "half_day") { medios += 1; faltas += 0.5; asistencias += 0.5 }
          else if (estado === "justified") { justificadas += 1; faltas += 1 }
          else if (estado === "absent") faltas += 1
        }

        dias.push({ fecha: f.fecha, nombre: f.nombre, esDomingo: f.esDomingo, estado, horasExtra: he })
      }

      filas.push({
        employeeId: emp.id,
        nombre: emp.full_name,
        puesto: emp.position_title,
        rol: asig.role_on_site,
        altaFueraDeRango: !info.porAsignacion,
        dias,
        asistencias, faltas, medios, justificadas, bajadas, sinRegistro,
        horasExtra, horasExtraDomingo,
      })
    }

    if (filas.length === 0) continue

    filas.sort((a, b) => {
      const ad = a.rol === "director_obra" ? 0 : 1
      const bd = b.rol === "director_obra" ? 0 : 1
      return ad !== bd ? ad - bd : a.nombre.localeCompare(b.nombre)
    })

    obrasReporte.push({
      obraId: o.id,
      nombre: o.name,
      codigo: o.code,
      estado: o.status,
      filas,
      asistencias: filas.reduce((s, f) => s + f.asistencias, 0),
      faltas: filas.reduce((s, f) => s + f.faltas, 0),
      horasExtra: filas.reduce((s, f) => s + f.horasExtra, 0),
    })
  }

  /* Pertenece a una obra pero no tiene NI UN registro en toda la semana, en
     ninguna obra. Se mide contra toda la semana y no contra su obra: quien
     está en la obra A sin días pero trabajó la B completa no es una captura
     faltante, y marcarlo sería ruido. Su renglón en la obra A ya muestra los
     seis días vacíos, que es donde se ve. */
  /* Reparto final de quien no quedó dentro de ninguna tabla de obra.
   *
   * La pertenencia aquí se mide con la obra a la que está asignado HOY, no
   * con la que cubriera la semana del reporte. Es la misma razón de siempre:
   * assigned_from guarda cuándo se creó el alta, no cuándo entró la persona,
   * así que un alta del 1 de diciembre no significa que no perteneciera a la
   * obra en noviembre. Clasificar por el traslape mandaba a "sin obra" a
   * gente que sí tiene obra, nada más con el alta capturada tarde.
   *
   * Las tablas por obra SÍ siguen armándose por traslape más asistencia: un
   * alta posterior no debe inyectar seis faltas falsas en una semana que ya
   * pasó. Lo que cambia aquí es sólo en qué bloque cae la persona.
   */
  const obrasVivas = new Map(
    obras.filter((o) => (o.status ?? "").toLowerCase() !== "closed").map((o) => [o.id, o]),
  )
  const hoyISO = new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" })

  const obraActualPorEmp = new Map<string, string[]>()
  for (const a of asignaciones) {
    const ob = obrasVivas.get(a.obra_id)
    if (!ob) continue
    if (a.assigned_to && a.assigned_to < hoyISO) continue // ya salió
    const lista = obraActualPorEmp.get(a.employee_id) ?? []
    const etiqueta = ob.code ? `${ob.code} · ${ob.name}` : ob.name
    if (!lista.includes(etiqueta)) lista.push(etiqueta)
    obraActualPorEmp.set(a.employee_id, lista)
  }

  /* Con obra pero sin un solo día capturado en toda la semana. Se mide
     contra la semana completa y no contra una obra: quien está en la obra A
     sin días pero trabajó la B completa no es una captura faltante. */
  const conAlgunRegistro = new Set(asistencia.map((a) => a.employee_id))
  const sinAsistencia: SinAsistencia[] = empleados
    // Los exentos tampoco se reclaman aquí: no se les toma asistencia.
    .filter((e) => !conAlgunRegistro.has(e.id) && obraActualPorEmp.has(e.id) && !exentosIds.has(e.id))
    .map((e) => ({
      employeeId: e.id,
      nombre: e.full_name,
      puesto: e.position_title,
      obras: (obraActualPorEmp.get(e.id) ?? []).join("  ·  "),
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre))

  const yaListado = new Set(sinAsistencia.map((p) => p.employeeId))

  const libres = empleados.filter(
    (e) => !conObra.has(e.id) && !yaListado.has(e.id) && !obraActualPorEmp.has(e.id),
  )
  const sinObra: SinObra[] = libres
    .filter((e) => !exentosIds.has(e.id))
    .map((e) => ({ employeeId: e.id, nombre: e.full_name, puesto: e.position_title }))
  const exentos = libres.length - sinObra.length

  const todas = obrasReporte.flatMap((o) => o.filas)
  const sum = (f: (x: FilaEmpleado) => number) => todas.reduce((s, x) => s + f(x), 0)

  return {
    weekStart,
    weekEnd,
    etiquetaSemana,
    generadoPor,
    fechas,
    obras: obrasReporte,
    sinAsistencia,
    sinObra,
    exentos,
    altasFueraDeRango,
    totales: {
      /* Personas distintas: quien está en dos obras aparece en los dos
         bloques, pero es una sola persona. Los días esperados sí van por
         asignación, que es lo que se captura. */
      trabajadores: new Set(todas.map((f) => f.employeeId)).size,
      asistencias: sum((f) => f.asistencias),
      faltas: sum((f) => f.faltas),
      medios: sum((f) => f.medios),
      justificadas: sum((f) => f.justificadas),
      bajadas: sum((f) => f.bajadas),
      sinRegistro: sum((f) => f.sinRegistro),
      horasExtra: sum((f) => f.horasExtra),
      horasExtraDomingo: sum((f) => f.horasExtraDomingo),
      diasEsperados: todas.length * 6,
    },
  }
}

/** 1 decimal sólo si hace falta: 3 y no 3.0, pero 2.5 sí. */
export function num(n: number): string {
  const r = Math.round(n * 10) / 10
  return Number.isInteger(r) ? String(r) : r.toFixed(1)
}

export { esDomingo }
