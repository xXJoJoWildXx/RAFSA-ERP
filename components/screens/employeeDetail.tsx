"use client"

import type { AppRole as UserRoleScreen } from "@/lib/permissions"
import { useBasePath } from "@/lib/appScope"

// Página de detalle de empleado, con tabs para perfil, documentos, DC3, historial salarial, datos bancarios, etc.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useRouter, useParams } from "next/navigation"
import Link from "next/link"

import { AdminLayout } from "@/components/admin-layout"
import { RoleGuard } from "@/lib/role-guard"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
// Card components unused after dark mode refactor — keeping import for stability
// import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Phone,
  Calendar,
  Clock,
  RefreshCw,
  ArrowLeft,
  Edit,
  AlertTriangle,
  Building2,
  AlertCircle,
  FileText,
  Download,
  Eye,
  Trash2,
  Plus,
  FolderOpen,
  History,
  Landmark,
  CreditCard,
  Wallet,
  X,
  LayoutDashboard,
  MapPin,
  Home,
  Ticket,
  Plane,
  Loader2,
  CheckCircle2,
  CalendarClock,
} from "lucide-react"
import { Calendar as BajadaCalendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { DateRange } from "react-day-picker"
import { supabase } from "@/lib/supabaseClient"
import { logActivity } from "@/lib/activityLog"
import { formatTenure, tenurePaused } from "@/lib/employeeTenure"
import {
  VIGENCIAS,
  vencimientoSugerido,
  estadoVigencia,
  formatVencimiento,
  hoyISO,
} from "@/lib/documentExpiry"
import {
  cargarPeriodos,
  fueRecontratado,
  formatPeriodo,
  type EmploymentPeriod,
} from "@/lib/employmentPeriods"
import { upcomingOccurrences, mexicoTodayISO } from "@/lib/foraneo/bajada"

// -------------------- Tipos reales de la DB --------------------

type EmployeeRow = {
  id: string
  user_id: string | null
  full_name: string
  email: string | null
  phone: string | null
  status: string
  hire_date: string | null
  tenure_accumulated_days?: number | null
  tenure_started_on?: string | null
  photo_url: string | null
  imss_number: string | null
  rfc: string | null
  payroll_code: string | null
  birth_date: string | null
  real_salary: number | string
  bonus_amount: number | string
  overtime_hour_cost: number | string
  viatics_amount: number | string
  aguinaldo_amount: number | string
  infonavit_amount: number | string
  bank_name: string | null
  account_number: string | null
  interbank_clabe: string | null
  emergency_contact: string | null
  is_foraneo: boolean
  residence_location: string | null
  next_bajada_date: string | null
  next_reingreso_date: string | null
  bajada_anchor_start: string | null
  bajada_anchor_end: string | null
  created_at: string
}

// Roles
type RoleCatalogRow = {
  id: string
  code: string
  name: string
  is_active: boolean
}

type EmployeeRoleJoinRow = {
  employee_id: string
  role_id: string
  employee_roles_catalog: RoleCatalogRow | RoleCatalogRow[] | null
}

type EmployeeRole = {
  id: string
  code: string
  name: string
}

// Fila de obra
type ObraRow = {
  id: string
  name: string | null
  status: string | null
}

type ObraAssignmentWithObra = {
  employee_id: string
  obra_id: string
  assigned_from: string | null
  assigned_to: string | null
  obras: ObraRow | ObraRow[] | null
}

type AssignedObra = {
  obraId: string
  name: string
  status: string | null
  /** Rango en que estuvo asignado; el fin existe si ya salió. */
  desde: string | null
  hasta: string | null
  /** La obra terminó: va al historial, no a las obras actuales. */
  completada: boolean
}

type EmployeeDetail = {
  id: string
  user_id: string | null
  name: string
  email: string | null
  phone: string | null
  statusUi: "Activo" | "Inactivo" | "De permiso"
  statusRaw: string
  joinDate: string | null
  /** Antigüedad real, ya descontando el tiempo que estuvo de baja. */
  tenure: string
  /** true si la antigüedad está detenida porque está inactivo. */
  tenurePaused: boolean

  avatar: string
  imss_number: string | null
  rfc: string | null
  payroll_code: string | null
  birth_date: string | null
  real_salary: number
  bonus_amount: number
  overtime_hour_cost: number
  viatics_amount: number
  aguinaldo_amount: number
  infonavit_amount: number
  bank_name: string | null
  account_number: string | null
  interbank_clabe: string | null
  emergency_contact: string | null
  is_foraneo: boolean
  residence_location: string | null
  next_bajada_date: string | null
  next_reingreso_date: string | null
  bajada_anchor_start: string | null
  bajada_anchor_end: string | null
  created_at: string
  photo_url: string | null
  roles: EmployeeRole[]
}

type EditEmployeeForm = {
  full_name: string
  email: string
  phone: string
  status: "active" | "inactive"
  hire_date: string

  birth_date: string
  imss_number: string
  rfc: string
  payroll_code: string
  emergency_contact: string
  real_salary: string
  bonus_amount: string
  overtime_hour_cost: string
  viatics_amount: string
  aguinaldo_amount: string
  infonavit_amount: string
}

type BankingForm = {
  bank_name: string
  account_number: string
  interbank_clabe: string
}

// -------------------- Historial salarial --------------------

type EmployeeSalaryHistoryRow = {
  id: string
  employee_id: string
  real_salary: number
  bonus_amount: number
  overtime_hour_cost: number
  viatics_amount: number
  aguinaldo_amount: number
  infonavit_amount: number
  valid_from: string
  valid_to: string | null
  changed_by: string | null
  changed_by_name: string
  change_reason: string | null
  created_at: string
}

// -------------------- Documentos --------------------

type EmployeeDocType =
  | "tax_certificate"
  | "birth_certificate"
  | "imss"
  | "imss_alta"
  | "curp"
  | "ine"
  | "address_proof"
  | "profile_photo"

type RequiredEmployeeDocType = Exclude<EmployeeDocType, "profile_photo">

const REQUIRED_DOCS: RequiredEmployeeDocType[] = [
  "tax_certificate",
  "birth_certificate",
  "imss",
  "imss_alta",
  "curp",
  "ine",
  "address_proof",
]

const DOC_LABELS: Record<EmployeeDocType, string> = {
  tax_certificate: "Constancia de Situación Fiscal",
  birth_certificate: "Acta de Nacimiento",
  imss: "IMSS",
  imss_alta: "Alta IMSS",
  curp: "CURP",
  ine: "INE",
  address_proof: "Comprobante de domicilio",
  profile_photo: "Foto de perfil",
}

type EmployeeDocumentRow = {
  id?: string
  employee_id: string
  doc_type: EmployeeDocType
  storage_bucket: string
  storage_path: string
  file_name: string | null
  mime_type: string | null
  file_size: number | null
  /** Fecha de caducidad. NULL = no caduca. Hoy sólo la constancia fiscal. */
  expires_on: string | null
  created_at?: string
  updated_at?: string
}

type EmployeeDocumentsApiResponse = {
  documents: EmployeeDocumentRow[]
  signed_urls?: Partial<Record<EmployeeDocType, string>>
  profile_photo_url?: string | null
}

// -------------------- Documentos de Obra --------------------

type WorkFolderType = "dc3" | "medical_reports"

type WorkDocumentRow = {
  id: string
  employee_id: string
  folder_type: WorkFolderType
  storage_bucket: string
  storage_path: string
  file_name: string | null
  mime_type: string | null
  file_size: number | null
  /** Fecha de caducidad. NULL = no caduca. */
  expires_on: string | null
  created_at?: string
  updated_at?: string
}

type EmployeeWorkDocumentsApiResponse = {
  documents: WorkDocumentRow[]
  signed_urls?: Record<string, string>
}

// -------------------- Banking API --------------------

/** Forma REAL de GET /api/employee-banking. Antes este tipo decía que los
 *  campos venían al nivel superior; como se aplica con un `as`, TypeScript
 *  nunca lo comparó contra la respuesta y el popup se abría vacío. */
type EmployeeBankingApiResponse = {
  ok: boolean
  banking: {
    bank_name: string | null
    account_number: string | null
    interbank_clabe: string | null
  }
}

/**
 * Aviso de error del popup de edición.
 *
 * Reemplaza al alert() del navegador, que no dice de qué dato se trata ni
 * quién lo tiene. Cuando el choque es por un valor único muestra el valor
 * repetido y al empleado que ya lo usa, con acceso directo a su perfil.
 */
/**
 * Campo de vigencia de un documento.
 *
 * El botón de la izquierda rellena la fecha de un clic con la duración del
 * documento (DC3 1 año, reportes médicos 3 meses, constancia fiscal 1 año),
 * pero el campo queda libre: se puede escribir cualquier otra fecha o
 * vaciarlo para guardar el documento sin vencimiento.
 */
function CampoVigencia({
  clave,
  valor,
  onChange,
  idInput,
}: {
  clave: "dc3" | "medical_reports" | "tax_certificate"
  valor: string
  onChange: (v: string) => void
  idInput: string
}) {
  const sugerida = vencimientoSugerido(clave)
  const yaSugerida = valor === sugerida

  return (
    <div className="space-y-2">
      <Label htmlFor={idInput} className="text-slate-300">
        Vigencia{" "}
        <span className="text-xs font-normal text-slate-500">(opcional)</span>
      </Label>

      <div className="flex items-center gap-2">
        <Input
          id={idInput}
          type="date"
          min={hoyISO()}
          value={valor}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            onChange(e.target.value)
          }
          className="bg-slate-900/60 border-slate-700 text-slate-100"
        />

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange(sugerida)}
          disabled={yaSugerida}
          title={`Poner la vigencia estándar: ${VIGENCIAS[clave].etiqueta} a partir de hoy`}
          className={`
            cursor-pointer whitespace-nowrap disabled:opacity-100
            ${
              yaSugerida
                ? "border-[#0174bd]/50 bg-[#0174bd]/20 text-[#4da8e8]"
                : "border-slate-600 bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-slate-100 hover:border-slate-500"
            }
          `}
        >
          {VIGENCIAS[clave].etiqueta}
        </Button>

        {valor && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange("")}
            title="Guardar sin fecha de vencimiento"
            className="
              cursor-pointer px-2 bg-transparent text-slate-400
              hover:bg-red-500/15 hover:text-red-300
            "
          >
            <X className="w-4 h-4" />
          </Button>
        )}
      </div>

      <p className="text-[11px] leading-snug text-slate-500">
        {valor
          ? `Vence el ${formatVencimiento(valor)}. Puedes cambiar la fecha libremente.`
          : "Sin fecha, el documento no caduca."}
      </p>
    </div>
  )
}

/**
 * Botón de vigencia de un documento, para poner junto a "Ver" / "Abrir".
 *
 * Tiene tres caras según el estado del documento:
 *   · sin fecha → reloj,  "Vigencia"
 *   · con fecha → lápiz,  la fecha a la vista
 *   · vencido   → ciclo,  "Renovar", en rojo
 *
 * Al pulsarlo abre un popover con el campo de fecha, el botón rápido de la
 * duración estándar del documento y la opción de dejarlo sin vencimiento.
 * El estado del botón sale de la fecha YA GUARDADA, no de la del campo: hasta
 * que no se guarda, un documento vencido sigue pidiendo renovación.
 */
function BotonVigencia({
  clave,
  expiresOn,
  onGuardar,
  disabled,
}: {
  clave: "dc3" | "medical_reports" | "tax_certificate"
  expiresOn: string | null
  onGuardar: (nueva: string | null) => Promise<void>
  disabled?: boolean
}) {
  const [abierto, setAbierto] = useState(false)
  const [valor, setValor] = useState("")
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const estado = estadoVigencia(expiresOn)
  const vencido = estado.estado === "vencido"

  const abrir = (v: boolean) => {
    if (v) {
      // Si venció, se arranca con una vigencia nueva: renovar es el caso,
      // no releer la fecha muerta.
      setValor(expiresOn && !vencido ? expiresOn : vencimientoSugerido(clave))
      setError(null)
    }
    setAbierto(v)
  }

  const guardar = async (nueva: string | null) => {
    setGuardando(true)
    setError(null)
    try {
      await onGuardar(nueva)
      setAbierto(false)
    } catch (e: any) {
      console.error(e)
      setError(e?.message || "No se pudo guardar la vigencia.")
    } finally {
      setGuardando(false)
    }
  }

  /* El fondo va explícito en cada cara: la variante `outline` de shadcn trae
     bg-background, que en este tema es BLANCO, y sin pisarlo el botón sale
     blanco con letras grises. */
  const cara = vencido
    ? {
        Icono: RefreshCw,
        texto: "Renovar",
        titulo: `Venció el ${formatVencimiento(expiresOn)}. Captura la nueva vigencia.`,
        clase:
          "border-red-500/40 bg-red-500/15 text-red-300 hover:bg-red-500/25 hover:text-red-200 hover:border-red-500/60",
      }
    : expiresOn
      ? {
          Icono: Edit,
          texto: formatVencimiento(expiresOn),
          titulo:
            estado.estado === "por_vencer"
              ? `${estado.etiqueta}. Pulsa para cambiar la fecha.`
              : "Cambiar la fecha de vencimiento.",
          clase:
            estado.estado === "por_vencer"
              ? "border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 hover:text-amber-200 hover:border-amber-500/60"
              : "border-emerald-500/30 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/22 hover:text-emerald-200 hover:border-emerald-500/50",
        }
      : {
          Icono: Clock,
          texto: "Vigencia",
          titulo: "Este documento no tiene fecha de vencimiento registrada.",
          clase:
            "border-slate-600 bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-slate-100 hover:border-slate-500",
        }

  const sugerida = vencimientoSugerido(clave)

  return (
    <Popover open={abierto} onOpenChange={abrir}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          title={cara.titulo}
          className={`cursor-pointer whitespace-nowrap transition-all duration-150 ${cara.clase}`}
        >
          <cara.Icono className="w-4 h-4 mr-1.5" />
          {cara.texto}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        className="w-72 bg-slate-800 border-slate-700 text-slate-100 p-4 space-y-3"
      >
        <div className="space-y-1">
          <p className="text-sm font-medium text-slate-200">
            {vencido ? "Renovar documento" : "Fecha de vencimiento"}
          </p>
          <p className="text-[11px] leading-snug text-slate-500">
            {vencido
              ? `Venció el ${formatVencimiento(expiresOn)}.`
              : `La vigencia estándar es de ${VIGENCIAS[clave].etiqueta}, pero puedes poner la que necesites.`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Input
            type="date"
            min={hoyISO()}
            value={valor}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              setValor(e.target.value)
              setError(null)
            }}
            className="bg-slate-900/60 border-slate-700 text-slate-100"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setValor(sugerida)}
            disabled={valor === sugerida || guardando}
            title={`Poner ${VIGENCIAS[clave].etiqueta} a partir de hoy`}
            className={`
              cursor-pointer whitespace-nowrap disabled:opacity-100
              ${
                valor === sugerida
                  ? "border-[#0174bd]/50 bg-[#0174bd]/20 text-[#4da8e8]"
                  : "border-slate-600 bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-slate-100 hover:border-slate-500"
              }
            `}
          >
            {VIGENCIAS[clave].etiqueta}
          </Button>
        </div>

        {error && (
          <p className="text-[11px] leading-snug text-red-400">{error}</p>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => guardar(null)}
            disabled={guardando || !expiresOn}
            title="Dejar el documento sin fecha de vencimiento"
            className="
              cursor-pointer px-2 bg-transparent text-slate-400
              hover:bg-red-500/15 hover:text-red-300
              disabled:bg-transparent disabled:text-slate-600
            "
          >
            Quitar
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setAbierto(false)}
              disabled={guardando}
              className="
                cursor-pointer bg-transparent text-slate-400
                hover:bg-slate-700/70 hover:text-slate-100
              "
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => guardar(valor || null)}
              disabled={guardando || !valor}
              className="cursor-pointer bg-[#0174bd] hover:bg-[#0174bd]/90 text-white"
            >
              {guardando ? "Guardando..." : "Guardar"}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

