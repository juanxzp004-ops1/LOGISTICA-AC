import Link from "next/link";
import SignOutButton from "./sign-out-button";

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
      <header className="orders-header">
        <Link href="/panel" className="orders-brand">
          <span className="orders-mark">A&amp;C</span>
          <span>
            <b>LOGÍSTICA A&amp;C</b>
            <small>CONEXIÓN EXACTA, ENTREGA PERFECTA.</small>
          </span>
        </Link>

        <nav className="orders-nav" aria-label="Navegación principal">
          <Link href="/panel" className="orders-nav-link">Dashboard</Link>
          <Link href="/panel/pedidos" className="orders-nav-link">Pedidos</Link>
          <Link href="/panel/gestion" className="orders-nav-link">Equipo &amp; Gestión</Link>
          <Link href="/panel/clientes" className={`orders-nav-link${active === "clientes" ? " is-active" : ""}`} aria-current={active === "clientes" ? "page" : undefined}>Clientes</Link>
          <Link href="/panel/reportes" className={`orders-nav-link${active === "reportes" ? " is-active" : ""}`} aria-current={active === "reportes" ? "page" : undefined}>Reportes</Link>
          <Link href="/panel/operador" className="orders-nav-link">Operador</Link>
        </nav>

        <div className="orders-header-right">
          <SignOutButton />
        </div>
      </header>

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
