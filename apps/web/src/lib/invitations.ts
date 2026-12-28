import { createClient } from "@supabase/supabase-js";
import type { Database } from "@logistica-ac/shared";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://logistica-ac.amplify.app";

// Nombre de la empresa que invitó a un correo (para mostrarlo en la pantalla de
// enlace vencido aunque el enlace ya no sea válido).
async function companyNameForInvitation(email: string): Promise<string> {
  const admin = getSupabaseAdminClient();
  const { data: invitation } = await admin
    .from("company_invitations")
    .select("company_id")
    .eq("email", email.toLowerCase())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!invitation?.company_id) return "";
  const { data: company } = await admin.from("companies").select("name").eq("id", invitation.company_id).maybeSingle();
  return company?.name ?? "";
}

/**
 * Envía (o reenvía) el enlace de invitación por correo. Si la cuenta ya existe
 * se usa un enlace de acceso (OTP); si no existe se crea y se invita.
 * Incluye `?empresa=<nombre>` en la redirección para poder mostrarlo incluso
 * cuando el enlace venció o ya se utilizó.
 */
export async function deliverInvitationEmail(email: string): Promise<void> {
  const admin = getSupabaseAdminClient();
  const companyName = await companyNameForInvitation(email);
  const redirectTo = companyName ? `${SITE_URL}?empresa=${encodeURIComponent(companyName)}` : SITE_URL;

  let existing = false;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    if (data.users.some((user) => user.email?.toLowerCase() === email.toLowerCase())) { existing = true; break; }
    if (data.users.length < 1000) break;
  }
  if (existing) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const publicAuth = createClient<Database>(url, anon, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
    const { error } = await publicAuth.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: false } });
    if (error) throw error;
  } else {
    const { error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo, data: { logistica_invitation_setup: true } });
    if (error) throw error;
  }
}
