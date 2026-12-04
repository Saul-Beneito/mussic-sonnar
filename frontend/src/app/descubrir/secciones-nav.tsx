"use client";

import { useEffect, useState } from "react";

export interface Seccion {
  id: "artistas" | "canciones" | "albumes" | "mas";
  label: string;
  count?: number;
}

const ICONS: Record<Seccion["id"], string> = {
  // Persona con micrófono, nota musical y disco
  artistas: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m-7 9c0-3.3 3.1-6 7-6s7 2.7 7 6M17 4l3 3m-1.5-4.5L21 5l-4 4-2.5-2.5z",
  canciones: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0m11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  mas: "M12 5v14M5 12h14",
  albumes: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 6.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5",
};

// Índice de secciones de Descubrir: se queda fijo arriba y resalta la sección que estás viendo.
export function SeccionesNav({ secciones }: { secciones: Seccion[] }) {
  const [active, setActive] = useState<Seccion["id"]>(secciones[0]?.id ?? "artistas");

  // La sección activa es la última cuyo principio ya ha pasado por debajo del menú
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      let current: Seccion["id"] | undefined = secciones[0]?.id;
      for (const sec of secciones) {
        const el = document.getElementById(sec.id);
        if (el && el.getBoundingClientRect().top <= 180) current = sec.id;
      }
      // Al llegar al final de la página, la última sección
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = secciones.at(-1)?.id;
      if (current) setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [secciones]);

  return (
    <nav aria-label="Secciones" className="sticky top-16 z-20 -mx-4 mb-10 bg-background/85 px-4 py-3 backdrop-blur sm:mx-0 sm:px-0">
      <ul className="grid gap-2" style={{ gridTemplateColumns: `repeat(${secciones.length}, minmax(0, 1fr))` }}>
        {secciones.map((s) => {
          const on = s.id === active;
          return (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                onClick={() => setActive(s.id)}
                aria-current={on ? "true" : undefined}
                className={`flex flex-col items-center justify-center gap-1 rounded-2xl border px-1 py-2 text-xs font-medium transition sm:flex-row sm:gap-3 sm:px-3 sm:py-3.5 sm:text-sm ${
                  on
                    ? "border-accent/70 bg-accent/20 text-foreground shadow-[0_0_24px_-10px] shadow-accent"
                    : "border-line bg-surface text-muted hover:border-accent/40 hover:text-foreground"
                }`}
              >
                <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 ${on ? "text-accent-soft" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={ICONS[s.id]} />
                </svg>
                <span className="whitespace-nowrap">{s.label}</span>
                {s.count !== undefined && (
                  <span className={`hidden rounded-full px-2 py-0.5 text-xs tabular-nums sm:inline ${on ? "bg-accent/30 text-accent-soft" : "bg-white/5"}`}>{s.count}</span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
