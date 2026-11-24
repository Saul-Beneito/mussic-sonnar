import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { BotonGuardar } from "@/components/boton-guardar";
import { BotonPreview } from "@/components/boton-preview";
import { SugerenciasTras } from "@/components/sugerencias-tras";
import { ArtistImage } from "@/components/artist-image";
import { Portada } from "@/components/portada";
import { FadeIn } from "@/components/fade-in";
import { GuestBanner } from "@/components/guest-banner";
import { ButtonLink, PageHeader, SectionTitle } from "@/components/ui";
import { apiGet, getCurrentUser, getFavorites } from "@/lib/api-server";
import { albumHref, artistHref, formatCount, itemKey, type RecommendationsResult } from "@/lib/types";
import { Recomendaciones } from "./recomendaciones";
import { SeccionesNav, type Seccion } from "./secciones-nav";

export const metadata: Metadata = { title: "Descubrir" };

function Cargando({ text }: { text: string }) {
  return (
    <div>
      <p className="mb-6 text-sm text-muted">{text}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="aspect-[4/3] animate-pulse rounded-2xl bg-surface" />
        ))}
      </div>
    </div>
  );
}

async function Contenido() {
  const user = await getCurrentUser();
  // Sin sesión todavía: la cabecera está creando el usuario invitado y recargará la página
  if (!user) return <Cargando text="Preparando tu perfil de invitado…" />;

  const [data, favorites] = await Promise.all([apiGet<RecommendationsResult>("/me/recommendations", 60000), getFavorites()]);

  if (!data) {
    return <p className="text-red-300">No se han podido calcular las recomendaciones ahora mismo. Prueba de nuevo en un momento.</p>;
  }

  if (data.empty) {
    return (
      <>
        <GuestBanner user={user} className="mb-8" />
        <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
          <h2 className="text-xl font-semibold">Cuéntanos qué te gusta</h2>
          <p className="mt-2 max-w-lg text-muted">
            Para recomendarte música necesitamos saber qué escuchas. Haz el test (son cuatro pasos) o elige tus artistas, canciones y géneros a mano.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <ButtonLink href="/test">Hacer el test</ButtonLink>
            <ButtonLink href="/importar" variant="ghost">
              Importar lo que escucho
            </ButtonLink>
            <ButtonLink href="/mi-musica" variant="ghost">
              Elegir a mano
            </ButtonLink>
          </div>
        </div>
      </>
    );
  }

  const favoriteIds: Record<string, string> = Object.fromEntries(favorites.filter((f) => f.kind === "ARTIST").map((f) => [f.name.toLowerCase(), f.id]));
  const favId = (kind: string, artist: string, name: string) =>
    favorites.find((f) => f.kind === kind && itemKey(f.name, f.artistName) === itemKey(name, artist))?.id ?? null;
  const delDia = data.modes.descubrimiento.find((r) => r.emerging) ?? data.modes.descubrimiento[0];
  const secciones: Seccion[] = [
    { id: "artistas" as const, label: "Artistas", count: data.modes[data.defaultMode].length },
    { id: "canciones" as const, label: "Canciones", count: data.tracks.length },
    { id: "albumes" as const, label: "Álbumes", count: data.albums.length },
  ].filter((x) => x.id === "artistas" || x.count > 0);

  return (
    <>
      <GuestBanner
        user={user}
        className="mb-8"
        text="Estas recomendaciones salen de los gustos que has guardado como invitado, solo en este navegador. Crea una cuenta o inicia sesión para no perderlos y para que tus recomendaciones se vayan actualizando."
      />
      <p className="text-sm text-muted">
        Basadas en {data.profile.artists} artistas, {data.profile.tracks} canciones, {data.profile.genres} géneros y {data.profile.likes} me gusta.
        Al dar a ❤ en algo, te enseñamos debajo tres cosas parecidas.{" "}
        <Link href="/mi-musica" className="text-accent-soft hover:underline">
          Ajustar mis gustos
        </Link>
      </p>

      <div className="mt-6" />
      <SeccionesNav secciones={secciones} />

      <section id="artistas" className="scroll-mt-36">
        <Recomendaciones data={data.modes} defaultMode={data.defaultMode} favoriteIds={favoriteIds} title="Artistas para ti" />
      </section>

      {data.tracks.length > 0 && (
        <section id="canciones" className="mt-16 scroll-mt-36">
          <h2 className="text-2xl font-semibold tracking-tight">Canciones para ti</h2>
          <p className="mt-2 mb-5 text-sm text-muted">Parecidas a tus canciones favoritas y de los artistas que te recomendamos. Dale a ❤ en una y verás debajo tres más de su estilo.</p>
          <ol className="grid gap-x-8 lg:grid-cols-2">
            {data.tracks.map((t) => (
            <Fragment key={`${t.artist}-${t.name}`}>
              <li key={`${t.artist}-${t.name}`} className="flex items-center gap-4 rounded-xl px-3 py-3 transition-colors hover:bg-surface">
                <ArtistImage name={t.artist} className="h-12 w-12 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{t.name}</p>
                  <Link href={artistHref(t.artist)} className="block truncate text-sm text-foreground/80 hover:text-accent-soft">
                    {t.artist}
                  </Link>
                  <p className="truncate text-xs text-muted">{t.reason}</p>
                </div>
                <span className="hidden text-xs text-accent-soft tabular-nums sm:block">{t.score}%</span>
                <BotonPreview artist={t.artist} track={t.name} available={t.playable} />
                <BotonGuardar list="favorites" kind="TRACK" name={t.name} artistName={t.artist} savedId={favId("TRACK", t.artist, t.name)} loggedIn size="sm" />
              </li>
              <SugerenciasTras kind="TRACK" name={t.name} artist={t.artist} layout="list" />
            </Fragment>
            ))}
          </ol>
        </section>
      )}

      {data.albums.length > 0 && (
        <section id="albumes" className="mt-16 scroll-mt-36">
          <h2 className="text-2xl font-semibold tracking-tight">Álbumes para ti</h2>
          <p className="mt-2 mb-5 text-sm text-muted">El disco más escuchado de algunos de los artistas que te recomendamos.</p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {data.albums.map((al) => (
            <Fragment key={`${al.artist}-${al.name}`}>
              <div key={`${al.artist}-${al.name}`} data-tarjeta>
                <Link href={albumHref(al.artist, al.name)} className="relative block aspect-square overflow-hidden rounded-2xl border border-line transition hover:border-accent/60 hover:opacity-90">
                  <Portada src={al.image} seed={`${al.artist}${al.name}`} alt={`Portada de ${al.name}`} sizes="(min-width: 1024px) 25vw, 50vw" />
                </Link>
                <div className="mt-3 flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <Link href={albumHref(al.artist, al.name)} className="block truncate font-medium hover:text-accent-soft">
                      {al.name}
                    </Link>
                    <Link href={artistHref(al.artist)} className="block truncate text-sm text-foreground/80 hover:text-accent-soft">
                      {al.artist}
                    </Link>
                    <p className="mt-1 line-clamp-2 text-xs text-muted">{al.reason}</p>
                  </div>
                  <BotonGuardar list="favorites" kind="ALBUM" name={al.name} artistName={al.artist} savedId={favId("ALBUM", al.artist, al.name)} loggedIn size="sm" />
                </div>
              </div>
              <SugerenciasTras kind="ALBUM" name={al.name} artist={al.artist} />
            </Fragment>
            ))}
          </div>
        </section>
      )}

      {delDia && (
        <FadeIn className="mt-16">
          <SectionTitle>Descubrimiento del día</SectionTitle>
          <Link href={artistHref(delDia.name)} className="group relative block overflow-hidden rounded-2xl border border-line">
            <ArtistImage name={delDia.name} size="xl" variant="genre" className="aspect-[16/9] w-full transition duration-500 group-hover:scale-105 sm:aspect-[21/9]" />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-6">
              <p className="text-xs tracking-[0.14em] text-accent-soft uppercase">{delDia.tags.join(" · ")}</p>
              <h3 className="mt-1 text-3xl font-semibold tracking-tight">{delDia.name}</h3>
              <p className="mt-1 text-sm text-foreground/80">
                {formatCount(delDia.listeners)} oyentes · {delDia.reason}
              </p>
            </div>
          </Link>
        </FadeIn>
      )}
    </>
  );
}

export default function DescubrirPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <PageHeader title="Descubrir" subtitle="Recomendaciones para ti, cada una con su motivo." demo={false} />
      <Suspense fallback={<Cargando text="Buscando artistas, canciones y álbumes para ti…" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}
