import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import type { Database } from "@logistica-ac/shared";

export const palette = {
  navy: "#101D38",
  orange: "#FF761B",
  cyan: "#29B9D7",
  white: "#FFFFFF",
  background: "#F3F6FA",
  ink: "#17243B",
  muted: "#68778B",
  border: "#E2E8F0",
  paleBlue: "#EAF7FA",
  red: "#B34435",
};

export type MobileTab = "home" | "orders" | "activity" | "profile";
export type OrderStatus = Database["public"]["Enums"]["order_status"];
export type OrderEvent = {
  id: string;
  event_type: string;
  old_status?: string | null;
  new_status: string | null;
  reason?: string | null;
  note?: string | null;
  created_at: string;
};

export const statusLabels: Record<OrderStatus, string> = {
  pending: "Pendiente",
  picked_up: "Recogido",
  in_transit: "En camino",
  delivered: "Entregado",
  not_delivered: "No entregado",
  cancelled: "Cancelado",
};

export const eventLabels: Record<string, string> = {
  created: "Pedido creado",
  edited: "Pedido editado",
  assigned: "Domiciliario asignado",
  reassigned: "Domiciliario reasignado",
  unassigned: "Domiciliario desasignado",
  status_changed: "Cambio de estado",
  cancelled: "Pedido cancelado",
};

export const reasonLabels: Record<Database["public"]["Enums"]["non_delivery_reason"], string> = {
  customer_unresponsive: "Cliente no responde",
  customer_absent: "Cliente ausente",
  wrong_address: "Dirección incorrecta",
  customer_rejected: "Cliente rechaza el pedido",
  product_issue: "Problemas con el producto",
  other: "Otro",
};

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : parts[0]?.slice(0, 2) ?? "AC").toLocaleUpperCase("es-CO");
}

export function paymentMethodLabel(value: Database["public"]["Enums"]["payment_method"]) {
  return ({ not_applicable: "No aplica", cash: "Efectivo", transfer: "Transferencia", card: "Tarjeta", other: "Otro" })[value];
}

export function paymentStatusLabel(value: Database["public"]["Enums"]["payment_status"]) {
  return ({ not_applicable: "No aplica", pending: "Pendiente", paid: "Pagado", not_paid: "No pagado", partially_paid: "Pago parcial" })[value];
}

export function BrandHeader({ dark = false, availability }: { dark?: boolean; availability?: { isActive: boolean; onToggle: () => void } }) {
  return (
    <View style={ui.header}>
      <View style={[ui.logo, dark && ui.logoDark]}><Text style={ui.logoText}>A&amp;C</Text></View>
      <View style={ui.brandCopy}>
        <Text style={[ui.brand, dark && ui.brandDark]}>LOGÍSTICA A&amp;C</Text>
        <Text style={[ui.slogan, dark && ui.sloganDark]}>CONEXIÓN EXACTA, ENTREGA PERFECTA.</Text>
      </View>
      {availability ? (
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: availability.isActive }} style={[ui.availability, availability.isActive ? ui.availabilityActive : ui.availabilityInactive]} onPress={availability.onToggle}>
          <Text style={ui.availabilityText}>{availability.isActive ? "Activo" : "Inactivo"}</Text>
        </Pressable>
      ) : (
        <View style={ui.headerAccent} />
      )}
    </View>
  );
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  const color = status === "delivered" ? "#237554" : status === "not_delivered" || status === "cancelled" ? palette.red : status === "pending" ? "#9A5B10" : "#176B80";
  const background = status === "delivered" ? "#E7F5EE" : status === "not_delivered" || status === "cancelled" ? "#FCEDEA" : status === "pending" ? "#FFF2E5" : palette.paleBlue;
  return <View style={[ui.badge, { backgroundColor: background }]}><Text style={[ui.badgeText, { color }]}>{statusLabels[status]}</Text></View>;
}

export function BottomNavigation({ active, onSelect, dark = false }: { active: MobileTab; onSelect: (tab: MobileTab) => void; dark?: boolean }) {
  const items: Array<{ tab: MobileTab; label: string; icon: string; activeIcon: string }> = [
    { tab: "home", label: "Inicio", icon: "home-outline", activeIcon: "home" },
    { tab: "orders", label: "Pedidos", icon: "cube-outline", activeIcon: "cube" },
    { tab: "activity", label: "Actividad", icon: "time-outline", activeIcon: "time" },
    { tab: "profile", label: "Perfil", icon: "person-circle-outline", activeIcon: "person-circle" },
  ];
  return (
    <View style={[ui.navigation, dark && ui.navigationDark]}>
      {items.map((item) => {
        const selected = active === item.tab;
        return (
          <Pressable
            key={item.tab}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={item.label}
            style={ui.navItem}
            onPress={() => { void Haptics.selectionAsync(); onSelect(item.tab); }}
          >
            <Ionicons name={(selected ? item.activeIcon : item.icon) as any} size={21} color={selected ? palette.orange : "#8491A2"} />
            <Text style={[ui.navLabel, selected && ui.navLabelSelected, dark && ui.navLabelDark, dark && selected && ui.navLabelSelectedDark]}>{item.label}</Text>
            {selected && <View style={ui.navIndicator} />}
          </Pressable>
        );
      })}
    </View>
  );
}

