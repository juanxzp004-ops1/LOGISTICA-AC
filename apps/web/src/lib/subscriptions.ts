import { getSupabaseAdminClient } from "./supabase-admin";

export type SubscriptionRow = {
  company_id: string;
  plan_code: string;
  status: string;
  current_period_start: string | null;
  current_period_end: string | null;
  live_tracking: boolean;
  plus_notifications: boolean;
  recipient_tracking_link: boolean;
  source: string;
};

export async function getCompanySubscription(companyId: string): Promise<SubscriptionRow | null> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("company_subscriptions")
    .select("*")
    .eq("company_id", companyId)
    .maybeSingle();
  if (error) throw error;
  return data as SubscriptionRow | null;
}

export async function companyHasFeature(companyId: string, feature: string): Promise<boolean> {
  const admin = getSupabaseAdminClient();
  const { data } = await admin.rpc("has_company_feature", { p_company_id: companyId, p_feature: feature });
  return data === true;
}

// Resuelve el id de empresa del usuario autenticado a partir de su membresía activa.
export async function getCurrentUserCompanyId(userId: string): Promise<string | null> {
  const admin = getSupabaseAdminClient();
  const { data } = await admin
    .from("company_memberships")
    .select("company_id")
    .eq("user_id", userId)
    .eq("is_active", true)
    .maybeSingle();
  return (data?.company_id as string | undefined) ?? null;
}
