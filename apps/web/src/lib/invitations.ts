import { createClient } from "@supabase/supabase-js";
import type { Database } from "@logistica-ac/shared";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://logistica-ac.amplify.app";

/**
 * Envía (o reenvía) el enlace de invitación por correo. Si la cuenta ya existe
 * se usa un enlace de acceso (OTP); si no existe se crea y se invita.
 */
export async function deliverInvitationEmail(email: string): Promise<void> {
  const admin = getSupabaseAdminClient();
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
    const { error } = await publicAuth.auth.signInWithOtp({ email, options: { emailRedirectTo: SITE_URL, shouldCreateUser: false } });
    if (error) throw error;
  } else {
    const { error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: SITE_URL, data: { logistica_invitation_setup: true } });
    if (error) throw error;
  }
}
