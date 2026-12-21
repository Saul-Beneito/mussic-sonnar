import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { ArtistImage } from "@/components/artist-image";
import { BotonGuardar } from "@/components/boton-guardar";
import { BotonPreview } from "@/components/boton-preview";
import { BotonAbrirEn } from "@/components/boton-abrir-en";
import { CoverArt } from "@/components/cover-art";
import { Portada } from "@/components/portada";
import { SugerenciasTras } from "@/components/sugerencias-tras";
import { ArtistTile, SectionTitle } from "@/components/ui";
import { apiGet, getCurrentUser, getFavorites, getTastes } from "@/lib/api-server";
import { genreHue, genreLabel } from "@/lib/genres";
import { albumHref, artistHref, formatCount, itemKey, type GenrePage } from "@/lib/types";

type Params = PageProps<"/genero/[genero]">["params"];

async function tagFrom(params: Params) {
  const { genero } = await params;
  try {
    return decodeURIComponent(genero).toLowerCase();
  } catch {
    return genero.toLowerCase();
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: genreLabel(await tagFrom(params)) };
}

async function Contenido({ tag }: { tag: string }) {
  const user = await getCurrentUser();
  const [data, favorites] = await Promise.all([
    // La primera vez se comprueban muchos artistas y puede tardar; después queda guardado
    apiGet<GenrePage>(`/music/genre?tag=${encodeURIComponent(tag)}`, 60000),
    user ? getFavorites() : [],
  ]);
  if (!data) return <p className="text-red-300">No se ha podido cargar este género ahora mismo. Prueba de nuevo en un momento.</p>;
  if (data.artists.length === 0 && data.tracks.length === 0 && data.albums.length === 0) {
    return <p className="text-muted">No hemos encontrado artistas de este género.</p>;
  }

  const loggedIn = user !== null;
  const favId = (kind: string, name: string, artist?: string) =>
    favorites.find((f) => f.kind === kind && itemKey(f.name, f.artistName) === itemKey(name, artist))?.id ?? null;
  const artistas = [
    { title: "Los más escuchados", list: data.artists },
    { title: "Menos conocidos", list: data.emerging },
  ].filter((s) => s.list.length > 0);

  return (
    <div className="space-y-14">
      {data.description && <p className="max-w-3xl text-foreground/90">{data.description}</p>}

      {artistas.map((s) => (
        <section key={s.title}>
          <SectionTitle>{s.title}</SectionTitle>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {s.list.map((a) => (
              <Fragment key={a.name}>
                <ArtistTile
                  name={a.name}
                  subtitle={`${formatCount(a.listeners)} fans`}
                  action={<BotonGuardar list="favorites" kind="ARTIST" name={a.name} savedId={favId("ARTIST", a.name)} loggedIn={loggedIn} size="sm" />}
                />
                <SugerenciasTras kind="ARTIST" name={a.name} />
              </Fragment>
            ))}
          </div>
        </section>
      ))}

      {data.tracks.length > 0 && (
        <section>
          <SectionTitle>Canciones</SectionTitle>
          <ol className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
            {data.tracks.map((t) => (
              <Fragment key={`${t.artist}-${t.name}`}>
                <li className="flex items-center gap-4 rounded-xl px-3 py-3 transition-colors hover:bg-surface">
                  <ArtistImage name={t.artist} className="h-12 w-12 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{t.name}</p>
                    <Link href={artistHref(t.artist)} className="block truncate text-sm text-muted hover:text-accent-soft">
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

      {data.albums.length > 0 && (
        <section>
          <SectionTitle>Álbumes</SectionTitle>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {data.albums.map((al) => (
              <Fragment key={`${al.artist}-${al.name}`}>
                <div data-tarjeta>
                  <Link href={albumHref(al.artist, al.name)} className="relative block aspect-square overflow-hidden rounded-2xl border border-line transition hover:border-accent/60 hover:opacity-90">
                    <Portada src={al.image} seed={`${al.artist}${al.name}`} alt={`Portada de ${al.name}`} sizes="(min-width: 1024px) 25vw, 50vw" />
                  </Link>
                  <div className="mt-3 flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <Link href={albumHref(al.artist, al.name)} className="block truncate font-medium hover:text-accent-soft">
                        {al.name}
                      </Link>
                      <Link href={artistHref(al.artist)} className="block truncate text-sm text-muted hover:text-accent-soft">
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
    </div>
  );
}

// Botón "+" para añadir el género a tus gustos
async function AnadirGenero({ tag }: { tag: string }) {
  const user = await getCurrentUser();
  const tastes = user ? await getTastes() : [];
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-foreground/80">En mis gustos</span>
      <BotonGuardar list="tastes" kind="GENRE" name={tag} savedId={tastes.find((t) => t.kind === "GENRE" && t.name === tag)?.id ?? null} loggedIn={user !== null} />
    </div>
  );
}

function Cargando() {
  return (
    <div>
      <p className="mb-6 text-sm text-muted">Buscando artistas, canciones y discos de este género…</p>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="aspect-[4/3] animate-pulse rounded-2xl bg-surface" />
        ))}
      </div>
    </div>
  );
}

async function Genero({ params }: { params: Params }) {
  const tag = await tagFrom(params);
  return (
    <main className="pb-16">
      <div className="relative h-56 overflow-hidden border-b border-line sm:h-72">
        <CoverArt seed={tag} hue={genreHue(tag)} variant="genre" className="absolute inset-0 h-full w-full" />
        <div className="relative mx-auto flex h-full max-w-6xl flex-col justify-end px-4 pb-8 sm:px-6">
          <Link href="/descubrir" className="mb-auto pt-6 text-sm text-foreground/70 hover:text-foreground">
            ← Descubrir
          </Link>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h1 className="text-4xl font-semibold tracking-tight uppercase sm:text-6xl">{genreLabel(tag)}</h1>
            <Suspense fallback={<div className="h-10" />}>
              <AnadirGenero tag={tag} />
            </Suspense>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
        <Suspense fallback={<Cargando />}>
          <Contenido tag={tag} />
        </Suspense>
      </div>
    </main>
  );
}

// Leer los parámetros de la URL dentro de <Suspense> permite que la navegación sea instantánea (Next 16).
export default function Page({ params }: PageProps<"/genero/[genero]">) {
  return (
    <Suspense fallback={<main className="flex-1" />}>
      <Genero params={params} />
    </Suspense>
  );
}
