import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

const emailRe = /^\S+@\S+\.\S+$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Gestión de operadores: SOLO el superadministrador. Un operador recibe 403.
async function assertSuperadmin(): Promise<{ superadminId?: string; response?: NextResponse }> {
  const sessionDb = await getSupabaseServerClient();
  if (!sessionDb) return { response: NextResponse.json({ error: "Supabase no está configurado." }, { status: 503 }) };
  const { data: { user } } = await sessionDb.auth.getUser();
  if (!user) return { response: NextResponse.json({ error: "Inicia sesión para continuar." }, { status: 401 }) };
  const admin = getSupabaseAdminClient();
  const { data: operator } = await admin.from("platform_operators").select("role").eq("user_id", user.id).maybeSingle();
  if (!operator || operator.role !== "superadmin") {
    return { response: NextResponse.json({ error: "Acceso denegado. Solo el superadministrador puede gestionar operadores." }, { status: 403 }) };
  }
  return { superadminId: user.id };
}

export async function GET() {
  const { response } = await assertSuperadmin();
  if (response) return response;
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.rpc("list_platform_operators");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ operators: data ?? [] });
}

export async function POST(request: NextRequest) {
  const { superadminId, response } = await assertSuperadmin();
  if (response) return response;

  let body: { action?: string; email?: string; userId?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Datos inválidos." }, { status: 400 }); }

  const admin = getSupabaseAdminClient();

  if (body.action === "add") {
    const email = (body.email ?? "").trim().toLowerCase();
    if (!emailRe.test(email) || email.length > 254) return NextResponse.json({ error: "Escribe un correo válido." }, { status: 400 });
    const { data: operatorId, error } = await admin.rpc("add_platform_operator", { p_email: email, p_granted_by: superadminId });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, operatorId });
  }

  if (body.action === "remove") {
    const userId = body.userId;
    if (!userId || !uuid.test(userId)) return NextResponse.json({ error: "Identificador no válido." }, { status: 400 });
    if (userId === superadminId) return NextResponse.json({ error: "No puedes eliminarte a ti mismo." }, { status: 400 });
    const { error } = await admin.rpc("remove_platform_operator", { p_user: userId });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Operación no reconocida." }, { status: 400 });
}
