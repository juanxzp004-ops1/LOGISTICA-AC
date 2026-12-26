"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  AtSign,
  Bell,
  Building2,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  History,
  Info,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  Menu,
  Package,
  RefreshCw,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  User,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase";

/* ============================================================
   Tipos de datos que devuelve /api/company-management
   ============================================================ */
type Role = "owner" | "admin" | "courier";
type ProfileLite = { display_name?: string | null; phone?: string | null; is_active?: boolean | null };
type CourierDetails = { employee_code?: string | null };
type MemberActivity = { state?: string | null; changed_at?: string | null };
type Member = {
  id: string;
  user_id: string;
  role: Role;
  is_active: boolean;
  created_at: string;
  profiles?: ProfileLite | ProfileLite[] | null;
  courier_details?: CourierDetails | CourierDetails[] | null;
  courier_activity?: MemberActivity[] | MemberActivity | null;
  latest_activity?: MemberActivity | null;
  active_open_assignments: number;
};
type Invitation = {
  id: string;
  email: string;
  role: "admin" | "courier";
  status: string;
  created_at: string;
  expires_at: string;
  accepted_at?: string | null;
};
type MembershipEvent = {
  id: string;
  membership_id: string;
  actor_user_id: string;
  event_type: string;
  details?: unknown;
  created_at: string;
};
type CompanyInfo = {
  id: string;
  name: string;
  legal_name?: string | null;
  status?: string | null;
  created_at: string;
  profiles?: ProfileLite | ProfileLite[] | null;
};
type ActorInfo = { id: string; email: string; displayName: string; role: Role };
type ManagementData = {
  actor?: ActorInfo;
  actorUserId?: string;
  company: CompanyInfo;
  members: Member[];
  invitations: Invitation[];
  events: MembershipEvent[];
};

type ToastTone = "success" | "error" | "info";
type ToastItem = { id: number; tone: ToastTone; title?: string; message: string };
type ConfirmState = { kind: "logout" } | { kind: "revoke"; invitation: Invitation } | null;
type OpenMenu = "notifications" | "profile" | "mobile" | null;
type DerivedNotification = {
  id: string;
  icon: LucideIcon;
  tone: "orange" | "sky" | "emerald" | "amber";
  title: string;
  body: string;
  time: string;
};

/* ============================================================
   Metadatos de roles, estados y eventos
   ============================================================ */
const ROLE_LABEL: Record<Role, string> = { owner: "Propietario", admin: "Administrador", courier: "Domiciliario" };
const ROLE_CLASS: Record<Role, string> = { owner: "g-role-owner", admin: "g-role-admin", courier: "g-role-courier" };
const ROLE_AVATAR_CLASS: Record<Role, string> = { owner: "g-avatar-owner", admin: "g-avatar-admin", courier: "g-avatar-courier" };
const ROLE_ICON: Record<Role, LucideIcon> = { owner: ShieldCheck, admin: Shield, courier: User };
const ACTIVITY_LABEL: Record<string, string> = { available: "Disponible", busy: "Ocupado", unavailable: "No disponible" };
const EVENT_LABEL: Record<string, string> = {
  invitation_accepted: "Invitación aceptada",
  activated: "Membresía activada",
  deactivated: "Membresía desactivada",
};
const INVITE_STATUS: Record<string, { label: string; className: string; iconClass: string; icon: LucideIcon }> = {
  pending: { label: "Pendiente", className: "g-status-pending", iconClass: "g-list-icon-amber", icon: Clock },
  accepted: { label: "Aceptada", className: "g-status-active", iconClass: "g-list-icon-green", icon: Check },
  revoked: { label: "Revocada", className: "g-status-inactive", iconClass: "g-list-icon-red", icon: X },
  expired: { label: "Vencida", className: "g-status-muted", iconClass: "g-list-icon-amber", icon: Clock },
  send_failed: { label: "Error de envío", className: "g-status-inactive", iconClass: "g-list-icon-red", icon: AlertTriangle },
};

/* ============================================================
   Utilidades
   ============================================================ */
