import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@logistica-ac/shared";
import NetInfo from "@react-native-community/netinfo";
import {
  BottomNavigation,
  BrandHeader,
  OrderProgress,
  RouteIllustration,
  StatusBadge,
  eventLabels,
  initials,
  palette,
  paymentMethodLabel,
  paymentStatusLabel,
  reasonLabels,
  statusLabels,
  type MobileTab,
  type OrderEvent,
  type OrderStatus,
} from "./mobile-ui";
import HomeDashboard from "./HomeDashboard";
import { formatDistance, optimizeRoute } from "./route";
import { useCurrentLocation } from "./useLocation";
import { notifyNewOrder, registerPushToken } from "./notifications";
import { subscribeToCompanyOrders, sendLocationPing, mapPremiumError, type PremiumError } from "./liveTracking";
import { enqueueOfflinePing, clearOfflinePings, flushOfflinePings, isNetworkError } from "./offlineQueue";
import { useCourierAvailability, useCourierLocationTracking } from "./availability";

type Order = Database["public"]["Tables"]["business_orders"]["Row"] | Database["public"]["Tables"]["personal_orders"]["Row"];
type Profile = { name: string; experience: "courier_mobile" | "personal_mobile"; userId: string; membershipId?: string; companyName?: string; companyId?: string };
type Form = {
  customer_name: string;
  customer_phone: string;
  address: string;
  neighborhood: string;
  city: string;
  instructions: string;
  description: string;
  amount: string;
  method: Database["public"]["Enums"]["payment_method"];
  payment: Database["public"]["Enums"]["payment_status"];
};

const emptyForm: Form = {
  customer_name: "", customer_phone: "", address: "", neighborhood: "", city: "",
  instructions: "", description: "", amount: "0", method: "not_applicable", payment: "not_applicable",
};

type Props = { client: SupabaseClient<Database>; profile: Profile; onSignOut: () => void };

