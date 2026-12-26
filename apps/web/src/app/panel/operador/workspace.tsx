"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import SignOutButton from "../sign-out-button";
import type { OperatorRow } from "./page";

type CompanyRow = { id: string; name: string; legal_name: string | null; status: string; created_at: string };
type OnboardingEvent = { owner_email: string; created_at: string; companies: { name: string } | null };

export default function OperatorWorkspace({
  isSuperadmin,
  initialOperators,
}: {
  isSuperadmin: boolean;
  initialOperators: OperatorRow[];
}) {
  const [name, setName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<{ email: string; webUrl: string; emailSent: boolean; tempPassword?: string; emailError?: string } | null>(null);
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [events, setEvents] = useState<OnboardingEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const [operators, setOperators] = useState<OperatorRow[]>(initialOperators);
  const [operatorEmail, setOperatorEmail] = useState("");
  const [operatorBusy, setOperatorBusy] = useState(false);
  const [operatorMessage, setOperatorMessage] = useState("");

  async function loadCompanies() {
    try {
      const res = await fetch("/api/onboarding", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setCompanies(data.companies ?? []);
        setEvents(data.events ?? []);
      }
    } catch { /* La lista es informativa; un fallo no bloquea el alta. */ }
    finally { setLoading(false); }
  }

  useEffect(() => { void loadCompanies(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setResult(null);
    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, legalName, ownerEmail, ownerName }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data?.error ?? "No se pudo crear la empresa."); return; }
      setResult(data);
      setMessage(data.message ?? "Empresa creada.");
      setName(""); setLegalName(""); setOwnerEmail(""); setOwnerName("");
      void loadCompanies();
    } catch { setMessage("No se pudo conectar con el servidor. Inténtalo de nuevo."); }
    finally { setBusy(false); }
  }

  async function addOperator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOperatorBusy(true);
    setOperatorMessage("");
    try {
      const res = await fetch("/api/operators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", email: operatorEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setOperatorMessage(data.error ?? "No se pudo agregar el operador."); setOperatorBusy(false); return; }
      setOperatorEmail("");
      const list = await fetch("/api/operators", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
      setOperators(list.operators ?? []);
      setOperatorMessage("Operador agregado.");
    } catch { setOperatorMessage("Error de conexión."); }
    setOperatorBusy(false);
  }

  async function removeOperator(userId: string) {
    setOperatorBusy(true);
    setOperatorMessage("");
    try {
      const res = await fetch("/api/operators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remove", userId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setOperatorMessage(data.error ?? "No se pudo quitar el operador."); setOperatorBusy(false); return; }
      setOperators((prev) => prev.filter((o) => o.user_id !== userId));
      setOperatorMessage("Operador eliminado.");
    } catch { setOperatorMessage("Error de conexión."); }
    setOperatorBusy(false);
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
          <Link href="/panel/clientes" className="orders-nav-link">Clientes</Link>
          <Link href="/panel/facturacion" className="orders-nav-link">Facturación</Link>
          <Link href="/panel/reportes" className="orders-nav-link">Reportes</Link>
          <Link href="/panel/operador" className="orders-nav-link is-active" aria-current="page">Operador</Link>
        </nav>
        <div className="orders-header-right"><SignOutButton /></div>
      </header>

      <main className="orders-content">
        <div className="orders-title">
          <div><p className="eyebrow">ADMINISTRACIÓN DE PLATAFORMA</p><h1>Operador · Alta de empresas</h1><p className="muted">Crea una empresa nueva y su cuenta de propietario. Los propietarios luego invitan a su propio equipo.</p></div>
        </div>

        {isSuperadmin && (
          <section className="operator-card">
            <h2>Gestión de operadores</h2>
            <p className="muted">Solo el superadministrador puede agregar o quitar operadores de plataforma.</p>
            <form onSubmit={addOperator} className="operator-inline">
              <input type="email" placeholder="correo@ejemplo.com" value={operatorEmail} onChange={(e) => setOperatorEmail(e.target.value)} required />
              <button className="button" type="submit" disabled={operatorBusy}>{operatorBusy ? "Agregando…" : "Agregar operador"}</button>
            </form>
            {operatorMessage && <p className="orders-message" role="status">{operatorMessage}</p>}
            {operators.length === 0 ? (
              <p className="muted">No hay operadores registrados.</p>
            ) : (
              <ul className="operator-list">
                {operators.map((op) => (
                  <li key={op.user_id} className="operator-row">
                    <span>
                      <b>{op.display_name || "Operador"}</b>
                      <small>{op.email} · {op.role === "superadmin" ? "Superadministrador" : "Operador"}</small>
                    </span>
                    {op.role !== "superadmin" && (
                      <button type="button" className="clients-toggle danger" onClick={() => void removeOperator(op.user_id)} disabled={operatorBusy}>Quitar</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="operator-card">
          <h2>Crear empresa</h2>
          <form onSubmit={submit} className="order-form">
            <label>Nombre de la empresa *<input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={200} /></label>
            <label>Razón social (opcional)<input value={legalName} onChange={(e) => setLegalName(e.target.value)} maxLength={200} /></label>
            <label>Nombre del propietario (opcional)<input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} maxLength={100} /></label>
            <label>Correo del propietario *<input type="email" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} required /></label>
            <button className="button" type="submit" disabled={busy}>{busy ? "Creando…" : "Crear empresa y propietario"}</button>
          </form>

          {result && (
            <div className="operator-password" role="status">
              {result.emailSent ? (
                <>Se envió un correo con las credenciales de acceso a <b>{result.email}</b>.<br />Web de acceso: <b>{result.webUrl}</b></>
              ) : (
                <>No se pudo enviar el correo. Entrega esta contraseña temporal a <b>{result.email}</b>:<br /><code>{result.tempPassword}</code>{result.emailError ? <><br /><small>Detalle: {result.emailError}</small></> : null}</>
              )}
            </div>
          )}
          {message && <p className="orders-message" role="status">{message}</p>}
        </section>

        <section className="operator-card">
          <h2>Empresas registradas</h2>
          {loading ? <p className="muted">Cargando…</p> : companies.length === 0
            ? <p className="muted">Aún no hay empresas registradas.</p>
            : <ul className="operator-list">
                {companies.map((company) => (
                  <li key={company.id} className="operator-row">
                    <span><b>{company.name}</b><small>{company.legal_name ? `${company.legal_name} · ` : ""}{new Date(company.created_at).toLocaleDateString("es-CO")} · {company.status}</small></span>
                  </li>
                ))}
              </ul>}
        </section>

        <section className="operator-card">
          <h2>Últimas altas</h2>
          {events.length === 0
            ? <p className="muted">Sin registros.</p>
            : <ul className="operator-list">
                {events.map((event, index) => (
                  <li key={`${event.owner_email}-${index}`} className="operator-row">
                    <span><b>{event.companies?.name ?? "Empresa"}</b><small>{event.owner_email} · {new Date(event.created_at).toLocaleString("es-CO")}</small></span>
                  </li>
                ))}
              </ul>}
        </section>
      </main>
    </div>
  );
}
