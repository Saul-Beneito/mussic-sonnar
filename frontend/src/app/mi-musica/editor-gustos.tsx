"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { inputClass } from "@/components/ui";
import { api } from "@/lib/api-client";
import { olvidar } from "@/lib/guardados";
import { artistHref, itemKey, type SearchResults, type Taste, type TasteKind } from "@/lib/types";

interface Option {
  kind: TasteKind;
  name: string;
  artistName?: string;
  detail: string;
}

const groups: { kind: TasteKind; title: string; empty: string }[] = [
  { kind: "ARTIST", title: "Artistas", empty: "Aún no has elegido artistas." },
  { kind: "TRACK", title: "Canciones", empty: "Aún no has elegido canciones." },
  { kind: "GENRE", title: "Géneros", empty: "Aún no has elegido géneros." },
];

const kindLabel: Record<TasteKind, string> = { ARTIST: "Artista", TRACK: "Canción", GENRE: "Género" };

// Gustos de referencia: se buscan en Deezer y se guardan en tu cuenta al momento.
export function EditorGustos({ initial }: { initial: Taste[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<Option[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const [busyAll, setBusyAll] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const saved = new Set(items.map((t) => `${t.kind}|${itemKey(t.name, t.artistName)}`));
  const visible = query.trim().length < 2 ? [] : options.filter((o) => !saved.has(`${o.kind}|${itemKey(o.name, o.artistName)}`));

  // Busca mientras escribes (espera 350 ms desde la última tecla)
  useEffect(() => {
    const q = query.trim();
    // Con menos de 2 letras no se busca (la lista no se muestra)
    if (q.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await api<SearchResults>(`/music/search?q=${encodeURIComponent(q)}`);
        if (cancelled) return;
        setError(null);
        setOptions([
          ...r.artists.slice(0, 4).map((a) => ({ kind: "ARTIST" as const, name: a.name, detail: "Artista" })),
          ...r.tracks.slice(0, 4).map((t) => ({ kind: "TRACK" as const, name: t.name, artistName: t.artist, detail: t.artist })),
          ...r.genres.slice(0, 4).map((g) => ({ kind: "GENRE" as const, name: g, detail: "Género" })),
        ]);
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  // Cierra la lista al hacer clic fuera
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  async function add(o: Option) {
    setError(null);
    try {
      const { item } = await api<{ item: Taste }>("/me/tastes", { body: { kind: o.kind, name: o.name, artistName: o.artistName } });
      setItems((list) => (list.some((t) => t.id === item.id) ? list : [...list, item]));
      setQuery("");
      setOpen(false);
      olvidar("tastes");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(t: Taste) {
    setItems((list) => list.filter((x) => x.id !== t.id));
    try {
      await api(`/me/tastes/${t.id}`, { method: "DELETE" });
      olvidar("tastes");
      router.refresh();
    } catch (err) {
      setItems((list) => [...list, t]);
      setError((err as Error).message);
    }
  }

  async function removeAll() {
    setBusyAll(true);
    setError(null);
    try {
      await api("/me/tastes/all", { method: "DELETE" });
      setItems([]);
      setConfirmAll(false);
      olvidar("tastes");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyAll(false);
    }
  }

  return (
    <div>
      <div ref={boxRef} className="relative max-w-xl">
        <label htmlFor="gustos" className="sr-only">
          Buscar un artista, una canción o un género
        </label>
        <input
          id="gustos"
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && visible[0]) {
              e.preventDefault();
              add(visible[0]);
            }
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder="Busca un artista, una canción o un género…"
          className={inputClass}
          autoComplete="off"
          role="combobox"
          aria-expanded={open && visible.length > 0}
          aria-controls="gustos-opciones"
        />
        {searching && <span className="absolute top-1/2 right-4 -translate-y-1/2 text-xs text-muted">Buscando…</span>}
        {open && query.trim().length >= 2 && !searching && visible.length > 0 && (
          <ul id="gustos-opciones" className="absolute z-20 mt-2 max-h-96 w-full overflow-auto rounded-xl border border-line bg-surface shadow-xl">
            {visible.map((o) => (
              <li key={`${o.kind}|${o.artistName}|${o.name}`}>
                <button type="button" onClick={() => add(o)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-accent/15">
                  <span className="w-16 shrink-0 text-[11px] tracking-wider text-accent-soft uppercase">{kindLabel[o.kind]}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {o.name}
                    {o.kind === "TRACK" && <span className="text-muted"> · {o.detail}</span>}
                  </span>
                  <span className="text-muted" aria-hidden="true">
                    +
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {open && query.trim().length >= 2 && !searching && options.length === 0 && !error && (
          <p className="absolute z-20 mt-2 w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted shadow-xl">
            No hemos encontrado nada con «{query.trim()}».
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-300">
          {error}
        </p>
      )}

      <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-3">
        {groups.map((g) => {
          const list = items.filter((t) => t.kind === g.kind);
          return (
            <div key={g.kind}>
              <h3 className="mb-3 text-sm font-medium">
                {g.title} <span className="text-muted">({list.length})</span>
              </h3>
              {list.length === 0 ? (
                <p className="text-sm text-muted">{g.empty}</p>
              ) : (
                <ul className="flex flex-wrap gap-2" aria-label={`Tus ${g.title.toLowerCase()}`}>
                  <AnimatePresence initial={false}>
                    {list.map((t) => (
                      <motion.li
                        key={t.id}
                        layout
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        className="inline-flex max-w-full items-center rounded-full border border-accent/50 text-sm"
                      >
                        {t.kind === "GENRE" ? (
                          <span className="truncate py-1.5 pl-4 capitalize">{t.name}</span>
                        ) : (
                          <Link href={artistHref(t.artistName ?? t.name)} className="truncate py-1.5 pl-4 hover:text-accent-soft">
                            {t.name}
                            {t.artistName && <span className="text-muted"> · {t.artistName}</span>}
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => remove(t)}
                          className="shrink-0 rounded-full px-3 py-1.5 text-muted hover:text-foreground"
                          aria-label={`Quitar ${t.name}`}
                        >
                          ×
                        </button>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {items.length > 0 && (
        <div className="mt-8 flex flex-wrap items-center gap-3 text-sm">
          {confirmAll ? (
            <>
              <span>¿Quitar tus {items.length} gustos? Tus favoritos y tus escuchas se quedan.</span>
              <button
                type="button"
                disabled={busyAll}
                onClick={removeAll}
                className="rounded-full border border-red-400/40 px-4 py-1.5 text-red-300 hover:bg-red-400/10 disabled:opacity-60"
              >
                {busyAll ? "Quitando…" : "Sí, quitar todos"}
              </button>
              <button
                type="button"
                disabled={busyAll}
                onClick={() => setConfirmAll(false)}
                className="rounded-full border border-line px-4 py-1.5 hover:border-accent/60 disabled:opacity-60"
              >
                Cancelar
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmAll(true)} className="rounded-full border border-line px-4 py-1.5 text-muted hover:border-red-400/40 hover:text-red-300">
              Quitar todos mis gustos
            </button>
          )}
        </div>
      )}
    </div>
  );
}
