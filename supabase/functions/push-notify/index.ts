// Edge Function: recibe los webhooks de Supabase para notificaciones push del
// domiciliario y envía por Expo Push.
//
// Webhooks soportados:
//   1. business_order_assignments INSERT  -> "Nuevo pedido asignado"
//   2. business_order_events INSERT:
//        * event_kind "order_cancelled"   -> "Pedido cancelado"
//        * event_kind "order_updated"     -> "Pedido actualizado"
//        * event_kind "order_reassigned"  -> "Pedido reasignado"
//
// Además registra en public.push_tickets los tickets 'ok' para que la Edge
// Function push-receipts revise los recibos y limpie tokens obsoletos, y borra
// de inmediato el token cuando Expo devuelve DeviceNotRegistered/InvalidCredentials.
//
// Secretos requeridos:
//   PUSH_WEBHOOK_SECRET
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
  order?: Record<string, unknown>;
  event_kind?: string;
  recipient_user_id?: string;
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
type PushTicket = {
  status?: string;
  id?: string;
  message?: string;
  details?: { error?: string; expoPushToken?: string } & Record<string, unknown>;
};
type SentTicket = { token: string; ticket: PushTicket };

const EVENT_MESSAGES: Record<string, { title: string; describe: (order: OrderRow) => string }> = {
  order_cancelled: {
    title: "Pedido cancelado",
    describe: (order) => `${formatOrder(order)} fue cancelado.`,
  },
  order_updated: {
    title: "Pedido actualizado",
    describe: (order) => `${formatOrder(order)} tiene nuevos datos. Revisa el pedido.`,
  },
  order_reassigned: {
    title: "Pedido reasignado",
    describe: (order) => `${formatOrder(order)} fue reasignado a otro domiciliario.`,
  },
};

function formatOrder(order: OrderRow): string {
  const place = [order.address, order.neighborhood, order.city].filter(Boolean).join(" · ");
  return `${order.customer_name} · ${place}`;
}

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

async function hasFeature(companyId: string, feature: string): Promise<boolean> {
  const res = await rest("rpc/has_company_feature", {
    method: "POST",
    body: { p_company_id: companyId, p_feature: feature },
  });
  if (!res.ok) return false;
  return (await res.json()) === true;
}

