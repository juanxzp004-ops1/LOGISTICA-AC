// Geocodifica los pedidos empresariales sin coordenadas usando OpenStreetMap (Nominatim).
// Convierte dirección+barrio+ciudad en latitud/longitud para la optimización de rutas.
// Uso: node scripts/geocode-orders.mjs
// Requiere apps/web/.env.local con NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function readEnvFile(contents) {
  const values = {};
  for (const line of contents.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    values[m[1]] = v;
  }
  return values;
}

const env = readEnvFile(await readFile(resolve(root, "apps/web/.env.local"), "utf8"));
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "logistica-ac-app/1.0 (juanxzp004@gmail.com)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rest(path, { method = "GET", body } = {}) {
  const r = await fetch(new URL(path, url), {
    method,
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const t = await r.text();
  let d; try { d = t ? JSON.parse(t) : null; } catch { d = null; }
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${t.slice(0, 200)}`);
  return d;
}

const orders = await rest("/rest/v1/business_orders?select=id,address,neighborhood,city&latitude=is.null");
console.log(`Pedidos por geocodificar: ${orders.length}\n`);

let ok = 0;
let failed = 0;
for (const order of orders) {
  const query = [order.address, order.neighborhood, order.city, "Colombia"].filter(Boolean).join(", ");
  try {
    const geo = await fetch(`${NOMINATIM}?q=${encodeURIComponent(query)}&format=json&limit=1&accept-language=es`, {
      headers: { "User-Agent": USER_AGENT },
    });
    const data = await geo.json();
    if (geo.ok && Array.isArray(data) && data.length > 0) {
      const latitude = parseFloat(data[0].lat);
      const longitude = parseFloat(data[0].lon);
      await rest(`/rest/v1/business_orders?id=eq.${order.id}`, { method: "PATCH", body: { latitude, longitude } });
      console.log(`OK   ${order.address} → ${latitude}, ${longitude}`);
      ok += 1;
    } else {
      console.log(`SIN RESULTADO  ${order.address} (${order.city})`);
      failed += 1;
    }
  } catch (e) {
    console.log(`ERROR  ${order.address}: ${e.message}`);
    failed += 1;
  }
  await sleep(1100); // Nominatim: máximo 1 solicitud por segundo
}

console.log(`\nTerminado. ${ok} geocodificados, ${failed} sin resultado o con error.`);
