import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@logistica-ac/shared";

let currentPushToken: string | null = null;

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

// Registra el token de Expo Push del dispositivo en Supabase (solo APK/development build).
// En Expo Go en Android devuelve null sin romper la app.
export async function registerPushToken(client: SupabaseClient<Database>): Promise<string | null> {
  try {
    if (!Device.isDevice) return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? (Constants as any).easConfig?.projectId;
    if (!projectId) return null;
    const granted = await setupNotifications();
    if (!granted) return null;
    const result = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = result?.data;
    if (!token) return null;
    const { error } = await client.rpc("register_push_token", {
      p_expo_push_token: token,
      p_platform: Platform.OS,
    });
    if (error) return null;
    currentPushToken = token;
    return token;
  } catch {
    return null;
  }
}

// Quita el token al cerrar sesión para no recibir avisos de otra cuenta.
export async function unregisterCurrentPushToken(client: SupabaseClient<Database>): Promise<void> {
  const token = currentPushToken;
  if (!token) return;
  try {
    await client.rpc("unregister_push_token", { p_expo_push_token: token });
  } catch {
    // Ignorar errores al cerrar sesión.
  }
  currentPushToken = null;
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
