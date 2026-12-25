import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import OperatorWorkspace from "./workspace";

export default async function OperadorPage() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");
  const admin = getSupabaseAdminClient();
  const { data: operator } = await admin.from("platform_operators").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!operator) redirect("/panel");
  return <OperatorWorkspace />;
}
