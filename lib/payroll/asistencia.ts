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

export type HorasExtraSemana = {
  /** Las que se pagan. */
  horas: number
  /** Las que se descartaron por venir repetidas el mismo día en otra obra. */
  espejeadas: number
  /** Días en los que se descartó algo, para poder explicarlo. */
  diasEspejeados: string[]
}

/**
 * Horas extra de la semana completa, domingo incluido, sin contar dos veces
 * las que vienen espejeadas entre obras.
 *
 * Dos cosas que resuelve:
 *
 * 1. El domingo. Los cálculos de nómina recorren sólo los seis días laborales
 *    para contar faltas, así que las horas del domingo quedarían fuera si se
 *    sumaran dentro de ese recorrido. Aquí se recorren los siete.
 *
 * 2. El espejeo. Quien está en dos obras —típicamente un director— lleva un
 *    registro de asistencia por obra, y en la práctica se le capturan LAS
 *    MISMAS horas extra en las dos. Sumarlas las pagaba dobles: alguien con
 *    11 h en una obra y 11 h en otra el mismo día cobraba 22 horas extra en
 *    un solo día, que es físicamente imposible.
 *
 * La regla: por día se suman los valores DISTINTOS, no los registros. Dos
 * obras con 6 h cada una son 6 h, porque son las mismas 6 h vistas desde dos
 * lados. Dos obras con 3 h y 5 h son 8 h, porque son horas distintas y sí se
 * trabajaron aparte.
 *
 * El efecto secundario conocido: si de verdad trabajó 3 h extra en una obra
 * y otras 3 h en otra el mismo día, se le pagan 3 y no 6. No hay forma de
 * distinguir ese caso del espejeo con los datos que hay, y equivocarse a la
 * baja se corrige capturando horas distintas; equivocarse a la alta sale de
 * la caja sin que nadie lo note.
 */
export function horasExtraDeLaSemana(
  registros: { date?: string | null; overtime_hours?: number | string | null }[],
): HorasExtraSemana {
  // Agrupa por día: el espejeo siempre es el mismo día en obras distintas,
  // porque una obra no puede tener dos registros del mismo día por persona.
  const porDia = new Map<string, number[]>()
  for (const r of registros ?? []) {
    const h = Number(r?.overtime_hours) || 0
    if (h <= 0) continue
    const dia = r?.date ?? "sin-fecha"
    const lista = porDia.get(dia) ?? []
    lista.push(h)
    porDia.set(dia, lista)
  }

  let horas = 0
  let espejeadas = 0
  const diasEspejeados: string[] = []

  for (const [dia, valores] of porDia) {
    const distintos = [...new Set(valores)]
    const suma = valores.reduce((a, b) => a + b, 0)
    const neto = distintos.reduce((a, b) => a + b, 0)
    horas += neto
    if (neto !== suma) {
      espejeadas += suma - neto
      if (dia !== "sin-fecha") diasEspejeados.push(dia)
    }
  }

  return {
    horas: redondear(horas),
    espejeadas: redondear(espejeadas),
    diasEspejeados: diasEspejeados.sort(),
  }
}

function redondear(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}
