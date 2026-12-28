"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Database } from "@logistica-ac/shared";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import Sidebar from "../components/sidebar";
import CitySelect from "./city-select";
import StatePill from "./components/state-pill";

type Order = Database["public"]["Tables"]["business_orders"]["Row"];
type Courier = { id: string; name: string };
type Event = Database["public"]["Tables"]["business_order_events"]["Row"];
type AssignmentRef = Pick<Database["public"]["Tables"]["business_order_assignments"]["Row"], "courier_membership_id" | "assigned_at" | "ended_at">;
type Form = { customer_name: string; customer_phone: string; address: string; neighborhood: string; city: string; delivery_instructions: string; description: string; amount_to_collect: string; payment_method: Database["public"]["Enums"]["payment_method"]; payment_status: Database["public"]["Enums"]["payment_status"] };
const empty: Form = { customer_name: "", customer_phone: "", address: "", neighborhood: "", city: "", delivery_instructions: "", description: "", amount_to_collect: "0", payment_method: "not_applicable", payment_status: "not_applicable" };
const states: Record<string, string> = { pending: "Pendiente", picked_up: "Recogido", in_transit: "En camino", delivered: "Entregado", not_delivered: "No entregado", cancelled: "Cancelado" };

const eventLabels: Record<string, string> = { created: "Pedido creado", edited: "Pedido editado", assigned: "Domiciliario asignado", reassigned: "Domiciliario reasignado", unassigned: "Domiciliario desasignado", status_changed: "Cambio de estado", cancelled: "Pedido cancelado" };
const reasonLabels: Record<Database["public"]["Enums"]["non_delivery_reason"], string> = { customer_unresponsive: "Cliente no responde", customer_absent: "Cliente ausente", wrong_address: "Dirección incorrecta", customer_rejected: "Cliente rechaza el pedido", product_issue: "Problemas con el producto", other: "Otro" };
const unassignmentReasons: Record<string, string> = { reassigned: "Reasignación administrativa", courier_deactivated: "Desactivación del domiciliario" };
const reassignmentOrder: Record<string, number> = { unassigned: 0, assigned: 1, reassigned: 2 };

// Utilidades de fecha y opciones de filtro (resumen de pedidos).
const pad2 = (n: number) => String(n).padStart(2, "0");
const localYMD = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const orderLocalDate = (order: Order) => localYMD(new Date(order.created_at));
const monthNames = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
type PeriodMode = "all" | "today" | "7days" | "day" | "month" | "year";
const periodModes: { id: PeriodMode; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "today", label: "Hoy" },
  { id: "7days", label: "Últimos 7 días" },
  { id: "day", label: "Por Día" },
  { id: "month", label: "Por Mes" },
  { id: "year", label: "Por Año" },
];

function compareHistoryEvents(a: Event, b: Event): number {
  const byTime = a.created_at.localeCompare(b.created_at);
  if (byTime !== 0) return byTime;
  if (a.event_type in reassignmentOrder && b.event_type in reassignmentOrder) {
    const byOperation = reassignmentOrder[a.event_type] - reassignmentOrder[b.event_type];
    if (byOperation !== 0) return byOperation;
  }
  return a.id.localeCompare(b.id);
}

function eventCourierMembershipIds(event: Event): string[] {
  const details = event.details;
  if (!details || typeof details !== "object" || Array.isArray(details)) return [];
  return [details.courier_membership_id, details.from, details.to].filter((id): id is string => typeof id === "string");
}

function eventCourierSummary(event: Event, names: Record<string, string>): string {
  const details = event.details;
  if (!details || typeof details !== "object" || Array.isArray(details)) return "";
  const nameFor = (key: string) => typeof details[key] === "string" ? names[details[key] as string] ?? "Domiciliario (identidad conservada)" : "";
  if (event.event_type === "assigned" || event.event_type === "unassigned") {
    const name = nameFor("courier_membership_id");
    return name ? `Domiciliario: ${name}` : "";
  }
  if (event.event_type === "reassigned") {
    const from = nameFor("from");
    const to = nameFor("to");
    return from || to ? `Anterior: ${from || "no disponible"} · Nuevo: ${to || "no disponible"}` : "";
  }
  return "";
}

