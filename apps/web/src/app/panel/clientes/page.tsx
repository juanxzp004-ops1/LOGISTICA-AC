import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import ComingSoon from "../coming-soon";

export default async function ClientesPage() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/");

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: profile } = await supabase.from("profiles").select("account_type,is_active").eq("id", user.id).maybeSingle();
  const { data: membership } = await supabase.from("company_memberships").select("role").eq("user_id", user.id).eq("is_active", true).maybeSingle();
  if (!profile?.is_active || profile.account_type !== "business" || !membership || !["owner", "admin"].includes(membership.role)) redirect("/");

  return <ComingSoon title="Clientes" description="Gestión de la cartera de clientes y su información de contacto." active="clientes" />;
}
