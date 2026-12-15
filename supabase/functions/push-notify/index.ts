// Edge Function: recibe el webhook de Supabase cuando se inserta una asignación
// (business_order_assignments), valida el secreto compartido y envía un push
// Expo al domiciliario. Es el endpoint de producción del webhook; el Route
// Handler equivalente de Next (/api/push/notify) sirve cuando el sitio web está
// desplegado y se prefiere apuntar el webhook allí.
//
// Secretos requeridos:
//   PUSH_WEBHOOK_SECRET  (mismo valor configurado en el webhook y en el sitio web)
// Variables disponibles por defecto en Edge Functions:
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const WEBHOOK_SECRET = Deno.env.get("PUSH_WEBHOOK_SECRET") ?? "";

type WebhookPayload = {
  type?: string;
  table?: string;
  schema?: string;
  record?: Record<string, unknown>;
  old_record?: Record<string, unknown> | null;
};

type AssignmentRecord = {
  courier_membership_id?: unknown;
  order_id?: unknown;
  company_id?: unknown;
};

type MembershipRow = { id: string; user_id: string; is_active: boolean };
type ProfileRow = { is_active: boolean };
type OrderRow = {
  id: string;
  company_id: string;
  customer_name: string;
  address: string;
  neighborhood: string | null;
  city: string;
  status: string;
};
type TokenRow = { expo_push_token: string };
type PushTicket = { status: string; id?: string; message?: string; details?: unknown };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function rest(path: string): Promise<Response> {
  return await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      Accept: "application/json",
    },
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
    console.error("push-notify: faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
    return json({ error: "Configuración incompleta." }, 500);
  }

  let payload: WebhookPayload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "Cuerpo inválido." }, 400);
  }

  const record = (payload.record ?? payload) as AssignmentRecord;
  if (payload.type && payload.type !== "INSERT") {
    return json({ ok: true, skipped: "not_insert" });
  }
  if (payload.table && payload.table !== "business_order_assignments") {
    return json({ ok: true, skipped: "other_table" });
  }

  const membershipId = typeof record.courier_membership_id === "string" ? record.courier_membership_id : null;
  const orderId = typeof record.order_id === "string" ? record.order_id : null;
  const companyId = typeof record.company_id === "string" ? record.company_id : null;
  if (!membershipId || !orderId || !companyId) {
    return json({ error: "Registro incompleto." }, 400);
  }

  // 1. Membresía activa del domiciliario en la empresa.
  const membershipRes = await rest(
    `company_memberships?id=eq.${encodeURIComponent(membershipId)}&company_id=eq.${encodeURIComponent(companyId)}&select=id,user_id,is_active`,
  );
  if (!membershipRes.ok) {
    return json({ error: "No se pudo consultar la membresía." }, 500);
  }
  const memberships = (await membershipRes.json()) as MembershipRow[];
  const membership = memberships[0];
  if (!membership?.is_active) {
    return json({ ok: true, skipped: "courier_inactive" });
  }

  // 2. Perfil activo.
  const profileRes = await rest(`profiles?id=eq.${encodeURIComponent(membership.user_id)}&select=is_active`);
  if (!profileRes.ok) {
    return json({ error: "No se pudo consultar el perfil." }, 500);
  }
  const profiles = (await profileRes.json()) as ProfileRow[];
  if (!profiles[0]?.is_active) {
    return json({ ok: true, skipped: "profile_inactive" });
  }

  // 3. Pedido vigente de la misma empresa.
  const orderRes = await rest(
    `business_orders?id=eq.${encodeURIComponent(orderId)}&company_id=eq.${encodeURIComponent(companyId)}&select=id,company_id,customer_name,address,neighborhood,city,status`,
  );
  if (!orderRes.ok) {
    return json({ error: "No se pudo consultar el pedido." }, 500);
  }
  const orders = (await orderRes.json()) as OrderRow[];
  const order = orders[0];
  if (!order) {
    return json({ ok: true, skipped: "order_not_found" });
  }
  if (["delivered", "not_delivered", "cancelled"].includes(order.status)) {
    return json({ ok: true, skipped: "order_closed" });
  }

  // 4. Tokens Expo registrados por el domiciliario.
  const tokensRes = await rest(
    `push_tokens?user_id=eq.${encodeURIComponent(membership.user_id)}&select=expo_push_token`,
  );
  if (!tokensRes.ok) {
    return json({ error: "No se pudieron leer los tokens." }, 500);
  }
  const tokenRows = (await tokensRes.json()) as TokenRow[];
  const targets = tokenRows.map((row) => row.expo_push_token).filter(Boolean);
  if (targets.length === 0) {
    return json({ ok: true, sent: 0, reason: "no_tokens" });
  }

  const description = [
    order.customer_name,
    order.address,
    order.neighborhood ? `${order.neighborhood}` : null,
    order.city,
  ]
    .filter(Boolean)
    .join(" · ");

  const messages = targets.map((to) => ({
    to,
    sound: "default",
    title: "Nuevo pedido asignado",
    body: description,
    data: { orderId: order.id },
    channelId: "default",
  }));

  // 5. Envío por lotes de 100 a la API de Expo Push.
  const tickets: PushTicket[] = [];
  let sent = 0;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const expoRes = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(chunk),
    });
    if (!expoRes.ok) {
      const detail = await expoRes.text().catch(() => "");
      console.error("push-notify: Expo Push respondió", expoRes.status, detail.slice(0, 300));
      return json({ error: `Expo Push respondió ${expoRes.status}` }, 502);
    }
    const data = (await expoRes.json().catch(() => null)) as { data?: PushTicket[] } | null;
    tickets.push(...(Array.isArray(data?.data) ? data.data : []));
    sent += chunk.length;
  }

  const ticketErrors = tickets.filter((ticket) => ticket.status !== "ok").length;
  console.log("push-notify: enviado", { sent, ticketErrors });
  return json({
    ok: true,
    sent,
    ticketErrors,
    tickets: tickets.map((ticket) => ({
      status: ticket.status,
      id: ticket.id,
      message: ticket.message,
    })),
  });
});
