import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getCurrentUserCompanyId } from "@/lib/subscriptions";
import { getWompiSettings, wompiIntegrity } from "@/lib/wompi";

const PLANS = [
  {
    code: "basic",
    name: "Plan Básico",
    amountInCents: 2990000,
    description: "100 pedidos/mes, 2 admins, 3 domiciliarios y rastreo en tiempo real.",
  },
  {
    code: "pro",
    name: "Plan Pro",
    amountInCents: 4990000,
    description: "Pedidos ilimitados, 10 admins, 10 domiciliarios y todas las funciones.",
  },
];

export async function GET() {
  const sessionDb = await getSupabaseServerClient();
  if (!sessionDb) return NextResponse.json({ error: "Supabase no está configurado." }, { status: 503 });
  const { data: { user } } = await sessionDb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
  const companyId = await getCurrentUserCompanyId(user.id);
  if (!companyId) return NextResponse.json({ error: "Sin empresa." }, { status: 403 });

  let settings = null;
  try {
    settings = await getWompiSettings();
  } catch {
    settings = null;
  }

  const publicKey = settings?.public_key ?? "";
  const currency = "COP";
  const plans = PLANS.map((plan) => {
    const reference = `sub:${companyId}:${plan.code}`;
    return {
      ...plan,
      reference,
      signatureIntegrity: settings?.integrity_secret
        ? wompiIntegrity(reference, plan.amountInCents, currency, settings.integrity_secret)
        : null,
    };
  });

  return NextResponse.json({ publicKey, currency, companyId, plans });
}
