"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import SignOutButton from "../sign-out-button";
import type { SubscriptionRow } from "@/lib/subscriptions";
import { premiumErrorMessage, type PremiumErrorCode } from "@/lib/premium";

type WompiPlan = {
  code: string;
  name: string;
  amountInCents: number;
  description: string;
  reference: string;
  signatureIntegrity: string | null;
};

type WompiConfig = {
  publicKey: string;
  currency: string;
  companyId: string;
  plans: WompiPlan[];
};

type WompiCheckout = { open: (cb: (result: { transaction?: { id?: string; status?: string } }) => void) => void };

declare global {
  interface Window {
    WidgetCheckout?: new (config: Record<string, unknown>) => WompiCheckout;
  }
}

const FEATURES = [
  { key: "live_tracking", label: "Rastreo en tiempo real" },
  { key: "plus_notifications", label: "Notificaciones plus" },
  { key: "recipient_tracking_link", label: "Enlace de destinatario" },
] as const;

type FeatureKey = (typeof FEATURES)[number]["key"];

const WOMPI_SCRIPT_URL = "https://checkout.wompi.co/widget.js";
let wompiScriptPromise: Promise<void> | null = null;

function loadWompiScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.WidgetCheckout) return Promise.resolve();
  if (wompiScriptPromise) return wompiScriptPromise;
  wompiScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[src="${WOMPI_SCRIPT_URL}"]`);
    const onLoad = () => resolve();
    const onError = () => {
      wompiScriptPromise = null;
      reject(new Error("No se pudo cargar el widget de Wompi."));
    };
    if (existing) {
      existing.addEventListener("load", onLoad, { once: true });
      existing.addEventListener("error", onError, { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = WOMPI_SCRIPT_URL;
    script.async = true;
    script.onload = onLoad;
    script.onerror = onError;
    document.head.appendChild(script);
  });
  return wompiScriptPromise;
}

export default function FacturacionWorkspace({
  companyId,
  subscription,
  isSuperadmin,
}: {
  companyId: string;
  subscription: SubscriptionRow | null;
  isSuperadmin: boolean;
}) {
  const [sub, setSub] = useState<SubscriptionRow | null>(subscription);
  const [wompi, setWompi] = useState<WompiConfig | null>(null);
  const [wompiLoading, setWompiLoading] = useState(true);
  const [extend, setExtend] = useState({ companyId, days: "30", reason: "" });
  const [extendBusy, setExtendBusy] = useState(false);
  const [extendMessage, setExtendMessage] = useState("");
  const [notice, setNotice] = useState<PremiumErrorCode | null>(null);
  const [checkoutError, setCheckoutError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch("/api/billing/wompi-config", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { if (mounted) { setWompi(d); setWompiLoading(false); } })
      .catch(() => { if (mounted) { setWompi(null); setWompiLoading(false); } });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const active = (sub?.status === "active" || sub?.status === "trialing") && sub?.current_period_end && new Date(sub.current_period_end).getTime() > Date.now();
    setNotice(active ? null : "SUBSCRIPTION_REQUIRED");
  }, [sub]);

  // Limpia el sondeo al desmontar.
  useEffect(() => () => {
    if (pollTimer.current) clearInterval(pollTimer.current);
  }, []);

  const wompiConfigured = Boolean(wompi?.publicKey);
  const active = (sub?.status === "active" || sub?.status === "trialing") && sub?.current_period_end && new Date(sub.current_period_end).getTime() > Date.now();

  async function verifyPayment(manual = false) {
    if (manual) setCheckoutError("");
    setVerifying(true);
    if (pollTimer.current) clearInterval(pollTimer.current);
    let attempts = 0;
    const maxAttempts = 20; // 20 * 3s = 60s
    pollTimer.current = setInterval(async () => {
      attempts++;
      try {
        const res = await fetch("/api/billing/subscription", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        const next = data.subscription as SubscriptionRow | null;
        setSub(next ?? null);
        const nowActive = next?.status === "active" && next?.current_period_end && new Date(next.current_period_end).getTime() > Date.now();
        if (nowActive) {
          if (pollTimer.current) clearInterval(pollTimer.current);
          setVerifying(false);
          return;
        }
      } catch { /* reintentar */ }
      if (attempts >= maxAttempts) {
        if (pollTimer.current) clearInterval(pollTimer.current);
        setVerifying(false);
        setCheckoutError("No detectamos el pago todavía. Si ya pagaste, revisa tu correo y vuelve a pulsar 'Actualizar estado'.");
      }
    }, 3000);
  }

  async function pay(plan: WompiPlan) {
    if (!wompi?.publicKey || !plan.signatureIntegrity) return;
    setCheckoutError("");
    try {
      await loadWompiScript();
      if (!window.WidgetCheckout) throw new Error("Widget no disponible");
      const checkout = new window.WidgetCheckout({
        currency: wompi.currency,
        amountInCents: plan.amountInCents,
        reference: plan.reference,
        publicKey: wompi.publicKey,
        signature: { integrity: plan.signatureIntegrity },
        redirectUrl: window.location.href,
      });
      checkout.open(() => {
        // Al cerrar/completar: NO marcar nada como activo; solo sondear.
        void verifyPayment(false);
      });
    } catch {
      setCheckoutError("No se pudo abrir el checkout. Inténtalo de nuevo.");
    }
  }

  async function extendSubscription(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setExtendBusy(true);
    setExtendMessage("");
    try {
      const res = await fetch("/api/billing/extend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId: extend.companyId, days: Number(extend.days), reason: extend.reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setExtendMessage(data.error ?? "No se pudo extender."); setExtendBusy(false); return; }
      setExtendMessage("Suscripción extendida correctamente.");
      const subRes = await fetch("/api/billing/subscription", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
      setSub(subRes.subscription ?? null);
    } catch {
      setExtendMessage("Error de conexión.");
    }
    setExtendBusy(false);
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
          <Link href="/panel/facturacion" className="orders-nav-link is-active" aria-current="page">Facturación</Link>
          <Link href="/panel/reportes" className="orders-nav-link">Reportes</Link>
          <Link href="/panel/operador" className="orders-nav-link">Operador</Link>
        </nav>
        <div className="orders-header-right"><SignOutButton /></div>
      </header>

      <main className="orders-content">
        <div className="orders-title">
          <div>
            <p className="eyebrow">FACTURACIÓN Y SUSCRIPCIÓN</p>
            <h1>Facturación</h1>
            <p className="muted">Estado de tu plan y funciones premium.</p>
          </div>
        </div>

        {notice && (
          <div className="billing-notice" role="status">
            <strong>{notice === "SUBSCRIPTION_REQUIRED" ? "Sin suscripción activa" : "Función bloqueada"}</strong>
            <span>{premiumErrorMessage(notice)}</span>
          </div>
        )}

        <section className="operator-card">
          <h2>Plan actual</h2>
          <div className="billing-summary">
            <div className="billing-plan-row">
              <span className={`plan-badge plan-badge-${sub?.plan_code === "pro" ? "pro" : sub?.plan_code === "basic" ? "basic" : "free"}`}>{sub?.plan_code === "pro" ? "Plan Pro" : sub?.plan_code === "basic" ? "Plan Básico" : "Plan Gratis"}</span>
              <span className={`sub-state sub-state-${sub?.status ?? "expired"}`}>{sub?.status === "trialing" ? "Prueba" : sub?.status === "active" ? "Activa" : sub?.status === "past_due" ? "Por renovar" : "Vencida"}</span>
            </div>
            <p className="muted">Vencimiento: {sub?.current_period_end ? new Date(sub.current_period_end).toLocaleDateString("es-CO") : "—"}</p>
            <div className="billing-chips">
              {FEATURES.map((f) => {
                const enabled = active && Boolean((sub as unknown as Record<FeatureKey, boolean>)[f.key]);
                return (
                  <span key={f.key} className={`billing-chip ${enabled ? "on" : "off"}`}>
                    {f.label}
                  </span>
                );
              })}
            </div>
          </div>
        </section>

        <section className="operator-card">
          <h2>Pagos en línea</h2>
          {wompiLoading ? (
            <p className="muted">Cargando…</p>
          ) : wompiConfigured ? (
            <div className="billing-checkout">
              <p className="muted">Selecciona un plan para continuar con el pago seguro.</p>
              {wompi?.plans.map((plan) => (
                <div key={plan.code} className="billing-plan-card">
                  <div>
                    <b>{plan.name}</b>
                    <p className="muted">{plan.description}</p>
                  </div>
                  <button type="button" className="button" onClick={() => void pay(plan)} disabled={verifying}>
                    Pagar {(plan.amountInCents / 100).toLocaleString("es-CO", { style: "currency", currency: "COP" })}
                  </button>
                </div>
              ))}
              {checkoutError && <p className="orders-message" role="status">{checkoutError}</p>}
              {verifying && (
                <p className="muted">Verificando pago… <button type="button" className="rp-link-btn" onClick={() => void verifyPayment(true)}>Actualizar estado</button></p>
              )}
              {!verifying && !checkoutError && (
                <p className="muted"><button type="button" className="rp-link-btn" onClick={() => void verifyPayment(true)}>Actualizar estado</button></p>
              )}
            </div>
          ) : (
            <div className="billing-soon">
              <p className="muted"><strong>Pagos en línea próximamente.</strong></p>
              <p className="muted">El pago con tarjeta se habilitará pronto. Mientras tanto, contacta a soporte para activar tu plan.</p>
            </div>
          )}
        </section>

        {isSuperadmin && (
          <section className="operator-card">
            <h2>Extensión de suscripción (superadministrador)</h2>
            <p className="muted">Extiende manualmente la suscripción de una empresa. Queda registrado en auditoría.</p>
            <form onSubmit={extendSubscription} className="operator-inline">
              <input type="text" placeholder="ID de empresa" value={extend.companyId} onChange={(e) => setExtend({ ...extend, companyId: e.target.value })} required />
              <input type="number" placeholder="Días" value={extend.days} onChange={(e) => setExtend({ ...extend, days: e.target.value })} min={1} required />
              <input type="text" placeholder="Motivo (opcional)" value={extend.reason} onChange={(e) => setExtend({ ...extend, reason: e.target.value })} />
              <button className="button" type="submit" disabled={extendBusy}>{extendBusy ? "Extendiendo…" : "Extender"}</button>
            </form>
            {extendMessage && <p className="orders-message" role="status">{extendMessage}</p>}
          </section>
        )}
      </main>
    </div>
  );
}
