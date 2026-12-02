import Link from "next/link";
import { Fragment } from "react";
import { ArtistImage } from "@/components/artist-image";
import { BotonGuardar } from "@/components/boton-guardar";
import { BotonPreview } from "@/components/boton-preview";
import { BotonAbrirEn } from "@/components/boton-abrir-en";
import { Portada } from "@/components/portada";
import { SugerenciasTras } from "@/components/sugerencias-tras";
import { ArtistTile } from "@/components/ui";
import { apiGet } from "@/lib/api-server";
import { genreLabel } from "@/lib/genres";
import { albumHref, artistHref, type MoreResult, type MoreSection } from "@/lib/types";

// Secciones extra y variadas. Cuantos más datos hay de la persona, más salen.
export async function MasParaTi({ favIds }: { favIds: Record<string, string> }) {
  const data = await apiGet<MoreResult>("/me/recommendations/more", 90000);
  if (!data) return <p className="mt-16 text-sm text-muted">No se han podido cargar más recomendaciones ahora mismo. Recarga la página en un momento.</p>;
  return (
    <div className="space-y-14">
      <Nivel level={data.level} count={data.sections.length} />
      {data.sections.map((s) => (
        <section key={s.id}>
          <h3 className="text-xl font-semibold tracking-tight first-letter:uppercase">{titulo(s)}</h3>
          <p className="mt-1 mb-5 text-sm text-muted">{s.subtitle}</p>
          <Contenido section={s} favIds={favIds} />
        </section>
      ))}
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
      <ol className="grid gap-x-8 lg:grid-cols-2">
        {section.items.map((t) => (
          <Fragment key={`${t.artist}-${t.name}`}>
            <li className="flex items-center gap-3 rounded-xl py-3 transition-colors hover:bg-surface sm:gap-4 sm:px-3">
              <ArtistImage name={t.artist} className="h-12 w-12 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{t.name}</p>
                <Link href={artistHref(t.artist)} className="block truncate text-sm text-foreground/80 hover:text-accent-soft">
                  {t.artist}
                </Link>
                <p className="truncate text-xs text-muted">{t.reason}</p>
              </div>
              <BotonPreview artist={t.artist} track={t.name} />
              <BotonAbrirEn artist={t.artist} track={t.name} />
              <BotonGuardar list="favorites" kind="TRACK" name={t.name} artistName={t.artist} savedId={fav("TRACK", t.artist, t.name)} loggedIn size="sm" />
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
              <BotonGuardar list="favorites" kind="ALBUM" name={al.name} artistName={al.artist} savedId={fav("ALBUM", al.artist, al.name)} loggedIn size="sm" />
            </div>
          </div>
          <SugerenciasTras kind="ALBUM" name={al.name} artist={al.artist} />
        </Fragment>
      ))}
    </div>
  );
}

// Cuánto sabe la web de ti y qué falta para el siguiente nivel
function Nivel({ level, count }: { level: MoreResult["level"]; count: number }) {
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
