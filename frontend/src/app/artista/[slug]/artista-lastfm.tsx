import { Fragment, Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BotonGuardar } from "@/components/boton-guardar";
import { BotonPreview } from "@/components/boton-preview";
import { BotonAbrirEn } from "@/components/boton-abrir-en";
import { SugerenciasTras } from "@/components/sugerencias-tras";
import { ArtistImage } from "@/components/artist-image";
import { Portada } from "@/components/portada";
import { PerfilSonido, PerfilSonidoCargando } from "@/components/perfil-sonido";
import { ArtistTile, SectionTitle } from "@/components/ui";
import { apiGet, getCurrentUser, getFavorites, getTastes } from "@/lib/api-server";
import { genreHref, genreLabel } from "@/lib/genres";
import { albumHref, formatCount, itemKey, type ArtistInfo, type SoundProfile } from "@/lib/types";

// Aparte, para no retrasar la página: la primera vez que se pide un artista puede tardar unos segundos
async function SonidoDelArtista({ name }: { name: string }) {
  const data = await apiGet<{ sound: SoundProfile | null; description: string | null }>(`/music/artist-sound?name=${encodeURIComponent(name)}`);
  if (!data?.sound) return <p className="text-sm text-muted">Todavía no hay datos del sonido de este artista.</p>;
  return <PerfilSonido sound={data.sound} description={data.description} note={`Calculado con ${data.sound.tracks} canciones.`} />;
}

