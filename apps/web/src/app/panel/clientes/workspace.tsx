"use client";

import { useState } from "react";
import Link from "next/link";
import SignOutButton from "../sign-out-button";
import type { ClientRow } from "./page";

export default function ClientesWorkspace({
  initialCompanies,
  loadError,
}: {
  initialCompanies: ClientRow[];
  loadError: boolean;
}) {
  const [companies, setCompanies] = useState<ClientRow[]>(initialCompanies);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<ClientRow | null>(null);

  async function toggle(row: ClientRow) {
    const nextStatus = row.status === "active" ? "suspended" : "active";
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/companies/${row.company_id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "No se pudo cambiar el estado.");
        setBusy(false);
        return;
      }
      setCompanies((prev) => prev.map((c) => (c.company_id === row.company_id ? { ...c, status: nextStatus } : c)));
    } catch {
      setError("Error de conexión. Inténtalo de nuevo.");
    }
    setBusy(false);
    setConfirmTarget(null);
  }

  return (
    <div className="orders-shell">
      <header className="orders-header">
        <Link href="/panel" className="orders-brand">
          <span className="orders-mark">A&amp;C</span>
          <span><b>LOGÍSTICA A&amp;C</b><small>CONEXIÓN EXACTA, ENTREGA PERFECTA.</small></span>
        </Link>
        <nav className="orders-nav" aria-label="Navegación principal">
          <Link href="/panel" className="orders-nav-link">Dashboard</Link>
          <Link href="/panel/pedidos" className="orders-nav-link">Pedidos</Link>
          <Link href="/panel/gestion" className="orders-nav-link">Equipo &amp; Gestión</Link>
          <Link href="/panel/clientes" className="orders-nav-link is-active" aria-current="page">Clientes</Link>
          <Link href="/panel/facturacion" className="orders-nav-link">Facturación</Link>
          <Link href="/panel/reportes" className="orders-nav-link">Reportes</Link>
          <Link href="/panel/operador" className="orders-nav-link">Operador</Link>
        </nav>
        <div className="orders-header-right"><SignOutButton /></div>
      </header>

      <main className="orders-content">
        <div className="orders-title">
          <div>
            <p className="eyebrow">CARTERA DE CLIENTES</p>
            <h1>Clientes</h1>
            <p className="muted">Activa o suspende empresas. Al suspender, todos sus usuarios pierden el acceso al portal y a la app.</p>
          </div>
        </div>

        <section className="operator-card">
          <h2>Empresas</h2>
          {loadError ? (
            <p className="muted">No se pudo cargar la lista de clientes. Inténtalo de nuevo.</p>
          ) : companies.length === 0 ? (
            <p className="muted">Aún no hay empresas registradas.</p>
          ) : (
            <div className="clients-table-wrap">
              <table className="clients-table">
                <thead>
                  <tr>
                    <th>Empresa</th>
                    <th>Razón social</th>
                    <th>Propietario</th>
                    <th>Correo</th>
                    <th>Estado</th>
                    <th aria-label="Acciones"></th>
                  </tr>
                </thead>
                <tbody>
                  {companies.map((row) => (
                    <tr key={row.company_id}>
                      <td className="clients-name">{row.name}</td>
                      <td className="clients-legal">{row.legal_name ?? "—"}</td>
                      <td className="clients-owner">{row.owner_name}</td>
                      <td><a className="clients-email" href={`mailto:${row.owner_email}`}>{row.owner_email}</a></td>
                      <td>
                        <span className={`clients-status ${row.status === "active" ? "is-active" : "is-suspended"}`}>
                          {row.status === "active" ? "Activa" : "Suspendida"}
                        </span>
                      </td>
                      <td className="clients-actions">
                        {row.status === "active" ? (
                          <button type="button" className="clients-toggle danger" onClick={() => setConfirmTarget(row)} disabled={busy}>Desactivar</button>
                        ) : (
                          <button type="button" className="clients-toggle" onClick={() => void toggle(row)} disabled={busy}>Activar</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {error && <p className="orders-message" role="status">{error}</p>}
        </section>
      </main>

      {confirmTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirmar desactivación">
          <div className="modal-card">
            <h3>¿Desactivar a {confirmTarget.name}?</h3>
            <p>
              Se suspenderá la empresa y <strong>todos sus usuarios</strong> (propietario, administradores y domiciliarios)
              perderán el acceso al portal web y a la aplicación. Podrás reactivarla cuando quieras. ¿Quieres continuar?
            </p>
            <div className="modal-actions">
              <button type="button" className="modal-btn modal-btn-cancel" onClick={() => setConfirmTarget(null)} disabled={busy}>No, cancelar</button>
              <button type="button" className="modal-btn modal-btn-confirm" onClick={() => void toggle(confirmTarget)} disabled={busy}>Sí, desactivar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