export function RouteIllustration() {
  return (
    <View style={ui.routeCard}>
      <View style={ui.routeTitleRow}>
        <View><Text style={ui.routeTitle}>Rutas de entrega</Text><Text style={ui.routeHint}>Ilustración · no usa ubicación GPS</Text></View>
        <View style={ui.routeMark}><Text style={ui.routeMarkText}>A&amp;C</Text></View>
      </View>
      <View style={ui.mapCanvas} accessibilityLabel="Ilustración decorativa de una ruta, sin ubicación en tiempo real">
        <View style={[ui.road, ui.roadOne]} />
        <View style={[ui.road, ui.roadTwo]} />
        <View style={[ui.road, ui.roadThree]} />
        <View style={[ui.routeLine, ui.routeLineOne]} />
        <View style={[ui.routeLine, ui.routeLineTwo]} />
        <View style={[ui.routeLine, ui.routeLineThree]} />
        <View style={[ui.mapPin, ui.pinStart]}><Text style={ui.pinText}>A</Text></View>
        <View style={[ui.mapPin, ui.pinMiddle]}><Text style={ui.pinText}>•</Text></View>
        <View style={[ui.mapPin, ui.pinEnd]}><Text style={ui.pinText}>B</Text></View>
        <View style={ui.mapLabel}><Text style={ui.mapLabelText}>Ruta ilustrativa</Text></View>
      </View>
    </View>
  );
}

export function OrderProgress({ status, events }: { status: OrderStatus; events: OrderEvent[] }) {
  const base: OrderStatus[] = ["pending", "picked_up", "in_transit"];
  const eventStatuses = events.flatMap((event) => [event.old_status, event.new_status]).filter((value): value is string => typeof value === "string");
  const reached = new Set<string>(["pending", ...eventStatuses, status]);
  const currentIndex = base.indexOf(status);
  const terminalSource = events.find((event) => event.new_status === status)?.old_status;
  const sourceIndex = base.indexOf(terminalSource as OrderStatus);
  const lastReached = status === "delivered" ? 2 : currentIndex >= 0 ? currentIndex : sourceIndex;
  const steps = [...base, ...(status === "delivered" ? ["delivered" as const] : [])];

  return (
    <View style={ui.progress}>
      {steps.map((step, index) => {
        const complete = step === "delivered" ? status === "delivered" : index <= lastReached || reached.has(step);
        const active = step === status;
        return (
          <View key={step} style={ui.progressItem}>
            <View style={[ui.progressRail, index === steps.length - 1 && ui.progressRailLast]}>
              <View style={[ui.progressDot, complete && ui.progressDotDone, active && ui.progressDotActive]} />
            </View>
            <View style={ui.progressCopy}>
              <Text style={[ui.progressLabel, active && ui.progressLabelActive]}>{statusLabels[step]}</Text>
              {active && <Text style={ui.progressHint}>Estado actual</Text>}
            </View>
          </View>
        );
      })}
      {(status === "not_delivered" || status === "cancelled") && (
        <View style={ui.closedState}>
          <View style={[ui.closedDot, status === "cancelled" && ui.cancelledDot]} />
          <Text style={ui.closedLabel}>{statusLabels[status]}</Text>
          <Text style={ui.closedHint}>Estado final</Text>
        </View>
      )}
    </View>
  );
}

