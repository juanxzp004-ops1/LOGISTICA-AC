import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { getCurrentUserCompanyId, getCompanySubscription } from "@/lib/subscriptions";
import FacturacionWorkspace from "./workspace";

export default async function FacturacionPage() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/");

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const companyId = await getCurrentUserCompanyId(user.id);
  if (!companyId) redirect("/panel");

  const admin = getSupabaseAdminClient();
  const { data: operator } = await admin.from("platform_operators").select("role").eq("user_id", user.id).maybeSingle();
  const isSuperadmin = operator?.role === "superadmin";

  const subscription = await getCompanySubscription(companyId);

  return <FacturacionWorkspace companyId={companyId} subscription={subscription} isSuperadmin={isSuperadmin} />;
}
