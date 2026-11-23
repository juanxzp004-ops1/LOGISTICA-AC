import { createClient } from "@supabase/supabase-js";

/** Cliente privilegiado solo para Route Handlers del servidor. Nunca importar en componentes cliente. */
export function getSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error("Falta configurar el cliente administrativo local de Supabase.");
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
