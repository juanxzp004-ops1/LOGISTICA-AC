import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getCompanySubscription } from "@/lib/subscriptions";
import DashboardWorkspace from "./workspace";
import "leaflet/dist/leaflet.css";
import "./dashboard.css";

/**
 * /panel — Dashboard de Despacho y Rutas.
 * La sesión, el perfil empresarial, la membresía y la empresa activa se validan
 * en el servidor antes de entregar el workspace (misma guarda que Pedidos).
 */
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
  const actorRole: "owner" | "admin" = membership.role === "owner" ? "owner" : "admin";

  const { data: company } = await supabase
    .from("companies")
    .select("name")
    .eq("id", membership.company_id)
    .eq("status", "active")
    .maybeSingle();
  if (!company) redirect("/");

  let showUpgradeBanner = false;
  try {
    const subscription = await getCompanySubscription(membership.company_id);
    showUpgradeBanner = !subscription || subscription.plan_code === "free";
  } catch { /* el aviso es best-effort */ }

  return (
    <DashboardWorkspace
      companyId={membership.company_id}
      companyName={company.name}
      actorName={profile.display_name}
      actorEmail={user.email ?? ""}
      actorRole={actorRole}
      showUpgradeBanner={showUpgradeBanner}
    />
  );
}
