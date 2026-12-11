// lib/payroll/types.ts
// Tipos del módulo de Nómina (conciliación fiscal vs real → efectivo).

/** Una línea de empleado leída del documento CONTPAQi (Lista de Raya). */
export type ContpaqiLine = {
  codigo: string
  nombre: string
  departamento: string | null
  percepciones: number
  deducciones: number
  neto: number
}

/** Resultado de parsear el archivo CONTPAQi. */
export type ContpaqiParseResult = {
  lines: ContpaqiLine[]
  grandTotalNeto: number | null
  parsedSumNeto: number
  periodLabel: string | null
  periodStart: string | null // yyyy-mm-dd (declarado en el documento, informativo)
  periodEnd: string | null
  companyName: string | null
}

/** Estado de empate de cada renglón de la conciliación. */
export type ReconStatus =
  | "matched"
  | "unmatched"
  | "sin_asistencia"
  | "sin_fiscal"
  /** Aparece en el documento de aguinaldo pero no tiene aguinaldo capturado en el ERP */
  | "sin_aguinaldo"

/** Qué documento se está conciliando. */
export type ReconKind = "nomina" | "aguinaldo"

/** Un renglón de la conciliación (por empleado). */
export type ReconLine = {
  codigo: string | null
  employee_id: string | null
  employee_name_raw: string | null // nombre tal como viene en el documento
  employee_name_erp: string | null // nombre registrado en el ERP
  departamento_raw: string | null // "obra" como aparece en el reporte de nómina
  obra_names_erp: string[] // obra(s) registradas en el ERP esa semana
  real_total: number | null // nómina: sueldo real de la semana · aguinaldo: employees.aguinaldo_amount
  fiscal_neto: number // NETO del documento ; 0 si no aparece en el documento
  efectivo: number // real_total - fiscal_neto
  bank_name: string | null
  account_number: string | null
  interbank_clabe: string | null
  match_status: ReconStatus
  flags: string[]
  /** Vacaciones pagadas en esta corrida. real_total y efectivo YA la incluyen;
   *  esto es el desglose para el documento y para la base. */
  vacaciones?: VacacionesEnNomina | null
  /** Horas extra que NO se pagaron por venir repetidas el mismo día en otra
   *  obra. Es un aviso para la pantalla: el total ya viene sin ellas. */
  horas_espejeadas?: number | null
}

/** Desglose del pago de vacaciones agregado a un renglón de la nómina. */
export type VacacionesEnNomina = {
  /** Años cumplidos desde la ÚLTIMA contratación (al recontratado no se le suma). */
  anios: number
  /** Aniversario que se está pagando. Es la llave del registro de cobro. */
  aniversario: string | null
  dias: number
  salario_diario: number
  importe: number
  prima: number
  total: number
}

/** Resultado completo de la conciliación (preview, antes de guardar). */
export type ReconResult = {
  /** "nomina" = semanal contra asistencia; "aguinaldo" = anual contra employees.aguinaldo_amount */
  kind: ReconKind
  week_start: string
  week_end: string
  period_label: string | null
  doc_period_start: string | null
  doc_period_end: string | null
  source_object_path: string | null
  source_file_name: string | null
  fiscal_total_neto: number | null // Total Gral. del documento
  parsed_sum_neto: number // suma de los NETO parseados
  totals: { real: number; fiscal: number; efectivo: number }
  counts: {
    total: number
    matched: number
    unmatched: number
    sin_asistencia: number
    sin_fiscal: number
    sin_aguinaldo: number
  }
  lines: ReconLine[]
}
