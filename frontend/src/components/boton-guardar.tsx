"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/api-client";
import { apuntar, cambioDe, claveDe, olvidar, SIN_ID, suscribir, type SaveList } from "@/lib/guardados";
import type { SavedItem } from "@/lib/types";
import { BotonPlaylist } from "./boton-playlist";

export const LIKED_EVENT = "mussic:liked";
export interface LikedDetail {
  kind: string;
  name: string;
  artistName: string;
  origin: HTMLElement | null;
}

// Algo se ha guardado o quitado (`id` nulo) con un corazón
export const SAVED_EVENT = "mussic:saved";
export interface SavedDetail {
  list: SaveList;
  kind: string;
  name: string;
  artistName?: string;
  id: string | null;
}

// favorites: corazón de toda la web · tastes: "+" · likes: corazón de Explorar, que guarda en gustos y en favoritos
export type { SaveList };

// Me gusta y no me gusta se excluyen: cuando se marca uno, el otro botón del mismo elemento se desmarca
const OPINION_EVENT = "mussic:opinion";
interface OpinionDetail {
  key: string;
  value: "like" | "dislike";
}

// ---- "No me gusta" guardados: se piden una vez y los comparten todos los botones de la página ----
let dislikes = new Map<string, string>(); // clave → id
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
function loadDislikes() {
  loading ??= api<{ items: SavedItem[] }>("/me/dislikes")
    .then(({ items }) => {
      dislikes = new Map(items.map((d) => [claveDe(d.kind, d.name, d.artistName ?? undefined), d.id]));
      notify();
    })
    .catch(() => {
      loading = null; // sin sesión todavía o backend caído: se reintentará
    });
  return loading;
}
function setDislike(key: string, id: string | null) {
  dislikes = new Map(dislikes);
  if (id) dislikes.set(key, id);
  else dislikes.delete(key);
  notify();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const emptyDislikes = new Map<string, string>();

// Al entrar, salir o borrar la cuenta: lo marcado era de otra persona
export function olvidarSesion() {
  olvidar();
  dislikes = new Map();
  loading = null;
  notify();
}

// Botón de corazón (favoritos o me gusta) o de "+" (gustos). Guarda o quita en el backend.
// Con las canciones va también el de añadir a una playlist (en móvil solo si `playlist="siempre"`, no cabe).
// Con los favoritos va al lado el botón de "no me gusta" (salvo `noMeGusta={false}`).
// Sin sesión, lleva a iniciar sesión y vuelve a la misma página.
export function BotonGuardar(props: {
  list: SaveList;
  kind: string;
  name: string;
  artistName?: string;
  savedId?: string | null;
  loggedIn: boolean;
  size?: "sm" | "md";
  noMeGusta?: boolean;
  playlist?: "siempre" | "no";
}) {
  if (props.list !== "tastes" && props.noMeGusta !== false) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5">
        {props.kind === "TRACK" && props.artistName && props.playlist !== "no" && (
          <BotonPlaylist name={props.name} artist={props.artistName} size={props.size} className={props.playlist === "siempre" ? "grid" : "hidden sm:grid"} />
        )}
        <Corazon {...props} />
        <NoMeGusta kind={props.kind} name={props.name} artistName={props.artistName} loggedIn={props.loggedIn} size={props.size} />
      </span>
    );
  }
  return <Corazon {...props} />;
}

