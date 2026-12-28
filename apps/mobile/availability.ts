import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@logistica-ac/shared";
import type { Coordinates } from "./route";

// Disponibilidad del domiciliario (Activo/Inactivo), persistida en backend.
export function useCourierAvailability(client: SupabaseClient<Database> | null, enabled: boolean) {
  const [isActive, setIsActive] = useState(true);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    if (!client || !enabled) { setIsActive(true); return; }
    let active = true;
    void (async () => {
      const { data, error } = await (client as any).rpc("courier_is_available");
      if (active && !error) setIsActive(Boolean(data));
    })();
    return () => { active = false; };
  }, [client, enabled]);

  async function toggle() {
    if (!client || !enabled || toggling) return;
    setToggling(true);
    const next = isActive ? "unavailable" : "available";
    const { error } = await (client as any).rpc("set_my_courier_activity", { p_state: next });
    setToggling(false);
    if (!error) setIsActive(next === "available");
  }

  return { isActive, toggling, toggle };
}

// Envía la ubicación GPS en tiempo real mientras el domiciliario está Activo
// (independiente de tener pedidos). Se detiene al quedar Inactivo.
export function useCourierLocationTracking(client: SupabaseClient<Database> | null, enabled: boolean, isActive: boolean, coords: Coordinates | null) {
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (!client || !enabled || !isActive || !coords) return;
    const send = async () => {
      try {
        await (client as any).rpc("insert_courier_location", { p_lat: coords.latitude, p_lng: coords.longitude });
      } catch { /* sin conexión o error no crítico */ }
    };
    void send();
    timerRef.current = setInterval(send, 15000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); timerRef.current = null; };
  }, [client, enabled, isActive, coords?.latitude, coords?.longitude]);
}
