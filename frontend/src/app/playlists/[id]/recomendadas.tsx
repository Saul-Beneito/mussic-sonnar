"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArtistImage } from "@/components/artist-image";
import { BotonPreview } from "@/components/boton-preview";
import { api } from "@/lib/api-client";
import { artistHref, itemKey, type PlaylistItem } from "@/lib/types";

type Song = { name: string; artist: string };

// Recomendadas debajo de la playlist, como en Spotify: canciones parecidas a las que ya tiene, para añadirlas
// de una en una. «Ver otras» pide más sin repetir las ya enseñadas.
export function Recomendadas({ playlistId, items, onAdd }: { playlistId: string; items: PlaylistItem[]; onAdd: (songs: Song[]) => Promise<number | undefined> }) {
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const shown = useRef<Song[]>([]);
  const empty = items.length === 0;

  const fetchSongs = useCallback(async () => {
    try {
      const { items: found } = await api<{ items: Song[] }>(`/me/playlists/${playlistId}/suggestions`, { body: { skip: shown.current.slice(-200) } });
      shown.current = [...shown.current, ...found];
      setSongs(found);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [playlistId]);
  const load = () => {
    setSongs(null);
    setError(null);
    void fetchSongs();
  };

  // Se piden al abrir la playlist (y cuando pasa de vacía a tener canciones)
  useEffect(() => {
    if (!empty) void fetchSongs();
  }, [empty, fetchSongs]);

  if (empty) return null;
  const inList = new Set(items.map((i) => itemKey(i.name, i.artistName)));
  const visible = songs?.filter((s) => !inList.has(itemKey(s.name, s.artist))) ?? null;

  async function add(s: Song) {
    const k = itemKey(s.name, s.artist);
    setAdding(k);
    try {
      await onAdd([s]);
    } finally {
      setAdding(null);
    }
  }

  return (
    <section aria-labelledby="recomendadas" className="mt-12">
      <div className="mb-1 flex flex-wrap items-end justify-between gap-3">
        <h2 id="recomendadas" className="text-xl font-semibold tracking-tight">
          Recomendadas
        </h2>
        <button type="button" onClick={load} disabled={songs === null && !error} className="rounded-full border border-line px-4 py-1.5 text-sm hover:border-accent/60 disabled:opacity-60">
          Ver otras
        </button>
      </div>
      <p className="mb-4 text-sm text-muted">Parecidas a lo que hay en esta playlist.</p>

      {error ? (
        <p role="alert" className="text-sm text-red-300">
          {error}{" "}
          <button type="button" onClick={load} className="text-accent-soft hover:underline">
            Probar otra vez
          </button>
        </p>
      ) : visible === null ? (
        <ul aria-busy="true" aria-label="Buscando canciones parecidas" className="space-y-1">
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="flex items-center gap-3 px-2 py-2 sm:px-3">
              <div className="h-11 w-11 shrink-0 animate-pulse rounded-lg bg-surface" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-2/5 animate-pulse rounded bg-surface" />
                <div className="h-3 w-1/4 animate-pulse rounded bg-surface" />
              </div>
            </li>
          ))}
        </ul>
      ) : visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-muted">
          {songs!.length === 0 ? "No hemos encontrado más canciones parecidas ahora." : "Ya has añadido todas."} Pulsa «Ver otras» para buscar más.
        </p>
      ) : (
        <ul className="space-y-1">
          {visible.map((s) => {
            const k = itemKey(s.name, s.artist);
            return (
              <li key={k} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface sm:px-3">
                <ArtistImage name={s.artist} className="h-11 w-11 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{s.name}</p>
                  <Link href={artistHref(s.artist)} className="block truncate text-sm text-muted hover:text-accent-soft">
                    {s.artist}
                  </Link>
                </div>
                <BotonPreview artist={s.artist} track={s.name} />
                <button
                  type="button"
                  disabled={adding !== null}
                  onClick={() => void add(s)}
                  aria-label={`Añadir «${s.name}» a la playlist`}
                  className="shrink-0 rounded-full border border-line px-4 py-1.5 text-sm hover:border-accent/60 disabled:opacity-60"
                >
                  {adding === k ? "Añadiendo…" : "Añadir"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
