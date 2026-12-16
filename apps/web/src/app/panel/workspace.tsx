"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Database } from "@logistica-ac/shared";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Bell,
  Bike,
  Building2,
  Calendar,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Clock,
  ExternalLink,
  Filter,
  Info,
  Loader2,
  LocateFixed,
  LogOut,
  MapPin,
  Menu,
  Package,
  PackageCheck,
  Phone,
  Plus,
  RefreshCw,
  RotateCw,
  Route,
  Search,
  Settings,
  SlidersHorizontal,
  User,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase";

/* ============================================================
   Tipos y constantes
   ============================================================ */
type OrderRow = Database["public"]["Tables"]["business_orders"]["Row"];
type EventRow = Database["public"]["Tables"]["business_order_events"]["Row"];
type AssignmentRow = Pick<
  Database["public"]["Tables"]["business_order_assignments"]["Row"],
  "id" | "order_id" | "courier_membership_id" | "assigned_at" | "ended_at"
>;

type ActiveStatus = "pending" | "picked_up" | "in_transit" | "not_delivered";
type PeriodKey = "today" | "week" | "month" | "year" | "custom";
type TabKey = "riders" | "orders";
type OpenMenu = "notifications" | "profile" | "mobile" | null;
type ToastTone = "success" | "info" | "warning" | "error";

type Courier = {
  id: string;
  userId: string;
  name: string;
  phone: string | null;
  membershipActive: boolean;
  profileActive: boolean;
  employeeCode: string | null;
  createdAt: string;
  activity: { state: string | null; changedAt: string | null; note: string | null } | null;
};

type CompanyInfo = {
  id: string;
  name: string;
  legalName: string | null;
  status: string | null;
  createdAt: string;
  ownerName: string | null;
};

type ActorInfo = {
  id: string;
  email: string;
  displayName: string;
  role: "owner" | "admin";
};

type DashboardPayload = {
  actor: ActorInfo;
  company: CompanyInfo;
  couriers: Courier[];
  orders: OrderRow[];
  assignments: AssignmentRow[];
  events: EventRow[];
  generatedAt: string;
};

type OrderWithCoords = OrderRow & { latitude: number; longitude: number };

type ModalState =
  | { kind: "filters" }
  | { kind: "route"; courierId: string }
  | { kind: "contact"; courierId: string }
  | { kind: "unassigned"; orderId: string }
  | { kind: "profile" }
  | { kind: "preferences" }
  | { kind: "logout" }
  | null;

type ToastItem = { id: number; message: string; tone: ToastTone };

type NotificationItem = {
  id: string;
  icon: LucideIcon;
  tone: "amber" | "sky" | "emerald" | "brand";
  title: string;
  body: string;
  hint?: string;
  timestamp?: number;
};

type Metrics = {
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

type Props = {
  companyId: string;
  companyName: string;
  actorName: string;
  actorEmail: string;
  actorRole: "owner" | "admin";
};

const MAP_INTERVAL_MS = 240000; // 4 minutos
const ORDERS_INTERVAL_MS = 30000; // 30 segundos
const MIN_DATE = "2024-01-01";

const ACTIVE_STATUSES: readonly ActiveStatus[] = ["pending", "picked_up", "in_transit", "not_delivered"];

const STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  picked_up: "Recogido",
  in_transit: "En camino",
  delivered: "Entregado",
  not_delivered: "No entregado",
  cancelled: "Cancelado",
};

const STATUS_WEIGHT: Record<string, number> = {
  not_delivered: 0,
  in_transit: 1,
  picked_up: 2,
  pending: 3,
};

const ACTIVITY_LABELS: Record<string, string> = {
  available: "Disponible",
  busy: "Ocupado",
  unavailable: "No disponible",
};

const EVENT_LABELS: Record<string, string> = {
  created: "Pedido creado",
  edited: "Pedido editado",
  assigned: "Domiciliario asignado",
  reassigned: "Domiciliario reasignado",
  unassigned: "Domiciliario desasignado",
  status_changed: "Cambio de estado",
  cancelled: "Pedido cancelado",
};

const PERIOD_META: Record<PeriodKey, { label: string; suffix: string }> = {
  today: { label: "Hoy", suffix: "del Día" },
  week: { label: "Esta Semana", suffix: "de la Semana" },
  month: { label: "Mes", suffix: "del Mes" },
  year: { label: "Año", suffix: "del Año" },
  custom: { label: "Personalizado", suffix: "del Periodo" },
};

const PERIOD_KEYS: PeriodKey[] = ["today", "week", "month", "year", "custom"];
const PRESET_KEYS: Array<Exclude<PeriodKey, "custom">> = ["today", "week", "month", "year"];
const CHART_SLOTS = ["00:00", "03:00", "06:00", "09:00", "12:00", "15:00", "18:00", "21:00"];

const TOAST_ICONS: Record<ToastTone, LucideIcon> = {
  success: CheckCircle2,
  info: Info,
  warning: AlertTriangle,
  error: AlertCircle,
};

/* ============================================================
   Utilidades de fecha, formato y dominio
   ============================================================ */
function toInputDate(date: Date): string {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function fromInputDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

function localDateKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function getPresetRange(period: Exclude<PeriodKey, "custom">): { from: string; to: string } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (period === "today") return { from: toInputDate(today), to: toInputDate(today) };
  if (period === "week") {
    const weekday = today.getDay();
    const diffToMonday = (weekday + 6) % 7;
    return { from: toInputDate(addDays(today, -diffToMonday)), to: toInputDate(today) };
  }
  if (period === "month") {
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    return { from: toInputDate(firstDay), to: toInputDate(today) };
  }
  const firstDay = new Date(today.getFullYear(), 0, 1);
  return { from: toInputDate(firstDay), to: toInputDate(today) };
}

function formatRangeLabel(fromValue: string, toValue: string): string {
  if (!fromValue || !toValue) return "—";
  const from = fromInputDate(fromValue);
  const to = fromInputDate(toValue);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return "—";
  if (fromValue === toValue) {
    return from.toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });
  }
  const sameYear = from.getFullYear() === to.getFullYear();
  const fromLabel = from.toLocaleDateString(
    "es-CO",
    sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" },
  );
  const toLabel = to.toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });
  return `${fromLabel} – ${toLabel}`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("es-CO").format(Math.round(Number(value) || 0));
}

function formatCompact(value: number): string {
  const number = Number(value) || 0;
  if (Math.abs(number) >= 1000000) return `${(number / 1000000).toLocaleString("es-CO", { maximumFractionDigits: 1 })}M`;
  if (Math.abs(number) >= 1000) return `${(number / 1000).toLocaleString("es-CO", { maximumFractionDigits: 1 })}k`;
  return formatNumber(Math.round(number));
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(Number(value) || 0);
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function formatAgo(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `hace ${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return `hace ${Math.floor(hours / 24)} d`;
}

function formatRelative(ms: number): string {
  const text = formatAgo(ms);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatMMSS(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character] as string
  ));
}

function normalizeCity(city: string | null | undefined): string {
  const raw = (city ?? "").trim();
  if (!raw) return "Sin ciudad";
  const lower = raw.toLowerCase();
  if (lower === "medellin" || lower === "medellín") return "Medellín";
  if (lower === "bogota" || lower === "bogotá") return "Bogotá";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function isActiveStatus(status: string): status is ActiveStatus {
  return (ACTIVE_STATUSES as readonly string[]).includes(status);
}

function hasCoords(order: OrderRow): order is OrderWithCoords {
  return typeof order.latitude === "number" && Number.isFinite(order.latitude)
    && typeof order.longitude === "number" && Number.isFinite(order.longitude);
}

function statusTone(status: string): string {
  if (status === "delivered") return "is-emerald";
  if (status === "not_delivered") return "is-amber";
  if (status === "picked_up" || status === "in_transit") return "is-sky";
  if (status === "cancelled") return "is-rose";
  return "is-brand";
}

function orderCode(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`;
}

function getInitials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "—";
  return parts.slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function activityLabel(courier: Courier): string {
  const state = courier.activity?.state ?? "";
  return ACTIVITY_LABELS[state] ?? (state ? state : "Sin actividad");
}

function describeEvent(event: EventRow): string {
  if (event.event_type === "status_changed" && event.new_status) {
    return `Estado: ${STATUS_LABELS[event.new_status] ?? event.new_status}`;
  }
  return EVENT_LABELS[event.event_type] ?? "Actualización";
}

function buildDeliveredAtMap(events: EventRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const event of events) {
    if (event.new_status !== "delivered") continue;
    const time = new Date(event.created_at).getTime();
    if (!Number.isFinite(time)) continue;
    const current = map.get(event.order_id);
    if (current == null || time < current) map.set(event.order_id, time);
  }
  return map;
}

function chooseDefaultPeriod(orders: OrderRow[]): Exclude<PeriodKey, "custom"> {
  for (const key of PRESET_KEYS) {
    const range = getPresetRange(key);
    const hasOrders = orders.some((order) => {
      const dateKey = localDateKey(order.created_at);
      return dateKey >= range.from && dateKey <= range.to;
    });
    if (hasOrders) return key;
  }
  return "today";
}

function computeMetrics(orders: OrderRow[], events: EventRow[], from: string, to: string): Metrics {
  const empty: Metrics = {
    total: 0, delivered: 0, inTransit: 0, issues: 0, pending: 0, cancelled: 0,
    efficiency: null, avgTime: null, hourly: CHART_SLOTS.map(() => 0),
  };
  if (!from || !to) return empty;

  const inRange = orders.filter((order) => {
    const dateKey = localDateKey(order.created_at);
    return dateKey >= from && dateKey <= to;
  });

  const delivered = inRange.filter((order) => order.status === "delivered").length;
  const inTransit = inRange.filter((order) => order.status === "picked_up" || order.status === "in_transit").length;
  const issues = inRange.filter((order) => order.status === "not_delivered").length;
  const pending = inRange.filter((order) => order.status === "pending").length;
  const cancelled = inRange.filter((order) => order.status === "cancelled").length;
  const total = inRange.length;

  const finished = delivered + issues;
  const efficiency = finished > 0 ? Math.round((delivered / finished) * 1000) / 10 : null;

  const deliveredAt = buildDeliveredAtMap(events);
  const durations: number[] = [];
  for (const order of inRange) {
    if (order.status !== "delivered") continue;
    const deliveredTime = deliveredAt.get(order.id) ?? new Date(order.updated_at).getTime();
    const createdTime = new Date(order.created_at).getTime();
    if (!Number.isFinite(deliveredTime) || !Number.isFinite(createdTime)) continue;
    const minutes = (deliveredTime - createdTime) / 60000;
    if (minutes >= 0 && Number.isFinite(minutes)) durations.push(minutes);
  }
  const avgTime = durations.length
    ? Math.round(durations.reduce((sum, minutes) => sum + minutes, 0) / durations.length)
    : null;

  const hourly = CHART_SLOTS.map(() => 0);
  for (const order of inRange) {
    const hour = new Date(order.created_at).getHours();
    const slot = Math.min(CHART_SLOTS.length - 1, Math.max(0, Math.floor(hour / 3)));
    hourly[slot] += 1;
  }

  return { total, delivered, inTransit, issues, pending, cancelled, efficiency, avgTime, hourly };
}

function niceMax(value: number): number {
  if (!value || value <= 0) return 1;
  /* Para conteos pequeños, un máximo múltiplo de 4 deja las cuatro divisiones
     del eje en números enteros (p. ej. total 1 → eje 0, 1, 2, 3, 4). */
  if (value < 100) return Math.max(4, Math.ceil((value * 1.05) / 4) * 4);
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const multipliers = [1, 1.2, 1.5, 2, 2.4, 2.5, 3, 4, 5, 6, 8, 10, 12];
  const target = value * 1.05;
  for (const multiplier of multipliers) {
    const candidate = multiplier * magnitude;
    if (candidate >= target) return candidate;
  }
  return 10 * magnitude;
}

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (!points.length) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] || points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] || p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return path;
}

