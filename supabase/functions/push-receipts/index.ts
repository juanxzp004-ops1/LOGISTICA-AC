// Edge Function: revisa los recibos de Expo Push de los tickets guardados por
// push-notify y elimina de public.push_tokens los tokens que Expo marca como
// DeviceNotRegistered / InvalidCredentials.
//
// La invoca pg_cron cada 10 minutos a través de pg_net (ver migración
// 202612150003_push_ticket_cleanup.sql), con el header x-push-secret.
//
// Secretos/entorno:
//   PUSH_WEBHOOK_SECRET (obligatorio)
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (por defecto en Edge Functions)

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const WEBHOOK_SECRET = Deno.env.get("PUSH_WEBHOOK_SECRET") ?? "";

const INVALID_TOKEN_ERRORS = new Set(["DeviceNotRegistered", "InvalidCredentials"]);
const MIN_AGE_MS = 60_000; // dar tiempo a que Expo publique los recibos
const MISSING_RECEIPT_TIMEOUT_MS = 24 * 60 * 60 * 1000;
const TICKET_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

type TicketRow = {
  expo_ticket_id: string;
  expo_push_token: string;
  user_id: string | null;
  created_at: string;
};
type Receipt = {
  status?: string;
  message?: string;
  details?: { error?: string } & Record<string, unknown>;
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function rest(
  path: string,
  init: { method?: string; body?: unknown; prefer?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    apikey: SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    Accept: "application/json",
  };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.prefer) headers.Prefer = init.prefer;
  return await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") {
    return json({ error: "Método no permitido." }, 405);
  }

  const provided = request.headers.get("x-push-secret") ?? "";
  if (!WEBHOOK_SECRET || provided !== WEBHOOK_SECRET) {
    return json({ error: "No autorizado." }, 401);
  }
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return json({ error: "Configuración incompleta." }, 500);
  }

  const now = Date.now();
  const pendingRes = await rest(
    "push_tickets?ticket_status=eq.ok&checked_at=is.null&order=created_at.asc&limit=1000&select=expo_ticket_id,expo_push_token,user_id,created_at",
  );
  if (!pendingRes.ok) {
    return json({ error: "No se pudieron leer los tickets pendientes." }, 500);
  }
  const pending = (await pendingRes.json()) as TicketRow[];
  const eligible = pending.filter((row) => now - new Date(row.created_at).getTime() >= MIN_AGE_MS);
  if (eligible.length === 0) {
    return json({ ok: true, pending: pending.length, eligible: 0, checked: 0, tokensRemoved: 0 });
  }

  const receipts: Record<string, Receipt> = {};
  for (let i = 0; i < eligible.length; i += 1000) {
    const ids = eligible.slice(i, i + 1000).map((row) => row.expo_ticket_id);
    const receiptRes = await fetch("https://exp.host/--/api/v2/push/getReceipts", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ids }),
    });
    if (!receiptRes.ok) {
      const detail = await receiptRes.text().catch(() => "");
      console.error("push-receipts: Expo respondió", receiptRes.status, detail.slice(0, 300));
      return json({ error: `Expo Push respondió ${receiptRes.status}` }, 502);
    }
    const data = (await receiptRes.json().catch(() => null)) as { data?: Record<string, Receipt> } | null;
    if (data?.data && typeof data.data === "object") {
      Object.assign(receipts, data.data);
    }
  }

  let checked = 0;
  let tokensRemoved = 0;
  let receiptOk = 0;
  let receiptErrors = 0;
  let missing = 0;

  for (const row of eligible) {
    const receipt = receipts[row.expo_ticket_id];
    let patch: Record<string, unknown> | null = null;

    if (!receipt) {
      if (now - new Date(row.created_at).getTime() >= MISSING_RECEIPT_TIMEOUT_MS) {
        patch = { checked_at: new Date(now).toISOString(), receipt_status: "missing" };
        missing++;
      }
    } else if (receipt.status === "ok") {
      patch = { checked_at: new Date(now).toISOString(), receipt_status: "ok" };
      receiptOk++;
    } else if (receipt.status === "error") {
      const code = String(receipt.details?.error ?? "");
      patch = {
        checked_at: new Date(now).toISOString(),
        receipt_status: "error",
        receipt_error: code || null,
        receipt_message: receipt.message ?? null,
      };
      receiptErrors++;
      if (INVALID_TOKEN_ERRORS.has(code)) {
        const deletion = await rest(
          `push_tokens?expo_push_token=eq.${encodeURIComponent(row.expo_push_token)}`,
          { method: "DELETE", prefer: "return=minimal" },
        );
        if (deletion.ok) {
          tokensRemoved++;
        } else {
          console.error("push-receipts: no se pudo borrar token inválido", deletion.status);
        }
      }
    } else {
      patch = {
        checked_at: new Date(now).toISOString(),
        receipt_status: "unknown",
        receipt_message: receipt.message ?? null,
      };
    }

    if (!patch) continue;
    const update = await rest(
      `push_tickets?expo_ticket_id=eq.${encodeURIComponent(row.expo_ticket_id)}`,
      { method: "PATCH", body: patch, prefer: "return=minimal" },
    );
    if (update.ok) checked++;
    else console.error("push-receipts: no se pudo actualizar ticket", update.status);
  }

  // Higiene: tickets de más de 30 días.
  const cutoff = new Date(now - TICKET_RETENTION_MS).toISOString();
  const prune = await rest(`push_tickets?created_at=lt.${encodeURIComponent(cutoff)}`, {
    method: "DELETE",
    prefer: "return=minimal",
  });
  if (!prune.ok) console.error("push-receipts: no se pudieron purgar tickets antiguos", prune.status);

  console.log("push-receipts: revisión", {
    pending: pending.length,
    eligible: eligible.length,
    checked,
    receiptOk,
    receiptErrors,
    missing,
    tokensRemoved,
  });
  return json({
    ok: true,
    pending: pending.length,
    eligible: eligible.length,
    checked,
    receiptOk,
    receiptErrors,
    missing,
    tokensRemoved,
  });
});