function Corazon({
  list,
  kind,
  name,
  artistName,
  savedId: initialId,
  loggedIn,
  size = "md",
}: {
  list: SaveList;
  kind: string;
  name: string;
  artistName?: string;
  savedId?: string | null;
  loggedIn: boolean;
  size?: "sm" | "md";
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const key = claveDe(kind, name, artistName);
  // Lo marcado en cualquier página manda sobre lo que trajo esta
  const cambio = useSyncExternalStore(
    suscribir,
    () => cambioDe(list, key),
    () => undefined,
  );
  const savedId = cambio === undefined ? (initialId ?? null) : cambio;

  // Si se marca "no me gusta" en este mismo elemento, el corazón de favoritos se vacía solo (ver NoMeGusta);
  // con los de Explorar hay que quitarlo también de los gustos.
  useEffect(() => {
    if (list !== "likes") return;
    const on = (e: Event) => {
      const d = (e as CustomEvent<OpinionDetail>).detail;
      if (d.key !== key || d.value !== "dislike") return;
      if (savedId) {
        apuntar(list, key, null);
        api(`/me/likes/${savedId}`, { method: "DELETE" })
          .then(() => window.dispatchEvent(new CustomEvent<SavedDetail>(SAVED_EVENT, { detail: { list, kind, name, artistName, id: null } })))
          .catch(() => apuntar("tastes", key, savedId));
      }
    };
    window.addEventListener(OPINION_EVENT, on);
    return () => window.removeEventListener(OPINION_EVENT, on);
  }, [key, list, savedId, kind, name, artistName]);

  const saved = savedId !== null;
  const what = list === "favorites" ? "favoritos" : "tus gustos";
  const label = saved ? `Quitar ${name} de ${what}` : `Añadir ${name} a ${what}`;

  const announce = (id: string | null) => window.dispatchEvent(new CustomEvent<SavedDetail>(SAVED_EVENT, { detail: { list, kind, name, artistName, id } }));

  async function toggle() {
    if (!loggedIn) {
      router.push(`/login?next=${encodeURIComponent(pathname + window.location.search)}`);
      return;
    }
    setBusy(true);
    setError(false);
    try {
      if (saved) {
        // Marcado desde Explorar: se busca su id de favorito
        const id = savedId === SIN_ID ? (await api<{ items: SavedItem[] }>("/me/favorites")).items.find((f) => claveDe(f.kind, f.name, f.artistName) === key)?.id : savedId;
        if (id) await api(`/me/${list}/${id}`, { method: "DELETE" });
        apuntar(list, key, null);
        announce(null);
      } else {
        const { item } = await api<{ item: SavedItem }>(`/me/${list}`, { body: { kind, name, artistName } });
        apuntar(list, key, item.id);
        announce(item.id);
        // Avisa al recuadro de sugerencias que haya justo debajo de este elemento (ver sugerencias-tras.tsx).
        // La página no se recarga: lo que te gusta se queda donde está, con el corazón lleno.
        if (list !== "tastes") {
          window.dispatchEvent(new CustomEvent<OpinionDetail>(OPINION_EVENT, { detail: { key, value: "like" } }));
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
      {list !== "tastes" ? (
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

// Pulgar hacia abajo: "no me gusta". No se vuelve a recomendar y lo muy parecido baja en las
// recomendaciones. El elemento se atenúa en la página (regla en globals.css con data-nomegusta).
function NoMeGusta({ kind, name, artistName, loggedIn, size = "md" }: { kind: string; name: string; artistName?: string; loggedIn: boolean; size?: "sm" | "md" }) {
  const router = useRouter();
  const pathname = usePathname();
  const key = claveDe(kind, name, artistName);
  const map = useSyncExternalStore(
    subscribe,
    () => dislikes,
    () => emptyDislikes,
  );
  const id = map.get(key) ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (loggedIn) void loadDislikes();
  }, [loggedIn]);

  // Si se da me gusta a este mismo elemento, deja de constar como "no me gusta"
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<OpinionDetail>).detail;
      if (d.key === key && d.value === "like" && dislikes.has(key)) setDislike(key, null);
    };
    window.addEventListener(OPINION_EVENT, on);
    return () => window.removeEventListener(OPINION_EVENT, on);
  }, [key]);

  const active = id !== null;
  const label = active ? `Quitar «no me gusta» de ${name}` : `No me gusta ${name}: no lo recomendaremos más`;

  async function toggle() {
    if (!loggedIn) {
      router.push(`/login?next=${encodeURIComponent(pathname + window.location.search)}`);
      return;
    }
    setBusy(true);
    setError(false);
    try {
      if (active) {
        await api(`/me/dislikes/${id}`, { method: "DELETE" });
        setDislike(key, null);
      } else {
        const { item } = await api<{ item: SavedItem }>("/me/dislikes", { body: { kind, name, artistName } });
        setDislike(key, item.id);
        apuntar("favorites", key, null); // el backend ya lo ha quitado de favoritos
        window.dispatchEvent(new CustomEvent<OpinionDetail>(OPINION_EVENT, { detail: { key, value: "dislike" } }));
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
      type="button"
      data-nomegusta={active ? "true" : undefined}
      onClick={toggle}
      disabled={busy}
      aria-pressed={active}
      aria-label={label}
      title={error ? "No se pudo guardar. Prueba de nuevo." : label}
      className={`grid ${dim} shrink-0 place-items-center rounded-full border backdrop-blur transition disabled:opacity-60 ${
        error
          ? "border-red-400/60 text-red-300"
          : active
            ? "border-red-400/70 bg-red-500/20 text-red-300"
            : "border-line bg-black/40 text-muted hover:border-red-400/50 hover:text-foreground"
      }`}
    >
      <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 4h9.5a2 2 0 0 1 2 1.6l1.4 7A2 2 0 0 1 18 15h-5l.8 3.6A1.8 1.8 0 0 1 12 21l-5-6V4z" />
        <path d="M7 4H4v11h3" fill="none" />
      </svg>
    </button>
  );
}
