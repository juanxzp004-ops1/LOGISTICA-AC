import type { Metadata } from "next";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import BrandLogo from "@/components/brand-logo";

export const metadata: Metadata = { title: "Rastreo de pedido · LOGÍSTICA A&C" };

type TrackingEvent = { event_type: string; new_status: string | null; created_at: string };
type TrackingData = {
  error?: string;
  order_id?: string;
  status?: string;
  customer_name?: string;
  city?: string;
  updated_at?: string;
  events?: TrackingEvent[];
  last_location?: { lat: number; lng: number; recorded_at: string } | null;
};

const STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  picked_up: "Recogido",
  in_transit: "En tránsito",
  delivered: "Entregado",
  not_delivered: "No entregado",
  cancelled: "Cancelado",
};

const ERROR_LABELS: Record<string, string> = {
  LINK_INVALID: "El enlace no es válido.",
  LINK_REVOKED: "Este enlace fue revocado.",
  LINK_EXPIRED: "Este enlace expiró.",
  ORDER_NOT_FOUND: "El pedido ya no existe.",
};

export default async function RastreoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = getSupabaseAdminClient();
  const { data } = await admin.rpc("get_order_tracking", { p_token: token });
  const tracking = (data ?? {}) as TrackingData;

  const error = tracking.error ? (ERROR_LABELS[tracking.error] ?? "No se pudo cargar el rastreo.") : null;
  const statusLabel = tracking.status ? (STATUS_LABELS[tracking.status] ?? tracking.status) : "—";

  return (
    <main className="rp-shell">
      <div className="rp-card track-card">
        <div className="rp-brand">
          <span className="rp-brand-mark"><BrandLogo className="rp-brand-logo" /></span>
          <span className="rp-brand-name">LOGÍSTICA A&amp;C</span>
        </div>
        <h1 className="rp-title">Rastreo de pedido</h1>

        {error ? (
          <p className="rp-error" role="alert">{error}</p>
        ) : (
          <>
            <p className="rp-subtitle">Estado actual: <strong>{statusLabel}</strong></p>
            <div className="track-status">
              <span className="track-status-label">Cliente</span>
              <span className="track-status-value">{tracking.customer_name ?? "—"}</span>
              <span className="track-status-label">Ciudad</span>
              <span className="track-status-value">{tracking.city ?? "—"}</span>
              <span className="track-status-label">Última actualización</span>
              <span className="track-status-value">{tracking.updated_at ? new Date(tracking.updated_at).toLocaleString("es-CO") : "—"}</span>
            </div>

            {tracking.last_location && (
              <div className="track-location">
                <p className="rp-subtitle">Última ubicación</p>
                <p className="track-coords">{tracking.last_location.lat.toFixed(5)}, {tracking.last_location.lng.toFixed(5)} · {new Date(tracking.last_location.recorded_at).toLocaleString("es-CO")}</p>
              </div>
            )}

            {tracking.events && tracking.events.length > 0 && (
              <div className="track-events">
                <p className="rp-subtitle">Historial</p>
                <ul className="rp-check-list">
                  {tracking.events.map((event, index) => (
                    <li key={`${event.event_type}-${index}`} className="rp-check">
                      {event.new_status ? STATUS_LABELS[event.new_status] ?? event.new_status : event.event_type} · {new Date(event.created_at).toLocaleString("es-CO")}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
