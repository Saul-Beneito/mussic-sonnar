import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { apiGet, getCurrentUser, getFavorites } from "@/lib/api-server";
import type { PlaylistFull } from "@/lib/types";
import { Detalle } from "./detalle";

export const metadata: Metadata = { title: "Playlist" };

// Con ?exportar=1 (el botón de la lista de playlists) se abre directamente el panel de exportar
async function Contenido({ params, searchParams }: PageProps<"/playlists/[id]">) {
  const [{ id }, { exportar }] = await Promise.all([params, searchParams]);
  const user = await getCurrentUser();
  const [playlist, favorites] = await Promise.all([user ? apiGet<PlaylistFull>(`/me/playlists/${encodeURIComponent(id)}`) : null, user ? getFavorites() : []]);
  if (!playlist) notFound();
  const tracks = favorites.filter((f) => f.kind === "TRACK").map((f) => ({ id: f.id, name: f.name, artistName: f.artistName! }));
  return <Detalle key={playlist.id} playlist={playlist} favorites={tracks} exporting={exportar === "1"} />;
}

export default function Page({ params, searchParams }: PageProps<"/playlists/[id]">) {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 sm:px-6">
      <Suspense fallback={<div className="mt-12 h-96 animate-pulse rounded-2xl bg-surface" />}>
        <Contenido params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
