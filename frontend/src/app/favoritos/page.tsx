import type { Metadata } from "next";
import { Suspense } from "react";
import { GuestBanner } from "@/components/guest-banner";
import { LoginPrompt, PageHeader } from "@/components/ui";
import { getCurrentUser, getFavorites } from "@/lib/api-server";
import { ListaFavoritos } from "./lista-favoritos";

export const metadata: Metadata = { title: "Favoritos" };

async function Contenido() {
  const user = await getCurrentUser();
  if (!user) return <LoginPrompt next="/favoritos" text="Inicia sesión para ver y guardar tus artistas, canciones y álbumes favoritos." />;
  return (
    <>
      <GuestBanner
        user={user}
        className="mb-8"
        text="Tus favoritos se guardan solo en este navegador. Crea una cuenta o inicia sesión para no perderlos y para que tus recomendaciones se vayan actualizando con ellos."
      />
      <ListaFavoritos items={await getFavorites()} />
    </>
  );
}

export default function FavoritosPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <PageHeader title="Favoritos" demo={false} />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}
