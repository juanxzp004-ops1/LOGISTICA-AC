"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, Package, Users, Building2, Wallet, BarChart3, ShieldCheck, Bell, LogOut, Menu, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import ThemeToggle from "./theme-toggle";

const NAV = [
  { href: "/panel", label: "Dashboard", icon: LayoutDashboard },
  { href: "/panel/pedidos", label: "Pedidos", icon: Package },
  { href: "/panel/gestion", label: "Equipo & Gestión", icon: Users },
  { href: "/panel/clientes", label: "Clientes", icon: Building2 },
  { href: "/panel/facturacion", label: "Facturación", icon: Wallet },
  { href: "/panel/reportes", label: "Reportes", icon: BarChart3 },
  { href: "/panel/operador", label: "Operador", icon: ShieldCheck },
];

export default function Sidebar({
  unreadCount = 0,
  notificationsContent,
  profileContent,
  openMenu,
  onToggleMenu,
}: {
  unreadCount?: number;
  notificationsContent?: ReactNode;
  profileContent?: ReactNode;
  openMenu?: string | null;
  onToggleMenu?: (key: "notifications" | "profile") => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState({ name: "Propietario", role: "Propietario", company: "" });
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: p } = await supabase.from("profiles").select("display_name, account_type").eq("id", user.id).maybeSingle();
      const { data: m } = await supabase.from("company_memberships").select("role, company_id").eq("user_id", user.id).eq("is_active", true).maybeSingle();
      let company = "";
      if (m?.company_id) {
        const { data: c } = await supabase.from("companies").select("name").eq("id", m.company_id).maybeSingle();
        company = c?.name ?? "";
      }
      if (!active) return;
      setProfile({
        name: p?.display_name?.trim() || "Propietario",
        role: m?.role === "owner" ? "Propietario" : m?.role === "admin" ? "Administrador" : "Miembro",
        company,
      });
    })();
    return () => { active = false; };
  }, []);

  async function signOut() {
    const supabase = getSupabaseBrowserClient();
    await supabase?.auth.signOut();
    router.replace("/");
    router.refresh();
  }

  function isActive(href: string): boolean {
    if (href === "/panel") return pathname === "/panel";
    return pathname.startsWith(href);
  }

  return (
    <>
      <aside
        className={`d-sidebar ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "is-mobile-open" : ""}`}
        aria-label="Navegación principal"
      >
        <div className="d-sidebar-head">
          <Link href="/panel" className="d-brand" aria-label="LOGÍSTICA A&C — Panel" onClick={() => setMobileOpen(false)}>
            <span className="d-brand-mark">A&amp;C</span>
            <span className="d-sidebar-brand-text">
              <span className="d-brand-title">LOGÍSTICA A&amp;C</span>
              <span className="d-brand-tag">CONEXIÓN EXACTA, ENTREGA PERFECTA</span>
            </span>
          </Link>
        </div>

        <nav className="d-sidebar-nav" aria-label="Secciones">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`d-sidebar-link ${active ? "is-active" : ""}`}
                aria-current={active ? "page" : undefined}
                title={collapsed ? item.label : undefined}
                onClick={() => setMobileOpen(false)}
              >
                <Icon size={18} aria-hidden="true" />
                <span className="d-sidebar-link-text">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="d-sidebar-foot">
          {onToggleMenu && notificationsContent !== undefined ? (
            <div className="d-menu-wrap d-sidebar-menu">
              <button
                type="button"
                className="d-sidebar-link"
                onClick={() => onToggleMenu("notifications")}
                aria-haspopup="true"
                aria-expanded={openMenu === "notifications"}
                aria-label={`Notificaciones${unreadCount ? ` (${unreadCount} sin leer)` : ""}`}
              >
                <Bell size={18} aria-hidden="true" />
                <span className="d-sidebar-link-text">Notificaciones</span>
                {unreadCount > 0 && <span className="d-notif-badge">{unreadCount}</span>}
              </button>
              {openMenu === "notifications" && notificationsContent}
            </div>
          ) : (
            <div className="d-sidebar-link d-sidebar-notif" aria-label={`Notificaciones${unreadCount ? ` (${unreadCount} sin leer)` : ""}`}>
              <Bell size={18} aria-hidden="true" />
              <span className="d-sidebar-link-text">Notificaciones</span>
              {unreadCount > 0 && <span className="d-notif-badge">{unreadCount}</span>}
            </div>
          )}

          {onToggleMenu && profileContent !== undefined ? (
            <div className="d-menu-wrap d-sidebar-menu">
              <button
                type="button"
                className="d-sidebar-link"
                onClick={() => onToggleMenu("profile")}
                aria-haspopup="true"
                aria-expanded={openMenu === "profile"}
                aria-label="Abrir menú de usuario"
              >
                <span className="d-avatar">{getInitials(profile.name)}</span>
                <span className="d-sidebar-profile-text">
                  <span className="d-sidebar-profile-name">{profile.name}</span>
                  <span className="d-sidebar-profile-role">{profile.role}{profile.company ? ` · ${profile.company}` : ""}</span>
                </span>
              </button>
              {openMenu === "profile" && profileContent}
            </div>
          ) : (
            <div className="d-sidebar-profile">
              <span className="d-avatar">{getInitials(profile.name)}</span>
              <div className="d-sidebar-profile-text">
                <span className="d-sidebar-profile-name">{profile.name}</span>
                <span className="d-sidebar-profile-role">{profile.role}{profile.company ? ` · ${profile.company}` : ""}</span>
              </div>
            </div>
          )}

          <ThemeToggle />

          <button type="button" className="d-sidebar-link is-signout" onClick={signOut}>
            <LogOut size={18} aria-hidden="true" />
            <span className="d-sidebar-link-text">Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {mobileOpen && <div className="d-sidebar-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" />}

      <button
        type="button"
        className="d-sidebar-toggle"
        onClick={() => (window.innerWidth < 960 ? setMobileOpen((v) => !v) : setCollapsed((v) => !v))}
        aria-label={collapsed ? "Expandir barra lateral" : "Colapsar barra lateral"}
      >
        {mobileOpen ? <X size={20} /> : <Menu size={20} />}
      </button>
    </>
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "AD";
}
