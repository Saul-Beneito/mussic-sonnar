"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { ArtistImage } from "@/components/artist-image";
import { BotonGuardar } from "@/components/boton-guardar";
import { BotonPreview } from "@/components/boton-preview";
import { BotonAbrirEn } from "@/components/boton-abrir-en";
import { FadeIn } from "@/components/fade-in";
import { SelectorIdiomas } from "@/components/idiomas";
import { Portada } from "@/components/portada";
import { SugerenciasTras } from "@/components/sugerencias-tras";
import { SectionTitle } from "@/components/ui";
import { api } from "@/lib/api-client";
import { genreLabel } from "@/lib/genres";
import { idiomasTexto } from "@/lib/idiomas";
import { advance, initialState, reload, share, type LiveState } from "@/lib/progreso";
import { albumHref, artistHref, formatCount, itemKey, type Favorite, type Progress } from "@/lib/types";
import { Recomendaciones } from "./recomendaciones";
import { SeccionesNav, type Seccion } from "./secciones-nav";

const MAX_FAILS = 4;
const cuantos = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Huecos que se van llenando
function Huecos({ n, className, as: Tag = "div" }: { n: number; className: string; as?: "div" | "li" }) {
  return Array.from({ length: n }, (_, i) => <Tag key={`hueco-${i}`} aria-hidden="true" className={`animate-pulse bg-surface ${className}`} />);
}

