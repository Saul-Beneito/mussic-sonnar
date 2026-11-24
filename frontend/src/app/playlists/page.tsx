import type { Metadata } from "next";
import { Suspense } from "react";
import { GuestBanner } from "@/components/guest-banner";
import { LoginPrompt, PageHeader } from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api-server";
import type { PlaylistSummary } from "@/lib/types";
import { Playlists } from "./playlists";

export const metadata: Metadata = { title: "Playlists" };

async function Contenido() {
  const user = await getCurrentUser();
  if (!user) return <LoginPrompt next="/playlists" text="Inicia sesión para crear y guardar playlists." />;
  const data = await apiGet<{ items: PlaylistSummary[] }>("/me/playlists");
  return (
    <>
      <GuestBanner user={user} className="mb-8" text="Tus playlists se guardan solo en este navegador. Crea una cuenta o inicia sesión para no perderlas." />
      <Playlists items={data?.items ?? []} />
    </>
  );
}

export default function PlaylistsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <PageHeader title="Playlists" subtitle="Crea las tuyas o deja que las hagamos con tus gustos, y llévatelas a donde escuches música." />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}