function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function formatDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("es-CO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function relativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Reciente";
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "Hace un momento";
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Hace ${days} d`;
  return formatDay(iso);
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const firstPart = parts[0] ?? "";
  const secondPart = parts[1] ?? "";
  const letters = ((firstPart[0] ?? "") + (secondPart[0] ?? "")).toUpperCase();
  return letters || "AD";
}

function memberProfile(member: Member): ProfileLite | null {
  return first(member.profiles);
}

function memberCourier(member: Member): CourierDetails | null {
  return first(member.courier_details);
}

function isMemberActive(member: Member): boolean {
  const profile = memberProfile(member);
  return Boolean(member.is_active && profile?.is_active);
}

function memberName(member: Member): string {
  return memberProfile(member)?.display_name?.trim() || "Perfil pendiente";
}

function invitationStatus(status: string) {
  return INVITE_STATUS[status] ?? {
    label: status,
    className: "g-status-muted",
    iconClass: "g-list-icon-slate",
    icon: Clock,
  };
}

/* ============================================================
   Componente principal
   ============================================================ */
export default function ManagementWorkspace() {
  const router = useRouter();

  const [data, setData] = useState<ManagementData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "courier">("courier");
  const [inviteErrors, setInviteErrors] = useState<{ email?: string; role?: string }>({});
  const [inviteAttention, setInviteAttention] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [readNotificationIds, setReadNotificationIds] = useState<Set<string>>(() => new Set());
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const [dialogBusy, setDialogBusy] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const inviteSectionRef = useRef<HTMLDivElement>(null);
  const memberDialogRef = useRef<HTMLDialogElement>(null);
  const confirmDialogRef = useRef<HTMLDialogElement>(null);
  const toastTimers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const attentionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ---------- Carga de datos reales ---------- */
  const refresh = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);
    setLoadError("");
    try {
      const response = await fetch("/api/company-management", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo cargar la administración.");
      setData(result as ManagementData);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Error de conexión.");
    } finally {
      if (showLoader) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /* ---------- Llamadas de escritura a la API ---------- */
  const callApi = useCallback(async (payload: Record<string, string>) => {
    try {
      const response = await fetch("/api/company-management", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        return { ok: false as const, error: (result.error as string | undefined) ?? "No se pudo completar la operación." };
      }
      return { ok: true as const, message: (result.message as string | undefined) ?? "Cambios guardados." };
    } catch {
      return { ok: false as const, error: "Error de conexión con el servidor." };
    }
  }, []);

  /* ---------- Toasts ---------- */
  const pushToast = useCallback((tone: ToastTone, message: string, title?: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((previous) => [...previous.slice(-2), { id, tone, title, message }]);
    const timer = setTimeout(() => {
      setToasts((previous) => previous.filter((toast) => toast.id !== id));
      toastTimers.current.delete(id);
    }, 4600);
    toastTimers.current.set(id, timer);
  }, []);

  const dismissToast = useCallback((id: number) => {
    const timer = toastTimers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimers.current.delete(id);
    }
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
  }, []);

  useEffect(() => {
    const timers = toastTimers.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
      if (attentionTimer.current) clearTimeout(attentionTimer.current);
      if (focusTimer.current) clearTimeout(focusTimer.current);
    };
  }, []);

  /* ---------- Datos derivados ---------- */
  const members = useMemo(() => data?.members ?? [], [data]);
  const invitations = useMemo(() => data?.invitations ?? [], [data]);
  const events = useMemo(() => data?.events ?? [], [data]);
  const pendingInvitations = useMemo(
    () => invitations.filter((invitation) => invitation.status === "pending"),
    [invitations],
  );
  const pastInvitations = useMemo(
    () => invitations.filter((invitation) => invitation.status !== "pending"),
    [invitations],
  );
  const sortedMembers = useMemo(() => {
    const roleOrder: Record<string, number> = { owner: 0, admin: 1, courier: 2 };
    return [...members].sort(
      (a, b) => (roleOrder[a.role] ?? 9) - (roleOrder[b.role] ?? 9) || a.created_at.localeCompare(b.created_at),
    );
  }, [members]);

  const actorId = data?.actor?.id ?? data?.actorUserId ?? "";
  const actorName = data?.actor?.displayName?.trim() || "Administrador";
  const actorEmail = data?.actor?.email || "Sesión activa";
  const actorRole = (data?.actor?.role ?? "owner") as Role;
  const ownerProfile = first(data?.company?.profiles);
  const ownerName = ownerProfile?.display_name?.trim() || "Propietario";
  const companyName = data?.company?.name ?? "Empresa";

  /* ---------- Notificaciones derivadas de datos reales (actividad reciente) ---------- */
  const derivedNotifications = useMemo<DerivedNotification[]>(() => {
    const list: DerivedNotification[] = [];

    if (pendingInvitations.length > 0) {
      const latest = pendingInvitations[0];
      if (latest) {
        list.push({
          id: "pending-invitations",
          icon: Mail,
          tone: "orange",
          title: pendingInvitations.length === 1 ? "Invitación pendiente" : "Invitaciones pendientes",
          body:
            pendingInvitations.length === 1
              ? `Falta respuesta de ${latest.email}.`
              : `${pendingInvitations.length} invitaciones esperando respuesta.`,
          time: relativeTime(latest.created_at),
        });
      }
    }

    const failed = pastInvitations.filter((invitation) => invitation.status === "send_failed");
    const failedFirst = failed[0];
    if (failedFirst) {
      list.push({
        id: "send-failed",
        icon: AlertTriangle,
        tone: "amber",
        title: "Invitación con error de envío",
        body: "Una invitación no se pudo entregar. Revisa el correo o crea una nueva.",
        time: relativeTime(failedFirst.created_at),
      });
    }

    events.slice(0, 3).forEach((event) => {
      const member = members.find((candidate) => candidate.id === event.membership_id);
      list.push({
        id: `event-${event.id}`,
        icon: Activity,
        tone: event.event_type === "deactivated" ? "amber" : "sky",
        title: EVENT_LABEL[event.event_type] ?? "Actividad administrativa",
        body: `${member ? memberName(member) : "Miembro"} · ${formatDateTime(event.created_at)}`,
        time: relativeTime(event.created_at),
      });
    });

    return list;
  }, [pendingInvitations, pastInvitations, events, members]);

  const unreadNotifications = derivedNotifications.filter(
    (notification) => !readNotificationIds.has(notification.id),
  ).length;

  /* ---------- Diálogos nativos: abrir / cerrar y bloquear scroll ---------- */
  useEffect(() => {
    const dialog = memberDialogRef.current;
    if (!dialog) return;
    if (selectedMember && !dialog.open) dialog.showModal();
    else if (!selectedMember && dialog.open) dialog.close();
  }, [selectedMember]);

  useEffect(() => {
    const dialog = confirmDialogRef.current;
    if (!dialog) return;
    if (confirmState && !dialog.open) dialog.showModal();
    else if (!confirmState && dialog.open) dialog.close();
  }, [confirmState]);

  useEffect(() => {
    const dialog = memberDialogRef.current;
    if (!dialog) return;
    const handleClose = () => setSelectedMember(null);
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, []);

  useEffect(() => {
    const dialog = confirmDialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      setConfirmState(null);
      setDialogBusy(false);
    };
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, []);

  useEffect(() => {
    const isOpen = Boolean(selectedMember || confirmState);
    document.body.classList.toggle("g-no-scroll", isOpen);
    return () => document.body.classList.remove("g-no-scroll");
  }, [selectedMember, confirmState]);

  /* ---------- Cerrar menús al hacer clic fuera o pulsar Escape ---------- */
  useEffect(() => {
    function handleDocumentClick(event: MouseEvent) {
      const target = event.target as Element | null;
      if (!target?.closest("[data-menu]")) setOpenMenu(null);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenMenu(null);
    }
    document.addEventListener("click", handleDocumentClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("click", handleDocumentClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) setOpenMenu((previous) => (previous === "mobile" ? null : previous));
    };
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, []);

  /* ---------- Acciones ---------- */
  function focusInvite() {
    const section = inviteSectionRef.current;
    const input = emailRef.current;
    setOpenMenu(null);
    if (section) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      section.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      setInviteAttention(true);
      if (attentionTimer.current) clearTimeout(attentionTimer.current);
      attentionTimer.current = setTimeout(() => setInviteAttention(false), 1600);
    }
    if (focusTimer.current) clearTimeout(focusTimer.current);
    focusTimer.current = setTimeout(() => input?.focus({ preventScroll: true }), 380);
  }

  async function handleInviteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    const errors: { email?: string; role?: string } = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizedEmail)) {
      errors.email = "Ingresa un correo electrónico válido (ejemplo@correo.com).";
    }
    if (!["admin", "courier"].includes(role)) {
      errors.role = "Selecciona un rol válido.";
    }
    setInviteErrors(errors);
    if (errors.email || errors.role) {
      pushToast("error", "El correo o el rol no son válidos.", "Revisa el formulario");
      if (errors.email) emailRef.current?.focus();
      return;
    }

    setBusyAction("invite");
    const result = await callApi({ action: "invite", email: normalizedEmail, role });
    setBusyAction(null);
    if (!result.ok) {
      if (/correo|invitaci|cuenta|empresa/i.test(result.error)) setInviteErrors({ email: result.error });
      pushToast("error", result.error, "No se pudo enviar la invitación");
      return;
    }
    setEmail("");
    setRole("courier");
    setInviteErrors({});
    pushToast("success", result.message, "Invitación enviada");
    emailRef.current?.focus();
    await refresh(false);
  }

  async function handleResend(invitation: Invitation) {
    setBusyAction(`resend:${invitation.id}`);
    const result = await callApi({ action: "resend-invitation", invitationId: invitation.id });
    setBusyAction(null);
    if (!result.ok) {
      pushToast("error", result.error, "No se pudo reenviar la invitación");
      await refresh(false);
      return;
    }
    pushToast("success", result.message, "Invitación reenviada");
    await refresh(false);
  }

  async function handleMemberToggle(member: Member) {
    const currentlyActive = isMemberActive(member);
    setBusyAction(`member:${member.id}`);
    const result = await callApi({
      action: currentlyActive ? "deactivate" : "activate",
      membershipId: member.id,
    });
    setBusyAction(null);
    if (!result.ok) {
      pushToast("error", result.error, "No se pudo actualizar el miembro");
      return;
    }
    memberDialogRef.current?.close();
    setSelectedMember(null);
    pushToast("success", result.message, currentlyActive ? "Miembro desactivado" : "Miembro activado");
    await refresh(false);
  }

  function markNotificationRead(id: string) {
    setReadNotificationIds((previous) => {
      if (previous.has(id)) return previous;
      const next = new Set(previous);
      next.add(id);
      return next;
    });
  }

  function markAllNotificationsRead() {
    if (unreadNotifications === 0) {
      pushToast("info", "No tienes novedades sin leer.", "Sin notificaciones pendientes");
      return;
    }
    setReadNotificationIds((previous) => {
      const next = new Set(previous);
      derivedNotifications.forEach((notification) => next.add(notification.id));
      return next;
    });
    pushToast("success", "Todas las notificaciones se marcaron como leídas.", "Notificaciones");
  }

  function openLogoutConfirm() {
    setOpenMenu(null);
    setConfirmState({ kind: "logout" });
  }

  async function signOut() {
    try {
      const supabase = getSupabaseBrowserClient();
      await supabase?.auth.signOut();
    } catch {
      // La redirección se hace igualmente para no dejar la sesión atrapada.
    } finally {
      router.replace("/");
      router.refresh();
    }
  }

  async function executeConfirm() {
    if (!confirmState) return;
    if (confirmState.kind === "logout") {
      setDialogBusy(true);
      confirmDialogRef.current?.close();
      await signOut();
      return;
    }
    setDialogBusy(true);
    const result = await callApi({ action: "revoke-invitation", invitationId: confirmState.invitation.id });
    setDialogBusy(false);
    confirmDialogRef.current?.close();
    setConfirmState(null);
    if (!result.ok) {
      pushToast("error", result.error, "No se pudo cancelar la invitación");
      await refresh(false);
      return;
    }
    pushToast("success", result.message, "Invitación cancelada");
    await refresh(false);
  }

  const confirmCopy =
    confirmState?.kind === "logout"
      ? {
          title: "Cerrar sesión",
          message: "¿Seguro que quieres cerrar la sesión? Tendrás que iniciar sesión nuevamente para volver al panel.",
          confirmLabel: "Sí, cerrar sesión",
        }
      : confirmState?.kind === "revoke"
        ? {
            title: "Cancelar invitación",
            message: `Se cancelará la invitación de ${confirmState.invitation.email}. Esta acción no se puede deshacer.`,
            confirmLabel: "Cancelar invitación",
          }
        : null;

  const activeMenu = openMenu;

  return (
    <div className="g-shell">
      {/* ==================== BARRA SUPERIOR ==================== */}
      <header className="g-header">
        <div className="g-header-inner">
          <Link href="/panel" className="g-brand" onClick={() => setOpenMenu(null)}>
            <span className="g-brand-mark">A&amp;C</span>
            <span>
              <span className="g-brand-title">LOGÍSTICA A&amp;C</span>
              <span className="g-brand-tag">CONEXIÓN EXACTA, ENTREGA PERFECTA</span>
            </span>
          </Link>

          <nav className="g-nav" aria-label="Navegación principal">
            <Link href="/panel" className="g-nav-link">Inicio</Link>
            <Link href="/panel/pedidos" className="g-nav-link">Pedidos</Link>
            <Link href="/panel/gestion" className="g-nav-link g-active" aria-current="page">Equipo &amp; Gestión</Link>
            <Link href="/panel/clientes" className="g-nav-link">Clientes</Link>
            <Link href="/panel/facturacion" className="g-nav-link">Facturación</Link>
            <Link href="/panel/reportes" className="g-nav-link">Reportes</Link>
            <Link href="/panel/operador" className="g-nav-link">Operador</Link>
          </nav>

          <div className="g-actions">
            {/* Notificaciones */}
            <div className="g-menu-wrap" data-menu="notifications">
              <button
                type="button"
                className="g-icon-btn"
                aria-label={`Notificaciones${unreadNotifications > 0 ? ` (${unreadNotifications} sin leer)` : ""}`}
                aria-haspopup="true"
                aria-expanded={activeMenu === "notifications"}
                aria-controls="g-notifications-panel"
                onClick={() => setOpenMenu((previous) => (previous === "notifications" ? null : "notifications"))}
              >
                <Bell size={20} className="g-bell-icon" />
                {unreadNotifications > 0 && <span className="g-badge">{unreadNotifications}</span>}
              </button>

              {activeMenu === "notifications" && (
                <div id="g-notifications-panel" className="g-popover" role="region" aria-label="Notificaciones">
                  <div className="g-popover-head">
                    <div>
                      <p className="g-popover-title">Notificaciones</p>
                      <p className="g-popover-sub">{unreadNotifications} sin leer</p>
                    </div>
                    <button type="button" className="g-dialog-close" aria-label="Cerrar notificaciones" onClick={() => setOpenMenu(null)}>
                      <X size={16} />
                    </button>
                  </div>
                  <div className="g-notif-list">
                    {derivedNotifications.length === 0 ? (
                      <p className="g-empty">No hay novedades por ahora.</p>
                    ) : (
                      derivedNotifications.map((notification) => {
                        const NotificationIcon = notification.icon;
                        const isUnread = !readNotificationIds.has(notification.id);
                        return (
                          <button
                            key={notification.id}
                            type="button"
                            className={`g-notif-item ${isUnread ? "" : "g-notif-read"}`}
                            onClick={() => markNotificationRead(notification.id)}
                          >
                            <span className={`g-notif-icon g-tone-${notification.tone}`}>
                              <NotificationIcon size={16} />
                            </span>
                            <span className="g-notif-body">
                              <span className="g-notif-title-row">
                                <span className="g-notif-title">{notification.title}</span>
                                {isUnread && <span className="g-notif-dot" />}
                              </span>
                              <span className="g-notif-text">{notification.body}</span>
                              <span className="g-notif-time">{notification.time}</span>
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                  <div className="g-popover-foot">
                    <button type="button" className="g-btn g-btn-soft g-btn-block" onClick={markAllNotificationsRead}>
                      <CheckCheck size={15} />
                      Marcar todas como leídas
                    </button>
                  </div>
                </div>
              )}
            </div>

            <span className="g-divider" aria-hidden="true" />

            {/* Perfil */}
            <div className="g-menu-wrap" data-menu="profile">
              <button
                type="button"
                className="g-profile-btn"
                aria-label="Abrir menú de usuario"
                aria-haspopup="true"
                aria-expanded={activeMenu === "profile"}
                aria-controls="g-profile-panel"
                onClick={() => setOpenMenu((previous) => (previous === "profile" ? null : "profile"))}
              >
                <span className="g-avatar">{getInitials(actorName)}</span>
                <span className="g-profile-meta">
                  <span className="g-profile-name">{actorName}</span>
                  <span className="g-profile-email">{actorEmail}</span>
                </span>
                <ChevronDown size={14} className={`g-chevron ${activeMenu === "profile" ? "g-open" : ""}`} />
              </button>

              {activeMenu === "profile" && (
                <div id="g-profile-panel" className="g-popover g-profile-panel" role="region" aria-label="Menú de usuario">
                  <div className="g-profile-head">
                    <span className="g-avatar g-avatar-lg">{getInitials(actorName)}</span>
                    <div>
                      <p className="g-popover-title">{actorName}</p>
                      <p className="g-popover-sub">{actorEmail}</p>
                    </div>
                  </div>
                  <div className="g-profile-menu">
                    <Link href="/panel" className="g-profile-item" onClick={() => setOpenMenu(null)}>
                      <LayoutDashboard size={16} /> Inicio del panel
                    </Link>
                    <Link href="/panel/pedidos" className="g-profile-item" onClick={() => setOpenMenu(null)}>
                      <Package size={16} /> Módulo de pedidos
                    </Link>
                    <button type="button" className="g-profile-item" onClick={openLogoutConfirm}>
                      <LogOut size={16} /> Cerrar sesión
                    </button>
                  </div>
                  <div className="g-profile-foot">
                    Rol: <strong>{ROLE_LABEL[actorRole] ?? actorRole}</strong>
                  </div>
                </div>
              )}
            </div>

            {/* Cerrar sesión */}
            <button type="button" className="g-logout-btn" aria-label="Cerrar sesión" onClick={openLogoutConfirm}>
              <LogOut size={14} className="g-logout-icon" />
              <span className="g-logout-label">Cerrar sesión</span>
            </button>

            {/* Menú móvil */}
            <button
              type="button"
              className="g-menu-btn"
              aria-label={activeMenu === "mobile" ? "Cerrar menú" : "Abrir menú"}
              aria-expanded={activeMenu === "mobile"}
              aria-controls="g-mobile-menu"
              data-menu="mobile"
              onClick={() => setOpenMenu((previous) => (previous === "mobile" ? null : "mobile"))}
            >
              {activeMenu === "mobile" ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {activeMenu === "mobile" && (
          <div id="g-mobile-menu" className="g-mobile-menu" data-menu="mobile">
            <nav className="g-mobile-nav" aria-label="Navegación móvil">
              <Link href="/panel" className="g-mobile-link" onClick={() => setOpenMenu(null)}>Inicio</Link>
              <Link href="/panel/pedidos" className="g-mobile-link" onClick={() => setOpenMenu(null)}>Pedidos</Link>
              <Link href="/panel/gestion" className="g-mobile-link g-active" aria-current="page" onClick={() => setOpenMenu(null)}>
                Equipo &amp; Gestión
              </Link>
              <Link href="/panel/clientes" className="g-mobile-link" onClick={() => setOpenMenu(null)}>Clientes</Link>
              <Link href="/panel/reportes" className="g-mobile-link" onClick={() => setOpenMenu(null)}>Reportes</Link>
              <Link href="/panel/operador" className="g-mobile-link" onClick={() => setOpenMenu(null)}>Operador</Link>
            </nav>
            <div className="g-mobile-user">
              Sesión iniciada como <strong>{actorName}</strong> · {companyName}
            </div>
          </div>
        )}
      </header>

      {/* ==================== CONTENIDO ==================== */}
      <main className="g-main">
        <div className="g-page-head">
          <div>
            <nav className="g-crumbs" aria-label="Migas de pan">
              <span>Administración</span>
              <ChevronRight size={12} />
              <span className="g-crumbs-muted">Equipo de la empresa</span>
            </nav>
            <h1 className="g-h1">Equipo de la empresa</h1>
            <p className="g-sub">Invita y administra a los integrantes y colaboradores de tu empresa.</p>
          </div>
          <button type="button" className="g-btn g-btn-primary" onClick={focusInvite}>
            <UserPlus size={16} />
            <span>Invitar Miembro</span>
          </button>
        </div>

        {loading && !data && (
          <div className="g-card g-card-pad g-loader" role="status">
            <Loader2 size={28} className="g-spin" />
            <p>Cargando información de la empresa…</p>
          </div>
        )}

        {!loading && !data && loadError && (
          <div className="g-card g-card-pad g-error-state" role="alert">
            <AlertCircle size={28} />
            <h2 className="g-error-title">No se pudo cargar el equipo</h2>
            <p className="g-error-text">{loadError}</p>
            <button type="button" className="g-btn g-btn-primary" onClick={() => void refresh()}>
              <RefreshCw size={15} /> Reintentar
            </button>
          </div>
        )}

        {data && (
          <>
            {loadError && (
              <div className="g-inline-error" role="alert">
                <AlertCircle size={16} />
                <span>{loadError}</span>
                <button type="button" onClick={() => void refresh()}>
                  <RefreshCw size={14} /> Reintentar
                </button>
              </div>
            )}

            {/* Tarjeta de empresa */}
            <section className="g-card g-card-pad">
              <div className="g-eyebrow">
                <Building2 size={16} /> Empresa
              </div>
              <div className="g-company-grid">
                <div className="g-company-col">
                  <h2 className="g-company-name">{companyName}</h2>
                  <p className="g-company-legal">
                    {data.company.legal_name?.trim() ? (
                      <>
                        <Building2 size={14} /> {data.company.legal_name.trim()}
                      </>
                    ) : (
                      <>
                        <AlertCircle size={14} /> Razón social no registrada
                      </>
                    )}
                  </p>
                </div>
                <div className="g-company-col">
                  <p className="g-field-label">Propietario / Administrador</p>
                  <div className="g-field-value">
                    <span>{ownerName}</span>
                    <span className="g-status g-status-active">
                      <span className="g-dot" /> {data.company.status === "active" ? "Activa" : data.company.status ?? "Empresa"}
                    </span>
                  </div>
                </div>
                <div className="g-company-col">
                  <p className="g-field-label">Fecha de creación</p>
                  <div className="g-field-value">
                    <Calendar size={15} /> {formatDay(data.company.created_at)}
                  </div>
                  <p className="g-field-note">Miembros registrados: {sortedMembers.length}</p>
                </div>
              </div>
            </section>

            {/* Invitaciones y equipo */}
            <section className="g-card">
              <div ref={inviteSectionRef} className={`g-invite-section ${inviteAttention ? "g-attention" : ""}`}>
                <div className="g-eyebrow">
                  <Mail size={16} /> Invitaciones
                </div>
                <h2 className="g-card-title">Invitar a una persona</h2>
                <p className="g-card-sub">El enlace de invitación se enviará al correo verificado y caducará en 1 hora.</p>

                <form className="g-invite-form" onSubmit={handleInviteSubmit} noValidate>
                  <div className="g-field">
                    <label htmlFor="g-email" className="g-label">Correo electrónico</label>
                    <div className="g-input-wrap">
                      <span className="g-input-icon"><AtSign size={16} /></span>
                      <input
                        ref={emailRef}
                        id="g-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        inputMode="email"
                        maxLength={254}
                        placeholder="ejemplo@correo.com"
                        className="g-input"
                        value={email}
                        aria-invalid={Boolean(inviteErrors.email)}
                        aria-describedby={inviteErrors.email ? "g-email-error" : undefined}
                        onChange={(event) => {
                          setEmail(event.target.value);
                          if (inviteErrors.email) setInviteErrors((previous) => ({ ...previous, email: undefined }));
                        }}
                      />
                    </div>
                    {inviteErrors.email && (
                      <p id="g-email-error" className="g-field-error" role="alert">{inviteErrors.email}</p>
                    )}
                  </div>

                  <div className="g-field">
                    <label htmlFor="g-role" className="g-label">Rol en la empresa</label>
                    <div className="g-select-wrap">
                      <select
                        id="g-role"
                        name="role"
                        className="g-select"
                        value={role}
                        aria-invalid={Boolean(inviteErrors.role)}
                        aria-describedby={inviteErrors.role ? "g-role-error" : undefined}
                        onChange={(event) => {
                          setRole(event.target.value as "admin" | "courier");
                          if (inviteErrors.role) setInviteErrors((previous) => ({ ...previous, role: undefined }));
                        }}
                      >
                        <option value="courier">Domiciliario</option>
                        <option value="admin">Administrador</option>
                      </select>
                      <span className="g-select-chevron"><ChevronDown size={16} /></span>
                    </div>
                    {inviteErrors.role && (
                      <p id="g-role-error" className="g-field-error" role="alert">{inviteErrors.role}</p>
                    )}
                  </div>

                  <button type="submit" className="g-btn g-btn-primary" disabled={busyAction !== null}>
                    {busyAction === "invite" ? <Loader2 size={16} className="g-spin" /> : <Send size={16} />}
                    <span>{busyAction === "invite" ? "Enviando…" : "Enviar invitación"}</span>
                  </button>
                </form>
              </div>

              <div className="g-table-head">
                <div>
                  <h3 className="g-card-title">Miembros e invitaciones</h3>
                  <p className="g-card-sub">Gestiona roles, reenvía o cancela invitaciones.</p>
                </div>
                <div className="g-chips">
                  <span className="g-chip">
                    {sortedMembers.length} {sortedMembers.length === 1 ? "miembro" : "miembros"}
                  </span>
                  <span className={`g-chip ${pendingInvitations.length > 0 ? "g-chip-amber" : ""}`}>
                    {pendingInvitations.length === 0
                      ? "Sin invitaciones pendientes"
                      : `${pendingInvitations.length} ${pendingInvitations.length === 1 ? "pendiente" : "pendientes"}`}
                  </span>
                </div>
              </div>

              <div className="g-table-scroll">
                <table className="g-table">
                  <caption className="g-sr-only">Miembros del equipo e invitaciones pendientes</caption>
                  <thead>
                    <tr>
                      <th scope="col">Usuario / Correo</th>
                      <th scope="col">Rol</th>
                      <th scope="col">Estado</th>
                      <th scope="col">Fecha</th>
                      <th scope="col" className="g-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedMembers.map((member) => {
                      const profile = memberProfile(member);
                      const courier = memberCourier(member);
                      const active = isMemberActive(member);
                      const memberRole: Role = ROLE_LABEL[member.role] ? member.role : "courier";
                      const RoleIcon = ROLE_ICON[memberRole] ?? User;
                      return (
                        <tr key={member.id}>
                          <td>
                            <div className="g-person">
                              <span className={`g-avatar-sm ${ROLE_AVATAR_CLASS[memberRole]}`}>
                                <RoleIcon size={14} />
                              </span>
                              <div>
                                <div className="g-person-name">{memberName(member)}</div>
                                <div className="g-person-sub">
                                  {profile?.phone?.trim() || "Sin teléfono registrado"}
                                  {courier?.employee_code ? ` · Código ${courier.employee_code}` : ""}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className={`g-badge-role ${ROLE_CLASS[memberRole]}`}>{ROLE_LABEL[memberRole]}</span>
                          </td>
                          <td>
                            {active ? (
                              <span className="g-status g-status-active"><Check size={12} /> Activo</span>
                            ) : (
                              <span className="g-status g-status-inactive"><X size={12} /> Inactivo</span>
                            )}
                          </td>
                          <td className="g-date">{formatDay(member.created_at)}</td>
                          <td className="g-right">
                            <button type="button" className="g-btn g-btn-soft" onClick={() => setSelectedMember(member)}>
                              {member.role === "owner" ? "Ver detalle" : "Gestionar"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}

                    {pendingInvitations.map((invitation) => {
                      const invitationRole: "admin" | "courier" = invitation.role;
                      return (
                        <tr key={invitation.id}>
                          <td>
                            <div className="g-person">
                              <span className="g-avatar-sm g-avatar-pending"><Clock size={14} /></span>
                              <div>
                                <div className="g-person-name g-muted">{invitation.email}</div>
                                <div className="g-person-sub">
                                  Invitación enviada {relativeTime(invitation.created_at)}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className={`g-badge-role ${ROLE_CLASS[invitationRole]}`}>
                              {ROLE_LABEL[invitationRole]}
                            </span>
                          </td>
                          <td>
                            <span className="g-status g-status-pending"><span className="g-dot" /> Pendiente</span>
                          </td>
                          <td className="g-date">{formatDay(invitation.created_at)}</td>
                          <td className="g-right">
                            <div className="g-row-actions">
                              <button
                                type="button"
                                className="g-btn g-btn-ghost"
                                disabled={busyAction !== null}
                                onClick={() => void handleResend(invitation)}
                              >
                                {busyAction === `resend:${invitation.id}` ? (
                                  <Loader2 size={13} className="g-spin" />
                                ) : (
                                  <RefreshCw size={13} />
                                )}
                                <span>{busyAction === `resend:${invitation.id}` ? "Reenviando…" : "Reenviar"}</span>
                              </button>
                              <button
                                type="button"
                                className="g-btn g-btn-danger-ghost"
                                disabled={busyAction !== null}
                                onClick={() => setConfirmState({ kind: "revoke", invitation })}
                              >
                                <X size={13} /> Cancelar
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {sortedMembers.length === 0 && pendingInvitations.length === 0 && (
                      <tr>
                        <td colSpan={5}>
                          <p className="g-empty">Aún no hay miembros registrados.</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="g-two-col">
              {/* Historial de invitaciones */}
              <section className="g-card g-card-pad">
                <div className="g-eyebrow">
                  <History size={16} /> Historial
                </div>
                <h2 className="g-card-title">Invitaciones anteriores</h2>
                <p className="g-card-sub">Invitaciones aceptadas, revocadas, vencidas o con error de envío.</p>
                <div className="g-list">
                  {pastInvitations.length === 0 ? (
                    <p className="g-empty">Aún no hay invitaciones anteriores.</p>
                  ) : (
                    pastInvitations.map((invitation) => {
                      const meta = invitationStatus(invitation.status);
                      const StatusIcon = meta.icon;
                      return (
                        <div key={invitation.id} className="g-list-item">
                          <span className={`g-list-icon ${meta.iconClass}`}>
                            <StatusIcon size={15} />
                          </span>
                          <div className="g-list-body">
                            <div className="g-list-title">{invitation.email}</div>
                            <div className="g-list-sub">
                              {ROLE_LABEL[invitation.role]} · {meta.label} · {formatDateTime(invitation.created_at)}
                            </div>
                          </div>
                          <span className={`g-status ${meta.className}`}>{meta.label}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              {/* Auditoría */}
              <section className="g-card g-card-pad">
                <div className="g-eyebrow">
                  <Activity size={16} /> Auditoría
                </div>
                <h2 className="g-card-title">Actividad de membresías</h2>
                <p className="g-card-sub">Altas, activaciones y desactivaciones recientes.</p>
                <div className="g-list">
                  {events.length === 0 ? (
                    <p className="g-empty">No hay eventos administrativos todavía.</p>
                  ) : (
                    events.map((event) => {
                      const member = members.find((candidate) => candidate.id === event.membership_id);
                      const EventIcon = event.event_type === "deactivated" ? X : event.event_type === "activated" ? Check : UserPlus;
                      const iconClass =
                        event.event_type === "deactivated"
                          ? "g-list-icon-red"
                          : event.event_type === "activated"
                            ? "g-list-icon-green"
                            : "g-list-icon-slate";
                      return (
                        <div key={event.id} className="g-list-item">
                          <span className={`g-list-icon ${iconClass}`}>
                            <EventIcon size={15} />
                          </span>
                          <div className="g-list-body">
                            <div className="g-list-title">{EVENT_LABEL[event.event_type] ?? event.event_type}</div>
                            <div className="g-list-sub">
                              {member ? memberName(member) : "Miembro"} · {formatDateTime(event.created_at)}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            </div>
          </>
        )}
      </main>

      {/* ==================== PIE ==================== */}
      <footer className="g-footer">
        <div className="g-footer-inner">
          <p>&copy; 2026 LOGÍSTICA A&amp;C. Todos los derechos reservados.</p>
          <div className="g-footer-links">
            <Link href="/panel" className="g-footer-link">Inicio</Link>
            <Link href="/panel/pedidos" className="g-footer-link">Pedidos</Link>
          </div>
        </div>
      </footer>

      {/* ==================== AVISOS ==================== */}
      <div className="g-toasts" aria-live="polite">
        {toasts.map((toast) => {
          const ToastIcon = toast.tone === "success" ? Check : toast.tone === "error" ? AlertCircle : Info;
          return (
            <div key={toast.id} className="g-toast" role={toast.tone === "error" ? "alert" : "status"}>
              <span className={`g-toast-icon g-toast-${toast.tone}`}>
                <ToastIcon size={15} />
              </span>
              <div className="g-toast-body">
                {toast.title && <p className="g-toast-title">{toast.title}</p>}
                <p className="g-toast-msg">{toast.message}</p>
              </div>
              <button type="button" className="g-toast-close" aria-label="Cerrar aviso" onClick={() => dismissToast(toast.id)}>
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>

      {/* ==================== DIÁLOGO: GESTIONAR MIEMBRO ==================== */}
      <dialog
        ref={memberDialogRef}
        className="g-dialog"
        aria-labelledby="g-member-dialog-title"
        onClick={(event) => {
          if (busyAction === null && event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        {selectedMember && (() => {
          const member = selectedMember;
          const profile = memberProfile(member);
          const courier = memberCourier(member);
          const active = isMemberActive(member);
          const memberRole: Role = ROLE_LABEL[member.role] ? member.role : "courier";
          const RoleIcon = ROLE_ICON[memberRole] ?? User;
          const isOwner = member.role === "owner";
          const isSelfAdmin = member.user_id === actorId && member.role === "admin";
          const actionBusy = busyAction === `member:${member.id}`;
          const canToggle = !isOwner && !isSelfAdmin;
          const latestActivity = member.latest_activity ?? first(member.courier_activity);
          const activityText = latestActivity?.state
            ? ACTIVITY_LABEL[latestActivity.state] ?? latestActivity.state
            : "Sin registro";

          return (
            <div className="g-dialog-panel">
              <div className="g-dialog-head">
                <div className="g-eyebrow">
                  <Settings size={16} /> {isOwner ? "Detalle del propietario" : "Gestionar miembro"}
                </div>
                <button
                  type="button"
                  className="g-dialog-close"
                  aria-label="Cerrar"
                  onClick={() => memberDialogRef.current?.close()}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="g-dialog-body">
                <div className="g-member-summary">
                  <span className={`g-dialog-avatar ${ROLE_AVATAR_CLASS[memberRole]}`}>
                    <RoleIcon size={20} />
                  </span>
                  <div>
                    <h3 id="g-member-dialog-title" className="g-dialog-name">{memberName(member)}</h3>
                    <p className="g-dialog-meta">
                      <span className={`g-badge-role ${ROLE_CLASS[memberRole]}`}>{ROLE_LABEL[memberRole]}</span>
                      {" · "}
                      <span className={active ? "g-text-green" : "g-text-red"}>{active ? "Activo" : "Inactivo"}</span>
                    </p>
                  </div>
                </div>

                <dl className="g-details">
                  <div>
                    <dt>Teléfono</dt>
                    <dd>{profile?.phone?.trim() || "Sin registrar"}</dd>
                  </div>
                  <div>
                    <dt>Miembro desde</dt>
                    <dd>{formatDay(member.created_at)}</dd>
                  </div>
                  {courier?.employee_code && (
                    <div>
                      <dt>Código de empleado</dt>
                      <dd>{courier.employee_code}</dd>
                    </div>
                  )}
                  {member.role === "courier" && (
                    <div>
                      <dt>Actividad</dt>
                      <dd>{activityText}</dd>
                    </div>
                  )}
                  {member.role === "courier" && (
                    <div>
                      <dt>Pedidos abiertos</dt>
                      <dd>{member.active_open_assignments}</dd>
                    </div>
                  )}
                  {member.role === "admin" && (
                    <div>
                      <dt>Permisos</dt>
                      <dd>Administración de la empresa</dd>
                    </div>
                  )}
                  {member.role === "owner" && (
                    <div>
                      <dt>Permisos</dt>
                      <dd>Control total de la empresa</dd>
                    </div>
                  )}
                </dl>

                <div className="g-note">
                  <Info size={15} />
                  <span>
                    {isOwner
                      ? "El propietario no se puede desactivar desde esta pantalla. Los cambios de rol no están disponibles en esta versión."
                      : isSelfAdmin
                        ? "No puedes desactivar tu propia cuenta desde aquí. Pide a otro administrador que lo haga."
                        : active
                          ? "La desactivación de un domiciliario cierra sus asignaciones abiertas y conserva pedidos e historial."
                          : "Al reactivar la membresía, la persona vuelve a tener acceso según su rol."}
                  </span>
                </div>

                <div className="g-dialog-foot">
                  <button
                    type="button"
                    className="g-btn g-btn-outline"
                    disabled={actionBusy}
                    onClick={() => memberDialogRef.current?.close()}
                  >
                    Cerrar
                  </button>
                  {canToggle && (
                    <button
                      type="button"
                      className={`g-btn ${active ? "g-btn-danger" : "g-btn-primary"}`}
                      disabled={busyAction !== null}
                      onClick={() => void handleMemberToggle(member)}
                    >
                      {actionBusy ? <Loader2 size={15} className="g-spin" /> : active ? <X size={15} /> : <Check size={15} />}
                      {actionBusy
                        ? active
                          ? "Desactivando…"
                          : "Activando…"
                        : active
                          ? "Desactivar miembro"
                          : "Activar miembro"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
      </dialog>

      {/* ==================== DIÁLOGO: CONFIRMACIÓN ==================== */}
      <dialog
        ref={confirmDialogRef}
        className="g-dialog"
        aria-labelledby="g-confirm-title"
        onClick={(event) => {
          if (!dialogBusy && event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        {confirmCopy && (
          <div className="g-dialog-panel g-confirm">
            <div className="g-dialog-body">
              <div className="g-confirm-head">
                <span className="g-confirm-icon"><AlertTriangle size={20} /></span>
                <div>
                  <h3 id="g-confirm-title" className="g-confirm-title">{confirmCopy.title}</h3>
                  <p className="g-confirm-text">{confirmCopy.message}</p>
                </div>
              </div>
              <div className="g-dialog-foot">
                <button
                  type="button"
                  className="g-btn g-btn-outline"
                  disabled={dialogBusy}
                  onClick={() => confirmDialogRef.current?.close()}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="g-btn g-btn-danger"
                  disabled={dialogBusy}
                  onClick={() => void executeConfirm()}
                >
                  {dialogBusy && <Loader2 size={15} className="g-spin" />}
                  {confirmCopy.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
