import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@logistica-ac/shared";

// Las RPCs nuevas aún no están en el tipo generado `Database`; se usa un tipo laxo.
type LooseClient = SupabaseClient<any>;

export type PremiumError = { code: "SUBSCRIPTION_REQUIRED" | "FEATURE_LOCKED"; message: string };

// Traduce el error de una RPC protegida a un código claro para mostrar el paywall.
export function mapPremiumError(error: unknown): PremiumError | null {
  const msg =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : "";
  if (msg.startsWith("SUBSCRIPTION_REQUIRED")) {
    return { code: "SUBSCRIPTION_REQUIRED", message: "Tu empresa no tiene una suscripción activa." };
  }
  if (msg.startsWith("FEATURE_LOCKED")) {
    return { code: "FEATURE_LOCKED", message: "Esta función requiere el Plan Pro." };
  }
  return null;
}

// Envía un ping de ubicación para un pedido (gated por live_tracking en el servidor).
export async function sendLocationPing(
  client: SupabaseClient<Database>,
  orderId: string,
  lat: number,
  lng: number,
): Promise<void> {
  const { error } = await (client as unknown as LooseClient).rpc("insert_order_location_ping", { p_order_id: orderId, p_lat: lat, p_lng: lng });
  if (error) throw error;
}

// Se suscribe (Realtime) a cambios en los pedidos de una empresa.
// Integración: en OrdersScreen, sustituir el refresco manual por esta suscripción
// cuando corresponda, manteniendo el fallback de refresco.
export function subscribeToCompanyOrders(
  client: SupabaseClient<Database>,
  companyId: string,
  onUpdate: () => void,
): { unsubscribe: () => void } {
  const channel = client
    .channel(`orders:${companyId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "business_orders", filter: `company_id=eq.${companyId}` },
      () => onUpdate(),
    )
    .subscribe();
  return { unsubscribe: () => { void client.removeChannel(channel); } };
}
