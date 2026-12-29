"use client";

import type { TransitionPhase } from "@/hooks/use-auth-transition";
import LoginMap3D from "./login-map-3d";
import "./login-transition.css";

export default function LoginTransitionOverlay({
  phase,
  onSkip,
}: {
  phase: TransitionPhase;
  onSkip: () => void;
}) {
  return (
    <div
      className={`auth-transition auth-transition--${phase}`}
      role="dialog"
      aria-modal="true"
      aria-label="Preparando tu panel de LOGÍSTICA A&C"
    >
      {/* Mapa isométrico con camiones en movimiento */}
      <div className="auth-transition__map">
        <LoginMap3D transition />
      </div>

      {/* Logotipo final */}
      <div className="auth-transition__logo" aria-hidden={phase === "map"}>
        <svg className="auth-transition__mark" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M50 15L15 32.5V67.5L50 85L85 67.5V32.5L50 15Z" stroke="#FFFFFF" strokeWidth="5" strokeLinejoin="round" />
          <path d="M15 32.5L50 50L85 32.5" stroke="#FFFFFF" strokeWidth="4" strokeLinejoin="round" />
          <path d="M50 50V85" stroke="#FFFFFF" strokeWidth="4" strokeLinejoin="round" />
          <path d="M35 68L45 42H50L53 52" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M38 58H48" stroke="#FFFFFF" strokeWidth="4" />
          <path d="M68 45C63 42 55 45 55 53C55 61 63 64 68 61" stroke="#F7931E" strokeWidth="6" strokeLinecap="round" />
        </svg>
        <p className="auth-transition__title">LOGÍSTICA A&amp;C</p>
        <p className="auth-transition__tagline">CONECTANDO CAMINOS</p>
      </div>

      {/* Botón discreto para saltar */}
      {phase !== "close" && (
        <button type="button" className="auth-transition__skip" onClick={onSkip}>
          Continuar
        </button>
      )}
    </div>
  );
}