function eventUnassignmentReason(event: Event): string {
  if (event.event_type !== "unassigned" || !event.details || typeof event.details !== "object" || Array.isArray(event.details)) return "";
  const reason = event.details.reason;
  return typeof reason === "string" ? unassignmentReasons[reason] ?? "" : "";
}

function eventActorSummary(event: Event, names: Record<string, string>): string {
  const actor = names[event.actor_user_id] ?? `Usuario (${event.actor_user_id.slice(0, 8)})`;
  return event.event_type === "status_changed" && (event.new_status === "delivered" || event.new_status === "not_delivered")
    ? `Domiciliario responsable: ${actor}`
    : `Registrado por: ${actor}`;
}

function courierDisplayName(name: string | undefined, membershipId: string): string {
  return name?.trim() && name.trim().toLowerCase() !== "usuario" ? name : `Nombre pendiente (ID ${membershipId.slice(0, 8)})`;
}

function actorDisplayName(name: string | undefined, userId: string): string {
  return name?.trim() && name.trim().toLowerCase() !== "usuario" ? name : `Usuario (ID ${userId.slice(0, 8)})`;
}

export default function OrdersWorkspace({ companyId, companyName }: { companyId: string; companyName: string }) {
  const client = getSupabaseBrowserClient();
  if (!client) return <main className="orders-shell"><p className="orders-message">Configura las variables locales de Supabase.</p></main>;
  return <OrdersPanel db={client} companyId={companyId} companyName={companyName} />;
}

