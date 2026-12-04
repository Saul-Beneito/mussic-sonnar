"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import type { User } from "@/lib/types";
import { stopPreview } from "./boton-preview";
import { ControlVolumen } from "./control-volumen";
import { Logo } from "./logo";

export { Logo };

export const navItems: { href: string; label: string; icon: string }[] = [
  { href: "/", label: "Inicio", icon: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { href: "/descubrir", label: "Descubrir", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m3.5 5.5-2 5-5 2 2-5z" },
  { href: "/explorar", label: "Explorar", icon: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.3 15.3 20.5 20.5" },
  { href: "/mi-musica", label: "Mi Música", icon: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0m11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0" },
  { href: "/playlists", label: "Playlists", icon: "M4 7h11M4 12h7M4 17h7M17 12v8M13 16h8" },
  { href: "/favoritos", label: "Favoritos", icon: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10" },
  { href: "/amigos", label: "Amigos", icon: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c.6-3.5 3.2-5.5 6.5-5.5s5.9 2 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c1.9.7 3.2 2.5 3.5 5.2" },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

function initials(user: User) {
  const source = user.name?.trim() || user.email || "?";
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (user.name ? (parts[1]?.[0] ?? "") : "")).toUpperCase() || "?";
}

export function SiteHeader({ user }: { user: User | null }) {
  const pathname = usePathname();
  const tried = useRef(false);

  // Al cambiar de página se para el fragmento de canción que esté sonando
  useEffect(() => {
    stopPreview();
  }, [pathname]);

  // El invitado se crea normalmente en src/proxy.ts antes de pintar la página. Esto cubre el caso
  // raro de una cookie caducada: crea el invitado y recarga (como mucho una vez por minuto).
  useEffect(() => {
    if (user || tried.current) return;
    tried.current = true;
    try {
      const last = Number(sessionStorage.getItem("ms-guest-retry") ?? 0);
      if (Date.now() - last < 60_000) return;
      sessionStorage.setItem("ms-guest-retry", String(Date.now()));
    } catch {
      return;
    }
    fetch("/api/auth/guest", { method: "POST", credentials: "same-origin" })
      .then((res) => {
        if (res.ok) window.location.reload();
      })
      .catch(() => undefined);
  }, [user]);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:grid lg:grid-cols-[1fr_auto_1fr]">
          <Logo />
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Principal">
            {navItems.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative rounded-full px-3 py-2 text-sm whitespace-nowrap transition-colors xl:px-4 ${active ? "text-accent-soft" : "text-muted hover:text-foreground"}`}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-pill"
                      className="absolute inset-0 rounded-full bg-accent/12"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    />
                  )}
                  <span className="relative">{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="flex items-center gap-2 lg:justify-self-end">
            <ControlVolumen />
            {user?.isGuest ? (
              <div className="flex items-center gap-2">
                <span className="hidden text-xs text-muted sm:inline">Invitado</span>
                <Link
                  href="/registro"
                  className="rounded-full border border-accent/60 px-4 py-1.5 text-sm whitespace-nowrap text-accent-soft transition-colors hover:bg-accent/15 hover:text-foreground"
                >
                  Crear cuenta
                </Link>
              </div>
            ) : user ? (
              <Link
                href="/ajustes"
                aria-label={`Ajustes de la cuenta de ${user.name ?? user.email}`}
                title={user.name ?? user.email ?? undefined}
                className={`flex h-9 w-9 items-center justify-center rounded-full border text-xs font-medium transition-colors ${isActive(pathname, "/ajustes") ? "border-accent text-accent-soft" : "border-line text-muted hover:border-accent/60 hover:text-foreground"}`}
              >
                {initials(user)}
              </Link>
            ) : (
              <Link
                href="/login"
                className="rounded-full border border-accent/60 px-4 py-1.5 text-sm whitespace-nowrap text-accent-soft transition-colors hover:bg-accent/15 hover:text-foreground"
              >
                Entrar
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Barra inferior en móvil */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
        aria-label="Principal (móvil)"
      >
        <ul className="grid grid-cols-7">
          {navItems.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center gap-1 py-2.5 text-[10px] whitespace-nowrap ${active ? "text-accent-soft" : "text-muted"}`}
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
                    <path d={item.icon} />
                  </svg>
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
