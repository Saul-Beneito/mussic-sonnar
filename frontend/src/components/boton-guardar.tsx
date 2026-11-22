"use client";

import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api } from "@/lib/api-client";
import type { SavedItem } from "@/lib/types";

export const LIKED_EVENT = "mussic:liked";
export interface LikedDetail {
  kind: string;
  name: string;
  artistName: string;
  origin: HTMLElement | null;
}

// Botón de corazón (favoritos) o de "+" (gustos). Guarda o quita en el backend.
// Sin sesión, lleva a iniciar sesión y vuelve a la misma página.
export function BotonGuardar({
  list,
  kind,
  name,
  artistName,
  savedId: initialId,
  loggedIn,
  size = "md",
}: {
  list: "favorites" | "tastes";
  kind: string;
  name: string;
  artistName?: string;
  savedId?: string | null;
  loggedIn: boolean;
  size?: "sm" | "md";
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [savedId, setSavedId] = useState(initialId ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  const saved = savedId !== null;
  const what = list === "favorites" ? "favoritos" : "tus gustos";
  const label = saved ? `Quitar ${name} de ${what}` : `Añadir ${name} a ${what}`;

  async function toggle() {
    if (!loggedIn) {
      router.push(`/login?next=${encodeURIComponent(pathname + window.location.search)}`);
      return;
    }
    setBusy(true);
    setError(false);
    try {
      if (saved) {
        await api(`/me/${list}/${savedId}`, { method: "DELETE" });
        setSavedId(null);
      } else {
        const { item } = await api<{ item: SavedItem }>(`/me/${list}`, { body: { kind, name, artistName } });
        setSavedId(item.id);
        // Avisa al recuadro de sugerencias que haya justo debajo de este elemento (ver sugerencias-tras.tsx).
        // La página no se recarga: lo que te gusta se queda donde está, con el corazón lleno.
        if (list === "favorites") {
          window.dispatchEvent(new CustomEvent<LikedDetail>(LIKED_EVENT, { detail: { kind, name, artistName: artistName ?? name, origin: button.current } }));
        }
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const dim = size === "sm" ? "h-8 w-8" : "h-10 w-10";
  return (
    <button
      ref={button}
      type="button"
      // Para que el recuadro "Porque te gusta…" sepa qué hay ya en la página y no lo repita
      data-guardar-kind={kind}
      data-guardar-name={name}
      data-guardar-artist={artistName ?? name}
      onClick={toggle}
      disabled={busy}
      aria-pressed={saved}
      aria-label={label}
      title={error ? "No se pudo guardar. Prueba de nuevo." : label}
      className={`grid ${dim} shrink-0 place-items-center rounded-full border backdrop-blur transition disabled:opacity-60 ${
        error
          ? "border-red-400/60 text-red-300"
          : saved
            ? "border-accent bg-accent/25 text-accent-soft"
            : "border-line bg-black/40 text-muted hover:border-accent/60 hover:text-foreground"
      }`}
    >
      {list === "favorites" ? (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          {saved ? <path d="m5 12.5 4.5 4.5L19 7.5" /> : <path d="M12 5v14M5 12h14" />}
        </svg>
      )}
    </button>
  );
}
