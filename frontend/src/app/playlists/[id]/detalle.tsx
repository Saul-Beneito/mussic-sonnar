"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArtistImage } from "@/components/artist-image";
import { BotonGuardar } from "@/components/boton-guardar";
import { BotonPreview, playAll, stopPreview, usePlaying } from "@/components/boton-preview";
import { BotonAbrirEn } from "@/components/boton-abrir-en";
import { inputClass } from "@/components/ui";
import { api } from "@/lib/api-client";
import { artistHref, itemKey, type PlaylistFull, type PlaylistItem, type SearchResults } from "@/lib/types";
import { IconoExportar, Mosaico } from "../playlists";
import { Exportar } from "./exportar";
import { Recomendadas } from "./recomendadas";

const ghost = "rounded-full border border-line px-5 py-2.5 text-sm hover:border-accent/60 disabled:opacity-60";

export function Detalle({ playlist, favorites, exporting = false }: { playlist: PlaylistFull; favorites: { id: string; name: string; artistName: string }[]; exporting?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(playlist.name);
  const [items, setItems] = useState(playlist.items);
  const [editing, setEditing] = useState(false);
  const [panel, setPanel] = useState<"exportar" | "anadir" | null>(exporting ? "exportar" : null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const player = usePlaying();
  const base = `/me/playlists/${playlist.id}`;

  async function run<T>(key: string, fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(key);
    setError(null);
    try {
      return await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function rename(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next = String(new FormData(e.currentTarget).get("name")).trim();
    if (!next) return;
    void run("nombre", async () => {
      await api(base, { method: "PATCH", body: { name: next } });
      setName(next);
      setEditing(false);
      router.refresh();
    });
  }

  // Sube o baja una canción. Se ve al momento; si falla, vuelve a su sitio.
  function move(index: number, delta: number) {
    const next = [...items];
    const [x] = next.splice(index, 1);
    next.splice(index + delta, 0, x);
    const before = items;
    setItems(next);
    void run("orden", async () => {
      try {
        await api(`${base}/order`, { method: "PUT", body: { ids: next.map((i) => i.id) } });
      } catch (err) {
        setItems(before);
        throw err;
      }
    });
  }

  function remove(item: PlaylistItem) {
    const before = items;
    setItems((l) => l.filter((i) => i.id !== item.id));
    void run("quitar", async () => {
      try {
        await api(`${base}/items/${item.id}`, { method: "DELETE" });
      } catch (err) {
        setItems(before);
        throw err;
      }
    });
  }

  const add = (songs: { name: string; artist: string }[]) =>
    run("anadir", async () => {
      const { added } = await api<{ added: number }>(`${base}/items`, { body: { songs } });
      setItems((await api<PlaylistFull>(base)).items);
      return added;
    });

  const destroy = () =>
    run("borrar", async () => {
      await api(base, { method: "DELETE" });
      stopPreview();
      router.push("/playlists");
      router.refresh();
    });

  const similar = (item: PlaylistItem) =>
    run(`como:${item.id}`, async () => {
      const { id } = await api<{ id: string }>("/me/playlists/generate", { body: { type: "parecida", seed: { name: item.name, artist: item.artistName } } });
      router.push(`/playlists/${id}`);
    });

  const favId = (i: PlaylistItem) => favorites.find((f) => itemKey(f.name, f.artistName) === itemKey(i.name, i.artistName))?.id ?? null;
  const inList = new Set(items.map((i) => itemKey(i.name, i.artistName)));
  const missingFavorites = favorites.filter((f) => !inList.has(itemKey(f.name, f.artistName)));

  return (
    <>
      <div className="flex flex-col gap-6 pt-8 sm:flex-row sm:items-end sm:pt-12">
        <div className="w-36 shrink-0 overflow-hidden rounded-2xl border border-line sm:w-44">
          <Mosaico artists={[...new Set(items.slice(0, 12).map((i) => i.artistName))]} seed={playlist.id} />
        </div>
        <div className="min-w-0 flex-1">
          <Link href="/playlists" className="text-sm text-muted hover:text-foreground">
            ← Playlists
          </Link>
          {editing ? (
            <form onSubmit={rename} className="mt-3 flex max-w-md flex-wrap gap-2">
              <label htmlFor="nombre" className="sr-only">
                Nombre de la playlist
              </label>
              <input id="nombre" name="name" defaultValue={name} required maxLength={80} autoFocus className={`${inputClass} min-w-40 flex-1`} />
              <button type="submit" disabled={busy !== null} className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong">
                Guardar
              </button>
              <button type="button" onClick={() => setEditing(false)} className="rounded-xl border border-line px-4 py-2 text-sm hover:border-accent/60">
                Cancelar
              </button>
            </form>
          ) : (
            <h1 className="mt-2 text-3xl font-semibold tracking-tight break-words sm:text-5xl">{name}</h1>
          )}
          <p className="mt-2 text-sm text-muted">{items.length === 1 ? "1 canción" : `${items.length} canciones`}</p>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={items.length === 0}
          onClick={() => (player.queue ? stopPreview() : playAll(items.map((i) => ({ artist: i.artistName, track: i.name }))))}
          className="rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-white hover:bg-accent-strong disabled:opacity-60"
        >
          {player.queue ? "Parar" : "Escuchar seguida"}
        </button>
        <button type="button" disabled={items.length === 0} aria-expanded={panel === "exportar"} onClick={() => setPanel(panel === "exportar" ? null : "exportar")} className={`${ghost} flex items-center gap-2`}>
          <IconoExportar /> Exportar
        </button>
        {items.length > 0 && (
          <Link href={`/importar?playlist=${playlist.id}`} className={ghost}>
            Pasar a mis gustos
          </Link>
        )}
        <button type="button" aria-expanded={panel === "anadir"} onClick={() => setPanel(panel === "anadir" ? null : "anadir")} className={ghost}>
          Añadir canciones
        </button>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className={ghost}>
            Cambiar nombre
          </button>
        )}
        {confirm ? (
          <span className="flex items-center gap-2">
            <button type="button" disabled={busy !== null} onClick={destroy} className="rounded-full border border-red-400/40 px-5 py-2.5 text-sm text-red-300 hover:bg-red-400/10 disabled:opacity-60">
              Sí, borrar la playlist
            </button>
            <button type="button" onClick={() => setConfirm(false)} className={ghost}>
              Cancelar
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirm(true)} className={ghost}>
            Borrar
          </button>
        )}
      </div>
      <p className="mt-3 text-xs text-muted">«Escuchar seguida» pone un fragmento de 30 segundos de cada canción que lo tenga.</p>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-300">
          {error}
        </p>
      )}
      {panel === "exportar" && items.length > 0 && <Exportar name={name} items={items} />}
      {panel === "anadir" && <Anadir inList={inList} favorites={missingFavorites} busy={busy !== null} onAdd={add} />}

      {items.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-dashed border-line p-8 text-center text-muted">Todavía no hay canciones. Pulsa «Añadir canciones» o el botón de playlist de cualquier canción de la web.</p>
      ) : (
        <ol className="mt-8 space-y-1">
          {items.map((item, i) => (
            <li key={item.id} className={`rounded-xl px-2 py-2 transition-colors sm:px-3 ${player.key === `${item.artistName}::${item.name}` ? "bg-accent/[0.12]" : "hover:bg-surface"}`}>
              <div className="flex items-center gap-3">
                <span className="hidden w-5 text-right text-sm text-muted tabular-nums sm:block">{i + 1}</span>
                <ArtistImage name={item.artistName} className="h-11 w-11 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.name}</p>
                  <Link href={artistHref(item.artistName)} className="block truncate text-sm text-muted hover:text-accent-soft">
                    {item.artistName}
                  </Link>
                </div>
                <BotonPreview artist={item.artistName} track={item.name} />
                <BotonAbrirEn artist={item.artistName} track={item.name} />
                <BotonGuardar list="favorites" noMeGusta={false} kind="TRACK" name={item.name} artistName={item.artistName} savedId={favId(item)} loggedIn size="sm" />
              </div>
              <div className="mt-1 flex items-center gap-1 pl-14 text-xs text-muted sm:pl-[5.5rem]">
                <Accion label={`Subir «${item.name}»`} disabled={i === 0 || busy === "orden"} onClick={() => move(i, -1)}>
                  ↑
                </Accion>
                <Accion label={`Bajar «${item.name}»`} disabled={i === items.length - 1 || busy === "orden"} onClick={() => move(i, 1)}>
                  ↓
                </Accion>
                <Accion label={`Playlist con canciones parecidas a «${item.name}»`} disabled={busy !== null} onClick={() => similar(item)}>
                  {busy === `como:${item.id}` ? "Buscando…" : "Más como esta"}
                </Accion>
                <Accion label={`Quitar «${item.name}» de la playlist`} onClick={() => remove(item)}>
                  Quitar
                </Accion>
              </div>
            </li>
          ))}
        </ol>
      )}
      <Recomendadas playlistId={playlist.id} items={items} onAdd={add} />
    </>
  );
}

