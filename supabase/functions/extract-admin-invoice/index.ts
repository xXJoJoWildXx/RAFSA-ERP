// ═══════════════════════════════════════════════════════════════════════
// Edge Function: extract-admin-invoice
// ─────────────────────────────────────────────────────────────────────────
// Lee un PDF de PAGO DE ADMINISTRACIÓN (recibo del IMSS/SUA, acuse del SAT,
// comprobante bancario, servicios de la empresa) y devuelve el importe y la
// fecha para prellenar el formulario.
//
// A diferencia de extract-contract-terms, aquí NO hay todavía un renglón en
// la base: el usuario está mirando el documento y aún no lo guarda. Por eso
// la función recibe la ruta del archivo en Storage, no un id.
//
// Lo que se le pide a la IA es deliberadamente poco: el TOTAL que se pagó y
// la fecha. Estos documentos no son CFDI y no traen folio fiscal; el folio
// lo pone el nombre del archivo, que es la convención de la empresa.
//
// El riesgo de estos recibos es que traen VARIOS importes (IMSS, RCV,
// Vivienda, ACV y el total). El prompt insiste en el gran total, porque
// tomar un parcial pasaría inadvertido y se pagaría de menos.
//
// Requiere el secret:  OPENAI_API_KEY
//   supabase secrets set OPENAI_API_KEY=sk-...
//
// Deploy:
//   supabase functions deploy extract-admin-invoice
//
// Invocación desde el front:
//   supabase.functions.invoke("extract-admin-invoice",
//     { body: { bucket, object_path, file_name } })
// ═══════════════════════════════════════════════════════════════════════

import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY") ?? ""
const OPENAI_MODEL = Deno.env.get("OPENAI_CONTRACT_MODEL") ?? "gpt-4o"
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? ""
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""

/** Tope de seguridad. Un recibo escaneado pesado ronda los 10 MB. */
const MAX_BYTES = 20 * 1024 * 1024

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

/**
 * Base64 por bloques.
 *
 * No se usa String.fromCharCode(...bytes): con un PDF de varios MB ese
 * spread mete millones de argumentos en la pila y revienta con
 * "Maximum call stack size exceeded". Los recibos del SUA escaneados pasan
 * de 9 MB, así que no es un caso teórico.
 */
function base64FromBytes(bytes: Uint8Array): string {
  const CHUNK = 0x8000
  let binario = ""
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binario += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binario)
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    total: {
      type: ["number", "null"],
      description:
        "El IMPORTE TOTAL que se pagó, en pesos. Si el documento desglosa varios conceptos (IMSS, RCV, Vivienda, ACV, recargos), este es la SUMA FINAL, no un parcial. null si no se puede leer con certeza.",
    },
    fecha_emision: {
      type: ["string", "null"],
      description:
        "Fecha del documento en formato YYYY-MM-DD. Para un comprobante de pago es la fecha de aplicación o de operación. null si no viene.",
    },
    moneda: {
      type: ["string", "null"],
      description: "Clave de la moneda, normalmente MXN. null si no se indica.",
    },
    concepto: {
      type: ["string", "null"],
      description:
        "Qué se pagó, en pocas palabras: 'Cuotas IMSS periodo 202610', 'Declaración mensual ISR', etc. null si no es claro.",
    },
    folio_documento: {
      type: ["string", "null"],
      description:
        "El número que identifica a ESTE documento, tal cual viene impreso: número de autorización, folio SUA, número de operación o línea de captura. Sólo los caracteres del número, sin la etiqueta. null si el documento no trae ninguno.",
    },
  },
  required: ["total", "fecha_emision", "moneda", "concepto", "folio_documento"],
} as const