function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function OrdersScreen({ client, profile, onSignOut }: Props) {
  const personal = profile.experience === "personal_mobile";
  const [tab, setTab] = useState<MobileTab>("home");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "picked" | "delivered">("all");
  const [profileName, setProfileName] = useState(profile.name);
  const [newProfileName, setNewProfileName] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [events, setEvents] = useState<OrderEvent[]>([]);
  const [form, setForm] = useState<Form>(emptyForm);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [reason, setReason] = useState<Database["public"]["Enums"]["non_delivery_reason"] | null>(null);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [messageKind, setMessageKind] = useState<"success" | "error">("success");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState("");
  const operationInProgress = useRef(false);
  const [premiumError, setPremiumError] = useState<PremiumError | null>(null);
  const pingTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const flushTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const pingState = useRef({ lastAt: 0, lastLat: 0, lastLng: 0, stopped: false });
  const selected = orders.find((order) => order.id === selectedId) ?? null;
  const pendingOrders = orders.filter((order) => order.status === "pending");
  const activeOrders = orders.filter((order) => order.status === "picked_up" || order.status === "in_transit");
  const deliveredOrders = orders.filter((order) => order.status === "delivered");
  const spotlight = pendingOrders[0] ?? activeOrders[0] ?? orders[0] ?? null;
  const nameNeedsCompletion = profileName.trim().toLocaleLowerCase("es-CO") === "usuario";

  const { coords } = useCurrentLocation(!personal);
  const { isActive, toggle } = useCourierAvailability(client, !personal);
  useCourierLocationTracking(client, !personal, isActive, coords);
  const inactiveNoticeAt = useRef(0);
  const coordsRef = useRef(coords);
  coordsRef.current = coords;
  const ordersRef = useRef(orders);
  ordersRef.current = orders;

  const stopForPremium = useCallback((premium: PremiumError) => {
    setPremiumError(premium);
    pingState.current.stopped = true;
    if (pingTimer.current) { clearInterval(pingTimer.current); pingTimer.current = null; }
    if (flushTimer.current) { clearInterval(flushTimer.current); flushTimer.current = null; }
    void clearOfflinePings();
  }, []);

  function showInactiveNotice() {
    const now = Date.now();
    if (now - inactiveNoticeAt.current < 2000) return;
    inactiveNoticeAt.current = now;
    showMessage("Debes estar Activo para operar. Actívate desde el botón superior.", "error");
  }

  function requireActive(): boolean {
    if (!personal && !isActive) { showInactiveNotice(); return false; }
    return true;
  }

  const flushQueue = useCallback(async () => {
    if (pingState.current.stopped) return;
    const activeIds = new Set(ordersRef.current.filter((o) => o.status === "in_transit").map((o) => o.id));
    const premium = await flushOfflinePings(client, activeIds);
    if (premium) stopForPremium(premium);
  }, [client, stopForPremium]);

  const businessOrders = orders as Database["public"]["Tables"]["business_orders"]["Row"][];
  const routable = !personal ? businessOrders.filter((o) => o.status === "picked_up" || o.status === "in_transit") : [];
  const route = optimizeRoute(routable, coords);
  const routeDistance = route.reduce((sum, r) => sum + r.distanceMeters, 0);
  const routeById = new Map(route.map((r) => [r.order.id, r]));
  const displayOrders = useMemo(() => {
    if (personal || route.length === 0) return orders;
    const routedIds = new Set(route.map((r) => r.order.id));
    return [...route.map((r) => r.order as Order), ...orders.filter((o) => !routedIds.has(o.id))];
  }, [personal, route, orders]);

  function showMessage(text: string, kind: "success" | "error") {
    setMessage(text);
    setMessageKind(kind);
  }

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError("");
    try {
      const { data, error } = personal
        ? await client.from("personal_orders").select("*").order("created_at", { ascending: false })
        : await client.from("business_orders").select("*").eq("company_id", profile.companyId!).order("created_at", { ascending: false });
      if (error) {
        setLoadError(personal
          ? `No se pudieron cargar tus pedidos: ${error.message}`
          : `No se pudieron cargar los pedidos asignados: ${error.message}`);
        setOrders([]);
      } else {
        setOrders(data ?? []);
      }
    } catch {
      setLoadError("No se pudieron cargar los pedidos. Comprueba la conexión e inténtalo de nuevo.");
      setOrders([]);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [client, personal, profile.companyId]);

  useEffect(() => { void refresh(); }, [refresh]);

  // Detección de pedidos nuevos (solo domiciliarios): notificación local + aviso en pantalla.
  const knownOrderIds = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (personal) return;
    const ids = new Set(orders.map((o) => o.id));
    if (knownOrderIds.current === null) { knownOrderIds.current = ids; return; }
    const fresh = orders.filter((o) => !knownOrderIds.current!.has(o.id) && o.status === "pending");
    if (fresh.length > 0) {
      for (const order of fresh) {
        void notifyNewOrder(order.customer_name, order.address);
        showMessage(`Nuevo pedido asignado: ${order.customer_name}`, "success");
      }
    }
    knownOrderIds.current = ids;
  }, [orders, personal]);

  // Preparación de notificaciones push y refresco automático cada 25 s (solo domiciliarios).
  useEffect(() => {
    if (personal) return;
    void registerPushToken(client);
    const interval = setInterval(() => { void refresh(true); }, 25000);
    return () => clearInterval(interval);
  }, [personal, refresh, client]);

  // Suscripción en tiempo real a cambios de pedidos de la empresa (solo domiciliarios).
  useEffect(() => {
    if (personal || !profile.companyId) return;
    const sub = subscribeToCompanyOrders(client, profile.companyId, () => {
      void refresh(true);
    });
    return () => sub.unsubscribe();
  }, [personal, profile.companyId, client, refresh]);

  // Pings de ubicación con throttling: prioriza el pedido seleccionado si está
  // en tránsito; si no, sigue al primer pedido en tránsito de la lista.
  const pingTarget = !personal
    ? (selected?.status === "in_transit" ? selected : orders.find((o) => o.status === "in_transit") ?? null)
    : null;
  useEffect(() => {
    if (!pingTarget) {
      if (pingTimer.current) { clearInterval(pingTimer.current); pingTimer.current = null; }
      return;
    }
    const orderId = pingTarget.id;
    const send = async () => {
      const c = coordsRef.current;
      if (!c || pingState.current.stopped) return;
      if (pingState.current.lastAt !== 0 && distanceMeters(pingState.current.lastLat, pingState.current.lastLng, c.latitude, c.longitude) < 20) return;
      try {
        await sendLocationPing(client, orderId, c.latitude, c.longitude);
        pingState.current = { lastAt: Date.now(), lastLat: c.latitude, lastLng: c.longitude, stopped: false };
      } catch (error) {
        const premium = mapPremiumError(error);
        if (premium) {
          stopForPremium(premium);
        } else if (isNetworkError(error)) {
          await enqueueOfflinePing({ orderId, lat: c.latitude, lng: c.longitude, recordedAt: Date.now() });
        }
        // errores no premium y no red se ignoran.
      }
    };
    void send();
    pingTimer.current = setInterval(() => { void send(); }, 15000);
    return () => {
      if (pingTimer.current) { clearInterval(pingTimer.current); pingTimer.current = null; }
    };
  }, [pingTarget?.id, personal, client, stopForPremium]);

  // Cola offline: reintento periódico y al recuperar conexión.
  useEffect(() => {
    if (personal) return;
    void flushQueue();
    flushTimer.current = setInterval(() => { void flushQueue(); }, 30000);
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (state.isConnected) void flushQueue();
    });
    return () => {
      if (flushTimer.current) { clearInterval(flushTimer.current); flushTimer.current = null; }
      unsubscribe();
    };
  }, [personal, flushQueue]);

  useEffect(() => {
    if (!selectedId) {
      setEvents([]);
      setEventsError("");
      setEventsLoading(false);
      return;
    }
    let cancelled = false;
    setEventsLoading(true);
    setEventsError("");
    setEvents([]);
    void (async () => {
      try {
        if (personal) {
          const { data, error } = await client.from("personal_order_events")
            .select("id,event_type,old_status,new_status,created_at")
            .eq("order_id", selectedId)
            .order("created_at", { ascending: true });
          if (cancelled) return;
          if (error) setEventsError(`No se pudo cargar el historial: ${error.message}`);
          else setEvents(data ?? []);
        } else {
          const { data, error } = await client.from("business_order_events")
            .select("id,event_type,old_status,new_status,reason,note,created_at")
            .eq("order_id", selectedId)
            .order("created_at", { ascending: true });
          if (cancelled) return;
          if (error) setEventsError(`No se pudo cargar el historial: ${error.message}`);
          else setEvents(data ?? []);
        }
      } catch {
        if (!cancelled) setEventsError("No se pudo cargar el historial. Comprueba la conexión e inténtalo de nuevo.");
      } finally {
        if (!cancelled) setEventsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [client, personal, selectedId]);

  async function saveProfileName() {
    const name = newProfileName.trim();
    if (name.length < 2 || name.length > 100) {
      showMessage("Escribe tu nombre real entre 2 y 100 caracteres.", "error");
      return;
    }
    if (operationInProgress.current) return;
    operationInProgress.current = true;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await client.from("profiles").update({ display_name: name }).eq("id", profile.userId).select("id").maybeSingle();
      if (error || !data) {
        showMessage(error?.message ?? "No se pudo guardar el nombre en tu perfil.", "error");
        return;
      }
      setProfileName(name);
      setNewProfileName("");
      showMessage("Nombre guardado en tu perfil.", "success");
    } catch {
      showMessage("No se pudo guardar el nombre por un problema de conexión. Vuelve a intentarlo.", "error");
    } finally {
      operationInProgress.current = false;
      setBusy(false);
    }
  }

  function updateForm(key: keyof Form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updatePaymentMethod(method: Form["method"]) {
    setForm((current) => ({
      ...current,
      method,
      payment: method === "not_applicable" ? "not_applicable" : current.payment === "not_applicable" ? "pending" : current.payment,
    }));
  }

  function startCreate() {
    setForm(emptyForm);
    setSelectedId(null);
    setEditing(false);
    setCreating(true);
    setTab("orders");
    setMessage("");
  }

  function startEdit() {
    if (!personal || !selected || selected.status !== "pending") return;
    setForm({
      customer_name: selected.customer_name,
      customer_phone: selected.customer_phone,
      address: selected.address,
      neighborhood: selected.neighborhood ?? "",
      city: selected.city,
      instructions: selected.delivery_instructions ?? "",
      description: selected.description,
      amount: String(selected.amount_to_collect),
      method: selected.payment_method,
      payment: selected.payment_status,
    });
    setEditing(true);
    setCreating(false);
  }

  async function saveOrder() {
    if (!form.customer_name.trim() || !form.customer_phone.trim() || !form.address.trim() || !form.city.trim() || !form.description.trim() || !Number.isFinite(Number(form.amount)) || Number(form.amount) < 0) {
      showMessage("Completa los campos obligatorios y revisa el valor a cobrar.", "error");
      return;
    }
    if (operationInProgress.current) return;
    operationInProgress.current = true;
    setBusy(true);
    setMessage("");
    const args = {
      p_customer_name: form.customer_name.trim(),
      p_customer_phone: form.customer_phone.trim(),
      p_address: form.address.trim(),
      p_neighborhood: form.neighborhood.trim(),
      p_city: form.city.trim(),
      p_instructions: form.instructions.trim(),
      p_description: form.description.trim(),
      p_amount: Number(form.amount),
      p_method: form.method,
      p_payment: form.payment,
    };
    try {
      const result = editing && selected
        ? await client.rpc("edit_personal_order", { p_order: selected.id, ...args })
        : await client.rpc("create_personal_order", args);
      if (result.error) {
        showMessage(`No se pudo guardar el pedido: ${result.error.message}`, "error");
      } else {
        setForm(emptyForm);
        setEditing(false);
        setCreating(false);
        setSelectedId(null);
        showMessage(editing ? "Pedido actualizado." : "Pedido creado.", "success");
        await refresh();
      }
    } catch {
      showMessage("No se pudo guardar el pedido por un problema de conexión. Inténtalo de nuevo.", "error");
    } finally {
      operationInProgress.current = false;
      setBusy(false);
    }
  }

  async function cancelPersonalOrder() {
    if (!selected || operationInProgress.current) return;
    operationInProgress.current = true;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await client.rpc("cancel_personal_order", { p_order: selected.id });
      if (error) showMessage(`No se pudo cancelar el pedido: ${error.message}`, "error");
      else {
        showMessage("Pedido cancelado.", "success");
        await refresh();
      }
    } catch {
      showMessage("No se pudo cancelar el pedido por un problema de conexión. Inténtalo de nuevo.", "error");
    } finally {
      operationInProgress.current = false;
      setBusy(false);
    }
  }

  async function changeHomeOrderStatus(order: { id: string }, status: OrderStatus) {
    if (operationInProgress.current) return;
    if (!requireActive()) return;
    operationInProgress.current = true;
    setBusy(true);
    setMessage("");
    const previousStatus = orders.find((o) => o.id === order.id)?.status;
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status } : o)));
    try {
      const { error } = await client.rpc("set_business_order_status", { p_order: order.id, p_status: status });
      if (error) {
        setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: previousStatus ?? o.status } : o)));
        showMessage(`No se pudo actualizar el pedido: ${error.message}`, "error");
      } else {
        showMessage(`Pedido actualizado: ${statusLabels[status].toLocaleLowerCase("es-CO")}.`, "success");
        await refresh(true);
      }
    } catch {
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: previousStatus ?? o.status } : o)));
      showMessage("No se pudo actualizar el estado por un problema de conexión. Inténtalo de nuevo.", "error");
    } finally {
      operationInProgress.current = false;
      setBusy(false);
    }
  }

  async function markAsPickedUp(order: Order) {
    if (operationInProgress.current) return;
    if (!requireActive()) return;
    operationInProgress.current = true;
    setBusy(true);
    setMessage("");
    const previousStatus = order.status;
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: "picked_up" as OrderStatus } : o)));
    try {
      const { error } = await client.rpc("set_business_order_status", { p_order: order.id, p_status: "picked_up" });
      if (error) {
        setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: previousStatus as OrderStatus } : o)));
        showMessage(`No se pudo marcar como recogido: ${error.message}`, "error");
      } else {
        showMessage("Pedido marcado como recogido.", "success");
        await refresh(true);
      }
    } catch {
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: previousStatus as OrderStatus } : o)));
      showMessage("No se pudo marcar como recogido por un problema de conexión. Inténtalo de nuevo.", "error");
    } finally {
      operationInProgress.current = false;
      setBusy(false);
    }
  }

  async function changeCourierStatus(status: OrderStatus) {
    if (!selected) return;
    if (!requireActive()) return;
    if (status === "not_delivered" && !reason) {
      showMessage("Selecciona el motivo por el que no se pudo entregar.", "error");
      return;
    }
    if (status === "not_delivered" && reason === "other" && !note.trim()) {
      showMessage("Escribe una observación para el motivo «Otro».", "error");
      return;
    }
    if (operationInProgress.current) return;
    operationInProgress.current = true;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await client.rpc("set_business_order_status", {
        p_order: selected.id,
        p_status: status,
        p_reason: status === "not_delivered" ? reason ?? undefined : undefined,
        p_note: status === "not_delivered" && reason === "other" ? note.trim() : undefined,
      });
      if (error) showMessage(`No se pudo actualizar el pedido: ${error.message}`, "error");
      else {
        showMessage(`Pedido actualizado: ${statusLabels[status].toLocaleLowerCase("es-CO")}.`, "success");
        setReason(null);
        setNote("");
        await refresh();
      }
    } catch {
      showMessage("No se pudo actualizar el estado por un problema de conexión. Inténtalo de nuevo.", "error");
    } finally {
      operationInProgress.current = false;
      setBusy(false);
    }
  }

  function openOrder(order: Order) {
    setSelectedId(order.id);
    setReason(null);
    setNote("");
    setMessage("");
    setTab("orders");
  }

  function renderLoadState() {
    if (loading) return <View style={styles.centerState}><ActivityIndicator color={palette.orange} /><Text style={styles.body}>Cargando pedidos…</Text></View>;
    if (loadError) return <View style={styles.errorCard}><Text style={styles.errorText}>{loadError}</Text><Pressable accessibilityRole="button" style={styles.retryButton} onPress={() => void refresh()}><Text style={styles.retryText}>Reintentar</Text></Pressable></View>;
    return null;
  }

  function renderOrderDetails(order: Order) {
    const paymentSummary = `${paymentMethodLabel(order.payment_method)} · ${paymentStatusLabel(order.payment_status)}`;
    const amount = Number(order.amount_to_collect).toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
    return (
      <View style={styles.panel}>
        <View style={styles.detailHeading}>
          <View style={{ flex: 1 }}><Text style={styles.cardEyebrow}>DETALLE DEL PEDIDO</Text><Text style={styles.cardTitle}>{order.customer_name}</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar detalle" style={styles.closeButton} onPress={() => setSelectedId(null)}><Text style={styles.closeText}>×</Text></Pressable>
        </View>
        <View style={styles.statusRow}><Text style={styles.fieldLabel}>Estado actual</Text><StatusBadge status={order.status} /></View>
        <Text style={styles.sectionTitle}>Seguimiento</Text>
        <OrderProgress status={order.status} events={events} />
        <View style={styles.divider} />
        <Text style={styles.sectionTitle}>Entrega</Text>
        <InfoLine label="Persona que recibe" value={order.customer_name} />
        <InfoLine label="Teléfono" value={order.customer_phone} />
        <InfoLine label="Dirección" value={[order.address, order.neighborhood, order.city].filter(Boolean).join(", ")} />
        <InfoLine label="Descripción" value={order.description} />
        {!!order.delivery_instructions && <InfoLine label="Indicaciones" value={order.delivery_instructions} />}
        <View style={styles.paymentCard}><Text style={styles.fieldLabel}>Pago</Text><Text style={styles.paymentText}>{paymentSummary}</Text><Text style={styles.amount}>{amount}</Text></View>

        {personal && order.status === "pending" && (
          <View style={styles.actionRow}>
            <ActionButton label="Editar pedido" disabled={busy} onPress={startEdit} />
            <ActionButton label="Cancelar" variant="danger" disabled={busy} onPress={() => void cancelPersonalOrder()} />
          </View>
        )}

        {!personal && <CourierActions order={order} busy={busy} reason={reason} setReason={setReason} note={note} setNote={setNote} onStatus={changeCourierStatus} />}

        <Text style={styles.sectionTitle}>Historial del pedido</Text>
        {eventsLoading && <View style={styles.centerState}><ActivityIndicator color={palette.orange} /><Text style={styles.body}>Cargando historial…</Text></View>}
        {!!eventsError && <Text accessibilityRole="alert" style={styles.errorText}>{eventsError}</Text>}
        {!eventsLoading && !eventsError && events.length === 0 && <Text style={styles.muted}>Aún no hay movimientos para mostrar.</Text>}
        {events.map((event) => <HistoryItem key={event.id} event={event} />)}
      </View>
    );
  }

  function renderOrderList() {
    const loadingState = renderLoadState();
    const statusFilterSets: Record<string, string[]> = {
      pending: ["pending"],
      picked: ["picked_up", "in_transit"],
      delivered: ["delivered"],
    };
    const filteredOrders = statusFilter === "all" ? displayOrders : displayOrders.filter((order) => statusFilterSets[statusFilter].includes(order.status));
    return (
      <>
        <View style={styles.sectionHeading}>
          <View style={{ flex: 1 }}><Text style={styles.eyebrow}>{personal ? "TU ESPACIO PERSONAL" : "TU JORNADA"}</Text><Text style={styles.pageTitle}>{personal ? "Mis pedidos" : "Pedidos asignados"}</Text></View>
          {personal && !creating && !editing && <Pressable accessibilityRole="button" style={styles.addButton} onPress={startCreate}><Text style={styles.addButtonText}>+ Crear</Text></Pressable>}
        </View>
        {!personal && (
          <View style={styles.filterTabs}>
            <FilterTab label="Pendientes por recoger" count={pendingOrders.length} active={statusFilter === "pending"} onPress={() => setStatusFilter(statusFilter === "pending" ? "all" : "pending")} />
            <FilterTab label="Pedidos recogidos" count={activeOrders.length} active={statusFilter === "picked"} onPress={() => setStatusFilter(statusFilter === "picked" ? "all" : "picked")} />
            <FilterTab label="Pedidos entregados" count={deliveredOrders.length} active={statusFilter === "delivered"} onPress={() => setStatusFilter(statusFilter === "delivered" ? "all" : "delivered")} />
          </View>
        )}
        {!personal && route.length > 0 && (
          <View style={styles.routeBanner}>
            <Ionicons name="git-branch-outline" size={14} color={palette.cyan} />
            <Text style={styles.routeBannerText}>Ruta optimizada: {route.length} paradas · {formatDistance(routeDistance)}</Text>
          </View>
        )}
        {(creating || editing) ? renderPersonalForm() : (
          <>
            {loadingState}
            {!loading && !loadError && filteredOrders.length === 0 && <EmptyState title={personal ? "Aún no tienes pedidos" : "Sin resultados"} body={personal ? "Cuando crees un pedido, aparecerá aquí." : statusFilter === "pending" ? "No tienes pedidos por recoger en este momento." : statusFilter === "picked" ? "No tienes pedidos recogidos." : statusFilter === "delivered" ? "No tienes pedidos entregados." : "Los nuevos pedidos que te asignen aparecerán en esta lista."} />}
            {!loading && !loadError && filteredOrders.map((order) => (
              <Pressable key={order.id} accessibilityRole="button" style={[styles.orderCard, selectedId === order.id && styles.orderCardSelected]} onPress={() => openOrder(order)}>
                <View style={styles.orderCardTop}>
                  {routeById.has(order.id) && <View style={styles.seqBadge}><Text style={styles.seqBadgeText}>{routeById.get(order.id)!.sequence}</Text></View>}
                  <Text style={styles.orderName} numberOfLines={1}>{order.customer_name}</Text>
                  <StatusBadge status={order.status} />
                </View>
                <Text style={styles.orderAddress} numberOfLines={2}>{order.address}{order.neighborhood ? `, ${order.neighborhood}` : ""} · {order.city}</Text>
                <Text style={styles.orderDate}>Actualizado {formatDate(order.updated_at)}{routeById.has(order.id) ? ` · a ${formatDistance(routeById.get(order.id)!.distanceMeters)}` : ""}</Text>
                {!personal && order.status === "pending" && (
                  <Pressable accessibilityRole="button" style={({ pressed }) => [styles.pickupButton, pressed && styles.pressed]} onPress={() => void markAsPickedUp(order)} disabled={busy}>
                    <Ionicons name="cube-outline" size={15} color="#0A1424" />
                    <Text style={styles.pickupButtonText}>{busy ? "Marcando…" : "Marcar como recogido"}</Text>
                  </Pressable>
                )}
              </Pressable>
            ))}
            {selected && !loading && renderOrderDetails(selected)}
          </>
        )}
      </>
    );
  }

  function renderPersonalForm() {
    return (
      <View style={styles.panel}>
        <Text style={styles.cardEyebrow}>{editing ? "PEDIDO PENDIENTE" : "NUEVO PEDIDO"}</Text>
        <Text style={styles.cardTitle}>{editing ? "Editar pedido" : "Datos de entrega"}</Text>
        <Text style={styles.muted}>Los campos con * son obligatorios.</Text>
        <Field label="Nombre de quien recibe *" value={form.customer_name} onChange={(value) => updateForm("customer_name", value)} />
        <Field label="Teléfono *" value={form.customer_phone} onChange={(value) => updateForm("customer_phone", value)} keyboard="phone-pad" />
        <Field label="Dirección *" value={form.address} onChange={(value) => updateForm("address", value)} />
        <Field label="Barrio" value={form.neighborhood} onChange={(value) => updateForm("neighborhood", value)} />
        <Field label="Ciudad *" value={form.city} onChange={(value) => updateForm("city", value)} />
        <Field label="Descripción del pedido *" value={form.description} onChange={(value) => updateForm("description", value)} multiline />
        <Field label="Indicaciones de entrega" value={form.instructions} onChange={(value) => updateForm("instructions", value)} multiline />
        <Field label="Valor a cobrar" value={form.amount} onChange={(value) => updateForm("amount", value)} keyboard="decimal-pad" />
        <Text style={styles.fieldLabel}>Modalidad de pago</Text>
        <View style={styles.choices}>{(["not_applicable", "cash", "transfer", "card", "other"] as const).map((method) => <Choice key={method} label={paymentMethodLabel(method)} selected={form.method === method} onPress={() => updatePaymentMethod(method)} />)}</View>
        <Text style={styles.fieldLabel}>Estado de pago</Text>
        <View style={styles.choices}>{(form.method === "not_applicable" ? (["not_applicable"] as const) : (["pending", "paid", "not_paid", "partially_paid"] as const)).map((payment) => <Choice key={payment} label={paymentStatusLabel(payment)} selected={form.payment === payment} onPress={() => updateForm("payment", payment)} />)}</View>
        <ActionButton label={busy ? "Guardando…" : "Guardar pedido"} disabled={busy} onPress={() => void saveOrder()} />
        <Pressable accessibilityRole="button" style={styles.textButton} disabled={busy} onPress={() => { setCreating(false); setEditing(false); }}><Text style={styles.textButtonLabel}>Volver a mis pedidos</Text></Pressable>
      </View>
    );
  }

  function renderHome() {
    return (
      <>
        <View style={styles.hero}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroEyebrow}>{personal ? "ESPACIO PERSONAL" : "PANEL DEL DOMICILIARIO"}</Text>
            <Text style={styles.heroTitle}>Hola, {profileName.trim() || "Usuario"}</Text>
            <Text style={styles.heroSub}>{personal ? "Administra aquí tus solicitudes de entrega." : profile.companyName || "Empresa activa"}</Text>
            <View style={styles.accountPill}><View style={styles.accountDot} /><Text style={styles.accountLabel}>Cuenta activa</Text></View>
          </View>
          <View style={styles.avatar}><Text style={styles.avatarText}>{initials(profileName)}</Text></View>
        </View>

        {!personal && <RouteIllustration />}

        <View style={styles.metricsHeading}><Text style={styles.sectionTitle}>{personal ? "Resumen de tus pedidos" : "Resumen de tus pedidos"}</Text><Text style={styles.metricsCaption}>Conteo de los pedidos que puedes consultar</Text></View>
        <View style={styles.metrics}>
          <MetricCard value={pendingOrders.length} label="Pendientes" accent={palette.orange} />
          <MetricCard value={activeOrders.length} label="En proceso" accent={palette.cyan} />
          <MetricCard value={deliveredOrders.length} label="Entregados" accent="#368764" />
        </View>

        {personal && <ActionButton label="+ Crear un pedido" onPress={startCreate} />}
        {!personal && <Pressable accessibilityRole="button" style={styles.pendingShortcut} onPress={() => setTab("orders")}>
          <View style={styles.shortcutNumber}><Text style={styles.shortcutNumberText}>{pendingOrders.length}</Text></View>
          <View style={{ flex: 1 }}><Text style={styles.shortcutTitle}>Pedidos por recoger</Text><Text style={styles.shortcutSub}>Consulta tus pedidos pendientes</Text></View>
          <Text style={styles.shortcutArrow}>›</Text>
        </Pressable>}

        <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{personal ? "Pedido reciente" : "Pedido para atender"}</Text></View>
        {loading ? <View style={styles.centerState}><ActivityIndicator color={palette.orange} /><Text style={styles.body}>Cargando pedidos…</Text></View>
          : loadError ? <View style={styles.errorCard}><Text style={styles.errorText}>{loadError}</Text><Pressable accessibilityRole="button" style={styles.retryButton} onPress={() => void refresh()}><Text style={styles.retryText}>Reintentar</Text></Pressable></View>
            : spotlight ? <View style={styles.spotlightCard}>
              <View style={styles.orderCardTop}><Text style={styles.cardEyebrow}>DIRECCIÓN DE ENTREGA</Text><StatusBadge status={spotlight.status} /></View>
              <Text style={styles.spotlightName}>{spotlight.customer_name}</Text>
              <Text style={styles.orderAddress}>{spotlight.address}{spotlight.neighborhood ? `, ${spotlight.neighborhood}` : ""} · {spotlight.city}</Text>
              <ActionButton label="Ver detalle del pedido" onPress={() => openOrder(spotlight)} />
            </View>
            : <EmptyState title={personal ? "Sin pedidos por ahora" : "Aún no tienes pedidos asignados"} body={personal ? "Puedes crear tu primer pedido desde Pedidos." : "Cuando tu empresa te asigne uno, lo verás aquí."} />}

        {nameNeedsCompletion && <Pressable accessibilityRole="button" style={styles.nameReminder} onPress={() => setTab("profile")}><Text style={styles.nameReminderText}>Completa tu nombre para que tu empresa pueda identificarte.</Text><Text style={styles.shortcutArrow}>›</Text></Pressable>}
      </>
    );
  }

  function renderActivity() {
    const recent = [...orders].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
    return (
      <>
        <Text style={styles.eyebrow}>MOVIMIENTOS RECIENTES</Text>
        <Text style={styles.pageTitle}>Actividad</Text>
        <Text style={styles.muted}>Pedidos ordenados por su última actualización registrada.</Text>
        {renderLoadState()}
        {!loading && !loadError && recent.length === 0 && <EmptyState title="Sin actividad todavía" body="Cuando tengas pedidos, sus actualizaciones aparecerán aquí." />}
        {!loading && !loadError && recent.map((order) => (
          <Pressable key={order.id} accessibilityRole="button" style={styles.activityCard} onPress={() => openOrder(order)}>
            <View style={styles.activityMarker}><View style={styles.activityDot} /></View>
            <View style={{ flex: 1 }}><View style={styles.orderCardTop}><Text style={styles.orderName} numberOfLines={1}>{order.customer_name}</Text><StatusBadge status={order.status} /></View><Text style={styles.orderAddress} numberOfLines={2}>{order.address} · {order.city}</Text><Text style={styles.orderDate}>Actualizado {formatDate(order.updated_at)}</Text></View>
          </Pressable>
        ))}
      </>
    );
  }

  function renderProfile() {
    return (
      <>
        <Text style={styles.eyebrow}>TU CUENTA</Text>
        <Text style={styles.pageTitle}>Perfil</Text>
        <View style={styles.panel}>
          <View style={styles.profileHero}><View style={styles.avatarLarge}><Text style={styles.avatarText}>{initials(profileName)}</Text></View><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{profileName.trim() || "Usuario"}</Text><Text style={styles.muted}>{personal ? "Persona natural" : "Domiciliario empresarial"}</Text></View></View>
          {!personal && <InfoLine label="Empresa" value={profile.companyName || "Empresa activa"} />}
          <InfoLine label="Estado de la cuenta" value="Activa" />
          {nameNeedsCompletion && <View style={styles.profileNameForm}><Text style={styles.sectionTitle}>Completa tu nombre</Text><Text style={styles.muted}>{personal ? "Escribe tu nombre para identificar tu cuenta." : "Tu empresa verá este nombre en tus pedidos asignados."}</Text><Field label="Nombre completo" value={newProfileName} onChange={setNewProfileName} /><ActionButton label={busy ? "Guardando…" : "Guardar nombre"} disabled={busy || newProfileName.trim().length < 2} onPress={() => void saveProfileName()} /></View>}
          <Pressable accessibilityRole="button" style={styles.signOutButton} onPress={onSignOut}><Text style={styles.signOutText}>Cerrar sesión</Text></Pressable>
        </View>
      </>
    );
  }

  const isDarkHome = tab === "home" && !personal;
  return (
    <View style={[styles.screen, isDarkHome && styles.screenDark]}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor={palette.orange} colors={[palette.orange]} />}>
        {isDarkHome ? (
          <>
            <BrandHeader dark availability={{ isActive, onToggle: toggle }} />
            <HomeDashboard profile={profile} orders={orders as any} loading={loading} loadError={loadError} busy={busy} onRefresh={refresh} onOpenOrder={openOrder} onChangeStatus={changeHomeOrderStatus} onGoToPending={() => { setTab("orders"); setStatusFilter("pending"); }} />
          </>
        ) : (
          <>
            <BrandHeader availability={{ isActive, onToggle: toggle }} />
            {tab === "home" && renderHome()}
            {tab === "orders" && renderOrderList()}
            {tab === "activity" && renderActivity()}
            {tab === "profile" && renderProfile()}
          </>
        )}
        {!!message && <Text accessibilityRole={messageKind === "error" ? "alert" : "text"} style={[styles.feedback, messageKind === "error" ? styles.feedbackError : styles.feedbackSuccess]}>{message}</Text>}
        {busy && <View style={styles.busyRow}><ActivityIndicator color={palette.orange} /><Text style={styles.muted}>Procesando…</Text></View>}
      </ScrollView>
      <BottomNavigation active={tab} onSelect={(nextTab) => { setTab(nextTab); setMessage(""); }} dark={isDarkHome} />
      {premiumError && (
        <View style={styles.paywallBackdrop}>
          <View style={styles.paywallCard}>
            <Text style={styles.paywallTitle}>Función premium</Text>
            <Text style={styles.paywallBody}>{premiumError.message}</Text>
            <Pressable accessibilityRole="button" style={styles.paywallButton} onPress={() => setPremiumError(null)}>
              <Text style={styles.paywallButtonText}>Entendido</Text>
            </Pressable>
          </View>
        </View>
      )}
      {!personal && !isActive && (
        <Pressable accessibilityRole="button" style={styles.inactiveOverlay} onPress={showInactiveNotice}>
          <View style={styles.inactivePill}>
            <Ionicons name="pause-circle-outline" size={15} color="#9b4310" />
            <Text style={styles.inactivePillText}>Estás Inactivo · toca «Activo» arriba para operar</Text>
          </View>
        </Pressable>
      )}
    </View>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return <View style={styles.infoLine}><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>;
}

