import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BotonGuardar } from "@/components/boton-guardar";
import { CoverArt } from "@/components/cover-art";
import { FadeIn } from "@/components/fade-in";
import { GuestBanner } from "@/components/guest-banner";
import { ArtistTile, LoginPrompt, PageHeader, SectionTitle } from "@/components/ui";
import { PerfilSonido, PerfilSonidoCargando } from "@/components/perfil-sonido";
import { apiGet, getCurrentUser, getFavorites, getTastes } from "@/lib/api-server";
import { artistHref, type UserSound } from "@/lib/types";
import { SelectorIdiomas } from "@/components/idiomas";
import { EditorGustos } from "./editor-gustos";
import { Escuchas } from "./escuchas";
import { Estadisticas } from "./estadisticas";

export const metadata: Metadata = { title: "Mi Música" };

const monthYear = new Intl.DateTimeFormat("es", { month: "long", year: "numeric" });

async function TuSonido() {
  const data = await apiGet<UserSound>("/me/sound");
  if (!data) return <p className="text-sm text-muted">No se ha podido calcular tu sonido ahora mismo. Prueba de nuevo en un momento.</p>;
  if (data.total === 0) return <p className="text-sm text-muted">Añade algún artista o canción a tus gustos y aquí verás cómo suena lo que escuchas.</p>;
  if (!data.profile) {
    return (
      <p className="text-sm text-muted">
        {data.pending > 0 ? "Estamos calculando el sonido de tus artistas. Vuelve en un momento." : "Todavía no hay datos del sonido de tus artistas."}
      </p>
    );
  }
  return (
    <PerfilSonido
      sound={data.profile}
      description={data.description ?? "de todo un poco"}
      note={`Media de ${data.artists} de tus ${data.total} artistas${data.pending > 0 ? " (el resto se está calculando)" : ""}.`}
    >
      {data.extremes && (
        <p className="text-sm text-foreground/85">
          De tus artistas, el más tranquilo es{" "}
          <Link href={artistHref(data.extremes.calm)} className="text-accent-soft hover:underline">
            {data.extremes.calm}
          </Link>{" "}
          y el más enérgico,{" "}
          <Link href={artistHref(data.extremes.intense)} className="text-accent-soft hover:underline">
            {data.extremes.intense}
          </Link>
          .
        </p>
      )}
    </PerfilSonido>
  );
}

async function Contenido() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <LoginPrompt
        next="/mi-musica"
        text="Crea una cuenta o inicia sesión para elegir tus artistas, canciones y géneros favoritos. Con ellos prepararemos tus recomendaciones."
        extra={
          <p className="mt-5 text-sm text-muted">
            ¿Prefieres empezar sin cuenta?{" "}
            <Link href="/test" className="text-accent-soft hover:underline">
              Haz el test de gustos
            </Link>
            : se guarda en este navegador y lo pasas a tu cuenta cuando te registres.
          </p>
        }
      />
    );
  }

  const [tastes, favorites, settings] = await Promise.all([getTastes(), getFavorites(), apiGet<{ languages: string[] }>("/me/settings")]);
  const count = (k: string) => tastes.filter((t) => t.kind === k).length;
  const favoriteArtists = favorites.filter((f) => f.kind === "ARTIST");
  const stats = [
    { value: count("ARTIST"), label: "artistas de referencia" },
    { value: count("TRACK"), label: "canciones de referencia" },
    { value: count("GENRE"), label: "géneros de referencia" },
    { value: favorites.length, label: "favoritos guardados" },
  ];
  const displayName = user.isGuest ? "Invitado" : (user.name ?? user.email?.split("@")[0] ?? "Tu perfil");

  return (
    <>
      <GuestBanner user={user} className="mb-10" />
      <FadeIn className="flex items-center gap-5 sm:gap-7">
        <div className="h-24 w-24 shrink-0 overflow-hidden rounded-full border-2 border-accent/70 shadow-[0_0_40px_-6px] shadow-accent/60 sm:h-32 sm:w-32">
          <CoverArt seed={user.id} variant="avatar" className="h-full w-full" />
        </div>
        <div>
          <p className="text-2xl font-semibold tracking-tight sm:text-3xl">{displayName}</p>
          <p className="mt-1 text-muted">
            {user.isGuest ? "Perfil guardado solo en este navegador" : `En Mussic Sonnar desde ${monthYear.format(new Date(user.createdAt))}`}
          </p>
        </div>
      </FadeIn>

      <dl className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col rounded-2xl border border-line bg-surface p-5">
            <dt className="text-sm text-muted">{s.label}</dt>
            <dd className="order-first text-3xl font-semibold tracking-tight">{s.value}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-12">
        <SectionTitle>Tus gustos de referencia</SectionTitle>
        <p className="mb-5 max-w-2xl text-sm text-muted">
          Elige los artistas, canciones y géneros que más te gustan. Son el punto de partida de tus recomendaciones. También puedes{" "}
          <Link href="/test" className="text-accent-soft hover:underline">
            hacer el test de gustos
          </Link>{" "}
          o{" "}
          <Link href="/importar" className="text-accent-soft hover:underline">
            importar lo que escuchas
          </Link>
          .
        </p>
        <EditorGustos initial={tastes} />
      </section>

      <section className="mt-12">
        <SectionTitle>Idiomas en los que escuchas</SectionTitle>
        <SelectorIdiomas key={settings?.languages.join()} initial={settings?.languages ?? []} />
      </section>

      <section className="mt-14">
        <SectionTitle>Tu sonido</SectionTitle>
        <div className="max-w-2xl">
          <Suspense fallback={<PerfilSonidoCargando />}>
            <TuSonido />
          </Suspense>
        </div>
      </section>

      <section className="mt-14">
        <SectionTitle
          action={
            <Link href="/favoritos" className="text-sm text-accent-soft hover:underline">
              Ver todos
            </Link>
          }
        >
          Artistas favoritos
        </SectionTitle>
        {favoriteArtists.length === 0 ? (
          <p className="text-sm text-muted">
            Aún no tienes artistas favoritos. <Link href="/buscar" className="text-accent-soft hover:underline">Busca uno</Link> y pulsa el corazón.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {favoriteArtists.slice(0, 8).map((f) => (
              <ArtistTile key={f.id} name={f.name} action={<BotonGuardar list="favorites" noMeGusta={false} kind="ARTIST" name={f.name} savedId={f.id} loggedIn size="sm" />} />
            ))}
          </div>
        )}
      </section>

      <Suspense fallback={<div className="mt-14 h-40 animate-pulse rounded-2xl bg-surface" />}>
        <Escuchas />
      </Suspense>

      <Suspense fallback={<div className="mt-14 h-72 animate-pulse rounded-2xl bg-surface" />}>
        <Estadisticas />
      </Suspense>

      <section className="mt-14">
        <SectionTitle
          action={
            <Link href="/playlists" className="text-sm text-accent-soft hover:underline">
              Ver todas
            </Link>
          }
        >
          Tus playlists
        </SectionTitle>
        <p className="text-sm text-muted">
          <Link href="/playlists" className="text-accent-soft hover:underline">
            Crea una playlist
          </Link>{" "}
          con lo que te gusta, o deja que te la hagamos, y llévatela a Spotify, Apple Music o YouTube Music.
        </p>
      </section>
    </>
  );
}

export default function MiMusicaPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <PageHeader title="Mi Música" />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}
