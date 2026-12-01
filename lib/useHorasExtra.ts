"use client"

// lib/useHorasExtra.ts
//
// Contador de horas extra que aguanta clics seguidos.
//
// El problema que resuelve: antes cada clic en "+" mandaba su propia
// escritura a la base y esperaba la respuesta para refrescar. Dar diez clics
// rápidos salía mal por tres razones a la vez:
//
//   1. El clic leía las horas del registro, que no se actualiza hasta que
//      vuelve la respuesta. Diez clics sobre un valor viejo escribían diez
//      veces el mismo número.
//   2. Los botones se deshabilitaban mientras guardaba, así que los clics
//      de en medio se perdían.
//   3. Dos respuestas podían llegar al revés y la vieja pisaba a la nueva.
//
// Aquí el valor vive primero en pantalla y la escritura se manda UNA sola
// vez, cuando el usuario deja de hacer clic. Diez clics son diez incrementos
// visibles y un solo viaje a la base.

import { useCallback, useEffect, useRef, useState } from "react"

/** Espera desde el último clic antes de escribir. */
const RETARDO_MS = 450

export const HORAS_MIN = 0
export const HORAS_MAX = 24

type Pendiente = {
  timer: ReturnType<typeof setTimeout>
  empId: string
  date: string
}

export function useHorasExtra(
  guardar: (empId: string, date: string, horas: number) => Promise<void>,
) {
  /** Valores tecleados que todavía no se confirman contra la base. */
  const [local, setLocal] = useState<Record<string, number>>({})
  const localRef = useRef<Record<string, number>>({})
  const pendientes = useRef<Record<string, Pendiente>>({})
  const guardarRef = useRef(guardar)

  useEffect(() => {
    guardarRef.current = guardar
  }, [guardar])

  const enviar = useCallback(async (key: string, empId: string, date: string) => {
    delete pendientes.current[key]
    const horas = localRef.current[key]
    if (horas == null) return
    try {
      await guardarRef.current(empId, date, horas)
    } catch (e) {
      console.error(e)
      return // se queda el valor en pantalla; el siguiente clic reintenta
    }
    // Sólo suelto el valor local si nadie volvió a hacer clic mientras se
    // guardaba. Si cambió, ya hay otro temporizador en camino con el nuevo.
    if (localRef.current[key] === horas && !pendientes.current[key]) {
      const copia = { ...localRef.current }
      delete copia[key]
      localRef.current = copia
      setLocal(copia)
    }
  }, [])

  /** Valor a mostrar: lo que se lleva en pantalla, o lo guardado. */
  const horasDe = useCallback(
    (empId: string, date: string, guardadas: number | null | undefined): number => {
      const key = `${empId}-${date}`
      const v = local[key]
      return v != null ? v : Number(guardadas) || 0
    },
    [local],
  )

  /** Un clic o una tecla: se ve de inmediato, se guarda al final. */
  const ajustar = useCallback(
    (empId: string, date: string, horas: number) => {
      const key = `${empId}-${date}`
      const v = Math.max(HORAS_MIN, Math.min(HORAS_MAX, Math.round(Number(horas) || 0)))

      const copia = { ...localRef.current, [key]: v }
      localRef.current = copia
      setLocal(copia)

      const previo = pendientes.current[key]
      if (previo) clearTimeout(previo.timer)
      pendientes.current[key] = {
        empId,
        date,
        timer: setTimeout(() => void enviar(key, empId, date), RETARDO_MS),
      }
    },
    [enviar],
  )

  // Si la pantalla se cierra con algo sin mandar, se manda ya. Perder las
  // horas por cambiar de semana sería peor que una escritura de más.
  useEffect(() => {
    const vivos = pendientes.current
    return () => {
      for (const key of Object.keys(vivos)) {
        const p = vivos[key]
        clearTimeout(p.timer)
        const horas = localRef.current[key]
        if (horas != null) void guardarRef.current(p.empId, p.date, horas).catch(() => {})
      }
    }
  }, [])

  return { horasDe, ajustar }
}
