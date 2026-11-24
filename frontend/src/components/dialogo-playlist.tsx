"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import type { PlaylistSummary } from "@/lib/types";
import { PLAYLIST_EVENT, type PlaylistDetail } from "./boton-playlist";
import { inputClass } from "./ui";

// Cuadro para añadir una canción a una playlist. Se abre con el botón de cualquier canción.
export function DialogoPlaylist() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [song, setSong] = useState<PlaylistDetail | null>(null);
  const [lists, setLists] = useState<PlaylistSummary[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string; id?: string } | null>(null);

  useEffect(() => {
    const onOpen = (e: Event) => {
      setSong((e as CustomEvent<PlaylistDetail>).detail);
      setMessage(null);
      setLists(null);
      dialog.current?.showModal();
      api<{ items: PlaylistSummary[] }>("/me/playlists")
        .then((r) => setLists(r.items))
        .catch((err: Error) => {
          setLists([]);
          setMessage({ ok: false, text: err.message });
        });
    };
    window.addEventListener(PLAYLIST_EVENT, onOpen);
    return () => window.removeEventListener(PLAYLIST_EVENT, onOpen);
  }, []);

  async function run(fn: () => Promise<{ text: string; id: string }>) {
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ ok: true, ...(await fn()) });
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const add = (p: PlaylistSummary) =>
    run(async () => {
      const { added } = await api<{ added: number }>(`/me/playlists/${p.id}/items`, { body: { songs: [song] } });
      return { text: added ? `Añadida a «${p.name}».` : `Ya estaba en «${p.name}».`, id: p.id };
    });

  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get("name")).trim();
    if (!name) return;
    void run(async () => {
      const p = await api<{ id: string; name: string }>("/me/playlists", { body: { name, songs: [song] } });
      form.reset();
      setLists((l) => [{ id: p.id, name: p.name, count: 1, artists: [song!.artist] }, ...(l ?? [])]);
      return { text: `Creada «${p.name}» con esta canción.`, id: p.id };
    });
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialogo-playlist-titulo"
      // Clic fuera del cuadro: cerrar
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="dialogo-playlist-titulo" className="font-semibold">
              Añadir a una playlist
            </h2>
            {song && (
              <p className="mt-1 text-sm break-words text-muted">
                {song.name} · {song.artist}
              </p>
            )}
          </div>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Cerrar" className="-mt-1 rounded-full px-2 text-xl text-muted hover:text-foreground">
            ×
          </button>
        </div>

        <form onSubmit={create} className="mt-4 flex gap-2">
          <label htmlFor="nueva-playlist" className="sr-only">
            Nombre de la playlist nueva
          </label>
          <input id="nueva-playlist" name="name" maxLength={80} placeholder="Playlist nueva…" autoComplete="off" className={inputClass} />
          <button type="submit" disabled={busy} className="shrink-0 rounded-xl bg-accent px-4 text-sm font-medium text-white hover:bg-accent-strong disabled:opacity-60">
            Crear
          </button>
        </form>

        <ul className="mt-4 max-h-64 space-y-1 overflow-y-auto">
          {lists === null && <li className="py-2 text-sm text-muted">Cargando…</li>}
          {lists?.length === 0 && <li className="py-2 text-sm text-muted">Todavía no tienes ninguna.</li>}
          {lists?.map((p) => (
            <li key={p.id}>
              <button type="button" disabled={busy} onClick={() => add(p)} className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-accent/15 disabled:opacity-60">
                <span className="min-w-0 truncate">{p.name}</span>
                <span className="shrink-0 text-xs text-muted">{p.count === 1 ? "1 canción" : `${p.count} canciones`}</span>
              </button>
            </li>
          ))}
        </ul>

        <p role={message?.ok === false ? "alert" : "status"} className={`mt-3 min-h-5 text-sm ${message?.ok === false ? "text-red-300" : "text-accent-soft"}`}>
          {message?.text}{" "}
          {message?.id && (
            <Link href={`/playlists/${message.id}`} onClick={() => dialog.current?.close()} className="underline">
              Ver
            </Link>
          )}
        </p>
      </div>
    </dialog>
  );
}