type CityGroup = { city: string; orders: OrderWithCoords[] };

function clusterByCity(orders: OrderWithCoords[]): {
  groups: CityGroup[];
  mainCity: string;
  mainOrders: OrderWithCoords[];
  otherCount: number;
  otherCities: string[];
} {
  const map = new Map<string, OrderWithCoords[]>();
  for (const order of orders) {
    const city = normalizeCity(order.city);
    const list = map.get(city) ?? [];
    list.push(order);
    map.set(city, list);
  }
  const groups = Array.from(map.entries())
    .map(([city, list]) => ({ city, orders: list }))
    .sort((a, b) => b.orders.length - a.orders.length || a.city.localeCompare(b.city));
  const main = groups[0];
  const others = groups.slice(1);
  return {
    groups,
    mainCity: main?.city ?? "Sin ciudad",
    mainOrders: main?.orders ?? [],
    otherCount: others.reduce((sum, group) => sum + group.orders.length, 0),
    otherCities: others.map((group) => group.city),
  };
}

/** Ordena las paradas geolocalizadas con vecino más cercano para dibujar una ruta legible. */
function buildRouteOrder(orders: OrderRow[]): OrderRow[] {
  const geo = orders.filter(hasCoords);
  const withoutCoords = orders.filter((order) => !hasCoords(order));
  if (geo.length <= 1) return [...geo, ...withoutCoords];
  const remaining = geo.slice();
  const route: OrderWithCoords[] = [remaining.shift() as OrderWithCoords];
  while (remaining.length) {
    const last = route[route.length - 1];
    let bestIndex = 0;
    let bestDistance = Infinity;
    remaining.forEach((candidate, index) => {
      const distance = (candidate.latitude - last.latitude) ** 2 + (candidate.longitude - last.longitude) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });
    route.push(remaining.splice(bestIndex, 1)[0]);
  }
  return [...route, ...withoutCoords];
}

function orderMatchesQuery(order: OrderRow, query: string, courier: Courier | null, includeCourier = true): boolean {
  if (!query) return true;
  const haystack = [
    order.id,
    orderCode(order.id),
    order.customer_name,
    order.customer_phone ?? "",
    order.address,
    order.neighborhood ?? "",
    order.city ?? "",
    normalizeCity(order.city),
    STATUS_LABELS[order.status] ?? order.status,
    ...(includeCourier ? [courier?.name ?? "", courier?.employeeCode ?? ""] : []),
  ].join(" ").toLowerCase();
  return haystack.includes(query);
}

function courierMatchesQuery(courier: Courier, ordersForCourier: OrderRow[], query: string): boolean {
  if (!query) return true;
  const haystack = [
    courier.name,
    courier.phone ?? "",
    courier.employeeCode ?? "",
    activityLabel(courier),
    ...ordersForCourier.flatMap((order) => [
      order.id,
      orderCode(order.id),
      order.customer_name,
      order.neighborhood ?? "",
      normalizeCity(order.city),
    ]),
  ].join(" ").toLowerCase();
  return haystack.includes(query);
}

function routeSummary(orders: OrderRow[]): string {
  if (!orders.length) return "Sin pedidos asignados";
  const cities = Array.from(new Set(orders.map((order) => normalizeCity(order.city))));
  const neighborhoods = Array.from(new Set(orders.map((order) => (order.neighborhood ?? "").trim()).filter(Boolean)));
  if (!neighborhoods.length) return cities.join(", ");
  const preview = neighborhoods.slice(0, 2).join(", ") + (neighborhoods.length > 2 ? ` +${neighborhoods.length - 2}` : "");
  return `${preview} · ${cities.join(", ")}`;
}

function orderPopupHtml(order: OrderRow, courier: Courier | null): string {
  return `
    <div class="d-popup">
      <div class="d-popup-code">${escapeHtml(orderCode(order.id))}</div>
      <div class="d-popup-customer">${escapeHtml(order.customer_name)}</div>
      <div class="d-popup-row"><span>Estado</span><strong>${escapeHtml(STATUS_LABELS[order.status] ?? order.status)}</strong></div>
      <div class="d-popup-row"><span>Dirección</span><strong>${escapeHtml(order.address)}${order.neighborhood ? `, ${escapeHtml(order.neighborhood)}` : ""}</strong></div>
      <div class="d-popup-row"><span>Ciudad</span><strong>${escapeHtml(normalizeCity(order.city))}</strong></div>
      <div class="d-popup-row"><span>Domiciliario</span><strong>${escapeHtml(courier ? courier.name : "Sin asignar")}</strong></div>
      <div class="d-popup-row"><span>Creado</span><strong>${escapeHtml(formatDateTime(order.created_at))}</strong></div>
    </div>`;
}

function makeOrderIcon(L: typeof import("leaflet"), order: OrderRow): import("leaflet").DivIcon {
  const statusClass = `is-${order.status}`;
  const html = `<div class="d-order-pin ${statusClass}"><span class="d-order-pin-dot"></span><span>${escapeHtml(orderCode(order.id).slice(0, 5))}</span></div>`;
  return L.divIcon({
    className: "d-order-pin-wrap",
    html,
    iconSize: [70, 26],
    iconAnchor: [35, 13],
    popupAnchor: [0, -14],
  });
}

/* ============================================================
   Gráfica de volumen (SVG responsiva)
   ============================================================ */
