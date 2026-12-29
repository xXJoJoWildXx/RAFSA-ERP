"use client"

// Ruta del panel de administración (rol "user"). Misma pantalla que admin:
// quién puede cancelar un pago lo decide la policy de la base, no esto.
import { InventarioPagosScreen } from "@/components/screens/inventarioPagos"

export default function Page() {
  return <InventarioPagosScreen allowed={["user"]} />
}
