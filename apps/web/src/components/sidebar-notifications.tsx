"use client";

import { useEffect, useState } from "react";
import { Bell, X, CheckCheck, CircleAlert, AlertTriangle, Clock, Activity, type LucideIcon } from "lucide-react";

type NotificationItem = {
  id: string;
  icon: LucideIcon;
  tone: "amber" | "sky" | "emerald" | "brand";
  title: string;
  body: string;
  hint?: string;
  timestamp?: number;
  orderId?: string;
};

const STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente", picked_up: "Recogido", in_transit: "En camino",
  delivered: "Entregado", not_delivered: "No entregado", cancelled: "Cancelado",
};
const EVENT_LABELS: Record<string, string> = {
  created: "Pedido creado", edited: "Pedido editado", assigned: "Domiciliario asignado",
  reassigned: "Domiciliario reasignado", unassigned: "Domiciliario desasignado",
  status_changed: "Cambio de estado", cancelled: "Pedido cancelado",
};

const READ_KEY = "dsh:notif-read";

function orderCode(id: string) { return `#${id.slice(0, 8).toUpperCase()}`; }

function describeEvent(event: any): string {
  if (event?.event_type === "status_changed" && event?.new_status) {
    return `Estado: ${STATUS_LABELS[event.new_status] ?? event.new_status}`;
  }
  return EVENT_LABELS[event?.event_type] ?? "Actualización";
}

function deriveNotifications(orders: any[], assignments: any[], couriers: any[], events: any[]): NotificationItem[] {
  const list: NotificationItem[] = [];
  const activeStatuses = new Set(["pending", "picked_up", "in_transit", "not_delivered"]);
  const activeOrders = orders.filter((o) => activeStatuses.has(o.status));
  const assignmentByOrder = new Map<string, string>((assignments ?? []).filter((a) => !a.ended_at).map((a) => [a.order_id, a.courier_membership_id]));
  const courierById = new Map<string, any>((couriers ?? []).map((c) => [c.id, c]));

  const unassigned = activeOrders.filter((o) => !assignmentByOrder.get(o.id));
  if (unassigned.length) {
    list.push({
      id: `unassigned:${unassigned.map((o) => o.id).sort().join("|")}`,
      icon: CircleAlert, tone: "sky", title: "Pedidos sin domiciliario",
      body: `${unassigned.length} ${unassigned.length === 1 ? "pedido activo requiere" : "pedidos activos requieren"} asignación.`,
      hint: "Requiere gestión", orderId: unassigned[0]?.id,
    });
  }
  for (const order of activeOrders) {
    if (order.status !== "not_delivered") continue;
    const courier = courierById.get(assignmentByOrder.get(order.id) ?? "");
    list.push({
      id: `issue:${order.id}`, icon: AlertTriangle, tone: "amber", title: "Novedad de entrega",
      body: `${orderCode(order.id)} · ${order.customer_name}${courier?.name ? ` · ${courier.name}` : ""}`,
      hint: "Requiere seguimiento", orderId: order.id,
    });
  }
  const stale = activeOrders.filter((o) => o.status === "pending" && Date.now() - new Date(o.created_at).getTime() > 2 * 60 * 60 * 1000);
  if (stale.length) {
    list.push({
      id: `stale:${stale.length}:${stale.map((o) => o.id).sort().join("|")}`,
      icon: Clock, tone: "amber", title: "Pendientes con más de 2 horas",
      body: `${stale.length} ${stale.length === 1 ? "pedido pendiente supera" : "pedidos pendientes superan"} las 2 horas desde su creación.`,
      hint: "Revisa la asignación", orderId: stale[0]?.id,
    });
  }
  const latestEvent = events?.[0];
  if (latestEvent) {
    const order = orders.find((o) => o.id === latestEvent.order_id);
    if (order) {
      list.push({
        id: `event:${latestEvent.id}`, icon: Activity, tone: "emerald", title: "Último movimiento",
        body: `${orderCode(order.id)} · ${order.customer_name}: ${describeEvent(latestEvent)}.`,
        timestamp: new Date(latestEvent.created_at).getTime(), orderId: order.id,
      });
    }
  }
  return list;
}

function loadRead(): Set<string> {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(READ_KEY) : null;
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function persistRead(ids: Set<string>) {
  try {
    localStorage.setItem(READ_KEY, JSON.stringify([...ids]));
  } catch { /* ignorar */ }
}

export default function SidebarNotifications() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadRead());

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch("/api/dashboard", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!active || !Array.isArray(data.orders)) return;
        setNotifications(deriveNotifications(data.orders, data.assignments ?? [], data.couriers ?? [], data.events ?? []));
      } catch { /* ignorar */ }
    })();
    return () => { active = false; };
  }, []);

  const unread = notifications.filter((n) => !readIds.has(n.id)).length;

  function markRead(id: string) {
    setReadIds((prev) => { const next = new Set(prev); next.add(id); persistRead(next); return next; });
  }
  function markAllRead() {
    setReadIds((prev) => { const next = new Set(prev); notifications.forEach((n) => next.add(n.id)); persistRead(next); return next; });
  }
  function openNotification(item: NotificationItem) {
    markRead(item.id);
    setOpen(false);
    window.location.assign(item.orderId ? `/panel/pedidos?focus=${encodeURIComponent(item.orderId)}` : "/panel/pedidos");
  }

  return (
    <div className="d-menu-wrap d-sidebar-menu">
      <button
        type="button"
        className="d-sidebar-link"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Notificaciones${unread ? ` (${unread} sin leer)` : ""}`}
      >
        <Bell size={18} aria-hidden="true" />
        <span className="d-sidebar-link-text">Notificaciones</span>
        {unread > 0 && <span className="d-notif-badge">{unread}</span>}
      </button>
      {open && (
        <div className="d-popover d-popover-notif" role="region" aria-label="Notificaciones">
          <div className="d-popover-head">
            <div>
              <p className="d-popover-title">Notificaciones</p>
              <p className="d-popover-sub">{unread ? `${unread} sin leer` : "Todo al día"}</p>
            </div>
            <button type="button" className="d-popover-close" aria-label="Cerrar notificaciones" onClick={() => setOpen(false)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="d-notif-list">
            {notifications.length === 0 && <p className="d-notif-empty">No hay notificaciones.</p>}
            {notifications.map((item) => {
              const Icon = item.icon;
              const isRead = readIds.has(item.id);
              return (
                <button key={item.id} type="button" className={`d-notif-item ${isRead ? "is-read" : ""}`} onClick={() => openNotification(item)}>
                  <span className={`d-notif-icon is-${item.tone}`}><Icon size={16} aria-hidden="true" /></span>
                  <span className="d-notif-body">
                    <span className="d-notif-title-row">
                      <span className="d-notif-title">{item.title}</span>
                      {!isRead && <span className="d-unread-dot" aria-hidden="true" />}
                    </span>
                    <span className="d-notif-text">{item.body}</span>
                    <span className="d-notif-time">{item.hint ?? "Hace un momento"}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="d-popover-foot">
            <button type="button" className="d-mark-all" onClick={markAllRead}>
              <CheckCheck size={15} aria-hidden="true" /> Marcar todas como leídas
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
