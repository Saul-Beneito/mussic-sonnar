import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { BotonGuardar } from "@/components/boton-guardar";
import { BotonPreview } from "@/components/boton-preview";
import { BotonAbrirEn } from "@/components/boton-abrir-en";
import { SugerenciasTras } from "@/components/sugerencias-tras";
import { CoverArt } from "@/components/cover-art";
import { Portada } from "@/components/portada";
import { ArtistTile, PageHeader, SectionTitle, inputClass } from "@/components/ui";
import { apiGet, getCurrentUser, getFavorites, getTastes } from "@/lib/api-server";
import { genreHref, genreLabel } from "@/lib/genres";
import { albumHref, artistHref, formatCount, itemKey, type SearchResults } from "@/lib/types";

export const metadata: Metadata = { title: "Buscar" };

async function Resultados({ searchParams }: { searchParams: PageProps<"/buscar">["searchParams"] }) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 100) : "";

  const user = await getCurrentUser();
  const [results, favorites, tastes] = await Promise.all([
    query ? apiGet<SearchResults>(`/music/search?q=${encodeURIComponent(query)}`) : null,
    user ? getFavorites() : [],
    user ? getTastes() : [],
  ]);
  // Para pintar el corazón lleno en lo que ya está guardado
  const favId = (kind: string, name: string, artist?: string) =>
    favorites.find((f) => f.kind === kind && itemKey(f.name, f.artistName) === itemKey(name, artist))?.id ?? null;
  const tasteId = (name: string) => tastes.find((t) => t.kind === "GENRE" && t.name === name.toLowerCase())?.id ?? null;

  const total = results ? results.artists.length + results.tracks.length + results.albums.length + results.genres.length : 0;
  const loggedIn = user !== null;

  return (
    <>
      <form action="/buscar" role="search" className="max-w-xl">
        <label htmlFor="q" className="sr-only">
          Buscar música
        </label>
        <input id="q" name="q" type="search" defaultValue={query} placeholder="Busca artistas, canciones, álbumes o géneros…" className={inputClass} autoFocus={!query} />
      </form>

      {query && results === null && <p className="mt-8 text-red-300">No se ha podido buscar ahora mismo. Prueba de nuevo en un momento.</p>}
      {query && results && total === 0 && <p className="mt-8 text-muted">No hemos encontrado nada con «{query}».</p>}

      {results && results.genres.length > 0 && (
        <section className="mt-10">
          <SectionTitle>Géneros</SectionTitle>
          <ul className="flex flex-wrap gap-2">
            {results.genres.map((g) => (
              <li key={g} className="inline-flex items-center gap-1 rounded-full border border-accent/50 py-1 pr-1 pl-4 text-sm first-letter:uppercase">
                <Link href={genreHref(g)} className="hover:text-accent-soft">
                  {genreLabel(g)}
                </Link>
                <BotonGuardar list="tastes" kind="GENRE" name={g} savedId={tasteId(g)} loggedIn={loggedIn} size="sm" />
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">Pulsa + para añadir el género a tus gustos.</p>
        </section>
      )}

      {results && results.artists.length > 0 && (
        <section className="mt-10">
          <SectionTitle>Artistas</SectionTitle>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {results.artists.map((a) => (
            <Fragment key={a.name}>
              <ArtistTile
                key={a.name}
                name={a.name}
                subtitle={`${formatCount(a.listeners)} fans`}
                action={<BotonGuardar list="favorites" kind="ARTIST" name={a.name} savedId={favId("ARTIST", a.name)} loggedIn={loggedIn} size="sm" />}
              />
              <SugerenciasTras kind="ARTIST" name={a.name} />
            </Fragment>
            ))}
          </div>
        </section>
      )}

      {results && results.tracks.length > 0 && (
        <section className="mt-10">
          <SectionTitle>Canciones</SectionTitle>
          <ol>
            {results.tracks.map((t) => (
            <Fragment key={`${t.artist}-${t.name}`}>
              <li key={`${t.artist}-${t.name}`} className="flex items-center gap-4 rounded-xl px-3 py-3 transition-colors hover:bg-surface">
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg">
                  <CoverArt seed={`${t.artist}${t.name}`} className="h-full w-full" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{t.name}</p>
                  <Link href={artistHref(t.artist)} className="truncate text-sm text-muted hover:text-accent-soft">
                    {t.artist}
                  </Link>
                </div>
                <BotonPreview artist={t.artist} track={t.name} />
                <BotonAbrirEn artist={t.artist} track={t.name} />
                <BotonGuardar list="favorites" kind="TRACK" name={t.name} artistName={t.artist} savedId={favId("TRACK", t.name, t.artist)} loggedIn={loggedIn} size="sm" />
              </li>
              <SugerenciasTras kind="TRACK" name={t.name} artist={t.artist} layout="list" />
            </Fragment>
            ))}
          </ol>
        </section>
      )}

      {results && results.albums.length > 0 && (
        <section className="mt-10">
          <SectionTitle>Álbumes</SectionTitle>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-6">
            {results.albums.map((al) => (
            <Fragment key={`${al.artist}-${al.name}`}>
              <div key={`${al.artist}-${al.name}`} data-tarjeta>
                <Link href={albumHref(al.artist, al.name)} className="relative block aspect-square overflow-hidden rounded-2xl border border-line transition hover:border-accent/60 hover:opacity-90">
                  <Portada src={al.image} seed={`${al.artist}${al.name}`} alt={`Portada de ${al.name}`} sizes="(min-width: 1024px) 16vw, 50vw" />
                </Link>
                <div className="mt-2 flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <Link href={albumHref(al.artist, al.name)} className="block truncate text-sm font-medium hover:text-accent-soft">
                      {al.name}
                    </Link>
                    <Link href={artistHref(al.artist)} className="block truncate text-xs text-muted hover:text-accent-soft">
                      {al.artist}
                    </Link>
                  </div>
                  <BotonGuardar list="favorites" kind="ALBUM" name={al.name} artistName={al.artist} savedId={favId("ALBUM", al.name, al.artist)} loggedIn={loggedIn} size="sm" />
                </div>
              </div>
              <SugerenciasTras kind="ALBUM" name={al.name} artist={al.artist} />
            </Fragment>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export default function BuscarPage({ searchParams }: PageProps<"/buscar">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <PageHeader title="Buscar" subtitle="Artistas, canciones, álbumes y géneros. Pulsa el corazón para guardar en favoritos." />
      <Suspense fallback={<div className={`${inputClass} h-12 max-w-xl`} />}>
        <Resultados searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
