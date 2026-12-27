import { NextResponse, type NextRequest } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@logistica-ac/shared";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

type Role = "owner" | "admin" | "courier";
type Actor = { userId: string; email: string | null; companyId: string; role: Role; db: SupabaseClient<any> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function getActor(): Promise<{ actor?: Actor; response?: NextResponse }> {
  const sessionDb = await getSupabaseServerClient();
  if (!sessionDb) return { response: NextResponse.json({ error: "Supabase no está configurado." }, { status: 503 }) };
  const { data: { user }, error: authError } = await sessionDb.auth.getUser();
  if (authError || !user) return { response: NextResponse.json({ error: "Inicia sesión para continuar." }, { status: 401 }) };
  const db = sessionDb as unknown as SupabaseClient<any>;
  const { data: membership, error } = await db.from("company_memberships")
    .select("company_id,role,is_active,companies!company_memberships_company_id_fkey(status)")
    .eq("user_id", user.id).eq("is_active", true).maybeSingle();
  const company = Array.isArray(membership?.companies) ? membership.companies[0] : membership?.companies;
  if (error || !membership || !["owner", "admin"].includes(membership.role) || company?.status !== "active") {
    return { response: NextResponse.json({ error: "No tienes permisos administrativos en una empresa activa." }, { status: 403 }) };
  }
  return { actor: { userId: user.id, email: user.email ?? null, companyId: membership.company_id, role: membership.role, db } };
}

/**
 * Envía (o reenvía) el enlace de invitación por correo usando el cliente
 * administrativo de Supabase Auth. Si la cuenta ya existe se usa un enlace
 * de acceso (OTP) con redirección al panel; si no existe se crea y se invita.
 */
async function deliverInvitationEmail(email: string): Promise<void> {
  const admin = getSupabaseAdminClient();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://logistica-ac.amplify.app";
  let existing = false;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    if (data.users.some((user) => user.email?.toLowerCase() === email)) { existing = true; break; }
    if (data.users.length < 1000) break;
  }
  if (existing) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const publicAuth = createClient<Database>(url, anon, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
    const { error } = await publicAuth.auth.signInWithOtp({ email, options: { emailRedirectTo: siteUrl, shouldCreateUser: false } });
    if (error) throw error;
  } else {
    const { error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: siteUrl, data: { logistica_invitation_setup: true } });
    if (error) throw error;
  }
}

function safeOrigin(request: NextRequest) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://logistica-ac.amplify.app";
  const origin = request.headers.get("origin");
  if (!siteUrl || !origin) return false;
  try {
    const site = new URL(siteUrl);
    const incoming = new URL(origin);
    if (incoming.origin === site.origin) return true;
    // En desarrollo, localhost y 127.0.0.1 apuntan al mismo equipo (distinto host).
    const loopback = (host: string) => host === "localhost" || host === "127.0.0.1";
    return loopback(site.hostname) && loopback(incoming.hostname) && site.port === incoming.port && site.protocol === incoming.protocol;
  } catch { return false; }
}

export async function GET() {
  const { actor, response } = await getActor();
  if (response) return response;
  const { data: company, error: companyError } = await actor!.db.from("companies")
    .select("id,name,legal_name,status,created_at,profiles!companies_created_by_fkey(display_name)")
    .eq("id", actor!.companyId).maybeSingle();
  if (companyError || !company) return NextResponse.json({ error: "No se pudo consultar la empresa." }, { status: 500 });
  const [membersResult, invitationsResult, memberEventsResult, activeAssignmentsResult, actorProfileResult] = await Promise.all([
    actor!.db.from("company_memberships").select("id,user_id,role,is_active,created_at,profiles!company_memberships_user_id_fkey(display_name,phone,is_active),courier_details!courier_details_membership_id_fkey(employee_code),courier_activity(state,changed_at)").eq("company_id", actor!.companyId).order("created_at", { ascending: true }),
    actor!.db.from("company_invitations").select("id,email,role,status,invited_by,accepted_by,created_at,expires_at,accepted_at").eq("company_id", actor!.companyId).order("created_at", { ascending: false }).limit(100),
    actor!.db.from("company_membership_events").select("id,membership_id,actor_user_id,event_type,details,created_at").eq("company_id", actor!.companyId).order("created_at", { ascending: false }).limit(100),
    actor!.db.from("business_order_assignments").select("courier_membership_id,order_id,business_orders(status)").eq("company_id", actor!.companyId).is("ended_at", null),
    actor!.db.from("profiles").select("display_name").eq("id", actor!.userId).maybeSingle(),
  ]);
  const error = membersResult.error || invitationsResult.error || memberEventsResult.error || activeAssignmentsResult.error;
  if (error) return NextResponse.json({ error: `No se pudieron cargar los datos administrativos: ${error.message}` }, { status: 500 });
  const openAssignments = new Map<string, number>();
  for (const assignment of activeAssignmentsResult.data ?? []) {
    const status = (assignment.business_orders as { status?: string } | null)?.status;
    if (status && !["delivered", "not_delivered", "cancelled"].includes(status)) {
      openAssignments.set(assignment.courier_membership_id, (openAssignments.get(assignment.courier_membership_id) ?? 0) + 1);
    }
  }
  return NextResponse.json({
    actorUserId: actor!.userId,
    actor: {
      id: actor!.userId,
      email: actor!.email ?? "",
      displayName: actorProfileResult.data?.display_name ?? "Administrador",
      role: actor!.role,
    },
    company,
    members: (membersResult.data ?? []).map((member: any) => ({
      ...member,
      active_open_assignments: openAssignments.get(member.id) ?? 0,
      latest_activity: Array.isArray(member.courier_activity) ? member.courier_activity.sort((a: any, b: any) => b.changed_at.localeCompare(a.changed_at))[0] ?? null : null,
    })),
    invitations: (invitationsResult.data ?? []).map((invite: any) => ({ ...invite, status: invite.status === "pending" && Date.parse(invite.expires_at) <= Date.now() ? "expired" : invite.status })),
    events: memberEventsResult.data ?? [],
  });
}

