import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServerClient } from "@supabase/ssr";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const email = "propietario.demo@logistica-ac.local";

function parse(contents) {
  return Object.fromEntries(contents.split(/\r?\n/).flatMap((line) => {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) return [];
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    return [[match[1], value]];
  }));
}

const env = parse(await readFile(resolve(root, "apps/web/.env.local"), "utf8"));
const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? "");
if (!(["127.0.0.1", "localhost"].includes(url.hostname) && url.port === "54321")) throw new Error("Supabase no apunta a loopback local.");
const credentialLines = (await readFile(resolve(root, "docs/credenciales-locales.txt"), "utf8")).split(/\r?\n/);
const password = credentialLines.find((line) => line.startsWith("Contraseña: "))?.slice("Contraseña: ".length);
if (!password) throw new Error("No se encontró la contraseña local en el archivo protegido.");

const cookies = new Map();
const client = createServerClient(url.origin, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
  cookies: {
    getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
    setAll: (items) => { for (const { name, value } of items) cookies.set(name, value); },
  },
});
const { data, error } = await client.auth.signInWithPassword({ email, password });
if (error || !data.session) throw new Error("El inicio de sesión SSR para verificar rutas falló.");
const cookieHeader = [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
const results = {};
const managementResponse = await fetch("http://127.0.0.1:3000/api/company-management", {
  headers: { Cookie: cookieHeader },
  redirect: "manual",
});
const managementData = await managementResponse.json();
results.management_api = {
  status: managementResponse.status,
  error: managementData.error ?? null,
  company_name: managementData.company?.name ?? null,
  member_count: Array.isArray(managementData.members) ? managementData.members.length : null,
  invitation_count: Array.isArray(managementData.invitations) ? managementData.invitations.length : null,
  event_count: Array.isArray(managementData.events) ? managementData.events.length : null,
};
for (const path of ["/panel", "/panel/gestion", "/panel/pedidos"]) {
  const response = await fetch(`http://127.0.0.1:3000${path}`, {
    headers: { Cookie: cookieHeader },
    redirect: "manual",
  });
  results[path] = response.status;
  await response.body?.cancel();
}
await client.auth.signOut();
if (["/panel", "/panel/gestion", "/panel/pedidos"].some((path) => results[path] !== 200)) throw new Error(`Una o más rutas protegidas no devolvieron HTTP 200: ${JSON.stringify(results)}`);
console.log(JSON.stringify({ result: "routes_accessible", base_url: "http://127.0.0.1:3000", authenticated_routes: results }, null, 2));
