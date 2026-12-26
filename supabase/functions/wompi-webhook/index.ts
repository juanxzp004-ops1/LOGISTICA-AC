// Edge Function: webhook de Wompi para activar/extender suscripciones.
//
// - Verifica la firma SHA-256 del evento con sub-chequeos explícitos (sin filtrar secretos).
// - Anti-replay con ventana configurable (±300 s por defecto).
// - Deduplica por transaction.id / event_id (idempotente).
// - Si transaction.status == 'APPROVED', activa la suscripción vía RPC.
//
// Secretos requeridos:
//   WOMPI_EVENTS_SECRET
//   WOMPI_REPLAY_TOLERANCE_SECONDS (opcional; 0 deshabilita, SOLO para pruebas locales)
// Variables disponibles por defecto:
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const EVENTS_SECRET = Deno.env.get("WOMPI_EVENTS_SECRET") ?? "";
const MAX_SKEW_SECONDS = Number(Deno.env.get("WOMPI_REPLAY_TOLERANCE_SECONDS") ?? "300");

type WompiEvent = {
  event?: string;
  data?: Record<string, unknown>;
  timestamp?: unknown;
  signature?: { checksum?: unknown; properties?: unknown };
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function resolvePath(obj: unknown, path: string): unknown {
  let current: unknown = obj;
  for (const part of path.split(".")) {
    if (current && typeof current === "object" && part in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return current;
}

function valueToString(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  const ba = new TextEncoder().encode(a);
  const bb = new TextEncoder().encode(b);
  if (ba.length !== bb.length) return false;
  let result = 0;
  for (let i = 0; i < ba.length; i++) result |= ba[i] ^ bb[i];
  return result === 0;
}

function fail(reason: string, detail?: Record<string, unknown>): Response {
  if (detail) console.error("wompi-webhook:", reason, JSON.stringify(detail));
  else console.error("wompi-webhook:", reason);
  return json({ error: "Firma no válida.", reason }, 401);
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Método no permitido." }, 405);
  if (!EVENTS_SECRET || !SUPABASE_URL || !SERVICE_ROLE_KEY) {
    console.error("wompi-webhook: configuración incompleta");
    return json({ error: "Configuración incompleta." }, 500);
  }

  // Leer el cuerpo crudo una sola vez y parsear JSON de forma segura.
  const rawBody = await request.text();
  let body: WompiEvent;
  try {
    body = JSON.parse(rawBody) as WompiEvent;
  } catch {
    return json({ error: "Cuerpo inválido." }, 400);
  }

  const signature = body.signature;
  const headerChecksum = request.headers.get("x-event-checksum");
  const receivedChecksum = (headerChecksum ?? (typeof signature?.checksum === "string" ? signature.checksum : ""))
    .trim()
    .toLowerCase();
  const timestampRaw = body.timestamp;

  // 1) Firma o timestamp ausentes.
  if (!signature || !receivedChecksum || timestampRaw == null) {
    return fail("missing_signature_or_timestamp");
  }

  // 2) Timestamp no numérico.
  const timestamp = Number(timestampRaw);
  if (!Number.isFinite(timestamp)) {
    return fail("invalid_timestamp_format", { timestamp: String(timestampRaw) });
  }

  // 3) Ventana anti-replay.
  const serverNow = Math.floor(Date.now() / 1000);
  const diffSeconds = Math.abs(serverNow - timestamp);
  if (MAX_SKEW_SECONDS > 0 && diffSeconds > MAX_SKEW_SECONDS) {
    return fail("replay_window_exceeded", { timestamp, serverNow, diffSeconds, maxSkewSeconds: MAX_SKEW_SECONDS });
  }

  // 4) Lista de propiedades ausente.
  const properties = Array.isArray(signature.properties)
    ? signature.properties.filter((p): p is string => typeof p === "string")
    : [];
  if (properties.length === 0) {
    return fail("missing_properties_list");
  }

  // Resolver cada ruta en `data` (o en la raíz si el evento ya viene desenvuelto).
  const root = body as Record<string, unknown>;
  const data = body.data && typeof body.data === "object" ? (body.data as Record<string, unknown>) : null;
  const values = properties
    .map((p) => {
      const fromData = data ? resolvePath(data, p) : undefined;
      if (fromData !== undefined) return valueToString(fromData);
      return valueToString(resolvePath(root, p));
    })
    .join("");

  // 5) Checksum: sha256(values + timestamp + secret), hex minúsculas.
  const computed = await sha256Hex(`${values}${String(timestamp)}${EVENTS_SECRET}`);
  if (!timingSafeEqual(computed, receivedChecksum)) {
    return fail("checksum_mismatch", {
      headerNameUsed: headerChecksum ? "x-event-checksum" : "signature.checksum",
      propertiesCount: properties.length,
      computedPrefix: computed.slice(0, 8),
      receivedPrefix: receivedChecksum.slice(0, 8),
    });
  }

  // 6) Solo procesamos transaction.updated.
  if (body.event !== "transaction.updated") {
    return json({ ok: true, skipped: body.event });
  }

  const tx = body.data?.transaction;
  if (!tx || typeof tx.id !== "string") {
    return json({ error: "Transacción faltante." }, 400);
  }

  // La reference debe ser "sub:<company_id>:<plan_code>".
  const reference = String(tx.reference ?? "");
  const match = reference.match(/^sub:([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}):([a-z0-9_]+)$/i);
  if (!match) {
    return json({ error: "Referencia no reconocida." }, 400);
  }
  const companyId = match[1];
  const planCode = match[2].toLowerCase();
  const eventId = `${body.event}:${tx.id}:${timestamp}`;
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
