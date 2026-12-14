import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

type WebhookPayload = {
  type?: string;
  table?: string;
  record?: Record<string, unknown>;
  old_record?: Record<string, unknown> | null;
};

// Recibe el webhook de Supabase cuando se inserta una asignación
// (business_order_assignments) y envía un push Expo al domiciliario.
export async function POST(request: NextRequest) {
  const expected = process.env.PUSH_WEBHOOK_SECRET;
  const provided = request.headers.get("x-push-secret");
  if (!expected || !provided || provided !== expected) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  let payload: WebhookPayload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Cuerpo inválido." }, { status: 400 });
  }

  const record = (payload.record ?? payload) as Record<string, unknown>;
  if (payload.type && payload.type !== "INSERT") {
    return NextResponse.json({ ok: true, skipped: "not_insert" });
  }
  if (payload.table && payload.table !== "business_order_assignments") {
    return NextResponse.json({ ok: true, skipped: "other_table" });
  }

  const membershipId = typeof record.courier_membership_id === "string" ? record.courier_membership_id : null;
  const orderId = typeof record.order_id === "string" ? record.order_id : null;
  const companyId = typeof record.company_id === "string" ? record.company_id : null;
  if (!membershipId || !orderId || !companyId) {
    return NextResponse.json({ error: "Registro incompleto." }, { status: 400 });
  }

  const admin = getSupabaseAdminClient();

  const { data: membership, error: membershipError } = await admin
    .from("company_memberships")
    .select("id,user_id,is_active")
    .eq("id", membershipId)
    .eq("company_id", companyId)
    .maybeSingle();
  if (membershipError || !membership || !membership.is_active) {
    return NextResponse.json({ ok: true, skipped: "courier_inactive" });
  }

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("is_active")
    .eq("id", membership.user_id)
    .maybeSingle();
  if (profileError || !profile?.is_active) {
    return NextResponse.json({ ok: true, skipped: "profile_inactive" });
  }

  const { data: order, error: orderError } = await admin
    .from("business_orders")
    .select("id,company_id,customer_name,address,neighborhood,city,status")
    .eq("id", orderId)
    .eq("company_id", companyId)
    .maybeSingle();
  if (orderError || !order) {
    return NextResponse.json({ ok: true, skipped: "order_not_found" });
  }
  if (["delivered", "not_delivered", "cancelled"].includes(order.status)) {
    return NextResponse.json({ ok: true, skipped: "order_closed" });
  }

  const { data: tokens, error: tokensError } = await admin
    .from("push_tokens")
    .select("expo_push_token")
    .eq("user_id", membership.user_id);
  if (tokensError) {
    return NextResponse.json({ error: "No se pudieron leer los tokens." }, { status: 500 });
  }
  const targets = (tokens ?? []).map((t: { expo_push_token: string }) => t.expo_push_token).filter(Boolean);
  if (targets.length === 0) {
    return NextResponse.json({ ok: true, sent: 0, reason: "no_tokens" });
  }

  const body = `${order.customer_name} · ${order.address}${order.neighborhood ? `, ${order.neighborhood}` : ""} · ${order.city}`;
  const messages = targets.map((to: string) => ({
    to,
    sound: "default",
    title: "Nuevo pedido asignado",
    body,
    data: { orderId: order.id },
    channelId: "default",
  }));

  let sent = 0;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { Accept: "application/json", "Accept-Encoding": "gzip, deflate", "Content-Type": "application/json" },
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      return NextResponse.json({ error: `Expo Push respondió ${res.status}` }, { status: 502 });
    }
    sent += chunk.length;
  }

  return NextResponse.json({ ok: true, sent });
}
