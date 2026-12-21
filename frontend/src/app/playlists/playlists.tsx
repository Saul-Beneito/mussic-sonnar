"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArtistImage } from "@/components/artist-image";
import { inputClass, SectionTitle } from "@/components/ui";
import { api } from "@/lib/api-client";
import type { PlaylistSummary } from "@/lib/types";

const GENERATORS = [
  { type: "hoy", title: "Para hoy", text: "25 canciones de tus recomendaciones y algunas de tus favoritas." },
  { type: "calma", title: "Tranquila", text: "Lo más calmado de lo que te recomendamos." },
  { type: "energia", title: "Con energía", text: "Para moverte, entrenar o salir." },
] as const;

export function Playlists({ items }: { items: PlaylistSummary[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function make(key: string, path: string, body: unknown) {
    setBusy(key);
    setError(null);
    try {
      const { id } = await api<{ id: string }>(path, { body });
      router.push(`/playlists/${id}`);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name")).trim();
    if (name) void make("crear", "/me/playlists", { name });
  }

  return (
    <>
      <section>
        <SectionTitle>Hazme una playlist</SectionTitle>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {GENERATORS.map((g) => (
            <button
              key={g.type}
              type="button"
              disabled={busy !== null}
              onClick={() => make(g.type, "/me/playlists/generate", { type: g.type })}
              className="rounded-2xl border border-line bg-surface p-5 text-left transition hover:border-accent/60 hover:bg-accent/[0.07] disabled:opacity-60"
            >
              <span className="block text-lg font-semibold tracking-tight">{g.title}</span>
              <span className="mt-1 block text-sm text-muted">{busy === g.type ? "Eligiendo canciones… puede tardar unos segundos." : g.text}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted">También puedes hacer una a partir de una canción: ábrela en cualquier playlist y pulsa «Más como esta».</p>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-300">
            {error}
          </p>
        )}
      </section>

      <section className="mt-12">
        <SectionTitle>Tus playlists</SectionTitle>
        <form onSubmit={create} className="mb-6 flex max-w-md gap-2">
          <label htmlFor="nombre-playlist" className="sr-only">
            Nombre de la playlist nueva
          </label>
          <input id="nombre-playlist" name="name" required maxLength={80} placeholder="Nombre de la playlist nueva…" autoComplete="off" className={inputClass} />
          <button type="submit" disabled={busy !== null} className="shrink-0 rounded-xl bg-accent px-5 text-sm font-medium text-white hover:bg-accent-strong disabled:opacity-60">
            Crear
          </button>
        </form>

        {items.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line p-8 text-center text-muted">Todavía no tienes playlists. Crea una o pide que te la hagamos.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {items.map((p) => (
              <li key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition hover:border-accent/60">
                <Link href={`/playlists/${p.id}`} className="block">
                  <Mosaico artists={p.artists} seed={p.id} />
                  <div className="px-4 pt-4 pb-3">
                    <h3 className="truncate font-semibold">{p.name}</h3>
                    <p className="mt-0.5 text-sm text-muted">{p.count === 1 ? "1 canción" : `${p.count} canciones`}</p>
                  </div>
                </Link>
                {p.count > 0 && (
                  <Link
                    href={`/playlists/${p.id}?exportar=1`}
                    aria-label={`Exportar «${p.name}»`}
                    className="mx-4 mb-4 flex items-center justify-center gap-2 rounded-full border border-line px-4 py-2 text-sm transition hover:border-accent/60 hover:bg-accent/[0.07]"
                  >
                    <IconoExportar /> Exportar
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export function IconoExportar() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
    </svg>
  );
}

// Portada: fotos de hasta 4 de sus artistas
export function Mosaico({ artists, seed }: { artists: string[]; seed: string }) {
  if (artists.length < 4) return <ArtistImage name={artists[0] ?? seed} className="aspect-square w-full" />;
  return (
    <div className="grid aspect-square grid-cols-2">
      {artists.slice(0, 4).map((a) => (
        <ArtistImage key={a} name={a} className="h-full w-full" />
      ))}
    </div>
  );
}
