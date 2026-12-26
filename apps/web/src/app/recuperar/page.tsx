import type { Metadata } from "next";
import ForgotPasswordCard from "./forgot-password-card";

export const metadata: Metadata = {
  title: "Recuperar contraseña · LOGÍSTICA A&C",
  description: "Restablece tu contraseña de forma segura con un código de verificación.",
};

export default function RecuperarPage() {
  return (
    <main className="rp-shell">
      <ForgotPasswordCard />
    </main>
  );
}
