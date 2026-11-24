import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { apiGet, getCurrentUser, getFavorites } from "@/lib/api-server";
import type { PlaylistFull } from "@/lib/types";
import { Detalle } from "./detalle";

export const metadata: Metadata = { title: "Playlist" };

async function Contenido({ params }: { params: PageProps<"/playlists/[id]">["params"] }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const [playlist, favorites] = await Promise.all([user ? apiGet<PlaylistFull>(`/me/playlists/${encodeURIComponent(id)}`) : null, user ? getFavorites() : []]);
  if (!playlist) notFound();
  const tracks = favorites.filter((f) => f.kind === "TRACK").map((f) => ({ id: f.id, name: f.name, artistName: f.artistName! }));
  return <Detalle key={playlist.id} playlist={playlist} favorites={tracks} />;
}

export default function Page({ params }: PageProps<"/playlists/[id]">) {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 sm:px-6">
      <Suspense fallback={<div className="mt-12 h-96 animate-pulse rounded-2xl bg-surface" />}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}
