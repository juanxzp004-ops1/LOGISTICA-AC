import type { ReactNode } from "react";
import "./dashboard.css";

// Estilos compartidos del panel (sidebar, popovers de notificaciones/perfil,
// etc.) para todas las rutas de /panel, no solo el Dashboard.
export default function PanelLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
