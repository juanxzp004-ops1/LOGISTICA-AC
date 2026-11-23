import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { getAccountExperience } from "@logistica-ac/shared";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dockerCandidates = [
  "C:\\Users\\palac\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker.exe",
  "docker.exe",
];
const docker = dockerCandidates.find((candidate) => candidate.includes("\\") ? existsSync(candidate) : true);
const prefix = `auth-local-${randomUUID()}`;
const users = new Map();
const companyId = randomUUID();
const password = randomBytes(24).toString("base64url") + "aA1!";
let databaseReady = false;
let testCount = 0;

function assert(condition, message) {
  testCount += 1;
  if (!condition) throw new Error(`Prueba ${testCount} falló: ${message}`);
  process.stdout.write(`OK ${testCount}: ${message}\n`);
}

function runSql(sql) {
  const ids = [...users.values()].map((user) => user.id).filter(Boolean);
  if (ids.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) throw new Error("Se rechazó un identificador de prueba inesperado.");
  try {
    return execFileSync(docker, [
      "exec", "supabase_db_LOGISTICA-AC", "psql", "-U", "postgres", "-d", "postgres",
      "-v", "ON_ERROR_STOP=1", "-A", "-t", "-c", sql,
    ], { cwd: root, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
  } catch {
    throw new Error("Falló una consulta de preparación o limpieza contra PostgreSQL local.");
  }
}

function sqlEmailArray() {
  const emails = [...users.values()].map((user) => user.email).filter(Boolean);
  return emails.length ? `ARRAY[${emails.map((email) => `'${email.replaceAll("'", "''")}'`).join(",")}]` : "ARRAY[]::text[]";
}

async function request(path, { method = "GET", body, token } = {}) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      apikey: anonKey,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* La prueba solo necesita validar el código HTTP. */ }
  return { response, data };
}

function readEnvOutput(output) {
  const entries = new Map();
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) entries.set(match[1], match[2].replace(/^"|"$/g, ""));
  }
  return entries;
}

function jwtClaims(token) {
  const encoded = token.split(".")[1];
  if (!encoded) throw new Error("Supabase no devolvió un JWT válido.");
  return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
}

