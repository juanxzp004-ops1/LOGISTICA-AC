import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getCurrentUserCompanyId } from "@/lib/subscriptions";

export async function GET() {
  const sessionDb = await getSupabaseServerClient();
  if (!sessionDb) return NextResponse.json({ error: "Supabase no está configurado." }, { status: 503 });
  const { data: { user } } = await sessionDb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
  const companyId = await getCurrentUserCompanyId(user.id);
  if (!companyId) return NextResponse.json({ error: "Sin empresa." }, { status: 403 });

  return NextResponse.json({
    publicKey: process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY ?? "",
    currency: "COP",
    companyId,
    reference: `sub:${companyId}:pro`,
    plans: [
      {
        code: "pro",
        name: "Plan Pro",
        amountInCents: 5000000,
        description: "Rastreo en tiempo real, notificaciones plus y enlace de destinatario.",
      },
    ],
  });
}
