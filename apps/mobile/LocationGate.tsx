import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useCurrentLocation } from "./useLocation";

// Puerta de ubicación: bloquea la navegación hasta que el GPS esté activo.
// Si el repartidor deniega el permiso, muestra un bloqueo claro con reintentar.
export default function LocationGate({ children }: { children: ReactNode }) {
  const { status, retry } = useCurrentLocation(true);

  if (status === "loading") {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#f47721" />
        <Text style={styles.text}>Activando tu ubicación…</Text>
      </View>
    );
  }

  if (status === "denied" || status === "unavailable") {
    return (
      <View style={styles.center}>
        <Ionicons name="location-outline" size={44} color="#f47721" />
        <Text style={styles.title}>Necesitamos tu ubicación</Text>
        <Text style={styles.text}>
          El GPS es obligatorio para operar: calcular tus rutas, registrar tus entregas y que la empresa vea tu avance.
        </Text>
        <Pressable accessibilityRole="button" style={({ pressed }) => [styles.button, pressed && styles.pressed]} onPress={retry}>
          <Text style={styles.buttonText}>Reintentar</Text>
        </Pressable>
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 12, backgroundColor: "#060B16" },
  title: { color: "#F4F8FF", fontSize: 19, fontWeight: "900", textAlign: "center" },
  text: { color: "#8496B5", fontSize: 13, lineHeight: 20, textAlign: "center" },
  button: { marginTop: 8, minWidth: 180, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: "#FF761B" },
  buttonText: { color: "#0A1424", fontSize: 14, fontWeight: "900" },
  pressed: { opacity: 0.8 },
});
