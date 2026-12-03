import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginPrompt, PageHeader } from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api-server";
import type { FriendsList } from "@/lib/types";
import { Amigos } from "./amigos";

export const metadata: Metadata = { title: "Amigos" };

async function Contenido() {
  const user = await getCurrentUser();
  if (!user || user.isGuest) {
    return (
      <LoginPrompt
        next="/amigos"
        text="Crea una cuenta o inicia sesión para buscar a tus amigos y ver qué escuchan. Lo que guardaste como invitado pasa a tu cuenta."
      />
    );
  }
  const data = await apiGet<FriendsList>("/me/friends");
  if (!data) return <p className="text-sm text-muted">No se han podido cargar tus amigos. Comprueba que el backend está en marcha y recarga la página.</p>;
  return <Amigos initial={data} />;
}

export default function AmigosPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 sm:px-6">
      <PageHeader title="Amigos" subtitle="Busca a tus amigos y mira sus gustos y lo que les gusta. Solo os veis cuando los dos habéis aceptado." />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}
