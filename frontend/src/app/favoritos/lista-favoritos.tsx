"use client";

import Link from "next/link";
import { useState } from "react";
import { motion } from "motion/react";
import { BotonGuardar } from "@/components/boton-guardar";
import { BotonPlaylist } from "@/components/boton-playlist";
import { BotonPreview } from "@/components/boton-preview";
import { BotonAbrirEn } from "@/components/boton-abrir-en";
import { CoverArt } from "@/components/cover-art";
import { Tabs } from "@/components/tabs";
import { ArtistTile } from "@/components/ui";
import { albumHref, artistHref, type Favorite } from "@/lib/types";

type Tab = "artistas" | "canciones" | "albumes";

const tabs: { id: Tab; label: string }[] = [
  { id: "artistas", label: "Artistas" },
  { id: "canciones", label: "Canciones" },
  { id: "albumes", label: "Álbumes" },
];

function Vacio({ text }: { text: string }) {
  return (
    <p className="rounded-2xl border border-dashed border-line p-8 text-center text-muted">
      {text}{" "}
      <Link href="/buscar" className="text-accent-soft hover:underline">
        Buscar música
      </Link>
    </p>
  );
}

export function ListaFavoritos({ items }: { items: Favorite[] }) {
  const [tab, setTab] = useState<Tab>("artistas");
  const artists = items.filter((f) => f.kind === "ARTIST");
  const tracks = items.filter((f) => f.kind === "TRACK");
  const albums = items.filter((f) => f.kind === "ALBUM");

  return (
    <>
      <p className="mb-4 text-sm text-muted">
        ¿Quieres escucharlas en orden o llevártelas a otra app?{" "}
        <Link href="/playlists" className="text-accent-soft hover:underline">
          Ve a tus playlists
        </Link>
        .
      </p>
      <Tabs label="Tipo de favorito" tabs={tabs.map((t) => ({ ...t, label: `${t.label} (${{ artistas: artists, canciones: tracks, albumes: albums }[t.id].length})` }))} value={tab} onChange={setTab} />
      <motion.div key={tab} role="tabpanel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="mt-6">
        {tab === "artistas" &&
          (artists.length === 0 ? (
            <Vacio text="Aún no tienes artistas favoritos." />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {artists.map((f) => (
                <ArtistTile key={f.id} name={f.name} action={<BotonGuardar list="favorites" noMeGusta={false} kind="ARTIST" name={f.name} savedId={f.id} loggedIn size="sm" />} />
              ))}
            </div>
          ))}
        {tab === "canciones" &&
          (tracks.length === 0 ? (
            <Vacio text="Aún no tienes canciones favoritas." />
          ) : (
            <ol>
              {tracks.map((f, i) => (
                <li key={f.id} className="flex items-center gap-3 rounded-xl py-3 transition-colors hover:bg-surface sm:gap-4 sm:px-3">
                  <span className="hidden w-5 text-right text-sm text-muted tabular-nums sm:block">{i + 1}</span>
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg">
                    <CoverArt seed={`${f.artistName}${f.name}`} className="h-full w-full" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{f.name}</p>
                    <Link href={artistHref(f.artistName!)} className="truncate text-sm text-muted hover:text-accent-soft">
                      {f.artistName}
                    </Link>
                  </div>
                  <BotonPreview artist={f.artistName!} track={f.name} />
                  <BotonAbrirEn artist={f.artistName!} track={f.name} />
                  <BotonPlaylist name={f.name} artist={f.artistName!} />
                  <BotonGuardar list="favorites" noMeGusta={false} kind="TRACK" name={f.name} artistName={f.artistName!} savedId={f.id} loggedIn size="sm" />
                </li>
              ))}
            </ol>
          ))}
        {tab === "albumes" &&
          (albums.length === 0 ? (
            <Vacio text="Aún no tienes álbumes favoritos." />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {albums.map((f) => (
                <div key={f.id} className="relative">
                  <Link href={albumHref(f.artistName!, f.name)} className="block overflow-hidden rounded-2xl border border-line transition hover:border-accent/60 hover:opacity-90">
                    <CoverArt seed={`${f.artistName}${f.name}`} className="aspect-square w-full" />
                  </Link>
                  <div className="mt-3 flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <Link href={albumHref(f.artistName!, f.name)} className="block truncate font-medium hover:text-accent-soft">
                        {f.name}
                      </Link>
                      <Link href={artistHref(f.artistName!)} className="text-sm text-muted hover:text-accent-soft">
                        {f.artistName}
                      </Link>
                    </div>
                    <BotonGuardar list="favorites" noMeGusta={false} kind="ALBUM" name={f.name} artistName={f.artistName!} savedId={f.id} loggedIn size="sm" />
                  </div>
                </div>
              ))}
            </div>
          ))}
      </motion.div>
    </>
  );
}
