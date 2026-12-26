import { redirect } from "next/navigation";
import Link from "next/link";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import SignOutButton from "../sign-out-button";

type ClientRow = {
  company_id: string;
  name: string;
  legal_name: string | null;
  owner_name: string;
  owner_email: string;
  created_at: string;
};

export default async function ClientesPage() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/");

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const admin = getSupabaseAdminClient();
  const { data: operator } = await admin.from("platform_operators").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!operator) redirect("/panel");

  const { data, error } = await admin.rpc("list_active_companies_with_owners");
  const rows: ClientRow[] = Array.isArray(data) ? data : [];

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
          <Link href="/panel/clientes" className="orders-nav-link is-active" aria-current="page">Clientes</Link>
          <Link href="/panel/reportes" className="orders-nav-link">Reportes</Link>
          <Link href="/panel/operador" className="orders-nav-link">Operador</Link>
        </nav>

        <div className="orders-header-right">
          <SignOutButton />
        </div>
      </header>

      <main className="orders-content">
        <div className="orders-title">
          <div>
            <p className="eyebrow">CARTERA DE CLIENTES</p>
            <h1>Clientes</h1>
            <p className="muted">Empresas activas registradas a través del módulo de alta.</p>
          </div>
        </div>

        <section className="operator-card">
          <h2>Empresas activas</h2>
          {error ? (
            <p className="muted">No se pudo cargar la lista de clientes. Inténtalo de nuevo.</p>
          ) : rows.length === 0 ? (
            <p className="muted">Aún no hay empresas activas registradas.</p>
          ) : (
            <div className="clients-table-wrap">
              <table className="clients-table">
                <thead>
                  <tr>
                    <th>Empresa</th>
                    <th>Razón social</th>
                    <th>Propietario</th>
                    <th>Correo</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.company_id}>
                      <td className="clients-name">{row.name}</td>
                      <td className="clients-legal">{row.legal_name ?? "—"}</td>
                      <td className="clients-owner">{row.owner_name}</td>
                      <td><a className="clients-email" href={`mailto:${row.owner_email}`}>{row.owner_email}</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
