"use client"

import type { AppRole as UserRoleScreen } from "@/lib/permissions"
import { useBasePath } from "@/lib/appScope"

import Link from "next/link"
import { AdminLayout } from "@/components/admin-layout"
import { RoleGuard } from "@/lib/role-guard"
import { InventoryPagos } from "@/components/inventoryPagos"
import { Package, ClipboardList, Banknote } from "lucide-react"

export function InventarioPagosScreen({ allowed }: { allowed: UserRoleScreen[] }) {
  const basePath = useBasePath()
  return (
    <RoleGuard allowed={allowed}>
      <AdminLayout>
        <InventoryPagos
          headerRight={
            <div className="flex items-center rounded-lg border border-slate-700 overflow-hidden">
              <Link href={`${basePath}/inventario`} className="px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-700 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5" /> Catálogo
              </Link>
              <Link href={`${basePath}/inventario/ordenes`} className="px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-700 flex items-center gap-1.5">
                <ClipboardList className="w-3.5 h-3.5" /> Órdenes
              </Link>
              <span className="px-3 py-1.5 text-xs font-semibold bg-emerald-500/15 text-emerald-400 flex items-center gap-1.5">
                <Banknote className="w-3.5 h-3.5" /> Pagos
              </span>
            </div>
          }
        />
      </AdminLayout>
    </RoleGuard>
  )
}
