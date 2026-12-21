"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "@/lib/api-client";
import { albumHref, artistHref } from "@/lib/types";
import { ArtistImage } from "./artist-image";
import { BotonGuardar, LIKED_EVENT, type LikedDetail, type SaveList } from "./boton-guardar";
import { BotonPlaylist } from "./boton-playlist";
import { BotonPreview, stopPreview } from "./boton-preview";
import { BotonAbrirEn } from "./boton-abrir-en";
import { Portada } from "./portada";

// Recuadro "Más como esto" que aparece justo debajo de algo al darle me gusta:
// canción → 3 canciones parecidas · artista → 3 artistas similares · álbum → 3 álbumes parecidos.
// Se coloca como hermano inmediatamente posterior del elemento (tarjeta o fila). Si `anywhere`,
// se abre con cualquier me gusta a ese elemento, esté donde esté el corazón (cabeceras).

interface Result {
  tracks?: { name: string; artist: string }[];
  artists?: { name: string; match: number }[];
  albums?: { name: string; artist: string; image: string | null }[];
}

// "Tu Mira (Edit)" y "Tu Mira - Edit" cuentan como la misma canción
const norm = (s: string) =>
  s
    .replace(/\s*[([].*?[)\]]/g, "")
    .replace(/\s+-\s+.*$/, "")
    .trim()
    .toLowerCase();
const pageKey = (kind: string, name: string, artist: string) => (kind === "ARTIST" ? `ARTIST|${norm(name)}` : `${kind}|${norm(artist)}|${norm(name)}`);

// Todo lo que tiene corazón en la página ahora mismo (tarjetas, filas y otros recuadros abiertos)
function visibleOnPage(): Set<string> {
  const keys = new Set<string>();
  document.querySelectorAll<HTMLElement>("[data-guardar-kind]").forEach((el) => {
    const { guardarKind, guardarName, guardarArtist } = el.dataset;
    if (guardarKind && guardarName) {
      keys.add(pageKey(guardarKind, guardarName, guardarArtist ?? guardarName));
    }
  });
  return keys;
}

const TITLES: Record<string, string> = {
  TRACK: "tres canciones del mismo estilo",
  ARTIST: "tres artistas similares",
  ALBUM: "tres álbumes parecidos",
};