function VolumeChart({ metrics }: { metrics: Metrics }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [hostWidth, setHostWidth] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setHostWidth(host.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (width > 0) setHostWidth(width);
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  if (metrics.total === 0) {
    return (
      <div ref={hostRef} className="d-chart-empty" role="img" aria-label="Sin pedidos en el periodo seleccionado">
        <Package aria-hidden="true" size={22} />
        <p>Sin pedidos en el periodo seleccionado.</p>
        <span>Cambia el periodo o el rango de fechas para ver la distribución.</span>
      </div>
    );
  }

  const compact = hostWidth > 0 && hostWidth < 520;
  const values = metrics.hourly;
  const width = compact ? 400 : 720;
  const height = compact ? 204 : 230;
  const padLeft = compact ? 34 : 56;
  const padRight = compact ? 8 : 18;
  const padTop = compact ? 18 : 26;
  const padBottom = compact ? 36 : 42;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const baselineY = padTop + plotHeight;
  const maxValue = Math.max(...values, 1);
  const yMax = niceMax(maxValue);

  const points = values.map((value, index) => ({
    value,
    label: CHART_SLOTS[index],
    x: padLeft + (plotWidth * index) / (values.length - 1),
    y: padTop + plotHeight - (value / yMax) * plotHeight,
  }));

  const linePath = smoothPath(points);
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(2)} ${baselineY} L ${points[0].x.toFixed(2)} ${baselineY} Z`;

  const grid = [0, 0.25, 0.5, 0.75, 1].map((fraction) => {
    const y = padTop + plotHeight - fraction * plotHeight;
    const value = yMax * fraction;
    return (
      <g key={`grid-${fraction}`}>
        <line
          x1={padLeft}
          y1={y.toFixed(2)}
          x2={width - padRight}
          y2={y.toFixed(2)}
          stroke="#e2e8f0"
          strokeWidth="1"
          strokeDasharray={fraction === 0 ? undefined : "4 5"}
        />
        <text x={padLeft - (compact ? 5 : 9)} y={(y + 3.5).toFixed(2)} textAnchor="end" fontSize={compact ? 9 : 10} fill="#94a3b8">
          {formatCompact(value)}
        </text>
      </g>
    );
  });

  const markers = points.map((point) => (
    <g key={point.label} className="d-chart-point-group">
      <circle cx={point.x.toFixed(2)} cy={point.y.toFixed(2)} r="13" fill="transparent" />
      <circle
        className="d-chart-point"
        cx={point.x.toFixed(2)}
        cy={point.y.toFixed(2)}
        r="4"
        fill="#ffffff"
        stroke="#FF6B00"
        strokeWidth="2.5"
      >
        <title>{`${point.label} · ${formatNumber(point.value)} pedido${point.value === 1 ? "" : "s"}`}</title>
      </circle>
      {point.value > 0 && (
        <text
          x={point.x.toFixed(2)}
          y={Math.max(compact ? 10 : 14, point.y - (compact ? 7 : 10)).toFixed(2)}
          textAnchor="middle"
          fontSize={compact ? 9.5 : 10}
          fontWeight="700"
          fill="#334155"
        >
          {formatCompact(point.value)}
        </text>
      )}
      <text x={point.x.toFixed(2)} y={height - 12} textAnchor="middle" fontSize={compact ? 9.5 : 10.5} fontWeight="600" fill="#64748b">
        {point.label}
      </text>
    </g>
  ));

  return (
    <div ref={hostRef} className="d-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label={`Pedidos por franja horaria. Total del periodo: ${formatNumber(metrics.total)} pedidos.`}
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <linearGradient id="d-volume-gradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF6B00" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#FF6B00" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {grid}
        <path d={areaPath} fill="url(#d-volume-gradient)" />
        <path d={linePath} fill="none" stroke="#FF6B00" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {markers}
      </svg>
    </div>
  );
}

/* ============================================================
   Workspace del Dashboard
   ============================================================ */
export default function DashboardWorkspace({ companyId, companyName, actorName, actorEmail, actorRole }: Props) {
  const router = useRouter();

  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [company, setCompany] = useState<CompanyInfo | null>(null);
  const [actor, setActor] = useState<ActorInfo>({ id: "", email: actorEmail, displayName: actorName, role: actorRole });

  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [period, setPeriod] = useState<PeriodKey>("today");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [todayKey, setTodayKey] = useState("");

  const [tab, setTab] = useState<TabKey>("riders");
  const [feedSearch, setFeedSearch] = useState("");
  const [mapSearch, setMapSearch] = useState("");
  const [mapSearchHint, setMapSearchHint] = useState("");
  const [filterCity, setFilterCity] = useState("all");
  const [filterStatus, setFilterStatus] = useState<"all" | ActiveStatus>("all");
  const [draftCity, setDraftCity] = useState("all");
  const [draftStatus, setDraftStatus] = useState<"all" | ActiveStatus>("all");

  const [modal, setModal] = useState<ModalState>(null);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [readNotifs, setReadNotifs] = useState<Set<string>>(() => new Set());
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [lastOrdersSyncAt, setLastOrdersSyncAt] = useState<number | null>(null);
  const [lastMapSyncAt, setLastMapSyncAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [syncing, setSyncing] = useState<"orders" | "map" | null>(null);
  const [centerToken, setCenterToken] = useState(0);

  const [leaflet, setLeaflet] = useState<typeof import("leaflet") | null>(null);
  const [mapReady, setMapReady] = useState(0);
  const [mapError, setMapError] = useState(false);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<import("leaflet").Map | null>(null);
  const layerGroupRef = useRef<import("leaflet").LayerGroup | null>(null);
  const markerRefs = useRef<Map<string, import("leaflet").Marker>>(new Map());
  const requestSeqRef = useRef(0);
  const periodChosenRef = useRef(false);
  const ordersTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mapTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const toastSeqRef = useRef(0);
  const geoVisibleOrdersRef = useRef<OrderWithCoords[]>([]);

  const notify = useCallback((message: string, tone: ToastTone = "success") => {
    const id = ++toastSeqRef.current;
    setToasts((previous) => [...previous.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((previous) => previous.filter((toast) => toast.id !== id));
    }, 3400);
  }, []);

  /* ---------- Carga de datos reales ---------- */
  const loadData = useCallback(async (): Promise<{ ok: boolean; error?: string; stale?: boolean }> => {
    const sequence = ++requestSeqRef.current;
    try {
      const response = await fetch("/api/dashboard", { cache: "no-store", credentials: "same-origin" });
      let payload: unknown = null;
      try { payload = await response.json(); } catch { payload = null; }
      if (!response.ok) {
        const message = payload && typeof payload === "object" && "error" in payload
          ? String((payload as { error?: unknown }).error ?? "")
          : "";
        return { ok: false, error: message || `No se pudieron cargar los datos (HTTP ${response.status}).` };
      }
      if (sequence !== requestSeqRef.current) return { ok: false, stale: true };
      const data = payload as DashboardPayload;
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      setAssignments(Array.isArray(data.assignments) ? data.assignments : []);
      setEvents(Array.isArray(data.events) ? data.events : []);
      setCouriers(Array.isArray(data.couriers) ? data.couriers : []);
      setCompany(data.company ?? null);
      if (data.actor) setActor(data.actor);
      if (!periodChosenRef.current) {
        periodChosenRef.current = true;
        const chosen = chooseDefaultPeriod(data.orders ?? []);
        const range = getPresetRange(chosen);
        setPeriod(chosen);
        setDateFrom(range.from);
        setDateTo(range.to);
      }
      setLoaded(true);
      setLoadError("");
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "No se pudo conectar con el servidor." };
    }
  }, []);

  const reloadAll = useCallback(async (initial: boolean) => {
    if (initial) setLoading(true);
    const result = await loadData();
    if (result.stale) return;
    if (result.ok) {
      const timestamp = Date.now();
      setNowMs(timestamp);
      setLastOrdersSyncAt(timestamp);
      setLastMapSyncAt(timestamp);
      setLoadError("");
      setCenterToken((token) => token + 1);
    } else {
      setLoadError(result.error ?? "No se pudieron cargar los datos del dashboard.");
    }
    if (initial) setLoading(false);
  }, [loadData]);

  const autoRefresh = useCallback(async (kind: "orders" | "map") => {
    const result = await loadData();
    if (result.stale) return;
    if (result.ok) {
      const timestamp = Date.now();
      if (kind === "orders") setLastOrdersSyncAt(timestamp);
      else setLastMapSyncAt(timestamp);
      setLoadError("");
    } else {
      setLoadError(result.error ?? "No se pudieron actualizar los datos.");
    }
  }, [loadData]);

  const restartOrdersTimer = useCallback(() => {
    if (ordersTimerRef.current) clearInterval(ordersTimerRef.current);
    ordersTimerRef.current = setInterval(() => { void autoRefresh("orders"); }, ORDERS_INTERVAL_MS);
  }, [autoRefresh]);

  const restartMapTimer = useCallback(() => {
    if (mapTimerRef.current) clearInterval(mapTimerRef.current);
    mapTimerRef.current = setInterval(() => { void autoRefresh("map"); }, MAP_INTERVAL_MS);
  }, [autoRefresh]);

  /* ---------- Efectos: carga inicial, ticker, temporizadores ---------- */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      const result = await loadData();
      if (cancelled || result.stale) return;
      if (result.ok) {
        const timestamp = Date.now();
        setNowMs(timestamp);
        setLastOrdersSyncAt(timestamp);
        setLastMapSyncAt(timestamp);
        setLoadError("");
        setCenterToken((token) => token + 1);
      } else {
        setLoadError(result.error ?? "No se pudieron cargar los datos del dashboard.");
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [loadData]);

  useEffect(() => {
    setTodayKey(toInputDate(new Date()));
    setNowMs(Date.now());
    const ticker = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(ticker);
  }, []);

  useEffect(() => {
    ordersTimerRef.current = setInterval(() => { void autoRefresh("orders"); }, ORDERS_INTERVAL_MS);
    mapTimerRef.current = setInterval(() => { void autoRefresh("map"); }, MAP_INTERVAL_MS);
    return () => {
      if (ordersTimerRef.current) clearInterval(ordersTimerRef.current);
      if (mapTimerRef.current) clearInterval(mapTimerRef.current);
      ordersTimerRef.current = null;
      mapTimerRef.current = null;
    };
  }, [autoRefresh]);

  /* ---------- Efectos: menús y diálogo ---------- */
  useEffect(() => {
    function handleDocumentClick(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest("[data-d-menu]")) setOpenMenu(null);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenMenu(null);
    }
    document.addEventListener("click", handleDocumentClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("click", handleDocumentClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (modal && !dialog.open) {
      dialog.showModal();
      document.body.style.overflow = "hidden";
    } else if (!modal && dialog.open) {
      dialog.close();
      document.body.style.overflow = "";
    }
  }, [modal]);

  useEffect(() => () => { document.body.style.overflow = ""; }, []);

  /* ---------- Derivados de datos reales ---------- */
  const metrics = useMemo(
    () => computeMetrics(orders, events, dateFrom, dateTo),
    [orders, events, dateFrom, dateTo],
  );

  const activeOrders = useMemo(
    () => orders
      .filter((order) => isActiveStatus(order.status))
      .sort((a, b) => {
        const weightA = STATUS_WEIGHT[a.status] ?? 9;
        const weightB = STATUS_WEIGHT[b.status] ?? 9;
        if (weightA !== weightB) return weightA - weightB;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }),
    [orders],
  );

  const assignmentByOrder = useMemo(() => {
    const map = new Map<string, string>();
    for (const assignment of assignments) {
      if (assignment.ended_at) continue;
      if (!map.has(assignment.order_id)) map.set(assignment.order_id, assignment.courier_membership_id);
    }
    return map;
  }, [assignments]);

  const courierById = useMemo(() => new Map(couriers.map((courier) => [courier.id, courier])), [couriers]);
  const activeCouriers = useMemo(
    () => couriers
      .filter((courier) => courier.membershipActive && courier.profileActive)
      .sort((a, b) => a.name.localeCompare(b.name, "es")),
    [couriers],
  );

  const cityOptions = useMemo(
    () => Array.from(new Set(activeOrders.map((order) => normalizeCity(order.city)))).sort((a, b) => a.localeCompare(b, "es")),
    [activeOrders],
  );

  const visibleActiveOrders = useMemo(() => activeOrders.filter((order) => {
    if (filterCity !== "all" && normalizeCity(order.city) !== filterCity) return false;
    if (filterStatus !== "all" && order.status !== filterStatus) return false;
    return true;
  }), [activeOrders, filterCity, filterStatus]);

  const visibleActiveCouriers = useMemo(() => {
    const filtersActive = filterCity !== "all" || filterStatus !== "all";
    if (!filtersActive) return activeCouriers;
    return activeCouriers.filter((courier) => visibleActiveOrders.some((order) => assignmentByOrder.get(order.id) === courier.id));
  }, [activeCouriers, visibleActiveOrders, assignmentByOrder, filterCity, filterStatus]);

  const geoVisibleOrders = useMemo(
    () => visibleActiveOrders.filter(hasCoords),
    [visibleActiveOrders],
  );
  geoVisibleOrdersRef.current = geoVisibleOrders;

  const mapCluster = useMemo(() => clusterByCity(geoVisibleOrders), [geoVisibleOrders]);
  const mapScopeLabel = geoVisibleOrders.length === 0
    ? "Sin pedidos geolocalizados visibles"
    : mapCluster.otherCount > 0
      ? `${mapCluster.mainCity} (${mapCluster.mainOrders.length}) · ${mapCluster.otherCount} en ${mapCluster.otherCities.join(", ")}`
      : `${mapCluster.mainCity} · ${geoVisibleOrders.length} ${geoVisibleOrders.length === 1 ? "pedido geolocalizado" : "pedidos geolocalizados"}`;

  const filtersActive = filterCity !== "all" || filterStatus !== "all";
  const filterCount = (filterCity !== "all" ? 1 : 0) + (filterStatus !== "all" ? 1 : 0);
  const feedQuery = feedSearch.trim().toLowerCase();

  const feedCouriers = useMemo(() => visibleActiveCouriers.filter((courier) => {
    if (!feedQuery) return true;
    const courierOrders = activeOrders.filter((order) => assignmentByOrder.get(order.id) === courier.id);
    return courierMatchesQuery(courier, courierOrders, feedQuery);
  }), [visibleActiveCouriers, feedQuery, activeOrders, assignmentByOrder]);

  const feedOrders = useMemo(() => visibleActiveOrders.filter((order) => {
    if (!feedQuery) return true;
    const courierId = assignmentByOrder.get(order.id);
    return orderMatchesQuery(order, feedQuery, courierId ? courierById.get(courierId) ?? null : null);
  }), [visibleActiveOrders, feedQuery, assignmentByOrder, courierById]);

  const notifications = useMemo<NotificationItem[]>(() => {
    const list: NotificationItem[] = [];
    const unassigned = activeOrders.filter((order) => !assignmentByOrder.get(order.id));
    if (unassigned.length) {
      list.push({
        id: `unassigned:${unassigned.map((order) => order.id).sort().join("|")}`,
        icon: CircleAlert,
        tone: "sky",
        title: "Pedidos sin domiciliario",
        body: `${unassigned.length} ${unassigned.length === 1 ? "pedido activo requiere" : "pedidos activos requieren"} asignación.`,
        hint: "Requiere gestión",
      });
    }
    for (const order of activeOrders) {
      if (order.status !== "not_delivered") continue;
      const courierId = assignmentByOrder.get(order.id);
      const courier = courierId ? courierById.get(courierId) : null;
      list.push({
        id: `issue:${order.id}`,
        icon: AlertTriangle,
        tone: "amber",
        title: "Novedad de entrega",
        body: `${orderCode(order.id)} · ${order.customer_name}${courier ? ` · ${courier.name}` : ""}`,
        hint: "Requiere seguimiento",
      });
    }
    const stalePending = activeOrders.filter((order) => (
      order.status === "pending" && Date.now() - new Date(order.created_at).getTime() > 2 * 60 * 60 * 1000
    ));
    if (stalePending.length) {
      list.push({
        id: `stale:${stalePending.length}:${stalePending.map((order) => order.id).sort().join("|")}`,
        icon: Clock,
        tone: "amber",
        title: "Pendientes con más de 2 horas",
        body: `${stalePending.length} ${stalePending.length === 1 ? "pedido pendiente supera" : "pedidos pendientes superan"} las 2 horas desde su creación.`,
        hint: "Revisa la asignación",
      });
    }
    const latestEvent = events[0];
    if (latestEvent) {
      const order = orders.find((item) => item.id === latestEvent.order_id);
      if (order) {
        list.push({
          id: `event:${latestEvent.id}`,
          icon: Activity,
          tone: "emerald",
          title: "Último movimiento",
          body: `${orderCode(order.id)} · ${order.customer_name}: ${describeEvent(latestEvent)}.`,
          timestamp: new Date(latestEvent.created_at).getTime(),
        });
      }
    }
    return list;
  }, [activeOrders, assignmentByOrder, courierById, events, orders]);

  const unreadNotifications = notifications.filter((item) => !readNotifs.has(item.id));

  const mapRemainingMs = lastMapSyncAt && nowMs ? Math.max(0, lastMapSyncAt + MAP_INTERVAL_MS - nowMs) : MAP_INTERVAL_MS;
  const ordersRemainingMs = lastOrdersSyncAt && nowMs ? Math.max(0, lastOrdersSyncAt + ORDERS_INTERVAL_MS - nowMs) : ORDERS_INTERVAL_MS;
  const mapFreshness = lastMapSyncAt && nowMs ? formatAgo(Math.max(0, nowMs - lastMapSyncAt)) : "—";
  const ordersFreshness = lastOrdersSyncAt && nowMs ? formatAgo(Math.max(0, nowMs - lastOrdersSyncAt)) : "—";
  const mapCountdown = formatMMSS(mapRemainingMs);
  const ordersCountdown = formatMMSS(ordersRemainingMs);

  const rangeLabel = formatRangeLabel(dateFrom, dateTo);
  const periodMeta = PERIOD_META[period];
  const companyDisplayName = company?.name ?? companyName;

  /* ---------- Acciones de sincronización ---------- */
  async function syncNow(kind: "orders" | "map") {
    if (syncing) return;
    setSyncing(kind);
    const result = await loadData();
    if (!result.stale) {
      if (result.ok) {
        const timestamp = Date.now();
        setNowMs(timestamp);
        setLoadError("");
        if (kind === "orders") {
          setLastOrdersSyncAt(timestamp);
          restartOrdersTimer();
          notify("Pedidos y estados actualizados desde Supabase.", "success");
        } else {
          setLastMapSyncAt(timestamp);
          restartMapTimer();
          notify("Mapa actualizado con los pedidos y ubicaciones actuales.", "success");
        }
      } else {
        setLoadError(result.error ?? "No se pudieron actualizar los datos.");
        notify("No se pudo actualizar. Revisa la conexión e inténtalo de nuevo.", "error");
      }
    }
    setSyncing(null);
  }

  /* ---------- Acciones de periodo ---------- */
  function selectPeriod(next: PeriodKey) {
    if (next === "custom") {
      if (!dateFrom || !dateTo) {
        const range = getPresetRange("today");
        setDateFrom(range.from);
        setDateTo(range.to);
      }
      setPeriod("custom");
      notify("Periodo personalizado activo: ajusta las fechas Desde y Hasta.", "info");
      return;
    }
    const range = getPresetRange(next);
    setPeriod(next);
    setDateFrom(range.from);
    setDateTo(range.to);
    notify(`Periodo actualizado: ${PERIOD_META[next].label} (${formatRangeLabel(range.from, range.to)}).`, "success");
  }

  function handleDateChange(which: "from" | "to", value: string) {
    if (!value) return;
    const today = toInputDate(new Date());
    let nextFrom = which === "from" ? value : dateFrom || today;
    let nextTo = which === "to" ? value : dateTo || today;
    if (nextFrom < MIN_DATE) nextFrom = MIN_DATE;
    if (nextTo < MIN_DATE) nextTo = MIN_DATE;
    if (nextFrom > today) nextFrom = today;
    if (nextTo > today) nextTo = today;
    let swapped = false;
    if (nextFrom > nextTo) {
      const temp = nextFrom;
      nextFrom = nextTo;
      nextTo = temp;
      swapped = true;
    }
    setDateFrom(nextFrom);
    setDateTo(nextTo);
    setPeriod("custom");
    notify(
      swapped
        ? "Rango ajustado: \"Desde\" no puede ser mayor que \"Hasta\"."
        : `Rango personalizado aplicado: ${formatRangeLabel(nextFrom, nextTo)}.`,
      swapped ? "info" : "success",
    );
  }

  /* ---------- Acciones de filtros, búsqueda y pestañas ---------- */
  function openFiltersModal() {
    setOpenMenu(null);
    setDraftCity(filterCity);
    setDraftStatus(filterStatus);
    setModal({ kind: "filters" });
  }

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextCity = draftCity || "all";
    const nextStatus = (draftStatus || "all") as "all" | ActiveStatus;
    setFilterCity(nextCity);
    setFilterStatus(nextStatus);
    setMapSearch("");
    setMapSearchHint("");
    setModal(null);
    setCenterToken((token) => token + 1);
    const count = (nextCity !== "all" ? 1 : 0) + (nextStatus !== "all" ? 1 : 0);
    notify(count ? `Filtros aplicados (${count} activo${count === 1 ? "" : "s"}).` : "Filtros limpiados.", "success");
  }

  function clearFilters(closeDialog: boolean) {
    setFilterCity("all");
    setFilterStatus("all");
    setDraftCity("all");
    setDraftStatus("all");
    setMapSearch("");
    setMapSearchHint("");
    if (closeDialog) setModal(null);
    setCenterToken((token) => token + 1);
    notify("Filtros limpiados.", "info");
  }

  function resetFeed() {
    setFeedSearch("");
    setFilterCity("all");
    setFilterStatus("all");
    setDraftCity("all");
    setDraftStatus("all");
    setMapSearch("");
    setMapSearchHint("");
    setCenterToken((token) => token + 1);
    notify("Búsqueda y filtros limpiados.", "info");
  }

  /* ---------- Mapa: inicialización, capas y encuadre ---------- */
  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;

    void (async () => {
      try {
        const module = await import("leaflet");
        const L = ((module as unknown as { default?: typeof import("leaflet") }).default ?? module) as typeof import("leaflet");
        if (cancelled || !mapContainerRef.current || mapInstanceRef.current) return;

        const mapInstance = L.map(mapContainerRef.current, { zoomControl: true, scrollWheelZoom: false });
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: "&copy; <a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noreferrer\">OpenStreetMap</a>",
        }).addTo(mapInstance);
        if (typeof L.control?.scale === "function") {
          L.control.scale({ imperial: false, position: "bottomleft" }).addTo(mapInstance);
        }
        mapInstance.setView([6.2442, -75.5812], 12);
        mapInstanceRef.current = mapInstance;
        layerGroupRef.current = L.layerGroup().addTo(mapInstance);
        setLeaflet(L);
        setMapReady((token) => token + 1);
        window.setTimeout(() => { mapInstanceRef.current?.invalidateSize(); }, 260);
      } catch {
        if (!cancelled) setMapError(true);
      }
    })();

    return () => {
      cancelled = true;
      markerRefs.current.clear();
      layerGroupRef.current = null;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [loaded]);

  useEffect(() => {
    if (!leaflet) return;
    function handleResize() {
      mapInstanceRef.current?.invalidateSize();
    }
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [leaflet]);

  // Capas: rutas estimadas + pines de pedidos geolocalizados.
  useEffect(() => {
    const L = leaflet;
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!L || !map || !group) return;

    group.clearLayers();
    markerRefs.current.clear();

    const courierIds = new Set<string>();
    for (const order of geoVisibleOrders) {
      const courierId = assignmentByOrder.get(order.id);
      if (courierId) courierIds.add(courierId);
    }

    for (const courierId of courierIds) {
      const stops = buildRouteOrder(geoVisibleOrders.filter((order) => assignmentByOrder.get(order.id) === courierId)).filter(hasCoords);
      if (stops.length < 2) continue;
      const line = L.polyline(
        stops.map((order) => [order.latitude, order.longitude] as [number, number]),
        { color: "#FF6B00", weight: 4, opacity: 0.8, lineCap: "round", lineJoin: "round" },
      );
      group.addLayer(line);
    }

    for (const order of geoVisibleOrders) {
      const courierId = assignmentByOrder.get(order.id);
      const courier = courierId ? courierById.get(courierId) ?? null : null;
      const marker = L.marker([order.latitude, order.longitude], {
        icon: makeOrderIcon(L, order),
        keyboard: false,
        title: `${orderCode(order.id)} · ${order.customer_name}`,
      }).bindPopup(orderPopupHtml(order, courier), { maxWidth: 310, closeButton: true, autoPan: true });
      marker.addTo(group);
      markerRefs.current.set(order.id, marker);
    }
  }, [leaflet, mapReady, geoVisibleOrders, assignmentByOrder, courierById]);

  // Encuadre: al cargar, al aplicar/limpiar filtros y con "Centrar flota".
  useEffect(() => {
    const L = leaflet;
    const map = mapInstanceRef.current;
    if (!L || !map || centerToken === 0) return;
    const geoOrders = geoVisibleOrdersRef.current;
    if (!geoOrders.length) {
      map.setView([6.2442, -75.5812], 12, { animate: true });
      return;
    }
    const cluster = clusterByCity(geoOrders);
    if (cluster.mainOrders.length === 1) {
      map.setView([cluster.mainOrders[0].latitude, cluster.mainOrders[0].longitude], 15, { animate: true });
    } else {
      map.fitBounds(
        L.latLngBounds(cluster.mainOrders.map((order) => [order.latitude, order.longitude] as [number, number])).pad(0.2),
        { animate: true, padding: [24, 24] },
      );
    }
  }, [leaflet, mapReady, centerToken]);

  function fitCourierRoute(courierId: string) {
    const map = mapInstanceRef.current;
    const L = leaflet;
    if (!map || !L) return;
    const geoStops = geoVisibleOrders.filter((order) => assignmentByOrder.get(order.id) === courierId);
    if (!geoStops.length) return;
    if (geoStops.length === 1) {
      map.setView([geoStops[0].latitude, geoStops[0].longitude], 15, { animate: true });
    } else {
      map.fitBounds(
        L.latLngBounds(geoStops.map((order) => [order.latitude, order.longitude] as [number, number])).pad(0.2),
        { animate: true, padding: [24, 24] },
      );
    }
  }

  function handleCenterMap() {
    if (!geoVisibleOrders.length) {
      notify("No hay pedidos geolocalizados visibles con los filtros actuales.", "info");
      return;
    }
    setCenterToken((token) => token + 1);
    notify("Mapa centrado en los pedidos visibles.", "success");
  }

  function handleMapSearch(value: string) {
    setMapSearch(value);
    const map = mapInstanceRef.current;
    if (!map) return;
    const query = value.trim().toLowerCase();
    if (!query) {
      setMapSearchHint("");
      map.closePopup();
      setCenterToken((token) => token + 1);
      return;
    }
    if (query.length < 2) {
      setMapSearchHint("");
      return;
    }

    /* En el mapa se busca primero por datos propios del pedido; el nombre del
       domiciliario se resuelve después para poder centrar su ruta completa. */
    const orderMatch = activeOrders.find((order) => orderMatchesQuery(order, query, null, false));
    if (orderMatch) {
      if (!visibleActiveOrders.some((order) => order.id === orderMatch.id)) {
        setMapSearchHint(`${orderCode(orderMatch.id)} coincide, pero está oculto por los filtros activos. Limpia los filtros para verlo.`);
        return;
      }
      if (!hasCoords(orderMatch)) {
        setMapSearchHint(`${orderCode(orderMatch.id)} · ${orderMatch.customer_name} no tiene ubicación registrada en el mapa.`);
        return;
      }
      map.setView([orderMatch.latitude, orderMatch.longitude], 15, { animate: true });
      markerRefs.current.get(orderMatch.id)?.openPopup();
      setMapSearchHint(`Pedido encontrado: ${orderCode(orderMatch.id)} · ${orderMatch.customer_name}.`);
      return;
    }

    const courierMatch = activeCouriers.find((courier) => {
      const courierOrders = activeOrders.filter((order) => assignmentByOrder.get(order.id) === courier.id);
      return courierMatchesQuery(courier, courierOrders, query);
    });
    if (courierMatch) {
      if (!visibleActiveCouriers.some((courier) => courier.id === courierMatch.id)) {
        setMapSearchHint(`${courierMatch.name} coincide, pero no tiene pedidos visibles con los filtros activos.`);
        return;
      }
      fitCourierRoute(courierMatch.id);
      setMapSearchHint(`Domiciliario encontrado: ${courierMatch.name}.`);
      return;
    }

    setMapSearchHint(`Sin coincidencias para "${value.trim()}". Prueba con cliente, pedido, barrio o domiciliario.`);
  }

  /* ---------- Modales y acciones operativas ---------- */
  function openRouteForCourier(courierId: string) {
    setOpenMenu(null);
    fitCourierRoute(courierId);
    setModal({ kind: "route", courierId });
  }

  function openContactForCourier(courierId: string) {
    setOpenMenu(null);
    setModal({ kind: "contact", courierId });
  }

  function openRouteForOrder(orderId: string) {
    const courierId = assignmentByOrder.get(orderId);
    if (courierId && courierById.has(courierId)) openRouteForCourier(courierId);
    else setModal({ kind: "unassigned", orderId });
  }

  function openContactForOrder(orderId: string) {
    const courierId = assignmentByOrder.get(orderId);
    if (courierId && courierById.has(courierId)) openContactForCourier(courierId);
    else setModal({ kind: "unassigned", orderId });
  }

  function focusOrderOnMap(orderId: string) {
    const order = orders.find((item) => item.id === orderId);
    if (!order || !hasCoords(order)) {
      notify("Este pedido no tiene ubicación registrada en el mapa.", "info");
      return;
    }
    const map = mapInstanceRef.current;
    if (!map) {
      notify("El mapa aún no está disponible.", "warning");
      return;
    }
    map.setView([order.latitude, order.longitude], 15, { animate: true });
    markerRefs.current.get(order.id)?.openPopup();
    setModal(null);
    notify("Pedido centrado en el mapa.", "info");
  }

  function openProfileModal() {
    setOpenMenu(null);
    setModal({ kind: "profile" });
  }

  function openPreferencesModal() {
    setOpenMenu(null);
    setModal({ kind: "preferences" });
  }

  function openLogoutModal() {
    setOpenMenu(null);
    setModal({ kind: "logout" });
  }

  async function confirmSignOut() {
    setModal(null);
    try {
      const supabase = getSupabaseBrowserClient();
      await supabase?.auth.signOut();
      router.replace("/");
      router.refresh();
    } catch {
      notify("No se pudo cerrar la sesión. Inténtalo de nuevo.", "error");
    }
  }

  function markNotificationRead(id: string) {
    setReadNotifs((previous) => {
      if (previous.has(id)) return previous;
      const next = new Set(previous);
      next.add(id);
      return next;
    });
    notify("Notificación marcada como leída.", "info");
  }

  function markAllNotificationsRead() {
    if (!unreadNotifications.length) {
      notify("No tienes notificaciones sin leer.", "info");
      return;
    }
    setReadNotifs((previous) => {
      const next = new Set(previous);
      notifications.forEach((item) => next.add(item.id));
      return next;
    });
    notify("Todas las notificaciones se marcaron como leídas.", "success");
  }

  function updateTab(next: TabKey) {
    setTab(next);
    notify(next === "orders" ? "Mostrando envíos en curso." : "Mostrando domiciliarios activos.", "info");
  }

  function copyPhone(phone: string) {
    const showCopied = () => notify(`Número copiado: ${phone}`, "success");
    const fallback = () => {
      try {
        const area = document.createElement("textarea");
        area.value = phone;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const copied = document.execCommand("copy");
        area.remove();
        if (copied) showCopied();
        else notify(`Número de contacto: ${phone}`, "info");
      } catch {
        notify(`Número de contacto: ${phone}`, "info");
      }
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(phone).then(showCopied).catch(fallback);
    } else {
      fallback();
    }
  }

  /* ---------- Contenido del diálogo ---------- */
  function renderModal() {
    if (!modal) return null;

    if (modal.kind === "filters") {
      return {
        eyebrow: "Operación",
        title: "Filtros de despacho",
        panelClass: "d-dialog-panel-sm",
        body: (
          <>
            <p className="d-dialog-text">
              Filtra el mapa y el panel lateral por ciudad y estado. El periodo de los indicadores se controla en la barra superior.
            </p>
            <form id="d-filter-form" className="d-form" onSubmit={submitFilters}>
              <div className="d-field">
                <label className="d-label" htmlFor="d-filter-city">Ciudad</label>
                <select id="d-filter-city" className="d-select" value={draftCity} onChange={(event) => setDraftCity(event.target.value)}>
                  <option value="all">Todas las ciudades</option>
                  {cityOptions.map((city) => <option key={city} value={city}>{city}</option>)}
                </select>
              </div>
              <div className="d-field">
                <label className="d-label" htmlFor="d-filter-status">Estado</label>
                <select
                  id="d-filter-status"
                  className="d-select"
                  value={draftStatus}
                  onChange={(event) => setDraftStatus(event.target.value as "all" | ActiveStatus)}
                >
                  <option value="all">Todos los estados activos</option>
                  {ACTIVE_STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
                </select>
              </div>
            </form>
          </>
        ),
        footer: (
          <>
            <button type="button" id="d-clear-filters-dialog" className="d-btn d-btn-soft" onClick={() => clearFilters(true)}>Limpiar</button>
            <button type="submit" id="d-apply-filters" form="d-filter-form" className="d-btn d-btn-primary">Aplicar filtros</button>
          </>
        ),
      };
    }

    if (modal.kind === "route") {
      const courier = courierById.get(modal.courierId);
      if (!courier) {
        return {
          eyebrow: "Ruta asignada",
          title: "Domiciliario no encontrado",
          body: <p className="d-dialog-text">El domiciliario ya no está disponible en la empresa.</p>,
          footer: <button type="button" className="d-btn d-btn-primary" onClick={() => setModal(null)}>Entendido</button>,
        };
      }
      const courierOrders = activeOrders.filter((order) => assignmentByOrder.get(order.id) === courier.id);
      const stops = buildRouteOrder(courierOrders);
      const geoStops = stops.filter(hasCoords);
      const totalToCollect = stops.reduce((sum, order) => sum + Number(order.amount_to_collect || 0), 0);
      return {
        eyebrow: "Ruta estimada",
        title: `Ruta de ${courier.name}`,
        body: (
          <>
            <div className="d-detail-box">
              <div>
                <p className="d-detail-name">{courier.name}</p>
                <p className="d-detail-sub">
                  {courier.employeeCode ? `Código ${courier.employeeCode}` : "Código sin registrar"} · Actividad: {activityLabel(courier)}
                </p>
              </div>
              <span className={`d-badge ${courier.membershipActive && courier.profileActive ? "is-emerald" : "is-slate"}`}>
                {courier.membershipActive && courier.profileActive ? "Activo" : "Inactivo"}
              </span>
            </div>
            <div className="d-detail-grid">
              <div className="d-detail-stat">
                <span>Pedidos activos</span>
                <strong>{courierOrders.length}</strong>
              </div>
              <div className="d-detail-stat">
                <span>Paradas geolocalizadas</span>
                <strong>{geoStops.length}</strong>
              </div>
              <div className="d-detail-stat">
                <span>Total a recaudar</span>
                <strong>{formatCurrency(totalToCollect)}</strong>
              </div>
              <div className="d-detail-stat">
                <span>Última actividad</span>
                <strong>{formatDateTime(courier.activity?.changedAt)}</strong>
              </div>
            </div>
            {stops.length ? (
              <div>
                <p className="d-detail-section-title">Paradas sugeridas ({stops.length})</p>
                <ol className="d-stop-list">
                  {stops.map((order, index) => (
                    <li key={order.id} className="d-stop-item">
                      <span className="d-stop-index">{index + 1}</span>
                      <span className="d-stop-main">
                        <strong>{orderCode(order.id)} · {order.customer_name}</strong>
                        <small>{order.address}{order.neighborhood ? `, ${order.neighborhood}` : ""} · {normalizeCity(order.city)}</small>
                      </span>
                      <span className={`d-badge ${statusTone(order.status)}`}>{STATUS_LABELS[order.status] ?? order.status}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ) : (
              <p className="d-dialog-text">Este domiciliario no tiene pedidos activos asignados en este momento.</p>
            )}
            <p className="d-dialog-note">
              La ruta es una estimación en línea recta entre las paradas geolocalizadas del domiciliario; el orden es sugerido. No se usa GPS en vivo del domiciliario.
            </p>
          </>
        ),
        footer: (
          <>
            {geoStops.length > 0 && (
              <button type="button" className="d-btn d-btn-soft" onClick={() => { fitCourierRoute(courier.id); setModal(null); notify("Ruta centrada en el mapa.", "info"); }}>
                <LocateFixed size={15} aria-hidden="true" /> Centrar ruta
              </button>
            )}
            <button type="button" className="d-btn d-btn-primary" onClick={() => setModal(null)}>Cerrar</button>
          </>
        ),
      };
    }

    if (modal.kind === "contact") {
      const courier = courierById.get(modal.courierId);
      if (!courier) {
        return {
          eyebrow: "Contacto",
          title: "Domiciliario no encontrado",
          body: <p className="d-dialog-text">El domiciliario ya no está disponible en la empresa.</p>,
          footer: <button type="button" className="d-btn d-btn-primary" onClick={() => setModal(null)}>Entendido</button>,
        };
      }
      const phone = courier.phone?.trim() ?? "";
      const courierOrders = activeOrders.filter((order) => assignmentByOrder.get(order.id) === courier.id);
      return {
        eyebrow: "Contacto",
        title: `Contactar a ${courier.name}`,
        body: (
          <>
            <div className="d-detail-box">
              <div>
                <p className="d-detail-name">{courier.name}</p>
                <p className="d-detail-sub">{courier.employeeCode ? `Código ${courier.employeeCode}` : "Código sin registrar"} · Domiciliario</p>
              </div>
              <span className="d-avatar">{getInitials(courier.name)}</span>
            </div>
            <div className="d-contact-box">
              <span className="d-detail-section-title">Teléfono / WhatsApp</span>
              {phone ? (
                <>
                  <p className="d-phone">{phone}</p>
                  <div className="d-contact-actions">
                    <button type="button" className="d-btn d-btn-soft" onClick={() => copyPhone(phone)}>
                      <Phone size={15} aria-hidden="true" /> Copiar número
                    </button>
                    <a className="d-btn d-btn-soft" href={`tel:${phone.replace(/\s+/g, "")}`}>
                      <Phone size={15} aria-hidden="true" /> Llamar
                    </a>
                  </div>
                </>
              ) : (
                <p className="d-dialog-text">Sin teléfono registrado. El domiciliario puede agregarlo desde su perfil o tú desde Equipo &amp; Gestión.</p>
              )}
            </div>
            <p className="d-dialog-text">
              <strong>Pedidos activos:</strong>{" "}
              {courierOrders.length ? `${courierOrders.length} asignados (${courierOrders.map((order) => orderCode(order.id)).slice(0, 4).join(", ")}${courierOrders.length > 4 ? "…" : ""}).` : "ninguno en este momento."}
            </p>
            <p className="d-dialog-note">El contacto es real con los datos registrados. No se envían mensajes automáticos desde este panel.</p>
          </>
        ),
        footer: (
          <>
            <button type="button" className="d-btn d-btn-primary" onClick={() => setModal(null)}>Cerrar</button>
          </>
        ),
      };
    }

    if (modal.kind === "unassigned") {
      const order = orders.find((item) => item.id === modal.orderId);
      return {
        eyebrow: "Pedido sin asignar",
        title: order ? `Pedido ${orderCode(order.id)}` : "Pedido no encontrado",
        body: order ? (
          <>
            <div className="d-detail-box">
              <div>
                <p className="d-detail-name">{order.customer_name}</p>
                <p className="d-detail-sub">{order.address}{order.neighborhood ? `, ${order.neighborhood}` : ""} · {normalizeCity(order.city)}</p>
              </div>
              <span className={`d-badge ${statusTone(order.status)}`}>{STATUS_LABELS[order.status] ?? order.status}</span>
            </div>
            <p className="d-dialog-text">
              Este pedido aún no tiene domiciliario asignado. Asígnalo desde <strong>Pedidos</strong> para que entre en la ruta de un domiciliario y aparezca en el mapa.
            </p>
            <div className="d-detail-grid">
              <div className="d-detail-stat"><span>Creado</span><strong>{formatDateTime(order.created_at)}</strong></div>
              <div className="d-detail-stat"><span>Recaudo</span><strong>{Number(order.amount_to_collect || 0) > 0 ? formatCurrency(Number(order.amount_to_collect)) : "Sin recaudo"}</strong></div>
            </div>
          </>
        ) : (
          <p className="d-dialog-text">El pedido ya no está disponible en la empresa.</p>
        ),
        footer: (
          <>
            {order && hasCoords(order) && (
              <button type="button" className="d-btn d-btn-soft" onClick={() => focusOrderOnMap(order.id)}>
                <LocateFixed size={15} aria-hidden="true" /> Ver en el mapa
              </button>
            )}
            <Link href="/panel/pedidos" className="d-btn d-btn-primary" onClick={() => setModal(null)}>
              Ir a Pedidos <ExternalLink size={14} aria-hidden="true" />
            </Link>
          </>
        ),
      };
    }

    if (modal.kind === "profile") {
      return {
        eyebrow: "Sesión",
        title: "Mi perfil",
        body: (
          <>
            <div className="d-detail-box">
              <span className="d-avatar">{getInitials(actor.displayName)}</span>
              <div>
                <p className="d-detail-name">{actor.displayName}</p>
                <p className="d-detail-sub">{actor.email || "Correo no disponible"}</p>
              </div>
            </div>
            <div className="d-detail-grid">
              <div className="d-detail-stat"><span>Rol</span><strong>{actor.role === "owner" ? "Propietario" : "Administrador"}</strong></div>
              <div className="d-detail-stat"><span>Empresa</span><strong>{companyDisplayName}</strong></div>
              <div className="d-detail-stat"><span>Estado de la empresa</span><strong>{(company?.status ?? "active") === "active" ? "Activa" : company?.status ?? "—"}</strong></div>
              <div className="d-detail-stat"><span>Sesión</span><strong>Verificada en el servidor</strong></div>
            </div>
            <p className="d-dialog-note">El acceso al panel está protegido por la sesión de Supabase y la membresía activa de la empresa.</p>
          </>
        ),
        footer: <button type="button" className="d-btn d-btn-primary" onClick={() => setModal(null)}>Entendido</button>,
      };
    }

    if (modal.kind === "preferences") {
      return {
        eyebrow: "Configuración",
        title: "Preferencias de la vista",
        body: (
          <>
            <p className="d-dialog-text">Esta integración trabaja con datos reales de Supabase y estas reglas de actualización:</p>
            <ul className="d-pref-list">
              <li><span><MapPin size={15} aria-hidden="true" /> Mapa · actualización automática</span><strong>Cada 4 minutos</strong></li>
              <li><span><PackageCheck size={15} aria-hidden="true" /> Pedidos · sincronización automática</span><strong>Cada 30 segundos</strong></li>
              <li><span><LocateFixed size={15} aria-hidden="true" /> Ubicación en el mapa</span><strong>Pedidos geolocalizados (sin GPS de domiciliarios)</strong></li>
              <li><span><Calendar size={15} aria-hidden="true" /> Periodo por defecto</span><strong>Primer periodo con pedidos</strong></li>
            </ul>
            <p className="d-dialog-note">
              Los botones “Actualizar ubicación ahora” y “Forzar sync de pedidos (30s)” consultan Supabase de inmediato y reinician solo su propio temporizador.
            </p>
          </>
        ),
        footer: <button type="button" className="d-btn d-btn-primary" onClick={() => setModal(null)}>Entendido</button>,
      };
    }

    if (modal.kind === "logout") {
      return {
        eyebrow: "Sesión",
        title: "Cerrar sesión",
        panelClass: "d-dialog-panel-sm",
        body: (
          <div className="d-warning-box">
            <span className="d-warning-icon"><AlertTriangle size={20} aria-hidden="true" /></span>
            <div>
              <p className="d-detail-name">¿Seguro que quieres salir del panel?</p>
              <p className="d-dialog-text">Se cerrará la sesión de {actor.email || actor.displayName}. Deberás iniciar sesión de nuevo para acceder a {companyDisplayName}.</p>
            </div>
          </div>
        ),
        footer: (
          <>
            <button type="button" className="d-btn d-btn-soft" onClick={() => setModal(null)}>Cancelar</button>
            <button type="button" className="d-btn d-btn-danger" onClick={() => void confirmSignOut()}>
              <LogOut size={15} aria-hidden="true" /> Sí, cerrar sesión
            </button>
          </>
        ),
      };
    }

    return null;
  }

  const modalContent = renderModal() as null | {
    eyebrow: string;
    title: string;
    panelClass?: string;
    body: ReactNode;
    footer: ReactNode;
  };

  /* ---------- Render de estados vacíos ---------- */
  function renderEmptyFeed() {
    if (feedQuery || filtersActive) {
      return (
        <div className="d-empty">
          <span className="d-empty-icon"><Search size={20} aria-hidden="true" /></span>
          <p className="d-empty-title">No se encontraron resultados</p>
          <p className="d-empty-text">Ajusta la búsqueda o limpia los filtros activos para ver toda la operación.</p>
          <button type="button" className="d-btn d-btn-soft" onClick={resetFeed}>
            <RotateCw size={15} aria-hidden="true" /> Limpiar búsqueda y filtros
          </button>
        </div>
      );
    }
    if (tab === "riders") {
      if (!activeCouriers.length) {
        return (
          <div className="d-empty">
            <span className="d-empty-icon"><Bike size={20} aria-hidden="true" /></span>
            <p className="d-empty-title">Sin domiciliarios activos</p>
            <p className="d-empty-text">Invita y activa domiciliarios desde Equipo &amp; Gestión para asignarles pedidos.</p>
            <Link className="d-btn d-btn-primary" href="/panel/gestion">Ir a Equipo &amp; Gestión</Link>
          </div>
        );
      }
      return (
        <div className="d-empty">
          <span className="d-empty-icon"><Bike size={20} aria-hidden="true" /></span>
          <p className="d-empty-title">Sin domiciliarios para mostrar</p>
          <p className="d-empty-text">Los domiciliarios activos aparecerán aquí.</p>
        </div>
      );
    }
    return (
      <div className="d-empty">
        <span className="d-empty-icon"><Package size={20} aria-hidden="true" /></span>
        <p className="d-empty-title">Sin envíos en curso</p>
        <p className="d-empty-text">Los pedidos activos aparecerán aquí cuando se creen o asignen.</p>
        <Link className="d-btn d-btn-primary" href="/panel/pedidos">
          <Plus size={15} aria-hidden="true" /> Crear pedido
        </Link>
      </div>
    );
  }

  /* ============================================================
     Render
     ============================================================ */
  return (
    <div
      className="d-shell"
      data-company-id={companyId}
      data-map-interval={MAP_INTERVAL_MS}
      data-orders-interval={ORDERS_INTERVAL_MS}
      data-last-map-sync={lastMapSyncAt ?? ""}
      data-last-orders-sync={lastOrdersSyncAt ?? ""}
    >
      <header className="d-header">
        <div className="d-header-inner">
          <Link href="/panel" className="d-brand" aria-label="LOGÍSTICA A&C — Dashboard">
            <span className="d-brand-mark">A&amp;C</span>
            <span>
              <span className="d-brand-title">LOGÍSTICA A&amp;C</span>
              <span className="d-brand-tag">CONEXIÓN EXACTA, ENTREGA PERFECTA</span>
            </span>
          </Link>

          <nav className="d-nav" aria-label="Navegación principal">
            <Link href="/panel" className="d-nav-link is-active" aria-current="page">Dashboard</Link>
            <Link href="/panel/pedidos" className="d-nav-link">Pedidos</Link>
            <Link href="/panel/gestion" className="d-nav-link">Equipo &amp; Gestión</Link>
            <Link href="/panel/clientes" className="d-nav-link">Clientes</Link>
            <Link href="/panel/reportes" className="d-nav-link">Reportes</Link>
          </nav>

          <div className="d-header-actions">
            <div className="d-menu-wrap" data-d-menu="notifications">
              <button
                type="button"
                className="d-icon-btn"
                aria-label={`Notificaciones${unreadNotifications.length ? ` (${unreadNotifications.length} sin leer)` : ""}`}
                aria-haspopup="true"
                aria-expanded={openMenu === "notifications"}
                onClick={() => setOpenMenu((current) => current === "notifications" ? null : "notifications")}
              >
                <Bell size={19} aria-hidden="true" />
                {unreadNotifications.length > 0 && <span className="d-notif-badge">{unreadNotifications.length}</span>}
              </button>
              {openMenu === "notifications" && (
                <div className="d-popover d-popover-notif" role="region" aria-label="Notificaciones">
                  <div className="d-popover-head">
                    <div>
                      <p className="d-popover-title">Notificaciones</p>
                      <p className="d-popover-sub">{unreadNotifications.length ? `${unreadNotifications.length} sin leer` : "Todo al día"}</p>
                    </div>
                    <button type="button" className="d-popover-close" aria-label="Cerrar notificaciones" onClick={() => setOpenMenu(null)}>
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="d-notif-list">
                    {notifications.length === 0 && <p className="d-notif-empty">No hay notificaciones.</p>}
                    {notifications.map((item) => {
                      const Icon = item.icon;
                      const isRead = readNotifs.has(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`d-notif-item ${isRead ? "is-read" : ""}`}
                          onClick={() => markNotificationRead(item.id)}
                        >
                          <span className={`d-notif-icon is-${item.tone}`}><Icon size={16} aria-hidden="true" /></span>
                          <span className="d-notif-body">
                            <span className="d-notif-title-row">
                              <span className="d-notif-title">{item.title}</span>
                              {!isRead && <span className="d-unread-dot" aria-hidden="true" />}
                            </span>
                            <span className="d-notif-text">{item.body}</span>
                            <span className="d-notif-time">{item.timestamp ? formatRelative(Math.max(0, nowMs - item.timestamp)) : item.hint}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="d-popover-foot">
                    <button type="button" className="d-mark-all" onClick={markAllNotificationsRead}>
                      <CheckCheck size={15} aria-hidden="true" /> Marcar todas como leídas
                    </button>
                  </div>
                </div>
              )}
            </div>

            <span className="d-header-divider" aria-hidden="true" />

            <div className="d-menu-wrap" data-d-menu="profile">
              <button
                type="button"
                className="d-profile-btn"
                aria-label="Abrir menú de usuario"
                aria-haspopup="true"
                aria-expanded={openMenu === "profile"}
                onClick={() => setOpenMenu((current) => current === "profile" ? null : "profile")}
              >
                <span className="d-avatar">{getInitials(actor.displayName)}</span>
                <span className="d-profile-meta">
                  <span className="d-profile-name">{actor.displayName}</span>
                  <span className="d-profile-role">{actor.role === "owner" ? "Propietario" : "Administrador"} · {companyDisplayName}</span>
                </span>
                <ChevronDown size={14} aria-hidden="true" className="d-profile-chevron" />
              </button>
              {openMenu === "profile" && (
                <div className="d-popover d-popover-profile" role="region" aria-label="Menú de usuario">
                  <div className="d-profile-head">
                    <span className="d-avatar d-avatar-lg">{getInitials(actor.displayName)}</span>
                    <div className="d-profile-head-text">
                      <p className="d-detail-name">{actor.displayName}</p>
                      <p className="d-detail-sub">{actor.email || "Correo no disponible"}</p>
                    </div>
                  </div>
                  <div className="d-menu-list">
                    <button type="button" className="d-menu-item" onClick={openProfileModal}>
                      <User size={16} aria-hidden="true" /> Mi perfil
                    </button>
                    <button type="button" className="d-menu-item" onClick={openPreferencesModal}>
                      <Settings size={16} aria-hidden="true" /> Preferencias
                    </button>
                    <Link href="/panel/gestion" className="d-menu-item" onClick={() => setOpenMenu(null)}>
                      <Building2 size={16} aria-hidden="true" /> Equipo &amp; Gestión
                    </Link>
                    <button type="button" className="d-menu-item is-danger" onClick={openLogoutModal}>
                      <LogOut size={16} aria-hidden="true" /> Cerrar sesión
                    </button>
                  </div>
                  <div className="d-menu-foot">Rol: <strong>{actor.role === "owner" ? "Propietario" : "Administrador"}</strong></div>
                </div>
              )}
            </div>

            <button type="button" className="d-logout-btn" onClick={openLogoutModal} aria-label="Cerrar sesión">
              <LogOut size={15} aria-hidden="true" />
              <span className="d-logout-text">Cerrar sesión</span>
            </button>

            <button
              type="button"
              className="d-mobile-btn"
              data-d-menu="mobile"
              aria-label={openMenu === "mobile" ? "Cerrar menú" : "Abrir menú"}
              aria-expanded={openMenu === "mobile"}
              onClick={() => setOpenMenu((current) => current === "mobile" ? null : "mobile")}
            >
              {openMenu === "mobile" ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {openMenu === "mobile" && (
          <div className="d-mobile-menu" data-d-menu="mobile">
            <nav className="d-mobile-nav" aria-label="Navegación móvil">
              <Link href="/panel" className="d-mobile-link is-active" aria-current="page" onClick={() => setOpenMenu(null)}>Dashboard</Link>
              <Link href="/panel/pedidos" className="d-mobile-link" onClick={() => setOpenMenu(null)}>Pedidos</Link>
              <Link href="/panel/gestion" className="d-mobile-link" onClick={() => setOpenMenu(null)}>Equipo &amp; Gestión</Link>
              <Link href="/panel/clientes" className="d-mobile-link" onClick={() => setOpenMenu(null)}>Clientes</Link>
              <Link href="/panel/reportes" className="d-mobile-link" onClick={() => setOpenMenu(null)}>Reportes</Link>
            </nav>
            <p className="d-mobile-session">
              Sesión de <strong>{actor.displayName}</strong> · {companyDisplayName}
            </p>
          </div>
        )}
      </header>

      <main className="d-main">
        {!loaded && loading && (
          <div className="d-loading" role="status">
            <Loader2 size={22} className="d-spin" aria-hidden="true" />
            <p>Cargando datos reales de la empresa…</p>
            <span>Consultando pedidos, domiciliarios y asignaciones desde Supabase.</span>
          </div>
        )}

        {!loaded && !loading && loadError && (
          <div className="d-error-panel" role="alert">
            <span className="d-error-icon"><AlertCircle size={22} aria-hidden="true" /></span>
            <h1>No se pudo cargar el Dashboard</h1>
            <p>{loadError}</p>
            <div className="d-error-actions">
              <button type="button" className="d-btn d-btn-primary" onClick={() => void reloadAll(true)}>
                <RefreshCw size={15} aria-hidden="true" /> Reintentar
              </button>
              <Link href="/" className="d-btn d-btn-soft">Volver al inicio</Link>
            </div>
          </div>
        )}

        {loaded && (
          <>
            {loadError && (
              <div className="d-error-banner" role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{loadError}</span>
                <button type="button" onClick={() => void reloadAll(false)}>Reintentar</button>
              </div>
            )}

            {/* Encabezado de página */}
            <div className="d-page-head">
              <div>
                <nav className="d-breadcrumbs" aria-label="Migas de pan">
                  <span>Administración</span>
                  <ChevronRight size={12} aria-hidden="true" />
                  <span>Monitoreo en tiempo real</span>
                </nav>
                <div className="d-h1-row">
                  <h1 className="d-h1">Panel de Despacho y Rutas</h1>
                  <span className="d-live-badge">
                    <span className="d-live-dot"><span /><span /></span>
                    En vivo
                  </span>
                </div>
                <p className="d-page-sub">
                  Monitoreo de pedidos geolocalizados, domiciliarios y entregas en curso de <strong>{companyDisplayName}</strong>.
                </p>
              </div>
              <div className="d-head-actions">
                <button type="button" id="d-open-filters" className="d-btn d-btn-soft" onClick={openFiltersModal}>
                  <SlidersHorizontal size={16} aria-hidden="true" />
                  Filtros
                  {filterCount > 0 && <span className="d-inline-badge">{filterCount}</span>}
                </button>
                <Link href="/panel/pedidos" id="d-new-order" className="d-btn d-btn-primary">
                  <Plus size={16} aria-hidden="true" /> Nuevo Pedido
                </Link>
              </div>
            </div>

            {/* Filtros temporales */}
            <section className="d-card d-filter-bar" aria-label="Filtros temporales">
              <div className="d-filter-row">
                <div>
                  <span className="d-eyebrow-label"><Calendar size={15} aria-hidden="true" /> Periodo</span>
                  <div className="d-period-group" role="group" aria-label="Seleccionar periodo">
                    {PERIOD_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        data-period={key}
                        className={`d-period-btn ${period === key ? "is-active" : ""}`}
                        aria-pressed={period === key}
                        onClick={() => selectPeriod(key)}
                      >
                        {key === "custom" && <Calendar size={14} aria-hidden="true" />}
                        {PERIOD_META[key].label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="d-date-group">
                  <label className="d-date-field" htmlFor="d-date-from">
                    <span>Desde</span>
                    <input
                      id="d-date-from"
                      type="date"
                      className="d-date-input"
                      min={MIN_DATE}
                      max={todayKey || undefined}
                      value={dateFrom}
                      onChange={(event) => handleDateChange("from", event.target.value)}
                    />
                  </label>
                  <label className="d-date-field" htmlFor="d-date-to">
                    <span>Hasta</span>
                    <input
                      id="d-date-to"
                      type="date"
                      className="d-date-input"
                      min={MIN_DATE}
                      max={todayKey || undefined}
                      value={dateTo}
                      onChange={(event) => handleDateChange("to", event.target.value)}
                    />
                  </label>
                  <p className="d-range-active"><strong>Rango activo:</strong> {rangeLabel}</p>
                </div>
              </div>
              <p className="d-filter-note">
                Los indicadores y la curva usan pedidos reales creados en el rango seleccionado. El mapa y el panel lateral muestran la operación activa en todo momento.
              </p>
            </section>

            {/* Sincronización */}
            <section className="d-card d-sync-bar" aria-label="Estado de sincronización automática">
              <div className="d-sync-chips">
                <div className="d-sync-chip" data-interval-ms={MAP_INTERVAL_MS}>
                  <MapPin size={15} aria-hidden="true" className="d-sync-icon is-brand" />
                  <span className="d-sync-chip-label">Mapa (cada 4 min):</span>
                  <span className="d-sync-fresh">Mapa actualizado: <strong className="d-js-map-freshness">{mapFreshness}</strong></span>
                  <span className="d-sync-next">· Próxima actualización en <strong className="d-js-map-countdown">{mapCountdown}</strong></span>
                </div>
                <div className="d-sync-chip" data-interval-ms={ORDERS_INTERVAL_MS}>
                  <PackageCheck size={15} aria-hidden="true" className="d-sync-icon is-emerald" />
                  <span className="d-sync-chip-label">Pedidos (cada 30 s):</span>
                  <span className="d-sync-fresh">Pedidos actualizados: <strong className="d-js-orders-freshness">{ordersFreshness}</strong></span>
                  <span className="d-sync-next">· Próxima sync en <strong className="d-js-orders-countdown">{ordersCountdown}</strong></span>
                </div>
              </div>
              <div className="d-sync-actions">
                <button
                  type="button"
                  id="d-sync-map"
                  className="d-btn d-btn-soft d-btn-sm"
                  onClick={() => void syncNow("map")}
                  disabled={syncing !== null}
                  title="Vuelve a consultar en Supabase los pedidos y sus ubicaciones."
                >
                  <RefreshCw size={14} aria-hidden="true" className={syncing === "map" ? "d-spin" : undefined} />
                  {syncing === "map" ? "Actualizando…" : "Actualizar ubicación ahora"}
                </button>
                <button
                  type="button"
                  id="d-sync-orders"
                  className="d-btn d-btn-soft d-btn-sm"
                  onClick={() => void syncNow("orders")}
                  disabled={syncing !== null}
                  title="Vuelve a consultar en Supabase pedidos, estados y asignaciones."
                >
                  <RotateCw size={14} aria-hidden="true" className={syncing === "orders" ? "d-spin" : undefined} />
                  {syncing === "orders" ? "Sincronizando…" : "Forzar sync de pedidos (30s)"}
                </button>
              </div>
            </section>

            {/* Mapa + panel lateral */}
            <div className="d-grid">
              <section className="d-card d-map-panel" aria-label="Mapa de Despacho y Rutas">
                <div className="d-panel-head">
                  <div className="d-chips">
                    <span className="d-chip d-chip-live"><span className="d-live-mini" /> Mapa en vivo</span>
                    <span className="d-chip d-chip-soft">Pedidos geolocalizados</span>
                  </div>
                  <div className="d-chips">
                    <span className="d-chip d-chip-brand">
                      <Bike size={14} aria-hidden="true" />
                      {visibleActiveCouriers.length === activeCouriers.length
                        ? `${visibleActiveCouriers.length} ${visibleActiveCouriers.length === 1 ? "Domiciliario activo" : "Domiciliarios activos"}`
                        : `${visibleActiveCouriers.length} de ${activeCouriers.length} Domiciliarios activos`}
                    </span>
                    <span className="d-chip d-chip-count">{visibleActiveOrders.length} En curso</span>
                  </div>
                </div>

                <div className="d-map-body">
                  <div className="d-map-search-row">
                    <div className="d-search-wrap">
                      <Search size={16} aria-hidden="true" className="d-search-icon" />
                      <input
                        id="d-map-search"
                        type="text"
                        className="d-search-input"
                        aria-label="Buscar pedido, cliente, barrio o domiciliario en el mapa"
                        placeholder="Buscar cliente, pedido, barrio o domiciliario en el mapa..."
                        value={mapSearch}
                        onChange={(event) => handleMapSearch(event.target.value)}
                      />
                    </div>
                    <button type="button" id="d-center-map" className="d-btn d-btn-soft" onClick={handleCenterMap}>
                      <LocateFixed size={15} aria-hidden="true" /> Centrar flota
                    </button>
                  </div>

                  {mapSearchHint && <p className="d-map-hint" role="status">{mapSearchHint}</p>}

                  <div className="d-map-wrap">
                    {mapError ? (
                      <div className="d-map-fallback">
                        No se pudo cargar el mapa interactivo. Revisa la conexión a internet y recarga la página.
                      </div>
                    ) : (
                      <div id="d-dispatch-map" ref={mapContainerRef} className="d-map" aria-label="Mapa de pedidos de la empresa" />
                    )}
                    {geoVisibleOrders.length === 0 && !mapError && (
                      <div className="d-map-empty">
                        <MapPin size={22} aria-hidden="true" />
                        <p>{activeOrders.length === 0 ? "Aún no hay pedidos activos para mostrar en el mapa." : filtersActive ? "No hay pedidos geolocalizados con los filtros actuales." : "Los pedidos activos no tienen ubicación registrada."}</p>
                      </div>
                    )}
                  </div>

                  <div className="d-map-meta">
                    <span>
                      Última actualización del mapa: <strong className="d-js-map-freshness">{mapFreshness}</strong>
                      {" · "}Próxima actualización en <strong className="d-js-map-countdown">{mapCountdown}</strong>
                    </span>
                    <span className="d-map-legend">
                      <span><i className="d-legend-dot is-pending" /> Pendiente</span>
                      <span><i className="d-legend-dot is-transit" /> En tránsito</span>
                      <span><i className="d-legend-dot is-issue" /> Novedad</span>
                      <span><i className="d-legend-line" /> Ruta estimada</span>
                    </span>
                  </div>
                  <p className="d-map-note">
                    Encuadre: {mapScopeLabel}. El mapa usa la ubicación real de los pedidos; el GPS en vivo de los domiciliarios no está habilitado en esta versión.
                  </p>
                </div>
              </section>

              <section className="d-card d-side-panel" aria-label="Domiciliarios activos y envíos en curso">
                <div className="d-side-head">
                  <div className="d-tabs" role="tablist" aria-label="Vistas del panel lateral">
                    <button
                      type="button"
                      id="d-tab-riders"
                      role="tab"
                      aria-selected={tab === "riders"}
                      className={`d-tab ${tab === "riders" ? "is-active" : ""}`}
                      onClick={() => updateTab("riders")}
                    >
                      Domiciliarios Activos <span className="d-tab-count">{visibleActiveCouriers.length}</span>
                    </button>
                    <button
                      type="button"
                      id="d-tab-orders"
                      role="tab"
                      aria-selected={tab === "orders"}
                      className={`d-tab ${tab === "orders" ? "is-active" : ""}`}
                      onClick={() => updateTab("orders")}
                    >
                      Envíos en Curso <span className="d-tab-count">{visibleActiveOrders.length}</span>
                    </button>
                  </div>
                  <span className="d-side-sync">Auto-sync 30s · Última sync: <strong className="d-js-orders-freshness">{ordersFreshness}</strong></span>
                </div>

                <div className="d-side-body">
                  <div className="d-search-wrap">
                    <Search size={16} aria-hidden="true" className="d-search-icon" />
                    <input
                      id="d-feed-search"
                      type="text"
                      className="d-search-input"
                      aria-label="Buscar domiciliario, pedido, cliente o barrio"
                      placeholder="Buscar domiciliario, pedido, cliente o barrio..."
                      value={feedSearch}
                      onChange={(event) => setFeedSearch(event.target.value)}
                    />
                  </div>

                  {filtersActive && (
                    <div className="d-filters-row">
                      <span className="d-filters-label"><Filter size={13} aria-hidden="true" /> Filtros activos:</span>
                      {filterCity !== "all" && <span className="d-filter-chip">Ciudad: {filterCity}</span>}
                      {filterStatus !== "all" && <span className="d-filter-chip">Estado: {STATUS_LABELS[filterStatus]}</span>}
                      <button type="button" className="d-filters-clear" onClick={() => clearFilters(false)}>Limpiar</button>
                    </div>
                  )}

                  <div className="d-feed">
                    {tab === "riders" && (
                      <>
                        {feedCouriers.map((courier) => {
                          const courierOrders = activeOrders.filter((order) => assignmentByOrder.get(order.id) === courier.id);
                          const isActive = courier.membershipActive && courier.profileActive;
                          return (
                            <article key={courier.id} className="d-rider-card" data-courier-id={courier.id}>
                              <div className="d-rider-top">
                                <div className="d-rider-info">
                                  <span className="d-rider-avatar">{getInitials(courier.name)}</span>
                                  <div className="d-rider-text">
                                    <h3 className="d-rider-name">{courier.name}</h3>
                                    <p className="d-rider-sub">
                                      {courier.employeeCode ? `Código ${courier.employeeCode}` : "Código sin registrar"} · Domiciliario
                                    </p>
                                  </div>
                                </div>
                                <div className="d-rider-right">
                                  <span className={`d-badge ${isActive ? "is-emerald" : "is-slate"}`}>{isActive ? "Activo" : "Inactivo"}</span>
                                  <span className="d-rider-orders">{courierOrders.length} {courierOrders.length === 1 ? "pedido activo" : "pedidos activos"}</span>
                                </div>
                              </div>

                              <div className="d-rider-meta">
                                <span><Activity size={14} aria-hidden="true" /> Actividad: {activityLabel(courier)}</span>
                                <span><Phone size={14} aria-hidden="true" /> {courier.phone?.trim() ? courier.phone : "Sin teléfono registrado"}</span>
                                <span className="d-rider-meta-wide"><Route size={14} aria-hidden="true" /> {routeSummary(courierOrders)}</span>
                              </div>

                              <div className="d-rider-foot">
                                <span className="d-last-update">Última actividad: {formatDateTime(courier.activity?.changedAt)}</span>
                                <div className="d-action-row">
                                  <button type="button" className="d-btn d-btn-soft d-btn-xs" onClick={() => openRouteForCourier(courier.id)}>
                                    <Route size={14} aria-hidden="true" /> Ver Ruta
                                  </button>
                                  <button type="button" className="d-btn d-btn-soft d-btn-xs" onClick={() => openContactForCourier(courier.id)}>
                                    <Phone size={14} aria-hidden="true" /> Contactar
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </>
                    )}

                    {tab === "orders" && (
                      <>
                        {feedOrders.map((order) => {
                          const courierId = assignmentByOrder.get(order.id);
                          const courier = courierId ? courierById.get(courierId) ?? null : null;
                          return (
                            <article key={order.id} className="d-order-card" data-order-id={order.id} data-order-code={orderCode(order.id)}>
                              <div className="d-order-top">
                                <div className="d-order-main">
                                  <div className="d-order-id-row">
                                    <h3 className="d-order-code">{orderCode(order.id)}</h3>
                                    <span className={`d-badge ${statusTone(order.status)}`}>{STATUS_LABELS[order.status] ?? order.status}</span>
                                  </div>
                                  <p className="d-order-customer">{order.customer_name}</p>
                                  <p className="d-order-address">
                                    {order.address}{order.neighborhood ? `, ${order.neighborhood}` : ""} · {normalizeCity(order.city)}
                                  </p>
                                </div>
                              </div>

                              <div className="d-order-courier">
                                {courier ? (
                                  <>
                                    <span className="d-order-avatar">{getInitials(courier.name)}</span>
                                    <span className="d-order-courier-text">
                                      <strong title={courier.name}>{courier.name}</strong>
                                      <small>{courier.employeeCode ? `Código ${courier.employeeCode}` : "Domiciliario asignado"}</small>
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <span className="d-order-avatar is-unassigned"><User size={14} aria-hidden="true" /></span>
                                    <span className="d-order-courier-text">
                                      <strong>Sin asignar</strong>
                                      <small>Requiere domiciliario</small>
                                    </span>
                                  </>
                                )}
                              </div>

                              <div className="d-order-footer">
                                <div className="d-order-meta">
                                  <span><Clock size={13} aria-hidden="true" /> Creado {formatDateTime(order.created_at)}</span>
                                  <span><Wallet size={13} aria-hidden="true" /> {Number(order.amount_to_collect || 0) > 0 ? `Recaudo ${formatCurrency(Number(order.amount_to_collect))}` : "Sin recaudo"}</span>
                                </div>
                                <div className="d-action-row">
                                  <button type="button" className="d-btn d-btn-soft d-btn-xs" onClick={() => openRouteForOrder(order.id)}>
                                    <Route size={14} aria-hidden="true" /> Ver Ruta
                                  </button>
                                  <button type="button" className="d-btn d-btn-soft d-btn-xs" onClick={() => openContactForOrder(order.id)}>
                                    <Phone size={14} aria-hidden="true" /> Contactar
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </>
                    )}

                    {((tab === "riders" && feedCouriers.length === 0) || (tab === "orders" && feedOrders.length === 0)) && renderEmptyFeed()}
                  </div>

                  <p className="d-feed-summary">
                    {tab === "riders"
                      ? `Mostrando ${feedCouriers.length} de ${visibleActiveCouriers.length} domiciliarios activos.`
                      : `Mostrando ${feedOrders.length} de ${visibleActiveOrders.length} envíos en curso.`}
                  </p>
                </div>
              </section>
            </div>

            {/* Volumen de envíos */}
            <section className="d-card d-volume" aria-label="Volumen de envíos">
              <div className="d-volume-grid">
                <div className="d-volume-left">
                  <div>
                    <h2 className="d-h2">Volumen de Envíos <span className="d-volume-suffix">{periodMeta.suffix}</span></h2>
                    <p className="d-volume-sub">Resumen operativo consolidado · {rangeLabel}</p>
                  </div>

                  <div className="d-kpi-grid">
                    <div className="d-kpi">
                      <p className="d-kpi-label"><Package size={14} aria-hidden="true" /> Total Pedidos</p>
                      <p className="d-kpi-value" id="d-kpi-total">{formatNumber(metrics.total)}</p>
                      <p className="d-kpi-sub">Creados en el periodo</p>
                    </div>
                    <div className="d-kpi">
                      <p className="d-kpi-label"><CheckCircle2 size={14} aria-hidden="true" /> Eficiencia</p>
                      <p className="d-kpi-value is-emerald" id="d-kpi-efficiency">
                        {metrics.efficiency === null ? "—" : `${metrics.efficiency.toFixed(1)}%`}
                      </p>
                      <p className="d-kpi-sub">Entregados / finalizados</p>
                    </div>
                    <div className="d-kpi">
                      <p className="d-kpi-label"><Clock size={14} aria-hidden="true" /> Tiempo Prom.</p>
                      <p className="d-kpi-value" id="d-kpi-avg">
                        {metrics.avgTime === null ? "—" : `${metrics.avgTime} min`}
                      </p>
                      <p className="d-kpi-sub">Creación → entrega</p>
                    </div>
                  </div>

                  <div className="d-legend">
                    <span><i className="d-legend-dot is-emerald" /> Entregados: <strong>{formatNumber(metrics.delivered)}</strong></span>
                    <span><i className="d-legend-dot is-transit" /> En tránsito: <strong>{formatNumber(metrics.inTransit)}</strong></span>
                    <span><i className="d-legend-dot is-issue" /> Novedades: <strong>{formatNumber(metrics.issues)}</strong></span>
                    <span><i className="d-legend-dot is-pending" /> Pendientes: <strong>{formatNumber(metrics.pending)}</strong></span>
                    <span><i className="d-legend-dot is-cancelled" /> Cancelados: <strong>{formatNumber(metrics.cancelled)}</strong></span>
                  </div>
                </div>

                <div className="d-chart-box">
                  <div className="d-chart-head">
                    <span className="d-chart-title">Pedidos por franja horaria</span>
                    <span className="d-chart-period">{rangeLabel} · 00:00 – 23:59</span>
                  </div>
                  <VolumeChart metrics={metrics} />
                  <p className="d-chart-note">
                    Distribución según la hora local de creación de los pedidos en el periodo seleccionado. Pasa el cursor sobre los puntos para ver el detalle.
                  </p>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="d-footer">
        <div className="d-footer-inner">
          <p>© 2026 LOGÍSTICA A&amp;C. Todos los derechos reservados.</p>
          <div className="d-footer-links">
            <Link href="/panel/pedidos">Pedidos</Link>
            <Link href="/panel/gestion">Equipo &amp; Gestión</Link>
          </div>
        </div>
      </footer>

      {/* Toasts */}
      <div className="d-toasts" aria-live="polite">
        {toasts.map((toast) => {
          const Icon = TOAST_ICONS[toast.tone];
          return (
            <div key={toast.id} className={`d-toast is-${toast.tone}`} role={toast.tone === "error" || toast.tone === "warning" ? "alert" : "status"}>
              <Icon size={16} aria-hidden="true" />
              <span>{toast.message}</span>
            </div>
          );
        })}
      </div>

      {/* Diálogo único para filtros, rutas, contacto, perfil, preferencias y cierre de sesión */}
      <dialog
        ref={dialogRef}
        className="d-dialog"
        aria-labelledby="d-dialog-title"
        onCancel={(event) => { event.preventDefault(); setModal(null); }}
        onClick={(event) => { if (event.target === event.currentTarget) setModal(null); }}
      >
        {modalContent && (
          <div className={`d-dialog-panel ${modalContent.panelClass ?? ""}`} data-modal-kind={modal?.kind ?? ""}>
            <div className="d-dialog-head">
              <div>
                <p className="d-dialog-eyebrow">{modalContent.eyebrow}</p>
                <h2 className="d-dialog-title" id="d-dialog-title">{modalContent.title}</h2>
              </div>
              <button type="button" className="d-dialog-close" aria-label="Cerrar" onClick={() => setModal(null)}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="d-dialog-body">{modalContent.body}</div>
            <div className="d-dialog-foot">{modalContent.footer}</div>
          </div>
        )}
      </dialog>
    </div>
  );
}
