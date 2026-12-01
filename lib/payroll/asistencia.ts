// lib/payroll/asistencia.ts
//
// Reglas del domingo en la asistencia.
//
// El domingo es el día de descanso pagado: va incluido en el sueldo semanal
// y NO se marca asistencia ni falta, porque se paga igual se presente o no
// (de hecho sólo se gana trabajando los otros seis días, ver sueldo.ts).
//
// Pero quien SÍ trabaja en domingo no está cubriendo su jornada: todo ese
// día se paga como horas extra. Por eso el domingo acepta horas extra aunque
// no acepte estado, y la fila que se crea lleva el estado 'descanso', que no
// cuenta como asistencia ni como falta en ningún cálculo.

/** Estado de las filas de domingo: no es asistencia ni falta. */
export const ESTADO_DESCANSO = "descanso"

/**
 * ¿La fecha 'yyyy-mm-dd' cae en domingo?
 *
 * Se parsea en UTC a propósito: las fechas de obra_attendance son 'date'
 * sin hora, y leerlas en hora local corre el día en zonas al oeste de
 * Greenwich y acabaría tratando el sábado como domingo.
 */
export function esDomingo(fechaISO: string): boolean {
  if (!fechaISO) return false
  const d = new Date(fechaISO + "T00:00:00Z")
  return !Number.isNaN(d.getTime()) && d.getUTCDay() === 0
}

/** Estado con el que se crea una fila nueva según el día. */
export function estadoPorDefecto(fechaISO: string): string {
  return esDomingo(fechaISO) ? ESTADO_DESCANSO : "present"
}

/**
 * Horas extra de la semana completa, domingo incluido.
 *
 * Los cálculos de nómina recorren sólo los seis días laborales para contar
 * faltas, así que las horas del domingo quedarían fuera si se sumaran dentro
 * de ese recorrido. Aquí se suman sobre TODOS los registros de la semana.
 */
export function horasExtraDeLaSemana(
  registros: { overtime_hours?: number | string | null }[],
): number {
  let horas = 0
  for (const r of registros) horas += Number(r?.overtime_hours) || 0
  return horas
}
