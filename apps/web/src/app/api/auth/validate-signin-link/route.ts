import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

// Valida el enlace de sign-in (access_token JWT) y devuelve su estado junto con
// el nombre de la empresa. El frontend usa el resultado para decidir si muestra
// el login o la pantalla de "enlace vencido", sin abrir sesión antes.
export async function POST(request: NextRequest) {
  let body: { access_token?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid", companyName: null }, { status: 400 });
  }
  const accessToken = (body.access_token ?? "").trim();
  if (!accessToken) return NextResponse.json({ status: "invalid", companyName: null }, { status: 400 });

  const admin = getSupabaseAdminClient();
  try {
    const { data: { user }, error } = await admin.auth.getUser(accessToken);
    if (error || !user) return NextResponse.json({ status: "expired", companyName: null });

    let companyName: string | null = null;
    if (user.email) {
      const { data: invitation } = await admin
        .from("company_invitations")
        .select("company_id")
        .eq("email", user.email.toLowerCase())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (invitation?.company_id) {
        const { data: company } = await admin.from("companies").select("name").eq("id", invitation.company_id).maybeSingle();
        companyName = company?.name ?? null;
      }
    }
    return NextResponse.json({ status: "valid", companyName });
  } catch {
    return NextResponse.json({ status: "expired", companyName: null });
  }
}
