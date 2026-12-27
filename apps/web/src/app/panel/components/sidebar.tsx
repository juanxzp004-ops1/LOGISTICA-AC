"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Package, Users, Building2, Wallet, BarChart3, ShieldCheck, Bell, LogOut, Menu, X } from "lucide-react";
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
  actorName,
  actorRole,
  companyName,
  unreadCount,
  onSignOut,
  onOpenNotifications,
}: {
  actorName: string;
  actorRole: "owner" | "admin";
  companyName: string;
  unreadCount: number;
  onSignOut: () => void;
  onOpenNotifications: () => void;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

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
          <Link href="/panel" className="d-brand" aria-label="LOGÍSTICA A&C — Dashboard" onClick={() => setMobileOpen(false)}>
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
          <button type="button" className="d-sidebar-link" onClick={onOpenNotifications} aria-label={`Notificaciones${unreadCount ? ` (${unreadCount} sin leer)` : ""}`}>
            <Bell size={18} aria-hidden="true" />
            <span className="d-sidebar-link-text">Notificaciones</span>
            {unreadCount > 0 && <span className="d-notif-badge">{unreadCount}</span>}
          </button>

          <div className="d-sidebar-profile">
            <span className="d-avatar">{getInitials(actorName)}</span>
            <div className="d-sidebar-profile-text">
              <span className="d-sidebar-profile-name">{actorName}</span>
              <span className="d-sidebar-profile-role">{actorRole === "owner" ? "Propietario" : "Administrador"} · {companyName}</span>
            </div>
          </div>

          <ThemeToggle />

          <button type="button" className="d-sidebar-link is-signout" onClick={onSignOut}>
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