export async function POST(request: NextRequest) {
  if (!safeOrigin(request)) return NextResponse.json({ error: "El origen de la solicitud no está permitido." }, { status: 403 });
  const { actor, response } = await getActor();
  if (response) return response;
  let body: { action?: string; email?: string; role?: string; membershipId?: string; invitationId?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "El formulario no contiene datos válidos." }, { status: 400 }); }
  const db = actor!.db;

  if (body.action === "invite") {
    const email = body.email?.trim().toLowerCase() ?? "";
    if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || !["admin", "courier"].includes(body.role ?? "")) {
      return NextResponse.json({ error: "Escribe un correo válido y selecciona un rol." }, { status: 400 });
    }
    const { data: invitationId, error: inviteError } = await db.rpc("create_company_invitation", { p_email: email, p_role: body.role as "admin" | "courier" });
    if (inviteError || !invitationId) return NextResponse.json({ error: inviteError?.message ?? "No se pudo crear la invitación." }, { status: 409 });

    let deliveryError: string | null = null;
    try {
      await deliverInvitationEmail(email);
      await getSupabaseAdminClient().rpc("record_invitation_delivery", { p_invitation: invitationId, p_delivered: true });
    } catch (error) {
      deliveryError = error instanceof Error ? error.message : "No fue posible enviar el correo.";
      try { await getSupabaseAdminClient().rpc("record_invitation_delivery", { p_invitation: invitationId, p_delivered: false }); } catch { /* La invitación no se anuncia como enviada. */ }
      return NextResponse.json({ error: `La invitación quedó marcada como envío fallido y no se notificó como enviada. ${deliveryError}` }, { status: 502 });
    }
    return NextResponse.json({ message: `Se envió un enlace a ${email}. Caduca en una hora.` }, { status: 201 });
  }

  if (body.action === "resend-invitation" && body.invitationId && uuid.test(body.invitationId)) {
    const { data: invitation, error: invitationError } = await db.from("company_invitations")
      .select("id,email,status,expires_at")
      .eq("id", body.invitationId).eq("company_id", actor!.companyId).maybeSingle();
    if (invitationError || !invitation) return NextResponse.json({ error: "No se encontró esa invitación." }, { status: 404 });
    if (invitation.status !== "pending") return NextResponse.json({ error: "La invitación ya no está pendiente." }, { status: 409 });
    if (Date.parse(invitation.expires_at) <= Date.now()) return NextResponse.json({ error: "La invitación venció. Crea una nueva invitación." }, { status: 409 });
    try {
      await deliverInvitationEmail(invitation.email);
      // Reenvío exitoso: se registra el evento sin modificar la fecha de expiración original.
      await getSupabaseAdminClient().rpc("record_invitation_delivery", { p_invitation: invitation.id, p_delivered: true });
    } catch (error) {
      const deliveryError = error instanceof Error ? error.message : "No fue posible reenviar el correo.";
      return NextResponse.json({ error: `No se pudo reenviar la invitación. ${deliveryError}` }, { status: 502 });
    }
    return NextResponse.json({ message: `Se reenvió el enlace a ${invitation.email}.` });
  }

  if (body.action === "revoke-invitation" && body.invitationId && uuid.test(body.invitationId)) {
    const { error } = await db.rpc("revoke_company_invitation", { p_invitation: body.invitationId });
    return error ? NextResponse.json({ error: error.message }, { status: 409 }) : NextResponse.json({ message: "Invitación revocada." });
  }
  if (["activate", "deactivate"].includes(body.action ?? "") && body.membershipId && uuid.test(body.membershipId)) {
    const { data: member, error: memberError } = await db.from("company_memberships").select("id,role,is_active").eq("id", body.membershipId).eq("company_id", actor!.companyId).maybeSingle();
    if (memberError || !member || !["admin", "courier"].includes(member.role)) return NextResponse.json({ error: "No se encontró esa membresía administrable." }, { status: 404 });
    if (body.action === "activate") {
      const { error } = await db.rpc("activate_company_member", { p_membership: member.id });
      return error ? NextResponse.json({ error: error.message }, { status: 409 }) : NextResponse.json({ message: "Membresía activada." });
    }
    if (member.role === "courier") {
      const { error } = await db.rpc("deactivate_courier", { p_membership: member.id });
      return error ? NextResponse.json({ error: error.message }, { status: 409 }) : NextResponse.json({ message: "Domiciliario desactivado; asignaciones abiertas cerradas." });
    }
    const { error } = await db.rpc("deactivate_company_admin", { p_membership: member.id });
    return error ? NextResponse.json({ error: error.message }, { status: 409 }) : NextResponse.json({ message: "Administrador desactivado." });
  }
  return NextResponse.json({ error: "Operación no reconocida." }, { status: 400 });
}
