import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { BotonGuardar } from "@/components/boton-guardar";
import { SugerenciasTras } from "@/components/sugerencias-tras";
import { ArtistTile, PageHeader, SectionTitle } from "@/components/ui";
import { apiGet, getCurrentUser, getFavorites, getTastes } from "@/lib/api-server";
import { genreHref, genreLabel } from "@/lib/genres";
import { itemKey, type RecommendationsResult } from "@/lib/types";
import { ExploradorGeneros } from "./explorador-generos";

export const metadata: Metadata = { title: "Explorar" };

// Lo personal sale de las mismas recomendaciones que Descubrir (guardadas 30 minutos)
async function ParaTi() {
  const user = await getCurrentUser();
  if (!user) return null;
  const [data, favorites, tastes] = await Promise.all([apiGet<RecommendationsResult>("/me/recommendations", 60000), getFavorites(), getTastes()]);

  if (data?.empty) {
    return (
      <p className="mt-16 text-sm text-muted">
        <Link href="/test" className="text-accent-soft hover:underline">
          Haz el test de gustos
        </Link>{" "}
        y aquí verás géneros nuevos y artistas emergentes elegidos para ti.
      </p>
    );
  }
  if (!data) return null;

  const favId = (name: string) => favorites.find((f) => f.kind === "ARTIST" && itemKey(f.name) === itemKey(name))?.id ?? null;
  const tasteId = (tag: string) => tastes.find((t) => t.kind === "GENRE" && t.name === tag)?.id ?? null;
  // Emergentes de los tres modos, sin repetir
  const emerging = [...new Map([...data.modes.descubrimiento, ...data.modes.fuera, ...data.modes.parecidos].filter((r) => r.emerging).map((r) => [r.name, r])).values()].slice(0, 8);

  return (
    <>
      {data.newGenres.length > 0 && (
        <section className="mt-16">
          <SectionTitle>Géneros nuevos para ti</SectionTitle>
          <p className="mb-4 text-sm text-muted">Están cerca de lo que escuchas y todavía no los tienes en tus gustos. Pulsa + para añadirlos.</p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.newGenres.map((g) => (
              <li key={g.tag} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
                <div className="min-w-0 flex-1">
                  <Link href={genreHref(g.tag)} className="block truncate font-medium capitalize hover:text-accent-soft">
                    {genreLabel(g.tag)}
                  </Link>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted">{g.reason}</p>
                </div>
                <BotonGuardar list="tastes" kind="GENRE" name={g.tag} savedId={tasteId(g.tag)} loggedIn size="sm" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {emerging.length > 0 && (
        <section className="mt-16">
          <SectionTitle>Artistas emergentes para ti</SectionTitle>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {emerging.map((r) => (
              <Fragment key={r.name}>
                <ArtistTile
                  name={r.name}
                  subtitle={r.reason}
                  action={<BotonGuardar list="favorites" kind="ARTIST" name={r.name} savedId={favId(r.name)} loggedIn size="sm" />}
                />
                <SugerenciasTras kind="ARTIST" name={r.name} />
              </Fragment>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export default function ExplorarPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <PageHeader title="Explorar" subtitle="Entra en un género y descubre sus artistas, canciones y discos, también los menos conocidos." demo={false} />
      <ExploradorGeneros />
      <Suspense fallback={<div className="mt-16 h-40 animate-pulse rounded-2xl bg-surface" />}>
        <ParaTi />
      </Suspense>
    </main>
  );
}