function FilterTab({ label, count, active, onPress }: { label: string; count: number; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={({ pressed }) => [styles.filterTab, active && styles.filterTabActive, pressed && styles.pressed]} onPress={onPress}>
      <Text style={[styles.filterTabLabel, active && styles.filterTabLabelActive]}>{label}</Text>
      <Text style={[styles.filterTabCount, active && styles.filterTabCountActive]}>{count}</Text>
    </Pressable>
  );
}

function MetricCard({ value, label, accent }: { value: number; label: string; accent: string }) {
  return <View style={styles.metricCard}><View style={[styles.metricAccent, { backgroundColor: accent }]} /><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return <View style={styles.emptyState}><View style={styles.emptyIcon}><Text style={styles.emptyIconText}>A&amp;C</Text></View><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyBody}>{body}</Text></View>;
}

function ActionButton({ label, onPress, disabled = false, variant = "primary" }: { label: string; onPress: () => void; disabled?: boolean; variant?: "primary" | "secondary" | "danger" }) {
  const buttonStyle = variant === "danger" ? styles.actionDanger : variant === "secondary" ? styles.actionSecondary : styles.actionPrimary;
  return <Pressable accessibilityRole="button" style={({ pressed }) => [styles.actionButton, buttonStyle, disabled && styles.actionDisabled, pressed && !disabled && styles.actionPressed]} disabled={disabled} onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }}><Text style={styles.actionText}>{label}</Text></Pressable>;
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ selected }} style={[styles.choice, selected && styles.choiceSelected]} onPress={() => { void Haptics.selectionAsync(); onPress(); }}><Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text></Pressable>;
}