const SYSTEM_PROMPT = `Eres un asistente contable que lee comprobantes de pago de una constructora mexicana.

Los documentos pueden ser:
- Comprobantes bancarios de pago SUA/SIPARE al IMSS
- Acuses y declaraciones del SAT
- Recibos de servicios o gastos de administración

TU TAREA: devolver el IMPORTE TOTAL pagado, la fecha y el NÚMERO DEL
DOCUMENTO.

REGLAS:
- El total es la cifra FINAL que salió del banco. Estos recibos desglosan
  conceptos (Importe IMSS, Importe RCV, Importe Vivienda, Importe ACV) y
  luego dan un "Importe Total". SIEMPRE toma el total, nunca un parcial.
- Si ves un renglón llamado "Importe Total", "Total a pagar", "Total MXN" o
  equivalente, ése es el dato.
- No sumes tú los parciales si el documento ya da un total: transcribe el
  total que aparece impreso.
- Devuelve el número sin símbolos ni comas: 183802.15, no "$183,802.15".
- La fecha en formato YYYY-MM-DD. Si el documento trae fecha de operación y
  fecha de aplicación del pago, usa la de APLICACIÓN.
- Si un dato no se puede leer con certeza, devuelve null. Es preferible que
  la persona lo capture a mano a que tú adivines: el monto se va a pagar.

EL NÚMERO DEL DOCUMENTO (folio_documento):
- Es lo que distingue a este comprobante de cualquier otro, y sirve para no
  registrar dos veces el mismo pago. El nombre del archivo NO sirve para eso
  porque se puede cambiar; este número no.
- Según el documento se llama distinto. Busca, en este orden:
    1. "número de autorización"  (recibos SUA-SIPARE de Banamex)
    2. "Folio SUA" o "folio"
    3. "número de operación"     (acuses del SAT)
    4. "línea de captura"
- Transcribe SÓLO el número o la clave, sin la etiqueta y sin el punto final:
  de "con el siguiente número de autorización 396459." devuelve "396459".
- Respeta guiones, letras y mayúsculas tal cual vienen. No lo reformatees.
- Si hay varios, devuelve el PRIMERO de la lista de arriba que encuentres.
- Si el documento no trae ninguno, devuelve null. No inventes uno ni uses el
  registro patronal, el RFC ni el periodo: ésos se repiten entre documentos.`

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405)
  }
  if (!OPENAI_API_KEY) {
    return json({ error: "Falta configurar OPENAI_API_KEY en la función." }, 500)
  }

  const authHeader = req.headers.get("Authorization") ?? ""
  const userClient = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    global: { headers: { Authorization: authHeader } },
  })
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

  let bucket = ""
  let objectPath = ""
  let fileName = "documento.pdf"
  try {
    const body = await req.json()
    bucket = String(body?.bucket ?? "")
    objectPath = String(body?.object_path ?? "")
    fileName = String(body?.file_name ?? "documento.pdf")
  } catch {
    return json({ error: "Body inválido. Se espera { bucket, object_path }." }, 400)
  }
  if (!bucket || !objectPath) {
    return json({ error: "Faltan bucket u object_path." }, 400)
  }

  /* Cada llamada gasta créditos de OpenAI, así que no se deja abierta:
     sólo admin y el personal de administración, que es quien captura
     estos pagos. */
  const { data: userData, error: userErr } = await userClient.auth.getUser()
  if (userErr || !userData?.user) {
    return json({ error: "No autenticado." }, 401)
  }
  const { data: appUser } = await userClient
    .from("app_users")
    .select("role, is_active")
    .eq("id", userData.user.id)
    .single()
  const rol = String(appUser?.role ?? "").toLowerCase()
  if (appUser?.is_active === false || (rol !== "admin" && rol !== "user")) {
    return json({ error: "Tu rol no puede analizar documentos." }, 403)
  }

  try {
    const { data: fileBlob, error: dlErr } = await admin.storage
      .from(bucket)
      .download(objectPath)
    if (dlErr || !fileBlob) {
      throw new Error("No se pudo descargar el PDF del Storage.")
    }
    const buf = new Uint8Array(await fileBlob.arrayBuffer())
    if (buf.length > MAX_BYTES) {
      return json(
        {
          error: `El PDF pesa ${(buf.length / 1024 / 1024).toFixed(1)} MB y el límite para analizarlo es ${MAX_BYTES / 1024 / 1024} MB. Captura el monto a mano.`,
        },
        413,
      )
    }

    const base64 = base64FromBytes(buf)

    const openaiRes = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        input: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: "Extrae el importe total, la fecha y el número del documento (autorización, folio o número de operación) de este comprobante de pago.",
              },
              {
                type: "input_file",
                filename: fileName,
                file_data: `data:application/pdf;base64,${base64}`,
              },
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "admin_invoice",
            strict: true,
            schema: SCHEMA,
          },
        },
      }),
    })

    if (!openaiRes.ok) {
      const errText = await openaiRes.text()
      throw new Error(`OpenAI error ${openaiRes.status}: ${errText.slice(0, 500)}`)
    }

    const data = await openaiRes.json()
    /* La Responses API entrega el JSON como texto dentro de la salida.
       output_text es el atajo; si no viene, se arma desde output[]. */
    const texto: string =
      data?.output_text ??
      (data?.output ?? [])
        .flatMap((o: any) => o?.content ?? [])
        .map((c: any) => c?.text ?? "")
        .join("") ??
      ""

    let extraido: Record<string, unknown>
    try {
      extraido = JSON.parse(texto)
    } catch {
      throw new Error("La IA no devolvió un JSON legible.")
    }

    return json({ ok: true, datos: extraido })
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Error desconocido al analizar el PDF."
    console.error("[extract-admin-invoice]", msg)
    return json({ error: msg }, 500)
  }
})