function prepareLocalEnv(api, publicKey) {
  const webPath = join(root, "apps", "web", ".env.local");
  const mobilePath = join(root, "apps", "mobile", ".env");
  mkdirSync(dirname(webPath), { recursive: true });
  mkdirSync(dirname(mobilePath), { recursive: true });
  const emulatorUrl = new URL(api);
  emulatorUrl.hostname = "10.0.2.2";
  const localFiles = [
    [webPath, `NEXT_PUBLIC_SUPABASE_URL=${api}\nNEXT_PUBLIC_SUPABASE_ANON_KEY=${publicKey}\n`],
    [mobilePath, `EXPO_PUBLIC_SUPABASE_URL=${emulatorUrl.toString().replace(/\/$/, "")}\nEXPO_PUBLIC_SUPABASE_ANON_KEY=${publicKey}\n`],
  ];
  for (const [path, contents] of localFiles) {
    if (existsSync(path)) {
      const existingText = readFileSync(path, "utf8");
      const existing = new Map(existingText.split(/\r?\n/).filter((line) => line && !line.trim().startsWith("#") && line.includes("="))
        .map((line) => { const index = line.indexOf("="); return [line.slice(0, index).trim(), line.slice(index + 1).trim().replace(/^['"]|['"]$/g, "")]; }));
      const missing = [];
      for (const line of contents.trim().split(/\r?\n/)) {
        const index = line.indexOf("=");
        const key = line.slice(0, index);
        const value = line.slice(index + 1);
        if (existing.has(key) && existing.get(key) !== value) throw new Error("Un valor local requerido no coincide; el archivo se conservó sin modificar.");
        if (!existing.has(key)) missing.push(line);
      }
      if (missing.length) writeFileSync(path, `${existingText}${existingText.endsWith("\n") ? "" : "\n"}${missing.join("\n")}\n`, { flag: "a", mode: 0o600 });
    } else {
      writeFileSync(path, contents, { flag: "wx", mode: 0o600 });
    }
  }
}

async function signUp(label) {
  const email = `${prefix}.${label}@auth.invalid`;
  users.set(label, { id: null, email });
  const { response, data } = await request("/auth/v1/signup", {
    method: "POST",
    body: {
      email,
      password,
      data: {
        display_name: `Cuenta temporal ${label}`,
        ...(label === "personal" ? { account_type: "business", role: "owner", company_id: randomUUID() } : {}),
      },
    },
  });
  const returnedUser = data?.user ?? (data?.id ? data : null);
  if (returnedUser?.id) {
    users.set(label, {
      id: returnedUser.id,
      email,
      accessToken: data?.session?.access_token ?? data?.access_token,
      refreshToken: data?.session?.refresh_token ?? data?.refresh_token,
    });
  }
  if (!response.ok || !returnedUser?.id) {
    throw new Error(`GoTrue respondió al registro temporal ${label} sin una identidad utilizable (HTTP ${response.status}; campos: ${Object.keys(data ?? {}).join(", ")}).`);
  }
  const user = users.get(label);
  return user;
}

async function signIn(label) {
  const user = users.get(label);
  const { response, data } = await request("/auth/v1/token?grant_type=password", {
    method: "POST", body: { email: user.email, password },
  });
  return { response, data };
}

async function cleanup() {
  const emails = sqlEmailArray();
  const cleanupSql = `
    delete from public.company_memberships where user_id in (select id from auth.users where email = any(${emails}));
    delete from public.companies where id = '${companyId}'::uuid;
    delete from public.profiles where id in (select id from auth.users where email = any(${emails}));
    delete from auth.users where email = any(${emails});`;
  if (databaseReady || users.size) runSql(cleanupSql);
}

let apiUrl;
let anonKey;
try {
  const status = execFileSync("cmd.exe", ["/d", "/s", "/c", "npx.cmd supabase status --output env"], {
    cwd: root,
    stdio: ["ignore", "pipe", "ignore"],
    encoding: "utf8",
    env: {
      ...process.env,
      SUPABASE_TELEMETRY_DISABLED: "1",
      SUPABASE_HOME: join(root, ".supabase-local"),
    },
  });
  const local = readEnvOutput(status);
  apiUrl = local.get("API_URL") ?? local.get("SUPABASE_URL");
  anonKey = local.get("ANON_KEY") ?? local.get("PUBLISHABLE_KEY");
  if (!apiUrl || !anonKey) throw new Error("La CLI local no devolvió la URL y clave pública esperadas.");
  const host = new URL(apiUrl).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error("Se rechazó una URL que no es local.");
  prepareLocalEnv(apiUrl, anonKey);

  for (const role of ["personal", "owner", "admin", "courier", "no-company", "inactive"]) await signUp(role);
  assert([...users.values()].every((user) => !!user.id), "se crearon seis identidades temporales solo en GoTrue local");
  const publicProfileType = runSql(`select account_type::text from public.profiles where id='${users.get("personal").id}'::uuid;`).trim();
  assert(publicProfileType === "natural_person", "el registro público no permite autoasignarse perfil empresarial ni rol");
  assert(getAccountExperience("business", "owner") === "business_web" && getAccountExperience("business", "admin") === "business_web",
    "la matriz compartida dirige propietario y administrador a la web");
  assert(getAccountExperience("business", "courier") === "courier_mobile", "la matriz compartida dirige al domiciliario a Android");
  assert(getAccountExperience("natural_person") === "personal_mobile", "la matriz compartida dirige a la persona natural a Android");
  assert(getAccountExperience("business") === "access_denied", "la matriz compartida deniega empresas sin rol reconocido");

  const [owner, admin, courier, noCompany] = ["owner", "admin", "courier", "no-company"].map((name) => users.get(name));
  const allIds = [owner.id, admin.id, courier.id, noCompany.id].map((id) => `'${id}'::uuid`).join(",");
  runSql(`
    update public.profiles set account_type='business' where id in (${allIds});
    insert into public.companies(id,name,created_by) values ('${companyId}'::uuid,'Empresa temporal Auth','${owner.id}'::uuid);
    insert into public.company_memberships(company_id,user_id,role,created_by) values
      ('${companyId}'::uuid,'${owner.id}'::uuid,'owner','${owner.id}'::uuid),
      ('${companyId}'::uuid,'${admin.id}'::uuid,'admin','${owner.id}'::uuid),
      ('${companyId}'::uuid,'${courier.id}'::uuid,'courier','${owner.id}'::uuid);`);
  databaseReady = true;

  const loginRoles = [
    ["personal", "natural_person", "personal", null],
    ["owner", "business", "owner", companyId],
    ["admin", "business", "admin", companyId],
    ["courier", "business", "courier", companyId],
  ];
  for (const [label, accountType, role, expectedCompany] of loginRoles) {
    const { response, data } = await signIn(label);
    assert(response.ok && !!data?.access_token, `GoTrue emite una sesión válida para ${label}`);
    const claim = jwtClaims(data.access_token)?.app_metadata?.logistica;
    assert(claim?.profile_id === users.get(label).id && claim?.account_type === accountType && claim?.role === role && (claim?.company_id ?? null) === expectedCompany,
      `JWT de ${label} refleja perfil, rol y empresa esperados`);
    users.get(label).accessToken = data.access_token;
    users.get(label).refreshToken = data.refresh_token;
  }

  const clientAuth = createClient(apiUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const sdkLogin = await clientAuth.auth.signInWithPassword({ email: users.get("personal").email, password });
  assert(!sdkLogin.error && !!sdkLogin.data.session, "cliente Supabase JS conserva la sesión iniciada durante el flujo");
  const sdkSignOut = await clientAuth.auth.signOut({ scope: "local" });
  assert(!sdkSignOut.error, "cliente Supabase JS completa el cierre de sesión local");
  const afterSignOut = await clientAuth.auth.getSession();
  assert(!afterSignOut.data.session, "el cliente elimina su sesión local después del cierre");

  const deniedCompany = await signIn("no-company");
  assert(!deniedCompany.response.ok, "GoTrue rechaza cuenta empresarial sin membresía activa");

  const suspendedUser = users.get("owner");
  runSql(`update public.companies set status='suspended' where id='${companyId}'::uuid;`);
  const suspendedLogin = await signIn("owner");
  assert(!suspendedLogin.response.ok, "GoTrue rechaza membresía de empresa suspendida");
  const companyRead = await request(`/rest/v1/companies?id=eq.${companyId}&select=id`, { token: suspendedUser.accessToken });
  assert(companyRead.response.ok && Array.isArray(companyRead.data) && companyRead.data.length === 0,
    "RLS bloquea el acceso de una sesión anterior a empresa suspendida");

  const inactive = users.get("inactive");
  const beforeDeactivate = await signIn("inactive");
  assert(beforeDeactivate.response.ok && !!beforeDeactivate.data?.access_token, "cuenta activa inicia sesión antes de desactivarse");
  inactive.accessToken = beforeDeactivate.data.access_token;
  inactive.refreshToken = beforeDeactivate.data.refresh_token;
  runSql(`update public.profiles set is_active=false where id='${inactive.id}'::uuid;`);
  const inactiveLogin = await signIn("inactive");
  assert(!inactiveLogin.response.ok, "GoTrue rechaza un nuevo inicio tras desactivar el perfil");
  const oldSessionRead = await request(`/rest/v1/profiles?id=eq.${inactive.id}&select=id`, { token: inactive.accessToken });
  assert(oldSessionRead.response.ok && Array.isArray(oldSessionRead.data) && oldSessionRead.data.length === 0,
    "RLS bloquea la lectura del perfil usando el JWT emitido antes de desactivar");
  const refresh = await request("/auth/v1/token?grant_type=refresh_token", {
    method: "POST", body: { refresh_token: inactive.refreshToken },
  });
  assert(!refresh.response.ok, "GoTrue rechaza renovar una sesión de perfil desactivado");
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : "Falló la prueba local de autenticación."}\n`);
  process.exitCode = 1;
} finally {
  try {
    await cleanup();
    if (users.size) process.stdout.write("Limpieza completada: perfiles, membresía, empresa y usuarios temporales eliminados.\n");
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "No fue posible limpiar las cuentas temporales."}\n`);
    process.exitCode = 1;
  }
}

if (process.exitCode !== 1) process.stdout.write(`Resultado GoTrue local: ${testCount} comprobaciones aprobadas.\n`);
