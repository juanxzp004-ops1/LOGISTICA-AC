// Utilidades puras de formato del Dashboard (sin React ni estado).

export type Metrics = {
  total: number;
  delivered: number;
  inTransit: number;
  issues: number;
  pending: number;
  cancelled: number;
  efficiency: number | null;
  avgTime: number | null;
  hourly: number[];
};

export const CHART_SLOTS = ["00:00", "03:00", "06:00", "09:00", "12:00", "15:00", "18:00", "21:00"];

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("es-CO").format(Math.round(Number(value) || 0));
}

export function formatCompact(value: number): string {
  const number = Number(value) || 0;
  if (Math.abs(number) >= 1000000) return `${(number / 1000000).toLocaleString("es-CO", { maximumFractionDigits: 1 })}M`;
  if (Math.abs(number) >= 1000) return `${(number / 1000).toLocaleString("es-CO", { maximumFractionDigits: 1 })}k`;
  return formatNumber(Math.round(number));
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(Number(value) || 0);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function formatAgo(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `hace ${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return `hace ${Math.floor(hours / 24)} d`;
}

export function formatRelative(ms: number): string {
  const text = formatAgo(ms);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatMMSS(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character] as string
  ));
}

export function normalizeCity(city: string | null | undefined): string {
  const raw = (city ?? "").trim();
  if (!raw) return "Sin ciudad";
  const lower = raw.toLowerCase();
  if (lower === "medellin" || lower === "medellín") return "Medellín";
  if (lower === "bogota" || lower === "bogotá") return "Bogotá";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}
