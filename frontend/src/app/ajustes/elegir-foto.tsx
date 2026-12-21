"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FotoPerfil, avatarLabel, avatarOk } from "@/components/foto-perfil";
import { inputClass } from "@/components/ui";
import { api } from "@/lib/api-client";
import type { AlbumResult, Avatar, SearchResults } from "@/lib/types";

type Option = { kind: "ARTIST"; name: string } | { kind: "ALBUM"; name: string; artist: string; image: string };
const keyOf = (o: Option) => (o.kind === "ARTIST" ? `a|${o.name}` : `d|${o.artist}|${o.name}`);

// Elegir la foto de perfil entre las fotos de los artistas y las portadas de los álbumes
export function ElegirFoto({ initial, seed }: { initial: Avatar | null; seed: string }) {
  const router = useRouter();
  const [current, setCurrent] = useState<Avatar | null>(avatarOk(initial) ? initial : null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ q: string; options: Option[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const last = useRef("");
  const q = query.trim();

  // Busca mientras se escribe (con una pequeña espera)
  useEffect(() => {
    if (q.length < 2) return;
    last.current = q;
    const timer = setTimeout(async () => {
      try {
        const r = await api<SearchResults>(`/music/search?q=${encodeURIComponent(q)}`);
        if (last.current !== q) return;
        const albums = r.albums.filter((a): a is AlbumResult & { image: string } => !!a.image);
        setFound({
          q,
          options: [
            ...r.artists.slice(0, 6).map((a) => ({ kind: "ARTIST" as const, name: a.name })),
            ...albums.slice(0, 6).map((a) => ({ kind: "ALBUM" as const, name: a.name, artist: a.artist, image: a.image })),
          ],
        });
      } catch (err) {
        if (last.current === q) setError((err as Error).message);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);

  async function choose(o: Option) {
    setBusy(keyOf(o));
    setError(null);
    try {
      const body = o.kind === "ARTIST" ? { kind: o.kind, name: o.name } : { kind: o.kind, name: o.name, artist: o.artist };
      const { avatar } = await api<{ avatar: Avatar }>("/me/avatar", { method: "PUT", body });
      setCurrent(avatar);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("quitar");
    setError(null);
    try {
      await api("/me/avatar", { method: "DELETE" });
      setCurrent(null);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const visible = q.length >= 2 && found?.q === q ? found.options : null;
  const artists = visible?.filter((o) => o.kind === "ARTIST") ?? [];
  const albums = visible?.filter((o) => o.kind === "ALBUM") ?? [];

  return (
    <div>
      <div className="flex items-center gap-4">
        <FotoPerfil avatar={current} seed={seed} className="h-20 w-20 shrink-0 rounded-full border-2 border-accent/60" />
        <div className="min-w-0">
          <p className="truncate font-medium">{current ? avatarLabel(current) : "Sin foto"}</p>
          <p className="text-sm text-muted">{current ? (current.kind === "ARTIST" ? "Foto del artista" : "Portada del álbum") : "Busca un artista o un álbum y elige su imagen."}</p>
          {current && (
            <button type="button" onClick={remove} disabled={busy !== null} className="mt-1 text-sm text-accent-soft hover:underline disabled:opacity-60">
              Quitar foto
            </button>
          )}
        </div>
      </div>

      <label htmlFor="buscar-foto" className="mt-5 mb-1.5 block text-sm">
        Buscar artista o álbum
      </label>
      <input id="buscar-foto" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Por ejemplo, Dio o Holy Diver" className={inputClass} autoComplete="off" />

      {q.length >= 2 && !visible && !error && <p className="mt-3 text-sm text-muted">Buscando…</p>}
      {visible && visible.length === 0 && <p className="mt-3 text-sm text-muted">No hemos encontrado nada con ese nombre.</p>}

      {[
        { title: "Artistas", list: artists },
        { title: "Álbumes", list: albums },
      ].map(
        (g) =>
          g.list.length > 0 && (
            <div key={g.title} className="mt-4">
              <p className="mb-2 text-xs tracking-[0.14em] text-muted uppercase">{g.title}</p>
              <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                {g.list.map((o) => {
                  const k = keyOf(o);
                  const chosen = current && keyOf(current as Option) === k;
                  return (
                    <li key={k}>
                      <button
                        type="button"
                        onClick={() => choose(o)}
                        disabled={busy !== null}
                        aria-pressed={!!chosen}
                        title={avatarLabel(o)}
                        className="group flex w-full flex-col items-center gap-1.5 text-center disabled:opacity-60"
                      >
                        <FotoPerfil
                          avatar={o}
                          seed={k}
                          className={`aspect-square w-full rounded-full border-2 transition ${chosen ? "border-accent" : "border-transparent group-hover:border-accent/60"} ${busy === k ? "animate-pulse" : ""}`}
                        />
                        <span className="line-clamp-2 text-xs">{o.name}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ),
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
