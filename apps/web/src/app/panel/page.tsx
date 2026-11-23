import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import SignOutButton from "./sign-out-button";
import Link from "next/link";

export default async function BusinessPanelPage() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/");

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, account_type, is_active")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile?.is_active || profile.account_type !== "business") redirect("/");

  const { data: membership, error: membershipError } = await supabase
    .from("company_memberships")
    .select("role, company_id")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .maybeSingle();
  if (membershipError || !membership || !["owner", "admin"].includes(membership.role)) redirect("/");

  const { data: company } = await supabase
    .from("companies")
    .select("name")
    .eq("id", membership.company_id)
    .eq("status", "active")
    .maybeSingle();
  if (!company) redirect("/");

  return (
    <main className="page-shell">
      <section className="brand-panel" aria-label="Identidad LOGÍSTICA A&C">
        <div className="brand-mark">A&amp;C</div>
        <p className="eyebrow">LOGÍSTICA A&amp;C</p>
        <h1>CONEXIÓN EXACTA,<br />ENTREGA PERFECTA.</h1>
        <p className="brand-copy">Portal de acceso empresarial.</p>
      </section>
      <section className="form-panel">
        <div className="card">
          <span className="status-dot" />
          <p className="eyebrow">SESIÓN EMPRESARIAL</p>
          <h2>Hola, {profile.display_name}</h2>
          <p className="muted">Acceso activo a {company.name} como {membership.role === "owner" ? "propietario" : "administrador"}.</p>
          <p className="notice">La sesión y el acceso a la empresa se verificaron en el servidor.</p>
          <Link className="button panel-link" href="/panel/pedidos">Abrir módulo de pedidos</Link>
          <Link className="button panel-link secondary" href="/panel/gestion">Administrar empresa y equipo</Link>
          <SignOutButton />
        </div>
      </section>
    </main>
  );
}
