"use client";

import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import { ArtistImage } from "@/components/artist-image";
import { BotonGuardar, SAVED_EVENT, type SavedDetail } from "@/components/boton-guardar";
import { BotonPreview } from "@/components/boton-preview";
import { BotonAbrirEn } from "@/components/boton-abrir-en";
import { SugerenciasTras } from "@/components/sugerencias-tras";
import { ArtistTile, SectionTitle, inputClass } from "@/components/ui";
import { api } from "@/lib/api-client";
import { artistHref, formatCount, itemKey, type SearchResults, type Taste } from "@/lib/types";

type View = "todo" | "artistas" | "canciones";
const VIEWS: { id: View; label: string }[] = [
  { id: "todo", label: "Todo" },
  { id: "artistas", label: "Artistas" },
  { id: "canciones", label: "Canciones" },
];
const RECENT = 8;

interface Liked {
  id: string;
  kind: string;
  name: string;
  artistName?: string;
}
const keyOf = (kind: string, name: string, artistName?: string | null) => `${kind}|${itemKey(name, kind === "ARTIST" ? null : artistName)}`;

// Busca mientras se escribe. Lo que se marca con el corazón entra en los gustos.
export function Explorador({ initialQuery, tastes, loggedIn }: { initialQuery: string; tastes: Taste[]; loggedIn: boolean }) {
  const [query, setQuery] = useState(initialQuery);
  const [view, setView] = useState<View>("todo");
  const [found, setFound] = useState<{ term: string; results: SearchResults } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Gustos, del más nuevo al más antiguo
  const [liked, setLiked] = useState<Map<string, Liked>>(
    () =>
      new Map(
        tastes
          .filter((t) => t.kind !== "GENRE")
          .reverse()
          .map((t) => [keyOf(t.kind, t.name, t.artistName), { id: t.id, kind: t.kind, name: t.name, artistName: t.artistName ?? undefined }]),
      ),
  );
  const term = query.trim().slice(0, 100);
  const searching = term.length >= 2 && found?.term !== term && failed !== term;

  // Los corazones de la página (también los de las sugerencias) avisan al guardar o quitar
  useEffect(() => {
    const on = (e: Event) => {
      const { list, id, kind, name, artistName } = (e as CustomEvent<SavedDetail>).detail;
      if (list !== "likes") return;
      setLiked((cur) => {
        const key = keyOf(kind, name, artistName);
        const rest = new Map(cur);
        rest.delete(key);
        return id ? new Map([[key, { id, kind, name, artistName }], ...rest]) : rest;
      });
    };
    window.addEventListener(SAVED_EVENT, on);
    return () => window.removeEventListener(SAVED_EVENT, on);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      // La búsqueda queda en la dirección: al volver de una ficha sigue ahí
      const url = term ? `/explorar?q=${encodeURIComponent(term)}` : "/explorar";
      if (window.location.pathname === "/explorar" && window.location.pathname + window.location.search !== url) window.history.replaceState(null, "", url);
      if (term.length < 2) return;
      try {
        const results = await api<SearchResults>(`/music/search?q=${encodeURIComponent(term)}`);
        if (cancelled) return;
        setFound({ term, results });
        setFailed(null);
      } catch {
        if (!cancelled) setFailed(term);
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [term, attempt]);

  const results = term.length >= 2 && failed !== term ? found?.results : undefined;
  const artists = view === "canciones" ? [] : (results?.artists ?? []);
  const tracks = view === "artistas" ? [] : (results?.tracks ?? []);
  const nothing = results && !searching && artists.length + tracks.length === 0;

  return (
    <>
      <div className="mx-auto max-w-2xl">
        <label htmlFor="explorar" className="sr-only">
          Buscar artistas y canciones
        </label>
        <div className="relative">
          <input
            id="explorar"
            type="search"
            value={query}
            maxLength={100}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Busca un artista o una canción…"
            autoComplete="off"
            className={inputClass}
          />
          {searching && <span className="absolute top-1/2 right-10 -translate-y-1/2 text-xs text-muted">Buscando…</span>}
        </div>
        {term.length >= 2 && (
          <div role="group" aria-label="Qué ver" className="mt-4 flex flex-wrap justify-center gap-2">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                aria-pressed={view === v.id}
                onClick={() => setView(v.id)}
                className={`rounded-full border px-4 py-1.5 text-sm transition ${view === v.id ? "border-accent bg-accent/25 text-foreground" : "border-line text-foreground/85 hover:border-accent/60"}`}
              >
                {v.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {failed === term && term.length >= 2 && (
        <p role="alert" className="mt-8 text-center text-sm text-red-300">
          No se ha podido buscar ahora mismo.{" "}
          <button
            type="button"
            onClick={() => {
              setFailed(null);
              setAttempt((n) => n + 1);
            }}
            className="underline"
          >
            Probar de nuevo
          </button>
        </p>
      )}
      {nothing && (
        <p className="mt-8 text-center text-sm text-muted">
          No hemos encontrado {view === "artistas" ? "artistas" : view === "canciones" ? "canciones" : "nada"} con «{found?.term}».
        </p>
      )}

      <div className={searching ? "opacity-60 transition-opacity" : "transition-opacity"}>
        {artists.length > 0 && (
          <section className="mt-10">
            <SectionTitle>Artistas</SectionTitle>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {artists.map((a) => (
                <Fragment key={a.name}>
                  <ArtistTile
                    name={a.name}
                    subtitle={`${formatCount(a.listeners)} fans`}
                    action={<BotonGuardar list="likes" kind="ARTIST" name={a.name} savedId={liked.get(keyOf("ARTIST", a.name))?.id} loggedIn={loggedIn} size="sm" />}
                  />
                  <SugerenciasTras kind="ARTIST" name={a.name} list="likes" />
                </Fragment>
              ))}
            </div>
          </section>
        )}

        {tracks.length > 0 && (
          <section className="mt-10">
            <SectionTitle>Canciones</SectionTitle>
            <ol>
              {tracks.map((t) => (
                <Fragment key={`${t.artist}-${t.name}`}>
                  <li className="flex items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-surface sm:gap-4 sm:px-3">
                    <ArtistImage name={t.artist} className="h-11 w-11 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{t.name}</p>
                      <Link href={artistHref(t.artist)} className="block truncate text-sm text-muted hover:text-accent-soft">
                        {t.artist}
                      </Link>
                    </div>
                    <BotonPreview artist={t.artist} track={t.name} />
                    <BotonAbrirEn artist={t.artist} track={t.name} />
                    <BotonGuardar
                      list="likes"
                      kind="TRACK"
                      name={t.name}
                      artistName={t.artist}
                      savedId={liked.get(keyOf("TRACK", t.name, t.artist))?.id}
                      loggedIn={loggedIn}
                      size="sm"
                    />
                  </li>
                  <SugerenciasTras kind="TRACK" name={t.name} artist={t.artist} layout="list" list="likes" />
                </Fragment>
              ))}
            </ol>
          </section>
        )}
      </div>

      {results && !searching && (
        <p className="mt-8 text-center text-sm text-muted">
          ¿Buscas un disco o un género?{" "}
          <Link href={`/buscar?q=${encodeURIComponent(term)}`} className="text-accent-soft hover:underline">
            Busca «{term}» en todo
          </Link>
          .
        </p>
      )}

      {term.length < 2 && <Recientes liked={[...liked.values()]} loggedIn={loggedIn} />}
    </>
  );
}

// Sin buscar nada: lo último que ha entrado en los gustos
function Recientes({ liked, loggedIn }: { liked: Liked[]; loggedIn: boolean }) {
  if (liked.length === 0) return <p className="mt-10 text-center text-sm text-balance text-muted">Escribe al menos dos letras. Lo que marques con el corazón aparecerá aquí y en Mi Música.</p>;
  return (
    <section className="mx-auto mt-10 max-w-2xl">
      <SectionTitle
        action={
          <Link href="/mi-musica" className="text-sm text-accent-soft hover:underline">
            Ver mis gustos
          </Link>
        }
      >
        Lo último que has añadido a tus gustos
      </SectionTitle>
      <ul>
        {liked.slice(0, RECENT).map((l) => (
          <li key={l.id} className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface sm:px-3">
            <ArtistImage name={l.artistName ?? l.name} className={`h-11 w-11 shrink-0 ${l.kind === "ARTIST" ? "rounded-full" : "rounded-lg"}`} />
            <Link href={artistHref(l.artistName ?? l.name)} className="min-w-0 flex-1 hover:text-accent-soft">
              <p className="truncate font-medium">{l.name}</p>
              <p className="truncate text-sm text-muted">{l.kind === "ARTIST" ? "Artista" : l.artistName}</p>
            </Link>
            {l.kind === "TRACK" && l.artistName && (
              <>
                <BotonPreview artist={l.artistName} track={l.name} />
                <BotonAbrirEn artist={l.artistName} track={l.name} />
              </>
            )}
            <BotonGuardar list="likes" kind={l.kind} name={l.name} artistName={l.artistName} savedId={l.id} loggedIn={loggedIn} size="sm" noMeGusta={false} />
          </li>
        ))}
      </ul>
    </section>
  );
}
