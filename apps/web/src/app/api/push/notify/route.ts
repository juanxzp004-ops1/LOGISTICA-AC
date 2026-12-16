import { NextResponse, type NextRequest } from "next/server";

// Entrada alternativa del webhook de push cuando se prefiere apuntar el
// webhook de Supabase al sitio web (Amplify). Valida el secreto compartido y
// delega en la Edge Function push-notify, que es la única implementación de la
// lógica de destinatarios, mensajes, tickets y limpieza de tokens.
//
// Requiere: PUSH_WEBHOOK_SECRET (mismo valor que Supabase) y la Edge Function
// push-notify desplegada. El receptor activo hoy es directamente la Edge
// Function; este Route Handler evita duplicar la lógica si se cambia la URL del
// webhook a https://<dominio>/api/push/notify.
export async function POST(request: NextRequest) {
  const expected = process.env.PUSH_WEBHOOK_SECRET;
  const provided = request.headers.get("x-push-secret");
  if (!expected || !provided || provided !== expected) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  if (!supabaseUrl) {
    return NextResponse.json({ error: "Configuración incompleta." }, { status: 500 });
  }

  const body = await request.text();
  try {
    const upstream = await fetch(`${supabaseUrl}/functions/v1/push-notify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-push-secret": provided,
      },
      body,
      cache: "no-store",
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "application/json",
      },
    });
  } catch {
    return NextResponse.json({ error: "No se pudo contactar el servicio de push." }, { status: 502 });
  }
}
