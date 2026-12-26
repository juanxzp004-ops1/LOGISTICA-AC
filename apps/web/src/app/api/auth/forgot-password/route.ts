import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { sendEmail } from "@/lib/ses";
import { EMAIL_RE, generateCode, hashCode, CODE_TTL_MS } from "@/lib/reset-password";

const RESEND_WINDOW_MS = 30 * 1000; // 30 s entre envíos

export async function POST(request: NextRequest) {
  let body: { email?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Datos inválidos." }, { status: 400 }); }

  const email = (body.email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return NextResponse.json({ error: "Escribe un correo electrónico válido." }, { status: 400 });
  }

  const admin = getSupabaseAdminClient();

  // Rate limit suave por correo (30 s entre envíos).
  const { data: existing } = await admin.from("password_reset_codes").select("updated_at").eq("email", email).maybeSingle();
  if (existing?.updated_at && Date.now() - new Date(existing.updated_at).getTime() < RESEND_WINDOW_MS) {
    return NextResponse.json({ error: "Espera unos segundos antes de pedir otro código." }, { status: 429 });
  }

  const code = generateCode();
  const now = new Date();
  const { error: upsertError } = await admin.from("password_reset_codes").upsert({
    email,
    code_hash: hashCode(email, code),
    reset_token_hash: null,
    attempts: 0,
    expires_at: new Date(now.getTime() + CODE_TTL_MS).toISOString(),
    token_expires_at: null,
    updated_at: now.toISOString(),
  });
  if (upsertError) return NextResponse.json({ error: "No se pudo procesar la solicitud." }, { status: 500 });

  // No revelar si el correo existe: solo enviamos si la cuenta existe.
  const { data: userId } = await admin.rpc("auth_user_id_by_email", { p_email: email });
  if (userId) {
    try {
      await sendEmail({
        to: email,
        subject: "Tu código de recuperación · LOGÍSTICA A&C",
        text: `Tu código de recuperación es: ${code}\n\nVálido por 10 minutos. Si no solicitaste este cambio, ignora este correo.`,
      });
    } catch (err) {
      console.error("[forgot-password] error enviando correo:", err);
      return NextResponse.json({ error: "No se pudo enviar el correo. Inténtalo de nuevo." }, { status: 500 });
    }
  }

  // Respuesta idéntica exista o no la cuenta.
  return NextResponse.json({ ok: true });
}
