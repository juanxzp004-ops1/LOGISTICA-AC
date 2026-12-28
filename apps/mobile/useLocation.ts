import { useEffect, useState } from "react";
import * as Location from "expo-location";
import type { Coordinates } from "./route";

export type LocationStatus = "loading" | "granted" | "denied" | "unavailable";

export function useCurrentLocation(enabled = true) {
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [status, setStatus] = useState<LocationStatus>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) { setStatus("unavailable"); return; }
    let sub: Location.LocationSubscription | undefined;
    let active = true;
    setStatus("loading");
    (async () => {
      try {
        const { status: permission } = await Location.requestForegroundPermissionsAsync();
        if (!active) return;
        if (permission !== "granted") { setStatus("denied"); return; }
        setStatus("granted");
        const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!active) return;
        setCoords({ latitude: current.coords.latitude, longitude: current.coords.longitude });
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, distanceInterval: 15 },
          (loc) => { if (active) setCoords({ latitude: loc.coords.latitude, longitude: loc.coords.longitude }); }
        );
      } catch {
        if (active) setStatus("unavailable");
      }
    })();
    return () => { active = false; sub?.remove(); };
  }, [enabled, attempt]);

  function retry() {
    setCoords(null);
    setAttempt((value) => value + 1);
  }

  return { coords, status, retry };
}
