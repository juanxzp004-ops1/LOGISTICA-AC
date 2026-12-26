import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";

/**
 * Envío de correos transaccionales con AWS SES (solo desde el servidor).
 * Requiere las variables de entorno:
 *   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY (credenciales IAM con ses:SendEmail)
 *   SES_REGION (p. ej. us-east-2) y SES_FROM_EMAIL (identidad verificada).
 */
export async function sendEmail({ to, subject, text, html }: { to: string; subject: string; text: string; html?: string }): Promise<void> {
  const region = process.env.SES_REGION ?? "us-east-2";
  const from = process.env.SES_FROM_EMAIL;
  // Se usan nombres propios (SES_AWS_*) para no chocar con las credenciales
  // que Amplify inyecta automáticamente en AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY.
  const accessKeyId = process.env.SES_AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.SES_AWS_SECRET_ACCESS_KEY;
  if (!from || !accessKeyId || !secretAccessKey) {
    throw new Error("Falta configurar SES (SES_FROM_EMAIL, SES_AWS_ACCESS_KEY_ID, SES_AWS_SECRET_ACCESS_KEY).");
  }

  const client = new SESClient({ region, credentials: { accessKeyId, secretAccessKey } });
  await client.send(new SendEmailCommand({
    Source: from,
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