type Recipient = {
  kind: "assignment" | "order_cancelled" | "order_updated" | "order_reassigned";
  userId: string;
  order: OrderRow;
  titles: string;
  body: string;
};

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

  if (payload.type && payload.type !== "INSERT") {
    return json({ ok: true, skipped: "not_insert" });
  }

  const isAssignment =
    payload.table === "business_order_assignments" ||
    (!payload.table && payload.record !== undefined && "courier_membership_id" in payload.record);
  const isEvent = payload.table === "business_order_events" || typeof payload.event_kind === "string";
  if (!isAssignment && !isEvent) {
    return json({ ok: true, skipped: "other_table" });
  }

  let recipient: Recipient | null = null;

  if (isAssignment) {
    const record = (payload.record ?? payload) as AssignmentRecord;
    const membershipId = typeof record.courier_membership_id === "string" ? record.courier_membership_id : null;
    const orderId = typeof record.order_id === "string" ? record.order_id : null;
    const companyId = typeof record.company_id === "string" ? record.company_id : null;
    if (!membershipId || !orderId || !companyId) {
      return json({ error: "Registro incompleto." }, 400);
    }

    const membershipRes = await rest(
      `company_memberships?id=eq.${encodeURIComponent(membershipId)}&company_id=eq.${encodeURIComponent(companyId)}&select=id,user_id,is_active`,
    );
    if (!membershipRes.ok) return json({ error: "No se pudo consultar la membresía." }, 500);
    const membership = ((await membershipRes.json()) as MembershipRow[])[0];
    if (!membership?.is_active) return json({ ok: true, skipped: "courier_inactive" });

    const profileRes = await rest(`profiles?id=eq.${encodeURIComponent(membership.user_id)}&select=is_active`);
    if (!profileRes.ok) return json({ error: "No se pudo consultar el perfil." }, 500);
    if (!((await profileRes.json()) as ProfileRow[])[0]?.is_active) {
      return json({ ok: true, skipped: "profile_inactive" });
    }

    const orderRes = await rest(
      `business_orders?id=eq.${encodeURIComponent(orderId)}&company_id=eq.${encodeURIComponent(companyId)}&select=id,company_id,customer_name,address,neighborhood,city,status`,
    );
    if (!orderRes.ok) return json({ error: "No se pudo consultar el pedido." }, 500);
    const order = ((await orderRes.json()) as OrderRow[])[0];
    if (!order) return json({ ok: true, skipped: "order_not_found" });
    if (["delivered", "not_delivered", "cancelled"].includes(order.status)) {
      return json({ ok: true, skipped: "order_closed" });
    }

    recipient = {
      kind: "assignment",
      userId: membership.user_id,
      order,
      titles: "Nuevo pedido asignado",
      body: formatOrder(order),
    };
  } else {
    const eventKind = payload.event_kind ?? "";
    const message = EVENT_MESSAGES[eventKind];
    if (!message) return json({ ok: true, skipped: "other_event" });

    const record = payload.record ?? {};
    const recipientUserId = typeof payload.recipient_user_id === "string" ? payload.recipient_user_id : null;
    const orderId = typeof record.order_id === "string" ? record.order_id : null;
    const eventCompanyId = typeof record.company_id === "string" ? record.company_id : null;
    if (!recipientUserId || !orderId) return json({ error: "Evento incompleto." }, 400);

    const profileRes = await rest(`profiles?id=eq.${encodeURIComponent(recipientUserId)}&select=is_active`);
    if (!profileRes.ok) return json({ error: "No se pudo consultar el perfil." }, 500);
    if (!((await profileRes.json()) as ProfileRow[])[0]?.is_active) {
      return json({ ok: true, skipped: "profile_inactive" });
    }

    const orderRes = await rest(
      `business_orders?id=eq.${encodeURIComponent(orderId)}&select=id,company_id,customer_name,address,neighborhood,city,status`,
    );
    if (!orderRes.ok) return json({ error: "No se pudo consultar el pedido." }, 500);
    const order = ((await orderRes.json()) as OrderRow[])[0];
    if (!order) return json({ ok: true, skipped: "order_not_found" });
    if (eventCompanyId && eventCompanyId !== order.company_id) {
      return json({ ok: true, skipped: "company_mismatch" });
    }

    // Notificaciones enriquecidas (plus): solo si plus_notifications está activo.
    if (!(await hasFeature(order.company_id, "plus_notifications"))) {
      return json({ ok: true, feature_locked: "plus_notifications", kind: eventKind });
    }

    recipient = {
      kind: eventKind as Recipient["kind"],
      userId: recipientUserId,
      order,
      titles: message.title,
      body: message.describe(order),
    };
  }

  const tokensRes = await rest(
    `push_tokens?user_id=eq.${encodeURIComponent(recipient.userId)}&select=expo_push_token`,
  );
  if (!tokensRes.ok) return json({ error: "No se pudieron leer los tokens." }, 500);
  const targets = ((await tokensRes.json()) as TokenRow[])
    .map((row) => row.expo_push_token)
    .filter(Boolean);
  if (targets.length === 0) {
    return json({ ok: true, sent: 0, reason: "no_tokens", kind: recipient.kind });
  }

  const messages = targets.map((to) => ({
    to,
    sound: "default",
    title: recipient!.titles,
    body: recipient!.body,
    data: { orderId: recipient!.order.id, kind: recipient!.kind },
    channelId: "default",
  }));

  const tickets: SentTicket[] = [];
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
    const list = Array.isArray(data?.data) ? data.data : [];
    chunk.forEach((message, index) => {
      tickets.push({
        token: message.to,
        ticket: list[index] ?? { status: "error", message: "Expo no devolvió ticket." },
      });
    });
    sent += chunk.length;
  }

  const invalidTokens = new Set<string>();
  const ticketRows: Record<string, unknown>[] = [];
  let ticketErrors = 0;

  for (const { token, ticket } of tickets) {
    if (ticket.status !== "ok") {
      ticketErrors++;
      const code = String(ticket.details?.error ?? "");
      if (code === "DeviceNotRegistered" || code === "InvalidCredentials") {
        invalidTokens.add(token);
      }
      console.error("push-notify: ticket con error", { code: code || null, message: ticket.message ?? null });
      continue;
    }
    if (ticket.id) {
      ticketRows.push({
        expo_ticket_id: ticket.id,
        expo_push_token: token,
        user_id: recipient.userId,
        order_id: recipient.order.id,
        kind: recipient.kind,
        ticket_status: "ok",
      });
    }
  }

  // Limpieza inmediata de tokens que Expo rechazó en el ticket.
  for (const token of invalidTokens) {
    const deletion = await rest(
      `push_tokens?expo_push_token=eq.${encodeURIComponent(token)}`,
      { method: "DELETE", prefer: "return=minimal" },
    );
    if (!deletion.ok) {
      console.error("push-notify: no se pudo borrar token inválido", deletion.status);
    }
  }

  // Guardar tickets 'ok' para la revisión posterior de recibos.
  if (ticketRows.length > 0) {
    const storage = await rest("push_tickets", {
      method: "POST",
      body: ticketRows,
      prefer: "resolution=ignore-duplicates,return=minimal",
    });
    if (!storage.ok) {
      console.error("push-notify: no se pudieron guardar tickets", storage.status);
    }
  }

  console.log("push-notify: enviado", {
    kind: recipient.kind,
    sent,
    ticketErrors,
    tokensRemoved: invalidTokens.size,
  });

  return json({
    ok: true,
    kind: recipient.kind,
    sent,
    ticketErrors,
    tokensRemoved: invalidTokens.size,
    tickets: tickets.map(({ token, ticket }) => ({
      status: ticket.status,
      id: ticket.id,
      message: ticket.message,
      error: ticket.details?.error,
      tokenPrefix: `${token.slice(0, 22)}…`,
    })),
  });
});
