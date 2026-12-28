"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getAccountExperience, type AccountType, type CompanyRole } from "@logistica-ac/shared";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import ExpiredLinkCard from "@/components/expired-link-card";

type SignedInProfile = {
  name: string;
  accountType: AccountType;
  role?: CompanyRole;
};

export default function HomePage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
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
    const { error: profileError } = await supabase.from("profiles").update({ display_name: invitedDisplayName.trim(), phone }).eq("id", user.id);
    if (profileError) { setMessage(`No se pudo guardar el nombre en tu perfil: ${profileError.message}. La invitación aún no se ha aceptado; vuelve a intentarlo.`); setBusy(false); return; }
    const { data: membershipId, error: acceptError } = await (supabase as any).rpc("accept_my_company_invitation");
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
    <main className="page-shell">
      <section className="brand-panel" aria-label="Identidad LOGÍSTICA A&C">
        <div className="brand-mark">A&amp;C</div>
        <p className="eyebrow">LOGÍSTICA A&amp;C</p>
        <h1>CONEXIÓN EXACTA,<br />ENTREGA PERFECTA.</h1>
        <p className="brand-copy">Una operación clara para cada empresa y cada entrega.</p>
      </section>

      <section className="form-panel">
        {acceptedCompany ? (
          <div className="card">
            <span className="status-dot" />
            <p className="eyebrow">INVITACIÓN ACEPTADA</p>
            <h2>¡Bienvenido!</h2>
            <p className="muted">Gracias por aceptar la invitación de {acceptedCompany}, ya puedes ingresar a la app móvil.</p>
          </div>
        ) : resetPassword ? (
          <div className="card">
            <p className="eyebrow">NUEVA CONTRASEÑA</p>
            <h2>Establece tu contraseña</h2>
            <p className="muted">Escribe y confirma tu nueva contraseña para completar la recuperación.</p>
            <form onSubmit={completeReset} className="login-form">
              <label htmlFor="reset-password">Nueva contraseña</label>
              <input id="reset-password" type="password" autoComplete="new-password" required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} />
              <label htmlFor="reset-password-confirm">Repite la contraseña</label>
              <input id="reset-password-confirm" type="password" autoComplete="new-password" required minLength={6} value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} />
              <button className="button" type="submit" disabled={busy}>{busy ? "Guardando…" : "Guardar nueva contraseña"}</button>
            </form>
            {message && <p className="message" role="status">{message}</p>}
          </div>
        ) : invitationSetup ? (
          <div className="card">
            <p className="eyebrow">ACTIVACIÓN DE CUENTA</p>
            <h2>Completa tu perfil</h2>
            <p className="muted">El correo fue verificado. Escribe tu nombre real y crea una contraseña para completar la invitación.</p>
            <form onSubmit={completeInvitation} className="login-form">
              <label htmlFor="invite-name">Nombre completo</label>
              <input id="invite-name" type="text" autoComplete="name" required minLength={2} maxLength={100} value={invitedDisplayName} onChange={(event) => setInvitedDisplayName(event.target.value)} />
              <label htmlFor="invite-phone">Teléfono de contacto</label>
              <input id="invite-phone" type="tel" autoComplete="tel" required inputMode="tel" minLength={7} maxLength={20} value={invitedPhone} onChange={(event) => setInvitedPhone(event.target.value)} />
              <label htmlFor="invite-password">Nueva contraseña</label>
              <input id="invite-password" type="password" autoComplete="new-password" required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} />
              <label htmlFor="invite-password-confirm">Repite la contraseña</label>
              <input id="invite-password-confirm" type="password" autoComplete="new-password" required minLength={6} value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} />
              <button className="button" type="submit" disabled={busy}>{busy ? "Guardando perfil y activando…" : "Guardar nombre, contraseña y aceptar"}</button>
            </form>
            {message && <p className="message" role="alert">{message}</p>}
          </div>
        ) : profile ? (
          <div className="card">
            <span className="status-dot" />
            <p className="eyebrow">SESIÓN EMPRESARIAL</p>
            <h2>Hola, {profile.name}</h2>
            <p className="muted">Acceso verificado para el rol {profile.role === "owner" ? "propietario" : "administrador"}.</p>
            <p className="notice">La conexión de autenticación está lista. Los módulos de gestión se incorporarán en los siguientes bloques.</p>
            <button className="button secondary" onClick={signOut}>Cerrar sesión</button>
          </div>
        ) : (
          <div className="card">
            {showResend ? (
              <>
                <p className="eyebrow">REENVÍO DE INVITACIÓN</p>
                <h2>Reenviar invitación</h2>
                <p className="muted">Si el enlace de tu invitación venció o ya se usó, escribe tu correo y te reenviamos un enlace nuevo.</p>
                <form onSubmit={requestResend} className="login-form">
                  <label htmlFor="resend-email">Correo de tu invitación</label>
                  <input id="resend-email" type="email" autoComplete="email" required value={resendEmail} onChange={(event) => setResendEmail(event.target.value)} />
                  <button className="button" type="submit" disabled={resendBusy}>{resendBusy ? "Reenviando…" : "Reenviar invitación"}</button>
                  <button type="button" className="button secondary" onClick={() => { setShowResend(false); setResendMsg(""); }}>Volver a iniciar sesión</button>
                </form>
                {resendMsg && <p className="message" role="status">{resendMsg}</p>}
              </>
            ) : (
              <>
                <p className="eyebrow">PORTAL EMPRESARIAL</p>
                <h2>Iniciar sesión</h2>
                <p className="muted">Ingresa con la cuenta empresarial creada por LOGÍSTICA A&amp;C.</p>
                <form onSubmit={signIn} className="login-form">
                  <label htmlFor="email">Correo electrónico</label>
                  <input id="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
                  <label htmlFor="password">Contraseña</label>
                  <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
                  <button className="button" type="submit" disabled={busy}>{busy ? "Verificando…" : "Entrar a la plataforma"}</button>
                </form>
                <Link href="/recuperar" className="forgot-link">¿Olvidaste tu contraseña?</Link>
                <button type="button" className="forgot-link" onClick={() => setShowResend(true)}>¿No llegó tu invitación? Solicita reenvío</button>
                {message && <p className="message" role="status">{message}</p>}
                {!supabase && <p className="setup-note">Para conectar este formulario a Supabase, configura la URL y la clave pública del proyecto. No se guardan claves dentro del código.</p>}
              </>
            )}
          </div>
        )}
        <p className="footer-note">Acceso protegido por Supabase Auth y las políticas RLS de la base de datos.</p>
      </section>
    </main>
  );
}
