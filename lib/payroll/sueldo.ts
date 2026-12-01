// lib/payroll/sueldo.ts
//
// Sueldo real de la semana descontando faltas.
//
// La semana corre de lunes a domingo: se trabajan SEIS días (lunes a sábado)
// y el domingo es el día de descanso pagado. Por eso real_salary cubre siete
// días y cada falta descuenta un séptimo.
//
// El domingo NO es un regalo: es el descanso que se gana trabajando la
// semana (artículo 69 de la LFT). Si el trabajador faltó los seis días, no
// hay semana trabajada y no hay domingo que pagar: el sueldo real es cero.
// Antes la resta proporcional dejaba justo un séptimo en ese caso y se le
// terminaba pagando el domingo a alguien que no se presentó ningún día.
//
// Viáticos, bonificaciones y horas extra NO pasan por aquí: se suman aparte
// y se pagan aunque la semana se haya faltado completa.

/** Días que de verdad se trabajan en la semana (Lun–Sáb). */
export const DIAS_LABORALES = 6

/** Días que cubre el sueldo semanal (Lun–Dom, el domingo va pagado). */
export const DIAS_PAGADOS = 7

/**
 * Sueldo real a pagar según las faltas de la semana.
 *
 * @param realSalary  Sueldo semanal del trabajador (cubre los 7 días).
 * @param daysAbsent  Faltas de la semana; un medio día cuenta 0.5.
 */
export function sueldoPorFaltas(realSalary: number, daysAbsent: number): number {
  const sueldo = Number(realSalary) || 0
  const faltas = Number(daysAbsent) || 0

  if (sueldo <= 0) return 0
  if (faltas <= 0) return redondear(sueldo)

  // Semana faltada completa: ni los días trabajados ni el domingo.
  if (faltas >= DIAS_LABORALES) return 0

  return redondear(sueldo - (sueldo / DIAS_PAGADOS) * faltas)
}

function redondear(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}
