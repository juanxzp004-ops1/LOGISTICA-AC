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
  if (!user) return NextResponse.json({ error: "Inicia sesión para continuar." }, { status: 401 });

  const admin = getSupabaseAdminClient();
  const { data: operator } = await admin.from("platform_operators").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!operator) return NextResponse.json({ error: "No tienes permisos de operador de plataforma." }, { status: 403 });

  let body: { status?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Datos inválidos." }, { status: 400 }); }
  const status = body.status;
  if (status !== "active" && status !== "suspended") {
    return NextResponse.json({ error: "Estado no válido." }, { status: 400 });
  }

  const fn = status === "suspended" ? "deactivate_company" : "reactivate_company";
  const { error } = await admin.rpc(fn, { p_company: id });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true, status });
}
