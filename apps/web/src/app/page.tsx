"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getAccountExperience, type AccountType, type CompanyRole } from "@logistica-ac/shared";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import ExpiredLinkCard from "@/components/expired-link-card";
import "./login.css";

type SignedInProfile = {
  name: string;
  accountType: AccountType;
  role?: CompanyRole;
};

export default function HomePage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [invitedDisplayName, setInvitedDisplayName] = useState("");
  const [invitedPhone, setInvitedPhone] = useState("");
  const [profile, setProfile] = useState<SignedInProfile | null>(null);
  const [invitationSetup, setInvitationSetup] = useState(false);
  const [resetPassword, setResetPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showResend, setShowResend] = useState(false);
  const [resendEmail, setResendEmail] = useState("");
  const [resendBusy, setResendBusy] = useState(false);
  const [resendMsg, setResendMsg] = useState("");
  const [acceptedCompany, setAcceptedCompany] = useState("");
  const [linkStatus, setLinkStatus] = useState<"idle" | "checking" | "expired">("idle");
  const [expiredCompany, setExpiredCompany] = useState("LOGÍSTICA A&C");
  const authReturnStarted = useRef(false);
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();

  async function loadProfile(userId: string): Promise<boolean> {
    if (!supabase) return false;
    const { data: userProfile, error: profileError } = await supabase
      .from("profiles")
      .select("display_name, account_type, is_active")
      .eq("id", userId)
      .maybeSingle();
    if (profileError || !userProfile?.is_active) {
      await supabase.auth.signOut();
      setMessage("La cuenta no está activa o no tiene acceso a esta plataforma.");
      return false;
    }

    const { data: membership, error: membershipError } = await supabase
      .from("company_memberships")
      .select("role, company_id")
      .eq("user_id", userId)
      .eq("is_active", true)
      .maybeSingle();
    const accountType = userProfile.account_type as AccountType;
    const role = membership?.role as CompanyRole | undefined;
    const experience = getAccountExperience(accountType, role);
    const company = experience === "business_web" && membership && !membershipError
      ? await supabase.from("companies").select("id").eq("id", membership.company_id).eq("status", "active").maybeSingle()
      : null;
    if (experience !== "business_web" || membershipError || !membership || !company?.data) {
      await supabase.auth.signOut();
      setMessage("Esta plataforma requiere una empresa activa y un rol de propietario o administrador. Usa la aplicación móvil según tu perfil.");
      return false;
    }
    setProfile({ name: userProfile.display_name, accountType, role });
    return true;
  }

  function failLink() {
    const empresa = typeof window !== "undefined" ? new URL(window.location.href).searchParams.get("empresa") : null;
    setExpiredCompany(empresa && empresa.trim() ? empresa.trim() : "LOGÍSTICA A&C");
    setLinkStatus("expired");
  }

  useEffect(() => {
    if (!supabase) return;
    if (authReturnStarted.current) return;
    authReturnStarted.current = true;
    async function restoreSession() {
      const current = new URL(window.location.href);
      const hash = new URLSearchParams(current.hash.slice(1));
      const code = current.searchParams.get("code");
      const tokenHash = current.searchParams.get("token_hash");
      const otpType = current.searchParams.get("type") ?? hash.get("type");
      const accessToken = hash.get("access_token");
      const refreshToken = hash.get("refresh_token");
      const authReturn = Boolean((code && !otpType) || otpType === "invite" || otpType === "magiclink");
      const hasAuthError = current.searchParams.has("error_code") || hash.has("error_code");
      if (code || tokenHash || accessToken || hasAuthError || authReturn) {
        setLinkStatus("checking");
        // Strip one-time values before async work so a second effect cannot consume them again.
        window.history.replaceState({}, document.title, "/");
        // Red de seguridad: si algo queda colgado, nunca se queda en "Validando…".
        setTimeout(() => setLinkStatus((current) => (current === "checking" ? "expired" : current)), 20000);
      }
      if (hasAuthError) {
        setBusy(true);
        setLinkStatus("idle");
        // Auth may have consumed this one-time link on an earlier click. Resume
        // from the verified session if it is still persisted in this browser.
        const { data: { user } } = await supabase!.auth.getUser();
        if (user?.user_metadata?.logistica_invitation_setup === true) {
          setInvitationSetup(true);
          setMessage("El correo ya fue verificado. Continúa definiendo tu contraseña para aceptar la invitación.");
          setBusy(false);
          return;
        }
        if (user) {
          const { data: membership } = await supabase!.from("company_memberships").select("role").eq("user_id", user.id).eq("is_active", true).maybeSingle();
          if (membership) {
            if (membership.role === "owner" || membership.role === "admin") router.replace("/panel");
            else setMessage("La invitación ya fue aceptada. Esta cuenta de domiciliario debe continuar desde la aplicación Android.");
            setBusy(false);
            return;
          }
          const { error: acceptError } = await (supabase as any).rpc("accept_my_company_invitation");
          if (!acceptError) {
            await supabase!.auth.refreshSession();
            const { data: refreshed } = await supabase!.auth.getUser();
            if (refreshed.user) {
              const allowed = await loadProfile(refreshed.user.id);
              if (allowed) router.replace("/panel");
              else setMessage("La invitación se aceptó. Los domiciliarios deben ingresar desde la aplicación Android.");
            }
            setBusy(false);
            return;
          }
        }
        setBusy(false);
        setLinkStatus("idle");
        setShowResend(true);
        setResendMsg("El enlace ya fue usado o venció. Escribe tu correo para recibir un enlace nuevo.");
        return;
      }
      if (code) {
        const { error } = await supabase!.auth.exchangeCodeForSession(code);
        if (error) { failLink(); return; }
      } else if (tokenHash) {
        const allowedTypes = ["invite", "magiclink", "recovery", "signup", "email_change", "email"];
        if (!otpType || !allowedTypes.includes(otpType)) { failLink(); return; }
        const { error } = await supabase!.auth.verifyOtp({ token_hash: tokenHash, type: otpType as "invite" | "magiclink" | "recovery" | "signup" | "email_change" | "email" });
        if (error) { failLink(); return; }
      } else if (accessToken && refreshToken) {
        const { error } = await supabase!.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (error) { failLink(); return; }
      }
      setLinkStatus("idle");
      if (otpType === "recovery" && accessToken) {
        window.history.replaceState({}, document.title, "/");
        setResetPassword(true);
        setBusy(false);
        return;
      }
      if (authReturn) {
        setBusy(true);
        const { data: { user: invitedUser } } = await supabase!.auth.getUser();
        if (invitedUser?.user_metadata?.logistica_invitation_setup === true) {
          window.history.replaceState({}, document.title, "/");
          setInvitationSetup(true);
          setBusy(false);
          return;
        }
        const { error } = await (supabase as any).rpc("accept_my_company_invitation");
        window.history.replaceState({}, document.title, "/");
        if (error) {
          await supabase!.auth.signOut();
          setMessage(error.message || "La invitación no está vigente o no corresponde a este correo.");
          setBusy(false);
          return;
        }
        await supabase!.auth.refreshSession();
      } else if (code || accessToken) {
        window.history.replaceState({}, document.title, "/");
      }
      const { data } = await supabase!.auth.getUser();
      if (data.user) {
        const allowed = await loadProfile(data.user.id);
        if (allowed) router.replace("/panel");
      }
      if (authReturn) setBusy(false);
    }
    restoreSession().catch(() => failLink());
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setProfile(null);
    });
    return () => { data.subscription.unsubscribe(); };
  }, [supabase]);

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) {
      setMessage("Falta configurar NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY en apps/web/.env.local.");
      return;
    }

    setBusy(true);
    setMessage("");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      setMessage(error?.message ?? "No fue posible iniciar sesión.");
      setBusy(false);
      return;
    }

    const allowed = await loadProfile(data.user.id);
    setBusy(false);
    if (allowed) router.replace("/panel");
  }

  async function signOut() {
    await supabase?.auth.signOut();
    setProfile(null);
    setPassword("");
  }

  async function completeReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    if (password.length < 6 || password !== passwordConfirmation) {
      setMessage(password.length < 6 ? "La contraseña debe tener al menos seis caracteres." : "Las contraseñas no coinciden.");
      return;
    }
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.updateUser({ password });
    if (error) { setMessage(error.message); setBusy(false); return; }
    setResetPassword(false);
    setPassword("");
    setPasswordConfirmation("");
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const allowed = await loadProfile(user.id);
      if (allowed) router.replace("/panel");
    }
    setBusy(false);
  }

  async function completeInvitation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    if (password.length < 6 || password !== passwordConfirmation) {
      setMessage(password.length < 6 ? "La contraseña debe tener al menos seis caracteres." : "Las contraseñas no coinciden.");
      return;
    }
    if (invitedDisplayName.trim().length < 2 || invitedDisplayName.trim().length > 100) {
      setMessage("Escribe tu nombre real (entre 2 y 100 caracteres) para completar el perfil.");
      return;
    }
    const phone = invitedPhone.trim();
    if (phone.length < 7 || phone.length > 20 || !/^[0-9+()\-\s]+$/.test(phone)) {
      setMessage("Escribe un teléfono de contacto válido (7 a 20 dígitos).");
      return;
    }
    setBusy(true); setMessage("");
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) { setMessage("La sesión de invitación venció. Solicita una invitación nueva."); setBusy(false); return; }
    const { error: passwordError } = await supabase.auth.updateUser({
      password,
      data: { ...user.user_metadata, display_name: invitedDisplayName.trim(), phone, logistica_invitation_setup: false },
    });
    if (passwordError) { setMessage(passwordError.message); setBusy(false); return; }
    const { data: membershipId, error: acceptError } = await (supabase as any).rpc("accept_my_company_invitation", { p_display_name: invitedDisplayName.trim(), p_phone: phone });
    if (acceptError) {
      await supabase.auth.signOut();
      setMessage(acceptError.message || "La invitación no está vigente o no corresponde a este correo.");
      setInvitationSetup(false); setPassword(""); setPasswordConfirmation(""); setBusy(false); return;
    }
    await supabase.auth.refreshSession();
    let companyName = "";
    if (membershipId) {
      const { data: membership } = await supabase.from("company_memberships").select("company_id").eq("id", membershipId).maybeSingle();
      if (membership?.company_id) {
        const { data: company } = await supabase.from("companies").select("name").eq("id", membership.company_id).maybeSingle();
        companyName = company?.name ?? "";
      }
    }
    setInvitationSetup(false);
    setPassword("");
    setPasswordConfirmation("");
    setAcceptedCompany(companyName || "tu empresa");
    setBusy(false);
  }

  async function requestResend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResendBusy(true);
    setResendMsg("");
    try {
      const response = await fetch("/api/invitations/request-resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: resendEmail }),
      });
      const payload = await response.json();
      if (!response.ok) { setResendMsg(payload.error || "No se pudo reenviar la invitación."); setResendBusy(false); return; }
      setResendMsg(payload.message || "Invitación reenviada.");
      setShowResend(false);
      setResendEmail("");
    } catch {
      setResendMsg("No se pudo conectar con el servidor. Inténtalo de nuevo.");
    }
    setResendBusy(false);
  }

  if (linkStatus === "checking") {
    return (
      <main className="page-shell page-shell-plain">
        <div className="plain-card" role="status">
          <span className="spinner" aria-hidden="true" />
          <p>Validando enlace de acceso…</p>
        </div>
      </main>
    );
  }

  if (linkStatus === "expired") {
    return <ExpiredLinkCard companyName={expiredCompany} />;
  }

  return (
    <main className="login-container">
      <section className="brand-panel" aria-label="Identidad LOGÍSTICA A&C">
        <div className="brand-content">
          <div className="logo-container">
            <svg className="logo-box" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M50 15L15 32.5V67.5L50 85L85 67.5V32.5L50 15Z" stroke="#FFFFFF" strokeWidth="5" strokeLinejoin="round"/>
              <path d="M15 32.5L50 50L85 32.5" stroke="#FFFFFF" strokeWidth="4" strokeLinejoin="round"/>
              <path d="M50 50V85" stroke="#FFFFFF" strokeWidth="4" strokeLinejoin="round"/>
              <path d="M35 68L45 42H50L53 52" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M38 58H48" stroke="#FFFFFF" strokeWidth="4"/>
              <path d="M68 45C63 42 55 45 55 53C55 61 63 64 68 61" stroke="#F7931E" strokeWidth="6" strokeLinecap="round"/>
            </svg>
            <div className="logo-text">
              <span className="logo-title">LOGISTICA</span>
              <span className="logo-sub">A&amp;C <span className="logo-tagline">CONECTANDO CAMINOS</span></span>
            </div>
          </div>
          <div className="headline-container">
            <h1>CONEXIÓN EXACTA,<br />ENTREGA PERFECTA.</h1>
            <p className="subtitle">Una operación clara para cada empresa y cada entrega.</p>
          </div>
          <div className="network-map" role="img" aria-label="Mapa de la red logística LOGÍSTICA A&C">
            <svg viewBox="0 0 640 340" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="lc-route" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0" stopColor="#F7931E" />
                  <stop offset="1" stopColor="#FFC46B" />
                </linearGradient>
                <radialGradient id="lc-hub-glow">
                  <stop offset="0" stopColor="#F7931E" stopOpacity="0.42" />
                  <stop offset="1" stopColor="#F7931E" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="lc-node-glow">
                  <stop offset="0" stopColor="#29B9D7" stopOpacity="0.5" />
                  <stop offset="1" stopColor="#29B9D7" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="lc-node-glow-orange">
                  <stop offset="0" stopColor="#F7931E" stopOpacity="0.55" />
                  <stop offset="1" stopColor="#F7931E" stopOpacity="0" />
                </radialGradient>
                <filter id="lc-glow" x="-60%" y="-60%" width="220%" height="220%">
                  <feGaussianBlur stdDeviation="2.5" result="b" />
                  <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
                </filter>
              </defs>

              {/* Manzanas de la ciudad */}
              <g fill="#FFFFFF" fillOpacity="0.025" stroke="#FFFFFF" strokeOpacity="0.055" strokeWidth="1">
                {Array.from({ length: 6 }).map((_, row) =>
                  Array.from({ length: 8 }).map((_, col) => (
                    <rect key={`${row}-${col}`} x={26 + col * 74} y={20 + row * 52} width="56" height="34" rx="6" />
                  ))
                )}
              </g>

              {/* Avenidas */}
              <g stroke="#FFFFFF" strokeOpacity="0.055" strokeWidth="6" strokeLinecap="round" fill="none">
                <path d="M0 76 C120 70 240 82 360 76 C480 70 560 78 640 74" />
                <path d="M0 140 C120 134 240 146 360 140 C480 134 560 142 640 138" />
                <path d="M0 268 C120 262 240 274 360 268 C480 262 560 270 640 266" />
                <path d="M160 0 C165 110 155 230 160 340" />
                <path d="M384 0 C389 110 379 230 384 340" />
                <path d="M558 0 C563 110 553 230 558 340" />
              </g>

              {/* Rutas (líneas con brillo y trazo animado) */}
              <g fill="none" strokeLinecap="round" filter="url(#lc-glow)">
                <path className="lc-route-dash" d="M122 128 C190 72 270 64 356 82" stroke="url(#lc-route)" strokeWidth="3" strokeDasharray="9 10" />
                <path className="lc-route-dash" d="M122 128 C220 180 300 170 392 150 C450 138 500 130 548 110" stroke="url(#lc-route)" strokeWidth="3" strokeDasharray="9 10" />
                <path className="lc-route-dash lc-route-cyan" d="M122 128 C200 210 290 262 392 252" stroke="#29B9D7" strokeWidth="2.6" strokeDasharray="8 10" />
                <path className="lc-route-dash lc-route-cyan" d="M122 128 C140 190 160 240 180 286" stroke="#29B9D7" strokeWidth="2.6" strokeDasharray="8 10" />
              </g>

              {/* Hub (bodega) */}
              <circle cx="108" cy="132" r="62" fill="url(#lc-hub-glow)" />
              <g transform="translate(80, 104)">
                <rect x="0" y="16" width="56" height="36" rx="4" fill="#1B2A46" stroke="#F7931E" strokeWidth="1.6" />
                <path d="M-5 18 L28 1 L61 18" stroke="#F7931E" strokeWidth="2.6" strokeLinejoin="round" fill="none" />
                <rect x="20" y="32" width="16" height="20" rx="2" fill="#F7931E" />
                <rect x="6" y="24" width="8" height="7" rx="1.5" fill="#29B9D7" fillOpacity="0.85" />
                <rect x="42" y="24" width="8" height="7" rx="1.5" fill="#29B9D7" fillOpacity="0.85" />
                <rect x="22" y="6" width="12" height="8" rx="1.5" fill="#EAF7FA" fillOpacity="0.9" />
              </g>

              {/* Nodos de distribución */}
              <g transform="translate(360, 82)">
                <circle r="14" fill="url(#lc-node-glow-orange)" className="lc-node-pulse" />
                <circle r="4.5" fill="#F7931E" />
                <circle r="2" fill="#EAF7FA" />
              </g>
              <g transform="translate(548, 110)">
                <circle r="14" fill="url(#lc-node-glow-orange)" className="lc-node-pulse" />
                <circle r="4.5" fill="#F7931E" />
                <circle r="2" fill="#EAF7FA" />
              </g>
              <g transform="translate(392, 252)">
                <circle r="14" fill="url(#lc-node-glow)" className="lc-node-pulse" />
                <circle r="4.5" fill="#29B9D7" />
                <circle r="2" fill="#EAF7FA" />
              </g>
              <g transform="translate(180, 286)">
                <circle r="12" fill="url(#lc-node-glow)" className="lc-node-pulse" />
                <circle r="4" fill="#29B9D7" />
                <circle r="1.8" fill="#EAF7FA" />
              </g>

              {/* Camión de carga */}
              <g transform="translate(196, 38)">
                <ellipse cx="42" cy="38" rx="42" ry="4.5" fill="#000000" opacity="0.28" />
                <rect x="0" y="8" width="50" height="24" rx="3" fill="#EAF7FA" />
                <rect x="0" y="8" width="50" height="8" rx="3" fill="#F7931E" />
                <text x="9" y="26" fontSize="9" fontWeight="800" fill="#131B2D" fontFamily="Inter, sans-serif">A&amp;C</text>
                <path d="M54 14 H68 L78 24 V32 H54 Z" fill="#F7931E" />
                <rect x="58" y="17" width="10" height="7" rx="1.5" fill="#131B2D" opacity="0.85" />
                <circle cx="12" cy="34" r="6" fill="#131B2D" stroke="#EAF7FA" strokeWidth="2" />
                <circle cx="40" cy="34" r="6" fill="#131B2D" stroke="#EAF7FA" strokeWidth="2" />
                <circle cx="68" cy="34" r="6" fill="#131B2D" stroke="#EAF7FA" strokeWidth="2" />
              </g>

              {/* Moto de entrega */}
              <g transform="translate(272, 146)">
                <ellipse cx="22" cy="30" rx="22" ry="4" fill="#000000" opacity="0.28" />
                <circle cx="8" cy="24" r="7.5" fill="none" stroke="#EAF7FA" strokeWidth="2.5" />
                <circle cx="36" cy="24" r="7.5" fill="none" stroke="#EAF7FA" strokeWidth="2.5" />
                <path d="M8 24 L16 12 H30 L36 24 M16 12 L24 24" stroke="#F7931E" strokeWidth="2.5" fill="none" strokeLinecap="round" />
                <path d="M30 12 L38 6" stroke="#EAF7FA" strokeWidth="2.2" strokeLinecap="round" />
                <rect x="13" y="7" width="11" height="4.5" rx="2" fill="#29B9D7" />
                <rect x="2" y="2" width="12" height="11" rx="2" fill="#F7931E" />
                <rect x="4.5" y="4.5" width="7" height="2" rx="1" fill="#FFFFFF" fillOpacity="0.65" />
              </g>

              {/* Etiquetas */}
              <text x="78" y="98" fontSize="9.5" fontWeight="700" fill="#EAF7FA" fillOpacity="0.9" fontFamily="Inter, sans-serif">Bodega Central</text>
              <text x="372" y="68" fontSize="9" fontWeight="600" fill="#FFC46B" fontFamily="Inter, sans-serif">Ruta 1</text>
              <text x="404" y="270" fontSize="9" fontWeight="600" fill="#7FD8EA" fontFamily="Inter, sans-serif">Entrega</text>
            </svg>
          </div>
          <div className="features-footer">
            <span>• Monitoreo en Tiempo Real</span>
            <span>• Control de Flota</span>
            <span>• Gestión de Entregas</span>
          </div>
        </div>
      </section>

      <section className="form-panel">
        <div className="form-card">
          <div className="mobile-logo">
            <svg className="logo-box" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M50 15L15 32.5V67.5L50 85L85 67.5V32.5L50 15Z" stroke="#131B2D" strokeWidth="6" strokeLinejoin="round"/>
              <path d="M68 45C63 42 55 45 55 53C55 61 63 64 68 61" stroke="#F7931E" strokeWidth="7" strokeLinecap="round"/>
            </svg>
            <div className="logo-text">
              <span className="logo-title" style={{ color: "#131B2D" }}>LOGISTICA</span>
              <span className="logo-sub">A&amp;C</span>
            </div>
          </div>

        {acceptedCompany ? (
          <>
            <span className="status-dot" />
            <p className="eyebrow">INVITACIÓN ACEPTADA</p>
            <h2>¡Bienvenido!</h2>
            <p className="muted">Gracias por aceptar la invitación de {acceptedCompany}, ya puedes ingresar a la app móvil.</p>
          </>
        ) : resetPassword ? (
          <>
            <p className="eyebrow">NUEVA CONTRASEÑA</p>
            <h2>Establece tu contraseña</h2>
            <p className="muted">Escribe y confirma tu nueva contraseña para completar la recuperación.</p>
            <form onSubmit={completeReset}>
              <div className="input-group">
                <label htmlFor="reset-password">Nueva contraseña</label>
                <input id="reset-password" type="password" autoComplete="new-password" required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} />
              </div>
              <div className="input-group">
                <label htmlFor="reset-password-confirm">Repite la contraseña</label>
                <input id="reset-password-confirm" type="password" autoComplete="new-password" required minLength={6} value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} />
              </div>
              <button className="btn-primary" type="submit" disabled={busy}>{busy ? "Guardando…" : "Guardar nueva contraseña"}</button>
            </form>
            {message && <p className="message" role="status">{message}</p>}
          </>
        ) : invitationSetup ? (
          <>
            <p className="eyebrow">ACTIVACIÓN DE CUENTA</p>
            <h2>Completa tu perfil</h2>
            <p className="muted">El correo fue verificado. Escribe tu nombre real y crea una contraseña para completar la invitación.</p>
            <form onSubmit={completeInvitation}>
              <div className="input-group">
                <label htmlFor="invite-name">Nombre completo</label>
                <input id="invite-name" type="text" autoComplete="name" required minLength={2} maxLength={100} value={invitedDisplayName} onChange={(event) => setInvitedDisplayName(event.target.value)} />
              </div>
              <div className="input-group">
                <label htmlFor="invite-phone">Teléfono de contacto</label>
                <input id="invite-phone" type="tel" autoComplete="tel" required inputMode="tel" minLength={7} maxLength={20} value={invitedPhone} onChange={(event) => setInvitedPhone(event.target.value)} />
              </div>
              <div className="input-group">
                <label htmlFor="invite-password">Nueva contraseña</label>
                <input id="invite-password" type="password" autoComplete="new-password" required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} />
              </div>
              <div className="input-group">
                <label htmlFor="invite-password-confirm">Repite la contraseña</label>
                <input id="invite-password-confirm" type="password" autoComplete="new-password" required minLength={6} value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} />
              </div>
              <button className="btn-primary" type="submit" disabled={busy}>{busy ? "Guardando perfil y activando…" : "Guardar nombre, contraseña y aceptar"}</button>
            </form>
            {message && <p className="message" role="alert">{message}</p>}
          </>
        ) : profile ? (
          <>
            <span className="status-dot" />
            <p className="eyebrow">SESIÓN EMPRESARIAL</p>
            <h2>Hola, {profile.name}</h2>
            <p className="muted">Acceso verificado para el rol {profile.role === "owner" ? "propietario" : "administrador"}.</p>
            <p className="notice">La conexión de autenticación está lista. Los módulos de gestión se incorporarán en los siguientes bloques.</p>
            <button className="btn-secondary" onClick={signOut}>Cerrar sesión</button>
          </>
        ) : (
          <>
            {showResend ? (
              <>
                <p className="eyebrow">REENVÍO DE INVITACIÓN</p>
                <h2>Reenviar invitación</h2>
                <p className="muted">Si el enlace de tu invitación venció o ya se usó, escribe tu correo y te reenviamos un enlace nuevo.</p>
                <form onSubmit={requestResend}>
                  <div className="input-group">
                    <label htmlFor="resend-email">Correo de tu invitación</label>
                    <input id="resend-email" type="email" autoComplete="email" required value={resendEmail} onChange={(event) => setResendEmail(event.target.value)} />
                  </div>
                  <button className="btn-primary" type="submit" disabled={resendBusy}>{resendBusy ? "Reenviando…" : "Reenviar invitación"}</button>
                  <button type="button" className="btn-secondary" onClick={() => { setShowResend(false); setResendMsg(""); }}>Volver a iniciar sesión</button>
                </form>
                {resendMsg && <p className="message" role="status">{resendMsg}</p>}
              </>
            ) : (
              <>
                <div className="badge-portal">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                  PORTAL EMPRESARIAL
                </div>
                <h2>Iniciar sesión</h2>
                <p className="form-desc">Ingresa con la cuenta empresarial creada por LOGISTICA A&amp;C</p>
                <form onSubmit={signIn}>
                  <div className="input-group">
                    <label htmlFor="email">Correo electrónico</label>
                    <div className="input-wrapper">
                      <span className="input-icon">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                      </span>
                      <input id="email" type="email" placeholder="usuario@empresa.com" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
                    </div>
                  </div>
                  <div className="input-group">
                    <div className="label-row">
                      <label htmlFor="password">Contraseña</label>
                      <Link href="/recuperar" className="forgot-link">¿Olvidaste tu contraseña?</Link>
                    </div>
                    <div className="input-wrapper">
                      <span className="input-icon">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                      </span>
                      <input id="password" type={showPassword ? "text" : "password"} placeholder="••••••••••••" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
                      <button type="button" className="toggle-password" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}>
                        {showPassword ? (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="remember-me">
                    <label className="checkbox-container">
                      <input type="checkbox" name="remember" />
                      Mantener sesión iniciada
                    </label>
                  </div>
                  <button type="submit" className="btn-primary" disabled={busy}>
                    {busy ? "Verificando…" : "Entrar a la plataforma"}
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                  </button>
                </form>
                <button type="button" className="link-button" onClick={() => setShowResend(true)}>¿No llegó tu invitación? Solicita reenvío</button>
                {message && <p className="message" role="status">{message}</p>}
                {!supabase && <p className="setup-note">Para conectar este formulario a Supabase, configura la URL y la clave pública del proyecto. No se guardan claves dentro del código.</p>}
                <div className="form-footer">
                  <a href="mailto:logisticaac@gmail.com" className="support-link">¿Problemas para ingresar? Contactar soporte</a>
                  <p className="copyright">LOGISTICA A&amp;C © Todos los derechos reservados • Conectando Caminos</p>
                </div>
              </>
            )}
          </>
        )}
        </div>
      </section>
    </main>
  );
}
