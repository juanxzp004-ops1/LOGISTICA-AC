export type DisplayState = { key: string; label: string };

// Estado visible de un pedido: separa "pendiente" en dos sub-estados según
// si ya tiene domiciliario asignado, y devuelve la clave de color del pin.
export function orderDisplayState(status: string, assigned: boolean): DisplayState {
  if (status === "pending") {
    return assigned
      ? { key: "assigned_pending", label: "Pendiente de recoger" }
      : { key: "unassigned", label: "Asignar domiciliario" };
  }
  const byStatus: Record<string, DisplayState> = {
    picked_up: { key: "picked_up", label: "Recogido" },
    in_transit: { key: "in_transit", label: "En camino" },
    delivered: { key: "delivered", label: "Entregado" },
    not_delivered: { key: "not_delivered", label: "No entregado" },
    cancelled: { key: "cancelled", label: "Cancelado" },
  };
  return byStatus[status] ?? { key: "pending", label: status };
}

export default function StatePill({ status, assigned }: { status: string; assigned: boolean }) {
  const display = orderDisplayState(status, assigned);
  return <span className={`state-pill state-${display.key}`}>{display.label}</span>;
}
