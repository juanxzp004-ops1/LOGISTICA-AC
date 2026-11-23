import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

const root = new URL("../", import.meta.url);
const envText = await readFile(new URL("../apps/web/.env.local", import.meta.url), "utf8");
const env = Object.fromEntries(envText.split(/\r?\n/).flatMap((line) => {
  const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!match) return [];
  let value = match[2];
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  return [[match[1], value]];
}));
const supabaseUrl = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? "");
const siteUrl = new URL(env.NEXT_PUBLIC_SITE_URL ?? "");
if (!(["127.0.0.1", "localhost"].includes(supabaseUrl.hostname) && supabaseUrl.port === "54321")) throw new Error("Prueba cancelada: Supabase debe ser local en loopback:54321.");
if (!(["127.0.0.1", "localhost"].includes(siteUrl.hostname) && siteUrl.port === "3000")) throw new Error("Prueba cancelada: la web debe ser local en loopback:3000.");
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
if (!anonKey || !serviceKey) throw new Error("Faltan variables locales requeridas.");

const admin = createClient(supabaseUrl.origin, serviceKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
const mailpitUrl = "http://127.0.0.1:54324";
const ownerCookies = new Map();
const owner = createServerClient(supabaseUrl.origin, anonKey, {
  cookies: {
    getAll: () => [...ownerCookies].map(([name, value]) => ({ name, value })),
    setAll: (items) => { for (const { name, value } of items) ownerCookies.set(name, value); },
  },
});

function credentialsFile(text) {
  const email = text.match(/^Correo:\s*(.+)$/m)?.[1]?.trim();
  const password = text.match(/^Contraseña:\s*(.+)$/m)?.[1]?.trim();
  if (!email || !password) throw new Error("El archivo local de acceso no contiene el formato esperado.");
  return { email, password };
}

function assert(condition, message) { if (!condition) throw new Error(message); }

async function jsonRequest(path, { method = "GET", key = anonKey, bearer = key, body, headers = {} } = {}) {
  const response = await fetch(new URL(path, supabaseUrl), {
    method,
    headers: { apikey: key, Authorization: `Bearer ${bearer}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* Se omite contenido no JSON. */ }
  if (!response.ok) throw new Error(`Supabase local rechazó una solicitud (HTTP ${response.status}).`);
  return data;
}

async function ownerPost(payload) {
  const cookie = [...ownerCookies].map(([name, value]) => `${name}=${value}`).join("; ");
  const response = await fetch(new URL("/api/company-management", siteUrl), {
    method: "POST",
    headers: { Cookie: cookie, Origin: siteUrl.origin, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  let result = {};
  try { result = await response.json(); } catch { /* Respuesta de error sin cuerpo JSON. */ }
  return { response, result };
}

async function ownerGetManagement() {
  const cookie = [...ownerCookies].map(([name, value]) => `${name}=${value}`).join("; ");
  const response = await fetch(new URL("/api/company-management", siteUrl), { headers: { Cookie: cookie }, cache: "no-store" });
  const data = await response.json();
  assert(response.ok, "La API real de gestión no cargó después de aceptar la invitación.");
  return data;
}

async function readInvitationEmail(email) {
  const search = await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}&limit=10`);
  assert(search.ok, "Mailpit local no respondió al buscar el mensaje.");
  const payload = await search.json();
  const summaries = Array.isArray(payload) ? payload : payload.messages ?? [];
  const summary = summaries[0];
  assert(summary, "No llegó un correo de invitación a Mailpit.");
  const id = summary.ID ?? summary.Id ?? summary.id;
  const response = await fetch(`${mailpitUrl}/api/v1/message/${encodeURIComponent(id)}`);
  assert(response.ok, "Mailpit no permitió leer el correo de prueba.");
  const message = await response.json();
  const body = `${message.HTML ?? ""}\n${message.Text ?? ""}`;
  const links = (body.match(/https?:[^\s"'<>\\]+/g) ?? []).map((link) => link.replaceAll("&amp;", "&").replaceAll("\\u003d", "="));
  const verifyLink = links.find((link) => link.includes("/auth/v1/verify") && /[?&]type=(invite|magiclink)(?:&|$)/.test(link));
  assert(verifyLink, "El correo de Mailpit no contiene un enlace invite/magiclink reconocible.");
  return { messageId: id, verifyLink };
}

async function processLinkWithApplicationClient(verifyLink, expectedUserId) {
  const verification = await fetch(verifyLink, { redirect: "manual" });
  assert(verification.status >= 300 && verification.status < 400, "GoTrue local no verificó el enlace.");
  const target = new URL(verification.headers.get("location"), verifyLink);
  assert(target.origin === siteUrl.origin && target.pathname === "/", "Auth redirigió fuera de la página local configurada.");

  // Misma clase de cliente SSR y las mismas operaciones de callback de la app:
  // code -> exchangeCodeForSession, token_hash -> verifyOtp, hash -> setSession.
  const cookies = new Map();
  const appClient = createServerClient(supabaseUrl.origin, anonKey, {
    cookies: {
      getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
      setAll: (items) => { for (const { name, value } of items) cookies.set(name, value); },
    },
  });
  const params = target.searchParams;
  const hash = new URLSearchParams(target.hash.slice(1));
  const type = params.get("type") ?? hash.get("type");
  let authError = null;
  if (params.get("code")) {
    ({ error: authError } = await appClient.auth.exchangeCodeForSession(params.get("code")));
  } else if (params.get("token_hash")) {
    ({ error: authError } = await appClient.auth.verifyOtp({ token_hash: params.get("token_hash"), type: type ?? "invite" }));
  } else if (hash.get("access_token") && hash.get("refresh_token")) {
    ({ error: authError } = await appClient.auth.setSession({ access_token: hash.get("access_token"), refresh_token: hash.get("refresh_token") }));
  } else {
    throw new Error("Auth no devolvió code, token_hash ni tokens de sesión al callback local.");
  }
  assert(!authError, "El callback de la aplicación no pudo guardar la sesión verificada.");
  const { data: { user }, error } = await appClient.auth.getUser();
  assert(!error && user?.id === expectedUserId, "La sesión recuperada no corresponde a la cuenta invitada.");
  assert(user.email_confirmed_at || user.confirmed_at, "Auth no confirmó el correo invitado.");
  return { appClient, user, cookies, type };
}

async function assertLinkSingleUse(verifyLink, appClient, expectedUserId, isNewAccount) {
  const replay = await fetch(verifyLink, { redirect: "manual" });
  assert(replay.status >= 300 && replay.status < 400, "La repetición del enlace no fue rechazada por GoTrue.");
  const target = new URL(replay.headers.get("location"), verifyLink);
  const code = target.searchParams.get("error_code") ?? new URLSearchParams(target.hash.slice(1)).get("error_code");
  assert(Boolean(code), "GoTrue no marcó como usado el enlace repetido.");

  // Reproduce la recuperación añadida en la aplicación: si Auth ya consumió el
  // enlace, la cookie de sesión verificada permite retomar y terminar el paso pendiente.
  const { data: { user }, error } = await appClient.auth.getUser();
  assert(!error && user?.id === expectedUserId, "La sesión válida no persistió tras el segundo clic fallido.");
  if (isNewAccount) assert(user.user_metadata.logistica_invitation_setup === true, "No se conservó el estado de configuración de contraseña.");
  return true;
}

async function checkAccepted(caseData, expectedRole, newPassword) {
  const { data: invitation, error: invitationError } = await admin.from("company_invitations").select("id,role,status,accepted_by").eq("email", caseData.email).maybeSingle();
  assert(!invitationError && invitation?.status === "accepted" && invitation.role === expectedRole && invitation.accepted_by === caseData.userId, "La invitación no quedó aceptada con el rol y usuario correctos.");
  const { data: memberships, error: membershipError } = await admin.from("company_memberships").select("id,company_id,role,is_active").eq("user_id", caseData.userId);
  assert(!membershipError && memberships?.length === 1 && memberships[0].role === expectedRole && memberships[0].is_active, "No se creó una sola membresía activa con el rol invitado.");
  caseData.membershipId = memberships[0].id;

  const passwordLogin = createClient(supabaseUrl.origin, anonKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const { data: login, error: loginError } = await passwordLogin.auth.signInWithPassword({ email: caseData.email, password: newPassword });
  assert(!loginError && login.user?.id === caseData.userId, "El inicio de sesión con contraseña no funcionó después de aceptar.");
  const claims = login.session.access_token.split(".")[1];
  const jwt = JSON.parse(Buffer.from(claims, "base64url").toString("utf8"));
  assert(jwt.app_metadata?.logistica?.role === expectedRole && jwt.app_metadata?.logistica?.company_id === memberships[0].company_id, "Los claims posteriores al acceso no coinciden con la membresía.");
  await passwordLogin.auth.signOut();

  const management = await ownerGetManagement();
  assert(management.members?.some((member) => member.user_id === caseData.userId && member.role === expectedRole && member.is_active), "La persona no aparece en la sección administrativa correspondiente.");
  caseData.accepted = true;

  const { error: replayAcceptError } = await caseData.appClient.rpc("accept_my_company_invitation");
  assert(Boolean(replayAcceptError), "La RPC permitió aceptar una segunda vez la misma invitación.");
  const { count } = await admin.from("company_memberships").select("id", { count: "exact", head: true }).eq("user_id", caseData.userId);
  assert(count === 1, "La repetición creó una membresía duplicada.");
}

async function inviteFromWeb(email, role) {
  const { response, result } = await ownerPost({ action: "invite", email, role });
  assert(response.status === 201, "La ruta web no pudo enviar la invitación local.");
  const { data: invitation, error } = await admin.from("company_invitations").select("id,role,status").eq("email", email).maybeSingle();
  assert(!error && invitation?.status === "pending" && invitation.role === role, "La invitación no quedó pendiente con el rol solicitado.");
  return invitation;
}

const testSuffix = randomUUID().slice(0, 8);
const newCase = { email: `e2e-invite-new-${testSuffix}@example.test`, password: `${randomBytes(24).toString("base64url")}Aa1!`, userId: null, invitationId: null, messageId: null, accepted: false, membershipId: null, appClient: null };
const existingCase = { email: `e2e-invite-existing-${testSuffix}@example.test`, password: `${randomBytes(24).toString("base64url")}Bb2!`, userId: null, invitationId: null, messageId: null, accepted: false, membershipId: null, appClient: null };
let results = [];
let failure = null;

try {
  const ownerCredential = credentialsFile(await readFile(new URL("../docs/credenciales-locales.txt", import.meta.url), "utf8"));
  const { error: ownerSignInError } = await owner.auth.signInWithPassword(ownerCredential);
  assert(!ownerSignInError, "No se pudo abrir una sesión del propietario local para la prueba.");
  const { data: ownerUser } = await owner.auth.getUser();
  assert(ownerUser.user, "La sesión del propietario no quedó activa.");

  const newInvitation = await inviteFromWeb(newCase.email, "courier");
  newCase.invitationId = newInvitation.id;
  const { data: usersAfterInvite, error: listAfterInviteError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  assert(!listAfterInviteError, "No se pudo comprobar la identidad nueva en GoTrue.");
  newCase.userId = usersAfterInvite.users.find((user) => user.email?.toLowerCase() === newCase.email)?.id ?? null;
  assert(newCase.userId, "GoTrue no creó la cuenta nueva invitada.");
  const newMail = await readInvitationEmail(newCase.email);
  newCase.messageId = newMail.messageId;
  const newFlow = await processLinkWithApplicationClient(newMail.verifyLink, newCase.userId);
  assert(newFlow.type === "invite" && newFlow.user.user_metadata.logistica_invitation_setup === true, "La invitación nueva no llegó al formulario de contraseña inicial.");
  newCase.appClient = newFlow.appClient;
  await assertLinkSingleUse(newMail.verifyLink, newCase.appClient, newCase.userId, true);
  const { error: passwordError } = await newCase.appClient.auth.updateUser({ password: newCase.password, data: { ...newFlow.user.user_metadata, logistica_invitation_setup: false } });
  assert(!passwordError, "Auth local no aceptó establecer la contraseña inicial.");
  const { error: acceptNewError } = await newCase.appClient.rpc("accept_my_company_invitation");
  assert(!acceptNewError, "La RPC real rechazó la invitación de la cuenta nueva.");
  newCase.accepted = true;
  await newCase.appClient.auth.refreshSession();
  await checkAccepted(newCase, "courier", newCase.password);
  results.push({ account: newCase.email, flow: "new_account_invite", auth_email_verified: true, password_set: true, role: "courier", login: true, management_listing: true, link_reuse_rejected: true, duplicate_accept_rejected: true });

  const existingCreation = await admin.auth.admin.createUser({ email: existingCase.email, password: existingCase.password, email_confirm: true, user_metadata: { display_name: `Prueba invitación existente ${testSuffix}` } });
  assert(!existingCreation.error && existingCreation.data.user, "No se pudo preparar la cuenta previa de prueba.");
  existingCase.userId = existingCreation.data.user.id;
  existingCase.invitationId = (await inviteFromWeb(existingCase.email, "admin")).id;
  const { data: usersAfterExistingInvite, error: existingListError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  assert(!existingListError, "No se pudo comprobar la cuenta previa en GoTrue.");
  assert(usersAfterExistingInvite.users.filter((user) => user.email?.toLowerCase() === existingCase.email).length === 1, "La ruta creó una segunda identidad para el correo existente.");
  const existingMail = await readInvitationEmail(existingCase.email);
  existingCase.messageId = existingMail.messageId;
  const existingFlow = await processLinkWithApplicationClient(existingMail.verifyLink, existingCase.userId);
  assert(existingFlow.type === "magiclink" && existingFlow.user.id === existingCreation.data.user.id, "El enlace de cuenta existente no inició sesión en la identidad original.");
  existingCase.appClient = existingFlow.appClient;
  await assertLinkSingleUse(existingMail.verifyLink, existingCase.appClient, existingCase.userId, false);
  const { error: acceptExistingError } = await existingCase.appClient.rpc("accept_my_company_invitation");
  assert(!acceptExistingError, "La RPC real rechazó la invitación de la cuenta existente.");
  existingCase.accepted = true;
  await existingCase.appClient.auth.refreshSession();
  await checkAccepted(existingCase, "admin", existingCase.password);
  results.push({ account: existingCase.email, flow: "existing_account_magiclink", auth_identity_count: 1, role: "admin", login: true, management_listing: true, link_reuse_rejected: true, duplicate_accept_rejected: true });
} catch (error) {
  failure = error instanceof Error ? error.message : "La prueba E2E falló.";
} finally {
  for (const testCase of [newCase, existingCase]) {
    if (!testCase.userId) continue;
    if (testCase.accepted) {
      const { data: memberships } = await admin.from("company_memberships").select("id").eq("user_id", testCase.userId);
      const membershipId = testCase.membershipId ?? memberships?.[0]?.id;
      if (!membershipId) { failure ??= "La membresía aceptada no se encontró durante la limpieza."; continue; }
      const { response } = await ownerPost({ action: "deactivate", membershipId });
      if (response.status !== 200) failure ??= "No se pudo desactivar la membresía de prueba aceptada.";
    } else {
      if (testCase.invitationId) await ownerPost({ action: "revoke-invitation", invitationId: testCase.invitationId });
      await admin.from("profiles").delete().eq("id", testCase.userId);
      await admin.auth.admin.deleteUser(testCase.userId);
    }
  }
}

if (failure) {
  console.error(`INVITATION_E2E_FAILED: ${failure}`);
  process.exitCode = 1;
} else {
  console.log(JSON.stringify({ result: "passed", app_api: "local web route", mailpit: "local messages received", auth: "GoTrue verification, session, password login", database: "active role membership and one-time acceptance", test_accounts: results, cleanup: "accepted test memberships deactivated; immutable invitation/audit history retained" }, null, 2));
}
