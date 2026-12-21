import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, Suspense } from "react";
import { BotonGuardar } from "@/components/boton-guardar";
import { BotonPreview } from "@/components/boton-preview";
import { BotonAbrirEn } from "@/components/boton-abrir-en";
import { SugerenciasTras } from "@/components/sugerencias-tras";
import { Portada } from "@/components/portada";
import { SectionTitle } from "@/components/ui";
import { apiGet, getCurrentUser, getFavorites } from "@/lib/api-server";
import { genreHref, genreLabel } from "@/lib/genres";
import { artistHref, itemKey, type AlbumPage } from "@/lib/types";

type Params = PageProps<"/album/[artista]/[disco]">["params"];

function decode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { artista, disco } = await params;
  return { title: `${decode(disco)} · ${decode(artista)}` };
}

const duration = (sec: number) => (sec > 0 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}` : "");

async function Album({ params }: { params: Params }) {
  const { artista, disco } = await params;
  const user = await getCurrentUser();
  const [album, favorites] = await Promise.all([
    apiGet<AlbumPage>(`/music/album?artist=${encodeURIComponent(decode(artista))}&name=${encodeURIComponent(decode(disco))}`),
    user ? getFavorites() : [],
  ]);
  if (!album) notFound();

  const loggedIn = user !== null;
  const favId = (kind: string, name: string) =>
    favorites.find((f) => f.kind === kind && itemKey(f.name, f.artistName) === itemKey(name, album.artist))?.id ?? null;
  const year = album.releaseDate?.slice(0, 4);
  const total = album.tracks.reduce((s, t) => s + t.duration, 0);

  return (
    <main className="pb-16">
      <div className="relative overflow-hidden border-b border-line">
        {album.image && <Image src={album.image} alt="" fill sizes="100vw" className="scale-110 object-cover opacity-30 blur-2xl" priority />}
        <div className="relative mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-14 pb-10 sm:flex-row sm:items-end sm:px-6 sm:pt-20">
          <div className="relative h-48 w-48 shrink-0 overflow-hidden rounded-2xl border border-white/10 shadow-2xl sm:h-60 sm:w-60">
            <Portada src={album.image} seed={`${album.artist}${album.name}`} alt={`Portada de ${album.name}`} sizes="240px" priority />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs tracking-[0.14em] text-accent-soft uppercase">Álbum</p>
            <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">{album.name}</h1>
            <p className="mt-2 text-foreground/85">
              <Link href={artistHref(album.artist)} className="font-medium hover:text-accent-soft">
                {album.artist}
              </Link>
              {year && ` · ${year}`}
              {album.tracks.length > 0 && ` · ${album.tracks.length} canciones`}
              {total > 0 && ` · ${Math.round(total / 60)} min`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-foreground/80">Favorito</span>
            <BotonGuardar list="favorites" kind="ALBUM" name={album.name} artistName={album.artist} savedId={favId("ALBUM", album.name)} loggedIn={loggedIn} />
          </div>
        </div>
      </div>

      {/* Al dar me gusta desde la cabecera */}
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SugerenciasTras kind="ALBUM" name={album.name} artist={album.artist} layout="block" anywhere />
      </div>
      <div className="mx-auto grid grid-cols-1 max-w-6xl gap-12 px-4 pt-10 sm:px-6 lg:grid-cols-[1.25fr_1fr]">
        <section>
          <SectionTitle>Canciones</SectionTitle>
          {album.tracks.length === 0 ? (
            <p className="text-muted">No tenemos la lista de canciones de este disco.</p>
          ) : (
            <ol className="divide-y divide-line rounded-2xl border border-line">
              {album.tracks.map((t, i) => (
              <Fragment key={`${i}-${t.name}`}>
                <li key={`${i}-${t.name}`} className="flex items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-4">
                  <span className="w-5 text-right text-sm text-muted tabular-nums">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {t.name}
                    {t.popular && (
                      <span className="ml-2 rounded-full bg-accent/20 px-2 py-0.5 text-[11px] text-accent-soft" title="Una de las más escuchadas del artista">
                        Popular
                      </span>
                    )}
                  </span>
                  <span className="hidden text-sm text-muted tabular-nums sm:inline">{duration(t.duration)}</span>
                  <BotonPreview artist={album.artist} track={t.name} />
                  <BotonAbrirEn artist={album.artist} track={t.name} />
                  <BotonGuardar list="favorites" kind="TRACK" name={t.name} artistName={album.artist} savedId={favId("TRACK", t.name)} loggedIn={loggedIn} size="sm" />
                </li>
                <SugerenciasTras kind="TRACK" name={t.name} artist={album.artist} layout="list" />
              </Fragment>
              ))}
            </ol>
          )}
        </section>

        <div className="space-y-10">
          <section>
            <SectionTitle>Sobre el disco</SectionTitle>
            <p className="text-foreground/90">{album.description ?? "No hay descripción de este disco."}</p>
            {album.tags.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {album.tags.map((t) => (
                  <li key={t} className="rounded-full border border-accent/50 px-3 py-1 text-sm">
                    <Link href={genreHref(t)} className="hover:text-accent-soft">
                      {genreLabel(t)}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {album.facts.length > 0 && (
            <section>
              <SectionTitle>Curiosidades</SectionTitle>
              <ul className="space-y-3 rounded-2xl border border-line bg-surface p-5">
                {album.facts.map((f) => (
                  <li key={f} className="flex gap-3 text-sm text-foreground/90">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                    {f}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}

export default function AlbumPageRoute({ params }: { params: Params }) {
  return (
    <Suspense fallback={<main className="mx-auto h-96 w-full max-w-6xl animate-pulse px-4" />}>
      <Album params={params} />
    </Suspense>
  );
}
