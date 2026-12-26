import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { EMAIL_RE, hashCode, generateResetToken, sha256, MAX_ATTEMPTS, TOKEN_TTL_MS } from "@/lib/reset-password";

export async function POST(request: NextRequest) {
  let body: { email?: string; code?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Datos inválidos." }, { status: 400 }); }

  const email = (body.email ?? "").trim().toLowerCase();
  const code = (body.code ?? "").trim();
  if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: "Correo o código inválido." }, { status: 400 });
  }

  const admin = getSupabaseAdminClient();
  const { data: row } = await admin.from("password_reset_codes").select("*").eq("email", email).maybeSingle();
  if (!row) return NextResponse.json({ error: "Código no válido o vencido." }, { status: 400 });

  if (new Date(row.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: "El código venció. Solicita uno nuevo." }, { status: 400 });
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    return NextResponse.json({ error: "Demasiados intentos. Solicita un código nuevo." }, { status: 429 });
  }

  if (hashCode(email, code) !== row.code_hash) {
    await admin.from("password_reset_codes").update({ attempts: row.attempts + 1, updated_at: new Date().toISOString() }).eq("email", email);
    return NextResponse.json({ error: "Código incorrecto." }, { status: 400 });
  }

  // Código válido: emitir resetToken temporal (hash en BD, nunca en claro).
  const resetToken = generateResetToken();
  const { error: updateError } = await admin.from("password_reset_codes").update({
    reset_token_hash: sha256(resetToken),
    token_expires_at: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
    attempts: 0,
    updated_at: new Date().toISOString(),
  }).eq("email", email);
  if (updateError) return NextResponse.json({ error: "No se pudo procesar la solicitud." }, { status: 500 });

  return NextResponse.json({ resetToken });
}
