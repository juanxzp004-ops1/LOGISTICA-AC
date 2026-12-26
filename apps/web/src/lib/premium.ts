export type PremiumErrorCode = "SUBSCRIPTION_REQUIRED" | "FEATURE_LOCKED";

// Detecta el código premium en el mensaje de un error de RPC protegida.
export function premiumErrorCode(error: unknown): PremiumErrorCode | null {
  const msg =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : "";
  if (msg.startsWith("SUBSCRIPTION_REQUIRED")) return "SUBSCRIPTION_REQUIRED";
  if (msg.startsWith("FEATURE_LOCKED")) return "FEATURE_LOCKED";
  return null;
}

export function premiumErrorMessage(code: PremiumErrorCode): string {
  return code === "SUBSCRIPTION_REQUIRED"
    ? "Tu empresa no tiene una suscripción activa. Actívala para usar esta función."
    : "Esta función requiere el Plan Pro.";
}
