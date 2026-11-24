"use client";

import { useState, useSyncExternalStore } from "react";
import { TARGETS, fileName, saveTarget, savedTarget, searchLink, toCsv, toText, type Target } from "@/lib/exportar";
import type { PlaylistItem } from "@/lib/types";

const noop = () => () => undefined;
const step = "grid h-6 w-6 shrink-0 place-items-center rounded-full border border-accent/50 text-xs text-accent-soft";

// Llevar la playlist a Spotify, Apple Music o YouTube Music
export function LlevarA({ name, items }: { name: string; items: PlaylistItem[] }) {
  const remembered = useSyncExternalStore(noop, savedTarget, () => null);
  const [chosen, setChosen] = useState<Target | null>(null);
  const [copied, setCopied] = useState<"ok" | "error" | null>(null);
  const target = chosen ?? remembered ?? "spotify";
  const label = TARGETS.find((t) => t.id === target)!.label;

  function pick(t: Target) {
    setChosen(t);
    saveTarget(t);
  }

  function download() {
    const url = URL.createObjectURL(new Blob([toCsv(name, items)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName(name);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(toText(items));
      setCopied("ok");
    } catch {
      setCopied("error");
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-accent/40 bg-accent/[0.07] p-5 sm:p-6">
      <h2 className="font-semibold">Llevar a…</h2>
      <div role="group" aria-label="Servicio" className="mt-3 flex flex-wrap gap-2">
        {TARGETS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={target === t.id}
            onClick={() => pick(t.id)}
            className={`rounded-full border px-4 py-1.5 text-sm transition ${target === t.id ? "border-accent bg-accent/25" : "border-line text-foreground/85 hover:border-accent/60"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <h3 className="mt-6 text-sm font-medium">Toda la playlist</h3>
      <ol className="mt-3 space-y-3 text-sm">
        <li className="flex gap-3">
          <span className={step}>1</span>
          <span>
            <button type="button" onClick={download} className="text-accent-soft hover:underline">
              Descarga el archivo de la playlist
            </button>{" "}
            (CSV) o{" "}
            <button type="button" onClick={copy} className="text-accent-soft hover:underline">
              copia la lista como texto
            </button>
            .{" "}
            <span role="status" className="text-muted">
              {copied === "ok" ? "Copiada." : copied === "error" ? "Tu navegador no deja copiar: usa el archivo." : ""}
            </span>
          </span>
        </li>
        <li className="flex gap-3">
          <span className={step}>2</span>
          <span>
            Abre{" "}
            <a href="https://www.tunemymusic.com/transfer" target="_blank" rel="noreferrer" className="text-accent-soft hover:underline">
              TuneMyMusic
            </a>{" "}
            (o{" "}
            <a href="https://soundiiz.com/" target="_blank" rel="noreferrer" className="text-accent-soft hover:underline">
              Soundiiz
            </a>
            ), elige como origen «Subir archivo» y sube el CSV, o pega el texto.
          </span>
        </li>
        <li className="flex gap-3">
          <span className={step}>3</span>
          <span>Elige {label} como destino. Crearán la playlist en tu cuenta. Son webs ajenas a Mussic Sonnar y su versión gratis tiene un máximo de canciones.</span>
        </li>
      </ol>

      <details className="mt-6">
        <summary className="cursor-pointer text-sm font-medium">Canción a canción</summary>
        <p className="mt-2 text-xs text-muted">Cada enlace abre el buscador de {label} con esa canción, para añadirla tú.</p>
        <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
          {items.map((i) => (
            <li key={i.id} className="truncate">
              <a href={searchLink(target, i)} target="_blank" rel="noreferrer" className="hover:text-accent-soft">
                {i.name} <span className="text-muted">· {i.artistName}</span> <span aria-hidden="true">↗</span>
                <span className="sr-only"> (buscar en {label})</span>
              </a>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
