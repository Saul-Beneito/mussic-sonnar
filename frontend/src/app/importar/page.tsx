import type { Metadata } from "next";
import { Suspense } from "react";
import { GuestBanner } from "@/components/guest-banner";
import { PageHeader } from "@/components/ui";
import { getCurrentUser, getListens, getTastes } from "@/lib/api-server";
import { Importar } from "./importar";

export const metadata: Metadata = { title: "Importar mis gustos" };

async function Contenido() {
  const user = await getCurrentUser();
  // Sin sesión todavía: la cabecera está creando el usuario invitado y recargará la página
  if (!user) return <p className="text-sm text-muted">Preparando tu perfil de invitado…</p>;
  const [tastes, listens] = await Promise.all([getTastes(), getListens()]);
  return (
    <>
      <GuestBanner user={user} className="mb-8" />
      <Importar tastes={tastes} listens={listens?.sources ?? []} />
    </>
  );
}

export default function ImportarPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 sm:px-6">
      <PageHeader title="Importar mis gustos" subtitle="Trae lo que ya escuchas y elige qué añadir a tu perfil. No hace falta dar ninguna contraseña." />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}
