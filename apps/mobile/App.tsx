import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { getAccountExperience, type AccountType, type CompanyRole, type Database } from "@logistica-ac/shared";
import OrdersScreen from "./OrdersScreen";
import { unregisterCurrentPushToken } from "./notifications";
import LocationGate from "./LocationGate";

type UserExperience = "courier_mobile" | "personal_mobile";
type AuthenticatedUser = { name: string; experience: UserExperience; userId: string; membershipId?: string; companyName?: string; companyId?: string };
type ErrorDetails = { name?: unknown; message?: unknown; status?: unknown; code?: unknown };

function errorDetails(error: unknown): ErrorDetails {
  return error && typeof error === "object" ? error as ErrorDetails : {};
}

function isNetworkError(error: unknown): boolean {
  const { name, message } = errorDetails(error);
  return name === "AuthRetryableFetchError" ||
    (typeof message === "string" && /failed to fetch|network request failed|networkerror|connection refused|econnrefused|timed? ?out/i.test(message));
}

function authErrorMessage(error: unknown): string {
  const { name, message, status, code } = errorDetails(error);
  if (isNetworkError(error)) {
    return "No hay conexión con Supabase. Comprueba tu conexión a internet y la URL del proyecto.";
  }
  if (typeof message === "string" && /invalid api key|missing api key|api key is required/i.test(message)) {
    return "La clave pública de Supabase no corresponde al proyecto configurado. Revisa EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_ANON_KEY.";
  }
  if (code === "invalid_credentials" || (typeof message === "string" && /invalid login credentials|invalid credentials/i.test(message))) {
    return "Supabase rechazó el inicio de sesión: revisa el correo y vuelve a escribir la contraseña respetando mayúsculas y minúsculas.";
  }
  if (code === "email_not_confirmed") {
    return "El correo aún no está confirmado. Abre el mensaje de verificación y vuelve a iniciar sesión.";
  }
  if (status === 429) {
    return "Hubo demasiados intentos. Espera un momento antes de volver a iniciar sesión.";
  }
  if (typeof status === "number" && status >= 500) {
    return "Supabase Auth tuvo un problema temporal. Inténtalo de nuevo en un momento.";
  }
  if (typeof message === "string" && message.trim()) return `No fue posible completar la autenticación: ${message}`;
  if (typeof name === "string" && name.trim()) return `No fue posible completar la autenticación (${name}).`;
  return "No fue posible completar la autenticación. Inténtalo de nuevo.";
}

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const supabase: SupabaseClient<Database> | null = supabaseUrl && supabaseKey
  ? createClient<Database>(supabaseUrl, supabaseKey, {
      auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null;

export default function App() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [registering, setRegistering] = useState(false);
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [needsName, setNeedsName] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);

  useEffect(() => {
    const configuredClient = supabase;
    if (!configuredClient) {
      setCheckingSession(false);
      return;
    }
    const client = configuredClient as SupabaseClient<Database>;
    let mounted = true;
    async function restoreSession() {
      const { data: { user: currentUser }, error } = await client.auth.getUser();
      if (!mounted) return;
      if (error && error.name !== "AuthSessionMissingError") {
        if (isNetworkError(error)) {
          setMessage("No se pudo verificar la sesión con Supabase por un problema de conexión. Comprueba tu conexión a internet e inténtalo de nuevo.");
        } else {
          await client.auth.signOut();
          setMessage("La sesión expiró o ya no está autorizada. Inicia sesión de nuevo.");
        }
      } else if (currentUser) {
        await loadProfile(currentUser.id);
      } else {
        setUser(null);
      }
      if (mounted) setCheckingSession(false);
    }
    void client.auth.startAutoRefresh();
    void restoreSession();
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      if (!session) setUser(null);
    });
    const appStateListener = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void client.auth.startAutoRefresh();
        void restoreSession();
      } else {
        void client.auth.stopAutoRefresh();
      }
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
      appStateListener.remove();
      void client.auth.stopAutoRefresh();
    };
  }, []);

  async function loadProfile(userId: string) {
    if (!supabase) return;
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("display_name, account_type, is_active")
      .eq("id", userId)
      .maybeSingle();
    if (error) {
      await supabase.auth.signOut();
      setMessage(isNetworkError(error)
        ? "Supabase autenticó la cuenta, pero no se pudo consultar el perfil por un problema de conexión. Comprueba tu conexión a internet."
        : `Supabase autenticó la cuenta, pero no se pudo consultar el perfil: ${error.message}`);
      return;
    }
    if (!profile) {
      await supabase.auth.signOut();
      setMessage("La cuenta inició sesión, pero no tiene un perfil de LOGÍSTICA A&C.");
      return;
    }
    if (!profile.is_active) {
      await supabase.auth.signOut();
      setMessage("El perfil está desactivado. Contacta al administrador de tu empresa.");
      return;
    }
    const { data: membership, error: membershipError } = await supabase
      .from("company_memberships")
      .select("id, role, company_id")
      .eq("user_id", userId)
      .eq("is_active", true)
      .maybeSingle();
    if (membershipError) {
      await supabase.auth.signOut();
      setMessage(isNetworkError(membershipError)
        ? "Supabase autenticó la cuenta, pero no se pudo comprobar la membresía por un problema de conexión."
        : `Supabase autenticó la cuenta, pero no se pudo comprobar la membresía: ${membershipError.message}`);
      return;
    }
    const experience = getAccountExperience(profile.account_type as AccountType, membership?.role as CompanyRole | undefined);
    let hasActiveCompany = false;
    let companyName: string | undefined;
    if (experience === "courier_mobile" && membership) {
      const { data: company, error: companyError } = await supabase
        .from("companies")
        .select("id, name")
        .eq("id", membership.company_id)
        .eq("status", "active")
        .maybeSingle();
      if (companyError) {
        await supabase.auth.signOut();
        setMessage(isNetworkError(companyError)
          ? "Supabase autenticó la cuenta, pero no se pudo comprobar la empresa por un problema de conexión."
          : `Supabase autenticó la cuenta, pero no se pudo comprobar la empresa: ${companyError.message}`);
        return;
      }
      hasActiveCompany = Boolean(company);
      companyName = company?.name;
    }
    if ((experience !== "courier_mobile" && experience !== "personal_mobile") || (profile.account_type === "natural_person" && membership) || (experience === "courier_mobile" && (!membership || !hasActiveCompany))) {
      await supabase.auth.signOut();
      setMessage("La cuenta no tiene una empresa activa con el rol requerido. Los propietarios y administradores acceden desde la web.");
      return;
    }
    const currentName = (profile.display_name ?? "").trim();
    if (!currentName || currentName.toLowerCase() === "usuario") {
      setNeedsName(true);
      setProfileName("");
      setPendingUserId(userId);
      return;
    }
    setUser({ name: profile.display_name, experience, userId, membershipId: membership?.id, companyName, companyId: membership?.company_id });
  }

  async function signIn() {
    if (!supabase) {
      setMessage("Configura EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_ANON_KEY con los datos p?blicos de tu proyecto Supabase.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = registering
        ? await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: { data: { display_name: displayName.trim() } },
          })
        : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setMessage(authErrorMessage(error));
      } else if (!data.user) {
        setMessage("Supabase no devolvió una cuenta para esta solicitud.");
      } else if (registering && !data.session) {
        setMessage("La cuenta se creó. Si el proyecto solicita confirmar el correo, revisa tu bandeja de entrada para iniciar sesión.");
      } else {
        await loadProfile(data.user.id);
      }
    } catch (error) {
      setMessage(authErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (supabase) await unregisterCurrentPushToken(supabase);
    await supabase?.auth.signOut();
    setUser(null);
    setPassword("");
    setNeedsName(false);
    setPendingUserId(null);
  }

  async function saveName() {
    const userId = pendingUserId;
    if (!supabase || !userId) return;
    const name = profileName.trim();
    if (name.length < 2) { setMessage("Escribe tu nombre completo (mínimo 2 letras)."); return; }
    if (name.length > 100) { setMessage("El nombre es demasiado largo."); return; }
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.from("profiles").update({ display_name: name }).eq("id", userId);
      if (error) { setMessage(`No se pudo guardar tu nombre: ${error.message}`); return; }
      setNeedsName(false);
      setPendingUserId(null);
      await loadProfile(userId);
    } catch (error) {
      setMessage(authErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe}>
      <View style={[styles.container, user && styles.authenticatedContainer]}>
        {!user && <>
          <View style={styles.logo}><Text style={styles.logoText}>A&amp;C</Text></View>
          <Text style={styles.brand}>LOGÍSTICA A&amp;C</Text>
          <Text style={styles.slogan}>CONEXIÓN EXACTA,{"\n"}ENTREGA PERFECTA.</Text>
        </>}
        {checkingSession ? (
          <View style={styles.card}><ActivityIndicator color="#f47721" /><Text style={styles.copy}>Comprobando la sesión…</Text></View>
        ) : needsName ? (
          <View style={styles.card}>
            <Text style={styles.eyebrow}>COMPLETA TU PERFIL</Text>
            <Text style={styles.title}>Tu nombre</Text>
            <Text style={styles.copy}>Escribe tu nombre real. La empresa lo verá en los pedidos que te asigne.</Text>
            <TextInput style={styles.input} placeholder="Nombre completo" placeholderTextColor="#8492a3" autoComplete="name" value={profileName} onChangeText={setProfileName} />
            <Pressable style={styles.button} onPress={() => void saveName()} disabled={busy || profileName.trim().length < 2}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Guardar nombre y continuar</Text>}
            </Pressable>
            <Pressable style={styles.linkButton} onPress={() => void signOut()}>
              <Text style={styles.linkText}>Cerrar sesión</Text>
            </Pressable>
          </View>
        ) : user && supabase ? (
          user.experience === "courier_mobile" ? (
            <LocationGate>
              <OrdersScreen client={supabase} profile={user} onSignOut={() => void signOut()} />
            </LocationGate>
          ) : (
            <OrdersScreen client={supabase} profile={user} onSignOut={() => void signOut()} />
          )
        ) : (
          <View style={styles.card}>
            <Text style={styles.eyebrow}>APLICACIÓN MÓVIL</Text>
            <Text style={styles.title}>{registering ? "Crear cuenta personal" : "Iniciar sesión"}</Text>
            <Text style={styles.copy}>{registering ? "Regístrate como persona natural para crear tus propios pedidos." : "Para domiciliarios empresariales y personas naturales."}</Text>
            {!registering && <Text style={styles.inputLabel}>El registro de domiciliarios lo realiza la empresa.</Text>}
            {registering && <TextInput style={styles.input} placeholder="Nombre completo" placeholderTextColor="#8492a3" autoComplete="name" value={displayName} onChangeText={setDisplayName} />}
            <TextInput style={styles.input} placeholder="Correo electrónico" placeholderTextColor="#8492a3" autoCapitalize="none" keyboardType="email-address" autoComplete="email" value={email} onChangeText={setEmail} />
            <TextInput style={styles.input} placeholder="Contraseña" placeholderTextColor="#8492a3" secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete={registering ? "new-password" : "current-password"} value={password} onChangeText={setPassword} />
            <Pressable style={styles.button} onPress={signIn} disabled={busy || (registering && !displayName.trim())}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{registering ? "Crear cuenta" : "Entrar"}</Text>}
            </Pressable>
            <Pressable style={styles.linkButton} onPress={() => { setRegistering(!registering); setMessage(""); }}>
              <Text style={styles.linkText}>{registering ? "Ya tengo cuenta · Iniciar sesión" : "Soy persona natural · Crear cuenta"}</Text>
            </Pressable>
            {!supabase && <Text style={styles.setup}>Configura la URL y la clave publica del proyecto Supabase para conectar la aplicacion.</Text>}
          </View>
        )}
        {!!message && <Text accessibilityRole="alert" style={styles.message}>{message}</Text>}
      </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0c1e35" },
  container: { flex: 1, justifyContent: "center", paddingHorizontal: 24, paddingVertical: 30 },
  authenticatedContainer: { justifyContent: "flex-start", paddingHorizontal: 0, paddingVertical: 0 },
  logo: { width: 54, height: 54, borderWidth: 2, borderColor: "#f47721", borderRadius: 15, alignItems: "center", justifyContent: "center" },
  logoText: { color: "#fff", fontSize: 19, fontWeight: "800" },
  brand: { marginTop: 18, color: "#41c5df", fontSize: 12, fontWeight: "800", letterSpacing: 2 },
  slogan: { marginTop: 8, marginBottom: 26, color: "#fff", fontSize: 25, fontWeight: "800", lineHeight: 31 },
  card: { padding: 23, borderRadius: 16, backgroundColor: "#fff" },
  eyebrow: { marginBottom: 10, color: "#ec7020", fontSize: 11, fontWeight: "800", letterSpacing: 1.3 },
  title: { color: "#0c1e35", fontSize: 26, fontWeight: "800" },
  copy: { marginTop: 9, marginBottom: 15, color: "#718092", fontSize: 14, lineHeight: 21 },
  input: { height: 48, marginTop: 10, paddingHorizontal: 13, borderWidth: 1, borderColor: "#d8e0e8", borderRadius: 8, color: "#1d2b3b" },
  button: { height: 48, marginTop: 16, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: "#f47721" },
  buttonText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  linkButton: { minHeight: 42, marginTop: 10, alignItems: "center", justifyContent: "center" },
  linkText: { color: "#183552", fontSize: 13, fontWeight: "700" },
  inputLabel: { marginBottom: 2, color: "#718092", fontSize: 12 },
  secondaryButton: { height: 46, marginTop: 12, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: "#183552" },
  secondaryText: { color: "#fff", fontWeight: "700" },
  setup: { marginTop: 13, color: "#315b6b", fontSize: 12, lineHeight: 18 },
  notice: { marginTop: 5, padding: 12, borderRadius: 8, backgroundColor: "#eef9fc", color: "#315b6b", fontSize: 13, lineHeight: 19 },
  message: { marginTop: 15, padding: 12, borderRadius: 8, backgroundColor: "#fff3ec", color: "#9b4310", fontSize: 13, lineHeight: 19 },
});
