"use client";

import { useEffect, useMemo, useState } from "react";
import type { Database } from "@logistica-ac/shared";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import Sidebar from "../components/sidebar";
import { formatCurrency, formatDateTime } from "../dashboard-utils";

type Order = Database["public"]["Tables"]["business_orders"]["Row"];

const STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  picked_up: "Recogido",
  in_transit: "En camino",
  delivered: "Entregado",
  not_delivered: "No entregado",
  cancelled: "Cancelado",
};

type PeriodMode = "all" | "today" | "7days" | "month" | "year";

export default function ReportsWorkspace({ companyId, companyName }: { companyId: string; companyName: string }) {
  const db = getSupabaseBrowserClient();
  const [orders, setOrders] = useState<Order[]>([]);
  const [courierNames, setCourierNames] = useState<Record<string, string>>({});
  const [courierByOrder, setCourierByOrder] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState<PeriodMode>("all");
  const [courierFilter, setCourierFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  useEffect(() => {
    if (!db) { setError("Supabase no está configurado."); setLoading(false); return; }
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError("");
      const [ordersRes, membersRes, assignRes] = await Promise.all([
        db.from("business_orders").select("*").eq("company_id", companyId).order("created_at", { ascending: false }).limit(3000),
        db.from("company_memberships").select("id,user_id,profiles!company_memberships_user_id_fkey(display_name)").eq("company_id", companyId).eq("role", "courier"),
        db.from("business_order_assignments").select("order_id,courier_membership_id,assigned_at,ended_at").eq("company_id", companyId).order("assigned_at", { ascending: false }).limit(5000),
      ]);
      if (cancelled) return;
      const firstError = ordersRes.error || membersRes.error || assignRes.error;
      if (firstError) { setError(`No se pudieron cargar los reportes: ${firstError.message}`); setLoading(false); return; }
      setOrders((ordersRes.data ?? []) as Order[]);
      const names: Record<string, string> = {};
      for (const member of (membersRes.data ?? []) as any[]) {
        const profile = Array.isArray(member.profiles) ? member.profiles[0] : member.profiles;
        names[member.id] = (profile?.display_name ?? "").trim() || "Domiciliario";
      }
      setCourierNames(names);
      const byOrder: Record<string, string> = {};
      for (const assignment of (assignRes.data ?? []) as any[]) {
        if (!assignment.ended_at && !byOrder[assignment.order_id]) byOrder[assignment.order_id] = assignment.courier_membership_id;
      }
      setCourierByOrder(byOrder);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [db, companyId]);

  const filtered = useMemo(() => {
    const now = new Date();
    return orders.filter((order) => {
      const date = new Date(order.created_at);
      if (period === "today") { if (date.toDateString() !== now.toDateString()) return false; }
      else if (period === "7days") { if (date.getTime() < now.getTime() - 7 * 86400000) return false; }
      else if (period === "month") { if (date.getMonth() !== now.getMonth() || date.getFullYear() !== now.getFullYear()) return false; }
      else if (period === "year") { if (date.getFullYear() !== now.getFullYear()) return false; }
      if (courierFilter !== "all" && courierByOrder[order.id] !== courierFilter) return false;
      if (statusFilter !== "all" && order.status !== statusFilter) return false;
      return true;
    });
  }, [orders, period, courierFilter, statusFilter, courierByOrder]);

  const metrics = useMemo(() => {
    let delivered = 0, inTransit = 0, cancelled = 0, notDelivered = 0, pending = 0, pickedUp = 0;
    let collected = 0, pendingAmount = 0;
    for (const order of filtered) {
      if (order.status === "delivered") delivered++;
      else if (order.status === "in_transit") inTransit++;
      else if (order.status === "cancelled") cancelled++;
      else if (order.status === "not_delivered") notDelivered++;
      else if (order.status === "pending") pending++;
      else if (order.status === "picked_up") pickedUp++;
      const amount = Number(order.amount_to_collect) || 0;
      if (order.payment_status === "paid") collected += amount;
      else if (order.payment_status === "pending" || order.payment_status === "not_paid" || order.payment_status === "partially_paid") pendingAmount += amount;
    }
    const completed = delivered + notDelivered;
    const efficiency = completed ? Math.round((delivered / completed) * 100) : null;
    return { total: filtered.length, delivered, inTransit, cancelled, notDelivered, pending, pickedUp, collected, pendingAmount, efficiency };
  }, [filtered]);

  function exportCsv() {
    const header = ["Código", "Cliente", "Dirección", "Ciudad", "Estado", "Domiciliario", "Valor a cobrar", "Estado de pago", "Creado"];
    const rows = filtered.map((order) => [
      order.id.slice(0, 8),
      order.customer_name,
      `${order.address}${order.neighborhood ? `, ${order.neighborhood}` : ""}`,
      order.city,
      STATUS_LABELS[order.status] ?? order.status,
      courierNames[courierByOrder[order.id]] ?? "Sin asignar",
      String(order.amount_to_collect),
      order.payment_status,
      order.created_at,
    ]);
    const csv = [header, ...rows].map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `reporte-${companyName}-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="orders-shell">
      <Sidebar />
      <main className="orders-content">
        <div className="orders-title">
          <div>
            <p className="eyebrow">INTELIGENCIA DE OPERACIÓN</p>
            <h1>Reportes</h1>
            <p className="muted">Métricas, indicadores y reportes descargables de la operación de {companyName}.</p>
          </div>
          <button className="button" onClick={exportCsv} disabled={loading || filtered.length === 0}>Descargar CSV</button>
        </div>

        {loading ? (
          <p className="muted" role="status">Cargando reportes…</p>
        ) : error ? (
          <p className="orders-message" role="alert">{error}</p>
        ) : (
          <>
            <div className="report-kpis">
              <Kpi label="Total pedidos" value={String(metrics.total)} />
              <Kpi label="Entregados" value={String(metrics.delivered)} />
              <Kpi label="En camino" value={String(metrics.inTransit)} />
              <Kpi label="Cancelados" value={String(metrics.cancelled)} />
              <Kpi label="Eficiencia" value={metrics.efficiency == null ? "—" : `${metrics.efficiency}%`} />
              <Kpi label="Recaudado" value={formatCurrency(metrics.collected)} />
              <Kpi label="Por cobrar" value={formatCurrency(metrics.pendingAmount)} />
            </div>

            <div className="report-filters">
              <label>Periodo
                <select value={period} onChange={(event) => setPeriod(event.target.value as PeriodMode)}>
                  <option value="all">Todos</option>
                  <option value="today">Hoy</option>
                  <option value="7days">Últimos 7 días</option>
                  <option value="month">Este mes</option>
                  <option value="year">Este año</option>
                </select>
              </label>
              <label>Domiciliario
                <select value={courierFilter} onChange={(event) => setCourierFilter(event.target.value)}>
                  <option value="all">Todos</option>
                  {Object.entries(courierNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              <label>Estado
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <option value="all">Todos</option>
                  {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>

            <div className="report-table-wrap">
              <table className="report-table">
                <thead>
                  <tr>
                    <th>Código</th><th>Cliente</th><th>Dirección</th><th>Ciudad</th><th>Estado</th><th>Domiciliario</th><th>Valor</th><th>Creado</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr><td colSpan={8} className="report-empty">Sin resultados con los filtros actuales.</td></tr>
                  ) : filtered.map((order) => (
                    <tr key={order.id}>
                      <td className="report-code">{order.id.slice(0, 8)}</td>
                      <td>{order.customer_name}</td>
                      <td>{order.address}{order.neighborhood ? `, ${order.neighborhood}` : ""}</td>
                      <td>{order.city}</td>
                      <td><span className={`state-pill state-${order.status}`}>{STATUS_LABELS[order.status] ?? order.status}</span></td>
                      <td>{courierNames[courierByOrder[order.id]] ?? "Sin asignar"}</td>
                      <td>{formatCurrency(Number(order.amount_to_collect) || 0)}</td>
                      <td>{formatDateTime(order.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="report-kpi">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
