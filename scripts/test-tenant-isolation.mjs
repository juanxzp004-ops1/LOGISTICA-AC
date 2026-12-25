// Pruebas de aislamiento entre empresas (Etapa 1).
//
// Requiere la migración 202612260001_tenant_isolation_hardening.sql aplicada y
// el Supabase LOCAL en ejecución (`supabase start`). Se ejecuta igual que las
// demás pruebas locales:
//
//   node scripts/test-tenant-isolation.mjs
//
// Crea cuentas temporales (empresa A y B, con propietario y domiciliario cada
// una) y verifica, a través de PostgREST con el JWT de cada usuario, que:
//   * un domiciliario solo lee los pedidos que tiene asignados AHORA (no los
//     de otra empresa ni los no asignados ni los ya reasignados);
//   * no se puede asignar a un pedido un domiciliario de otra empresa;
//   * register_push_token graba el company_id de la membresía activa;
//   * un domiciliario desactivado no inicia sesión, no registra token y no
//     cambia el estado de un pedido;
//   * la invitación a un correo ya vinculado falla con mensaje genérico.

import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dockerCandidates = [
  "C:\\Users\\palac\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker.exe",
  "docker.exe",
];
const docker = dockerCandidates.find((candidate) => candidate.includes("\\") ? existsSync(candidate) : true);
const prefix = `tenant-iso-${randomUUID()}`;
const password = randomBytes(24).toString("base64url") + "aA1!";
const companyA = randomUUID();
const companyB = randomUUID();
const orderA1 = randomUUID();
const orderA2 = randomUUID();
const orderB1 = randomUUID();
const users = new Map();
let testCount = 0;
let databaseReady = false;

function assert(condition, message) {
  testCount += 1;
  if (!condition) throw new Error(`Prueba ${testCount} falló: ${message}`);
  process.stdout.write(`OK ${testCount}: ${message}\n`);
}