function AvisoDeError({
  error,
  basePath,
}: {
  error: {
    titulo: string
    detalle: string
    campo?: string
    valor?: string
    duenio?: { id: string; full_name: string; status: string } | null
  }
  basePath: string
}) {
  return (
    <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 space-y-2.5">
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-red-500/15 border border-red-500/25 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-4 h-4 text-red-400" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-red-300">{error.titulo}</p>
          <p className="text-xs text-slate-400 mt-0.5">{error.detalle}</p>
        </div>
      </div>

      {error.valor && (
        <div className="rounded-md border border-red-500/20 bg-slate-900/50 px-3 py-2 space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-500 uppercase tracking-wide">
              {error.campo}
            </span>
            <span className="font-mono text-sm font-semibold text-slate-100">
              {error.valor}
            </span>
          </div>

          {error.duenio ? (
            <div className="flex items-center justify-between gap-3 border-t border-slate-700/60 pt-1.5">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500 uppercase tracking-wide">
                  Lo tiene asignado
                </p>
                <p className="text-sm text-slate-200 truncate">
                  {error.duenio.full_name}
                  <span
                    className={`ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${
                      error.duenio.status === "active"
                        ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                        : "bg-slate-600/30 text-slate-400 border-slate-600/50"
                    }`}
                  >
                    {error.duenio.status === "active" ? "Activo" : "Inactivo"}
                  </span>
                </p>
              </div>
              <Link
                href={`${basePath}/employees/${error.duenio.id}`}
                className="shrink-0 text-xs font-medium text-[#4da8e8] hover:text-[#4da8e8]/80 underline underline-offset-2"
              >
                Ver perfil
              </Link>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 border-t border-slate-700/60 pt-1.5">
              El empleado que lo tiene no está disponible para consultarse.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

// -------------------- Helpers --------------------

function mapDbStatusToUi(status: string): EmployeeDetail["statusUi"] {
  const normalized = status?.toLowerCase()
  if (normalized === "active") return "Activo"
  if (normalized === "inactive") return "Inactivo"
  if (normalized === "on_leave" || normalized === "on-leave") return "De permiso"
  return "Inactivo"
}

function mapUiStatusToDb(
  statusUi: EmployeeDetail["statusUi"],
): "active" | "inactive" {
  if (statusUi === "Inactivo") return "inactive"
  return "active"
}

function getStatusColor(statusUi: EmployeeDetail["statusUi"]) {
  switch (statusUi) {
    case "Activo":
      return "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
    case "De permiso":
      return "bg-yellow-500/15 text-yellow-400 border border-yellow-500/25"
    case "Inactivo":
      return "bg-slate-500/15 text-slate-400 border border-slate-500/25"
    default:
      return "bg-slate-500/15 text-slate-400 border border-slate-500/25"
  }
}

function makeAvatarInitials(name?: string | null): string {
  if (!name) return "??"
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase()
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase()
}

function formatDate(dateString: string | null) {
  if (!dateString) return "No especificado"

  // Parsear manualmente para evitar problemas de zona horaria
  // Si es formato YYYY-MM-DD, crear date sin convertir a UTC
  const parts = dateString.split("T")[0]?.split("-")
  if (parts && parts.length === 3) {
    const [year, month, day] = parts.map(Number)
    const d = new Date(year, month - 1, day)
    return d.toLocaleDateString("es-MX", {
      year: "numeric",
      month: "short",
      day: "2-digit",
    })
  }

  const d = new Date(dateString)
  if (Number.isNaN(d.getTime())) return dateString
  return d.toLocaleDateString("es-MX", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  })
}

function formatDateTime(dateString: string | null) {
  if (!dateString) return "No especificado"
  const d = new Date(dateString)
  if (Number.isNaN(d.getTime())) return dateString
  return d.toLocaleString("es-MX", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function formatMoneyMXN(value: number) {
  return `$${value.toLocaleString("es-MX", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} MXN`
}

function calculateAge(birthDate: string | null) {
  if (!birthDate) return null

  const parts = birthDate.split("T")[0]?.split("-")
  if (!parts || parts.length !== 3) return null

  const [year, month, day] = parts.map(Number)
  const birth = new Date(year, month - 1, day)

  if (Number.isNaN(birth.getTime())) return null

  const today = new Date()
  let age = today.getFullYear() - birth.getFullYear()
  const monthDiff = today.getMonth() - birth.getMonth()

  if (
    monthDiff < 0 ||
    (monthDiff === 0 && today.getDate() < birth.getDate())
  ) {
    age--
  }

  return age >= 0 ? age : null
}

function mapRowToDetail(row: EmployeeRow): EmployeeDetail {
  const statusUi = mapDbStatusToUi(row.status)
  const realSalary =
    row.real_salary !== null && row.real_salary !== undefined
      ? Number(row.real_salary)
      : 0
  const bonusAmount =
    row.bonus_amount !== null && row.bonus_amount !== undefined
      ? Number(row.bonus_amount)
      : 0
  const overtime =
    row.overtime_hour_cost !== null && row.overtime_hour_cost !== undefined
      ? Number(row.overtime_hour_cost)
      : 0
  const viatics =
    row.viatics_amount !== null && row.viatics_amount !== undefined
      ? Number(row.viatics_amount)
      : 0
  const aguinaldo =
    row.aguinaldo_amount !== null && row.aguinaldo_amount !== undefined
      ? Number(row.aguinaldo_amount)
      : 0
  const infonavit =
    row.infonavit_amount !== null && row.infonavit_amount !== undefined
      ? Number(row.infonavit_amount)
      : 0

  return {
    id: row.id,
    user_id: row.user_id ?? null,
    name: row.full_name,
    email: row.email,
    phone: row.phone,
    statusUi,
    statusRaw: row.status,
    joinDate: row.hire_date ?? null,
    tenure: formatTenure(row),
    tenurePaused: tenurePaused(row),
    avatar: makeAvatarInitials(row.full_name),
    imss_number: row.imss_number,
    rfc: row.rfc,
    payroll_code: row.payroll_code ?? null,
    birth_date: row.birth_date,
    real_salary: realSalary,
    bonus_amount: bonusAmount,
    overtime_hour_cost: overtime,
    viatics_amount: viatics,
    aguinaldo_amount: aguinaldo,
    infonavit_amount: infonavit,
    bank_name: row.bank_name ?? null,
    account_number: row.account_number ?? null,
    interbank_clabe: row.interbank_clabe ?? null,
    emergency_contact: row.emergency_contact,
    is_foraneo: row.is_foraneo ?? false,
    residence_location: row.residence_location ?? null,
    next_bajada_date: row.next_bajada_date ?? null,
    next_reingreso_date: row.next_reingreso_date ?? null,
    bajada_anchor_start: row.bajada_anchor_start ?? null,
    bajada_anchor_end: row.bajada_anchor_end ?? null,
    created_at: row.created_at,
    photo_url: row.photo_url ?? null,
    roles: [],
  }
}

function getObraStatusColor(status: string | null) {
  const normalized = status?.toLowerCase() || ""
  switch (normalized) {
    case "planned":
      return "bg-slate-500/15 text-slate-400 border border-slate-500/25"
    case "in_progress":
      return "bg-[#0174bd]/15 text-[#4da8e8] border border-[#0174bd]/25"
    case "paused":
      return "bg-yellow-500/15 text-yellow-400 border border-yellow-500/25"
    case "closed":
      return "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
    default:
      return "bg-slate-500/15 text-slate-400 border border-slate-500/25"
  }
}

function formatObraStatus(status: string | null) {
  const normalized = status?.toLowerCase() || ""
  switch (normalized) {
    case "planned":
      return "Planeada"
    case "in_progress":
      return "En progreso"
    case "paused":
      return "Pausada"
    case "closed":
      return "Cerrada"
    default:
      return status ?? "Desconocido"
  }
}

function normalizeMimeIsPdf(mime: string | null) {
  const m = (mime || "").toLowerCase()
  return m.includes("pdf")
}

function sortRolesWithPriority(roles: EmployeeRole[]) {
  const copy = [...roles]
  copy.sort((a, b) => {
    const aIsDirector = a.code === "director_obra"
    const bIsDirector = b.code === "director_obra"
    if (aIsDirector && !bIsDirector) return -1
    if (!aIsDirector && bIsDirector) return 1
    return a.name.localeCompare(b.name, "es")
  })
  return copy
}

function getPrimaryRoleLabelFromSorted(sortedRoles: EmployeeRole[]) {
  if (!sortedRoles || sortedRoles.length === 0) return "Sin rol"
  return sortedRoles[0].name
}

function formatHistoryRange(validFrom: string, validTo: string | null) {
  const from = formatDateTime(validFrom)
  if (!validTo) return `${from} - Actual`
  return `${from} - ${formatDateTime(validTo)}`
}

async function fetchEmployeeSalaryHistory(employeeId: string) {
  const res = await fetch(
    `/api/employee-salary-history?employeeId=${encodeURIComponent(employeeId)}`,
    {
      method: "GET",
      headers: { "Content-Type": "application/json" },
    },
  )

  const json = await res.json().catch(() => null)

  if (!res.ok) {
    console.error("Salary history API error:", json)
    throw new Error(
      json?.details || json?.error || "No se pudo cargar el historial salarial.",
    )
  }

  return json as {
    ok: boolean
    history: EmployeeSalaryHistoryRow[]
  }
}

async function updateEmployeeSalaryHistory(args: {
  employeeId: string
  real_salary: number
  bonus_amount: number
  overtime_hour_cost: number
  viatics_amount: number
  aguinaldo_amount: number
  infonavit_amount: number
  authUserId?: string | null
  change_reason?: string | null
}) {
  const res = await fetch("/api/employee-salary-history", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  })

  const json = await res.json().catch(() => null)

  if (!res.ok) {
    throw new Error(json?.error || "No se pudo actualizar el salario.")
  }

  return json as {
    ok: boolean
    updated: boolean
    message?: string
    employee?: EmployeeRow
  }
}

async function deleteEmployeeCascade(employeeId: string) {
  const res = await fetch(`/api/employees/${employeeId}`, {
    method: "DELETE",
  })

  const json = await res.json().catch(() => null)

  if (!res.ok) {
    throw new Error(json?.error || "No se pudo eliminar el empleado.")
  }

  return json as {
    ok: boolean
    deleted: boolean
  }
}

async function fetchEmployeeBanking(employeeId: string) {
  const res = await fetch(
    `/api/employee-banking?employeeId=${encodeURIComponent(employeeId)}`,
    {
      method: "GET",
      headers: { "Content-Type": "application/json" },
    },
  )

  const json = await res.json().catch(() => null)

  if (!res.ok) {
    throw new Error(json?.error || "No se pudieron cargar los datos bancarios.")
  }

  return json as EmployeeBankingApiResponse
}

async function saveEmployeeBanking(args: {
  employeeId: string
  bank_name: string | null
  account_number: string | null
  interbank_clabe: string | null
}) {
  const res = await fetch("/api/employee-banking", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  })

  const json = await res.json().catch(() => null)

  if (!res.ok) {
    throw new Error(json?.error || "No se pudieron guardar los datos bancarios.")
  }

  return json as {
    ok: boolean
    banking: {
      bank_name: string
      account_number: string
      interbank_clabe: string
    }
  }
}

// ------------------ Helpers para Documentos de Obra ------------------

async function createWorkDocumentSignedUpload(args: {
  employeeId: string
  fileName: string
  folderType: WorkFolderType
}) {
  const res = await fetch("/api/employee-work-documents-upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  })

  const json = await res.json().catch(() => null)

  if (!res.ok) {
    throw new Error(json?.error || "No se pudo preparar la subida del archivo.")
  }

  return json as {
    bucket: string
    path: string
    token: string
    signedUrl?: string | null
    folderType: WorkFolderType
  }
}

async function saveWorkDocumentMetadata(args: {
  employeeId: string
  folderType: WorkFolderType
  storagePath: string
  fileName: string
  mimeType: string | null
  fileSize: number | null
  /** Vigencia capturada en el popup. null = el documento no caduca. */
  expiresOn: string | null
}) {
  const res = await fetch("/api/employee-work-documents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  })

  const json = await res.json().catch(() => null)

  if (!res.ok) {
    throw new Error(json?.error || "No se pudo guardar la metadata del archivo.")
  }

  return json
}

async function deleteWorkDocumentApi(documentId: string) {
  const res = await fetch("/api/employee-work-documents", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ documentId }),
  })

  const json = await res.json().catch(() => null)

  if (!res.ok) {
    throw new Error(json?.error || "No se pudo eliminar el archivo.")
  }

  return json
}

// ------------------ Helpers para la Bucket ------------------

const BUCKET_EMPLOYEE_DOCS = "employee-documents"

function safeFileExt(fileName: string) {
  const parts = fileName.split(".")
  if (parts.length <= 1) return ""
  const ext = parts[parts.length - 1]
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
  return ext ? `.${ext}` : ""
}

function sanitizeFileBaseName(fileName: string) {
  const base = fileName.replace(/\.[^/.]+$/, "")
  return (
    base
      .toLowerCase()
      .trim()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-_]/g, "")
      .slice(0, 60) || "archivo"
  )
}

function buildEmployeeDocPath(employeeId: string, docType: EmployeeDocType, file: File) {
  const ts = Date.now()
  const ext = safeFileExt(file.name)
  const base = sanitizeFileBaseName(file.name)
  return `employees/${employeeId}/${docType}/${ts}-${base}${ext}`
}

async function uploadEmployeeDocDirect(args: {
  employeeId: string
  docType: EmployeeDocType
  file: File
}) {
  const { employeeId, docType, file } = args
  const path = buildEmployeeDocPath(employeeId, docType, file)

  const { error } = await supabase.storage
    .from(BUCKET_EMPLOYEE_DOCS)
    .upload(path, file, {
      upsert: false,
      contentType: file.type || "application/octet-stream",
    })

  if (error) {
    throw error
  }

  return {
    storage_bucket: BUCKET_EMPLOYEE_DOCS,
    storage_path: path,
    file_name: file.name || null,
    mime_type: file.type || null,
    file_size: file.size ?? null,
  }
}

async function forceDownloadFile(signedUrl: string, fileName: string) {
  const response = await fetch(signedUrl)

  if (!response.ok) {
    throw new Error("No se pudo descargar el archivo.")
  }

  const blob = await response.blob()
  const objectUrl = window.URL.createObjectURL(blob)

  const link = document.createElement("a")
  link.href = objectUrl
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()

  window.URL.revokeObjectURL(objectUrl)
}

// -------------------- Shared class constants --------------------

const inputCls =
  "bg-slate-900 border-slate-700 text-slate-200 placeholder:text-slate-500 focus:border-[#0174bd]/60 focus-visible:ring-0 focus-visible:ring-offset-0"

// wrapper div class — handles the neon border hover
const fileWrapCls =
  "rounded-md border border-slate-700 transition-all duration-200" +
  " hover:border-[#38bdf8]/70 hover:shadow-[0_0_0_2px_rgba(56,189,248,0.15),0_0_10px_rgba(56,189,248,0.12)]"

// input inside the wrapper — no border so the wrapper border shows
const fileInputCls =
  "w-full bg-slate-900 text-slate-200 rounded-md cursor-pointer" +
  " border-0 outline-none focus-visible:ring-0 focus-visible:ring-offset-0" +
  " file:bg-transparent file:border-0 file:border-r file:border-slate-700 file:pr-3 file:mr-3" +
  " file:text-[#0174bd] file:font-medium file:cursor-pointer" +
  " hover:file:text-[#38bdf8] hover:file:drop-shadow-[0_0_5px_rgba(56,189,248,0.7)]"

const selectTriggerCls =
  "cursor-pointer bg-slate-900 border-slate-700 text-slate-200 focus:ring-0 focus:border-[#0174bd]/60 focus-visible:ring-0 focus-visible:ring-offset-0"

const selectContentCls =
  "bg-slate-800 border-slate-700 text-slate-200 [&_[role=option]]:text-slate-200 [&_[role=option]:hover]:bg-slate-700 [&_[role=option][data-highlighted]]:bg-slate-700"

const btnOutlineCls =
  "cursor-pointer border-slate-700 text-slate-900 hover:bg-slate-700/60 hover:text-slate-200"

const labelCls = "text-slate-300"

// -------------------- Page --------------------

export function EmployeeDetailScreen({ allowed }: { allowed: UserRoleScreen[] }) {
  const basePath = useBasePath()
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const id = params?.id

  const [employee, setEmployee] = useState<EmployeeDetail | null>(null)
  const [projects, setProjects] = useState<AssignedObra[]>([])
  /** Obras completadas en las que participó. Se conserva aunque esté de baja. */
  const [historial, setHistorial] = useState<AssignedObra[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(null)
  const [imagePreviewOpen, setImagePreviewOpen] = useState(false)

  const [documents, setDocuments] = useState<EmployeeDocumentRow[]>([])
  const [docsLoading, setDocsLoading] = useState(false)
  const [docsError, setDocsError] = useState<string | null>(null)

  const [dc3Documents, setDc3Documents] = useState<WorkDocumentRow[]>([])
  const [dc3SignedUrls, setDc3SignedUrls] = useState<Record<string, string>>({})
  const [dc3Loading, setDc3Loading] = useState(false)
  const [dc3Error, setDc3Error] = useState<string | null>(null)
  /* Vigencia que se aplicará a los archivos que se suban en este popup.
     Arranca con la sugerencia del documento (DC3 = 1 año) y el usuario la
     puede cambiar o borrar antes de guardar. */
  const [dc3Expira, setDc3Expira] = useState<string>("")
  const [dc3DialogOpen, setDc3DialogOpen] = useState(false)
  const [dc3Saving, setDc3Saving] = useState(false)
  const [dc3Files, setDc3Files] = useState<File[]>([])

  const [medicalDocuments, setMedicalDocuments] = useState<WorkDocumentRow[]>([])
  const [medicalSignedUrls, setMedicalSignedUrls] = useState<Record<string, string>>({})
  const [medicalLoading, setMedicalLoading] = useState(false)
  const [medicalError, setMedicalError] = useState<string | null>(null)
  const [medicalExpira, setMedicalExpira] = useState<string>("")
  const [medicalDialogOpen, setMedicalDialogOpen] = useState(false)
  const [medicalSaving, setMedicalSaving] = useState(false)
  const [medicalFiles, setMedicalFiles] = useState<File[]>([])

  const [fileViewer, setFileViewer] = useState<{ url: string; name: string; isPdf: boolean } | null>(null)

  /* ── Periodos de contratación ──
     Tramos en los que el empleado ha estado contratado. Si hay más de uno
     fue recontratado, y el perfil cambia de "Fecha de contratación" a
     "Rangos de contratación". Los mantiene el trigger en la base. */
  const [periodos, setPeriodos] = useState<EmploymentPeriod[]>([])
  const recontratado = fueRecontratado(periodos)

  /* ── Reactivación ──
     El switch de la pill abre este popup, que pide la fecha de la nueva
     contratación. La fecha de baja no se pregunta: la guardó el trigger el
     día en que se marcó inactivo al trabajador. */
  const esInactivo = (employee?.statusRaw || "").toLowerCase() === "inactive"
  const [reactivarOpen, setReactivarOpen] = useState(false)
  const [reactivarFecha, setReactivarFecha] = useState("")
  const [reactivarError, setReactivarError] = useState<string | null>(null)
  const [reactivando, setReactivando] = useState(false)

  const [editOpen, setEditOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  /** Error del guardado, mostrado DENTRO del popup. Cuando el choque es por
   *  un dato único (código de nómina, IMSS, correo) trae además quién lo
   *  tiene ya, que es lo primero que uno necesita saber. */
  const [editError, setEditError] = useState<{
    titulo: string
    detalle: string
    campo?: string
    valor?: string
    duenio?: { id: string; full_name: string; status: string } | null
  } | null>(null)
  const [editForm, setEditForm] = useState<EditEmployeeForm | null>(null)

  const [laborOpen, setLaborOpen] = useState(false)
  const [payrollOpen, setPayrollOpen] = useState(false)

  // Residencia foráneo/local
  const [savingResidencia, setSavingResidencia] = useState(false)

  // Bajada / tickets (foráneo)
  const [ticketBalance, setTicketBalance] = useState<number>(0)
  const [currentObra, setCurrentObra] = useState<{ id: string; name: string } | null>(null)
  const [useModalOpen, setUseModalOpen] = useState(false)
  const [useRange, setUseRange] = useState<DateRange | undefined>(undefined)
  const [usingTicket, setUsingTicket] = useState(false)
  const [anchorCalOpen, setAnchorCalOpen] = useState(false)
  const [calMonths, setCalMonths] = useState(2) // 2 hojas en escritorio, 1 en móvil

  useEffect(() => {
    if (typeof window === "undefined") return
    const mq = window.matchMedia("(min-width: 640px)")
    const apply = () => setCalMonths(mq.matches ? 2 : 1)
    apply()
    mq.addEventListener("change", apply)
    return () => mq.removeEventListener("change", apply)
  }, [])

  const [salaryHistoryOpen, setSalaryHistoryOpen] = useState(false)
  const [salaryHistoryLoading, setSalaryHistoryLoading] = useState(false)
  const [salaryHistoryError, setSalaryHistoryError] = useState<string | null>(null)
  const [salaryHistoryRows, setSalaryHistoryRows] = useState<EmployeeSalaryHistoryRow[]>([])
  const [currentAuthUserId, setCurrentAuthUserId] = useState<string | null>(null)

  const [bankingOpen, setBankingOpen] = useState(false)
  const [bankingLoading, setBankingLoading] = useState(false)
  const [bankingSaving, setBankingSaving] = useState(false)
  const [bankingForm, setBankingForm] = useState<BankingForm>({
    bank_name: "",
    account_number: "",
    interbank_clabe: "",
  })

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState("")

  const [docsDialogOpen, setDocsDialogOpen] = useState(false)
  const [docsSaving, setDocsSaving] = useState(false)
  const [docFiles, setDocFiles] = useState<
    Partial<Record<EmployeeDocType, File | null>>
  >({
    tax_certificate: null,
    birth_certificate: null,
    imss: null,
    imss_alta: null,
    curp: null,
    ine: null,
    address_proof: null,
    profile_photo: null,
  })

  const [docSignedUrls, setDocSignedUrls] = useState<
    Partial<Record<EmployeeDocType, string>>
  >({})

  const [rolesCatalog, setRolesCatalog] = useState<RoleCatalogRow[]>([])
  const [rolesDialogOpen, setRolesDialogOpen] = useState(false)
  const [rolesSaving, setRolesSaving] = useState(false)

  const [editRoleIds, setEditRoleIds] = useState<string[]>([])
  const [rolePickerValue, setRolePickerValue] = useState<string>("")

  // ── Sliding tab pill ──
  const [activeTab, setActiveTab] = useState("overview")
  const navRef = useRef<HTMLDivElement>(null)
  const pillReady = useRef(false)

  const employeeTabs = [
    { value: "overview",  label: "Resumen",    Icon: LayoutDashboard },
    { value: "banking",   label: "Bancario",   Icon: Landmark        },
    { value: "documents", label: "Documentos", Icon: FileText        },
    { value: "dc3",       label: "Docs. Obra", Icon: FolderOpen      },
    { value: "projects",  label: "Obras",      Icon: Building2       },
  ] as const

  useLayoutEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const pill  = nav.querySelector<HTMLElement>("[data-nav-pill]")
    const btn   = nav.querySelector<HTMLElement>(`[data-tab-btn="${activeTab}"]`)
    if (!pill || !btn) return
    const navRect = nav.getBoundingClientRect()
    const btnRect = btn.getBoundingClientRect()
    const left  = btnRect.left - navRect.left + nav.scrollLeft
    const width = btnRect.width
    if (!pillReady.current) {
      // First paint: place instantly, then enable transition
      pill.style.transition = "none"
      pill.style.transform = `translateX(${left}px)`
      pill.style.width = `${width}px`
      pillReady.current = true
      requestAnimationFrame(() => {
        pill.style.transition =
          "transform 0.3s cubic-bezier(0.4,0,0.2,1), width 0.3s cubic-bezier(0.4,0,0.2,1)"
      })
    } else {
      pill.style.transform = `translateX(${left}px)`
      pill.style.width = `${width}px`
    }
  }, [activeTab])

  useEffect(() => {
    const fetchRolesCatalog = async () => {
      const { data, error } = await supabase
        .from("employee_roles_catalog")
        .select("id, code, name, is_active")
        .eq("is_active", true)
        .order("name", { ascending: true })

      if (error) {
        console.error("Error fetching employee_roles_catalog:", error)
        return
      }

      setRolesCatalog((data || []) as RoleCatalogRow[])
    }

    fetchRolesCatalog()
  }, [])

  useEffect(() => {
    if (!id) return

    const fetchData = async () => {
      setLoading(true)
      setError(null)

      try {
        const { data: empData, error: empError } = await supabase
          .from("employees")
          .select(
            `
            id,
            user_id,
            full_name,
            email,
            phone,
            status,
            hire_date,
            tenure_accumulated_days,
            tenure_started_on,

            photo_url,
            imss_number,
            rfc,
            payroll_code,
            birth_date,
            real_salary,
            bonus_amount,
            overtime_hour_cost,
            aguinaldo_amount,
          viatics_amount,
            aguinaldo_amount,
            infonavit_amount,
            bank_name,
            account_number,
            interbank_clabe,
            emergency_contact,
            is_foraneo,
            residence_location,
            next_bajada_date,
            next_reingreso_date,
            bajada_anchor_start,
            bajada_anchor_end,
            created_at
          `,
          )
          .eq("id", id)
          .single()

        if (empError) {
          console.error("Error fetching employee:", empError)
          setError("No se pudo cargar la información del empleado.")
          setEmployee(null)
          setLoading(false)
          return
        }

        const row = empData as EmployeeRow
        const mapped = mapRowToDetail(row)

        const { data: roleJoinData, error: roleJoinErr } = await supabase
          .from("employee_roles")
          .select(
            `
            employee_id,
            role_id,
            employee_roles_catalog (
              id,
              code,
              name,
              is_active
            )
          `,
          )
          .eq("employee_id", id)

        if (roleJoinErr) {
          console.error("Error fetching employee_roles join:", roleJoinErr)
        } else {
          const joinRows = (roleJoinData || []) as EmployeeRoleJoinRow[]
          const roles: EmployeeRole[] = []

          joinRows.forEach((jr) => {
            const raw = jr.employee_roles_catalog
            const cat = Array.isArray(raw) ? raw[0] : raw
            if (!cat) return
            if (cat.is_active === false) return
            roles.push({ id: cat.id, code: cat.code, name: cat.name })
          })

          mapped.roles = roles
        }

        setEmployee(mapped)

        cargarPeriodos(mapped.id).then(setPeriodos)

        setBankingForm({
          bank_name: mapped.bank_name ?? "",
          account_number: mapped.account_number ?? "",
          interbank_clabe: mapped.interbank_clabe ?? "",
        })

        /* Se traen TODAS las asignaciones, abiertas y cerradas, porque el
           perfil muestra dos cosas distintas: las obras en las que está hoy
           y el historial de las que ya terminaron. El reparto se hace abajo;
           antes la consulta filtraba y el historial no existía. */
        const hoyAsignaciones = mexicoTodayISO()
        const { data: assignData, error: assignError } = await supabase
          .from("obra_assignments")
          .select(
            `
            employee_id,
            obra_id,
            assigned_from,
            assigned_to,
            obras (
              id,
              name,
              status
            )
          `,
          )
          .eq("employee_id", id)
          .order("assigned_from", { ascending: false })

        if (assignError) {
          console.error("Error fetching obra_assignments:", assignError)
        } else {
          const rows = (assignData || []) as ObraAssignmentWithObra[]

          /* Un trabajador dado de baja no está en ninguna obra, pase lo que
             pase con la fecha de cierre de su asignación. */
            const estaDeBaja =
              (mapped.statusRaw || "").toLowerCase() !== "active"

          const todas: AssignedObra[] = rows
            .map((row) => {
              const raw = row.obras
              let obra: ObraRow | null = null
              if (Array.isArray(raw)) obra = raw[0] ?? null
              else obra = raw

              if (!obra) return null

              const status = obra.status ?? null
              return {
                obraId: row.obra_id,
                name: obra.name ?? `Obra ${row.obra_id}`,
                status,
                desde: row.assigned_from ?? null,
                hasta: row.assigned_to ?? null,
                completada: (status?.toLowerCase() || "") === "closed",
              }
            })
            .filter((p): p is AssignedObra => p !== null)

          /* Obras actuales: la obra sigue viva Y la asignación sigue abierta.
             Una fecha futura cuenta como vigente, es una salida programada.
             Un trabajador dado de baja no está en ninguna obra, pase lo que
             pase con la fecha de cierre de su asignación. */
          const vigente = (p: AssignedObra) =>
            !p.completada && (!p.hasta || p.hasta > hoyAsignaciones)

          setProjects(estaDeBaja ? [] : todas.filter(vigente))

          /* Historial: las obras completadas en las que participó. Se queda
             aunque esté de baja — es su trayectoria, no su situación de hoy.
             Una obra puede repetirse si entró y salió más de una vez; se
             conserva sólo el paso más reciente para no duplicar el renglón. */
          const vistas = new Set<string>()
          setHistorial(
            todas
              .filter((p) => p.completada)
              .filter((p) => (vistas.has(p.obraId) ? false : (vistas.add(p.obraId), true))),
          )
        }
      } catch (e) {
        console.error(e)
        setError("Error inesperado al cargar la información del empleado.")
        setEmployee(null)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [id])

  const fetchDocuments = async () => {
    if (!id) return
    setDocsLoading(true)
    setDocsError(null)

    try {
      const res = await fetch(
        `/api/employee-docs?employeeId=${encodeURIComponent(id)}`,
        {
          method: "GET",
          headers: { "Content-Type": "application/json" },
        },
      )

      if (!res.ok) {
        const text = await res.text().catch(() => "")
        throw new Error(text || "No se pudieron cargar los documentos.")
      }

      const json = (await res.json()) as EmployeeDocumentsApiResponse

      setDocuments(json.documents || [])
      setDocSignedUrls(json.signed_urls || {})
      setProfilePhotoUrl(json.profile_photo_url || null)
    } catch (e: any) {
      console.error(e)
      setDocsError(e?.message || "No se pudieron cargar los documentos.")
      setDocuments([])
      setDocSignedUrls({})
      setProfilePhotoUrl(null)
    } finally {
      setDocsLoading(false)
    }
  }

  useEffect(() => {
    const loadCurrentUser = async () => {
      const { data, error } = await supabase.auth.getUser()

      if (error) {
        console.error("Error obteniendo usuario autenticado:", error)
        setCurrentAuthUserId(null)
        return
      }

      setCurrentAuthUserId(data.user?.id ?? null)
    }

    loadCurrentUser()
  }, [])

  const fetchWorkDocuments = async (folderType: WorkFolderType) => {
    if (!id) return

    const setLoadingByFolder =
      folderType === "dc3" ? setDc3Loading : setMedicalLoading
    const setErrorByFolder =
      folderType === "dc3" ? setDc3Error : setMedicalError
    const setDocsByFolder =
      folderType === "dc3" ? setDc3Documents : setMedicalDocuments
    const setUrlsByFolder =
      folderType === "dc3" ? setDc3SignedUrls : setMedicalSignedUrls

    setLoadingByFolder(true)
    setErrorByFolder(null)

    try {
      const res = await fetch(
        `/api/employee-work-documents?employeeId=${encodeURIComponent(id)}&folderType=${folderType}`,
        {
          method: "GET",
          headers: { "Content-Type": "application/json" },
        },
      )

      if (!res.ok) {
        const text = await res.text().catch(() => "")
        throw new Error(
          text ||
            (folderType === "dc3"
              ? "No se pudo cargar la carpeta DC3."
              : "No se pudo cargar la carpeta de reportes médicos."),
        )
      }

      const json = (await res.json()) as EmployeeWorkDocumentsApiResponse
      setDocsByFolder(json.documents || [])
      setUrlsByFolder(json.signed_urls || {})
    } catch (e: any) {
      console.error(e)
      setErrorByFolder(
        e?.message ||
          (folderType === "dc3"
            ? "No se pudo cargar la carpeta DC3."
            : "No se pudo cargar la carpeta de reportes médicos."),
      )
      setDocsByFolder([])
      setUrlsByFolder({})
    } finally {
      setLoadingByFolder(false)
    }
  }

  const loadSalaryHistory = async () => {
    if (!id) return
    setSalaryHistoryLoading(true)
    setSalaryHistoryError(null)

    try {
      const res = await fetchEmployeeSalaryHistory(id)
      setSalaryHistoryRows(res.history || [])
    } catch (e: any) {
      console.error(e)
      setSalaryHistoryError(e?.message || "No se pudo cargar el historial salarial.")
      setSalaryHistoryRows([])
    } finally {
      setSalaryHistoryLoading(false)
    }
  }

  const loadBanking = async () => {
    if (!id) return
    setBankingLoading(true)

    try {
      const res = await fetchEmployeeBanking(id)
      setBankingForm({
        bank_name: res.banking?.bank_name ?? "",
        account_number: res.banking?.account_number ?? "",
        interbank_clabe: res.banking?.interbank_clabe ?? "",
      })
    } catch (e: any) {
      console.error(e)
      alert(e?.message || "No se pudieron cargar los datos bancarios.")
    } finally {
      setBankingLoading(false)
    }
  }

  useEffect(() => {
    if (!id) return
    fetchDocuments()
    fetchWorkDocuments("dc3")
    fetchWorkDocuments("medical_reports")
  }, [id])

  const docsMap = useMemo(() => {
    const map = new Map<EmployeeDocType, EmployeeDocumentRow>()
    for (const d of documents) map.set(d.doc_type, d)
    return map
  }, [documents])

  const initEditFormFromEmployee = () => {
    if (!employee) return

    setEditForm({
      full_name: employee.name ?? "",
      email: employee.email ?? "",
      phone: employee.phone ?? "",
      status: mapUiStatusToDb(employee.statusUi),
      hire_date: employee.joinDate ?? "",

      birth_date: employee.birth_date ?? "",
      imss_number: employee.imss_number ?? "",
      rfc: employee.rfc ?? "",
      payroll_code: employee.payroll_code ?? "",
      emergency_contact: employee.emergency_contact ?? "",
      real_salary: employee.real_salary?.toString() ?? "0",
      bonus_amount: employee.bonus_amount?.toString() ?? "0",
      overtime_hour_cost: employee.overtime_hour_cost?.toString() ?? "0",
      viatics_amount: employee.viatics_amount?.toString() ?? "0",
      aguinaldo_amount: employee.aguinaldo_amount?.toString() ?? "0",
      infonavit_amount: employee.infonavit_amount?.toString() ?? "0",
    })
  }

  const handleOpenChange = (open: boolean) => {
    setEditOpen(open)
    setEditError(null)
    if (open) {
      initEditFormFromEmployee()
    }
  }

  const handleEditChange = (field: keyof EditEmployeeForm, value: string) => {
    setEditForm((prev) => (prev ? { ...prev, [field]: value } : prev))
  }

  // ── Residencia toggle + fields ──
  const handleToggleForaneo = async () => {
    if (!employee || !id) return
    setSavingResidencia(true)
    const newVal = !employee.is_foraneo
    const payload: Record<string, any> = { is_foraneo: newVal }
    if (!newVal) {
      // switching to local → clear foráneo fields
      payload.residence_location = null
      payload.next_bajada_date = null
      payload.next_reingreso_date = null
      payload.bajada_anchor_start = null
      payload.bajada_anchor_end = null
    }
    const { error: err } = await supabase.from("employees").update(payload).eq("id", id)
    if (!err) {
      setEmployee((prev: EmployeeDetail | null) =>
        prev
          ? {
              ...prev,
              is_foraneo: newVal,
              ...(newVal
                ? {}
                : {
                    residence_location: null,
                    next_bajada_date: null,
                    next_reingreso_date: null,
                    bajada_anchor_start: null,
                    bajada_anchor_end: null,
                  }),
            }
          : prev,
      )
      if (newVal) refreshBajadaSync()
      else { setTicketBalance(0); setCurrentObra(null) }
    }
    setSavingResidencia(false)
  }

  const handleResidenciaFieldSave = async (field: "residence_location", value: string) => {
    if (!employee || !id) return
    setSavingResidencia(true)
    const dbVal = value.trim() || null
    const { error: err } = await supabase.from("employees").update({ [field]: dbVal }).eq("id", id)
    if (!err) {
      setEmployee((prev: EmployeeDetail | null) => (prev ? { ...prev, [field]: dbVal } : prev))
    }
    setSavingResidencia(false)
  }

  // ── Bajada recurrente (rango ancla) + sync de tickets ──
  const refreshBajadaSync = async () => {
    if (!id) return
    try {
      const res = await fetch("/api/foraneo/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: id }),
      })
      const json = await res.json()
      const r = json?.results?.[0]
      if (r) {
        setTicketBalance(Number(r.balance) || 0)
        setCurrentObra(r.current_obra ?? null)
        setEmployee((prev) =>
          prev ? { ...prev, next_bajada_date: r.next_bajada_date ?? prev.next_bajada_date, next_reingreso_date: r.next_reingreso_date ?? prev.next_reingreso_date } : prev,
        )
      }
    } catch (e) {
      console.error("bajada sync error:", e)
    }
  }

  const handleSaveAnchor = async (start: string | null, end: string | null, doSync = true) => {
    if (!employee || !id) return
    setSavingResidencia(true)
    const payload = {
      bajada_anchor_start: start,
      bajada_anchor_end: end,
      // la ocurrencia vigente arranca en el ancla; el sync la recalcula
      next_bajada_date: start,
      next_reingreso_date: end,
    }
    const { error: err } = await supabase.from("employees").update(payload).eq("id", id)
    if (!err) {
      setEmployee((prev) => (prev ? { ...prev, ...payload } : prev))
      if (doSync) await refreshBajadaSync()
    } else {
      console.error("save anchor error:", err)
    }
    setSavingResidencia(false)
  }

  // Mismo comportamiento que el tab de Equipo: 1° clic = salida, 2° clic = reingreso
  const handleAnchorDayClick = async (day: Date) => {
    const clicked = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`
    const hasStart = !!employee?.bajada_anchor_start
    const hasEnd = !!employee?.bajada_anchor_end
    if (!hasStart || hasEnd) {
      // Rango nuevo: fija la salida y espera el reingreso (sin sync todavía)
      await handleSaveAnchor(clicked, null, false)
      return
    }
    const start = employee!.bajada_anchor_start as string
    const salida = clicked >= start ? start : clicked
    const reingreso = clicked >= start ? clicked : start
    await handleSaveAnchor(salida, reingreso, true)
    setAnchorCalOpen(false)
  }

  const handleAnchorClear = async () => {
    await handleSaveAnchor(null, null, true)
  }

  // Mismo comportamiento que los demás calendarios: 1° clic salida, 2° clic reingreso
  const handleUseDayClick = (day: Date) => {
    const hasStart = !!useRange?.from
    const hasEnd = !!useRange?.to
    if (!hasStart || hasEnd) {
      setUseRange({ from: day, to: undefined })
      return
    }
    const start = useRange!.from as Date
    if (day.getTime() >= start.getTime()) setUseRange({ from: start, to: day })
    else setUseRange({ from: day, to: start })
  }

  const handleConfirmUseTicket = async () => {
    if (!employee || !id) return
    if (!currentObra) { alert("El empleado no tiene una obra asignada actualmente."); return }
    if (ticketBalance <= 0) { alert("No hay tickets disponibles."); return }
    const from = useRange?.from
    const to = useRange?.to ?? useRange?.from
    if (!from) { alert("Selecciona la fecha (o rango) de bajada."); return }
    const toLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
    setUsingTicket(true)
    try {
      const { data: authData } = await supabase.auth.getUser()
      const res = await fetch("/api/foraneo/use-ticket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: id,
          obraId: currentObra.id,
          start: toLocal(from),
          end: toLocal(to as Date),
          userId: authData?.user?.id ?? null,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || "No se pudo usar el ticket.")
      setTicketBalance(Number(json.balance) || 0)
      setUseModalOpen(false)
      setUseRange(undefined)
    } catch (e: any) {
      console.error("use ticket error:", e)
      alert(e?.message || "No se pudo usar el ticket.")
    } finally {
      setUsingTicket(false)
    }
  }

  // Sincroniza recurrencia + tickets al cargar el empleado foráneo
  useEffect(() => {
    if (employee?.is_foraneo && id) refreshBajadaSync()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employee?.id, employee?.is_foraneo])

  /** Campos con índice único en employees, con su nombre legible. */
  const CAMPOS_UNICOS: { constraint: string; columna: string; etiqueta: string }[] = [
    { constraint: "employees_payroll_code_key", columna: "payroll_code", etiqueta: "código de nómina" },
    { constraint: "employees_imss_number_key", columna: "imss_number", etiqueta: "número de IMSS" },
    { constraint: "employees_email_key", columna: "email", etiqueta: "correo" },
  ]

  /**
   * Convierte un choque de unicidad (23505) en un mensaje que sirva: qué dato
   * se repite, cuál es el valor y QUIÉN lo tiene. Antes sólo salía
   * "No se pudo actualizar el empleado", que no dice nada accionable.
   */
  const describirChoque = async (err: any, valores: Record<string, string | null>) => {
    const texto = `${err?.message ?? ""} ${err?.details ?? ""}`.toLowerCase()
    const campo =
      CAMPOS_UNICOS.find((c) => texto.includes(c.constraint)) ??
      CAMPOS_UNICOS.find((c) => texto.includes(c.columna))

    if (!campo) {
      return {
        titulo: "No se pudo guardar",
        detalle: err?.message || "Ocurrió un error al actualizar el empleado.",
      }
    }

    const valor = valores[campo.columna] ?? ""
    let duenio: { id: string; full_name: string; status: string } | null = null
    if (valor) {
      const { data } = await supabase
        .from("employees")
        .select("id, full_name, status")
        .eq(campo.columna, valor)
        .neq("id", id ?? "")
        .limit(1)
        .maybeSingle()
      duenio = (data as any) ?? null
    }

    return {
      titulo: `Ese ${campo.etiqueta} ya está en uso`,
      detalle: `El ${campo.etiqueta} debe ser único: no puede haber dos empleados con el mismo. Cámbialo o libéralo primero del otro empleado.`,
      campo: campo.etiqueta,
      valor,
      duenio,
    }
  }

  /** Abre el popup de recontratación con la fecha de hoy ya puesta, que es
   *  el caso normal: se reactiva a alguien el día que vuelve. */
  const abrirReactivar = () => {
    setReactivarFecha(mexicoTodayISO())
    setReactivarError(null)
    setReactivarOpen(true)
  }

  /**
   * Reactiva al empleado con una fecha de contratación nueva.
   *
   * La fecha se escribe en dos campos a propósito:
   *   · hire_date        → es la que muestra la card del directorio
   *   · tenure_started_on → arranca el periodo nuevo, sin borrar lo acumulado
   *
   * El trigger de la base cierra el tramo anterior y abre el nuevo solo.
   */
  const handleReactivar = async () => {
    if (!employee || !id) return

    if (!reactivarFecha) {
      setReactivarError("Captura la fecha de la nueva contratación.")
      return
    }
    if (reactivarFecha > mexicoTodayISO()) {
      setReactivarError("La fecha de contratación no puede ser futura.")
      return
    }
    // No puede arrancar antes de que terminara el tramo anterior.
    const ultimoCierre = periodos
      .map((p) => p.ended_on)
      .filter((f): f is string => !!f)
      .sort()
      .pop()
    if (ultimoCierre && reactivarFecha < ultimoCierre) {
      setReactivarError(
        `La fecha no puede ser anterior a la baja previa (${formatDate(ultimoCierre)}).`,
      )
      return
    }

    setReactivarError(null)
    setReactivando(true)
    try {
      const { data, error } = await supabase
        .from("employees")
        .update({
          status: "active",
          hire_date: reactivarFecha,
          tenure_started_on: reactivarFecha,
        })
        .eq("id", id)
        .select("*")
        .single()

      if (error) {
        console.error("Error reactivando empleado:", {
          message: error.message,
          details: (error as any).details,
          hint: (error as any).hint,
          code: (error as any).code,
        })
        setReactivarError(error.message || "No se pudo reactivar al empleado.")
        return
      }

      await logActivity({
        event_type: "employee.status_changed",
        entity_type: "employee",
        entity_id: id,
        entity_label: `${employee.name}: Inactivo → Activo`,
        metadata: {
          employee_name: employee.name,
          from_status: "inactive",
          to_status: "active",
          rehire_date: reactivarFecha,
        },
      })

      setEmployee((prev) => {
        const next = mapRowToDetail(data as EmployeeRow)
        next.roles = prev?.roles || []
        return next
      })
      setPeriodos(await cargarPeriodos(id))
      setReactivarOpen(false)
    } catch (e) {
      console.error(e)
      setReactivarError("Ocurrió un error inesperado al reactivar al empleado.")
    } finally {
      setReactivando(false)
    }
  }

  /** Devuelve true si guardó. El popup sólo se cierra cuando es true: antes
   *  se cerraba siempre y el usuario perdía lo que había escrito. */
  const handleSave = async (): Promise<boolean> => {
    if (!editForm || !id) return false
    if (!editForm.full_name.trim()) {
      setEditError({
        titulo: "Falta el nombre",
        detalle: "El nombre completo es obligatorio.",
      })
      return false
    }

    setEditError(null)
    setSaving(true)

    const payload = {
      full_name: editForm.full_name.trim(),
      email: editForm.email.trim() || null,
      phone: editForm.phone.trim() || null,
      status: editForm.status,
      hire_date: editForm.hire_date || null,

      birth_date: editForm.birth_date || null,
      imss_number: editForm.imss_number.trim() || null,
      rfc: editForm.rfc.trim() || null,
      payroll_code: editForm.payroll_code.trim() || null,
      emergency_contact: editForm.emergency_contact.trim() || null,
    }

    try {
      const { data, error } = await supabase
        .from("employees")
        .update(payload)
        .eq("id", id)
        .select(
          `
          id,
          user_id,
          full_name,
          email,
          phone,
          status,
          hire_date,
          tenure_accumulated_days,
          tenure_started_on,
          photo_url,
          imss_number,
          rfc,
          payroll_code,
          birth_date,
          real_salary,
          bonus_amount,
          overtime_hour_cost,
          aguinaldo_amount,
          infonavit_amount,
          viatics_amount,
          bank_name,
          account_number,
          interbank_clabe,
          emergency_contact,
          created_at
        `,
        )
        .single()

      if (error) {
        // Un PostgrestError no se imprime con console.error(obj): sus campos
        // no son enumerables y sale "{}". Se desarman a mano.
        console.error("Error updating employee:", {
          message: error.message,
          details: (error as any).details,
          hint: (error as any).hint,
          code: (error as any).code,
        })
        if ((error as any).code === "23505") {
          setEditError(await describirChoque(error, payload as any))
        } else {
          setEditError({
            titulo: "No se pudo guardar",
            detalle: error.message || "Ocurrió un error al actualizar el empleado.",
          })
        }
        return false
      }

      const updatedRow = data as EmployeeRow

      // Cambio de estatus: se compara contra el valor que tenía antes de guardar
      const estatusAnterior = (employee?.statusRaw || "").toLowerCase()
      const estatusNuevo = (updatedRow.status || "").toLowerCase()
      if (estatusAnterior && estatusNuevo && estatusAnterior !== estatusNuevo) {
        const legible = (v: string) => (v === "active" ? "Activo" : "Inactivo")
        await logActivity({
          event_type: "employee.status_changed",
          entity_type: "employee",
          entity_id: id,
          entity_label: `${updatedRow.full_name}: ${legible(estatusAnterior)} → ${legible(estatusNuevo)}`,
          metadata: {
            employee_name: updatedRow.full_name,
            from_status: estatusAnterior,
            to_status: estatusNuevo,
          },
        })
        // El trigger abrió o cerró un tramo: hay que releerlos.
        setPeriodos(await cargarPeriodos(id))
      }

      setEmployee((prev) => {
        const next = mapRowToDetail(updatedRow)
        next.roles = prev?.roles || []
        return next
      })
      setEditOpen(false)
      return true
    } catch (e) {
      console.error(e)
      setEditError({
        titulo: "No se pudo guardar",
        detalle: "Ocurrió un error inesperado al actualizar el empleado.",
      })
      return false
    } finally {
      setSaving(false)
    }
  }

  const handleSavePayroll = async () => {
    if (!id || !editForm) return

    try {
      setSaving(true)

      const result = await updateEmployeeSalaryHistory({
        employeeId: id,
        real_salary: Number(editForm.real_salary) || 0,
        bonus_amount: Number(editForm.bonus_amount) || 0,
        overtime_hour_cost: Number(editForm.overtime_hour_cost) || 0,
        viatics_amount: Number(editForm.viatics_amount) || 0,
        aguinaldo_amount: Number(editForm.aguinaldo_amount) || 0,
        infonavit_amount: Number(editForm.infonavit_amount) || 0,
        authUserId: currentAuthUserId,
        change_reason: null,
      })

      if (result?.employee) {
        const updatedRow = result.employee as EmployeeRow
        setEmployee((prev: EmployeeDetail | null) => {
          const next = mapRowToDetail(updatedRow)
          next.roles = prev?.roles || []
          // La API de salarios no devuelve user_id; conservamos el vínculo de cuenta
          next.user_id = updatedRow.user_id ?? prev?.user_id ?? null
          return next
        })
      }

      // Sólo se registra si realmente cambió algo: la API devuelve updated=false
      // cuando los montos venían iguales, y una actividad por cada "Guardar"
      // sin cambios sólo ensucia el historial.
      if (result?.updated !== false) {
        await logActivity({
          event_type: "employee.salary_updated",
          entity_type: "employee",
          entity_id: id,
          entity_label: employee?.name ?? "Empleado",
          metadata: {
            employee_name: employee?.name ?? null,
            real_salary: Number(editForm.real_salary) || 0,
            bonus_amount: Number(editForm.bonus_amount) || 0,
            overtime_hour_cost: Number(editForm.overtime_hour_cost) || 0,
            viatics_amount: Number(editForm.viatics_amount) || 0,
            aguinaldo_amount: Number(editForm.aguinaldo_amount) || 0,
            infonavit_amount: Number(editForm.infonavit_amount) || 0,
          },
        })
      }

      await loadSalaryHistory()
      setPayrollOpen(false)
    } catch (e: any) {
      console.error(e)
      alert(e?.message || "No se pudieron guardar los salarios.")
    } finally {
      setSaving(false)
    }
  }

  const handleSaveBanking = async () => {
    if (!id) return

    try {
      setBankingSaving(true)

      const res = await saveEmployeeBanking({
        employeeId: id,
        bank_name: bankingForm.bank_name.trim() || null,
        account_number: bankingForm.account_number.trim() || null,
        interbank_clabe: bankingForm.interbank_clabe.trim() || null,
      })

      setEmployee((prev) =>
        prev
          ? {
              ...prev,
              bank_name: res.banking.bank_name || null,
              account_number: res.banking.account_number || null,
              interbank_clabe: res.banking.interbank_clabe || null,
            }
          : prev,
      )

      setBankingForm({
        bank_name: res.banking.bank_name || "",
        account_number: res.banking.account_number || "",
        interbank_clabe: res.banking.interbank_clabe || "",
      })

      setBankingOpen(false)
    } catch (e: any) {
      console.error(e)
      alert(e?.message || "No se pudieron guardar los datos bancarios.")
    } finally {
      setBankingSaving(false)
    }
  }

  const handleDeleteEmployee = async () => {
    if (!id || !employee) return

    if (deleteConfirmText.trim().toUpperCase() !== "ELIMINAR") {
      alert('Para confirmar, escribe "ELIMINAR".')
      return
    }

    try {
      setDeleting(true)
      const nameSnapshot = employee.name
      await deleteEmployeeCascade(id)
      await logActivity({
        event_type: "employee.deleted",
        entity_type: "employee",
        entity_id: id,
        entity_label: nameSnapshot,
      })
      setDeleteOpen(false)
      router.push(`${basePath}/employees`)
    } catch (e: any) {
      console.error(e)
      alert(e?.message || "No se pudo eliminar el empleado.")
    } finally {
      setDeleting(false)
    }
  }

  /** Guarda la vigencia de un documento del expediente (hoy sólo la
   *  constancia fiscal). La tabla se escribe directo, como el resto de
   *  employee_documents en esta pantalla. */
  const guardarVigenciaDoc = async (
    docType: EmployeeDocType,
    nueva: string | null,
  ) => {
    if (!id) return
    const { error } = await supabase
      .from("employee_documents")
      .update({ expires_on: nueva })
      .eq("employee_id", id)
      .eq("doc_type", docType)

    if (error) throw new Error(error.message)
    await fetchDocuments()
  }

  /** Guarda la vigencia de un documento de obra (DC3 o reportes médicos).
   *  Pasa por la API porque esa tabla no se escribe desde el cliente. */
  const guardarVigenciaWorkDoc = async (
    folderType: WorkFolderType,
    documentId: string,
    nueva: string | null,
  ) => {
    const res = await fetch("/api/employee-work-documents", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId, expiresOn: nueva }),
    })

    const json = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(json?.error || "No se pudo guardar la vigencia.")
    }
    await fetchWorkDocuments(folderType)
  }

  const handleChangeDocFile = (docType: EmployeeDocType, file: File | null) => {
    setDocFiles((prev) => ({ ...prev, [docType]: file }))
  }

  async function uploadOrReplaceDoc(docType: EmployeeDocType, file: File) {
    if (!id) return

    const existing = docsMap.get(docType)

    if (existing) {
      await deleteDoc(docType)
    }

    const uploaded = await uploadEmployeeDocDirect({
      employeeId: id,
      docType,
      file,
    })

    const payload = {
      employee_id: id,
      doc_type: docType,
      storage_bucket: uploaded.storage_bucket,
      storage_path: uploaded.storage_path,
      file_name: uploaded.file_name,
      mime_type: uploaded.mime_type,
      file_size: uploaded.file_size,
      /* Sólo la constancia fiscal caduca hoy. Un documento recién subido
         arranca con la vigencia estándar de 1 año; desde el botón de
         vigencia del renglón se ajusta o se quita. */
      expires_on:
        docType === "tax_certificate"
          ? vencimientoSugerido("tax_certificate")
          : null,
    }

    const { error: upsertErr } = await supabase
      .from("employee_documents")
      .upsert(payload, { onConflict: "employee_id,doc_type" })

    if (upsertErr) {
      throw upsertErr
    }

    if (docType === "profile_photo") {
      const { error: photoErr } = await supabase
        .from("employees")
        .update({ photo_url: uploaded.storage_path })
        .eq("id", id)

      if (photoErr) {
        throw photoErr
      }
    }
  }

  async function deleteDoc(docType: EmployeeDocType) {
    if (!id) return
    const res = await fetch("/api/employee-docs", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId: id, docType }),
    })

    if (!res.ok) {
      const text = await res.text().catch(() => "")
      throw new Error(text || `No se pudo eliminar ${DOC_LABELS[docType]}.`)
    }
  }

  const handleSaveDocuments = async () => {
    if (!id) return
    setDocsSaving(true)

    try {
      const entries = Object.entries(docFiles) as Array<
        [EmployeeDocType, File | null]
      >
      const selected = entries.filter(([, f]) => !!f) as Array<
        [EmployeeDocType, File]
      >

      for (const [, file] of selected) {
        const maxMb = 25
        if (file.size > maxMb * 1024 * 1024) {
          throw new Error(
            `El archivo "${file.name}" excede el límite de ${maxMb} MB.`,
          )
        }
      }

      for (const [docType, file] of selected) {
        await uploadOrReplaceDoc(docType, file)
      }

      await fetchDocuments()

      setDocFiles({
        tax_certificate: null,
        birth_certificate: null,
        imss: null,
        curp: null,
        ine: null,
        address_proof: null,
        profile_photo: null,
      })

      setDocsDialogOpen(false)
    } catch (e: any) {
      console.error(e)
      alert(e?.message || "Hubo un error guardando los documentos.")
    } finally {
      setDocsSaving(false)
    }
  }

  const handleChangeWorkFiles = (
    folderType: WorkFolderType,
    files: FileList | null,
  ) => {
    if (!files) return

    const selected = Array.from(files)

    if (folderType === "dc3") {
      setDc3Files(selected)
      return
    }

    setMedicalFiles(selected)
  }

  const uploadWorkFile = async (
    folderType: WorkFolderType,
    file: File,
    expiresOn: string | null,
  ) => {
    if (!id) return

    const maxMb = 25
    if (file.size > maxMb * 1024 * 1024) {
      throw new Error(`"${file.name}" excede el límite de ${maxMb} MB.`)
    }

    const prep = await createWorkDocumentSignedUpload({
      employeeId: id,
      fileName: file.name,
      folderType,
    })

    const { error: uploadError } = await supabase.storage
      .from(prep.bucket)
      .uploadToSignedUrl(prep.path, prep.token, file)

    if (uploadError) {
      throw uploadError
    }

    await saveWorkDocumentMetadata({
      employeeId: id,
      folderType,
      storagePath: prep.path,
      fileName: file.name,
      mimeType: file.type || null,
      fileSize: file.size ?? null,
      expiresOn,
    })
  }

  const deleteWorkDocumentByFolder = async (
    folderType: WorkFolderType,
    documentId: string,
  ) => {
    await deleteWorkDocumentApi(documentId)
    await fetchWorkDocuments(folderType)
  }

  const handleSaveWorkDocuments = async (folderType: WorkFolderType) => {
    if (!id) return

    const selectedFiles = folderType === "dc3" ? dc3Files : medicalFiles
    const setSavingByFolder = folderType === "dc3" ? setDc3Saving : setMedicalSaving
    const setDialogOpenByFolder =
      folderType === "dc3" ? setDc3DialogOpen : setMedicalDialogOpen
    const clearFilesByFolder =
      folderType === "dc3" ? () => setDc3Files([]) : () => setMedicalFiles([])

    if (selectedFiles.length === 0) {
      setDialogOpenByFolder(false)
      return
    }

    setSavingByFolder(true)

    try {
      // Todos los archivos del popup comparten la vigencia capturada: se
      // suben juntos porque son del mismo trámite.
      const expiresOn =
        (folderType === "dc3" ? dc3Expira : medicalExpira) || null

      for (const file of selectedFiles) {
        await uploadWorkFile(folderType, file, expiresOn)
      }

      await fetchWorkDocuments(folderType)
      clearFilesByFolder()
      setDialogOpenByFolder(false)
    } catch (e: any) {
      console.error(e)
      alert(
        e?.message ||
          (folderType === "dc3"
            ? "Hubo un error guardando los documentos de la carpeta DC3."
            : "Hubo un error guardando los documentos de la carpeta de reportes médicos."),
      )
    } finally {
      setSavingByFolder(false)
    }
  }

  const openRolesDialog = () => {
    if (!employee) return
    setEditRoleIds(employee.roles.map((r) => r.id))
    setRolePickerValue("")
    setRolesDialogOpen(true)
  }

  const availableRolesForPicker = useMemo(() => {
    const selected = new Set(editRoleIds)
    return rolesCatalog.filter((r) => !selected.has(r.id))
  }, [rolesCatalog, editRoleIds])

  const selectedRoleChips = useMemo(() => {
    const map = new Map(rolesCatalog.map((r) => [r.id, r]))
    return editRoleIds
      .map((rid) => map.get(rid))
      .filter((r): r is RoleCatalogRow => !!r)
  }, [editRoleIds, rolesCatalog])

  const addRole = (roleId: string) => {
    if (!roleId) return
    setEditRoleIds((prev) =>
      prev.includes(roleId) ? prev : [...prev, roleId],
    )
    setRolePickerValue("")
  }

  const removeRole = (roleId: string) => {
    setEditRoleIds((prev) => prev.filter((rid) => rid !== roleId))
  }

  const saveRoles = async () => {
    if (!id) return
    if (editRoleIds.length === 0) {
      alert("Selecciona al menos un rol.")
      return
    }

    setRolesSaving(true)

    try {
      const { error: delErr } = await supabase
        .from("employee_roles")
        .delete()
        .eq("employee_id", id)

      if (delErr) {
        console.error("Error deleting employee_roles:", delErr)
        alert("No se pudieron limpiar los roles actuales.")
        return
      }

      const payload = editRoleIds.map((roleId) => ({
        employee_id: id,
        role_id: roleId,
      }))
      const { error: insErr } = await supabase
        .from("employee_roles")
        .insert(payload)

      if (insErr) {
        console.error("Error inserting employee_roles:", insErr)
        alert("No se pudieron guardar los roles.")
        return
      }

      const roles = rolesCatalog
        .filter((r) => editRoleIds.includes(r.id))
        .map((r) => ({ id: r.id, code: r.code, name: r.name }))

      setEmployee((prev) => (prev ? { ...prev, roles } : prev))
      setRolesDialogOpen(false)
    } catch (e) {
      console.error(e)
      alert("Error inesperado al guardar roles.")
    } finally {
      setRolesSaving(false)
    }
  }

  if (!id) {
    return (
      <RoleGuard allowed={allowed}>
        <AdminLayout>
          <div className="flex items-center justify-center h-[60vh] text-sm text-slate-400">
            ID de empleado inválido.
          </div>
        </AdminLayout>
      </RoleGuard>
    )
  }

  if (loading) {
    return (
      <AdminLayout>
        <div className="flex items-center justify-center h-[60vh] text-sm text-slate-400">
          Cargando empleado...
        </div>
      </AdminLayout>
    )
  }

  if (error || !employee) {
    return (
      <AdminLayout>
        <div className="max-w-xl mx-auto mt-10 space-y-4 text-center">
          <div className="flex justify-center">
            <AlertCircle className="w-10 h-10 text-red-400" />
          </div>
          <h1 className="text-xl font-semibold text-slate-100">
            Error al cargar el empleado
          </h1>
          <p className="text-sm text-slate-400">
            {error ?? "Empleado no encontrado."}
          </p>
          <Button
            className="mt-4 cursor-pointer bg-[#0174bd] hover:bg-[#0174bd]/90 text-white"
            onClick={() => router.push(`${basePath}/employees`)}
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Volver a empleados
          </Button>
        </div>
      </AdminLayout>
    )
  }

  const sortedRoles = sortRolesWithPriority(employee.roles)
  const primaryRoleLabel = getPrimaryRoleLabelFromSorted(sortedRoles)
  const employeeAge = calculateAge(employee.birth_date)

  // Un empleado con cuenta vinculada solo puede entrar al ERP si está activo
  const hasPlatformAccess =
    !!employee.user_id && employee.statusRaw?.toLowerCase() === "active"

  return (
    <RoleGuard allowed={allowed}>
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link href={`${basePath}/employees`}>
              <Button variant="ghost" size="icon" aria-label="Volver" className="cursor-pointer text-slate-400 hover:text-slate-200 hover:bg-slate-700/60">
                <ArrowLeft className="w-5 h-5" />
              </Button>
            </Link>

            <div>
              <h1 className="text-3xl font-bold text-slate-100">
                {employee.name}
              </h1>
              <p className="text-slate-400 mt-1">{primaryRoleLabel}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Dialog open={editOpen} onOpenChange={handleOpenChange}>
              <DialogTrigger asChild>
                <Button className="cursor-pointer bg-[#0174bd] hover:bg-[#0174bd]/90 text-white">
                  <Edit className="w-4 h-4 mr-2" />
                  Editar perfil
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-3xl bg-slate-800 border-slate-700 text-slate-100">
                <DialogHeader>
                  <DialogTitle className="text-slate-100">Editar empleado</DialogTitle>
                  <DialogDescription className="text-slate-400">
                    Actualiza la información general del empleado.
                  </DialogDescription>
                </DialogHeader>

                {editError && <AvisoDeError error={editError} basePath={basePath} />}

                {editForm && (
                  <div className="space-y-6 py-2">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="full_name" className={labelCls}>Nombre completo</Label>
                        <Input
                          id="full_name"
                          className={inputCls}
                          value={editForm.full_name}
                          onChange={(e) =>
                            handleEditChange("full_name", e.target.value)
                          }
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="phone" className={labelCls}>Teléfono</Label>
                        <Input
                          id="phone"
                          className={inputCls}
                          value={editForm.phone}
                          onChange={(e) =>
                            handleEditChange("phone", e.target.value)
                          }
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="hire_date" className={labelCls}>Fecha de contratación</Label>
                        <Input
                          id="hire_date"
                          type="date"
                          className={inputCls}
                          value={editForm.hire_date ?? ""}
                          onChange={(e) =>
                            handleEditChange("hire_date", e.target.value)
                          }
                        />
                      </div>

                      <div className="space-y-2">
                        <Label className={labelCls}>Estatus</Label>
                        <Select
                          value={editForm.status}
                          onValueChange={(value) =>
                            handleEditChange(
                              "status",
                              value as EditEmployeeForm["status"],
                            )
                          }
                        >
                          <SelectTrigger className={selectTriggerCls}>
                            <SelectValue placeholder="Selecciona un estatus" />
                          </SelectTrigger>
                          <SelectContent className={selectContentCls}>
                            {/* Reactivar desde aquí se saltaría la captura de
                                la fecha de recontratación, así que se cierra
                                la puerta y se manda al switch de la pill. */}
                            <SelectItem value="active" disabled={esInactivo}>
                              Activo
                            </SelectItem>
                            <SelectItem value="inactive">Inactivo</SelectItem>
                          </SelectContent>
                        </Select>

                        {esInactivo && (
                          <p className="text-[11px] leading-snug text-slate-500">
                            Para reactivarlo usa el switch junto a la pill
                            &ldquo;Inactivo&rdquo;: ahí se captura la fecha de la
                            nueva contratación.
                          </p>
                        )}

                        {/* Aviso solo si el empleado tiene cuenta de acceso */}
                        {employee.user_id && (
                          <p
                            className={
                              editForm.status === "inactive"
                                ? "text-[11px] leading-snug text-red-400/90"
                                : "text-[11px] leading-snug text-slate-500"
                            }
                          >
                            {editForm.status === "inactive"
                              ? "Al guardar como Inactivo, la cuenta de este empleado dejará de permitir el acceso a la plataforma. No se borra ningún dato."
                              : "Este empleado tiene cuenta de acceso a la plataforma. Marcarlo como Inactivo bloqueará su inicio de sesión."}
                          </p>
                        )}
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="birth_date" className={labelCls}>Fecha de nacimiento</Label>
                        <Input
                          id="birth_date"
                          type="date"
                          className={inputCls}
                          value={editForm.birth_date ?? ""}
                          onChange={(e) =>
                            handleEditChange("birth_date", e.target.value)
                          }
                        />
                      </div>

                    </div>
                  </div>
                )}

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    className={btnOutlineCls}
                    onClick={() => setEditOpen(false)}
                    disabled={saving}
                  >
                    Cancelar
                  </Button>
                  <Button type="button" className="cursor-pointer bg-[#0174bd] hover:bg-[#0174bd]/90 text-white" onClick={handleSave} disabled={saving}>
                    {saving ? "Guardando..." : "Guardar cambios"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Dialog
              open={deleteOpen}
              onOpenChange={(open) => {
                setDeleteOpen(open)
                if (!open) setDeleteConfirmText("")
              }}
            >
              <DialogTrigger asChild>
                <Button variant="destructive" className="cursor-pointer">
                  <Trash2 className="w-4 h-4 mr-2" />
                  Eliminar
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-xl bg-slate-800 border-slate-700 text-slate-100">
                <DialogHeader>
                  <DialogTitle className="text-slate-100">Eliminar empleado</DialogTitle>
                  <DialogDescription className="text-slate-400">
                    Esta acción eliminará a <span className="font-semibold text-slate-200">{employee.name}</span> y
                    todos los registros relacionados que dependan de este empleado.
                    Esta acción no se puede deshacer.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2">
                  <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-400">
                    ¿Estás seguro de que deseas eliminar permanentemente a este empleado?
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="delete-confirm-input" className={labelCls}>
                      Para confirmar, escribe <span className="font-semibold text-slate-200">ELIMINAR</span>
                    </Label>
                    <Input
                      id="delete-confirm-input"
                      className={inputCls}
                      value={deleteConfirmText}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                      // Con la palabra ya escrita, Enter vale lo mismo que el
                      // clic: no hay que soltar el teclado para confirmar.
                      onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                        if (
                          e.key === "Enter" &&
                          !deleting &&
                          deleteConfirmText.trim().toUpperCase() === "ELIMINAR"
                        ) {
                          e.preventDefault()
                          handleDeleteEmployee()
                        }
                      }}
                      placeholder='Escribe "ELIMINAR"'
                      autoComplete="off"
                    />
                  </div>
                </div>

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    className={btnOutlineCls}
                    onClick={() => {
                      setDeleteOpen(false)
                      setDeleteConfirmText("")
                    }}
                    disabled={deleting}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="cursor-pointer"
                    onClick={handleDeleteEmployee}
                    disabled={deleting || deleteConfirmText.trim().toUpperCase() !== "ELIMINAR"}
                  >
                    {deleting ? "Eliminando..." : "Sí, eliminar empleado"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {/* ── Recontratación ──
            Lo abre el switch de la pill de estatus. Sólo pide la fecha de
            entrada: la de salida ya quedó guardada el día que se marcó
            inactivo al trabajador. */}
        <Dialog
          open={reactivarOpen}
          onOpenChange={(abierto: boolean) => {
            if (!reactivando) setReactivarOpen(abierto)
          }}
        >
          <DialogContent className="sm:max-w-md bg-slate-800 border-slate-700 text-slate-100">
            <DialogHeader>
              <DialogTitle className="text-slate-100 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Reactivar a {employee?.name}
              </DialogTitle>
              <DialogDescription className="text-slate-400">
                Captura la fecha en que vuelve a entrar. A partir de ella se
                reanuda el conteo de su antigüedad, y es la que verás en su
                card del directorio.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label htmlFor="reactivar_fecha" className={labelCls}>
                  Fecha de nueva contratación
                </Label>
                <Input
                  id="reactivar_fecha"
                  type="date"
                  max={mexicoTodayISO()}
                  value={reactivarFecha}
                  onChange={(e) => {
                    setReactivarFecha(e.target.value)
                    setReactivarError(null)
                  }}
                  className="bg-slate-900/60 border-slate-700 text-slate-100"
                />
              </div>

              {/* Lo que ya trabajó no se pierde: se le dice, porque es la
                  duda natural al reactivar a alguien. */}
              {periodos.length > 0 && (
                <div className="rounded-lg border border-slate-700/60 bg-slate-900/40 p-3 text-xs text-slate-400">
                  <p className="font-medium text-slate-300 mb-1.5">
                    Historial en la empresa
                  </p>
                  <ul className="space-y-0.5">
                    {periodos.map((p) => (
                      <li key={p.id}>{formatPeriodo(p)}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-slate-500">
                    Su antigüedad acumulada ({employee?.tenure}) se conserva:
                    el tiempo nuevo se suma al anterior.
                  </p>
                </div>
              )}

              {reactivarError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{reactivarError}</span>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setReactivarOpen(false)}
                disabled={reactivando}
                className="border-slate-600 text-slate-300 hover:bg-slate-700/60"
              >
                Cancelar
              </Button>
              <Button
                onClick={handleReactivar}
                disabled={reactivando || !reactivarFecha}
                className="bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                {reactivando ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Reactivando...
                  </>
                ) : (
                  "Reactivar empleado"
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={rolesDialogOpen} onOpenChange={setRolesDialogOpen}>
          <DialogContent className="max-w-2xl bg-slate-800 border-slate-700 text-slate-100">
            <DialogHeader>
              <DialogTitle className="text-slate-100">Modificar roles</DialogTitle>
              <DialogDescription className="text-slate-400">
                Agrega o elimina roles. Los roles seleccionados no aparecerán
                en el dropdown.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label className={labelCls}>Agregar rol</Label>
                <Select value={rolePickerValue} onValueChange={(v) => addRole(v)}>
                  <SelectTrigger className={selectTriggerCls}>
                    <SelectValue placeholder="Selecciona un rol..." />
                  </SelectTrigger>
                  <SelectContent className={selectContentCls}>
                    {availableRolesForPicker.length === 0 ? (
                      <SelectItem value="__empty__" disabled>
                        No hay más roles disponibles
                      </SelectItem>
                    ) : (
                      availableRolesForPicker.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.name}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className={labelCls}>Roles seleccionados</Label>

                {selectedRoleChips.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    Aún no hay roles seleccionados.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedRoleChips.map((r) => (
                      <span
                        key={r.id}
                        className="inline-flex items-center justify-between rounded-full border border-slate-600 bg-slate-700/60 px-3 py-1 text-xs text-slate-300"
                      >
                        <span className="truncate">{r.name}</span>
                        <button
                          type="button"
                          className="cursor-pointer ml-2 rounded-full p-1 hover:bg-slate-600 flex-shrink-0"
                          onClick={() => removeRole(r.id)}
                          aria-label={`Quitar rol ${r.name}`}
                        >
                          <span className="text-slate-400 leading-none">×</span>
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className={btnOutlineCls}
                onClick={() => setRolesDialogOpen(false)}
                disabled={rolesSaving}
              >
                Cancelar
              </Button>
              <Button type="button" className="cursor-pointer bg-[#0174bd] hover:bg-[#0174bd]/90 text-white" onClick={saveRoles} disabled={rolesSaving}>
                {rolesSaving ? "Guardando..." : "Guardar roles"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={salaryHistoryOpen}
          onOpenChange={async (open) => {
            setSalaryHistoryOpen(open)
            if (open) {
              await loadSalaryHistory()
            }
          }}
        >
          <DialogContent className="lg:!w-[calc(100vw-4rem)] lg:!max-w-6xl w-[calc(100vw-1.5rem)] sm:w-[calc(100vw-2rem)] max-w-6xl p-0 overflow-hidden bg-slate-800 border-slate-700 text-slate-100">
            <div className="flex flex-col max-h-[85vh]">
              <div className="sticky top-0 z-10 bg-slate-800 px-6 pt-6 pb-4 border-b border-slate-700">
                <DialogHeader>
                  <DialogTitle className="text-slate-100">Historial salarial</DialogTitle>
                  <DialogDescription className="text-slate-400">
                    Consulta los cambios históricos de sueldo real, bonificación, hora extra y viáticos.
                  </DialogDescription>
                </DialogHeader>
              </div>

              <div className="px-6 py-5 overflow-y-auto">
                {salaryHistoryLoading ? (
                  <p className="text-sm text-slate-400">Cargando historial...</p>
                ) : salaryHistoryError ? (
                  <p className="text-sm text-red-400">{salaryHistoryError}</p>
                ) : salaryHistoryRows.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    No hay registros de historial salarial.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[1000px] text-sm">
                      <thead>
                        <tr className="border-b border-slate-700 text-left">
                          <th className="py-3 pr-4 font-semibold text-slate-300">Vigencia</th>
                          <th className="py-3 pr-4 font-semibold text-slate-300">Sueldo real</th>
                          <th className="py-3 pr-4 font-semibold text-slate-300">Bonificación</th>
                          <th className="py-3 pr-4 font-semibold text-slate-300">Hora extra</th>
                          <th className="py-3 pr-4 font-semibold text-slate-300">Viáticos</th>
                          <th className="py-3 pr-4 font-semibold text-slate-300">Aguinaldo</th>
                          <th className="py-3 pr-4 font-semibold text-slate-300">Infonavit</th>
                          <th className="py-3 pr-0 font-semibold text-slate-300">Modificado por</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salaryHistoryRows.map((row) => (
                          <tr key={row.id} className="border-b border-slate-700/60 align-top hover:bg-slate-700/30 transition-colors">
                            <td className="py-3 pr-4 text-slate-400">
                              {formatHistoryRange(row.valid_from, row.valid_to)}
                            </td>
                            <td className="py-3 pr-4 font-medium text-slate-100">
                              {formatMoneyMXN(row.real_salary)}
                            </td>
                            <td className="py-3 pr-4 font-medium text-slate-100">
                              {formatMoneyMXN(row.bonus_amount)}
                            </td>
                            <td className="py-3 pr-4 font-medium text-slate-100">
                              {formatMoneyMXN(row.overtime_hour_cost)}
                            </td>
                            <td className="py-3 pr-4 font-medium text-slate-100">
                              {formatMoneyMXN(row.viatics_amount)}
                            </td>
                            <td className="py-3 pr-4 font-medium text-slate-100">
                              {formatMoneyMXN(row.aguinaldo_amount)}
                            </td>
                            <td className="py-3 pr-4 font-medium text-slate-100">
                              {formatMoneyMXN(row.infonavit_amount)}
                            </td>
                            <td className="py-3 pr-0 text-slate-400">
                              {row.changed_by_name || "No registrado"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="sticky bottom-0 z-10 bg-slate-800 px-6 py-4 border-t border-slate-700">
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    className={btnOutlineCls}
                    onClick={() => setSalaryHistoryOpen(false)}
                  >
                    Cerrar
                  </Button>
                </DialogFooter>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog
          open={bankingOpen}
          onOpenChange={async (open) => {
            setBankingOpen(open)
            if (open) {
              await loadBanking()
            }
          }}
        >
          <DialogContent className="max-w-xl bg-slate-800 border-slate-700 text-slate-100">
            <DialogHeader>
              <DialogTitle className="text-slate-100">Editar datos bancarios</DialogTitle>
              <DialogDescription className="text-slate-400">
                Actualiza banco, número de cuenta y clave interbancaria del empleado.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label htmlFor="bank_name" className={labelCls}>Banco</Label>
                <Input
                  id="bank_name"
                  className={inputCls}
                  value={bankingForm.bank_name}
                  onChange={(e) =>
                    setBankingForm((prev) => ({ ...prev, bank_name: e.target.value }))
                  }
                  placeholder="Ej. BBVA"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="account_number" className={labelCls}>Número de Cuenta</Label>
                <Input
                  id="account_number"
                  className={inputCls}
                  value={bankingForm.account_number}
                  onChange={(e) =>
                    setBankingForm((prev) => ({
                      ...prev,
                      account_number: e.target.value.replace(/[^\d]/g, ""),
                    }))
                  }
                  placeholder="Solo números"
                  inputMode="numeric"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="interbank_clabe" className={labelCls}>Clave Interbancaria</Label>
                <Input
                  id="interbank_clabe"
                  className={inputCls}
                  value={bankingForm.interbank_clabe}
                  onChange={(e) =>
                    setBankingForm((prev) => ({
                      ...prev,
                      interbank_clabe: e.target.value.replace(/[^\d]/g, ""),
                    }))
                  }
                  placeholder="18 dígitos"
                  inputMode="numeric"
                  maxLength={18}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className={btnOutlineCls}
                onClick={() => setBankingOpen(false)}
                disabled={bankingSaving || bankingLoading}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                className="cursor-pointer bg-[#0174bd] hover:bg-[#0174bd]/90 text-white"
                onClick={handleSaveBanking}
                disabled={bankingSaving || bankingLoading}
              >
                {bankingSaving ? "Guardando..." : "Guardar datos"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 ">
          <div
            className="rounded-xl border border-slate-700/60 p-6"
            style={{ background: "linear-gradient(145deg, #1e293b 0%, #172030 60%, #1a2535 100%)" }}
          >
              <div className="flex flex-col items-center text-center space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    if (profilePhotoUrl) setImagePreviewOpen(true)
                  }}
                  className={`
                    w-24 h-24 rounded-full bg-[#0174bd]/15 overflow-hidden flex items-center justify-center
                    transition hover:scale-105
                    ${profilePhotoUrl ? "cursor-zoom-in" : "cursor-default"}
                  `}
                  aria-label="Ver foto de perfil en grande"
                >
                  {profilePhotoUrl ? (
                    <img
                      src={profilePhotoUrl}
                      alt="Foto de perfil"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-3xl font-bold text-[#4da8e8]">
                      {employee.avatar}
                    </span>
                  )}
                </button>

                <div className="space-y-1 w-full">
                  <h3 className="font-semibold text-slate-100 text-xl">
                    {employee.name}
                  </h3>
                  {/* Pill de estatus. Cuando el empleado está inactivo trae
                      un switch para reactivarlo de un clic: abre el popup que
                      pide la fecha de la nueva contratación. Si está activo
                      la pill es sólo informativa y la baja se sigue haciendo
                      desde "Editar perfil", como antes. */}
                  <div className="flex justify-center">
                    <Badge
                      className={`${getStatusColor(employee.statusUi)} ${
                        employee.statusUi === "Inactivo" ? "gap-2 pr-1.5" : ""
                      }`}
                    >
                      {employee.statusUi}

                      {employee.statusUi === "Inactivo" && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={false}
                          aria-label="Reactivar empleado"
                          title="Reactivar empleado: se te pedirá la fecha de la nueva contratación"
                          onClick={abrirReactivar}
                          className="
                            group relative inline-flex h-4 w-7 flex-shrink-0 cursor-pointer
                            items-center rounded-full border border-slate-500/40
                            bg-slate-600/60 transition-colors duration-200
                            hover:border-emerald-500/50 hover:bg-emerald-500/30
                            focus-visible:outline-none focus-visible:ring-2
                            focus-visible:ring-emerald-500/60 focus-visible:ring-offset-1
                            focus-visible:ring-offset-slate-900
                          "
                        >
                          <span
                            className="
                              pointer-events-none inline-block h-3 w-3 translate-x-0.5
                              rounded-full bg-slate-300 shadow transition-all duration-200
                              group-hover:translate-x-3.5 group-hover:bg-emerald-300
                            "
                          />
                        </button>
                      )}
                    </Badge>
                  </div>

                  {/* Estado de la cuenta de acceso al ERP. Solo aplica a
                      empleados con cuenta vinculada (p. ej. directores de obra).
                      app_users.is_active se sincroniza con employees.status
                      mediante el trigger trg_sync_app_user_active. */}
                  {employee.user_id && (
                    <div className="pt-1.5 flex justify-center">
                      <span
                        className={
                          hasPlatformAccess
                            ? "inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-400"
                            : "inline-flex items-center gap-1.5 rounded-full border border-red-500/25 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-400"
                        }
                        title={
                          hasPlatformAccess
                            ? "Este empleado puede iniciar sesión en la plataforma."
                            : "La cuenta existe pero no permite iniciar sesión mientras el empleado esté inactivo."
                        }
                      >
                        <span
                          className={
                            hasPlatformAccess
                              ? "w-1.5 h-1.5 rounded-full bg-emerald-400"
                              : "w-1.5 h-1.5 rounded-full bg-red-400"
                          }
                        />
                        {hasPlatformAccess
                          ? "Acceso a plataforma habilitado"
                          : "Acceso a plataforma bloqueado"}
                      </span>
                    </div>
                  )}

                  <div className="mt-3 text-left">
                    {sortedRoles.length === 0 ? (
                      <p className="text-sm text-slate-400 text-center">
                        Sin roles asignados
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {sortedRoles.map((r) => (
                          <span
                            key={r.id}
                            className="
                              inline-flex items-center justify-between
                              rounded-full border border-slate-600 bg-slate-700/60
                              px-3 py-1 text-xs text-slate-300
                              min-h-7
                            "
                          >
                            <span className="truncate">{r.name}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-2 flex justify-center">
                      <button
                        type="button"
                        onClick={openRolesDialog}
                        className="
                          cursor-pointer
                          inline-flex items-center gap-2
                          text-xs text-slate-400
                          underline-offset-4
                          hover:text-[#4da8e8] hover:underline
                          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-600 focus-visible:ring-offset-2
                        "
                      >
                        <Edit className="w-3.5 h-3.5" />
                        Modificar roles
                      </button>
                    </div>
                  </div>
                </div>

                <div className="w-full space-y-3 pt-4 border-t border-slate-700/60 text-left">
                  <div className="flex items-center gap-3 text-sm">
                    <Calendar className="w-4 h-4 text-slate-500 flex-shrink-0" />
                    <span className="text-slate-400">
                      Edad: {employeeAge !== null ? `${employeeAge} años` : "No especificada"}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-sm">
                    <Phone className="w-4 h-4 text-slate-500 flex-shrink-0" />
                    <span className="text-slate-400">
                      {employee.phone ?? "Sin teléfono"}
                    </span>
                  </div>

                  {/* Un empleado recontratado tiene más de un tramo, así que
                      una sola fecha de contratación miente. En ese caso se
                      listan todos los rangos; en el caso normal se deja la
                      línea de siempre. */}
                  {recontratado ? (
                    <div className="flex items-start gap-3 text-sm">
                      <Calendar className="w-4 h-4 text-slate-500 flex-shrink-0 mt-0.5" />
                      <div className="text-slate-400">
                        <span>Rangos de contratación:</span>
                        <ul className="mt-1 space-y-0.5">
                          {periodos.map((p) => (
                            <li key={p.id} className="flex items-center gap-1.5">
                              <span
                                className={
                                  p.ended_on
                                    ? "text-slate-300"
                                    : "text-emerald-400 font-medium"
                                }
                              >
                                {formatPeriodo(p)}
                              </span>
                              {p.reconstruido && (
                                <span
                                  className="text-[10px] text-slate-500"
                                  title="Tramo deducido de la antigüedad acumulada antes de que se registraran los periodos. Fechas aproximadas."
                                >
                                  aprox.
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 text-sm">
                      <Calendar className="w-4 h-4 text-slate-500 flex-shrink-0" />
                      <span className="text-slate-400">
                        Fecha de contratación: {formatDate(employee.joinDate)}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center gap-3 text-sm">
                    <Clock className="w-4 h-4 text-slate-500 flex-shrink-0" />
                    <span className="text-slate-400">
                      {recontratado ? "Tiempo total contratado" : "Tiempo contratado"}:{" "}
                      {employee.tenure}
                      {employee.tenurePaused && (
                        <span
                          className="ml-1.5 text-amber-400/90"
                          title="El empleado está inactivo: su antigüedad no está corriendo. Se reanuda al marcarlo Activo."
                        >
                          · en pausa
                        </span>
                      )}
                    </span>
                  </div>

                  {/* ── Residencia foráneo/local ── */}
                  <div className="flex items-center gap-3 text-sm">
                    <Home className="w-4 h-4 text-slate-500 flex-shrink-0" />
                    <span className="text-slate-400 mr-1">Residencia:</span>
                    <button
                      onClick={handleToggleForaneo}
                      disabled={savingResidencia}
                      className={`
                        px-2.5 py-0.5 rounded-full text-xs font-medium transition-all duration-200 border
                        ${employee.is_foraneo
                          ? "bg-amber-500/15 text-amber-400 border-amber-500/30 hover:bg-amber-500/25"
                          : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25"
                        }
                        ${savingResidencia ? "opacity-50 cursor-wait" : "cursor-pointer"}
                      `}
                    >
                      {employee.is_foraneo ? "Foráneo" : "Local"}
                    </button>
                  </div>

                  {employee.is_foraneo && (
                    <>
                      <div className="border-t border-slate-700/40 my-1" />
                      <div className="flex items-center gap-3 text-sm">
                        <MapPin className="w-4 h-4 text-amber-500/70 flex-shrink-0" />
                        <span className="text-slate-500 text-xs w-20 flex-shrink-0">Lugar:</span>
                        <input
                          type="text"
                          placeholder="Lugar de residencia"
                          defaultValue={employee.residence_location ?? ""}
                          onBlur={(e) => handleResidenciaFieldSave("residence_location", e.target.value)}
                          className="flex-1 bg-slate-900/50 border border-slate-700/50 rounded-lg px-2.5 py-1 text-xs text-slate-300 placeholder:text-slate-600 focus:outline-none focus:border-amber-500/40 transition-colors"
                        />
                      </div>

                      {/* Rango ancla de bajada (viaje redondo; recurre cada 2 meses) */}
                      <div className="flex items-start gap-3 text-sm">
                        <CalendarClock className="w-4 h-4 text-amber-500/70 flex-shrink-0 mt-1.5" />
                        <span className="text-slate-500 text-xs w-20 flex-shrink-0 mt-1.5">Bajada:</span>
                        <div className="flex-1 space-y-1.5">
                          {(() => {
                            const fmt = (s: string | null) =>
                              s ? new Date(s + "T00:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "short" }) : "—"
                            const range: DateRange | undefined = employee.bajada_anchor_start
                              ? {
                                  from: new Date(employee.bajada_anchor_start + "T00:00:00"),
                                  to: employee.bajada_anchor_end ? new Date(employee.bajada_anchor_end + "T00:00:00") : undefined,
                                }
                              : undefined
                            const label = employee.bajada_anchor_start
                              ? `${fmt(employee.bajada_anchor_start)} → ${employee.bajada_anchor_end ? fmt(employee.bajada_anchor_end) : "…"}`
                              : "Definir fechas"
                            return (
                              <Popover open={anchorCalOpen} onOpenChange={setAnchorCalOpen}>
                                <PopoverTrigger asChild>
                                  <button className="inline-flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-300 hover:border-[#0174bd]/60 cursor-pointer">
                                    <CalendarClock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                    <span className={employee.bajada_anchor_start ? "" : "text-slate-500"}>{label}</span>
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent align="start" className="w-auto p-0 bg-slate-800 border-slate-700 text-slate-200">
                                  <BajadaCalendar
                                    mode="range"
                                    numberOfMonths={1}
                                    defaultMonth={range?.from}
                                    selected={range}
                                    onSelect={() => {}}
                                    onDayClick={(day: Date) => handleAnchorDayClick(day)}
                                    className={[
                                      "[&_[data-day]]:text-slate-200",
                                      "[&_[data-day]:hover]:!bg-slate-700 [&_[data-day]:hover]:!text-white",
                                      "[&_[data-selected-single=true]]:!bg-[#0174bd] [&_[data-selected-single=true]]:!text-white",
                                      "[&_[data-range-start=true]]:!bg-[#0174bd] [&_[data-range-start=true]]:!text-white",
                                      "[&_[data-range-end=true]]:!bg-[#0174bd] [&_[data-range-end=true]]:!text-white",
                                      "[&_[data-range-middle=true]]:!bg-[#0174bd]/30 [&_[data-range-middle=true]]:!text-slate-100",
                                    ].join(" ")}
                                    classNames={{
                                      weekday: "text-slate-500 flex-1 font-normal text-[0.8rem] select-none",
                                      caption_label: "text-slate-200 text-sm font-medium select-none",
                                      month_caption: "flex items-center justify-center h-8 w-full px-8 text-slate-200",
                                      button_previous: "size-8 p-0 text-slate-300 hover:bg-slate-700 rounded-md aria-disabled:opacity-40",
                                      button_next: "size-8 p-0 text-slate-300 hover:bg-slate-700 rounded-md aria-disabled:opacity-40",
                                      today:
                                        "rounded-full bg-[#0174bd]/25 ring-2 ring-inset ring-[#0174bd] text-[#4da8e8] font-semibold animate-pulse " +
                                        "data-[selected=true]:animate-none data-[selected=true]:bg-transparent data-[selected=true]:ring-0 data-[selected=true]:text-inherit",
                                      outside: "text-slate-600",
                                      disabled: "text-slate-700 opacity-50",
                                    }}
                                  />
                                  <div className="flex items-center justify-between gap-2 border-t border-slate-700 px-3 py-2">
                                    <span className="text-[11px] text-slate-500">1° clic salida · 2° clic reingreso</span>
                                    <button
                                      onClick={handleAnchorClear}
                                      className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                                    >
                                      Limpiar
                                    </button>
                                  </div>
                                </PopoverContent>
                              </Popover>
                            )
                          })()}
                          {employee.bajada_anchor_start && (() => {
                            const aStart = employee.bajada_anchor_start as string
                            const aEnd = (employee.bajada_anchor_end ?? employee.bajada_anchor_start) as string
                            const f = (s: string) => new Date(s + "T00:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "short" })
                            const occs = upcomingOccurrences(aStart, aEnd, mexicoTodayISO(), 3)
                            return (
                              <p className="text-[11px] text-slate-500 leading-relaxed">
                                Recurrente cada 2 meses · Próximas:{" "}
                                <span className="text-slate-400">{occs.map((o) => `${f(o.start)}–${f(o.end)}`).join("  ·  ")}</span>
                              </p>
                            )
                          })()}
                        </div>
                      </div>

                      {/* Tickets de bajada + Utilizar */}
                      <div className="flex items-center gap-3 text-sm">
                        <Ticket className="w-4 h-4 text-amber-500/70 flex-shrink-0" />
                        <span className="text-slate-500 text-xs w-20 flex-shrink-0">Tickets:</span>
                        <div className="flex-1 flex items-center justify-between gap-2">
                          <span className="inline-flex items-baseline gap-1.5">
                            <span className="text-base font-bold text-amber-300">{ticketBalance}</span>
                            <span className="text-[11px] text-slate-500">disponible{ticketBalance === 1 ? "" : "s"}</span>
                          </span>
                          <button
                            onClick={() => { setUseRange(undefined); setUseModalOpen(true) }}
                            disabled={ticketBalance <= 0}
                            title={ticketBalance <= 0 ? "Sin tickets disponibles" : "Usar un ticket de bajada"}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-all
                              ${ticketBalance > 0
                                ? "bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25 cursor-pointer"
                                : "bg-slate-700/30 text-slate-600 border-slate-700/40 cursor-not-allowed"}`}
                          >
                            <Plane className="w-3.5 h-3.5" /> Utilizar
                          </button>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-600 pl-7 leading-snug">
                        Los tickets se ganan al descartar una bajada programada; la bajada
                        normal no consume ninguno.
                      </p>

                      {currentObra ? (
                        <p className="text-[11px] text-slate-500 pl-7">Obra actual: <span className="text-slate-300">{currentObra.name}</span></p>
                      ) : (
                        <p className="text-[11px] text-slate-600 pl-7">Sin obra asignada actualmente</p>
                      )}

                      {/* Modal: usar ticket de bajada (fecha extraordinaria) */}
                      <Dialog open={useModalOpen} onOpenChange={setUseModalOpen}>
                        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-[600px] max-h-[90vh] overflow-y-auto bg-slate-900 border-slate-700 text-slate-100">
                          <DialogHeader>
                            <DialogTitle className="flex items-center gap-2 text-slate-100">
                              <Plane className="w-5 h-5 text-amber-400" /> Usar ticket de bajada
                            </DialogTitle>
                            <DialogDescription className="text-slate-400">
                              Fecha de bajada <span className="text-amber-300 font-medium">por ticket</span> (extraordinaria, distinta a la bimestral).
                            </DialogDescription>
                          </DialogHeader>

                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              <Ticket className="w-3.5 h-3.5" /> {ticketBalance} ticket{ticketBalance === 1 ? "" : "s"} disponible{ticketBalance === 1 ? "" : "s"}
                            </span>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-700/40 text-slate-300 border border-slate-600/40">
                              <Building2 className="w-3.5 h-3.5" /> {currentObra ? currentObra.name : "Sin obra asignada"}
                            </span>
                          </div>

                          <div className="rounded-lg border border-slate-700 bg-slate-800 text-slate-200 p-0 flex justify-center overflow-x-auto">
                            <BajadaCalendar
                              mode="range"
                              numberOfMonths={calMonths}
                              defaultMonth={useRange?.from}
                              selected={useRange}
                              onSelect={() => {}}
                              onDayClick={(day: Date) => handleUseDayClick(day)}
                              className={[
                                "!bg-transparent",
                                "[&_[data-day]]:text-slate-200",
                                "[&_[data-day]:hover]:!bg-slate-700 [&_[data-day]:hover]:!text-white",
                                "[&_[data-selected-single=true]]:!bg-[#0174bd] [&_[data-selected-single=true]]:!text-white",
                                "[&_[data-range-start=true]]:!bg-[#0174bd] [&_[data-range-start=true]]:!text-white",
                                "[&_[data-range-end=true]]:!bg-[#0174bd] [&_[data-range-end=true]]:!text-white",
                                "[&_[data-range-middle=true]]:!bg-[#0174bd]/30 [&_[data-range-middle=true]]:!text-slate-100",
                              ].join(" ")}
                              classNames={{
                                weekday: "text-slate-500 flex-1 font-normal text-[0.8rem] select-none",
                                caption_label: "text-slate-200 text-sm font-medium select-none",
                                month_caption: "flex items-center justify-center h-8 w-full px-8 text-slate-200",
                                button_previous: "size-8 p-0 text-slate-300 hover:bg-slate-700 rounded-md aria-disabled:opacity-40",
                                button_next: "size-8 p-0 text-slate-300 hover:bg-slate-700 rounded-md aria-disabled:opacity-40",
                                today:
                                  "rounded-full bg-[#0174bd]/25 ring-2 ring-inset ring-[#0174bd] text-[#4da8e8] font-semibold " +
                                  "data-[selected=true]:bg-transparent data-[selected=true]:ring-0 data-[selected=true]:text-inherit",
                                outside: "text-slate-600",
                                disabled: "text-slate-700 opacity-50",
                              }}
                            />
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-500">1° clic salida · 2° clic reingreso</span>
                            {useRange?.from && (
                              <button
                                onClick={() => setUseRange(undefined)}
                                className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                              >
                                Limpiar
                              </button>
                            )}
                          </div>
                          <p className="text-xs text-slate-400 text-center">
                            {useRange?.from
                              ? `Seleccionado: ${useRange.from.toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" })}${useRange.to && useRange.to.getTime() !== useRange.from.getTime() ? ` → ${useRange.to.toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" })}` : ""}`
                              : "Selecciona la fecha de salida (y reingreso) de la bajada."}
                          </p>

                          <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
                            <Button variant="outline" onClick={() => setUseModalOpen(false)}
                              className="w-full sm:w-auto cursor-pointer bg-transparent border-slate-600 text-slate-300 hover:bg-slate-700 hover:text-white">
                              Cancelar
                            </Button>
                            <Button onClick={handleConfirmUseTicket}
                              disabled={usingTicket || !currentObra || ticketBalance <= 0 || !useRange?.from}
                              className="w-full sm:w-auto cursor-pointer bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-40">
                              {usingTicket ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin shrink-0" /> : <CheckCircle2 className="w-4 h-4 mr-1.5 shrink-0" />}
                              Confirmar bajada de ticket
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </>
                  )}
                </div>
              </div>
          </div>

          <div className="lg:col-span-2">
            <Tabs
              value={activeTab}
              onValueChange={setActiveTab}
              className="space-y-6"
            >
              {/* ── Tab nav con pill deslizante ── */}
              <div
                ref={navRef}
                role="tablist"
                className="
                  relative flex items-center gap-0 h-auto p-1.5
                  bg-slate-900/70 border border-slate-700/50
                  rounded-2xl overflow-x-auto
                  backdrop-blur-sm
                  [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]
                "
              >
                {/* ── Pill viajero ── */}
                <div
                  data-nav-pill=""
                  aria-hidden="true"
                  className="absolute inset-y-1.5 rounded-xl pointer-events-none z-0"
                  style={{
                    background: "linear-gradient(135deg, #0174bd 0%, #015fa3 100%)",
                    boxShadow: "0 4px 14px rgba(1,116,189,0.35), inset 0 1px 0 rgba(255,255,255,0.12)",
                    left: 0,
                    width: 0,
                    transform: "translateX(0px)",
                    willChange: "transform, width",
                  }}
                />

                {/* ── Botones ── */}
                {employeeTabs.map(({ value, label, Icon }) => {
                  const isActive = activeTab === value
                  return (
                    <button
                      key={value}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      data-tab-btn={value}
                      onClick={() => setActiveTab(value)}
                      className={`
                        cursor-pointer
                        group relative z-10 flex-1 flex items-center justify-center gap-2
                        px-3 py-2.5 text-xs sm:text-sm font-medium rounded-xl
                        whitespace-nowrap min-w-fit
                        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0174bd]/50
                        transition-colors duration-150
                        ${isActive
                          ? "text-white"
                          : "text-slate-500 hover:text-slate-300"
                        }
                      `}
                    >
                      <Icon
                        className={`
                          w-3.5 h-3.5 shrink-0
                          transition-all duration-200
                          ${isActive
                            ? "scale-110 drop-shadow-[0_0_8px_rgba(77,168,232,0.7)]"
                            : "group-hover:scale-105"
                          }
                        `}
                      />
                      <span>{label}</span>

                      {/* Punto glow debajo del tab activo */}
                      <span
                        className={`
                          absolute -bottom-px left-1/2 -translate-x-1/2
                          w-1 h-1 rounded-full bg-[#4da8e8]
                          transition-all duration-300
                          ${isActive ? "opacity-100 scale-100" : "opacity-0 scale-0"}
                        `}
                      />
                    </button>
                  )
                })}
              </div>

              <TabsContent value="overview">
                <div className="grid grid-cols-1 gap-6">
                  <div
                    className="rounded-xl border border-slate-700/60"
                    style={{ background: "linear-gradient(145deg, #1e293b 0%, #172030 60%, #1a2535 100%)" }}
                  >
                    <div className="flex flex-row items-center justify-between p-6 pb-4">
                      <h3 className="text-lg font-semibold text-slate-100">Salarios</h3>

                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          className="cursor-pointer bg-slate-700 hover:bg-slate-600 text-slate-200"
                          onClick={async () => {
                            setSalaryHistoryOpen(true)
                            await loadSalaryHistory()
                          }}
                        >
                          <History className="w-4 h-4 mr-2" />
                          Historial
                        </Button>

                        <Dialog
                          open={payrollOpen}
                          onOpenChange={(open) => {
                            setPayrollOpen(open)
                            if (open) initEditFormFromEmployee()
                          }}
                        >
                          <DialogTrigger asChild>
                            <Button variant="outline" size="sm" className={btnOutlineCls}>
                              <Edit className="w-4 h-4 mr-2" />
                              Editar
                            </Button>
                          </DialogTrigger>

                          <DialogContent className="max-w-xl bg-slate-800 border-slate-700 text-slate-100">
                            <DialogHeader>
                              <DialogTitle className="text-slate-100">Editar salarios</DialogTitle>
                              <DialogDescription className="text-slate-400">
                                Actualiza sueldo real, bonificación, hora extra y viáticos.
                              </DialogDescription>
                            </DialogHeader>

                            {editForm && (
                              <div className="space-y-4 py-2">
                                <div className="space-y-2">
                                  <Label htmlFor="real_salary" className={labelCls}>
                                    Sueldo real (MXN)
                                  </Label>
                                  <Input
                                    id="real_salary"
                                    type="number"
                                    step="0.01"
                                    className={inputCls}
                                    value={editForm.real_salary}
                                    onChange={(e) =>
                                      handleEditChange("real_salary", e.target.value)
                                    }
                                  />
                                </div>

                                <div className="space-y-2">
                                  <Label htmlFor="bonus_amount" className={labelCls}>
                                    Bonificación (MXN)
                                  </Label>
                                  <Input
                                    id="bonus_amount"
                                    type="number"
                                    step="0.01"
                                    className={inputCls}
                                    value={editForm.bonus_amount}
                                    onChange={(e) =>
                                      handleEditChange("bonus_amount", e.target.value)
                                    }
                                  />
                                </div>

                                <div className="space-y-2">
                                  <Label htmlFor="overtime_hour_cost" className={labelCls}>
                                    Hora extra (MXN)
                                  </Label>
                                  <Input
                                    id="overtime_hour_cost"
                                    type="number"
                                    step="0.01"
                                    className={inputCls}
                                    value={editForm.overtime_hour_cost}
                                    onChange={(e) =>
                                      handleEditChange(
                                        "overtime_hour_cost",
                                        e.target.value,
                                      )
                                    }
                                  />
                                </div>

                                <div className="space-y-2">
                                  <Label htmlFor="viatics_amount" className={labelCls}>
                                    Viáticos (MXN)
                                  </Label>
                                  <Input
                                    id="viatics_amount"
                                    type="number"
                                    step="0.01"
                                    className={inputCls}
                                    value={editForm.viatics_amount}
                                    onChange={(e) =>
                                      handleEditChange("viatics_amount", e.target.value)
                                    }
                                  />
                                </div>

                                <div className="space-y-2">
                                  <Label htmlFor="aguinaldo_amount" className={labelCls}>
                                    Aguinaldo (MXN)
                                  </Label>
                                  <Input
                                    id="aguinaldo_amount"
                                    type="number"
                                    step="0.01"
                                    className={inputCls}
                                    value={editForm.aguinaldo_amount}
                                    onChange={(e) =>
                                      handleEditChange("aguinaldo_amount", e.target.value)
                                    }
                                  />
                                </div>

                                <div className="space-y-2">
                                  <Label htmlFor="infonavit_amount" className={labelCls}>
                                    Infonavit (MXN)
                                  </Label>
                                  <Input
                                    id="infonavit_amount"
                                    type="number"
                                    step="0.01"
                                    className={inputCls}
                                    value={editForm.infonavit_amount}
                                    onChange={(e) =>
                                      handleEditChange("infonavit_amount", e.target.value)
                                    }
                                  />
                                  <p className="text-[11px] text-slate-500">
                                    Sólo se registra; todavía no descuenta en la nómina.
                                  </p>
                                </div>
                              </div>
                            )}

                            <DialogFooter>
                              <Button
                                type="button"
                                variant="outline"
                                className={btnOutlineCls}
                                onClick={() => setPayrollOpen(false)}
                                disabled={saving}
                              >
                                Cancelar
                              </Button>
                              <Button
                                type="button"
                                className="cursor-pointer bg-[#0174bd] hover:bg-[#0174bd]/90 text-white"
                                onClick={handleSavePayroll}
                                disabled={saving}
                              >
                                {saving ? "Guardando..." : "Guardar cambios"}
                              </Button>
                            </DialogFooter>
                          </DialogContent>
                        </Dialog>
                      </div>
                    </div>

                    <div className="px-6 pb-6">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                        <div className="space-y-1">
                          <p className="text-slate-400">Sueldo real</p>
                          <p className="font-medium text-slate-100 text-2xl">
                            {formatMoneyMXN(employee.real_salary)}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <p className="text-slate-400">Bonificación</p>
                          <p className="font-medium text-slate-100 text-xl">
                            {formatMoneyMXN(employee.bonus_amount)}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <p className="text-slate-400">Hora extra</p>
                          <p className="font-medium text-slate-100 text-xl">
                            {formatMoneyMXN(employee.overtime_hour_cost)}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <p className="text-slate-400">Viáticos</p>
                          <p className="font-medium text-slate-100 text-xl">
                            {formatMoneyMXN(employee.viatics_amount)}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <p className="text-slate-400">Aguinaldo</p>
                          <p className="font-medium text-slate-100 text-xl">
                            {formatMoneyMXN(employee.aguinaldo_amount)}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <p className="text-slate-400">Infonavit</p>
                          <p className="font-medium text-slate-100 text-xl">
                            {formatMoneyMXN(employee.infonavit_amount)}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div
                    className="rounded-xl border border-slate-700/60"
                    style={{ background: "linear-gradient(145deg, #1e293b 0%, #172030 60%, #1a2535 100%)" }}
                  >
                    <div className="flex flex-row items-center justify-between p-6 pb-4">
                      <h3 className="text-lg font-semibold text-slate-100">Información laboral</h3>

                      <Dialog
                        open={laborOpen}
                        onOpenChange={(open) => {
                          setLaborOpen(open)
                          setEditError(null)
                          if (open) initEditFormFromEmployee()
                        }}
                      >
                        <DialogTrigger asChild>
                          <Button variant="outline" size="sm" className={btnOutlineCls}>
                            <Edit className="w-4 h-4 mr-2" />
                            Editar
                          </Button>
                        </DialogTrigger>

                        <DialogContent className="max-w-xl bg-slate-800 border-slate-700 text-slate-100">
                          <DialogHeader>
                            <DialogTitle className="text-slate-100">Editar información laboral</DialogTitle>
                            <DialogDescription className="text-slate-400">
                              Actualiza los datos laborales y de contacto del empleado.
                            </DialogDescription>
                          </DialogHeader>

                          {editError && <AvisoDeError error={editError} basePath={basePath} />}

                          {editForm && (
                            <div className="space-y-4 py-2">
                              <div className="space-y-2">
                                <Label htmlFor="payroll_code" className={labelCls}>Código de nómina</Label>
                                <Input
                                  id="payroll_code"
                                  className={`${inputCls} ${
                                    editError?.campo === "código de nómina" ? "border-red-500/70" : ""
                                  }`}
                                  placeholder="Ej. 012"
                                  value={editForm.payroll_code}
                                  onChange={(e) =>
                                    handleEditChange("payroll_code", e.target.value)
                                  }
                                />
                              </div>

                              <div className="space-y-2">
                                <Label htmlFor="imss_number" className={labelCls}>Número IMSS</Label>
                                <Input
                                  id="imss_number"
                                  className={`${inputCls} ${
                                    editError?.campo === "número de IMSS" ? "border-red-500/70" : ""
                                  }`}
                                  value={editForm.imss_number}
                                  onChange={(e) =>
                                    handleEditChange("imss_number", e.target.value)
                                  }
                                />
                              </div>

                              <div className="space-y-2">
                                <Label htmlFor="rfc" className={labelCls}>RFC</Label>
                                <Input
                                  id="rfc"
                                  className={inputCls}
                                  value={editForm.rfc}
                                  onChange={(e) =>
                                    handleEditChange("rfc", e.target.value)
                                  }
                                />
                              </div>

                              <div className="space-y-2">
                                <Label htmlFor="emergency_contact" className={labelCls}>
                                  Contacto de emergencia
                                </Label>
                                <Input
                                  id="emergency_contact"
                                  className={inputCls}
                                  value={editForm.emergency_contact}
                                  onChange={(e) =>
                                    handleEditChange(
                                      "emergency_contact",
                                      e.target.value,
                                    )
                                  }
                                />
                              </div>
                            </div>
                          )}

                          <DialogFooter>
                            <Button
                              type="button"
                              variant="outline"
                              className={btnOutlineCls}
                              onClick={() => setLaborOpen(false)}
                              disabled={saving}
                            >
                              Cancelar
                            </Button>
                            <Button
                              type="button"
                              className="cursor-pointer bg-[#0174bd] hover:bg-[#0174bd]/90 text-white"
                              onClick={async () => {
                                const ok = await handleSave()
                                if (ok) setLaborOpen(false)
                              }}
                              disabled={saving}
                            >
                              {saving ? "Guardando..." : "Guardar cambios"}
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </div>

                    <div className="px-6 pb-6">
                      <div className="grid grid-cols-2 gap-4 text-sm">
                        <div className="space-y-1">
                          <p className="text-slate-400">Código de nómina</p>
                          <p className="font-medium text-slate-100 font-mono">
                            {employee.payroll_code ?? "No registrado"}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <p className="text-slate-400">Número IMSS</p>
                          <p className="font-medium text-slate-100">
                            {employee.imss_number ?? "No registrado"}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <p className="text-slate-400">RFC</p>
                          <p className="font-medium text-slate-100">
                            {employee.rfc ?? "No registrado"}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <p className="text-slate-400">Contacto de emergencia</p>
                          <p className="font-medium text-slate-100">
                            {employee.emergency_contact ?? "No especificado"}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="banking">
                <div
                  className="rounded-xl border border-slate-700/60"
                  style={{ background: "linear-gradient(145deg, #1e293b 0%, #172030 60%, #1a2535 100%)" }}
                >
                  <div className="flex flex-row items-center justify-between p-6 pb-4">
                    <h3 className="text-lg font-semibold text-slate-100">Datos bancarios</h3>

                    <Button
                      variant="outline"
                      size="sm"
                      className={btnOutlineCls}
                      onClick={async () => {
                        setBankingOpen(true)
                        await loadBanking()
                      }}
                    >
                      <Edit className="w-4 h-4 mr-2" />
                      Editar
                    </Button>
                  </div>

                  <div className="px-6 pb-6">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                      <div className="border border-slate-700/60 rounded-lg p-4 space-y-2 bg-slate-900/40">
                        <div className="flex items-center gap-2 text-slate-400">
                          <Landmark className="w-4 h-4" />
                          <span>Banco</span>
                        </div>
                        <p className="font-medium text-slate-100">
                          {employee.bank_name ?? "No registrado"}
                        </p>
                      </div>

                      <div className="border border-slate-700/60 rounded-lg p-4 space-y-2 bg-slate-900/40">
                        <div className="flex items-center gap-2 text-slate-400">
                          <CreditCard className="w-4 h-4" />
                          <span>Número de Cuenta</span>
                        </div>
                        <p className="font-medium text-slate-100 break-all">
                          {employee.account_number ?? "No registrado"}
                        </p>
                      </div>

                      <div className="border border-slate-700/60 rounded-lg p-4 space-y-2 bg-slate-900/40">
                        <div className="flex items-center gap-2 text-slate-400">
                          <Wallet className="w-4 h-4" />
                          <span>Clave Interbancaria</span>
                        </div>
                        <p className="font-medium text-slate-100 break-all">
                          {employee.interbank_clabe ?? "No registrado"}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="documents">
                <div
                  className="rounded-xl border border-slate-700/60"
                  style={{ background: "linear-gradient(145deg, #1e293b 0%, #172030 60%, #1a2535 100%)" }}
                >
                  <div className="flex flex-row items-center justify-between p-6 pb-4">
                    <h3 className="text-lg font-semibold text-slate-100">Documentos del empleado</h3>

                    <Dialog
                      open={docsDialogOpen}
                      onOpenChange={setDocsDialogOpen}
                    >
                      <DialogTrigger asChild>
                        <Button className="cursor-pointer bg-[#0174bd] hover:bg-[#0174bd]/85 text-white border-0 transition-all duration-150">
                          <Edit className="w-4 h-4 mr-2" />
                          Editar
                        </Button>
                      </DialogTrigger>

                      <DialogContent className="lg:!w-[calc(100vw-4rem)] lg:!max-w-6xl w-[calc(100vw-1.5rem)] sm:w-[calc(100vw-2rem)] max-w-6xl p-0 overflow-hidden bg-slate-800 border-slate-700 text-slate-100">
                        <div className="flex flex-col max-h-[85vh]">
                          <div className="sticky top-0 z-10 bg-slate-800 px-6 pt-6 pb-4 border-b border-slate-700">
                            <DialogHeader>
                              <DialogTitle className="text-slate-100">Editar documentos</DialogTitle>
                              <DialogDescription className="text-slate-400">
                                Sube, reemplaza o elimina documentos del
                                empleado. Los cambios se guardan en Storage y en
                                la DB.
                              </DialogDescription>
                            </DialogHeader>
                          </div>

                          <div className="px-6 py-5 overflow-y-auto">
                            <div className="space-y-6">
                              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                {REQUIRED_DOCS.map((docType) => {
                                  const existing = docsMap.get(docType)
                                  return (
                                    <div
                                      key={docType}
                                      className="border border-slate-700/60 rounded-lg p-4 space-y-3 bg-slate-900/40"
                                    >
                                      <div className="flex items-start justify-between gap-3">
                                        <div className="space-y-1">
                                          <p className="text-sm font-medium text-slate-200">
                                            {DOC_LABELS[docType]}
                                          </p>
                                          <p className="text-xs text-slate-400">
                                            {existing ? (
                                              <>
                                                Subido:{" "}
                                                <span className="font-medium text-slate-300">
                                                  {existing.file_name ?? "Archivo"}
                                                </span>
                                              </>
                                            ) : (
                                              "No subido"
                                            )}
                                          </p>
                                        </div>

                                        {existing ? (
                                          /* Si el documento caduca, la pill
                                             dice su estado en vez de un
                                             "Listo" que podría estar vencido. */
                                          existing.expires_on ? (
                                            <Badge
                                              className={`text-[11px] font-medium ${
                                                estadoVigencia(existing.expires_on).clase
                                              }`}
                                              title={`Vence el ${formatVencimiento(existing.expires_on)}`}
                                            >
                                              {estadoVigencia(existing.expires_on).etiqueta}
                                            </Badge>
                                          ) : (
                                            <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                                              Listo
                                            </Badge>
                                          )
                                        ) : (
                                          <Badge className="bg-slate-500/15 text-slate-400 border border-slate-500/25">
                                            Pendiente
                                          </Badge>
                                        )}
                                      </div>

                                      <div className="space-y-2">
                                        <Label className={labelCls}>Seleccionar archivo</Label>
                                        <div className={fileWrapCls}>
                                          <Input
                                            type="file"
                                            accept=".pdf,image/*"
                                            className={fileInputCls}
                                            onChange={(e) => {
                                              const file = e.target.files?.[0] ?? null
                                              handleChangeDocFile(docType, file)
                                            }}
                                          />
                                        </div>
                                        {docFiles[docType] ? (
                                          <p className="text-xs text-slate-300 truncate">
                                            Nuevo: {docFiles[docType]?.name}
                                          </p>
                                        ) : (
                                          <p className="text-xs text-slate-500">
                                            Sin cambios
                                          </p>
                                        )}
                                      </div>


                                      <div className="flex items-center justify-end gap-2">
                                        <Button
                                          type="button"
                                          variant="destructive"
                                          className="cursor-pointer"
                                          disabled={!existing || docsSaving}
                                          onClick={async () => {
                                            const ok = confirm(
                                              `¿Eliminar "${DOC_LABELS[docType]}"?`,
                                            )
                                            if (!ok) return
                                            try {
                                              setDocsSaving(true)
                                              await deleteDoc(docType)
                                              await fetchDocuments()
                                            } catch (err: any) {
                                              console.error(err)
                                              alert(
                                                err?.message ||
                                                  "No se pudo eliminar el documento.",
                                              )
                                            } finally {
                                              setDocsSaving(false)
                                            }
                                          }}
                                        >
                                          <Trash2 className="w-4 h-4 mr-2" />
                                          Eliminar
                                        </Button>
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>

                              <div className="border border-slate-700/60 rounded-lg p-4 space-y-3 bg-slate-900/40">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="space-y-1">
                                    <p className="text-sm font-medium text-slate-200">
                                      Foto de perfil
                                    </p>
                                    <p className="text-xs text-slate-400">
                                      {profilePhotoUrl ? "Subida" : "No subida"}
                                    </p>
                                  </div>

                                  {profilePhotoUrl ? (
                                    <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                                      Listo
                                    </Badge>
                                  ) : (
                                    <Badge className="bg-slate-500/15 text-slate-400 border border-slate-500/25">
                                      Pendiente
                                    </Badge>
                                  )}
                                </div>

                                <div className="space-y-2">
                                  <Label className={labelCls}>Seleccionar imagen</Label>
                                  <div className={fileWrapCls}>
                                    <Input
                                      type="file"
                                      accept="image/*"
                                      className={fileInputCls}
                                      onChange={(e) => {
                                        const file = e.target.files?.[0] ?? null
                                        handleChangeDocFile("profile_photo", file)
                                      }}
                                    />
                                  </div>
                                  {docFiles.profile_photo ? (
                                    <p className="text-xs text-slate-300 truncate">
                                      Nuevo: {docFiles.profile_photo.name}
                                    </p>
                                  ) : (
                                    <p className="text-xs text-slate-500">
                                      Sin cambios
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center justify-end">
                                  <Button
                                    type="button"
                                    variant="destructive"
                                    className="cursor-pointer"
                                    disabled={!profilePhotoUrl || docsSaving}
                                    onClick={async () => {
                                      const ok = confirm(
                                        "¿Eliminar la foto de perfil?",
                                      )
                                      if (!ok) return
                                      try {
                                        setDocsSaving(true)
                                        await deleteDoc("profile_photo")
                                        await fetchDocuments()
                                      } catch (err: any) {
                                        console.error(err)
                                        alert(
                                          err?.message ||
                                            "No se pudo eliminar la foto.",
                                        )
                                      } finally {
                                        setDocsSaving(false)
                                      }
                                    }}
                                  >
                                    <Trash2 className="w-4 h-4 mr-2" />
                                    Eliminar foto
                                  </Button>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="sticky bottom-0 z-10 bg-slate-800 px-6 py-4 border-t border-slate-700">
                            <DialogFooter className="gap-2 sm:gap-3">
                              <Button
                                type="button"
                                variant="outline"
                                className={btnOutlineCls}
                                onClick={() => setDocsDialogOpen(false)}
                                disabled={docsSaving}
                              >
                                Cancelar
                              </Button>
                              <Button
                                type="button"
                                className="cursor-pointer bg-[#0174bd] hover:bg-[#0174bd]/90 text-white"
                                onClick={handleSaveDocuments}
                                disabled={docsSaving}
                              >
                                {docsSaving ? "Guardando..." : "Guardar documentos"}
                              </Button>
                            </DialogFooter>
                          </div>
                        </div>
                      </DialogContent>
                    </Dialog>
                  </div>

                  <div className="px-6 pb-6">
                    {docsLoading ? (
                      <p className="text-sm text-slate-400">
                        Cargando documentos...
                      </p>
                    ) : docsError ? (
                      <p className="text-sm text-red-400">{docsError}</p>
                    ) : (
                      <div className="space-y-3">
                        {REQUIRED_DOCS.map((docType) => {
                          const doc = docsMap.get(docType)
                          const signedUrl = docSignedUrls[docType]
                          const isReady = !!doc
                          const isPdf = normalizeMimeIsPdf(doc?.mime_type ?? null)

                          return (
                            <div
                              key={docType}
                              className="flex items-center justify-between p-4 border border-slate-700/60 rounded-lg bg-slate-900/30 hover:bg-slate-700/20 transition-colors"
                            >
                              <div className="flex items-start gap-3 flex-1">
                                <FileText className="w-5 h-5 text-slate-400 mt-0.5" />
                                <div className="flex-1">
                                  <div className="flex items-center gap-2">
                                    <h4 className="font-medium text-slate-200">
                                      {DOC_LABELS[docType]}
                                    </h4>
                                    {isReady ? (
                                      <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                                        Subido
                                      </Badge>
                                    ) : (
                                      <Badge className="bg-slate-500/15 text-slate-400 border border-slate-500/25">
                                        Pendiente
                                      </Badge>
                                    )}
                                  </div>

                                  <p className="text-xs text-slate-500 mt-1">
                                    {doc ? (
                                      <>
                                        Archivo:{" "}
                                        <span className="font-medium text-slate-400">
                                          {doc.file_name ?? "Archivo"}
                                        </span>
                                        {doc.file_size ? (
                                          <span className="ml-2">
                                            • {Math.round(doc.file_size / 1024)} KB
                                          </span>
                                        ) : null}
                                      </>
                                    ) : (
                                      "Aún no se ha subido este documento."
                                    )}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                {/* Sólo la constancia fiscal caduca. */}
                                {docType === "tax_certificate" && doc && (
                                  <BotonVigencia
                                    clave="tax_certificate"
                                    expiresOn={doc.expires_on ?? null}
                                    onGuardar={(nueva) =>
                                      guardarVigenciaDoc("tax_certificate", nueva)
                                    }
                                  />
                                )}

                                <Button
                                  type="button"
                                  variant="outline"
                                  className={`cursor-pointer ${btnOutlineCls}`}
                                  disabled={!isReady || !signedUrl}
                                  onClick={() => {
                                    if (!signedUrl) return
                                    setFileViewer({ url: signedUrl, name: doc?.file_name || "documento", isPdf })
                                  }}
                                >
                                  <Eye className="w-4 h-4 mr-2" />
                                  Abrir
                                </Button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="dc3">
                <div className="grid grid-cols-1 gap-6">
                  <div
                    className="rounded-xl border border-slate-700/60"
                    style={{ background: "linear-gradient(145deg, #1e293b 0%, #172030 60%, #1a2535 100%)" }}
                  >
                    <div className="flex flex-row items-center justify-between p-6 pb-4">
                      <div className="flex items-center gap-2">
                        <FolderOpen className="w-5 h-5 text-slate-400" />
                        <h3 className="text-lg font-semibold text-slate-100">Carpeta DC3</h3>
                      </div>

                      <Dialog
                        open={dc3DialogOpen}
                        onOpenChange={(abierto: boolean) => {
                          // Al abrir se precarga la sugerencia (1 año); el
                          // usuario la cambia o la borra si no aplica.
                          if (abierto) setDc3Expira(vencimientoSugerido("dc3"))
                          setDc3DialogOpen(abierto)
                        }}
                      >
                        <DialogTrigger asChild>
                          <Button variant="outline" className={`cursor-pointer ${btnOutlineCls}`}>
                            <Plus className="w-4 h-4 mr-2" />
                            Agregar archivos
                          </Button>
                        </DialogTrigger>

                        <DialogContent className="max-w-2xl bg-slate-800 border-slate-700 text-slate-100">
                          <DialogHeader>
                            <DialogTitle className="text-slate-100">
                              Agregar documentos a Carpeta DC3
                            </DialogTitle>
                            <DialogDescription className="text-slate-400">
                              Sube permisos, licencias u otros documentos adicionales del empleado.
                            </DialogDescription>
                          </DialogHeader>

                          <div className="space-y-4 py-2">
                            <div className="space-y-2">
                              <Label className={labelCls}>Seleccionar archivos</Label>
                              <div className={fileWrapCls}>
                                <Input
                                  type="file"
                                  multiple
                                  accept=".pdf,image/*"
                                  className={fileInputCls}
                                  onChange={(e) =>
                                    handleChangeWorkFiles("dc3", e.target.files)
                                  }
                                />
                              </div>
                            </div>

                            <CampoVigencia
                              clave="dc3"
                              valor={dc3Expira}
                              onChange={setDc3Expira}
                              idInput="dc3-expira"
                            />

                            {dc3Files.length > 0 ? (
                              <div className="space-y-2">
                                <p className="text-sm font-medium text-slate-300">
                                  Archivos seleccionados
                                </p>
                                <div className="space-y-2 max-h-48 overflow-y-auto border border-slate-700 rounded-md p-3 bg-slate-900/40">
                                  {dc3Files.map((file, index) => (
                                    <div
                                      key={`${file.name}-${index}`}
                                      className="flex items-center justify-between text-sm text-slate-300"
                                    >
                                      <span className="truncate">{file.name}</span>
                                      <span className="text-xs text-slate-500 ml-3">
                                        {Math.round(file.size / 1024)} KB
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <p className="text-sm text-slate-400">
                                No hay archivos seleccionados.
                              </p>
                            )}
                          </div>

                          <DialogFooter>
                            <Button
                              type="button"
                              variant="outline"
                              className={`cursor-pointer ${btnOutlineCls}`}
                              onClick={() => setDc3DialogOpen(false)}
                              disabled={dc3Saving}
                            >
                              Cancelar
                            </Button>
                            <Button
                              type="button"
                              className="cursor-pointer bg-[#0174bd] hover:bg-[#0174bd]/90 text-white"
                              onClick={() => handleSaveWorkDocuments("dc3")}
                              disabled={dc3Saving}
                            >
                              {dc3Saving ? "Guardando..." : "Guardar archivos"}
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </div>

                    <div className="px-6 pb-6">
                      {dc3Loading ? (
                        <p className="text-sm text-slate-400">
                          Cargando carpeta DC3...
                        </p>
                      ) : dc3Error ? (
                        <p className="text-sm text-red-400">{dc3Error}</p>
                      ) : dc3Documents.length === 0 ? (
                        <p className="text-sm text-slate-400">
                          Esta carpeta aún no tiene documentos cargados.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {dc3Documents.map((doc) => {
                            const signedUrl = dc3SignedUrls[doc.id]
                            const isPdf = normalizeMimeIsPdf(doc.mime_type)

                            return (
                              <div
                                key={doc.id}
                                className="flex items-center justify-between p-4 border border-slate-700/60 rounded-lg bg-slate-900/30 hover:bg-slate-700/20 transition-colors"
                              >
                                <div className="flex items-start gap-3 flex-1">
                                  <FileText className="w-5 h-5 text-slate-400 mt-0.5" />
                                  <div className="flex-1">
                                    <h4 className="font-medium text-slate-200">
                                      {doc.file_name ?? "Archivo sin nombre"}
                                    </h4>

                                    <p className="text-xs text-slate-500 mt-1">
                                      {doc.file_size ? (
                                        <span>
                                          {Math.round(doc.file_size / 1024)} KB
                                        </span>
                                      ) : (
                                        <span>Tamaño no disponible</span>
                                      )}
                                      {doc.created_at ? (
                                        <span className="ml-2">
                                          • {formatDate(doc.created_at)}
                                        </span>
                                      ) : null}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5">
                                  <BotonVigencia
                                    clave="dc3"
                                    expiresOn={doc.expires_on ?? null}
                                    onGuardar={(nueva) =>
                                      guardarVigenciaWorkDoc("dc3", doc.id, nueva)
                                    }
                                  />

                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="cursor-pointer border-slate-700 text-slate-900 hover:bg-slate-700/60 hover:text-slate-200 transition-all duration-150"
                                    disabled={!signedUrl}
                                    onClick={() => {
                                      if (!signedUrl) return
                                      setFileViewer({ url: signedUrl, name: doc.file_name || "documento-dc3", isPdf })
                                    }}
                                  >
                                    <Eye className="w-4 h-4 mr-1.5" />
                                    {isPdf ? "Ver" : "Abrir"}
                                  </Button>

                                  {/* Eliminar — solo ícono, hover dinámico */}
                                  <button
                                    type="button"
                                    title={`Eliminar ${doc.file_name ?? "archivo"}`}
                                    className="
                                      cursor-pointer
                                      group relative flex items-center justify-center
                                      w-8 h-8 rounded-lg
                                      text-red-400 border border-red-500/40
                                      hover:border-transparent hover:bg-red-500/15 hover:text-red-300
                                      transition-all duration-200
                                      hover:scale-110
                                      active:scale-95
                                      focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40
                                    "
                                    onClick={async () => {
                                      const ok = confirm(`¿Eliminar "${doc.file_name ?? "este archivo"}"?`)
                                      if (!ok) return
                                      try {
                                        await deleteWorkDocumentByFolder("dc3", doc.id)
                                      } catch (e: any) {
                                        console.error(e)
                                        alert(e?.message || "No se pudo eliminar el archivo.")
                                      }
                                    }}
                                  >
                                    <Trash2 className="w-4 h-4 transition-all duration-200 group-hover:rotate-[-8deg] group-active:drop-shadow-[0_0_12px_rgba(239,68,68,1)] group-active:scale-110" />
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    className="rounded-xl border border-slate-700/60"
                    style={{ background: "linear-gradient(145deg, #1e293b 0%, #172030 60%, #1a2535 100%)" }}
                  >
                    <div className="flex flex-row items-center justify-between p-6 pb-4">
                      <div className="flex items-center gap-2">
                        <FolderOpen className="w-5 h-5 text-slate-400" />
                        <h3 className="text-lg font-semibold text-slate-100">Carpeta de Reportes Médicos</h3>
                      </div>

                      <Dialog
                        open={medicalDialogOpen}
                        onOpenChange={(abierto: boolean) => {
                          if (abierto)
                            setMedicalExpira(vencimientoSugerido("medical_reports"))
                          setMedicalDialogOpen(abierto)
                        }}
                      >
                        <DialogTrigger asChild>
                          <Button variant="outline" className={`cursor-pointer ${btnOutlineCls}`}>
                            <Plus className="w-4 h-4 mr-2" />
                            Agregar archivos
                          </Button>
                        </DialogTrigger>

                        <DialogContent className="max-w-2xl bg-slate-800 border-slate-700 text-slate-100">
                          <DialogHeader>
                            <DialogTitle className="text-slate-100">
                              Agregar documentos a Carpeta de Reportes Médicos
                            </DialogTitle>
                            <DialogDescription className="text-slate-400">
                              Sube incapacidades, estudios, reportes u otros documentos médicos del empleado.
                            </DialogDescription>
                          </DialogHeader>

                          <div className="space-y-4 py-2">
                            <div className="space-y-2">
                              <Label className={labelCls}>Seleccionar archivos</Label>
                              <div className={fileWrapCls}>
                                <Input
                                  type="file"
                                  multiple
                                  accept=".pdf,image/*"
                                  className={fileInputCls}
                                  onChange={(e) =>
                                    handleChangeWorkFiles("medical_reports", e.target.files)
                                  }
                                />
                              </div>
                            </div>

                            <CampoVigencia
                              clave="medical_reports"
                              valor={medicalExpira}
                              onChange={setMedicalExpira}
                              idInput="medical-expira"
                            />

                            {medicalFiles.length > 0 ? (
                              <div className="space-y-2">
                                <p className="text-sm font-medium text-slate-300">
                                  Archivos seleccionados
                                </p>
                                <div className="space-y-2 max-h-48 overflow-y-auto border border-slate-700 rounded-md p-3 bg-slate-900/40">
                                  {medicalFiles.map((file, index) => (
                                    <div
                                      key={`${file.name}-${index}`}
                                      className="flex items-center justify-between text-sm text-slate-300"
                                    >
                                      <span className="truncate">{file.name}</span>
                                      <span className="text-xs text-slate-500 ml-3">
                                        {Math.round(file.size / 1024)} KB
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <p className="text-sm text-slate-400">
                                No hay archivos seleccionados.
                              </p>
                            )}
                          </div>

                          <DialogFooter>
                            <Button
                              type="button"
                              variant="outline"
                              className={`cursor-pointer ${btnOutlineCls}`}
                              onClick={() => setMedicalDialogOpen(false)}
                              disabled={medicalSaving}
                            >
                              Cancelar
                            </Button>
                            <Button
                              type="button"
                              className="cursor-pointer bg-[#0174bd] hover:bg-[#0174bd]/90 text-white"
                              onClick={() => handleSaveWorkDocuments("medical_reports")}
                              disabled={medicalSaving}
                            >
                              {medicalSaving ? "Guardando..." : "Guardar archivos"}
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </div>

                    <div className="px-6 pb-6">
                      {medicalLoading ? (
                        <p className="text-sm text-slate-400">
                          Cargando carpeta de reportes médicos...
                        </p>
                      ) : medicalError ? (
                        <p className="text-sm text-red-400">{medicalError}</p>
                      ) : medicalDocuments.length === 0 ? (
                        <p className="text-sm text-slate-400">
                          Esta carpeta aún no tiene documentos cargados.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {medicalDocuments.map((doc) => {
                            const signedUrl = medicalSignedUrls[doc.id]
                            const isPdf = normalizeMimeIsPdf(doc.mime_type)

                            return (
                              <div
                                key={doc.id}
                                className="flex items-center justify-between p-4 border border-slate-700/60 rounded-lg bg-slate-900/30 hover:bg-slate-700/20 transition-colors"
                              >
                                <div className="flex items-start gap-3 flex-1">
                                  <FileText className="w-5 h-5 text-slate-400 mt-0.5" />
                                  <div className="flex-1">
                                    <h4 className="font-medium text-slate-200">
                                      {doc.file_name ?? "Archivo sin nombre"}
                                    </h4>

                                    <p className="text-xs text-slate-500 mt-1">
                                      {doc.file_size ? (
                                        <span>
                                          {Math.round(doc.file_size / 1024)} KB
                                        </span>
                                      ) : (
                                        <span>Tamaño no disponible</span>
                                      )}
                                      {doc.created_at ? (
                                        <span className="ml-2">
                                          • {formatDate(doc.created_at)}
                                        </span>
                                      ) : null}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5">
                                  <BotonVigencia
                                    clave="medical_reports"
                                    expiresOn={doc.expires_on ?? null}
                                    onGuardar={(nueva) =>
                                      guardarVigenciaWorkDoc("medical_reports", doc.id, nueva)
                                    }
                                  />

                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="cursor-pointer border-slate-700 text-slate-900 hover:bg-slate-700/60 hover:text-slate-200 transition-all duration-150"
                                    disabled={!signedUrl}
                                    onClick={() => {
                                      if (!signedUrl) return
                                      setFileViewer({ url: signedUrl, name: doc.file_name || "documento-reporte-medico", isPdf })
                                    }}
                                  >
                                    <Eye className="w-4 h-4 mr-1.5" />
                                    {isPdf ? "Ver" : "Abrir"}
                                  </Button>

                                  {/* Eliminar — solo ícono, hover dinámico */}
                                  <button
                                    type="button"
                                    title={`Eliminar ${doc.file_name ?? "archivo"}`}
                                    className="
                                      cursor-pointer
                                      group relative flex items-center justify-center
                                      w-8 h-8 rounded-lg
                                      text-red-400 border border-red-500/40
                                      hover:border-transparent hover:bg-red-500/15 hover:text-red-300
                                      transition-all duration-200
                                      hover:scale-110
                                      active:scale-95
                                      focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40
                                    "
                                    onClick={async () => {
                                      const ok = confirm(`¿Eliminar "${doc.file_name ?? "este archivo"}"?`)
                                      if (!ok) return
                                      try {
                                        await deleteWorkDocumentByFolder("medical_reports", doc.id)
                                      } catch (e: any) {
                                        console.error(e)
                                        alert(e?.message || "No se pudo eliminar el archivo.")
                                      }
                                    }}
                                  >
                                    <Trash2 className="w-4 h-4 transition-all duration-200 group-hover:rotate-[-8deg] group-active:drop-shadow-[0_0_12px_rgba(239,68,68,1)] group-active:scale-110" />
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="projects">
                <div
                  className="rounded-xl border border-slate-700/60"
                  style={{ background: "linear-gradient(145deg, #1e293b 0%, #172030 60%, #1a2535 100%)" }}
                >
                  <div className="p-6 pb-4">
                    <h3 className="text-lg font-semibold text-slate-100">Obras asignadas</h3>
                  </div>
                  <div className="px-6 pb-6">
                    {projects.length === 0 ? (
                      <p className="text-sm text-slate-400">
                        Este empleado no tiene obras activas asignadas.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {projects.map((project) => (
                          <div
                            key={project.obraId}
                            className="flex items-center justify-between p-4 border border-slate-700/60 rounded-lg bg-slate-900/30 hover:border-[#0174bd]/40 transition-colors"
                          >
                            <div className="flex items-start gap-3 flex-1">
                              <Building2 className="w-5 h-5 text-[#4da8e8] mt-1" />
                              <div className="flex-1">
                                <div className="flex items-center gap-2">
                                  <h4 className="font-medium text-slate-200">
                                    {project.name}
                                  </h4>
                                  {project.status && (
                                    <Badge
                                      className={getObraStatusColor(
                                        project.status,
                                      )}
                                    >
                                      {formatObraStatus(project.status)}
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-xs text-slate-500 mt-1">
                                  ID: {project.obraId}
                                </p>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* ── Historial ──
                        Las obras completadas no desaparecen del perfil: son
                        la trayectoria del trabajador. Se quedan aunque ya no
                        esté en la empresa. */}
                    {historial.length > 0 && (
                      <div className="mt-8">
                        <div className="flex items-center gap-2 mb-3">
                          <History className="w-4 h-4 text-slate-500" />
                          <h4 className="text-sm font-semibold text-slate-300">
                            Obras completadas
                          </h4>
                          <span className="text-xs text-slate-500">
                            ({historial.length})
                          </span>
                        </div>
                        <div className="space-y-2">
                          {historial.map((obra) => (
                            <div
                              key={`hist-${obra.obraId}`}
                              className="flex items-center justify-between gap-3 px-4 py-3 border border-slate-700/40 rounded-lg bg-slate-900/20"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-slate-300 truncate">
                                    {obra.name}
                                  </p>
                                  {obra.desde && (
                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                      {formatDate(obra.desde)}
                                      {obra.hasta ? ` – ${formatDate(obra.hasta)}` : ""}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <Badge className="shrink-0 bg-green-500/10 text-green-400 border border-green-500/25 text-[10px]">
                                Completada
                              </Badge>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </div>

        {/* ── File Viewer Modal ── */}
        {fileViewer && (
          <div
            className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setFileViewer(null)}
          >
            <div
              className="relative flex flex-col w-full max-w-4xl rounded-2xl overflow-hidden border border-slate-700 shadow-2xl"
              style={{ background: "linear-gradient(145deg, #1e293b 0%, #172030 60%, #1a2535 100%)", maxHeight: "90vh" }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-700/60 shrink-0">
                <p className="text-sm font-medium text-slate-200 truncate max-w-[70%]">{fileViewer.name}</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    title="Descargar"
                    className="cursor-pointer flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 border border-slate-600 hover:bg-[#0174bd]/20 hover:border-[#0174bd]/60 hover:text-[#4da8e8] transition-all duration-150"
                    onClick={async () => {
                      try {
                        await forceDownloadFile(fileViewer.url, fileViewer.name)
                      } catch (e: any) {
                        alert(e?.message || "No se pudo descargar el archivo.")
                      }
                    }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Descargar
                  </button>
                  <button
                    type="button"
                    title="Cerrar"
                    className="cursor-pointer flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 border border-slate-600 hover:bg-slate-700 hover:text-slate-200 transition-all duration-150"
                    onClick={() => setFileViewer(null)}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Content */}
              <div className="flex-1 overflow-auto min-h-0 bg-slate-950/40">
                {fileViewer.isPdf ? (
                  <iframe
                    src={fileViewer.url}
                    className="w-full h-full min-h-[70vh]"
                    title={fileViewer.name}
                  />
                ) : (
                  <div className="flex items-center justify-center p-6 min-h-[50vh]">
                    <img
                      src={fileViewer.url}
                      alt={fileViewer.name}
                      className="max-h-[70vh] w-auto max-w-full rounded-xl object-contain shadow-xl"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {imagePreviewOpen && profilePhotoUrl && (
          <div
            className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setImagePreviewOpen(false)}
          >
            <div
              className="relative max-w-3xl w-full flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setImagePreviewOpen(false)}
                className="absolute -top-3 right-3 z-10 rounded-full bg-slate-800 shadow-md p-2 text-slate-300 hover:bg-slate-700 hover:text-slate-100 transition cursor-pointer border border-slate-600"
                aria-label="Cerrar vista previa"
              >
                <X className="w-5 h-5 hover:w-6 hover:h-6 transition-all" />
              </button>

              <img
                src={profilePhotoUrl}
                alt={`Foto ampliada de ${employee.name}`}
                className="max-h-[85vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl bg-slate-900"
              />
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
    </RoleGuard>
  )
}
