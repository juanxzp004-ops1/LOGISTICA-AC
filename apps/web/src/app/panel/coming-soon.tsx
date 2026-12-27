import Link from "next/link";
import SignOutButton from "./sign-out-button";
import Sidebar from "./components/sidebar";

/**
 * Página de módulos aún no implementados (Clientes, Reportes).
 * Conserva la misma cabecera y navegación del resto del panel para que el
 * usuario siempre tenga acceso a Dashboard, Pedidos y Equipo & Gestión.
 */
export default function ComingSoon({
  title,
  description,
  active,
}: {
  title: string;
  description: string;
  active: "clientes" | "reportes";
}) {
  return (
    <div className="orders-shell">
      <Sidebar />

      <main className="orders-content">
        <div className="coming-soon-card">
          <h1>{title}</h1>
          <p>{description}</p>
          <p>Este módulo está en construcción y estará disponible próximamente.</p>
          <Link href="/panel" className="coming-soon-link">Volver al Dashboard</Link>
        </div>
      </main>
    </div>
  );
}
