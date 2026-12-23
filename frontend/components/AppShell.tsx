"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  ScanFace,
  School,
  Settings,
  ShieldCheck,
  TriangleAlert,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useApi } from "@/lib/hooks";
import { initials } from "@/lib/api";
import { useAuth, roleHome } from "@/components/providers";
import { cn } from "@/components/ui";

interface MetaResponse {
  institutionName: string;
  threshold: number;
}

const NAV = {
  admin: [
    { href: "/admin", label: "Overview", icon: LayoutDashboard },
    { href: "/admin/students", label: "Students", icon: Users },
    { href: "/admin/faculty", label: "Faculty & staff", icon: GraduationCap },
    { href: "/admin/classes", label: "Classes", icon: School },
    { href: "/admin/subjects", label: "Subjects", icon: BookOpen },
    { href: "/admin/timetable", label: "Timetable", icon: CalendarDays },
    { href: "/admin/sessions", label: "Lecture sessions", icon: ClipboardList },
    { href: "/admin/reports", label: "Attendance reports", icon: BarChart3 },
    { href: "/admin/shortage", label: "Shortage list", icon: TriangleAlert },
    { href: "/admin/audit", label: "Audit trail", icon: ShieldCheck },
    { href: "/admin/settings", label: "Settings", icon: Settings },
  ],
  teacher: [
    { href: "/teacher", label: "Overview", icon: LayoutDashboard },
    { href: "/teacher/sessions", label: "My lectures", icon: ClipboardList },
    { href: "/teacher/students", label: "My students", icon: Users },
    { href: "/teacher/timetable", label: "My timetable", icon: CalendarDays },
    { href: "/teacher/reports", label: "Subject reports", icon: BarChart3 },
    { href: "/teacher/shortage", label: "Shortage list", icon: TriangleAlert },
  ],
  student: [
    { href: "/student", label: "Overview", icon: LayoutDashboard },
    { href: "/student/attendance", label: "My attendance", icon: BarChart3 },
    { href: "/student/timetable", label: "My timetable", icon: CalendarDays },
    { href: "/student/profile", label: "My profile", icon: UserRound },
  ],
} as const;

function useActive() {
  const pathname = usePathname();
  return useCallback(
    (href: string) => {
      if (href === "/admin" || href === "/teacher" || href === "/student") {
        return pathname === href;
      }
      return pathname === href || pathname.startsWith(`${href}/`);
    },
    [pathname]
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const { data: meta } = useApi<MetaResponse>("/meta");
  const isActive = useActive();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const nav = useMemo(() => (user ? NAV[user.role] : []), [user]);
  const navLabel = useMemo(() => {
    const match = [...nav].sort((a, b) => b.href.length - a.href.length).find((item) => isActive(item.href));
    return match?.label || "Workspace";
  }, [nav, isActive]);

  const roleLabel =
    user?.role === "admin"
      ? "Administration"
      : user?.role === "teacher"
        ? "Faculty workspace"
        : "Student workspace";

  const institution = meta?.institutionName || "CampusAttend";
  const wordmark = institution.length > 28 ? "CampusAttend" : institution;

  const handleLogout = async () => {
    setSigningOut(true);
    await logout();
  };

  if (!user) return null;

  const sidebar = (
    <div className="sidebar-inner">
      <div className="brand">
        <div className="brand-mark">
          <ScanFace className="h-5 w-5" />
        </div>
        <div className="brand-copy">
          <span className="brand-name">{wordmark}</span>
          <span className="brand-subtitle">{roleLabel}</span>
        </div>
        <button className="sidebar-close" onClick={() => setOpen(false)} aria-label="Close menu">
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Primary navigation">
        <p className="nav-section-label">Workspace</p>
        {nav.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn("nav-link", active && "nav-link-active")}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="nav-icon" />
              <span>{item.label}</span>
              {active && <span className="nav-pip" />}
            </Link>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <Link href="/account" className={cn("sidebar-profile", pathname === "/account" && "sidebar-profile-active")}>
          <div className="avatar avatar-light">{initials(user.name)}</div>
          <div className="sidebar-profile-copy">
            <span className="sidebar-profile-name">{user.name}</span>
            <span className="sidebar-profile-email">{user.email}</span>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 opacity-60" />
        </Link>
        <button className="nav-link nav-link-logout" onClick={handleLogout} disabled={signingOut}>
          <LogOut className="nav-icon" />
          <span>{signingOut ? "Signing out…" : "Sign out"}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">{sidebar}</aside>

      {open && (
        <div className="mobile-drawer" role="presentation" onMouseDown={() => setOpen(false)}>
          <aside className="sidebar sidebar-mobile" onMouseDown={(event) => event.stopPropagation()}>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="menu-btn" onClick={() => setOpen(true)} aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <p className="topbar-role">{roleLabel}</p>
              <h2 className="topbar-title">{navLabel}</h2>
            </div>
          </div>
          <div className="topbar-right">
            <span className="secure-pill">
              <ShieldCheck className="h-3.5 w-3.5" />
              Secure session
            </span>
            <button
              className="topbar-user"
              onClick={() => router.push("/account")}
              aria-label="Open account settings"
            >
              <div className="avatar">{initials(user.name)}</div>
              <div className="topbar-user-copy">
                <span>{user.name}</span>
                <small>{user.role}</small>
              </div>
            </button>
          </div>
        </header>

        <main className="page-content">{children}</main>
        <footer className="app-footer">
          <span>
            {institution} · Attendance threshold {meta?.threshold ?? 75}%
          </span>
          <span>Signed in as {user.email}</span>
        </footer>
      </div>
    </div>
  );
}

export function PortalShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const requiredRole = pathname.startsWith("/admin")
    ? "admin"
    : pathname.startsWith("/teacher")
      ? "teacher"
      : pathname.startsWith("/student")
        ? "student"
        : null;

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (requiredRole && user.role !== requiredRole) {
      router.replace(roleHome(user.role));
    }
  }, [loading, user, requiredRole, router]);

  if (loading) {
    return (
      <div className="screen-loader">
        <div className="brand-mark large">
          <ScanFace className="h-6 w-6" />
        </div>
        <p>Preparing your workspace…</p>
      </div>
    );
  }

  if (!user) return null;
  if (requiredRole && user.role !== requiredRole) {
    return (
      <div className="screen-loader">
        <p>This area is not available for your role. Redirecting…</p>
      </div>
    );
  }

  return <AppShell>{children}</AppShell>;
}