export function SugerenciasTras({
  kind,
  name,
  artist,
  layout = "grid",
  anywhere = false,
  list = "favorites",
}: {
  kind: "TRACK" | "ARTIST" | "ALBUM";
  name: string;
  artist?: string;
  layout?: "grid" | "list" | "block";
  anywhere?: boolean;
  // Dónde guardan los corazones de las sugerencias (los álbumes, siempre en favoritos)
  list?: SaveList;
}) {
  const ref = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const artistName = artist ?? name;

  useEffect(() => {
    const onLiked = (e: Event) => {
      const d = (e as CustomEvent<LikedDetail>).detail;
      if (d.kind !== kind || d.name !== name || d.artistName !== artistName) return;
      // Solo el recuadro que está justo detrás del elemento al que se ha dado me gusta
      if (!anywhere && !ref.current?.previousElementSibling?.contains(d.origin)) return;
      setOpen(true);
      setFailed(false);
      // Se piden 10 y se quedan 3 que no estén ya a la vista en la página
      const seen = visibleOnPage();
      const q = new URLSearchParams({ kind, artist: artistName, count: "10", ...(kind === "ARTIST" ? {} : { name }) });
      api<Result>(`/music/more-like?${q.toString()}`)
        .then((res) => {
          const fresh = <T,>(list: T[] | undefined, key: (x: T) => string) => list?.filter((x) => !seen.has(key(x))).slice(0, 3);
          const r: Result = {
            tracks: fresh(res.tracks, (t) => pageKey("TRACK", t.name, t.artist)),
            artists: fresh(res.artists, (a) => pageKey("ARTIST", a.name, a.name)),
            albums: fresh(res.albums, (al) => pageKey("ALBUM", al.name, al.artist)),
          };
          setData(r);
          if (!(r.tracks?.length || r.artists?.length || r.albums?.length)) setFailed(true);
        })
        .catch(() => setFailed(true));
    };
    window.addEventListener(LIKED_EVENT, onLiked);
    return () => window.removeEventListener(LIKED_EVENT, onLiked);
  }, [kind, name, artistName, anywhere]);

  const Tag = layout === "list" ? "li" : "div";
  const label = kind === "ARTIST" ? name : `«${name}»`;

  return (
    <Tag ref={ref as never} className={layout === "block" ? "block" : "contents"}>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="col-span-full overflow-hidden"
          >
            <div className="my-2 rounded-2xl border border-accent/40 bg-accent/[0.07] p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm">
                  <span className="text-accent-soft">Porque te gusta {label}:</span> {TITLES[kind]}
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    // Si suena una canción de este recuadro (o de uno de dentro), se para al cerrarlo
                    if (e.currentTarget.closest(".col-span-full")?.querySelector("[data-preview-activo]")) stopPreview();
                    setOpen(false);
                  }}
                  aria-label="Cerrar sugerencias" className="-mt-1 rounded-full px-2 text-lg text-muted hover:text-foreground">
                  ×
                </button>
              </div>

              {/* En móvil no cabe el botón de playlist en cada fila: aquí se puede añadir la canción que gustó */}
              {kind === "TRACK" && (
                <p className="mt-2 flex items-center gap-2 text-xs text-muted">
                  <BotonPlaylist name={name} artist={artistName} /> Añadir {label} a una playlist
                </p>
              )}

              {!data && !failed && <p className="mt-3 text-sm text-muted">Buscando…</p>}
              {failed && <p className="mt-3 text-sm text-muted">No hemos encontrado nada parecido esta vez.</p>}

              {/* Canciones una debajo de otra, con nombre y artista completos (en las fichas hay poco ancho) */}
              {data?.tracks && data.tracks.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {data.tracks.map((t) => (
                  <Fragment key={`${t.artist}-${t.name}`}>
                    <li key={`${t.artist}-${t.name}`} className="flex items-center gap-3 rounded-xl bg-background/50 p-2">
                      <ArtistImage name={t.artist} className="h-11 w-11 shrink-0 rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium break-words">{t.name}</p>
                        <Link href={artistHref(t.artist)} className="block text-xs break-words text-muted hover:text-accent-soft">
                          {t.artist}
                        </Link>
                      </div>
                      <BotonPreview artist={t.artist} track={t.name} />
                      <BotonAbrirEn artist={t.artist} track={t.name} />
                      <BotonGuardar list={list} kind="TRACK" name={t.name} artistName={t.artist} loggedIn size="sm" />
                    </li>
                    {/* Al dar me gusta a una sugerencia, se abre otro recuadro debajo */}
                    <SugerenciasTras kind="TRACK" name={t.name} artist={t.artist} layout="list" list={list} />
                  </Fragment>
                  ))}
                </ul>
              )}

              {data?.artists && data.artists.length > 0 && (
                <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3">
                  {data.artists.map((a) => (
                  <Fragment key={a.name}>
                    <li key={a.name} className="flex items-center gap-3 rounded-xl bg-background/50 p-2">
                      <ArtistImage name={a.name} className="h-12 w-12 shrink-0 rounded-full" />
                      <Link href={artistHref(a.name)} className="min-w-0 flex-1 hover:text-accent-soft">
                        <p className="truncate text-sm font-medium">{a.name}</p>
                        <p className="text-xs text-muted">{Math.round(a.match * 100)} % de similitud</p>
                      </Link>
                      <BotonGuardar list={list} kind="ARTIST" name={a.name} loggedIn size="sm" />
                    </li>
                    {/* Al dar me gusta a una sugerencia, se abre otro recuadro debajo */}
                    <SugerenciasTras kind="ARTIST" name={a.name} layout="list" list={list} />
                  </Fragment>
                  ))}
                </ul>
              )}

              {data?.albums && data.albums.length > 0 && (
                <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3">
                  {data.albums.map((al) => (
                  <Fragment key={`${al.artist}-${al.name}`}>
                    <li key={`${al.artist}-${al.name}`} className="flex items-center gap-3 rounded-xl bg-background/50 p-2">
                      <Link href={albumHref(al.artist, al.name)} className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg">
                        <Portada src={al.image} seed={`${al.artist}${al.name}`} alt={`Portada de ${al.name}`} sizes="48px" />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <Link href={albumHref(al.artist, al.name)} className="block truncate text-sm font-medium hover:text-accent-soft">
                          {al.name}
                        </Link>
                        <Link href={artistHref(al.artist)} className="block truncate text-xs text-muted hover:text-accent-soft">
                          {al.artist}
                        </Link>
                      </div>
                      <BotonGuardar list="favorites" kind="ALBUM" name={al.name} artistName={al.artist} loggedIn size="sm" />
                    </li>
                    {/* Al dar me gusta a una sugerencia, se abre otro recuadro debajo */}
                    <SugerenciasTras kind="ALBUM" name={al.name} artist={al.artist} layout="list" />
                  </Fragment>
                  ))}
                </ul>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Tag>
  );
}