function Field({ label, value, onChange, keyboard, multiline = false }: { label: string; value: string; onChange: (value: string) => void; keyboard?: "phone-pad" | "decimal-pad"; multiline?: boolean }) {
  return (
    <View>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={[styles.input, multiline && styles.multilineInput]}
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        placeholderTextColor="#8995A5"
      />
    </View>
  );
}

function CourierActions({ order, busy, reason, setReason, note, setNote, onStatus }: {
  order: Order;
  busy: boolean;
  reason: Database["public"]["Enums"]["non_delivery_reason"] | null;
  setReason: (reason: Database["public"]["Enums"]["non_delivery_reason"] | null) => void;
  note: string;
  setNote: (note: string) => void;
  onStatus: (status: OrderStatus) => void;
}) {
  if (order.status === "pending") return <View style={styles.actions}><Text style={styles.sectionTitle}>Acciones disponibles</Text><Text style={styles.muted}>Confirma cuando hayas recogido el pedido.</Text><ActionButton label="Marcar como recogido" disabled={busy} onPress={() => onStatus("picked_up")} /></View>;
  if (order.status === "picked_up") return <View style={styles.actions}><Text style={styles.sectionTitle}>Acciones disponibles</Text><ActionButton label="Marcar en camino" disabled={busy} onPress={() => onStatus("in_transit")} /><NonDeliveryForm reason={reason} setReason={setReason} note={note} setNote={setNote} busy={busy} onSubmit={() => onStatus("not_delivered")} /></View>;
  if (order.status === "in_transit") return <View style={styles.actions}><Text style={styles.sectionTitle}>Acciones disponibles</Text><ActionButton label="Confirmar entrega" disabled={busy} onPress={() => onStatus("delivered")} /><NonDeliveryForm reason={reason} setReason={setReason} note={note} setNote={setNote} busy={busy} onSubmit={() => onStatus("not_delivered")} /></View>;
  return <View style={styles.closedOrder}><Text style={styles.closedOrderTitle}>Pedido cerrado</Text><Text style={styles.muted}>El estado final no permite más cambios desde la aplicación.</Text></View>;
}

