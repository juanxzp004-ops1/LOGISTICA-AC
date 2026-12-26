import { createHash } from "node:crypto";
import { getSupabaseAdminClient } from "./supabase-admin";

export type WompiSettings = {
  public_key: string;
  private_key: string;
  events_secret: string;
  integrity_secret: string;
};

export async function getWompiSettings(): Promise<WompiSettings> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("wompi_settings")
    .select("public_key,private_key,events_secret,integrity_secret")
    .eq("id", 1)
    .maybeSingle();
  if (error || !data) throw new Error("No se pudo leer la configuración de Wompi.");
  return data as WompiSettings;
}

// Firma de integridad del checkout Wompi: sha256(reference + amountInCents + currency + secret).
// Se calcula SOLO en el servidor; nunca se expone el secreto al cliente.
export function wompiIntegrity(reference: string, amountInCents: number, currency: string, integritySecret: string): string {
  return createHash("sha256").update(`${reference}${amountInCents}${currency}${integritySecret}`).digest("hex");
}
