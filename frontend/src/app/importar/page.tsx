import type { Metadata } from "next";
import { Suspense } from "react";
import { GuestBanner } from "@/components/guest-banner";
import { PageHeader } from "@/components/ui";
import { apiGet, getCurrentUser, getListens, getTastes } from "@/lib/api-server";
import type { PlaylistFull } from "@/lib/types";
import { Importar } from "./importar";

export const metadata: Metadata = { title: "Importar mis gustos" };

// Con ?playlist=<id> (botón «Pasar a mis gustos» de una playlist) se abre ya para elegir qué guardar de ella
async function Contenido({ searchParams }: { searchParams: PageProps<"/importar">["searchParams"] }) {
  const [{ playlist: id }, user] = await Promise.all([searchParams, getCurrentUser()]);
  // Sin sesión todavía: la cabecera está creando el usuario invitado y recargará la página
  if (!user) return <p className="text-sm text-muted">Preparando tu perfil de invitado…</p>;
  const playlistId = typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
  const [tastes, listens, playlist] = await Promise.all([getTastes(), getListens(), playlistId ? apiGet<PlaylistFull>(`/me/playlists/${playlistId}`) : null]);
  return (
    <>
      <GuestBanner user={user} className="mb-8" />
      <Importar tastes={tastes} listens={listens?.sources ?? []} playlist={playlist && playlist.items.length > 0 ? playlist : null} />
    </>
  );
}

export default function ImportarPage({ searchParams }: PageProps<"/importar">) {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 sm:px-6">
      <PageHeader title="Importar mis gustos" subtitle="Trae lo que ya escuchas y elige qué añadir a tu perfil. No hace falta dar ninguna contraseña." />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface" />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
