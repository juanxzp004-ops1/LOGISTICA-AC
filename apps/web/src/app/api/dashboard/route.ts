import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase-server";

/**
 * GET /api/dashboard
 * Devuelve los datos reales que alimentan el Dashboard de Despacho:
 * empresa, actor, domiciliarios, pedidos, asignaciones y eventos.
 * Usa la sesión del usuario (cookies) y las políticas RLS de Supabase.
 */
export async function GET() {
  const sessionDb = await getSupabaseServerClient();
  if (!sessionDb) {
    return NextResponse.json({ error: "Supabase no está configurado." }, { status: 503 });
  }

  const { data: { user }, error: authError } = await sessionDb.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Inicia sesión para continuar." }, { status: 401 });
  }

  const db = sessionDb as unknown as SupabaseClient<any>;

  const { data: membership, error: membershipError } = await db
    .from("company_memberships")
    .select("company_id,role,is_active,companies!company_memberships_company_id_fkey(status)")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .maybeSingle();
  const membershipCompany = Array.isArray(membership?.companies) ? membership.companies[0] : membership?.companies;
  if (membershipError || !membership || !["owner", "admin"].includes(membership.role) || membershipCompany?.status !== "active") {
    return NextResponse.json({ error: "No tienes permisos administrativos en una empresa activa." }, { status: 403 });
  }
  const companyId: string = membership.company_id;

  const [companyResult, membersResult, ordersResult, assignmentsResult, eventsResult, pingsResult, courierLiveResult, subscriptionResult, actorProfileResult] = await Promise.all([
    db.from("companies")
      .select("id,name,legal_name,status,created_at,profiles!companies_created_by_fkey(display_name)")
      .eq("id", companyId)
      .maybeSingle(),
    db.from("company_memberships")
      .select("id,user_id,role,is_active,created_at,profiles!company_memberships_user_id_fkey(display_name,phone,is_active),courier_details!courier_details_membership_id_fkey(employee_code),courier_activity(state,changed_at,note)")
      .eq("company_id", companyId)
      .eq("role", "courier")
      .order("created_at", { ascending: true }),
    db.from("business_orders")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(2000),
    db.from("business_order_assignments")
      .select("id,order_id,courier_membership_id,assigned_at,ended_at")
      .eq("company_id", companyId)
      .order("assigned_at", { ascending: false })
      .limit(4000),
    db.from("business_order_events")
      .select("id,order_id,event_type,old_status,new_status,reason,note,created_at")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(3000),
    db.from("order_location_pings")
      .select("order_id,courier_profile_id,lat,lng,recorded_at")
      .eq("company_id", companyId)
      .order("recorded_at", { ascending: false })
      .limit(2000),
    db.from("courier_locations")
      .select("membership_id,lat,lng,recorded_at")
      .eq("company_id", companyId)
      .order("recorded_at", { ascending: false })
      .limit(2000),
    db.from("company_subscriptions")
      .select("live_tracking,status,current_period_end")
      .eq("company_id", companyId)
      .maybeSingle(),
    db.from("profiles").select("display_name,phone").eq("id", user.id).maybeSingle(),
  ]);

  const firstError = companyResult.error || membersResult.error || ordersResult.error || assignmentsResult.error || eventsResult.error || pingsResult.error || courierLiveResult.error || subscriptionResult.error;
  if (firstError) {
    return NextResponse.json({ error: `No se pudieron cargar los datos del dashboard: ${firstError.message}` }, { status: 500 });
  }
  if (!companyResult.data) {
    return NextResponse.json({ error: "No se encontró la empresa activa." }, { status: 404 });
  }

  const companyRow = companyResult.data as any;
  const owner = Array.isArray(companyRow.profiles) ? companyRow.profiles[0] : companyRow.profiles;

  const couriers = ((membersResult.data ?? []) as any[]).map((member) => {
    const profile = Array.isArray(member.profiles) ? member.profiles[0] : member.profiles;
    const details = Array.isArray(member.courier_details) ? member.courier_details[0] : member.courier_details;
    const activities = Array.isArray(member.courier_activity)
      ? member.courier_activity
      : member.courier_activity
        ? [member.courier_activity]
        : [];
    const latestActivity = [...activities]
      .filter((activity) => activity && activity.changed_at)
      .sort((a, b) => String(b.changed_at).localeCompare(String(a.changed_at)))[0] ?? null;
    return {
      id: member.id as string,
      userId: member.user_id as string,
      name: (profile?.display_name ?? "").trim() || "Domiciliario",
      phone: (profile?.phone ?? null) as string | null,
      membershipActive: Boolean(member.is_active),
      profileActive: profile?.is_active !== false,
      employeeCode: (details?.employee_code ?? null) as string | null,
      createdAt: member.created_at as string,
      activity: latestActivity
        ? {
            state: (latestActivity.state ?? null) as string | null,
            changedAt: (latestActivity.changed_at ?? null) as string | null,
            note: (latestActivity.note ?? null) as string | null,
          }
        : null,
    };
  });

  // Última ubicación del domiciliario por pedido (ordenada por recorded_at desc).
  const courierLocations: Record<string, { lat: number; lng: number; courierProfileId: string; recordedAt: string }> = {};
  for (const ping of (pingsResult.data ?? []) as any[]) {
    if (!courierLocations[ping.order_id]) {
      courierLocations[ping.order_id] = {
        lat: ping.lat,
        lng: ping.lng,
        courierProfileId: ping.courier_profile_id,
        recordedAt: ping.recorded_at,
      };
    }
  }

  // Última ubicación en vivo del domiciliario por membresía (independiente de pedidos).
  const courierLiveLocations: Record<string, { lat: number; lng: number; recordedAt: string }> = {};
  for (const location of (courierLiveResult.data ?? []) as any[]) {
    if (!courierLiveLocations[location.membership_id]) {
      courierLiveLocations[location.membership_id] = { lat: location.lat, lng: location.lng, recordedAt: location.recorded_at };
    }
  }

  const subscription = subscriptionResult.data as any;
  const liveTracking = Boolean(
    subscription?.live_tracking
    && (subscription.status === "active" || subscription.status === "trialing")
    && subscription.current_period_end
    && new Date(subscription.current_period_end).getTime() > Date.now(),
  );

  return NextResponse.json(
    {
      actor: {
        id: user.id,
        email: user.email ?? "",
        displayName: (actorProfileResult.data?.display_name ?? "").trim() || "Administrador",
        role: membership.role as "owner" | "admin",
      },
      company: {
        id: companyRow.id as string,
        name: companyRow.name as string,
        legalName: (companyRow.legal_name ?? null) as string | null,
        status: (companyRow.status ?? null) as string | null,
        createdAt: companyRow.created_at as string,
        ownerName: (owner?.display_name ?? null) as string | null,
      },
      couriers,
      orders: ordersResult.data ?? [],
      assignments: assignmentsResult.data ?? [],
      events: eventsResult.data ?? [],
      courierLocations,
      courierLiveLocations,
      liveTracking,
      generatedAt: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
