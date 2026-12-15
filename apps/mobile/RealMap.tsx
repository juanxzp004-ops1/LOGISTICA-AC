import { useCallback, useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { WebView as RNWebView } from "react-native-webview";

// react-native-webview 14.x declara props incompatibles con React 19; el componente
// real funciona en runtime, así que relajamos solo el tipado estático de esta pieza.
const WebView: any = RNWebView;

export type MapStop = { sequence: number; latitude: number | null; longitude: number | null };

type Props = {
  courier: { latitude: number; longitude: number } | null;
  stops: MapStop[];
};

const HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html, body, #map { height: 100%; margin: 0; background: #0A1424; }
  .leaflet-container { background: #0A1424; font-family: -apple-system, sans-serif; }
  .leaflet-tile-pane { filter: invert(1) hue-rotate(180deg) brightness(0.86) contrast(0.92) saturate(0.85); }
  .leaflet-control-attribution { background: rgba(10,20,36,0.7); color: #8496B5; font-size: 8px; }
  .leaflet-control-attribution a { color: #8496B5; }
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  var map, courierMarker, stopLayer, routeLine;
  function init() {
    map = L.map('map', { zoomControl: false, attributionControl: true }).setView([6.2442, -75.5812], 12);
    // OSM estándar + filtro oscuro: evita los tiles CARTO que ahora exigen API key.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    stopLayer = L.layerGroup().addTo(map);
  }
  function updateMap(data) {
    if (!map) return;
    stopLayer.clearLayers();
    if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
    if (courierMarker) { map.removeLayer(courierMarker); courierMarker = null; }
    var pts = [];
    if (data.courier) {
      courierMarker = L.circleMarker([data.courier[0], data.courier[1]], { radius: 8, color: '#FFFFFF', weight: 2, fillColor: '#29B9D7', fillOpacity: 1 }).addTo(map);
      pts.push([data.courier[0], data.courier[1]]);
    }
    (data.stops || []).forEach(function (s) {
      var lat = s[1], lng = s[2], n = s[0];
      var icon = L.divIcon({ className: '', html: '<div style="width:26px;height:26px;border-radius:13px;background:#FF761B;color:#0A1424;font:800 12px sans-serif;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.5)">' + n + '</div>', iconSize: [26, 26], iconAnchor: [13, 13] });
      L.marker([lat, lng], { icon: icon }).addTo(stopLayer);
      pts.push([lat, lng]);
    });
    if (pts.length > 1) {
      routeLine = L.polyline(pts, { color: '#29B9D7', weight: 4, opacity: 0.85, dashArray: '8 6' }).addTo(map);
    }
    if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.15));
  }
  init();
</script>
</body>
</html>`;

export default function RealMap({ courier, stops }: Props) {
  const ref = useRef<any>(null);
  const loaded = useRef(false);

  const send = useCallback(() => {
    if (!loaded.current || !ref.current) return;
    const data = {
      courier: courier ? [courier.latitude, courier.longitude] : null,
      stops: stops
        .filter((s) => typeof s.latitude === "number" && typeof s.longitude === "number")
        .map((s) => [s.sequence, s.latitude, s.longitude]),
    };
    ref.current.injectJavaScript(`window.updateMap(${JSON.stringify(data)}); true;`);
  }, [courier, stops]);

  useEffect(() => {
    send();
  }, [send]);

  return (
    <View style={styles.wrap}>
      <WebView
        ref={ref}
        originWhitelist={["*"]}
        source={{ html: HTML }}
        style={styles.web}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        onLoadEnd={() => { loaded.current = true; send(); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: "hidden", backgroundColor: "#0A1424" },
  web: { flex: 1, backgroundColor: "#0A1424" },
});
