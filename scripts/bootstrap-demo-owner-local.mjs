import { randomBytes } from "node:crypto";
import { chmod, open, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const email = "propietario.demo@logistica-ac.local";
const companyName = "LOGÍSTICA A&C DEMO";
const credentialPath = resolve(root, "docs/credenciales-locales.txt");

function readEnvFile(contents) {
  const values = {};
  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

const env = readEnvFile(await readFile(resolve(root, "apps/web/.env.local"), "utf8"));
const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? "");
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
if (!(["127.0.0.1", "localhost"].includes(url.hostname) && url.port === "54321")) {
  throw new Error("Se detuvo: la URL no corresponde a Supabase local en loopback:54321.");
}
if (!anonKey || !serviceKey) throw new Error("Faltan variables locales requeridas; no se hizo ningún cambio.");

async function request(path, { key = anonKey, bearer = key, method = "GET", body } = {}) {
  const response = await fetch(new URL(path, url), {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${bearer}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    const error = new Error(`Solicitud local rechazada (HTTP ${response.status}); respuesta omitida por seguridad.`);
    error.status = response.status;
    throw error;
  }
  return data;
}

const companies = await request(`/rest/v1/companies?select=id&name=eq.${encodeURIComponent(companyName)}`, { key: serviceKey });
const users = await request(`/auth/v1/admin/users?page=1&per_page=100`, { key: serviceKey });
const matchingUsers = (users?.users ?? []).filter((user) => user.email?.toLowerCase() === email.toLowerCase());
if (companies.length || matchingUsers.length) {
  throw new Error("Se detuvo sin cambios: ya existe la empresa o la cuenta objetivo; requiere verificación manual para evitar duplicados.");
}

const password = randomBytes(36).toString("base64url");
const credentialContent = [
  "LOGÍSTICA A&C — acceso administrativo local de demostración",
  `Correo: ${email}`,
  `Contraseña: ${password}`,
  "Inicio web: http://127.0.0.1:3000/",
  "Entorno: Supabase local",
  "",
].join("\n");
const credentialHandle = await open(credentialPath, "wx", 0o600);
try {
  await credentialHandle.writeFile(credentialContent, "utf8");
  await credentialHandle.sync();
} finally {
  await credentialHandle.close();
}
await chmod(credentialPath, 0o600).catch(() => {});

let createdAuthUser;
try {
  createdAuthUser = await request("/auth/v1/admin/users", {
    key: serviceKey,
    method: "POST",
    body: {
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: "Propietario de demostración" },
    },
  });
  const ownerId = createdAuthUser?.id;
  if (!ownerId) throw new Error("GoTrue no devolvió la identidad creada.");

  const companyId = await request("/rest/v1/rpc/create_company_with_owner", {
    key: serviceKey,
    method: "POST",
    body: { p_name: companyName, p_legal_name: null, p_owner: ownerId },
  });

  const signIn = await request("/auth/v1/token?grant_type=password", {
    key: anonKey,
    bearer: anonKey,
    method: "POST",
    body: { email, password },
  });
  if (!signIn?.access_token || !signIn?.user?.id) throw new Error("El inicio de sesión local no devolvió una sesión válida.");
  const payloadPart = signIn.access_token.split(".")[1];
  const claims = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
  const appClaims = claims.app_metadata?.logistica;
  const checks = {
    auth_login: signIn.user.id === ownerId,
    profile_claim: appClaims?.profile_id === ownerId,
    account_type_claim: appClaims?.account_type === "business",
    owner_role_claim: appClaims?.role === "owner",
    company_claim: appClaims?.company_id === companyId,
  };
  if (Object.values(checks).some((value) => !value)) throw new Error("Una comprobación de identidad o claims no coincidió.");

  const headers = { key: anonKey, bearer: signIn.access_token };
  const profileRows = await request(`/rest/v1/profiles?select=id,account_type,is_active&id=eq.${ownerId}`, headers);
  const membershipRows = await request(`/rest/v1/company_memberships?select=company_id,role,is_active&user_id=eq.${ownerId}`, headers);
  const companyRows = await request(`/rest/v1/companies?select=id,name,status&id=eq.${companyId}`, headers);
  checks.profile_active = profileRows.length === 1 && profileRows[0].is_active === true && profileRows[0].account_type === "business";
  checks.membership_active = membershipRows.length === 1 && membershipRows[0].is_active === true && membershipRows[0].role === "owner" && membershipRows[0].company_id === companyId;
  checks.company_active = companyRows.length === 1 && companyRows[0].status === "active" && companyRows[0].name === companyName;
  if (Object.values(checks).some((value) => !value)) throw new Error("Una comprobación de perfil, membresía o empresa no coincidió.");

  console.log(JSON.stringify({ result: "created_and_verified", email, company: companyName, local_api: url.origin, checks }, null, 2));
} catch (error) {
  console.error(`Proceso incompleto. La contraseña quedó guardada localmente para poder recuperar el estado. ${error.message}`);
  process.exitCode = 1;
}
