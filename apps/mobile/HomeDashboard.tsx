import { useMemo, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import type { Database } from "@logistica-ac/shared";
import { paymentMethodLabel, paymentStatusLabel, statusLabels } from "./mobile-ui";
import { formatDistance, optimizeRoute } from "./route";
import { useCurrentLocation } from "./useLocation";
import RealMap from "./RealMap";

type Order = Database["public"]["Tables"]["business_orders"]["Row"];
type Props = {
  profile: { name: string; companyName?: string };
  orders: Order[];
  loading: boolean;
  loadError: string;
  busy: boolean;
  onRefresh: () => void;
  onOpenOrder: (order: Order) => void;
  onChangeStatus: (order: Order, status: "picked_up" | "in_transit" | "delivered") => void;
  onGoToPending: () => void;
};

const dk = {
  bg: "#060B16",
  card: "#0F1A2E",
  cardAlt: "#15233C",
  border: "#22324F",
  text: "#F4F8FF",
  muted: "#8496B5",
  faint: "#5A6B88",
  orange: "#FF761B",
  cyan: "#29B9D7",
  green: "#37D39A",
  red: "#FF6B6B",
};

const dayLabels = ["D", "L", "M", "X", "J", "V", "S"];

function statusColor(status: string) {
  if (status === "delivered") return dk.green;
  if (status === "not_delivered" || status === "cancelled") return dk.red;
  if (status === "pending") return dk.orange;
  return dk.cyan;
}

function focusStatusLabel(status: string) {
  if (status === "pending") return "Pendiente de recoger";
  return (statusLabels as Record<string, string>)[status] ?? status;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0]?.slice(0, 2) ?? "AC").toUpperCase();
}

