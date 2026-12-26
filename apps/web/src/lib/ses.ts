import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";
import { getSupabaseAdminClient } from "./supabase-admin";

type SesConfig = { access_key_id: string; secret_access_key: string; region: string; from_email: string };

// Lee la configuración de SES desde public.ses_settings (solo service_role
// puede leerla), de modo que no dependa de variables de entorno de Amplify.
async function getSesConfig(): Promise<SesConfig> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("ses_settings")
    .select("access_key_id,secret_access_key,region,from_email")
    .eq("id", 1)
    .maybeSingle();
  if (error || !data) throw new Error("No se pudo leer la configuración de SES.");
  return data as SesConfig;
}

/** Envío de correos transaccionales con AWS SES (solo desde el servidor). */
export async function sendEmail({ to, subject, text, html }: { to: string; subject: string; text: string; html?: string }): Promise<void> {
  const config = await getSesConfig();
  if (!config.from_email || !config.access_key_id || !config.secret_access_key) {
    throw new Error("Falta configurar SES (ses_settings).");
  }

  const client = new SESClient({
    region: config.region || "us-east-2",
    credentials: { accessKeyId: config.access_key_id, secretAccessKey: config.secret_access_key },
  });
  await client.send(new SendEmailCommand({
    Source: config.from_email,
    Destination: { ToAddresses: [to] },
    Message: {
      Subject: { Data: subject },
      Body: html ? { Text: { Data: text }, Html: { Data: html } } : { Text: { Data: text } },
    },
  }));
}

/** Correo de bienvenida con los datos de acceso para el propietario de una empresa nueva. */
export async function sendWelcomeEmail(to: string, webUrl: string, email: string, tempPassword: string): Promise<void> {
  const subject = "Bienvenido a LOGÍSTICA A&C — tus datos de acceso";
  const text = [
    "¡Bienvenido a LOGÍSTICA A&C!",
    "",
    "Tu empresa fue creada correctamente. Estos son tus datos de acceso:",
    "",
    `Web: ${webUrl}`,
    `Correo: ${email}`,
    `Contraseña: ${tempPassword}`,
    "",
    "Te recomendamos cambiar la contraseña después de iniciar sesión.",
    "",
    "CONEXIÓN EXACTA, ENTREGA PERFECTA.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; max-width: 520px; margin: auto; color: #1f2937; line-height: 1.5;">
      <h2 style="color: #0c1e35; margin: 0 0 8px;">¡Bienvenido a LOGÍSTICA A&amp;C!</h2>
      <p>Tu empresa fue creada correctamente. Estos son tus datos de acceso:</p>
      <table style="border-collapse: collapse; margin: 16px 0;">
        <tr><td style="padding: 6px 12px; color: #6b7280;">Web</td><td style="padding: 6px 12px; font-weight: bold;">${webUrl}</td></tr>
        <tr><td style="padding: 6px 12px; color: #6b7280;">Correo</td><td style="padding: 6px 12px; font-weight: bold;">${email}</td></tr>
        <tr><td style="padding: 6px 12px; color: #6b7280;">Contraseña</td><td style="padding: 6px 12px; font-weight: bold; font-family: ui-monospace, Consolas, monospace;">${tempPassword}</td></tr>
      </table>
      <p style="color: #6b7280;">Te recomendamos cambiar la contraseña después de iniciar sesión.</p>
      <p style="color: #ec7020; font-weight: bold; margin: 0;">CONEXIÓN EXACTA, ENTREGA PERFECTA.</p>
    </div>
  `;

  await sendEmail({ to, subject, text, html });
}
