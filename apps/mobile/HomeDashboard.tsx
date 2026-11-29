import { useMemo } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import type { Database } from "@logistica-ac/shared";
import { statusLabels } from "./mobile-ui";
import { formatDistance, optimizeRoute } from "./route";
import { useCurrentLocation } from "./useLocation";

type Order = Database["public"]["Tables"]["business_orders"]["Row"];
type Props = {
  profile: { name: string; companyName?: string };
  orders: Order[];
  loading: boolean;
  loadError: string;
  onRefresh: () => void;
  onOpenOrder: (order: Order) => void;
  onGoToOrders: () => void;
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

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0]?.slice(0, 2) ?? "AC").toUpperCase();
}

export default function HomeDashboard({ profile, orders, loading, loadError, onRefresh, onOpenOrder, onGoToOrders }: Props) {
  const { coords, status: locStatus } = useCurrentLocation();

  const pending = orders.filter((o) => o.status === "pending");
  const activeOrders = orders.filter((o) => o.status === "picked_up" || o.status === "in_transit");
  const delivered = orders.filter((o) => o.status === "delivered");
  const focus = pending[0] ?? activeOrders[0] ?? null;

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

  const routable = orders.filter((o) => !["delivered", "not_delivered", "cancelled"].includes(o.status));
  const route = optimizeRoute(routable, coords);
  const routeDistance = route.reduce((sum, r) => sum + r.distanceMeters, 0);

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
        <Svg width="100%" height="100%" viewBox="0 0 320 190">
          <Rect x={0} y={0} width={320} height={190} fill="#0A1424" />
          <G stroke="#1B2B45" strokeWidth={2}>
            <Line x1={-10} y1={40} x2={330} y2={20} />
            <Line x1={-10} y1={120} x2={330} y2={100} />
            <Line x1={60} y1={-10} x2={40} y2={200} />
            <Line x1={200} y1={-10} x2={180} y2={200} />
            <Line x1={280} y1={-10} x2={260} y2={200} />
          </G>
          <G stroke="#16233A" strokeWidth={1}>
            <Line x1={-10} y1={75} x2={330} y2={62} />
            <Line x1={130} y1={-10} x2={120} y2={200} />
          </G>
          <Path d="M 60 150 C 110 150, 110 90, 160 90 S 230 60, 262 48" fill="none" stroke={dk.cyan} strokeWidth={3.5} strokeLinecap="round" strokeDasharray="7 6" />
          <Circle cx={262} cy={48} r={9} fill="#FFFFFF" opacity={0.12} />
          <Circle cx={262} cy={48} r={5} fill={dk.orange} />
          <Circle cx={262} cy={48} r={2} fill="#FFFFFF" />
          <Circle cx={60} cy={150} r={16} fill={dk.cyan} opacity={0.16} />
          <Circle cx={60} cy={150} r={9} fill={dk.cyan} opacity={0.35} />
          <Circle cx={60} cy={150} r={6} fill={dk.cyan} />
          <Circle cx={60} cy={150} r={2.5} fill="#FFFFFF" />
        </Svg>
        <View style={styles.mapTop}>
          <View style={styles.liveChip}><View style={styles.liveDot} /><Text style={styles.liveText}>EN RUTA</Text></View>
          <View style={styles.gpsChip}><Text style={styles.gpsChipText}>{locStatus === "granted" ? "GPS ACTIVO" : "GPS"}</Text></View>
        </View>
        <View style={styles.mapBottom}>
          <View style={{ flex: 1 }}>
            <Text style={styles.mapLabel}>PRÓXIMA ENTREGA</Text>
            <Text style={styles.mapAddress} numberOfLines={1}>{focus ? focus.address : "Sin pedido asignado"}</Text>
          </View>
          <Pressable style={styles.mapAction} onPress={() => (focus ? onOpenOrder(focus) : onGoToOrders())}>
            <Text style={styles.mapActionText}>{focus ? "Ver ruta" : "Ver pedidos"}</Text>
          </Pressable>
        </View>
        <Text style={styles.gpsCoords}>{gpsLabel}</Text>
      </View>

      <View style={styles.metricsRow}>
        <Metric value={pending.length} label="Pendientes" color={dk.orange} />
        <Metric value={activeOrders.length} label="En proceso" color={dk.cyan} />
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
            <View style={{ flex: 1 }}>
              <Text style={styles.focusEyebrow}>PEDIDO ACTUAL</Text>
              <Text style={styles.focusName} numberOfLines={1}>{focus.customer_name}</Text>
              <Text style={styles.focusAddress} numberOfLines={2}>{focus.address}{focus.neighborhood ? `, ${focus.neighborhood}` : ""} · {focus.city}</Text>
            </View>
            <View style={[styles.focusBadge, { backgroundColor: statusColor(focus.status) + "22", borderColor: statusColor(focus.status) + "66" }]}>
              <Text style={[styles.focusBadgeText, { color: statusColor(focus.status) }]}>{statusLabels[focus.status]}</Text>
            </View>
          </View>
          <View style={styles.quickRow}>
            <QuickAction icon="call" label="Llamar" color={dk.green} onPress={() => call(focus.customer_phone)} />
            <QuickAction icon="navigate" label="Waze" color={dk.cyan} onPress={() => waze(`${focus.address} ${focus.city}`)} />
            <QuickAction icon="map" label="Maps" color={dk.orange} onPress={() => maps(`${focus.address} ${focus.city}`)} />
          </View>
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <Ionicons name="cube-outline" size={26} color={dk.faint} />
          <Text style={styles.emptyTitle}>Sin pedidos activos</Text>
          <Text style={styles.emptyBody}>Cuando te asignen un pedido, aparecerá aquí con accesos rápidos.</Text>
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
    </View>
  );
}

function Metric({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View style={[styles.metricCard, { borderColor: color + "55" }]}>
      <View style={[styles.metricAccent, { backgroundColor: color }]} />
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function QuickAction({ icon, label, color, onPress }: { icon: any; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={({ pressed }) => [styles.quickButton, { borderColor: color + "55", backgroundColor: color + "14" }, pressed && styles.pressed]} onPress={onPress}>
      <Ionicons name={icon} size={18} color={color} />
      <Text style={[styles.quickLabel, { color }]}>{label}</Text>
    </Pressable>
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
});