function Avance({ state }: { state: LiveState }) {
  const { data, stage } = state;
  const any = data.modes[data.defaultMode].length > 0;
  const text = !any
    ? "Buscando artistas que encajen contigo…"
    : stage === "artistas"
      ? "Te vamos enseñando lo que encontramos. Seguimos buscando más…"
      : "Ya casi está: buscando las últimas canciones…";
  return (
    <div className="mt-5">
      <p role="status" className="text-sm text-muted">
        {state.hold ? "Actualizando tus recomendaciones…" : text}
      </p>
      <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${share(state)}%` }} />
      </div>
    </div>
  );
}

// Descubrir: enseña lo que el servidor ya tiene y va pidiendo lo demás hasta que está todo
export function EnVivo({ initial, favorites, mas }: { initial: Progress; favorites: Favorite[]; mas: ReactNode }) {
  const [from, setFrom] = useState(initial);
  const [state, setState] = useState(() => initialState(initial));
  const [failed, setFailed] = useState(false);
  // Se han visto huecos: lo que llegue después aparece suave
  const [soft, setSoft] = useState(initial.done ? "" : "animate-fade-up");
  // La página se ha vuelto a pedir (idiomas, gustos...)
  if (from !== initial) {
    setFrom(initial);
    setState(reload(state, initial));
    setSoft(initial.done ? "" : "animate-fade-up");
    setFailed(false);
  }
  const { data, done } = state;
  const live = !done && !failed;

  useEffect(() => {
    if (done || failed) return;
    let stop = false;
    void (async () => {
      let { job, version } = state;
      for (let fails = 0; !stop; ) {
        try {
          const p = await api<Progress>(`/me/recommendations/progress?job=${job}&since=${version}`);
          if (stop) return;
          ({ job, version } = p);
          fails = 0;
          setState((s) => advance(s, p));
          if (p.done) return;
          await pause(300);
        } catch {
          if (++fails >= MAX_FAILS) {
            if (!stop) setFailed(true);
            return;
          }
          await pause(1500 * fails);
        }
      }
    })();
    return () => {
      stop = true;
    };
    // Solo al empezar o si la página se vuelve a pedir: dentro del bucle ya se lleva la cuenta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, done, failed]);

  const favoriteIds: Record<string, string> = Object.fromEntries(favorites.filter((f) => f.kind === "ARTIST").map((f) => [f.name.toLowerCase(), f.id]));
  const favId = (kind: string, artist: string, name: string) =>
    favorites.find((f) => f.kind === kind && itemKey(f.name, f.artistName) === itemKey(name, artist))?.id ?? null;
  const delDia = data.modes.descubrimiento.find((r) => r.emerging) ?? data.modes.descubrimiento[0];
  const artistas = data.modes[data.defaultMode].length;
  const canciones = data.tracks.length;
  const albumes = data.albums.length;
  const secciones = useMemo<Seccion[]>(
    () =>
      [
        { id: "artistas" as const, label: "Artistas", count: artistas },
        { id: "canciones" as const, label: "Canciones", count: canciones },
        { id: "albumes" as const, label: "Álbumes", count: albumes },
        // Las secciones extra se cargan después: no se sabe cuántas son
        { id: "mas" as const, label: "Más para ti" },
      ]
        .filter((x) => live || x.id === "artistas" || x.count === undefined || x.count > 0)
        // Mientras llegan, sin un 0
        .map((x) => (live && x.count === 0 ? { ...x, count: undefined } : x)),
    [artistas, canciones, albumes, live],
  );
  const nothing = data.languages.length > 0 && Object.values(data.modes).every((l) => l.length === 0) && data.tracks.length === 0;

  if (failed && artistas === 0) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-6">
        <p>No se han podido calcular las recomendaciones ahora mismo.</p>
        <button type="button" onClick={() => setFailed(false)} className="mt-4 rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-white hover:bg-accent-strong">
          Probar de nuevo
        </button>
      </div>
    );
  }

  return (
    <>
      <p className="text-sm text-muted">
        Basadas en {cuantos(data.profile.artists, "artista")}, {cuantos(data.profile.tracks, "canción", "canciones")}, {cuantos(data.profile.genres, "género")} y {data.profile.likes} me gusta.
        Al dar a ❤ en algo, te enseñamos debajo tres cosas parecidas.{" "}
        <Link href="/mi-musica" className="text-accent-soft hover:underline">
          Ajustar mis gustos
        </Link>
      </p>

      <SelectorIdiomas key={data.languages.join()} initial={data.languages} className="mt-5" />
      {!live && data.languagesPending > 0 && (
        <p className="mt-3 text-sm text-muted">Estamos averiguando en qué idioma canta{data.languagesPending === 1 ? " 1 artista" : `n ${data.languagesPending} artistas`} más. Recarga en un momento y saldrán más recomendaciones.</p>
      )}
      {!live && nothing && (
        <p className="mt-6 rounded-2xl border border-line bg-surface p-5 text-sm">
          No hemos encontrado recomendaciones en {idiomasTexto(data.languages).toLowerCase()} cercanas a tus gustos. Añade algún artista que cante en ese idioma, o marca más idiomas.
        </p>
      )}

      {live && <Avance state={state} />}

      <div className="mt-6" />
      <SeccionesNav secciones={secciones} />

      <section id="artistas" className="scroll-mt-36">
        <Recomendaciones data={data.modes} defaultMode={data.defaultMode} favoriteIds={favoriteIds} title="Artistas para ti" live={live} />
      </section>

      {(live || data.tracks.length > 0) && (
        <section id="canciones" className="mt-16 scroll-mt-36">
          <h2 className="text-2xl font-semibold tracking-tight">Canciones para ti</h2>
          <p className="mt-2 mb-5 text-sm text-muted">Parecidas a tus canciones favoritas y de los artistas que te recomendamos. Dale a ❤ en una y verás debajo tres más de su estilo.</p>
          <ol className="grid gap-x-8 lg:grid-cols-2">
            {data.tracks.map((t) => (
            <Fragment key={`${t.artist}-${t.name}`}>
              <li className={`${soft} flex items-center gap-4 rounded-xl px-3 py-3 transition-colors hover:bg-surface`}>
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
                <BotonAbrirEn artist={t.artist} track={t.name} />
                <BotonGuardar list="favorites" kind="TRACK" name={t.name} artistName={t.artist} savedId={favId("TRACK", t.artist, t.name)} loggedIn size="sm" />
              </li>
              <SugerenciasTras kind="TRACK" name={t.name} artist={t.artist} layout="list" />
            </Fragment>
            ))}
            {live && <Huecos n={data.tracks.length === 0 ? 4 : 2} className="mx-3 my-3 h-12 rounded-xl" as="li" />}
          </ol>
        </section>
      )}

      {(live || data.albums.length > 0) && (
        <section id="albumes" className="mt-16 scroll-mt-36">
          <h2 className="text-2xl font-semibold tracking-tight">Álbumes para ti</h2>
          <p className="mt-2 mb-5 text-sm text-muted">El disco más escuchado de algunos de los artistas que te recomendamos.</p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {data.albums.map((al) => (
            <Fragment key={`${al.artist}-${al.name}`}>
              <div className={soft} data-tarjeta>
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
            {live && <Huecos n={data.albums.length === 0 ? 4 : 2} className="aspect-square rounded-2xl" />}
          </div>
        </section>
      )}

      <section id="mas" className="mt-16 scroll-mt-36">
        <h2 className="mb-6 text-2xl font-semibold tracking-tight">Más para ti</h2>
        {mas}
      </section>

      {!live && delDia && (
        <FadeIn className="mt-16">
          <SectionTitle>Descubrimiento del día</SectionTitle>
          <Link href={artistHref(delDia.name)} className="group relative block overflow-hidden rounded-2xl border border-line">
            <ArtistImage name={delDia.name} size="xl" variant="genre" className="aspect-[16/9] w-full transition duration-500 group-hover:scale-105 sm:aspect-[21/9]" />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-6">
              <p className="text-xs tracking-[0.14em] text-accent-soft uppercase">{delDia.tags.map(genreLabel).join(" · ")}</p>
              <h3 className="mt-1 text-3xl font-semibold tracking-tight">{delDia.name}</h3>
              <p className="mt-1 text-sm text-foreground/80">
                {formatCount(delDia.listeners)} fans · {delDia.reason}
              </p>
            </div>
          </Link>
        </FadeIn>
      )}
    </>
  );
}