function OrdersPanel({ db, companyId, companyName }: { db: NonNullable<ReturnType<typeof getSupabaseBrowserClient>>; companyId: string; companyName: string }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [eventActors, setEventActors] = useState<Record<string, string>>({});
  const [eventCouriers, setEventCouriers] = useState<Record<string, string>>({});
  const [currentCourier, setCurrentCourier] = useState<Courier | null>(null);
  const [assignmentVersion, setAssignmentVersion] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(empty);
  const [editing, setEditing] = useState(false);
  const [assign, setAssign] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState("");
  const [assignmentError, setAssignmentError] = useState("");
  const [assignments, setAssignments] = useState<{ order_id: string; courier_membership_id: string }[]>([]);
  const [periodMode, setPeriodMode] = useState<PeriodMode>("all");
  const [dayValue, setDayValue] = useState("");
  const [monthValue, setMonthValue] = useState("");
  const [yearValue, setYearValue] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [verified, setVerified] = useState<{ latitude: number; longitude: number; displayName: string; key: string } | null>(null);
  const [verifyingAddress, setVerifyingAddress] = useState(false);
  const [addressCheckFailed, setAddressCheckFailed] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    const { data, error } = await db.from("business_orders").select("*").eq("company_id", companyId).order("created_at", { ascending: false });
    if (error) { setLoadError(`No se pudieron cargar los pedidos: ${error.message}`); setOrders([]); setCouriers([]); setLoading(false); return; }
    setOrders(data ?? []);
    const { data: members, error: membersError } = await db.from("company_memberships").select("id,user_id").eq("company_id", companyId).eq("role", "courier").eq("is_active", true);
    if (membersError) { setLoadError(`No se pudieron cargar los domiciliarios: ${membersError.message}`); setCouriers([]); setLoading(false); return; }
    const active = members ?? [];
    const profileIds = active.map((m) => m.user_id);
    const { data: profiles, error: profilesError } = profileIds.length ? await db.from("profiles").select("id,display_name,is_active").in("id", profileIds).eq("is_active", true) : { data: [], error: null };
    if (profilesError) { setLoadError(`No se pudieron cargar los perfiles de domiciliarios: ${profilesError.message}`); setCouriers([]); setLoading(false); return; }
    const names = new Map((profiles ?? []).map((p) => [p.id, p.display_name]));
    setCouriers(active.map((m) => ({ id: m.id, name: courierDisplayName(names.get(m.user_id), m.id) })));
    const { data: activeAssignments, error: assignmentsError } = await db.from("business_order_assignments").select("order_id,courier_membership_id").eq("company_id", companyId).is("ended_at", null);
    if (assignmentsError) { setLoadError(`No se pudieron cargar las asignaciones: ${assignmentsError.message}`); setAssignments([]); setLoading(false); return; }
    setAssignments(activeAssignments ?? []);
    setLoading(false);
  }, [companyId, db]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    let refreshing = false;
    const refreshWhenVisible = () => {
      if (document.visibilityState !== "visible" || refreshing) return;
      refreshing = true;
      void refresh().finally(() => { refreshing = false; });
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refresh]);
  const current = orders.find((order) => order.id === selected) ?? null;

  // Filtrado por periodo, estado y búsqueda (sobre los pedidos reales).
  const filteredOrders = useMemo(() => {
    const today = localYMD(new Date());
    return orders.filter((order) => {
      const ymd = orderLocalDate(order);
      const [year, month] = ymd.split("-");
      if (periodMode === "today" && ymd !== today) return false;
      if (periodMode === "7days") {
        const since = new Date();
        since.setDate(since.getDate() - 6);
        const from = localYMD(since);
        if (ymd < from || ymd > today) return false;
      }
      if (periodMode === "day" && dayValue && ymd !== dayValue) return false;
      if (periodMode === "month") {
        if (monthValue && month !== monthValue) return false;
        if (yearValue && year !== yearValue) return false;
      }
      if (periodMode === "year" && yearValue && year !== yearValue) return false;
      if (statusFilter !== "all" && order.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const code = `#${order.id.slice(0, 8).toUpperCase()}`;
        const hay = `${code} ${order.id} ${order.customer_name} ${order.address} ${order.city ?? ""} ${order.neighborhood ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, periodMode, dayValue, monthValue, yearValue, statusFilter, search]);

  const kpis = useMemo(() => {
    const courierByOrder = new Map(assignments.map((a) => [a.order_id, a.courier_membership_id]));
    const active = filteredOrders.filter((o) => ["pending", "picked_up", "in_transit"].includes(o.status)).length;
    const delivered = filteredOrders.filter((o) => o.status === "delivered").length;
    const riders = new Set(filteredOrders.filter((o) => o.status === "in_transit").map((o) => courierByOrder.get(o.id)).filter((id): id is string => Boolean(id))).size;
    const issues = filteredOrders.filter((o) => o.status === "not_delivered").length;
    return { active, delivered, riders, issues, rate: filteredOrders.length ? Math.round((delivered / filteredOrders.length) * 100) : 0 };
  }, [filteredOrders, assignments]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    orders.forEach((order) => years.add(orderLocalDate(order).slice(0, 4)));
    years.add(String(new Date().getFullYear()));
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [orders]);

  const periodSummary = useMemo(() => {
    switch (periodMode) {
      case "today": return `Hoy · ${localYMD(new Date())}`;
      case "7days": { const since = new Date(); since.setDate(since.getDate() - 6); return `Últimos 7 días · ${localYMD(since)} al ${localYMD(new Date())}`; }
      case "day": return dayValue ? `Día · ${dayValue}` : "Selecciona un día";
      case "month": return `Mes · ${monthValue ? monthNames[Number(monthValue) - 1] : "Todos"} ${yearValue || ""}`.trim();
      case "year": return `Año · ${yearValue || "Todos"}`;
      default: return "Mostrando todos los pedidos";
    }
  }, [periodMode, dayValue, monthValue, yearValue]);

  // Desplaza suavemente al panel de detalle (formulario) al crear/editar.
  const scrollToForm = useCallback(() => {
    window.requestAnimationFrame(() => {
      document.querySelector(".order-detail")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);

  // Si se llega con ?focus=<id> (desde una notificación), abre ese pedido.
  const focusHandledRef = useRef(false);
  useEffect(() => {
    if (loading || focusHandledRef.current) return;
    const focusId = new URLSearchParams(window.location.search).get("focus");
    if (!focusId || !orders.some((order) => order.id === focusId)) { focusHandledRef.current = true; return; }
    focusHandledRef.current = true;
    setSelected(focusId);
    setEditing(false);
    setForm(empty);
    scrollToForm();
  }, [loading, orders, scrollToForm]);

  // Pedidos que ya tienen un domiciliario asignado (asignación activa).
  const assignedOrderIds = useMemo(() => new Set(assignments.map((a) => a.order_id)), [assignments]);

  useEffect(() => {
    if (!selected || current?.status !== "pending") return;
    let cancelled = false;
    const checkStatus = async () => {
      const { data, error } = await db.from("business_orders").select("status").eq("id", selected).eq("company_id", companyId).maybeSingle();
      if (cancelled || error || !data) return;
      setOrders((previous) => previous.map((order) => order.id === selected ? { ...order, status: data.status } : order));
    };
    const interval = window.setInterval(() => { void checkStatus(); }, 5000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [selected, current?.status, companyId, db]);
  const nonDeliveryEvent = current ? events.find((event) => event.order_id === current.id && event.new_status === "not_delivered") ?? null : null;
  useEffect(() => {
    let cancelled = false;
    if (!selected) { setEvents([]); setCurrentCourier(null); setEventActors({}); setEventCouriers({}); setEventsError(""); setAssignmentError(""); return; }
    setCurrentCourier(null);
    setAssign("");
    setEventsLoading(true); setEventsError(""); setAssignmentError(""); setEvents([]); setEventActors({}); setEventCouriers({});
    void (async () => {
      const { data: eventRows, error: eventError } = await db.from("business_order_events").select("*").eq("order_id", selected).order("created_at", { ascending: true });
      if (cancelled) return;
      if (eventError) setEventsError(`No se pudo cargar el historial: ${eventError.message}`);
      const visibleEvents = eventError ? [] : [...(eventRows ?? [])].sort(compareHistoryEvents);
      setEvents(visibleEvents);

      const { data: assignmentRows, error: assignmentsError } = await db.from("business_order_assignments").select("courier_membership_id,assigned_at,ended_at").eq("order_id", selected).order("assigned_at", { ascending: true });
      if (cancelled) return;
      if (assignmentsError) {
        setAssignmentError(`No se pudo consultar la trazabilidad de asignaciones: ${assignmentsError.message}`);
        setCurrentCourier(null);
        return;
      }

      const assignmentHistory: AssignmentRef[] = assignmentRows ?? [];
      const membershipIds = [...new Set([...assignmentHistory.map((row) => row.courier_membership_id), ...visibleEvents.flatMap(eventCourierMembershipIds)])];
      const { data: members, error: membersError } = membershipIds.length
        ? await db.from("company_memberships").select("id,user_id").eq("company_id", companyId).in("id", membershipIds)
        : { data: [], error: null };
      if (cancelled) return;
      if (membersError) setAssignmentError(`No se pudieron consultar las membresías del historial: ${membersError.message}`);

      const memberRows = members ?? [];
      const actorIds = visibleEvents.map((event) => event.actor_user_id);
      const profileIds = [...new Set([...memberRows.map((member) => member.user_id), ...actorIds])];
      const { data: profiles, error: profilesError } = profileIds.length
        ? await db.from("profiles").select("id,display_name").in("id", profileIds)
        : { data: [], error: null };
      if (cancelled) return;
      if (profilesError) setAssignmentError(`No se pudieron consultar los nombres del historial: ${profilesError.message}`);

      const profilesById = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name]));
      const courierNames: Record<string, string> = {};
      for (const id of membershipIds) {
        const member = memberRows.find((row) => row.id === id);
        courierNames[id] = member ? courierDisplayName(profilesById.get(member.user_id), id) : `Domiciliario (ID ${id.slice(0, 8)})`;
      }
      const actorNames = Object.fromEntries(actorIds.flatMap((id) => {
        return [[id, actorDisplayName(profilesById.get(id), id)]];
      }));
      setEventActors(actorNames);
      setEventCouriers(courierNames);

      const activeAssignment = assignmentHistory.find((row) => row.ended_at === null);
      const isCompleted = current?.status === "delivered" || current?.status === "not_delivered";
      const responsibleAssignment = activeAssignment ?? (isCompleted ? assignmentHistory.at(-1) : undefined);
      if (responsibleAssignment) {
        setCurrentCourier({ id: responsibleAssignment.courier_membership_id, name: courierNames[responsibleAssignment.courier_membership_id] ?? `Domiciliario (ID ${responsibleAssignment.courier_membership_id.slice(0, 8)})` });
      } else {
        setCurrentCourier(null);
      }
    })().catch((error: unknown) => {
      if (!cancelled) setAssignmentError(`No se pudo cargar la trazabilidad del domiciliario: ${error instanceof Error ? error.message : "error desconocido"}`);
    }).finally(() => { if (!cancelled) setEventsLoading(false); });
    return () => { cancelled = true; };
  }, [selected, db, assignmentVersion, companyId, current?.status]);

  async function run(action: () => PromiseLike<{ error: { message: string } | null }>, success: string): Promise<boolean> {
    setBusy(true); setMessage("");
    try {
      const { error } = await action();
      if (error) { setMessage(`No se guardó el cambio: ${error.message}`); return false; }
      setMessage(success); setForm(empty); setEditing(false); await refresh(); return true;
    } catch { setMessage("No se pudo guardar el cambio por un problema de conexión. Vuelve a intentarlo."); return false; }
    finally { setBusy(false); }
  }
  async function geocodeAddress(): Promise<{ latitude: number; longitude: number; displayName: string } | null> {
    try {
      const response = await fetch("/api/geocode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: form.address, city: form.city }) });
      if (!response.ok) return null;
      const data = await response.json();
      if (data.latitude == null || data.longitude == null) return null;
      return { latitude: data.latitude, longitude: data.longitude, displayName: data.displayName ?? `${form.address}, ${form.city}` };
    } catch { return null; }
  }

  async function verifyAddress() {
    if (!form.address.trim() || !form.city.trim()) { setMessage("Escribe la dirección y la ciudad antes de verificar."); return; }
    setVerifyingAddress(true); setAddressCheckFailed(false); setVerified(null);
    const result = await geocodeAddress();
    setVerifyingAddress(false);
    if (!result) { setAddressCheckFailed(true); return; }
    setVerified({ ...result, key: `${form.address}|${form.city}` });
  }

  async function saveOrder() {
    const args = { p_customer_name: form.customer_name, p_customer_phone: form.customer_phone, p_address: form.address, p_neighborhood: form.neighborhood, p_city: form.city, p_instructions: form.delivery_instructions, p_description: form.description, p_amount: Number(form.amount_to_collect), p_method: form.payment_method, p_payment: form.payment_status };
    if (!form.customer_name.trim() || !form.customer_phone.trim() || !form.address.trim() || !form.city.trim() || !form.description.trim() || !Number.isFinite(Number(form.amount_to_collect)) || Number(form.amount_to_collect) < 0) { setMessage("Completa los campos obligatorios y usa un valor a cobrar igual o mayor que cero."); return; }
    const key = `${form.address}|${form.city}`;
    let coords: { latitude: number; longitude: number } | null = verified && verified.key === key ? { latitude: verified.latitude, longitude: verified.longitude } : null;
    if (!coords) {
      const result = await geocodeAddress();
      if (!result) { setMessage("No se pudo verificar la dirección. Revisa que sea correcta y específica antes de guardar."); return; }
      coords = { latitude: result.latitude, longitude: result.longitude };
      setVerified({ ...result, key });
    }
    await run(() => editing && current ? db.rpc("edit_business_order", { p_order: current.id, ...args, p_latitude: coords.latitude, p_longitude: coords.longitude }) : db.rpc("create_business_order", { p_company: companyId, ...args, p_latitude: coords.latitude, p_longitude: coords.longitude }).then(({ error }) => ({ error })), editing ? "Pedido actualizado." : "Pedido creado.");
  }
  async function assignCourier() {
    if (!current || !assign) return;
    const { data: latestOrder, error: latestOrderError } = await db.from("business_orders").select("status").eq("id", current.id).eq("company_id", companyId).maybeSingle();
    if (latestOrderError || !latestOrder) { setMessage(`No se pudo confirmar el estado actual del pedido${latestOrderError ? `: ${latestOrderError.message}` : ". Recarga la lista antes de continuar."}`); return; }
    if (latestOrder.status !== "pending") {
      setMessage("La asignación solo está disponible mientras el pedido está pendiente. Se actualizó el detalle.");
      await refresh();
      return;
    }
    const activeAssignment = await db.from("business_order_assignments").select("id").eq("order_id", current.id).is("ended_at", null).maybeSingle();
    if (activeAssignment.error) { setMessage(`No se pudo comprobar la asignación actual: ${activeAssignment.error.message}`); return; }
    setBusy(true); setMessage("");
    try {
      const result = activeAssignment.data
        ? await db.rpc("reassign_courier", { p_order: current.id, p_new_membership: assign })
        : await db.rpc("assign_courier", { p_order: current.id, p_courier_membership: assign });
      if (result.error) { setMessage(`No se guardó la asignación: ${result.error.message}`); return; }
      if (!result.data) { setMessage("La respuesta no confirmó el guardado. Recarga el pedido antes de volver a intentarlo."); return; }
      const { data: savedAssignment, error: verifyError } = await db.from("business_order_assignments").select("courier_membership_id").eq("order_id", current.id).is("ended_at", null).maybeSingle();
      if (verifyError || savedAssignment?.courier_membership_id !== assign) {
        setMessage(verifyError ? `La operación respondió, pero no se pudo confirmar la asignación: ${verifyError.message}` : "La operación respondió, pero la asignación actual no coincide. Recarga el pedido antes de volver a intentarlo.");
        setAssignmentVersion((version) => version + 1);
        return;
      }
      setMessage(activeAssignment.data ? "Reasignación guardada y confirmada." : "Asignación guardada y confirmada.");
      setAssign("");
      setAssignmentVersion((version) => version + 1);
      await refresh();
    } catch { setMessage("No se pudo confirmar la asignación por un problema de conexión. Recarga el pedido antes de volver a intentarlo."); }
    finally { setBusy(false); }
  }

  return <main className="orders-shell">
    <Sidebar />
    <div className="orders-content"><div className="orders-title"><div><p className="eyebrow">GESTIÓN EMPRESARIAL</p><h1>Pedidos</h1><p className="muted">Crea pedidos, asigna domiciliarios y revisa sus movimientos.</p></div><button className="button" onClick={() => { setSelected(null); setEditing(false); setForm(empty); scrollToForm(); }}>+ Crear pedido</button></div>
      {message && <p className="orders-message" role="status">{message}</p>}{loadError && <p className="orders-message" role="alert">{loadError}</p>}

      {/* Resumen (KPIs) y filtros: se recalculan con los pedidos reales. */}
      <section className="orders-kpis" aria-label="Resumen de pedidos">
        <div className="orders-kpi"><span className="orders-kpi-label">Pedidos Activos</span><strong>{kpis.active}</strong><small>Pendientes y en camino</small></div>
        <div className="orders-kpi"><span className="orders-kpi-label">Entregas Completadas</span><strong>{kpis.delivered}</strong><small>{kpis.rate}% de éxito en el filtro</small></div>
        <div className="orders-kpi"><span className="orders-kpi-label">Domiciliarios en Ruta</span><strong>{kpis.riders}</strong><small>Con envíos en camino</small></div>
        <div className="orders-kpi"><span className="orders-kpi-label">Incidencias / Novedades</span><strong>{kpis.issues}</strong><small>Atención inmediata</small></div>
      </section>

      <section className="orders-filters" aria-label="Filtros de pedidos">
        <div className="orders-filter-row">
          <div className="orders-period-btns">
            {periodModes.map((mode) => (
              <button key={mode.id} type="button" className={`orders-period-btn${periodMode === mode.id ? " is-active" : ""}`} onClick={() => setPeriodMode(mode.id)}>{mode.label}</button>
            ))}
          </div>
          <span className="orders-filter-summary">{periodSummary}</span>
        </div>
        <div className="orders-filter-grid">
          <label>Día<input type="date" value={dayValue} disabled={periodMode !== "day"} onChange={(e) => setDayValue(e.target.value)} /></label>
          <label>Mes<select value={monthValue} disabled={periodMode !== "month"} onChange={(e) => setMonthValue(e.target.value)}><option value="">Todos los meses</option>{monthNames.map((name, index) => <option key={name} value={String(index + 1)}>{name}</option>)}</select></label>
          <label>Año<select value={yearValue} disabled={periodMode !== "month" && periodMode !== "year"} onChange={(e) => setYearValue(e.target.value)}><option value="">Todos los años</option>{availableYears.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
          <label>Estado<select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="all">Todos los estados</option>{Object.entries(states).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Buscar<input type="search" placeholder="ID, cliente, domiciliario o dirección…" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        </div>
      </section>

      <div className="orders-grid"><section className="orders-list"><h2>Pedidos de la empresa</h2>{loading ? <p className="muted" role="status">Cargando pedidos…</p> : !loadError && filteredOrders.length === 0 && <p className="muted">{orders.length === 0 ? "Aún no hay pedidos." : "Ningún pedido coincide con los filtros."}</p>}{filteredOrders.map((order) => <button key={order.id} className={`order-row ${selected === order.id ? "active" : ""}`} onClick={() => { setSelected(order.id); setEditing(false); setForm(empty); }}><span><b>{order.customer_name}</b><small>{order.address} · {order.city}</small></span><StatePill status={order.status} assigned={assignedOrderIds.has(order.id)} /></button>)}</section>
      <section className="order-detail">
        {(selected === null || editing) ? <><h2>{editing ? "Editar pedido abierto" : "Nuevo pedido"}</h2><p className="muted">Los campos con * son obligatorios. Los cambios se guardan con el registro de auditoría del servidor.</p><div className="order-form">
          <label>Nombre del cliente *<input value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} /></label><label>Teléfono *<input value={form.customer_phone} onChange={(e) => setForm({ ...form, customer_phone: e.target.value })} /></label><label>Dirección *<input value={form.address} onChange={(e) => { setForm({ ...form, address: e.target.value }); setVerified(null); setAddressCheckFailed(false); }} /></label><div className="address-check"><button type="button" className="button secondary" onClick={() => void verifyAddress()} disabled={verifyingAddress}>{verifyingAddress ? "Verificando…" : "Verificar dirección"}</button>{verified && verified.key === `${form.address}|${form.city}` ? <span className="address-ok">✓ {verified.displayName}</span> : addressCheckFailed ? <span className="address-error">✗ No se pudo verificar la dirección</span> : null}</div><label>Barrio<input value={form.neighborhood} onChange={(e) => setForm({ ...form, neighborhood: e.target.value })} /></label><label>Ciudad *<CitySelect value={form.city} onChange={(city) => { setForm({ ...form, city }); setVerified(null); setAddressCheckFailed(false); }} /></label><label>Valor a cobrar<input type="number" min="0" step="0.01" value={form.amount_to_collect} onChange={(e) => setForm({ ...form, amount_to_collect: e.target.value })} /></label><label>Modalidad de pago<select value={form.payment_method} onChange={(e) => { const method = e.target.value as Form["payment_method"]; setForm({ ...form, payment_method: method, payment_status: method === "not_applicable" ? "not_applicable" : form.payment_status === "not_applicable" ? "pending" : form.payment_status }); }}><option value="not_applicable">No aplica</option><option value="cash">Efectivo</option><option value="transfer">Transferencia</option><option value="card">Tarjeta</option><option value="other">Otro</option></select></label><label>Estado de pago<select value={form.payment_status} onChange={(e) => setForm({ ...form, payment_status: e.target.value as Form["payment_status"] })}>{form.payment_method === "not_applicable" ? <option value="not_applicable">No aplica</option> : <><option value="pending">Pendiente</option><option value="paid">Pagado</option><option value="not_paid">No pagado</option><option value="partially_paid">Parcial</option></>}</select></label><label className="wide">Descripción del pedido *<textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label><label className="wide">Indicaciones de entrega<textarea value={form.delivery_instructions} onChange={(e) => setForm({ ...form, delivery_instructions: e.target.value })} /></label></div><button className="button" disabled={busy} onClick={() => void saveOrder()}>{busy ? "Guardando…" : editing ? "Guardar cambios" : "Crear pedido"}</button>{editing && <button className="button ghost" onClick={() => { setEditing(false); setForm(empty); }}>Volver</button>}</> : current ? <><div className="detail-heading"><div><p className="eyebrow">DETALLE DEL PEDIDO</p><h2>{current.customer_name}</h2></div><StatePill status={current.status} assigned={assignedOrderIds.has(current.id)} /></div><div className="detail-fields"><p><b>Teléfono</b>{current.customer_phone}</p><p><b>Dirección</b>{current.address}{current.neighborhood ? `, ${current.neighborhood}` : ""}, {current.city}</p><p><b>Descripción</b>{current.description}</p><p><b>Indicaciones</b>{current.delivery_instructions || "Sin indicaciones"}</p><p><b>Pago</b>{current.payment_method} · {current.payment_status} · ${Number(current.amount_to_collect).toLocaleString("es-CO")}</p>{current.status === "not_delivered" && <p><b>Motivo de no entrega</b>{eventsLoading ? "Cargando historial…" : eventsError ? "No se pudo confirmar el motivo." : nonDeliveryEvent?.reason ? reasonLabels[nonDeliveryEvent.reason] : "No hay un motivo registrado."}{nonDeliveryEvent?.note ? " · " + nonDeliveryEvent.note : ""}</p>}<p><b>{current.status === "delivered" || current.status === "not_delivered" ? "Domiciliario responsable" : "Domiciliario asignado"}</b>{currentCourier ? currentCourier.name : assignmentError ? "No se pudo confirmar la trazabilidad." : current.status === "delivered" || current.status === "not_delivered" ? "No hay domiciliario registrado." : "Sin asignar"}</p></div>
          {!["delivered", "not_delivered", "cancelled"].includes(current.status) && <><div className="order-actions"><button className="button secondary" onClick={() => { setForm({ customer_name: current.customer_name, customer_phone: current.customer_phone, address: current.address, neighborhood: current.neighborhood ?? "", city: current.city, delivery_instructions: current.delivery_instructions ?? "", description: current.description, amount_to_collect: String(current.amount_to_collect), payment_method: current.payment_method, payment_status: current.payment_status }); setEditing(true); scrollToForm(); }}>Editar</button><button className="button danger" disabled={busy} onClick={() => { if (window.confirm("¿Cancelar este pedido? Se conservará su historial.")) void run(() => db.rpc("cancel_business_order", { p_order: current.id, p_note: "" }), "Pedido cancelado."); }}>Cancelar</button></div>{current.status === "pending" && <div className="assign-box"><p><b>Domiciliario asignado actualmente:</b> {currentCourier ? currentCourier.name === "Usuario" ? "Nombre pendiente de completar en la aplicación móvil" : currentCourier.name : eventsError ? "No se pudo confirmar asignación" : "Sin asignar"}</p><label>Asignar o reasignar domiciliario<select value={assign || currentCourier?.id || ""} onChange={(e) => setAssign(e.target.value)}><option value="">Selecciona un domiciliario activo</option>{currentCourier && !couriers.some((c) => c.id === currentCourier.id) && <option value={currentCourier.id} disabled>{currentCourier.name} (asignado actualmente)</option>}{couriers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.id === currentCourier?.id ? " (asignado actualmente)" : ""}</option>)}</select></label><button className="button" disabled={!assign || assign === currentCourier?.id || busy} onClick={() => void assignCourier()}>{currentCourier ? "Guardar reasignación" : "Guardar asignación"}</button></div>}</>}
          <h3>Historial</h3>{eventsLoading && <p className="muted" role="status">Cargando historial…</p>}{eventsError && <p className="orders-message" role="alert">{eventsError}</p>}{!eventsLoading && !eventsError && events.length === 0 && <p className="muted">Este pedido aún no tiene movimientos.</p>}{assignmentError && <p className="orders-message" role="alert">{assignmentError}</p>}<ol className="event-list">{events.map((event) => <li key={event.id}><span className="event-dot" /><div><b>{eventLabels[event.event_type] ?? "Movimiento registrado"}{event.new_status ? ` · ${states[event.new_status] ?? "Estado actualizado"}` : ""}</b><small>{new Date(event.created_at).toLocaleString("es-CO")}{event.actor_user_id ? ` · ${eventActorSummary(event, eventActors)}` : ""}{eventCourierSummary(event, eventCouriers) ? ` · ${eventCourierSummary(event, eventCouriers)}` : ""}{eventUnassignmentReason(event) ? ` · Causa: ${eventUnassignmentReason(event)}` : ""}{event.reason ? ` · Motivo de no entrega: ${reasonLabels[event.reason] ?? "Otro"}` : ""}{event.note ? ` · Observación: ${event.note}` : ""}</small></div></li>)}</ol>
        </> : <div className="empty-detail"><span>Selecciona un pedido</span><p>o crea uno nuevo para comenzar.</p></div>}
      </section></div>
    </div>
  </main>;
}
