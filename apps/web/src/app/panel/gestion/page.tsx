import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import ManagementWorkspace from "./workspace";
import "./gestion.css";

export default async function CompanyManagementPage() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");
  const { data: membership, error } = await supabase.from("company_memberships").select("role,company_id,is_active").eq("user_id", user.id).eq("is_active", true).maybeSingle();
  if (error || !membership || !["owner", "admin"].includes(membership.role)) redirect("/");
  const { data: company } = await supabase.from("companies").select("id").eq("id", membership.company_id).eq("status", "active").maybeSingle();
  if (!company) redirect("/");
  return <ManagementWorkspace />;
}
