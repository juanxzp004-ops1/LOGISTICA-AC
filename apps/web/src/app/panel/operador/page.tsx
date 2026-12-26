import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import OperatorWorkspace from "./workspace";

export type OperatorRow = {
  user_id: string;
  email: string;
  display_name: string;
  role: string;
  created_at: string;
};

export default async function OperadorPage() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/");

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const admin = getSupabaseAdminClient();
  const { data: operator } = await admin.from("platform_operators").select("role").eq("user_id", user.id).maybeSingle();
  if (!operator) redirect("/panel");

  const isSuperadmin = operator.role === "superadmin";
  let operators: OperatorRow[] = [];
  if (isSuperadmin) {
    const { data } = await admin.rpc("list_platform_operators");
    operators = (Array.isArray(data) ? data : []) as OperatorRow[];
  }

  return <OperatorWorkspace isSuperadmin={isSuperadmin} initialOperators={operators} />;
}
