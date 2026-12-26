import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export async function POST(request: NextRequest) {
  const sessionDb = await getSupabaseServerClient();
  if (!sessionDb) return NextResponse.json({ error: "Supabase no está configurado." }, { status: 503 });
  const { data: { user } } = await sessionDb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });

  const admin = getSupabaseAdminClient();
  const { data: operator } = await admin.from("platform_operators").select("role").eq("user_id", user.id).maybeSingle();
  if (!operator || operator.role !== "superadmin") {
    return NextResponse.json({ error: "Acceso denegado. Solo el superadministrador puede extender suscripciones." }, { status: 403 });
  }

  let body: { companyId?: string; days?: number; reason?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Datos inválidos." }, { status: 400 }); }
  const companyId = body.companyId;
  const days = Number(body.days);
  if (!companyId || !Number.isInteger(days) || days <= 0) {
    return NextResponse.json({ error: "Indica la empresa y una cantidad de días válida." }, { status: 400 });
  }

  const { error } = await admin.rpc("superadmin_extend_subscription", {
    p_company_id: companyId,
    p_days: days,
    p_reason: body.reason ?? null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
