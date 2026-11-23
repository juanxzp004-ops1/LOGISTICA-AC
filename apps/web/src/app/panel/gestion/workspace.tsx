"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import SignOutButton from "../sign-out-button";

type ManagementData = {
  company: any;
  members: any[];
  invitations: any[];
  events: any[];
  actorUserId: string;
};
const roleName: Record<string, string> = { owner: "Propietario", admin: "Administrador", courier: "Domiciliario" };
const eventName: Record<string, string> = { invitation_accepted: "Invitación aceptada", activated: "Membresía activada", deactivated: "Membresía desactivada" };

export default function ManagementWorkspace() {
  const [data, setData] = useState<ManagementData | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "courier">("courier");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/company-management", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo cargar la administración.");
      setData(result);
    } catch (err) { setError(err instanceof Error ? err.message : "Error de conexión."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  async function action(payload: Record<string, string>) {
    setBusy(true); setMessage(""); setError("");
    try {
      const response = await fetch("/api/company-management", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo completar la operación.");
      setMessage(result.message ?? "Cambios guardados.");
      if (payload.action === "invite") setEmail("");
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Error de conexión."); }
    finally { setBusy(false); }
  }

  const invitations = data?.invitations ?? [];
  const members = data?.members ?? [];
  return <main className="orders-shell">
    <header className="orders-header">
      <Link href="/panel" className="orders-brand"><span className="orders-mark">A&amp;C</span><span><b>LOGÍSTICA A&amp;C</b><small>CONEXIÓN EXACTA, ENTREGA PERFECTA.</small></span></Link>
      <div><span className="company-name">{data?.company?.name ?? "Gestión empresarial"}</span><Link className="management-nav" href="/panel/pedidos">Pedidos</Link><SignOutButton /></div>
    </header>
    <div className="management-content">
      <div className="orders-title"><div><p className="eyebrow">ADMINISTRACIÓN</p><h1>Equipo de la empresa</h1><p className="muted">Invita y administra a las personas de tu empresa.</p></div></div>
      {message && <p className="management-success" role="status">{message}</p>}{error && <p className="orders-message" role="alert">{error}</p>}
      {loading && <p className="muted" role="status">Cargando información de la empresa…</p>}
      {!loading && data && <>
        <section className="management-company">
          <div><span className="management-label">EMPRESA</span><h2>{data.company.name}</h2><p>{data.company.legal_name || "Razón social no registrada"}</p></div>
          <div><span className="management-label">PROPIETARIO</span><strong>{data.company.profiles?.display_name ?? "Propietario"}</strong><p>Estado: {data.company.status === "active" ? "Activa" : data.company.status}</p></div>
          <div><span className="management-label">CREADA</span><strong>{new Date(data.company.created_at).toLocaleDateString("es-CO")}</strong></div>
        </section>
        <section className="management-panel">
          <div><p className="eyebrow">INVITACIONES</p><h2>Invitar a una persona</h2><p className="muted">El enlace se envía al correo verificado y caduca en una hora.</p></div>
          <form className="management-invite" onSubmit={(event) => { event.preventDefault(); void action({ action: "invite", email, role }); }}>
            <label>Correo electrónico<input type="email" required maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label>Rol<select value={role} onChange={(event) => setRole(event.target.value as "admin" | "courier")}><option value="courier">Domiciliario</option><option value="admin">Administrador</option></select></label>
            <button className="button" type="submit" disabled={busy}>{busy ? "Enviando…" : "Enviar invitación"}</button>
          </form>
          {invitations.length === 0 ? <p className="empty-detail">Aún no hay invitaciones.</p> : <div className="management-list">
            {invitations.map((invite) => <div className="management-row" key={invite.id}><div><strong>{invite.email}</strong><small>{roleName[invite.role]} · vence {new Date(invite.expires_at).toLocaleString("es-CO")}</small></div><span className={`management-status status-${invite.status}`}>{invite.status === "send_failed" ? "Error de envío" : invite.status === "expired" ? "Vencida" : invite.status === "accepted" ? "Aceptada" : invite.status === "revoked" ? "Revocada" : "Pendiente"}</span>{invite.status === "pending" && <button className="button ghost" disabled={busy} onClick={() => void action({ action: "revoke-invitation", invitationId: invite.id })}>Revocar</button>}</div>)}
          </div>}
        </section>
        {(["admin", "courier"] as const).map((memberRole) => <section className="management-panel" key={memberRole}>
          <div className="management-section-heading"><div><p className="eyebrow">{memberRole === "admin" ? "ADMINISTRACIÓN" : "OPERACIÓN"}</p><h2>{memberRole === "admin" ? "Administradores" : "Domiciliarios"}</h2></div><span className="management-count">{members.filter((member) => member.role === memberRole).length}</span></div>
          {members.filter((member) => member.role === memberRole).length === 0 ? <p className="empty-detail">No hay {memberRole === "admin" ? "administradores adicionales" : "domiciliarios"} registrados.</p> : <div className="management-list">
            {members.filter((member) => member.role === memberRole).map((member) => {
              const profile = Array.isArray(member.profiles) ? member.profiles[0] : member.profiles;
              const courier = Array.isArray(member.courier_details) ? member.courier_details[0] : member.courier_details;
              const latest = member.latest_activity;
              return <div className="management-row" key={member.id}>
                <div className="management-person"><strong>{profile?.display_name ?? "Perfil pendiente"}</strong><small>{profile?.phone ?? "Teléfono sin registrar"} · {roleName[member.role]}{courier?.employee_code ? ` · Código ${courier.employee_code}` : ""}</small>{member.role === "courier" && <small>Actividad: {latest?.state ?? "Sin registro"} · pedidos abiertos asignados: {member.active_open_assignments}</small>}</div>
                <span className={`management-status ${member.is_active && profile?.is_active ? "status-active" : "status-inactive"}`}>{member.is_active && profile?.is_active ? "Activo" : "Inactivo"}</span>
                <button className={`button ${member.is_active ? "danger" : "secondary"}`} disabled={busy || (memberRole === "admin" && member.user_id === data.actorUserId)} onClick={() => void action({ action: member.is_active ? "deactivate" : "activate", membershipId: member.id })}>{member.is_active ? "Desactivar" : "Activar"}</button>
              </div>;
            })}
          </div>}
        </section>)}
        <section className="management-panel"><p className="eyebrow">AUDITORÍA</p><h2>Actividad de membresías</h2>{data.events.length === 0 ? <p className="empty-detail">No hay eventos administrativos todavía.</p> : <ul className="management-audit">{data.events.map((event) => <li key={event.id}><span className="event-dot" /><div><strong>{eventName[event.event_type] ?? event.event_type}</strong><small>{new Date(event.created_at).toLocaleString("es-CO")} · actor {event.actor_user_id.slice(0, 8)}</small></div></li>)}</ul>}</section>
        <p className="management-note">Los administradores tienen los mismos permisos. La desactivación de un domiciliario cierra sus asignaciones activas y conserva pedidos e historial.</p>
      </>}
    </div>
  </main>;
}