function runSql(sql) {
  try {
    return execFileSync(docker, [
      "exec", "supabase_db_LOGISTICA-AC", "psql", "-U", "postgres", "-d", "postgres",
      "-v", "ON_ERROR_STOP=1", "-A", "-t", "-c", sql,
    ], { cwd: root, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
  } catch (error) {
    const detail = error?.stderr ? String(error.stderr).replace(/\x1b\[[0-9;]*m/g, "").trim() : "";
    throw new Error("Falló una consulta de preparación o limpieza contra PostgreSQL local." + (detail ? `\n${detail}` : `\n${error?.message ?? ""}`));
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
  try { data = text ? JSON.parse(text) : null; } catch { /* Solo interesa el código HTTP y, si hay, el mensaje. */ }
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

async function signUp(label) {
  const email = `${prefix}.${label}@auth.invalid`;
  users.set(label, { id: null, email });
  const { response, data } = await request("/auth/v1/signup", {
    method: "POST",
    body: { email, password, data: { display_name: `Temporal ${label}` } },
  });
  const returnedUser = data?.user ?? (data?.id ? data : null);
  if (!response.ok || !returnedUser?.id) {
    throw new Error(`GoTrue no devolvió una identidad para ${label} (HTTP ${response.status}).`);
  }
  users.set(label, { ...users.get(label), id: returnedUser.id });
  return users.get(label);
}

async function signIn(label) {
  const user = users.get(label);
  return request("/auth/v1/token?grant_type=password", {
    method: "POST", body: { email: user.email, password },
  });
}

async function cleanup() {
  const tempIds = `select id from auth.users where email like '${prefix}%@auth.invalid'`;
  const cleanupSql = `
    delete from public.business_order_assignments where company_id in ('${companyA}'::uuid, '${companyB}'::uuid);
    delete from public.business_order_events where company_id in ('${companyA}'::uuid, '${companyB}'::uuid);
    delete from public.business_orders where company_id in ('${companyA}'::uuid, '${companyB}'::uuid);
    delete from public.push_tokens where user_id in (${tempIds});
    delete from public.courier_activity where membership_id in (select id from public.company_memberships where user_id in (${tempIds}));
    delete from public.courier_details where membership_id in (select id from public.company_memberships where user_id in (${tempIds}));
    delete from public.company_membership_events where company_id in ('${companyA}'::uuid, '${companyB}'::uuid);
    delete from public.company_invitation_events where invitation_id in (select id from public.company_invitations where company_id in ('${companyA}'::uuid, '${companyB}'::uuid));
    delete from public.company_invitations where company_id in ('${companyA}'::uuid, '${companyB}'::uuid);
    delete from public.company_memberships where user_id in (${tempIds});
    delete from public.companies where id in ('${companyA}'::uuid, '${companyB}'::uuid);
    delete from public.profiles where id in (${tempIds});
    delete from auth.users where id in (${tempIds});`;
  if (databaseReady || users.size) runSql(cleanupSql);
}

let apiUrl;
let anonKey;
try {
  const status = execFileSync("cmd.exe", ["/d", "/s", "/c", "npx.cmd supabase status --output env"], {
    cwd: root,
    stdio: ["ignore", "pipe", "ignore"],
    encoding: "utf8",
    env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: "1", SUPABASE_HOME: join(root, ".supabase-local") },
  });
  const local = readEnvOutput(status);
  apiUrl = local.get("API_URL") ?? local.get("SUPABASE_URL");
  anonKey = local.get("ANON_KEY") ?? local.get("PUBLISHABLE_KEY");
  if (!apiUrl || !anonKey) throw new Error("La CLI local no devolvió la URL y clave pública esperadas.");
  const host = new URL(apiUrl).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error("Se rechazó una URL que no es local.");

  for (const label of ["ownerA", "courierA", "ownerB", "courierB"]) await signUp(label);
  assert([...users.values()].every((user) => !!user.id), "se crearon cuatro identidades temporales solo en GoTrue local");

  const [ownerA, courierA, ownerB, courierB] = ["ownerA", "courierA", "ownerB", "courierB"].map((label) => users.get(label));
  runSql(`
    update public.profiles set account_type='business' where id in ('${ownerA.id}','${courierA.id}','${ownerB.id}','${courierB.id}');
    insert into public.companies(id,name,created_by) values
      ('${companyA}','Empresa temporal A','${ownerA.id}'),
      ('${companyB}','Empresa temporal B','${ownerB.id}');
    insert into public.company_memberships(company_id,user_id,role,created_by) values
      ('${companyA}','${ownerA.id}','owner','${ownerA.id}'),
      ('${companyA}','${courierA.id}','courier','${ownerA.id}'),
      ('${companyB}','${ownerB.id}','owner','${ownerB.id}'),
      ('${companyB}','${courierB.id}','courier','${ownerB.id}');
    insert into public.business_orders(id,company_id,customer_name,customer_phone,address,city,description,created_by,updated_by) values
      ('${orderA1}','${companyA}','Cliente A1','3000000001','Calle A 1','Medellín','Pedido A1','${ownerA.id}','${ownerA.id}'),
      ('${orderA2}','${companyA}','Cliente A2','3000000002','Calle A 2','Medellín','Pedido A2','${ownerA.id}','${ownerA.id}'),
      ('${orderB1}','${companyB}','Cliente B1','3000000003','Calle B 1','Bogotá','Pedido B1','${ownerB.id}','${ownerB.id}');
    insert into public.business_order_assignments(company_id,order_id,courier_membership_id,assigned_by) values
      ('${companyA}','${orderA1}',(select id from public.company_memberships where user_id='${courierA.id}'),'${ownerA.id}'),
      ('${companyB}','${orderB1}',(select id from public.company_memberships where user_id='${courierB.id}'),'${ownerB.id}');
  `);
  databaseReady = true;

  const courierASession = await signIn("courierA");
  assert(courierASession.response.ok && !!courierASession.data?.access_token, "el domiciliario A obtiene sesión");
  const courierBSession = await signIn("courierB");
  assert(courierBSession.response.ok && !!courierBSession.data?.access_token, "el domiciliario B obtiene sesión");
  const ownerASession = await signIn("ownerA");
  assert(ownerASession.response.ok && !!ownerASession.data?.access_token, "el propietario A obtiene sesión");

  const tokenA = courierASession.data.access_token;
  const tokenB = courierBSession.data.access_token;
  const tokenOwnerA = ownerASession.data.access_token;

  const ordersFor = async (token) => {
    const { response, data } = await request("/rest/v1/business_orders?select=id", { token });
    return { response, ids: Array.isArray(data) ? data.map((row) => row.id).sort() : [] };
  };

  // 1) El domiciliario A solo ve su pedido asignado (no el no asignado ni el de B).
  const aVisible = await ordersFor(tokenA);
  assert(aVisible.response.ok && JSON.stringify(aVisible.ids) === JSON.stringify([orderA1].sort()),
    "el domiciliario A solo lee su pedido asignado actual");

  // 2) El domiciliario B solo ve su pedido de la empresa B.
  const bVisible = await ordersFor(tokenB);
  assert(bVisible.response.ok && JSON.stringify(bVisible.ids) === JSON.stringify([orderB1].sort()),
    "el domiciliario B solo lee su pedido de la empresa B");

  // 3) M1: al cerrar la asignación del pedido A1, el domiciliario A deja de verlo.
  runSql(`update public.business_order_assignments set ended_at=now(), ended_by='${ownerA.id}'::uuid, end_reason='reassigned' where order_id='${orderA1}'::uuid and ended_at is null;`);
  const aAfterReassign = await ordersFor(tokenA);
  assert(aAfterReassign.response.ok && aAfterReassign.ids.length === 0,
    "el domiciliario A deja de ver el pedido después de perder la asignación");

  // 4) No se puede asignar al pedido A2 un domiciliario de la empresa B.
  const courierBMembership = runSql(`select id from public.company_memberships where user_id='${courierB.id}'::uuid;`).trim();
  const crossAssign = await request("/rest/v1/rpc/assign_courier", {
    method: "POST", token: tokenOwnerA, body: { p_order: orderA2, p_courier_membership: courierBMembership },
  });
  assert(!crossAssign.response.ok, "asignar un domiciliario de otra empresa es rechazado");

  // 5) register_push_token graba el company_id de la membresía activa.
  const pushTokenB = `ExponentPushToken[${randomBytes(16).toString("hex")}]`;
  const regB = await request("/rest/v1/rpc/register_push_token", {
    method: "POST", token: tokenB, body: { p_expo_push_token: pushTokenB, p_platform: "android" },
  });
  assert(regB.response.ok, "el domiciliario B registra su token de push");
  const storedCompany = runSql(`select company_id::text from public.push_tokens where expo_push_token='${pushTokenB}';`).trim();
  assert(storedCompany === companyB, "el token de push del domiciliario B queda marcado con su empresa B");

  // 6) Desactivar al domiciliario B (mismo efecto final que deactivate_courier):
  //    sin sesión, sin token y sin cambio de estado.
  runSql(`update public.company_memberships set is_active=false where user_id='${courierB.id}'; update public.profiles set is_active=false where id='${courierB.id}';`);
  const bLoginAfter = await signIn("courierB");
  assert(!bLoginAfter.response.ok, "el domiciliario desactivado no puede iniciar sesión");
  const bTokenAfter = await request("/rest/v1/rpc/register_push_token", {
    method: "POST", token: tokenB, body: { p_expo_push_token: `ExponentPushToken[${randomBytes(16).toString("hex")}]`, p_platform: "android" },
  });
  assert(!bTokenAfter.response.ok, "el domiciliario desactivado no puede registrar token de push");
  const bStatus = await request("/rest/v1/rpc/set_business_order_status", {
    method: "POST", token: tokenB, body: { p_order: orderB1, p_status: "picked_up" },
  });
  assert(!bStatus.response.ok, "el domiciliario desactivado no puede cambiar el estado de un pedido");

  // 7) Anti-enumeración: invitar un correo ya vinculado devuelve mensaje genérico.
  const invite = await request("/rest/v1/rpc/create_company_invitation", {
    method: "POST", token: tokenOwnerA, body: { p_email: courierB.email, p_role: "courier" },
  });
  const inviteMessage = typeof invite.data?.message === "string" ? invite.data.message : "";
  assert(!invite.response.ok, "la invitación a un correo ya vinculado es rechazada");
  assert(!/empresa|pedidos personales/i.test(inviteMessage), "el rechazo no revela si el correo pertenece a otra empresa");
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : "Falló la prueba de aislamiento entre empresas."}\n`);
  process.exitCode = 1;
} finally {
  try {
    await cleanup();
    if (users.size) process.stdout.write("Limpieza completada: pedidos, asignaciones, membresías, empresas y usuarios temporales eliminados.\n");
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "No fue posible limpiar las cuentas temporales."}\n`);
    process.exitCode = 1;
  }
}

if (process.exitCode !== 1) process.stdout.write(`Resultado aislamiento local: ${testCount} comprobaciones aprobadas.\n`);
