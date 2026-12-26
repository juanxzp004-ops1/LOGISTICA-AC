import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import ClientesWorkspace from "./workspace";

export type ClientRow = {
  company_id: string;
  name: string;
  legal_name: string | null;
  owner_name: string;
  owner_email: string;
  status: string;
  created_at: string;
};

export default async function ClientesPage() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/");

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const admin = getSupabaseAdminClient();
  const { data: operator } = await admin.from("platform_operators").select("role").eq("user_id", user.id).maybeSingle();
  if (!operator) redirect("/panel");
  const isSuperadmin = operator.role === "superadmin";

  const { data, error } = await admin.rpc("list_companies_with_owners");
  const rows: ClientRow[] = Array.isArray(data) ? data : [];

  return <ClientesWorkspace initialCompanies={rows} loadError={!!error} isSuperadmin={isSuperadmin} />;
}
