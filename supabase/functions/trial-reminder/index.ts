// Edge Function: recordatorio por correo de trials por vencer.
// La invoca pg_cron diariamente con el header x-cron-secret.
import { createClient } from "npm:@supabase/supabase-js@2";
import { SESClient, SendEmailCommand } from "npm:@aws-sdk/client-ses@3";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const CRON_SECRET = Deno.env.get("TRIAL_REMINDER_SECRET") ?? "";
const SITE_URL = "https://logistica-ac.amplify.app";

type Trial = { company_id: string; company_name: string; owner_email: string; plan_code: string; current_period_end: string };
type SesConfig = { access_key_id: string; secret_access_key: string; region: string; from_email: string };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  if (!CRON_SECRET || req.headers.get("x-cron-secret") !== CRON_SECRET) {
    return json({ error: "No autorizado." }, 401);
  }
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return json({ error: "Configuración incompleta." }, 500);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data: ses, error: sesErr } = await admin
    .from("ses_settings")
    .select("access_key_id,secret_access_key,region,from_email")
    .eq("id", 1)
    .maybeSingle();
  if (sesErr || !ses) return json({ error: "SES no configurado." }, 500);

  const { data: trials, error: listErr } = await admin.rpc("list_expiring_trials", { p_days: 7 });
  if (listErr) return json({ error: listErr.message }, 500);

  const list = (trials as Trial[] | null) ?? [];
  const cfg = ses as SesConfig;
  const client = new SESClient({
    region: cfg.region || "us-east-2",
    credentials: { accessKeyId: cfg.access_key_id, secretAccessKey: cfg.secret_access_key },
  });

  let sent = 0;
  for (const t of list) {
    const days = Math.max(1, Math.ceil((new Date(t.current_period_end).getTime() - Date.now()) / 86400000));
    const planName = t.plan_code === "pro" ? "Plan Pro" : "Plan Básico";
    const text = `Hola, tu ${planName} de LOGÍSTICA A&C vence en ${days} día(s). Renueva desde ${SITE_URL}/panel/facturacion para no perder tus funciones premium.`;
    try {
      await client.send(new SendEmailCommand({
        Source: cfg.from_email,
        Destination: { ToAddresses: [t.owner_email] },
        Message: {
          Subject: { Data: `Tu ${planName} vence pronto` },
          Body: { Text: { Data: text } },
        },
      }));
      sent++;
    } catch (e) {
      console.error("trial-reminder: no se pudo enviar a", t.owner_email, e);
    }
  }

  return json({ ok: true, sent, total: list.length });
});