function Accion({ label, children, onClick, disabled }: { label: string; children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="min-h-7 rounded-full px-2.5 py-1 hover:bg-white/5 hover:text-foreground disabled:opacity-40">
      {children}
    </button>
  );
}

// Buscar canciones para añadirlas, o añadir las favoritas que falten
function Anadir({
  inList,
  favorites,
  busy,
  onAdd,
}: {
  inList: Set<string>;
  favorites: { name: string; artistName: string }[];
  busy: boolean;
  onAdd: (songs: { name: string; artist: string }[]) => Promise<number | undefined>;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<SearchResults["tracks"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const q = query.trim();
  const last = useRef("");

  useEffect(() => {
    if (q.length < 2) return;
    last.current = q;
    const timer = setTimeout(async () => {
      try {
        const r = await api<SearchResults>(`/music/search?q=${encodeURIComponent(q)}`);
        if (last.current !== q) return;
        setFound(r.tracks);
        setError(null);
      } catch (err) {
        if (last.current === q) setError((err as Error).message);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);

  const results = q.length < 2 ? [] : (found ?? []);
  return (
    <section className="mt-6 rounded-2xl border border-line bg-surface p-5">
      <label htmlFor="buscar-cancion" className="sr-only">
        Buscar una canción
      </label>
      <input id="buscar-cancion" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Busca una canción…" autoComplete="off" className={inputClass} />
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-300">
          {error}
        </p>
      )}
      {q.length >= 2 && found?.length === 0 && !error && <p className="mt-3 text-sm text-muted">No hemos encontrado canciones con «{q}».</p>}
      <ul className="mt-3 space-y-1">
        {results.map((t) => {
          const have = inList.has(itemKey(t.name, t.artist));
          return (
            <li key={`${t.artist}-${t.name}`} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
              <span className="min-w-0 flex-1 truncate text-sm">
                {t.name} <span className="text-muted">· {t.artist}</span>
              </span>
              <BotonPreview artist={t.artist} track={t.name} />
              <BotonAbrirEn artist={t.artist} track={t.name} />
              <button type="button" disabled={have || busy} onClick={() => onAdd([{ name: t.name, artist: t.artist }])} className="shrink-0 rounded-full border border-line px-3 py-1 text-xs hover:border-accent/60 disabled:opacity-50">
                {have ? "Añadida" : "Añadir"}
              </button>
            </li>
          );
        })}
      </ul>
      {favorites.length > 0 && (
        <button type="button" disabled={busy} onClick={() => onAdd(favorites.map((f) => ({ name: f.name, artist: f.artistName })))} className="mt-4 text-sm text-accent-soft hover:underline disabled:opacity-60">
          Añadir mis canciones favoritas ({favorites.length})
        </button>
      )}
    </section>
  );
}
