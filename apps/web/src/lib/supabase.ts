import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@logistica-ac/shared";

let browserClient: SupabaseClient<Database> | undefined;

// El magic link (signInWithOtp) usa el flujo IMPLÍCITO (#access_token en el hash).
// @supabase/ssr fuerza flowType "pkce", lo cual no procesa ese hash, así que aquí
// usamos createClient con flowType "implicit" y un storage de cookies compatible
// con el formato de @supabase/ssr (base64url) para que el servidor siga leyéndolo.
function toBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

const COOKIE_PREFIX = "base64-";

const cookieStorage = {
  getItem(key: string): string | null {
    if (typeof document === "undefined") return null;
    const match = document.cookie.match(new RegExp(`(?:^|; )${key}=([^;]*)`));
    if (!match) return null;
    const raw = decodeURIComponent(match[1]);
    if (raw.startsWith(COOKIE_PREFIX)) return fromBase64Url(raw.slice(COOKIE_PREFIX.length));
    return raw;
  },
  setItem(key: string, value: string): void {
    if (typeof document === "undefined") return;
    const encoded = COOKIE_PREFIX + toBase64Url(value);
    document.cookie = `${key}=${encoded}; path=/; max-age=31536000; samesite=lax`;
  },
  removeItem(key: string): void {
    if (typeof document === "undefined") return;
    document.cookie = `${key}=; path=/; max-age=0`;
  },
};

export function getSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !publishableKey) return null;

  browserClient ??= createClient<Database>(url, publishableKey, {
    auth: {
      flowType: "implicit",
      detectSessionInUrl: false,
      autoRefreshToken: true,
      persistSession: true,
      storage: cookieStorage,
    },
  });
  return browserClient;
}
