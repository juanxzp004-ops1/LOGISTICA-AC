import { createHash, randomBytes } from "node:crypto";

export const CODE_TTL_MS = 10 * 60 * 1000; // código OTP válido 10 min
export const TOKEN_TTL_MS = 10 * 60 * 1000; // resetToken válido 10 min
export const MAX_ATTEMPTS = 5; // intentos máximos de verificación
export const EMAIL_RE = /^\S+@\S+\.\S+$/;

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

// Hash del código con el correo como "sal" para evitar tablas arcoíris.
export function hashCode(email: string, code: string): string {
  return sha256(`${email}:${code}`);
}

export function generateCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

// Token temporal de alta entropía (256 bits), equivalente en seguridad a un
// token firmado; se guarda su hash en la base de datos.
export function generateResetToken(): string {
  return randomBytes(32).toString("hex");
}
