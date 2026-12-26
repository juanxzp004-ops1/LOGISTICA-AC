import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { sendWelcomeEmail } from "@/lib/ses";

const emailRe = /^\S+@\S+\.\S+$/;

function safeOrigin(request: NextRequest) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const origin = request.headers.get("origin");
  if (!siteUrl || !origin) return false;
  try {
    const site = new URL(siteUrl);
    const incoming = new URL(origin);
    if (incoming.origin === site.origin) return true;
    const loopback = (host: string) => host === "localhost" || host === "127.0.0.1";
    return loopback(site.hostname) && loopback(incoming.hostname) && site.port === incoming.port && site.protocol === incoming.protocol;
  } catch { return false; }
}

// Verifica que el usuario autenticado sea operador de plataforma.
async function assertOperator(): Promise<{ operatorId: string; response?: NextResponse }> {
  const sessionDb = await getSupabaseServerClient();
  if (!sessionDb) return { operatorId: "", response: NextResponse.json({ error: "Supabase no está configurado." }, { status: 503 }) };
  const { data: { user }, error } = await sessionDb.auth.getUser();
  if (error || !user) return { operatorId: "", response: NextResponse.json({ error: "Inicia sesión para continuar." }, { status: 401 }) };
  const admin = getSupabaseAdminClient();
  const { data: operator } = await admin.from("platform_operators").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!operator) return { operatorId: "", response: NextResponse.json({ error: "No tienes permisos de operador de plataforma." }, { status: 403 }) };
  return { operatorId: user.id };
}

export async function GET() {
  const { operatorId, response } = await assertOperator();
  if (response) return response;
  const admin = getSupabaseAdminClient();
  const [companiesResult, eventsResult] = await Promise.all([
    admin.from("companies").select("id,name,legal_name,status,created_at").order("created_at", { ascending: false }).limit(200),
    admin.from("platform_onboarding_events").select("owner_email,created_at,companies(name)").order("created_at", { ascending: false }).limit(100),
  ]);
  if (companiesResult.error) return NextResponse.json({ error: companiesResult.error.message }, { status: 500 });
  return NextResponse.json({
    operator: true,
    operatorId,
    companies: companiesResult.data ?? [],
    events: eventsResult.error ? [] : (eventsResult.data ?? []),
  });
}

export async function POST(request: NextRequest) {
  if (!safeOrigin(request)) return NextResponse.json({ error: "El origen de la solicitud no está permitido." }, { status: 403 });
  const { operatorId, response } = await assertOperator();
  if (response) return response;

  let body: { name?: string; legalName?: string; ownerEmail?: string; ownerName?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "El formulario no contiene datos válidos." }, { status: 400 }); }
  const name = (body.name ?? "").trim();
  const legalName = (body.legalName ?? "").trim() || null;
  const ownerEmail = (body.ownerEmail ?? "").trim().toLowerCase();
  const ownerName = (body.ownerName ?? "").trim() || null;
  if (name.length < 2 || name.length > 200) return NextResponse.json({ error: "Escribe el nombre de la empresa (2 a 200 caracteres)." }, { status: 400 });
  if (!emailRe.test(ownerEmail) || ownerEmail.length > 254) return NextResponse.json({ error: "Escribe un correo válido para el propietario." }, { status: 400 });

  const admin = getSupabaseAdminClient();
  const tempPassword = randomBytes(24).toString("base64url") + "aA1!";

  let ownerId: string;
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: ownerEmail,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { display_name: ownerName ?? name },
  });
  if (createError || !created.user) {
    const already = /already|registrado|registered/i.test(createError?.message ?? "");
    return NextResponse.json({ error: already ? "Ese correo ya está registrado en el sistema." : createError?.message ?? "No se pudo crear la cuenta del propietario." }, { status: 409 });
  }
  ownerId = created.user.id;

  const { data: companyId, error: companyError } = await admin.rpc("create_company_with_owner", { p_name: name, p_legal_name: legalName, p_owner: ownerId });
  if (companyError || !companyId) {
    await admin.auth.admin.deleteUser(ownerId).catch(() => {});
    return NextResponse.json({ error: companyError?.message ?? "No se pudo crear la empresa." }, { status: 409 });
  }

  try {
    await admin.from("platform_onboarding_events").insert({ operator_user_id: operatorId, company_id: companyId, owner_email: ownerEmail });
  } catch { /* La auditoría es best-effort; no bloquea el alta. */ }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://logistica-ac.amplify.app";
  let emailSent = false;
  let emailError = "";
  try {
    await sendWelcomeEmail(ownerEmail, siteUrl, ownerEmail, tempPassword);
    emailSent = true;
  } catch (error) {
    emailError = error instanceof Error ? error.message : String(error);
  }

  return NextResponse.json({
    message: emailSent
      ? `Empresa creada. Se envió un correo con las credenciales de acceso a ${ownerEmail}.`
      : `Empresa creada, pero no se pudo enviar el correo. Entrega la contraseña temporal al propietario.`,
    companyId,
    email: ownerEmail,
    webUrl: siteUrl,
    emailSent,
    ...(emailSent ? {} : { tempPassword, emailError }),
  }, { status: 201 });
}
