import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { deliverInvitationEmail } from "@/lib/invitations";

// Reenvía el enlace de invitación a un correo con invitación pendiente.
// Lo usa la página de inicio cuando el enlace de invitación ya se consumió o venció.
export async function POST(request: NextRequest) {
  const admin = getSupabaseAdminClient();
  let body: { email?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Cuerpo no válido." }, { status: 400 });
  }
  const email = (body.email ?? "").trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Escribe un correo válido." }, { status: 400 });
  }

  const { data: invitation } = await admin
    .from("company_invitations")
    .select("id,status,expires_at")
    .eq("email", email)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!invitation) {
    return NextResponse.json({ error: "No hay una invitación pendiente para ese correo. Pide a tu empresa que te invite de nuevo." }, { status: 404 });
  }
  if (Date.parse(invitation.expires_at) <= Date.now()) {
    return NextResponse.json({ error: "La invitación venció. Pide a tu empresa una invitación nueva." }, { status: 410 });
  }

  try {
    await deliverInvitationEmail(email);
    return NextResponse.json({ message: `Reenviamos el enlace de invitación a ${email}. Revisa tu bandeja de entrada (y la carpeta de spam).` });
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: `No se pudo reenviar la invitación. ${detail}` }, { status: 502 });
  }
}
