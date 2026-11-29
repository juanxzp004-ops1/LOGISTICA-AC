// Utilidades de optimización de rutas: distancia haversine (línea recta) y
// ordenamiento por "vecino más cercano" (greedy) para minimizar el recorrido.

export type Coordinates = { latitude: number; longitude: number };
export type RoutableOrder = { id: string; latitude: number | null; longitude: number | null };
export type RoutedStop<T> = { order: T; sequence: number; distanceMeters: number; cumulativeMeters: number };

const EARTH_RADIUS_METERS = 6371000;

export function haversineMeters(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) return "";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1).replace(/\.0$/, "")} km`;
}

// Ordena los pedidos empezando por el más cercano al origen y, después, por el
// más cercano al último visitado (heurística greedy de vecino más cercano).
// Devuelve la secuencia optimizada con la distancia de cada tramo y acumulada.
export function optimizeRoute<T extends RoutableOrder>(
  orders: T[],
  origin: Coordinates | null
): RoutedStop<T>[] {
  if (!origin) return [];
  const withCoords = orders.filter(
    (o): o is T & { latitude: number; longitude: number } =>
      typeof o.latitude === "number" && typeof o.longitude === "number"
  );
  const remaining = new Set(withCoords);
  const result: RoutedStop<T>[] = [];
  let current: Coordinates = origin;
  let cumulative = 0;
  let sequence = 1;

  while (remaining.size > 0) {
    let nearest: (T & { latitude: number; longitude: number }) | null = null;
    let nearestDistance = Infinity;
    for (const candidate of remaining) {
      const d = haversineMeters(current, candidate);
      if (d < nearestDistance) {
        nearestDistance = d;
        nearest = candidate;
      }
    }
    if (!nearest) break;
    remaining.delete(nearest);
    cumulative += nearestDistance;
    result.push({ order: nearest, sequence: sequence++, distanceMeters: nearestDistance, cumulativeMeters: cumulative });
    current = { latitude: nearest.latitude, longitude: nearest.longitude };
  }
  return result;
}
