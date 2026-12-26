import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@logistica-ac/shared";

let browserClient: ReturnType<typeof createBrowserClient<Database>> | undefined;

export function getSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !publishableKey) return null;

  browserClient ??= createBrowserClient<Database>(url, publishableKey, { auth: { flowType: "implicit", detectSessionInUrl: false } });
  return browserClient;
}
