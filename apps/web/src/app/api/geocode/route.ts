import { NextResponse, type NextRequest } from "next/server";

// Geocodifica una dirección con Google Geocoding API.
// Es best-effort: si no resuelve la dirección, reintenta con la ciudad; si tampoco, devuelve null.
async function geocode(query: string): Promise<{ latitude: number; longitude: number; displayName: string } | null> {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key) return null;
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&region=co&key=${encodeURIComponent(key)}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      status: string;
      results?: Array<{ formatted_address?: string; geometry?: { location?: { lat?: number; lng?: number } } }>;
    };
    if (data.status !== "OK" || !data.results?.length) return null;
    const result = data.results[0];
    const latitude = result.geometry?.location?.lat;
    const longitude = result.geometry?.location?.lng;
    if (latitude == null || longitude == null) return null;
    return { latitude, longitude, displayName: result.formatted_address ?? "" };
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
