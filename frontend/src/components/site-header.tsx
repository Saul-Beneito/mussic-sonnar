"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { User } from "@/lib/types";
import { stopPreview } from "./boton-preview";
import { ControlVolumen } from "./control-volumen";
import { FotoPerfil } from "./foto-perfil";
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

// En el móvil caben cinco: cuatro a la vista y el resto dentro de «Más»
const MOBILE_MAIN = ["/", "/descubrir", "/favoritos", "/amigos"];
const MORE_ICON = "M5 12h.01M12 12h.01M19 12h.01";
const SETTINGS = { href: "/ajustes", label: "Ajustes", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1" };

function Icono({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

// Barra inferior del móvil: cuatro secciones y «Más», que abre un panel con las demás
function MenuMovil({ pathname, user }: { pathname: string; user: User | null }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(pathname);
  // Al cambiar de página, el panel se cierra
  if (from !== pathname) {
    setFrom(pathname);
    setOpen(false);
  }
  const main = navItems.filter((i) => MOBILE_MAIN.includes(i.href));
  const more = [...navItems.filter((i) => !MOBILE_MAIN.includes(i.href)), ...(user && !user.isGuest ? [SETTINGS] : [])];
  const inMore = more.some((i) => isActive(pathname, i.href));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const tab = (active: boolean) =>
    `relative flex w-full flex-col items-center gap-1 pt-2 pb-2.5 text-[11px] font-medium transition-colors ${active ? "text-accent-soft" : "text-muted hover:text-foreground"}`;
  const marca = (active: boolean) => active && <motion.span layoutId="nav-movil" className="absolute top-0 h-0.5 w-8 rounded-full bg-accent-soft" transition={{ type: "spring", stiffness: 420, damping: 34 }} />;

  return (
    <>
      <AnimatePresence>
        {open && (
          <>
            <motion.button
              type="button"
              aria-label="Cerrar el menú"
              onClick={() => setOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] lg:hidden"
            />
            <motion.div
              id="menu-mas"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-50 rounded-2xl border border-line bg-surface p-2 shadow-[0_-12px_40px_-12px] shadow-black lg:hidden"
            >
              <ul className="grid grid-cols-1 gap-1">
                {more.map((item) => {
                  const active = isActive(pathname, item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setOpen(false)}
                        className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm transition-colors ${active ? "bg-accent/15 text-accent-soft" : "hover:bg-white/5"}`}
                      >
                        <Icono d={item.icon} />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" aria-label="Principal (móvil)">
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {main.map((item) => {
            const active = !open && isActive(pathname, item.href);
            return (
              <li key={item.href}>
                <Link href={item.href} aria-current={active ? "page" : undefined} className={tab(active)}>
                  {marca(active)}
                  <Icono d={item.icon} />
                  {item.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" aria-expanded={open} aria-controls="menu-mas" onClick={() => setOpen(!open)} className={tab(open || inMore)}>
              {marca(open || inMore)}
              <Icono d={MORE_ICON} className="h-5 w-5 [stroke-width:3]" />
              Más
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}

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
                className={`flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border text-xs font-medium transition-colors ${isActive(pathname, "/ajustes") ? "border-accent text-accent-soft" : "border-line text-muted hover:border-accent/60 hover:text-foreground"}`}
              >
                <FotoPerfil avatar={user.avatar} seed={user.id} fallback={initials(user)} className="h-full w-full" />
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

      <MenuMovil pathname={pathname} user={user} />
    </>
  );
}