const ui = StyleSheet.create({
  header: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 11, marginBottom: 18 },
  logo: { width: 46, height: 46, alignItems: "center", justifyContent: "center", backgroundColor: palette.navy, borderRadius: 15, borderWidth: 2, borderColor: palette.orange },
  logoText: { color: palette.white, fontSize: 13, fontWeight: "900", letterSpacing: 0.2 },
  brandCopy: { flex: 1 },
  brand: { color: palette.navy, fontSize: 13, fontWeight: "900", letterSpacing: 0.7 },
  slogan: { marginTop: 4, color: palette.muted, fontSize: 9, fontWeight: "600", letterSpacing: 0.25 },
  headerAccent: { width: 7, height: 34, backgroundColor: palette.cyan, borderRadius: 8 },
  availability: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 },
  availabilityActive: { backgroundColor: "#2BB673" },
  availabilityInactive: { backgroundColor: "#94A3B8" },
  availabilityText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  logoDark: { backgroundColor: "#0F1A2E", borderColor: palette.cyan },
  brandDark: { color: "#F4F8FF" },
  sloganDark: { color: "#8496B5" },
  badge: { alignSelf: "flex-start", paddingVertical: 6, paddingHorizontal: 10, borderRadius: 20 },
  badgeText: { fontSize: 11, fontWeight: "800" },
  navigation: { flexDirection: "row", minHeight: 70, paddingTop: 7, paddingBottom: 3, backgroundColor: palette.white, borderTopWidth: 1, borderTopColor: palette.border },
  navItem: { flex: 1, minHeight: 58, alignItems: "center", justifyContent: "center", gap: 2 },
  navIcon: { color: "#8491A2", fontSize: 21, lineHeight: 25, fontWeight: "700" },
  navIconSelected: { color: palette.orange },
  navLabel: { color: "#8491A2", fontSize: 10, fontWeight: "600" },
  navLabelSelected: { color: palette.navy, fontWeight: "800" },
  navIndicator: { position: "absolute", bottom: 0, width: 18, height: 3, borderRadius: 4, backgroundColor: palette.orange },
  navigationDark: { backgroundColor: "#0B1526", borderTopColor: "#1B2B45" },
  navLabelDark: { color: "#8496B5" },
  navLabelSelectedDark: { color: "#F4F8FF" },
  routeCard: { marginTop: 16, overflow: "hidden", backgroundColor: palette.white, borderRadius: 22, borderWidth: 1, borderColor: palette.border },
  routeTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 15, paddingBottom: 11 },
  routeTitle: { color: palette.navy, fontSize: 15, fontWeight: "800" },
  routeHint: { marginTop: 3, color: palette.muted, fontSize: 10 },
  routeMark: { width: 37, height: 37, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: "#FFF0E4" },
  routeMarkText: { color: palette.orange, fontSize: 11, fontWeight: "900" },
  mapCanvas: { height: 135, marginHorizontal: 11, marginBottom: 11, overflow: "hidden", borderRadius: 16, backgroundColor: "#EAF2F3" },
  road: { position: "absolute", height: 7, borderRadius: 10, backgroundColor: "#FFFFFF" },
  roadOne: { width: "75%", top: 28, left: -4, transform: [{ rotate: "-8deg" }] },
  roadTwo: { width: "70%", top: 85, left: "27%", transform: [{ rotate: "-22deg" }] },
  roadThree: { width: "62%", top: 54, left: "48%", transform: [{ rotate: "67deg" }] },
  routeLine: { position: "absolute", height: 4, borderRadius: 8, backgroundColor: palette.cyan },
  routeLineOne: { width: "31%", top: 70, left: "13%", transform: [{ rotate: "-22deg" }] },
  routeLineTwo: { width: "29%", top: 52, left: "39%", transform: [{ rotate: "15deg" }] },
  routeLineThree: { width: "24%", top: 68, left: "62%", transform: [{ rotate: "-42deg" }] },
  mapPin: { position: "absolute", width: 26, height: 26, alignItems: "center", justifyContent: "center", borderRadius: 13, borderWidth: 2, borderColor: palette.white, backgroundColor: palette.navy },
  pinStart: { top: 70, left: "9%" },
  pinMiddle: { top: 47, left: "48%", backgroundColor: palette.cyan },
  pinEnd: { top: 27, right: "10%", backgroundColor: palette.orange },
  pinText: { color: palette.white, fontSize: 10, fontWeight: "900" },
  mapLabel: { position: "absolute", bottom: 8, right: 9, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.9)" },
  mapLabelText: { color: palette.muted, fontSize: 9, fontWeight: "700" },
  progress: { marginTop: 8 },
  progressItem: { minHeight: 43, flexDirection: "row" },
  progressRail: { width: 25, alignItems: "center" },
  progressRailLast: { borderLeftColor: "transparent" },
  progressDot: { zIndex: 1, width: 13, height: 13, marginTop: 3, borderWidth: 2, borderColor: "#C8D2DF", borderRadius: 8, backgroundColor: palette.white },
  progressDotDone: { borderColor: palette.cyan, backgroundColor: palette.cyan },
  progressDotActive: { borderColor: palette.orange, backgroundColor: palette.orange },
  progressCopy: { flex: 1, minHeight: 31, paddingBottom: 10, borderLeftWidth: 2, borderLeftColor: "#DCE4EC", marginLeft: -13, paddingLeft: 25 },
  progressLabel: { color: palette.muted, fontSize: 12, fontWeight: "600" },
  progressLabelActive: { color: palette.navy, fontWeight: "900" },
  progressHint: { marginTop: 3, color: palette.orange, fontSize: 10, fontWeight: "700" },
  closedState: { minHeight: 35, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 2 },
  closedDot: { width: 12, height: 12, borderRadius: 7, backgroundColor: palette.red },
  cancelledDot: { backgroundColor: "#8D6A36" },
  closedLabel: { color: palette.red, fontSize: 12, fontWeight: "800" },
  closedHint: { marginLeft: "auto", color: palette.muted, fontSize: 10 },
});