function NonDeliveryForm({ reason, setReason, note, setNote, busy, onSubmit }: {
  reason: Database["public"]["Enums"]["non_delivery_reason"] | null;
  setReason: (reason: Database["public"]["Enums"]["non_delivery_reason"] | null) => void;
  note: string;
  setNote: (note: string) => void;
  busy: boolean;
  onSubmit: () => void;
}) {
  return (
    <View style={styles.nonDelivery}>
      <Text style={styles.nonDeliveryTitle}>¿No se pudo entregar?</Text>
      <Text style={styles.muted}>Selecciona el motivo para registrar el resultado.</Text>
      <View style={styles.choices}>{Object.entries(reasonLabels).map(([key, label]) => <Choice key={key} label={label} selected={reason === key} onPress={() => setReason(key as Database["public"]["Enums"]["non_delivery_reason"])} />)}</View>
      {reason === "other" && <Field label="Describe el motivo *" value={note} onChange={setNote} multiline />}
      <ActionButton label="Registrar no entrega" variant="danger" disabled={busy || !reason || (reason === "other" && !note.trim())} onPress={onSubmit} />
    </View>
  );
}

function HistoryItem({ event }: { event: OrderEvent }) {
  const statusChange = event.new_status
    ? ` · ${event.old_status ? `${statusLabels[event.old_status as OrderStatus] ?? "Estado anterior"} → ` : ""}${statusLabels[event.new_status as OrderStatus] ?? "Estado actualizado"}`
    : "";
  const reason = event.reason ? `Motivo: ${reasonLabels[event.reason as keyof typeof reasonLabels] ?? "Otro"}` : "";
  return (
    <View style={styles.historyItem}>
      <View style={styles.historyMarker}><View style={styles.historyDot} /></View>
      <View style={styles.historyContent}>
        <Text style={styles.historyTitle}>{eventLabels[event.event_type] ?? "Movimiento registrado"}{statusChange}</Text>
        {!!reason && <Text style={styles.historyText}>{reason}</Text>}
        {!!event.note && <Text style={styles.historyText}>Observación: {event.note}</Text>}
        <Text style={styles.historyDate}>{formatDate(event.created_at)}</Text>
      </View>
    </View>
  );
}

