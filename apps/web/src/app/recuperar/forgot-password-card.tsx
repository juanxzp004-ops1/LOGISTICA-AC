"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import BrandLogo from "@/components/brand-logo";

type Step = 1 | 2 | 3;

const CHECKS = [
  { test: (p: string) => p.length >= 6, label: "Mínimo 6 caracteres" },
  { test: (p: string) => /[A-Z]/.test(p), label: "Al menos una mayúscula" },
  { test: (p: string) => /[a-z]/.test(p), label: "Al menos una minúscula" },
  { test: (p: string) => /\d/.test(p), label: "Al menos un número" },
  { test: (p: string) => /[^A-Za-z0-9]/.test(p), label: "Al menos un símbolo" },
];

export default function ForgotPasswordCard() {
  const [step, setStep] = useState<Step>(1);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState<string[]>(["", "", "", "", "", ""]);
  const [resetToken, setResetToken] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [resendTimer, setResendTimer] = useState(0);
  const [done, setDone] = useState(false);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  async function requestCode() {
    setError("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError("Escribe un correo electrónico válido.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "No se pudo enviar el código.");
        setLoading(false);
        return;
      }
      setResendTimer(30);
      setCode(["", "", "", "", "", ""]);
      setStep(2);
    } catch {
      setError("Error de conexión. Inténtalo de nuevo.");
    }
    setLoading(false);
  }

  async function verifyCode(fullCode?: string) {
    const codeStr = (fullCode ?? code.join("")).trim();
    if (!/^\d{6}$/.test(codeStr)) return;
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-reset-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code: codeStr }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Código incorrecto.");
        setLoading(false);
        return;
      }
      setResetToken(data.resetToken);
      setStep(3);
    } catch {
      setError("Error de conexión. Inténtalo de nuevo.");
    }
    setLoading(false);
  }

  async function resetPassword() {
    setError("");
    if (password.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }
    if (password !== passwordConfirmation) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), resetToken, newPassword: password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "No se pudo restablecer la contraseña.");
        setLoading(false);
        return;
      }
      setDone(true);
    } catch {
      setError("Error de conexión. Inténtalo de nuevo.");
    }
    setLoading(false);
  }

  function handleOtpChange(index: number, value: string) {
    const digit = value.replace(/\D/g, "").slice(-1);
    const next = [...code];
    next[index] = digit;
    setCode(next);
    if (digit && index < 5) inputsRef.current[index + 1]?.focus();
    if (next.every((c) => c !== "")) void verifyCode(next.join(""));
  }

  function handleOtpKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !code[index] && index > 0) {
      e.preventDefault();
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      inputsRef.current[index + 1]?.focus();
    }
  }

  function handleOtpPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    const next = [...code];
    for (let i = 0; i < 6; i++) next[i] = pasted[i] ?? "";
    setCode(next);
    inputsRef.current[Math.min(pasted.length, 6) - 1]?.focus();
    if (pasted.length === 6) void verifyCode(pasted);
  }

  const passedChecks = CHECKS.map((c) => ({ ...c, ok: c.test(password) }));
  const match = password.length > 0 && password === passwordConfirmation;
  const strength = Math.round(((passedChecks.filter((c) => c.ok).length + (match ? 1 : 0)) / (CHECKS.length + 1)) * 100);
  const strengthClass = strength === 0 ? "" : strength <= 40 ? "low" : strength <= 80 ? "mid" : "high";
  const strengthLabel = strength === 0 ? "" : strength <= 40 ? "Débil" : strength <= 80 ? "Media" : "Fuerte";

  const canSubmit = passedChecks.every((c) => c.ok) && match;

  return (
    <div className="rp-card">
      <div className="rp-brand">
        <span className="rp-brand-mark"><BrandLogo className="rp-brand-logo" /></span>
        <span className="rp-brand-name">LOGÍSTICA A&amp;C</span>
      </div>
      <h1 className="rp-title">Recuperar contraseña</h1>
      <p className="rp-subtitle">
        {step === 1 && "Te enviaremos un código de 6 dígitos a tu correo."}
        {step === 2 && "Escribe el código que recibiste."}
        {step === 3 && "Elige una contraseña nueva y segura."}
      </p>

      <div className="rp-progress-track">
        <div className="rp-progress-fill" style={{ width: `${(step / 3) * 100}%` }} />
      </div>
      <p className="rp-step-label">Paso {step} de 3</p>

      {done ? (
        <div className="rp-done">
          <span className="rp-check-big">✓</span>
          <h3 className="rp-done-title">Contraseña restablecida</h3>
          <p className="rp-muted">Ya puedes iniciar sesión con tu nueva contraseña.</p>
          <Link href="/" className="rp-btn">Ir a iniciar sesión</Link>
        </div>
      ) : step === 1 ? (
        <form className="rp-form" onSubmit={(e) => { e.preventDefault(); void requestCode(); }}>
          <label className="rp-label" htmlFor="rp-email">Correo electrónico</label>
          <input id="rp-email" className="rp-input" type="email" autoComplete="email" inputMode="email" placeholder="tucorreo@ejemplo.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="rp-btn" type="submit" disabled={loading}>{loading ? "Enviando…" : "Enviar código"}</button>
          <Link href="/" className="rp-link">Volver a iniciar sesión</Link>
        </form>
      ) : step === 2 ? (
        <form className="rp-form" onSubmit={(e) => { e.preventDefault(); void verifyCode(); }}>
          <p className="rp-hint">Código enviado a <strong>{email}</strong></p>
          <div className="rp-otp">
            {code.map((d, i) => (
              <input
                key={i}
                ref={(el) => { inputsRef.current[i] = el; }}
                className="rp-otp-input"
                type="text"
                inputMode="numeric"
                autoComplete={i === 0 ? "one-time-code" : "off"}
                maxLength={1}
                value={d}
                onChange={(e) => handleOtpChange(i, e.target.value)}
                onKeyDown={(e) => handleOtpKeyDown(i, e)}
                onPaste={handleOtpPaste}
                aria-label={`Dígito ${i + 1}`}
              />
            ))}
          </div>
          <button className="rp-btn" type="submit" disabled={loading || code.some((c) => c === "")}>{loading ? "Verificando…" : "Verificar código"}</button>
          <p className="rp-timer">
            {resendTimer > 0 ? (
              <>Reenviar código en {resendTimer}s</>
            ) : (
              <button type="button" className="rp-link-btn" onClick={() => void requestCode()} disabled={loading}>Reenviar código</button>
            )}
          </p>
          <button type="button" className="rp-link" onClick={() => setStep(1)}>Volver</button>
        </form>
      ) : (
        <form className="rp-form" onSubmit={(e) => { e.preventDefault(); void resetPassword(); }}>
          <label className="rp-label" htmlFor="rp-password">Nueva contraseña</label>
          <div className="rp-password-wrap">
            <input id="rp-password" className="rp-input" type={showPassword ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="rp-eye" onClick={() => setShowPassword((s) => !s)} aria-label="Mostrar u ocultar contraseña">{showPassword ? "Ocultar" : "Mostrar"}</button>
          </div>
          <div className="rp-strength-track">
            <div className={`rp-strength-fill rp-strength-${strengthClass}`} style={{ width: `${strength}%` }} />
          </div>
          <p className="rp-strength-label">{strengthLabel && <>Fortaleza: <strong>{strengthLabel}</strong></>}</p>

          <label className="rp-label" htmlFor="rp-password-confirm">Confirmar contraseña</label>
          <input id="rp-password-confirm" className="rp-input" type={showPassword ? "text" : "password"} autoComplete="new-password" value={passwordConfirmation} onChange={(e) => setPasswordConfirmation(e.target.value)} />

          <ul className="rp-check-list">
            {passedChecks.map((c) => (
              <li key={c.label} className={c.ok ? "rp-check ok" : "rp-check"}>{c.ok ? "✓" : "○"} {c.label}</li>
            ))}
            <li className={match ? "rp-check ok" : "rp-check"}>{match ? "✓" : "○"} Las contraseñas coinciden</li>
          </ul>

          <button className="rp-btn" type="submit" disabled={loading || !canSubmit}>{loading ? "Guardando…" : "Restablecer contraseña"}</button>
          <button type="button" className="rp-link" onClick={() => setStep(2)}>Volver</button>
        </form>
      )}

      {error && <p className="rp-error" role="alert">{error}</p>}
    </div>
  );
}
