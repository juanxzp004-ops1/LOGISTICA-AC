import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import ReportsWorkspace from "./workspace";

export default async function ReportsPage() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/");

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name,account_type,is_active")
    .eq("id", user.id)
    .maybeSingle();
  const { data: membership } = await supabase
    .from("company_memberships")
    .select("role,company_id")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .maybeSingle();
  if (!profile?.is_active || profile.account_type !== "business" || !membership || !["owner", "admin"].includes(membership.role)) redirect("/");

  const { data: company } = await supabase
    .from("companies")
    .select("name")
    .eq("id", membership.company_id)
    .eq("status", "active")
    .maybeSingle();
  if (!company) redirect("/");

  return <ReportsWorkspace companyId={membership.company_id} companyName={company.name} />;
}
