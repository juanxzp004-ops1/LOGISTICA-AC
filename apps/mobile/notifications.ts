import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

// Muestra las notificaciones aunque la app esté en primer plano.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
} as any);

// Prepara permiso y canal de Android. Devuelve true si hay permiso concedido.
export async function setupNotifications(): Promise<boolean> {
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Pedidos",
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#FF761B",
      } as any);
    }
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    const request = await Notifications.requestPermissionsAsync();
    return Boolean(request.granted);
  } catch {
    return false;
  }
}

// Notifica un pedido nuevo (local, funciona también en Expo Go).
export async function notifyNewOrder(customerName: string, address: string): Promise<void> {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Nuevo pedido asignado",
        body: `${customerName} · ${address}`,
        sound: true,
      },
      trigger: null,
    } as any);
  } catch {
    // La notificación es un extra; si falla no debe romper la operación.
  }
}
