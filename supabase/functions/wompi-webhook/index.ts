// Edge Function: webhook de Wompi para activar/extender suscripciones.
//
// - Verifica la firma SHA-256 del evento (rechaza 401 si es inválida).
// - Rechaza eventos fuera de una ventana de tiempo (anti-replay).
// - Deduplica por transaction.id / event_id en billing_transactions (idempotente).
// - Si transaction.status == 'APPROVED', activa la suscripción vía RPC.
//
// Secretos requeridos:
//   WOMPI_EVENTS_SECRET
// Variables disponibles por defecto:
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const EVENTS_SECRET = Deno.env.get("WOMPI_EVENTS_SECRET") ?? "";
const TOLERANCE_SECONDS = 300;

type WompiEvent = {
  event?: string;
  data?: { transaction?: Record<string, unknown> };
  timestamp?: number;
  signature?: { checksum?: string; properties?: string[] };
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function resolvePath(obj: unknown, path: string): string {
  let current: unknown = obj;
  for (const part of path.split(".")) {
    if (current && typeof current === "object" && part in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return "";
    }
  }
  return current == null ? "" : String(current);
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Método no permitido." }, 405);
  if (!EVENTS_SECRET || !SUPABASE_URL || !SERVICE_ROLE_KEY) {
    console.error("wompi-webhook: configuración incompleta");
    return json({ error: "Configuración incompleta." }, 500);
  }

  let body: WompiEvent;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Cuerpo inválido." }, 400);
  }

  // 1. Verificación de firma.
  const signature = body.signature;
  const properties = Array.isArray(signature?.properties) ? signature.properties : [];
  const checksum = request.headers.get("x-event-checksum") ?? signature?.checksum ?? "";
  if (properties.length === 0 || !checksum) {
    return json({ error: "Firma no válida." }, 401);
  }
  const values = properties.map((p) => resolvePath(body.data, p)).join("");
  const expected = await sha256Hex(`${values}${body.timestamp ?? ""}${EVENTS_SECRET}`);
  if (!constantTimeEqual(expected, checksum)) {
    return json({ error: "Firma no válida." }, 401);
  }

  // 2. Ventana de tiempo (anti-replay).
  const ts = Number(body.timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > TOLERANCE_SECONDS) {
    return json({ error: "Evento fuera de la ventana de tiempo." }, 401);
  }

  // 3. Solo procesamos transaction.updated.
  if (body.event !== "transaction.updated") {
    return json({ ok: true, skipped: body.event });
  }

  const tx = body.data?.transaction;
  if (!tx || typeof tx.id !== "string") {
    return json({ error: "Transacción faltante." }, 400);
  }

  // 4. La reference debe ser "sub:<company_id>:<plan_code>".
  const reference = String(tx.reference ?? "");
  const match = reference.match(/^sub:([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}):([a-z0-9_]+)$/i);
  if (!match) {
    return json({ error: "Referencia no reconocida." }, 400);
  }
  const companyId = match[1];
  const planCode = match[2].toLowerCase();
  const eventId = `${body.event}:${tx.id}:${body.timestamp}`;
  const amount = Number(tx.amount_in_cents ?? 0) / 100;

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  if (tx.status === "APPROVED") {
    const { data: result, error } = await admin.rpc("wompi_activate_subscription", {
      p_company_id: companyId,
      p_plan_code: planCode,
      p_provider_transaction_id: tx.id,
      p_event_id: eventId,
      p_amount: amount,
    });
    if (error) {
      console.error("wompi-webhook: activación falló", error.message);
      return json({ error: error.message }, 500);
    }
    return json({ ok: true, result });
  }

  // Otros estados (PENDING, DECLINED, etc.): registrar para conciliación, sin activar.
  const { error: recordError } = await admin.from("billing_transactions").insert(
    {
      company_id: companyId,
      provider: "wompi",
      provider_transaction_id: tx.id,
      event_id: eventId,
      status: String(tx.status),
      amount,
      currency: "COP",
      plan_code: planCode,
    },
    { onConflict: "provider_transaction_id", ignoreDuplicates: true },
  );
  if (recordError) {
    console.error("wompi-webhook: no se pudo registrar la transacción", recordError.message);
    return json({ error: recordError.message }, 500);
  }
  return json({ ok: true, recorded: String(tx.status) });
});
