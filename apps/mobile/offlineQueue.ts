import AsyncStorage from "@react-native-async-storage/async-storage";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@logistica-ac/shared";
import { sendLocationPing, mapPremiumError, type PremiumError } from "./liveTracking";

export type QueuedPing = { orderId: string; lat: number; lng: number; recordedAt: number };

const KEY = "logistica:offline-pings";
const MAX_QUEUE = 200;
const MAX_AGE_MS = 20 * 60 * 1000; // 20 min

// Detecta fallos de red (para encolar y reintentar luego).
export function isNetworkError(error: unknown): boolean {
  const msg =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : "";
  return /network request failed|failed to fetch|networkerror|econnrefused|connection refused|timeout|timed out|offline|no internet|unreachable/i.test(msg);
}

async function read(): Promise<QueuedPing[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is QueuedPing =>
        p &&
        typeof p === "object" &&
        typeof p.orderId === "string" &&
        typeof p.lat === "number" &&
        typeof p.lng === "number" &&
        typeof p.recordedAt === "number",
    );
  } catch {
    return [];
  }
}

async function write(list: QueuedPing[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_QUEUE)));
  } catch {
    // best-effort: si no se puede persistir, no debe romper el envío.
  }
}

export async function enqueueOfflinePing(ping: QueuedPing): Promise<void> {
  const list = await read();
  list.push(ping);
  await write(list);
}

export async function clearOfflinePings(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // best-effort
  }
}

// Reintenta los pings pendientes (en orden), descartando los vencidos o de
// pedidos que ya no están en tránsito. Devuelve PremiumError si el backend
// bloquea por suscripción/feature; en ese caso limpia la cola.
export async function flushOfflinePings(
  client: SupabaseClient<Database>,
  activeOrderIds: Set<string>,
): Promise<PremiumError | null> {
  const raw = await read();
  const now = Date.now();
  const pending = raw.filter((p) => now - p.recordedAt <= MAX_AGE_MS && activeOrderIds.has(p.orderId));
  const remaining: QueuedPing[] = [];
  for (const p of pending) {
    try {
      await sendLocationPing(client, p.orderId, p.lat, p.lng);
    } catch (error) {
      const premium = mapPremiumError(error);
      if (premium) {
        await clearOfflinePings();
        return premium;
      }
      if (isNetworkError(error)) {
        remaining.push(p); // sigue sin red: se reintentará en el próximo ciclo
      }
      // otros errores (coordenadas inválidas, sin asignación, etc.) se descartan.
    }
  }
  await write(remaining);
  return null;
}
