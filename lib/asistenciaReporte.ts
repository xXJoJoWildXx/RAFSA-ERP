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

export type ReporteAsistencia = {
  weekStart: string
  weekEnd: string
  etiquetaSemana: string
  generadoPor: string
  fechas: { fecha: string; nombre: string; esDomingo: boolean }[]
  obras: ObraReporte[]
  sinObra: SinObra[]
  /** Exentos de asistencia (Administración) que se dejaron fuera de sinObra. */
  exentos: number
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

  /* Obras vivas. Una obra completada ya liberó a su equipo, así que no tiene
     asistencia que reportar en la semana. */
  const { data: obrasData, error: errObras } = await supabase
    .from("obras")
    .select("id, name, code, status")
    .not("status", "eq", "closed")
    .order("name")
  if (errObras) throw errObras

  const obras = (obrasData ?? []) as { id: string; name: string; code: string | null; status: string }[]
  const obraIds = obras.map((o) => o.id)

  /* Asignaciones vigentes DURANTE la semana, no sólo hoy: alguien que salió
     el miércoles sí trabajó parte de esta semana y debe aparecer. */
  const { data: asigData, error: errAsig } = await supabase
    .from("obra_assignments")
    .select("obra_id, employee_id, role_on_site, assigned_from, assigned_to")
    .in("obra_id", obraIds.length ? obraIds : ["00000000-0000-0000-0000-000000000000"])
    .lte("assigned_from", weekEnd)
    .or(`assigned_to.is.null,assigned_to.gte.${weekStart}`)
  if (errAsig) throw errAsig

  const asignaciones = (asigData ?? []) as {
    obra_id: string
    employee_id: string
    role_on_site: string | null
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

  for (const o of obras) {
    const delObra = asignaciones.filter((a) => a.obra_id === o.id)
    const filas: FilaEmpleado[] = []

    for (const asig of delObra) {
      const emp = empById.get(asig.employee_id)
      if (!emp) continue // inactivo o borrado
      conObra.add(emp.id)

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

  /* Los que no aparecieron en ninguna obra: activos, sin nada registrado.
     Fuera los exentos de asistencia: su lugar no es la obra. */
  const libres = empleados.filter((e) => !conObra.has(e.id))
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
    sinObra,
    exentos,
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
