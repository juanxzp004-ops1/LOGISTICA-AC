import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuid.test(id)) return NextResponse.json({ error: "Identificador no válido." }, { status: 400 });

  const sessionDb = await getSupabaseServerClient();
  if (!sessionDb) return NextResponse.json({ error: "Supabase no está configurado." }, { status: 503 });
  const { data: { user } } = await sessionDb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });

  const admin = getSupabaseAdminClient();
  const { data: operator } = await admin.from("platform_operators").select("role").eq("user_id", user.id).maybeSingle();
  if (!operator || operator.role !== "superadmin") {
    return NextResponse.json({ error: "Acceso denegado. Solo el superadministrador puede cambiar el plan." }, { status: 403 });
  }

  let body: { planCode?: string; days?: number };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Datos inválidos." }, { status: 400 }); }
  const planCode = body.planCode;
  const days = Number(body.days) || 0;
  if (!["free", "basic", "pro"].includes(planCode ?? "")) {
    return NextResponse.json({ error: "Plan no válido." }, { status: 400 });
  }

  const { error } = await admin.rpc("superadmin_set_plan", {
    p_company: id,
    p_plan_code: planCode,
    p_days: Math.max(0, Math.floor(days)),
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
