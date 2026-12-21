"use client";

import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import { ArtistImage } from "@/components/artist-image";
import { BotonGuardar } from "@/components/boton-guardar";
import { BotonPreview } from "@/components/boton-preview";
import { BotonAbrirEn } from "@/components/boton-abrir-en";
import { Portada } from "@/components/portada";
import { SugerenciasTras } from "@/components/sugerencias-tras";
import { ArtistTile } from "@/components/ui";
import { api } from "@/lib/api-client";
import { genreLabel } from "@/lib/genres";
import { albumHref, artistHref, type Level, type MoreProgress, type MoreSection } from "@/lib/types";

const MAX_FAILS = 4;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Secciones extra y variadas. Cuantos más datos hay de la persona, más salen.
// Se van enseñando según están listas; las nuevas salen debajo.
export function MasParaTi({ favIds }: { favIds: Record<string, string> }) {
  const [data, setData] = useState<MoreProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const sections = data?.sections ?? [];
  const live = !failed && !data?.done;

  useEffect(() => {
    if (failed) return;
    let stop = false;
    void (async () => {
      let query = "";
      for (let fails = 0; !stop; ) {
        try {
          const p = await api<MoreProgress>(`/me/recommendations/more/progress${query}`);
          if (stop) return;
          fails = 0;
          query = `?job=${p.job}&since=${p.version}`;
          setData(p);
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
  }, [failed]);

  return (
    <div className="space-y-14">
      {data && <Nivel level={data.level} count={live ? 0 : sections.length} />}
      {sections.map((s) => (
        <section key={s.id} className="animate-fade-up">
          <h3 className="text-xl font-semibold tracking-tight first-letter:uppercase">{titulo(s)}</h3>
          <p className="mt-1 mb-5 text-sm text-muted">{s.subtitle}</p>
          <Contenido section={s} favIds={favIds} />
        </section>
      ))}
      {live && (
        <div>
          <p role="status" className="mb-6 text-sm text-muted">
            {sections.length === 0 ? "Preparando más secciones para ti…" : "Buscando más secciones…"}
          </p>
          <div aria-hidden="true" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="aspect-[4/3] animate-pulse rounded-2xl bg-surface" />
            ))}
          </div>
        </div>
      )}
      {failed && (
        <div role="alert" className="rounded-2xl border border-line bg-surface p-6">
          <p>{sections.length === 0 ? "No se han podido cargar más recomendaciones ahora mismo." : "No se han podido cargar las secciones que faltan."}</p>
          <button type="button" onClick={() => setFailed(false)} className="mt-4 rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-white hover:bg-accent-strong">
            Probar de nuevo
          </button>
        </div>
      )}
    </div>
  );
}

// Los géneros, con su nombre en español
function titulo(s: MoreSection): string {
  const [kind, tag] = s.id.split(":");
  if (kind === "genero") return `Imprescindibles de ${genreLabel(tag)}`;
  return kind === "nuevo" ? `Para asomarte a ${genreLabel(tag)}` : s.title;
}

function Contenido({ section, favIds }: { section: MoreSection; favIds: Record<string, string> }) {
  const fav = (kind: string, artist: string, name: string) => favIds[`${kind}|${kind === "ARTIST" ? "" : artist}|${name}`.toLowerCase()] ?? null;
  if (section.kind === "ARTIST") {
    return (
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {section.items.map((a) => (
          <Fragment key={a.name}>
            <ArtistTile name={a.name} subtitle={a.reason} action={<BotonGuardar list="favorites" kind="ARTIST" name={a.name} savedId={fav("ARTIST", "", a.name)} loggedIn size="sm" />} />
            <SugerenciasTras kind="ARTIST" name={a.name} />
          </Fragment>
        ))}
      </div>
    );
  }
  if (section.kind === "TRACK") {
    return (
      <ol className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
        {section.items.map((t) => (
          <Fragment key={`${t.artist}-${t.name}`}>
            <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl py-3 transition-colors hover:bg-surface sm:flex-nowrap sm:gap-4 sm:px-3">
              <ArtistImage name={t.artist} className="h-12 w-12 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{t.name}</p>
                <Link href={artistHref(t.artist)} className="block truncate text-sm text-foreground/80 hover:text-accent-soft">
                  {t.artist}
                </Link>
                <p className="truncate text-xs text-muted">{t.reason}</p>
              </div>
              {/* En el móvil, los botones debajo del texto para que se lea el título */}
              <div className="flex w-full shrink-0 items-center justify-end gap-1 sm:w-auto">
                <BotonPreview artist={t.artist} track={t.name} />
                <BotonAbrirEn artist={t.artist} track={t.name} />
                <BotonGuardar list="favorites" kind="TRACK" name={t.name} artistName={t.artist} savedId={fav("TRACK", t.artist, t.name)} loggedIn size="sm" />
              </div>
            </li>
            <SugerenciasTras kind="TRACK" name={t.name} artist={t.artist} layout="list" />
          </Fragment>
        ))}
      </ol>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {section.items.map((al) => (
        <Fragment key={`${al.artist}-${al.name}`}>
          <div data-tarjeta>
            <Link href={albumHref(al.artist, al.name)} className="relative block aspect-square overflow-hidden rounded-2xl border border-line transition hover:border-accent/60 hover:opacity-90">
              <Portada src={al.image} seed={`${al.artist}${al.name}`} alt={`Portada de ${al.name}`} sizes="(min-width: 1024px) 25vw, 50vw" />
            </Link>
            <div className="mt-3 flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-2">
              <div className="min-w-0 flex-1">
                <Link href={albumHref(al.artist, al.name)} className="block truncate font-medium hover:text-accent-soft">
                  {al.name}
                </Link>
                <Link href={artistHref(al.artist)} className="block truncate text-sm text-foreground/80 hover:text-accent-soft">
                  {al.artist}
                </Link>
                <p className="mt-1 line-clamp-2 text-xs text-muted">{al.reason}</p>
              </div>
              <div className="self-end sm:self-auto">
                <BotonGuardar list="favorites" kind="ALBUM" name={al.name} artistName={al.artist} savedId={fav("ALBUM", al.artist, al.name)} loggedIn size="sm" />
              </div>
            </div>
          </div>
          <SugerenciasTras kind="ALBUM" name={al.name} artist={al.artist} />
        </Fragment>
      ))}
    </div>
  );
}

// Cuánto sabe la web de ti y qué falta para el siguiente nivel
function Nivel({ level, count }: { level: Level; count: number }) {
  const share = level.next === null ? 1 : (level.points - level.from) / (level.next - level.from);
  return (
    <div className="rounded-2xl border border-accent/40 bg-accent/[0.07] p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-semibold">Nivel {level.level} de 5</p>
        <p className="text-sm text-muted">
          {count === 0 ? "" : count === 1 ? "1 sección extra" : `${count} secciones extra`}
        </p>
      </div>
      <div role="img" aria-label={`Progreso hacia el siguiente nivel: ${Math.round(share * 100)} %`} className="mt-3 h-2 rounded-full bg-line">
        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(3, share * 100)}%` }} />
      </div>
      <p className="mt-3 text-sm text-foreground/85">
        {level.missing === null
          ? "Ya tenemos todo lo que necesitamos para darte el máximo de recomendaciones."
          : `Cuanto más nos cuentes, más recomendaciones y más variadas. Te faltan ${level.missing} ${level.missing === 1 ? "punto" : "puntos"} para el siguiente nivel: un artista o una canción en tus gustos suman 2; un género o un me gusta, 1; dos no me gusta, 1.`}
      </p>
      {level.missing !== null && (
        <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <Link href="/mi-musica" className="text-accent-soft hover:underline">
            Añadir gustos
          </Link>
          <Link href="/importar" className="text-accent-soft hover:underline">
            Importar lo que escucho
          </Link>
        </p>
      )}
    </div>
  );
}
