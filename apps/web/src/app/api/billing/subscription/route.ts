import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getCurrentUserCompanyId, getCompanySubscription } from "@/lib/subscriptions";

export async function GET() {
  const sessionDb = await getSupabaseServerClient();
  if (!sessionDb) return NextResponse.json({ error: "Supabase no está configurado." }, { status: 503 });
  const { data: { user } } = await sessionDb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
  const companyId = await getCurrentUserCompanyId(user.id);
  if (!companyId) return NextResponse.json({ error: "Sin empresa." }, { status: 403 });
  try {
    const subscription = await getCompanySubscription(companyId);
    return NextResponse.json({ companyId, subscription: subscription ?? null });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Error al consultar la suscripción." }, { status: 500 });
  }
}
