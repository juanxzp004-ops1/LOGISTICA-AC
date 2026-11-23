import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const envText = await readFile(new URL("../apps/web/.env.local", import.meta.url), "utf8");
const localEnv = Object.fromEntries(envText.split(/\r?\n/).filter((line) => line && !line.trim().startsWith("#") && line.includes("="))
  .map((line) => { const index = line.indexOf("="); return [line.slice(0, index).trim(), line.slice(index + 1).trim().replace(/^['"]|['"]$/g, "")]; }));
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? localEnv.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? localEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? localEnv.SUPABASE_SERVICE_ROLE_KEY;
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? localEnv.NEXT_PUBLIC_SITE_URL;
if (![url, siteUrl].every((value) => value && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(value)) || !anonKey || !serviceKey) {
  throw new Error("La prueba requiere únicamente URLs y claves de Supabase local en apps/web/.env.local.");
}

const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
const publicClient = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
const testEmail = `invite-smoke-${randomUUID()}@example.test`;
let userId;
let mailpitMessageId;
const mailpitUrl = "http://127.0.0.1:54324";

async function findMessage() {
  const response = await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${testEmail}`)}&limit=5`);
  if (!response.ok) throw new Error(`El buzón local respondió HTTP ${response.status}.`);
  const payload = await response.json();
  const messages = Array.isArray(payload) ? payload : payload.messages ?? [];
  const message = messages[0];
  if (!message) return null;
  mailpitMessageId = message.ID ?? message.Id ?? message.id;
  const full = await fetch(`${mailpitUrl}/api/v1/message/${encodeURIComponent(mailpitMessageId)}`);
  if (!full.ok) throw new Error(`No se pudo leer el mensaje local (HTTP ${full.status}).`);
  return full.json();
}

try {
  const { data, error } = await admin.auth.admin.inviteUserByEmail(testEmail, { redirectTo: siteUrl, data: { logistica_invitation_setup: true } });
  if (error || !data.user) throw error ?? new Error("Supabase Auth no creó el usuario invitado.");
  userId = data.user.id;
  let message = null;
  for (let attempt = 0; attempt < 20 && !message; attempt++) {
    message = await findMessage();
    if (!message) await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!message) throw new Error("No apareció el correo de invitación en Mailpit local.");
  const body = `${message.HTML ?? ""}\n${message.Text ?? ""}`;
  const verifyLink = (body.match(/https?:[^\s"'<>\\]+/g) ?? []).map((link) => link.replaceAll("&amp;", "&").replaceAll("\\u003d", "="))
    .find((link) => link.includes("/auth/v1/verify") && link.includes("type=invite"));
  if (!verifyLink) throw new Error("El correo local no contiene un enlace de verificación de invitación reconocible.");
  const verification = await fetch(verifyLink, { redirect: "manual" });
  if (verification.status < 300 || verification.status >= 400) throw new Error(`El enlace de Auth no se verificó (HTTP ${verification.status}).`);
  const target = new URL(verification.headers.get("location"), verifyLink);
  if (target.origin !== siteUrl) throw new Error("El enlace intentó redirigir fuera del sitio local configurado.");
  const tokens = new URLSearchParams(target.hash.slice(1));
  if (tokens.get("access_token") && tokens.get("refresh_token")) {
    const { data: sessionData, error: sessionError } = await publicClient.auth.setSession({ access_token: tokens.get("access_token"), refresh_token: tokens.get("refresh_token") });
    if (sessionError || sessionData.user?.id !== userId) throw sessionError ?? new Error("La sesión no corresponde a la identidad invitada.");
    if (sessionData.user.user_metadata.logistica_invitation_setup !== true) throw new Error("Auth no conservó la marca de activación inicial.");
    const { data: updated, error: updateError } = await publicClient.auth.updateUser({ password: `${randomUUID()}Aa1!`, data: { ...sessionData.user.user_metadata, logistica_invitation_setup: false } });
    if (updateError || updated.user?.user_metadata.logistica_invitation_setup !== false) throw updateError ?? new Error("No se pudo establecer la contraseña inicial.");
  } else if (!target.searchParams.has("code")) {
    throw new Error("Auth no devolvió una sesión o código de retorno local tras verificar el enlace.");
  }
  console.log("Invitación local de Supabase Auth: correo recibido en Mailpit y enlace de verificación aceptado.");
} finally {
  if (userId) {
    await admin.from("profiles").delete().eq("id", userId);
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) throw new Error(`No se pudo limpiar el usuario de prueba: ${error.message}`);
  }
  if (mailpitMessageId) {
    await fetch(`${mailpitUrl}/api/v1/messages`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ IDs: [mailpitMessageId] }) }).catch(() => {});
  }
}