// Página de un artista real (datos de Deezer, MusicBrainz y Wikipedia).
export async function ArtistaLastfm({ name }: { name: string }) {
  const user = await getCurrentUser();
  const [artist, favorites, tastes] = await Promise.all([
    apiGet<ArtistInfo>(`/music/artist?name=${encodeURIComponent(name)}`),
    user ? getFavorites() : [],
    user ? getTastes() : [],
  ]);
  if (!artist) notFound();

  const loggedIn = user !== null;
  const favId = (kind: string, n: string, a?: string) =>
    favorites.find((f) => f.kind === kind && itemKey(f.name, f.artistName) === itemKey(n, a))?.id ?? null;
  const tasteId = tastes.find((t) => t.kind === "ARTIST" && itemKey(t.name) === itemKey(artist.name))?.id ?? null;

  return (
    <main className="pb-16">
      <div className="relative overflow-hidden border-b border-line">
        <ArtistImage name={artist.name} size="xl" variant="genre" className="absolute inset-0 h-full w-full opacity-50" imgClassName="scale-110 blur-2xl" />
        <div className="relative mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-16 pb-10 sm:flex-row sm:items-end sm:px-6 sm:pt-24">
          <div className="h-36 w-36 shrink-0 overflow-hidden rounded-2xl border border-white/10 shadow-2xl sm:h-48 sm:w-48">
            <ArtistImage name={artist.name} size="xl" className="h-full w-full" />
          </div>
          <div className="flex-1">
            <p className="text-xs tracking-[0.14em] text-accent-soft uppercase">Artista</p>
            <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-6xl">{artist.name}</h1>
            <p className="mt-2 text-foreground/80">
              {formatCount(artist.listeners)} fans en Deezer
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-foreground/80">Favorito</span>
            <BotonGuardar list="favorites" kind="ARTIST" name={artist.name} savedId={favId("ARTIST", artist.name)} loggedIn={loggedIn} />
            <span className="ml-2 text-sm text-foreground/80">En mis gustos</span>
            <BotonGuardar list="tastes" kind="ARTIST" name={artist.name} savedId={tasteId} loggedIn={loggedIn} />
          </div>
        </div>
      </div>

      {/* Al dar me gusta desde la cabecera */}
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SugerenciasTras kind="ARTIST" name={artist.name} layout="block" anywhere />
      </div>
      <div className="mx-auto grid grid-cols-1 max-w-6xl gap-12 px-4 pt-10 sm:px-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-10">
          <section>
            <SectionTitle>Sobre el artista</SectionTitle>
            <p className="text-foreground/90">{artist.bio ?? "No hay biografía de este artista."}</p>
            {artist.tags.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {artist.tags.map((g) => (
                  <li key={g} className="inline-flex items-center gap-1 rounded-full border border-accent/50 py-1 pr-1 pl-4 text-sm first-letter:uppercase">
                    <Link href={genreHref(g)} className="hover:text-accent-soft">
                      {genreLabel(g)}
                    </Link>
                    <BotonGuardar
                      list="tastes"
                      kind="GENRE"
                      name={g}
                      savedId={tastes.find((t) => t.kind === "GENRE" && t.name === g.toLowerCase())?.id ?? null}
                      loggedIn={loggedIn}
                      size="sm"
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <SectionTitle>Canciones principales</SectionTitle>
            <ol className="divide-y divide-line rounded-2xl border border-line">
              {artist.topTracks.map((t, i) => (
              <Fragment key={t.name}>
                <li key={t.name} className="flex items-center gap-4 px-4 py-2.5">
                  <span className="w-5 text-sm text-muted tabular-nums">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <BotonPreview artist={artist.name} track={t.name} />
                  <BotonAbrirEn artist={artist.name} track={t.name} />
                  <BotonGuardar list="favorites" kind="TRACK" name={t.name} artistName={artist.name} savedId={favId("TRACK", t.name, artist.name)} loggedIn={loggedIn} size="sm" />
                </li>
                <SugerenciasTras kind="TRACK" name={t.name} artist={artist.name} layout="list" />
              </Fragment>
              ))}
            </ol>
          </section>
        </div>

        <div className="space-y-10">
        <section>
          <SectionTitle>Perfil de sonido</SectionTitle>
          <Suspense fallback={<PerfilSonidoCargando />}>
            <SonidoDelArtista name={artist.name} />
          </Suspense>
        </section>
        <section>
          <SectionTitle>Álbumes</SectionTitle>
          <div className="grid grid-cols-2 gap-3">
            {artist.topAlbums.map((al) => (
            <Fragment key={al.name}>
              <div key={al.name} data-tarjeta>
                <Link href={albumHref(artist.name, al.name)} className="relative block aspect-square overflow-hidden rounded-xl border border-line transition hover:border-accent/60 hover:opacity-90">
                  <Portada src={al.image} seed={`${al.artist}${al.name}`} alt={`Portada de ${al.name}`} sizes="(min-width: 1024px) 20vw, 50vw" />
                </Link>
                <div className="mt-2 flex items-start gap-2">
                  <Link href={albumHref(artist.name, al.name)} className="min-w-0 flex-1 truncate text-sm hover:text-accent-soft">
                    {al.name}
                  </Link>
                  <BotonGuardar list="favorites" kind="ALBUM" name={al.name} artistName={artist.name} savedId={favId("ALBUM", al.name, artist.name)} loggedIn={loggedIn} size="sm" />
                </div>
              </div>
              <SugerenciasTras kind="ALBUM" name={al.name} artist={artist.name} />
            </Fragment>
            ))}
          </div>
        </section>
        </div>
      </div>

      {artist.similar.length > 0 && (
        <section className="mx-auto mt-14 max-w-6xl px-4 sm:px-6">
          <SectionTitle>Artistas similares</SectionTitle>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
            {artist.similar.map((s) => (
            <Fragment key={s.name}>
              <ArtistTile
                key={s.name}
                name={s.name}
                subtitle={`${Math.round(s.match * 100)} % de similitud`}
                action={<BotonGuardar list="favorites" kind="ARTIST" name={s.name} savedId={favId("ARTIST", s.name)} loggedIn={loggedIn} size="sm" />}
              />
              <SugerenciasTras kind="ARTIST" name={s.name} />
            </Fragment>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
