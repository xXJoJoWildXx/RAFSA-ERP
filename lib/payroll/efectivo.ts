// lib/payroll/efectivo.ts
//
// Qué se entrega en efectivo cuando el depósito fiscal supera al sueldo real.
//
// efectivo = sueldo real - depósito fiscal. Si el fiscal es MAYOR, la resta
// da negativo, y antes ese negativo se sumaba a los subtotales y al total:
// el sobredepósito de una persona se repartía como si fuera menos efectivo
// para todos los demás. En una corrida real eso escondió $10,502.60.
//
// Pero el efectivo es dinero físico que se entrega en la mano, y no existe
// el efectivo negativo. Si el fiscal cubre o supera el sueldo real, a esa
// persona simplemente no le toca efectivo: se le deposita lo fiscal y ya.
// No hay nada que descontarle, ni a ella ni al resto.
//
// Entonces: cero para sumar, y "Sin efectivo" para mostrar.

/** Texto que ocupa el lugar del importe cuando no hay efectivo que entregar. */
export const SIN_EFECTIVO = "Sin efectivo"

type Renglon = {
  real_total?: number | null
  efectivo?: number | null
}

/**
 * ¿El depósito fiscal superó al sueldo real?
 *
 * Estrictamente mayor: un efectivo de exactamente $0.00 es un importe real
 * y se sigue mostrando como $0.00, no como "Sin efectivo".
 */
export function sinEfectivo(l: Renglon): boolean {
  if (l?.real_total == null) return false // pendiente: no se sabe todavía
  return (Number(l?.efectivo) || 0) < 0
}

/**
 * Efectivo que de verdad se entrega. Es lo único que debe sumarse.
 *
 * El valor crudo se conserva en el renglón para no perder el rastro del
 * sobredepósito; lo que nunca sale de aquí es un número negativo.
 */
export function efectivoAPagar(l: Renglon): number {
  if (l?.real_total == null) return 0 // sin sueldo real todavía
  const e = Number(l?.efectivo) || 0
  return e > 0 ? e : 0
}

/** Suma de los efectivos que sí se entregan. */
export function sumarEfectivo(lineas: Renglon[]): number {
  const t = (lineas ?? []).reduce((s, l) => s + efectivoAPagar(l), 0)
  return Math.round((t + Number.EPSILON) * 100) / 100
}

/* ───────────────────────────────────────────
   Quién entra en la corrida
   ─────────────────────────────────────────── */

type RenglonCorrida = { match_status?: string | null }

/**
 * ¿Este renglón queda FUERA de la corrida?
 *
 * En aguinaldo la corrida es contra el documento fiscal: quien no viene en
 * él no se paga por aquí. Sale en su propia tabla al final, como aviso de
 * que falta incluirlo, y no suma en ningún total.
 *
 * En nómina es al revés y por eso no aplica: no venir en el documento
 * significa que esa semana no tuvo depósito fiscal, así que TODO su sueldo
 * se le entrega en efectivo. Ahí el renglón sí cuenta.
 */
export function fueraDeLaCorrida(l: RenglonCorrida, kind: string | null | undefined): boolean {
  return kind === "aguinaldo" && l?.match_status === "sin_fiscal"
}

/** Separa los renglones que cuentan de los que sólo se informan. */
export function separarSinFiscal<T extends RenglonCorrida>(
  lineas: T[],
  kind: string | null | undefined,
): { dentro: T[]; fuera: T[] } {
  const dentro: T[] = []
  const fuera: T[] = []
  for (const l of lineas ?? []) (fueraDeLaCorrida(l, kind) ? fuera : dentro).push(l)
  return { dentro, fuera }
}
