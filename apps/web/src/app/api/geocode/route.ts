import { NextResponse, type NextRequest } from "next/server";

// Geocodifica una dirección (OpenStreetMap Nominatim) para ubicar el destino del pedido.
// Es best-effort: si no resuelve la dirección, reintenta con la ciudad; si tampoco, devuelve null.
async function geocode(query: string): Promise<{ latitude: number; longitude: number; displayName: string } | null> {
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=0&q=${encodeURIComponent(query)}`,
      {
        headers: {
          "User-Agent": "LogisticaAC/1.0 (logisticaac@gmail.com)",
          "Accept-Language": "es",
        },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as Array<{ lat?: string; lon?: string; display_name?: string }>;
    const first = Array.isArray(data) ? data[0] : null;
    if (!first?.lat || !first?.lon) return null;
    const latitude = Number(first.lat);
    const longitude = Number(first.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    return { latitude, longitude, displayName: first.display_name ?? "" };
  } catch {
    return null;
  }
}

function normalizeAddress(address: string): string {
  return address
    .replace(/calle\s+/gi, "calle ")
    .replace(/\b(\d+)\s*ag\b/gi, "$1A")
    .replace(/\b(\d+)\s*-\s*(\d+)/g, "$1-$2")
    .trim();
}

export async function POST(request: NextRequest) {
  let body: { address?: string; city?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ latitude: null, longitude: null });
  }
  const address = normalizeAddress((body.address ?? "").trim());
  const city = (body.city ?? "").trim();
  if (!address || !city) return NextResponse.json({ latitude: null, longitude: null });

  const result = (await geocode(`${address}, ${city}, Colombia`)) ?? (await geocode(`${city}, Colombia`));
  if (!result) return NextResponse.json({ latitude: null, longitude: null });
  return NextResponse.json(result);
}
