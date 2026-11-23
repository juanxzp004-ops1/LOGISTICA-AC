import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LOGÍSTICA A&C | Plataforma empresarial",
  description: "Gestión logística empresarial de LOGÍSTICA A&C.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
