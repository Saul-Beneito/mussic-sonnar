"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api } from "@/lib/api-client";
import { plain } from "@/lib/genres";
import { IDIOMAS, idiomasTexto } from "@/lib/idiomas";
import { inputClass } from "./ui";

// Fichas para elegir idiomas: "Todos" o los que se quiera
export function FichasIdiomas({ value, onChange }: { value: string[]; onChange: (codes: string[]) => void }) {
  const [query, setQuery] = useState("");
  const q = plain(query);
  const chip = (active: boolean) =>
    `rounded-full border px-4 py-1.5 text-sm transition ${active ? "border-accent bg-accent/25 text-foreground" : "border-line text-foreground/85 hover:border-accent/60"}`;
  // Los elegidos se ven siempre, aunque no coincidan con la búsqueda
  const visible = IDIOMAS.filter((i) => !q || plain(i.label).includes(q) || value.includes(i.code));
  return (
    <div>
      <label className="block max-w-xs">
        <span className="sr-only">Buscar un idioma</span>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Busca un idioma…" autoComplete="off" className={inputClass} />
      </label>
      <div role="group" aria-label="Idiomas" className="mt-4 flex flex-wrap gap-2">
        <button type="button" aria-pressed={value.length === 0} onClick={() => onChange([])} className={chip(value.length === 0)}>
          Todos
        </button>
        {visible.map((i) => {
          const on = value.includes(i.code);
          return (
            <button key={i.code} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((c) => c !== i.code) : [...value, i.code])} className={chip(on)}>
              {on && <span aria-hidden="true">✓ </span>}
              {i.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Selector que guarda en el perfil y vuelve a pedir las recomendaciones
export function SelectorIdiomas({ initial, className = "" }: { initial: string[]; className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startTransition] = useTransition();
  const changed = [...value].sort().join() !== [...saved].sort().join();

  async function apply() {
    setBusy(true);
    setError(null);
    try {
      await api("/me/settings", { method: "PATCH", body: { languages: value } });
      setSaved(value);
      setOpen(false);
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setValue(saved);
          }}
          className="inline-flex items-center gap-2 rounded-full border border-accent/50 px-4 py-2 text-sm hover:border-accent hover:bg-accent/10"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.400-3.800 9c-2.500-2.600-3.800-5.600-3.800-9s1.300-6.400 3.800-9" />
          </svg>
          <span>
            Idiomas: <strong className="font-semibold">{idiomasTexto(saved)}</strong>
          </span>
          <span aria-hidden="true">{open ? "▴" : "▾"}</span>
        </button>
        <span role="status" className="text-sm text-muted">
          {refreshing ? "Buscando recomendaciones en esos idiomas…" : ""}
        </span>
      </div>
      {open && (
        <div className="mt-3 rounded-2xl border border-line bg-surface p-5">
          <p className="mb-4 text-sm text-muted">¿En qué idiomas escuchas música? Solo te recomendaremos artistas y canciones de los que marques.</p>
          <FichasIdiomas value={value} onChange={setValue} />
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy || !changed} onClick={apply} className="rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-white hover:bg-accent-strong disabled:opacity-60">
              {busy ? "Guardando…" : "Aplicar"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-line px-5 py-2.5 text-sm hover:border-accent/60">
              Cancelar
            </button>
            {error && (
              <p role="alert" className="text-sm text-red-300">
                {error}
              </p>
            )}
          </div>
          <p className="mt-4 text-xs text-muted">El idioma se deduce de los títulos de las canciones y acierta casi siempre. Lo que no se sabe en qué idioma está no sale si eliges alguno.</p>
        </div>
      )}
    </div>
  );
}
