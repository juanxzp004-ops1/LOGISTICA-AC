"use client";

import { useEffect } from "react";
import { getSupabaseBrowserClient } from "./supabase";

export type LocationPing = {
  order_id: string;
  company_id: string;
  courier_profile_id: string;
  lat: number;
  lng: number;
  recorded_at: string;
};

// Se suscribe a pings de ubicación de una empresa SOLO cuando live_tracking está
// activo. Si la feature no está activa, no abre canal (fallback: refresco manual).
export function useOrderLocationRealtime(
  companyId: string | null,
  liveTracking: boolean,
  onPing: (ping: LocationPing) => void,
) {
  useEffect(() => {
    if (!companyId || !liveTracking) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`location:${companyId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "order_location_pings", filter: `company_id=eq.${companyId}` },
        (payload) => onPing(payload.new as LocationPing),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [companyId, liveTracking, onPing]);
}
