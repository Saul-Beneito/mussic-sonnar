"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// Escuchar la canción entera en otra app. Son búsquedas (no hace falta cuenta ni clave):
// cada servicio abre su resultado para "artista canción".
const SERVICES: { name: string; url: (q: string) => string }[] = [
  { name: "Spotify", url: (q) => `https://open.spotify.com/search/${encodeURIComponent(q)}` },
  { name: "YouTube Music", url: (q) => `https://music.youtube.com/search?q=${encodeURIComponent(q)}` },
  { name: "YouTube", url: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` },
  { name: "Apple Music", url: (q) => `https://music.apple.com/search?term=${encodeURIComponent(q)}` },
  { name: "Deezer", url: (q) => `https://www.deezer.com/search/${encodeURIComponent(q)}` },
];

const MENU_W = 192;
const MENU_H = 232;

export function BotonAbrirEn({ artist, track }: { artist: string; track: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const query = `${artist} ${track}`;

  // El menú va fuera de la fila (en <body>) para que no lo corte una tarjeta con overflow: hidden.
  // Se abre debajo del botón, o encima si no cabe.
  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const r = buttonRef.current.getBoundingClientRect();
    const below = r.bottom + 6 + MENU_H <= window.innerHeight;
    setPos({
      top: below ? r.bottom + 6 : Math.max(8, r.top - 6 - MENU_H),
      left: Math.min(Math.max(8, r.right - MENU_W), window.innerWidth - MENU_W - 8),
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    // Al hacer scroll solo se cierra si el botón se ha movido (el menú se quedaría flotando en otro sitio)
    const startTop = buttonRef.current?.getBoundingClientRect().top ?? 0;
    const onScroll = () => {
      if (Math.abs((buttonRef.current?.getBoundingClientRect().top ?? 0) - startTop) > 4) close();
    };
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("resize", close);
    menuRef.current?.querySelector("a")?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", close);
    };
  }, [open, pos]);

  const label = `Escuchar «${track}» entera en otra app`;
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full transition ${open ? "bg-accent/25 text-accent-soft" : "bg-white/5 text-foreground/80 hover:bg-accent/20 hover:text-foreground"}`}
      >
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
        </svg>
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`Abrir «${track}» en`}
            style={{ top: pos.top, left: pos.left, width: MENU_W }}
            className="fixed z-50 rounded-xl border border-line bg-surface p-1.5 text-sm shadow-xl"
          >
            <p className="px-3 pt-1.5 pb-1 text-xs text-muted">Escuchar entera en</p>
            {SERVICES.map((s) => (
              <a
                key={s.name}
                role="menuitem"
                href={s.url(query)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-accent/15 focus:bg-accent/15 focus:outline-none"
              >
                {s.name}
                <span className="text-muted" aria-hidden="true">
                  ↗
                </span>
              </a>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