export default function HomeDashboard({ profile, orders, loading, loadError, busy, onRefresh, onOpenOrder, onChangeStatus, onGoToPending }: Props) {
  const { coords, status: locStatus } = useCurrentLocation();
  const [activeDeliveryId, setActiveDeliveryId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const pending = orders.filter((o) => o.status === "pending");
  const activeOrders = orders.filter((o) => o.status === "picked_up" || o.status === "in_transit");
  const delivered = orders.filter((o) => o.status === "delivered");
  const inProgress = orders.find((o) => o.status === "in_transit") ?? orders.find((o) => o.status === "picked_up");
  const activeDelivery = activeDeliveryId
    ? (orders.find((o) => o.id === activeDeliveryId && (o.status === "picked_up" || o.status === "in_transit")) ?? null)
    : null;
  const focus = activeDelivery ?? inProgress ?? null;

  const today = new Date().toDateString();
  const deliveredToday = delivered.filter((o) => new Date(o.updated_at).toDateString() === today).length;
  const total = orders.length;
  const effectiveness = total ? Math.round((delivered.length / total) * 100) : 0;

  const week = useMemo(() => {
    const days: { label: string; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toDateString();
      days.push({ label: dayLabels[d.getDay()], count: delivered.filter((o) => new Date(o.updated_at).toDateString() === key).length });
    }
    return days;
  }, [delivered]);
  const weekMax = Math.max(1, ...week.map((d) => d.count));

  const routable = orders.filter((o) => o.status === "picked_up" || o.status === "in_transit");
  const route = optimizeRoute(routable, coords);
  const routeDistance = route.reduce((sum, r) => sum + r.distanceMeters, 0);
  const routeStops = route.map((r) => ({ sequence: r.sequence, latitude: r.order.latitude, longitude: r.order.longitude }));

  function handlePrimaryAction() {
    if (!focus) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (focus.status === "picked_up") {
      onChangeStatus(focus, "in_transit");
    } else if (focus.status === "in_transit") {
      setConfirming(true);
    }
  }

  function confirmDelivery() {
    if (!focus) return;
    setConfirming(false);
    setActiveDeliveryId(null);
    onChangeStatus(focus, "delivered");
  }

  function call(phone: string) { void Linking.openURL(`tel:${phone.replace(/\s+/g, "")}`); }
  function waze(address: string) { void Linking.openURL(`https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`); }
  function maps(address: string) { void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`); }

  const gpsLabel = locStatus === "granted"
    ? (coords ? `${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}` : "Obteniendo ubicación…")
    : locStatus === "denied" ? "Permiso de ubicación denegado"
    : locStatus === "unavailable" ? "Ubicación no disponible"
    : "Activando GPS…";

  if (loading && orders.length === 0) {
    return <View style={styles.centerState}><ActivityIndicator color={dk.orange} /><Text style={styles.centerText}>Cargando tu jornada…</Text></View>;
  }

  return (
    <View style={styles.root}>
      <View style={styles.mapCard}>
        <RealMap courier={coords} stops={routeStops} />
        <View style={styles.mapTop}>
          <View style={styles.liveChip}><View style={styles.liveDot} /><Text style={styles.liveText}>EN RUTA</Text></View>
          <View style={styles.gpsChip}><Text style={styles.gpsChipText}>{locStatus === "granted" ? "GPS ACTIVO" : "GPS"}</Text></View>
        </View>
        <Text style={styles.gpsCoords}>{gpsLabel}</Text>
      </View>

      <View style={styles.metricsRow}>
        <Metric value={pending.length} label="Pendiente de recoger" color={dk.orange} onPress={onGoToPending} />
        <Metric value={activeOrders.length} label="Pedidos recogidos" color={dk.cyan} />
        <Metric value={delivered.length} label="Entregados" color={dk.green} />
      </View>

      {route.length > 0 && (
        <View style={styles.routeCard}>
          <View style={styles.routeHead}>
            <Ionicons name="git-branch-outline" size={16} color={dk.cyan} />
            <Text style={styles.routeTitle}>Ruta optimizada</Text>
            <Text style={styles.routeMeta}>{route.length} paradas · {formatDistance(routeDistance)}</Text>
          </View>
          <Text style={styles.routeHint}>Orden sugerido por cercanía desde tu ubicación actual.</Text>
        </View>
      )}

      {focus ? (
        <View style={styles.focusCard}>
          <View style={styles.focusTop}>
            <Pressable style={{ flex: 1 }} onPress={() => onOpenOrder(focus)}>
              <Text style={styles.focusEyebrow}>PEDIDO ACTUAL</Text>
              <Text style={styles.focusName} numberOfLines={1}>{focus.customer_name}</Text>
              <Text style={styles.focusAddress} numberOfLines={2}>{focus.address}{focus.neighborhood ? `, ${focus.neighborhood}` : ""} · {focus.city}</Text>
            </Pressable>
            <View style={[styles.focusBadge, { backgroundColor: statusColor(focus.status) + "22", borderColor: statusColor(focus.status) + "66" }]}>
              <Text style={[styles.focusBadgeText, { color: statusColor(focus.status) }]}>{focusStatusLabel(focus.status)}</Text>
            </View>
          </View>
          <View style={styles.quickRow}>
            <QuickAction icon="call" label="Llamar" color={dk.green} onPress={() => call(focus.customer_phone)} />
            {focus.status !== "pending" && (
              <>
                <QuickAction icon="navigate" label="Waze" color={dk.cyan} onPress={() => waze(`${focus.address} ${focus.city}`)} />
                <QuickAction icon="map" label="Maps" color={dk.orange} onPress={() => maps(`${focus.address} ${focus.city}`)} />
              </>
            )}
          </View>
          {focus.status !== "delivered" && focus.status !== "not_delivered" && focus.status !== "cancelled" && (
            <Pressable style={({ pressed }) => [styles.primaryAction, pressed && styles.pressed]} onPress={handlePrimaryAction}>
              <Text style={styles.primaryActionText}>
                {focus.status === "picked_up" ? "En camino" : "Finalizar entrega"}
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <Ionicons name="cube-outline" size={26} color={dk.faint} />
          <Text style={styles.emptyTitle}>Sin pedidos recogidos</Text>
          <Text style={styles.emptyBody}>Aún no has recogido ningún paquete. Márcalo como «recogido» en Pedidos para iniciar el reparto.</Text>
        </View>
      )}

      <View style={styles.chartCard}>
        <View style={styles.chartHead}>
          <View><Text style={styles.chartEyebrow}>RENDIMIENTO DIARIO</Text><Text style={styles.chartTitle}>Últimos 7 días</Text></View>
          <View style={styles.chartKpi}><Text style={styles.chartKpiValue}>{deliveredToday}</Text><Text style={styles.chartKpiLabel}>hoy</Text></View>
        </View>
        <View style={styles.chartBody}>
          {week.map((d, i) => (
            <View key={i} style={styles.barCol}>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, { height: `${Math.max(8, Math.round((d.count / weekMax) * 100))}%`, backgroundColor: i === week.length - 1 ? dk.orange : dk.cyan }]} />
              </View>
              <Text style={styles.barLabel}>{d.label}</Text>
            </View>
          ))}
        </View>
        <View style={styles.chartFooter}>
          <View style={styles.chartFooterDot} />
          <Text style={styles.chartFooterText}>Efectividad {effectiveness}% · {delivered.length} entregados</Text>
        </View>
      </View>

      <Modal visible={confirming} transparent animationType="slide" onRequestClose={() => setConfirming(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={styles.modalDismiss} onPress={() => setConfirming(false)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Confirmar entrega</Text>
            {focus && (
              <>
                <InfoRow label="Persona que recibe" value={focus.customer_name} />
                <InfoRow label="Teléfono" value={focus.customer_phone} />
                <InfoRow label="Dirección" value={[focus.address, focus.neighborhood, focus.city].filter(Boolean).join(", ")} />
                <InfoRow label="Descripción" value={focus.description} />
                {!!focus.delivery_instructions && <InfoRow label="Indicaciones" value={focus.delivery_instructions} />}
                <InfoRow label="Pago" value={`${paymentMethodLabel(focus.payment_method)} · ${paymentStatusLabel(focus.payment_status)}`} />
                <InfoRow label="Valor a cobrar" value={Number(focus.amount_to_collect).toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 })} />
              </>
            )}
            <Pressable accessibilityRole="button" style={({ pressed }) => [styles.modalConfirm, pressed && styles.pressed]} onPress={confirmDelivery} disabled={busy}>
              {busy ? <ActivityIndicator color="#0A1424" /> : <Text style={styles.modalConfirmText}>Confirmar entrega</Text>}
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.modalCancel} onPress={() => setConfirming(false)} disabled={busy}>
              <Text style={styles.modalCancelText}>Cancelar</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Metric({ value, label, color, onPress }: { value: number; label: string; color: string; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole={onPress ? "button" : undefined} style={({ pressed }) => [styles.metricCard, { borderColor: color + "55" }, onPress && pressed && styles.pressed]} onPress={onPress} disabled={!onPress}>
      <View style={[styles.metricAccent, { backgroundColor: color }]} />
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </Pressable>
  );
}

function QuickAction({ icon, label, color, onPress }: { icon: any; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={({ pressed }) => [styles.quickButton, { borderColor: color + "55", backgroundColor: color + "14" }, pressed && styles.pressed]} onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }}>
      <Ionicons name={icon} size={18} color={color} />
      <Text style={[styles.quickLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 14 },
  centerState: { minHeight: 200, alignItems: "center", justifyContent: "center", gap: 8 },
  centerText: { color: dk.muted, fontSize: 12 },
  mapCard: { height: 208, borderRadius: 24, overflow: "hidden", backgroundColor: "#0A1424", borderWidth: 1, borderColor: dk.border },
  mapTop: { position: "absolute", top: 12, left: 12, right: 12, flexDirection: "row", justifyContent: "space-between" },
  liveChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: "rgba(6,11,22,0.7)" },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: dk.orange },
  liveText: { color: dk.text, fontSize: 9, fontWeight: "900", letterSpacing: 0.8 },
  gpsChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: "rgba(41,185,215,0.18)", borderWidth: 1, borderColor: "rgba(41,185,215,0.4)" },
  gpsChipText: { color: dk.cyan, fontSize: 9, fontWeight: "900", letterSpacing: 0.8 },
  mapBottom: { position: "absolute", left: 12, right: 12, bottom: 40, flexDirection: "row", alignItems: "center", gap: 10, padding: 11, borderRadius: 16, backgroundColor: "rgba(6,11,22,0.78)" },
  mapLabel: { color: dk.muted, fontSize: 8, fontWeight: "900", letterSpacing: 0.8 },
  mapAddress: { marginTop: 3, color: dk.text, fontSize: 12, fontWeight: "800" },
  mapAction: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 11, backgroundColor: dk.orange },
  mapActionText: { color: "#0A1424", fontSize: 10, fontWeight: "900" },
  gpsCoords: { position: "absolute", left: 12, bottom: 12, color: dk.faint, fontSize: 9, fontWeight: "700" },
  metricsRow: { flexDirection: "row", gap: 10 },
  metricCard: { flex: 1, padding: 13, borderRadius: 18, backgroundColor: dk.card, borderWidth: 1 },
  metricAccent: { width: 20, height: 4, borderRadius: 4 },
  metricValue: { marginTop: 10, fontSize: 24, fontWeight: "900" },
  metricLabel: { marginTop: 2, color: dk.muted, fontSize: 10, fontWeight: "700" },
  routeCard: { padding: 14, borderRadius: 18, backgroundColor: dk.card, borderWidth: 1, borderColor: dk.border },
  routeHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  routeTitle: { flex: 1, color: dk.text, fontSize: 13, fontWeight: "900" },
  routeMeta: { color: dk.cyan, fontSize: 11, fontWeight: "800" },
  routeHint: { marginTop: 6, color: dk.muted, fontSize: 10, lineHeight: 16 },
  focusCard: { padding: 15, borderRadius: 20, backgroundColor: dk.card, borderWidth: 1, borderColor: dk.border },
  focusTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  focusEyebrow: { color: dk.muted, fontSize: 9, fontWeight: "900", letterSpacing: 0.9 },
  focusName: { marginTop: 5, color: dk.text, fontSize: 17, fontWeight: "900" },
  focusAddress: { marginTop: 4, color: dk.muted, fontSize: 12, lineHeight: 18 },
  focusBadge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10, borderWidth: 1 },
  focusBadgeText: { fontSize: 9, fontWeight: "900" },
  quickRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  quickButton: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 13, borderWidth: 1 },
  quickLabel: { fontSize: 11, fontWeight: "900" },
  primaryAction: { marginTop: 14, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: dk.orange },
  primaryActionText: { color: "#0A1424", fontSize: 13, fontWeight: "900" },
  pressed: { opacity: 0.7 },
  emptyCard: { alignItems: "center", padding: 22, borderRadius: 20, backgroundColor: dk.card, borderWidth: 1, borderColor: dk.border },
  emptyTitle: { marginTop: 8, color: dk.text, fontSize: 14, fontWeight: "900" },
  emptyBody: { marginTop: 4, color: dk.muted, fontSize: 11, textAlign: "center", lineHeight: 17 },
  chartCard: { padding: 15, borderRadius: 20, backgroundColor: dk.card, borderWidth: 1, borderColor: dk.border },
  chartHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  chartEyebrow: { color: dk.muted, fontSize: 9, fontWeight: "900", letterSpacing: 0.9 },
  chartTitle: { marginTop: 4, color: dk.text, fontSize: 15, fontWeight: "900" },
  chartKpi: { alignItems: "flex-end" },
  chartKpiValue: { color: dk.orange, fontSize: 26, fontWeight: "900" },
  chartKpiLabel: { color: dk.muted, fontSize: 9, fontWeight: "800" },
  chartBody: { flexDirection: "row", alignItems: "flex-end", gap: 8, height: 96, marginTop: 14 },
  barCol: { flex: 1, alignItems: "center", gap: 6 },
  barTrack: { flex: 1, width: "100%", justifyContent: "flex-end", borderRadius: 8, backgroundColor: "#0A1424", overflow: "hidden" },
  barFill: { width: "100%", borderRadius: 8 },
  barLabel: { color: dk.muted, fontSize: 9, fontWeight: "800" },
  chartFooter: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: dk.border },
  chartFooterDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: dk.green },
  chartFooterText: { color: dk.muted, fontSize: 10, fontWeight: "700" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(6,11,22,0.6)" },
  modalDismiss: { flex: 1 },
  modalSheet: { padding: 18, paddingBottom: 26, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: dk.card, borderWidth: 1, borderColor: dk.border },
  modalHandle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: dk.border, marginBottom: 12 },
  modalTitle: { color: dk.text, fontSize: 18, fontWeight: "900", marginBottom: 6 },
  infoRow: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: dk.border },
  infoLabel: { color: dk.muted, fontSize: 11, fontWeight: "700" },
  infoValue: { flex: 1, color: dk.text, fontSize: 12, fontWeight: "800", textAlign: "right" },
  modalConfirm: { marginTop: 16, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: dk.orange },
  modalConfirmText: { color: "#0A1424", fontSize: 14, fontWeight: "900" },
  modalCancel: { marginTop: 10, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: dk.border },
  modalCancelText: { color: dk.muted, fontSize: 13, fontWeight: "800" },
});