function formatDate(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "Fecha no disponible" : parsed.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
}

const cardShadow = { shadowColor: "#0B1B33", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.07, shadowRadius: 9, elevation: 2 };

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  screenDark: { backgroundColor: "#060B16" },
  page: { flexGrow: 1, paddingHorizontal: 17, paddingTop: 10, paddingBottom: 24 },
  hero: { minHeight: 152, flexDirection: "row", alignItems: "center", padding: 19, borderRadius: 23, backgroundColor: palette.navy },
  heroEyebrow: { color: palette.cyan, fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  heroTitle: { marginTop: 9, color: palette.white, fontSize: 23, fontWeight: "900" },
  heroSub: { marginTop: 5, color: "#D4DEEA", fontSize: 13, fontWeight: "600" },
  accountPill: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, marginTop: 12, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 15, backgroundColor: "#FFFFFF1F" },
  accountDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#54D09D" },
  accountLabel: { color: palette.white, fontSize: 10, fontWeight: "800" },
  avatar: { width: 52, height: 52, alignItems: "center", justifyContent: "center", marginLeft: 11, borderRadius: 18, borderWidth: 2, borderColor: "#FFFFFF66", backgroundColor: "#243D62" },
  avatarLarge: { width: 64, height: 64, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: palette.navy },
  avatarText: { color: palette.white, fontSize: 18, fontWeight: "900" },
  metricsHeading: { marginTop: 22 },
  sectionTitle: { marginTop: 18, marginBottom: 7, color: palette.navy, fontSize: 17, fontWeight: "900" },
  metricsCaption: { color: palette.muted, fontSize: 11 },
  metrics: { flexDirection: "row", gap: 9, marginTop: 11 },
  metricCard: { ...cardShadow, flex: 1, minHeight: 93, padding: 12, borderRadius: 17, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.border },
  metricAccent: { width: 22, height: 4, borderRadius: 4 },
  metricValue: { marginTop: 11, color: palette.navy, fontSize: 22, fontWeight: "900" },
  metricLabel: { marginTop: 2, color: palette.muted, fontSize: 10, fontWeight: "700" },
  pendingShortcut: { ...cardShadow, minHeight: 72, flexDirection: "row", alignItems: "center", gap: 12, marginTop: 13, padding: 13, borderRadius: 18, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.border },
  shortcutNumber: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: "#FFF0E4" },
  shortcutNumberText: { color: palette.orange, fontSize: 17, fontWeight: "900" },
  shortcutTitle: { color: palette.navy, fontSize: 13, fontWeight: "900" },
  shortcutSub: { marginTop: 4, color: palette.muted, fontSize: 10 },
  shortcutArrow: { color: palette.cyan, fontSize: 26, fontWeight: "500" },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8, marginBottom: 6 },
  spotlightCard: { ...cardShadow, padding: 16, borderRadius: 20, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.border },
  orderCardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 9 },
  cardEyebrow: { color: palette.muted, fontSize: 9, fontWeight: "900", letterSpacing: 0.9 },
  spotlightName: { marginTop: 8, color: palette.navy, fontSize: 17, fontWeight: "900" },
  orderAddress: { marginTop: 7, color: palette.muted, fontSize: 12, lineHeight: 18 },
  orderDate: { marginTop: 7, color: "#8793A2", fontSize: 10 },
  pageTitle: { marginTop: 4, marginBottom: 8, color: palette.navy, fontSize: 25, fontWeight: "900" },
  eyebrow: { marginTop: 4, color: palette.orange, fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  panel: { ...cardShadow, marginTop: 13, padding: 16, borderRadius: 21, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.border },
  cardTitle: { marginTop: 5, color: palette.navy, fontSize: 20, fontWeight: "900" },
  body: { marginTop: 8, color: palette.muted, fontSize: 13, lineHeight: 19 },
  muted: { marginTop: 6, color: palette.muted, fontSize: 12, lineHeight: 18 },
  addButton: { minHeight: 42, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, borderRadius: 13, backgroundColor: palette.orange },
  addButtonText: { color: palette.white, fontSize: 12, fontWeight: "900" },
  orderCard: { ...cardShadow, marginTop: 9, padding: 14, borderRadius: 18, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.border },
  orderCardSelected: { borderColor: palette.cyan, backgroundColor: "#FBFEFF" },
  routeBanner: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 13, backgroundColor: "#EAF7FA", borderWidth: 1, borderColor: "#CBE9F0" },
  routeBannerText: { flex: 1, color: palette.navy, fontSize: 11, fontWeight: "800" },
  seqBadge: { width: 22, height: 22, alignItems: "center", justifyContent: "center", marginRight: 8, borderRadius: 11, backgroundColor: palette.cyan },
  seqBadgeText: { color: palette.white, fontSize: 11, fontWeight: "900" },
  filterTabs: { flexDirection: "row", gap: 8, marginTop: 12 },
  filterTab: { flex: 1, paddingVertical: 11, paddingHorizontal: 6, borderRadius: 13, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.border, alignItems: "center" },
  filterTabActive: { backgroundColor: palette.orange, borderColor: palette.orange },
  filterTabLabel: { color: palette.muted, fontSize: 10, fontWeight: "800", textAlign: "center" },
  filterTabLabelActive: { color: palette.white },
  filterTabCount: { marginTop: 3, color: palette.navy, fontSize: 16, fontWeight: "900" },
  filterTabCountActive: { color: palette.white },
  pickupButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 11, minHeight: 42, borderRadius: 12, backgroundColor: palette.orange },
  pickupButtonText: { color: "#0A1424", fontSize: 12, fontWeight: "900" },
  pressed: { opacity: 0.7 },
  inactiveOverlay: { position: "absolute", top: 58, left: 0, right: 0, bottom: 0, zIndex: 40, backgroundColor: "rgba(6,11,22,0.12)" },
  inactivePill: { position: "absolute", top: 10, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 99, backgroundColor: "#FFF3EC", borderWidth: 1, borderColor: "#F9D5BC" },
  inactivePillText: { color: "#9b4310", fontSize: 12, fontWeight: "800" },
  orderName: { flex: 1, color: palette.navy, fontSize: 13, fontWeight: "900" },
  detailHeading: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  closeButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: palette.background },
  closeText: { color: palette.navy, fontSize: 25, lineHeight: 27 },
  statusRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: palette.border, borderBottomWidth: 1, borderBottomColor: palette.border },
  fieldLabel: { marginTop: 12, marginBottom: 6, color: palette.muted, fontSize: 11, fontWeight: "800" },
  divider: { height: 1, marginTop: 8, backgroundColor: palette.border },
  infoLine: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#EEF1F5" },
  infoLabel: { color: palette.muted, fontSize: 10, fontWeight: "700" },
  infoValue: { marginTop: 4, color: palette.ink, fontSize: 13, lineHeight: 19, fontWeight: "600" },
  paymentCard: { marginTop: 13, padding: 13, borderRadius: 15, backgroundColor: "#F4F8FB" },
  paymentText: { color: palette.ink, fontSize: 12, fontWeight: "700" },
  amount: { marginTop: 5, color: palette.navy, fontSize: 18, fontWeight: "900" },
  actions: { marginTop: 8, paddingTop: 6 },
  actionButton: { minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 10, paddingHorizontal: 14, borderRadius: 14 },
  actionPrimary: { backgroundColor: palette.orange },
  actionSecondary: { backgroundColor: palette.navy },
  actionDanger: { backgroundColor: palette.red },
  actionDisabled: { opacity: 0.5 },
  actionPressed: { opacity: 0.82 },
  actionText: { color: palette.white, fontSize: 13, fontWeight: "900" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  nonDelivery: { marginTop: 16, paddingTop: 13, borderTopWidth: 1, borderTopColor: palette.border },
  nonDeliveryTitle: { color: palette.navy, fontSize: 14, fontWeight: "900" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  choice: { minHeight: 40, justifyContent: "center", paddingHorizontal: 11, borderRadius: 13, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.white },
  choiceSelected: { borderColor: palette.cyan, backgroundColor: palette.paleBlue },
  choiceText: { color: palette.muted, fontSize: 11, fontWeight: "700" },
  choiceTextSelected: { color: palette.navy, fontWeight: "900" },
  input: { minHeight: 48, marginTop: 3, paddingHorizontal: 12, borderWidth: 1, borderColor: palette.border, borderRadius: 12, backgroundColor: palette.white, color: palette.ink, fontSize: 14 },
  multilineInput: { minHeight: 84, paddingTop: 12 },
  textButton: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 5 },
  textButtonLabel: { color: palette.navy, fontSize: 12, fontWeight: "800" },
  closedOrder: { marginTop: 16, padding: 13, borderRadius: 14, backgroundColor: "#F4F6F9" },
  closedOrderTitle: { color: palette.navy, fontSize: 13, fontWeight: "900" },
  centerState: { minHeight: 90, alignItems: "center", justifyContent: "center", gap: 6 },
  errorCard: { marginTop: 13, padding: 14, borderRadius: 16, backgroundColor: "#FFF1EF", borderWidth: 1, borderColor: "#F2D4CF" },
  errorText: { color: "#963D32", fontSize: 12, lineHeight: 18 },
  retryButton: { alignSelf: "flex-start", minHeight: 40, justifyContent: "center", marginTop: 4, paddingHorizontal: 10 },
  retryText: { color: palette.navy, fontSize: 12, fontWeight: "900" },
  feedback: { marginTop: 12, padding: 12, borderRadius: 13, fontSize: 12, lineHeight: 18 },
  feedbackSuccess: { color: "#216A4B", backgroundColor: "#E7F5EE" },
  feedbackError: { color: "#963D32", backgroundColor: "#FFF1EF" },
  busyRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, padding: 11 },
  emptyState: { ...cardShadow, alignItems: "center", marginTop: 14, padding: 20, borderRadius: 18, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.border },
  emptyIcon: { width: 46, height: 46, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: "#FFF0E4" },
  emptyIconText: { color: palette.orange, fontSize: 12, fontWeight: "900" },
  emptyTitle: { marginTop: 10, color: palette.navy, fontSize: 14, fontWeight: "900", textAlign: "center" },
  emptyBody: { marginTop: 5, color: palette.muted, fontSize: 12, lineHeight: 18, textAlign: "center" },
  activityCard: { ...cardShadow, flexDirection: "row", gap: 10, marginTop: 12, padding: 13, borderRadius: 17, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.border },
  activityMarker: { width: 17, alignItems: "center", paddingTop: 4 },
  activityDot: { width: 11, height: 11, borderRadius: 7, backgroundColor: palette.cyan },
  profileHero: { flexDirection: "row", alignItems: "center", gap: 13, marginBottom: 12 },
  profileNameForm: { marginTop: 13, paddingTop: 8, borderTopWidth: 1, borderTopColor: palette.border },
  signOutButton: { minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 17, borderWidth: 1, borderColor: "#E7CBC8", borderRadius: 14, backgroundColor: "#FFF8F7" },
  signOutText: { color: palette.red, fontSize: 13, fontWeight: "900" },
  nameReminder: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12, padding: 13, borderRadius: 15, backgroundColor: "#EAF7FA" },
  nameReminderText: { flex: 1, color: palette.navy, fontSize: 11, lineHeight: 17, fontWeight: "700" },
  historyItem: { flexDirection: "row", minHeight: 62 },
  historyMarker: { width: 25, alignItems: "center", paddingTop: 5 },
  historyDot: { width: 11, height: 11, borderWidth: 2, borderColor: palette.cyan, borderRadius: 6, backgroundColor: palette.white },
  historyContent: { flex: 1, paddingBottom: 12, paddingLeft: 6, borderBottomWidth: 1, borderBottomColor: "#EEF1F5" },
  historyTitle: { color: palette.navy, fontSize: 12, lineHeight: 18, fontWeight: "800" },
  historyText: { marginTop: 3, color: palette.muted, fontSize: 11, lineHeight: 16 },
  historyDate: { marginTop: 4, color: "#8995A5", fontSize: 10 },
  paywallBackdrop: { position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: "rgba(4, 11, 24, 0.6)", zIndex: 50 },
  paywallCard: { width: "100%", maxWidth: 360, padding: 22, borderRadius: 18, backgroundColor: palette.white },
  paywallTitle: { color: palette.navy, fontSize: 18, fontWeight: "900", marginBottom: 10 },
  paywallBody: { color: palette.ink, fontSize: 14, lineHeight: 21, marginBottom: 16 },
  paywallButton: { minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: palette.orange },
  paywallButtonText: { color: palette.white, fontSize: 13, fontWeight: "900" },
});
