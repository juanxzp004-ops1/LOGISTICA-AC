import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { EMAIL_RE, sha256 } from "@/lib/reset-password";

export async function POST(request: NextRequest) {
  let body: { email?: string; resetToken?: string; newPassword?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Datos inválidos." }, { status: 400 }); }

  const email = (body.email ?? "").trim().toLowerCase();
  const resetToken = (body.resetToken ?? "").trim();
  const newPassword = body.newPassword ?? "";
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: "Correo inválido." }, { status: 400 });
  if (resetToken.length < 32) return NextResponse.json({ error: "Token no válido." }, { status: 400 });
  if (newPassword.length < 6) return NextResponse.json({ error: "La contraseña debe tener al menos 6 caracteres." }, { status: 400 });

  const admin = getSupabaseAdminClient();
  const { data: row } = await admin.from("password_reset_codes").select("*").eq("email", email).maybeSingle();
  if (!row || !row.reset_token_hash || !row.token_expires_at) {
    return NextResponse.json({ error: "El código no fue verificado. Vuelve a empezar." }, { status: 400 });
  }
  if (new Date(row.token_expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: "El token venció. Vuelve a empezar." }, { status: 400 });
  }
  if (sha256(resetToken) !== row.reset_token_hash) {
    return NextResponse.json({ error: "Token no válido." }, { status: 400 });
  }

  const { data: userId } = await admin.rpc("auth_user_id_by_email", { p_email: email });
  if (!userId) return NextResponse.json({ error: "No se encontró la cuenta." }, { status: 400 });

  // Actualizar contraseña (Supabase la hashea) y revocar sesiones anteriores.
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, { password: newPassword });
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 400 });
  await admin.rpc("auth_revoke_sessions", { p_user_id: userId });

  // Invalidar código y token usados.
  await admin.from("password_reset_codes").delete().eq("email", email);

  return NextResponse.json({ ok: true });
}
