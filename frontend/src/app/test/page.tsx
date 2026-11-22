import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui";
import { getCurrentUser } from "@/lib/api-server";
import { TestGustos } from "./test-gustos";

export const metadata: Metadata = { title: "Test de gustos" };

async function Contenido() {
  const user = await getCurrentUser();
  return <TestGustos loggedIn={user !== null} isGuest={user?.isGuest ?? false} />;
}

// El test se puede hacer sin cuenta: las respuestas se guardan en el navegador hasta registrarse.
export default function TestPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 sm:px-6">
      <PageHeader title="Test de gustos" subtitle="Cuatro pasos rápidos para conocer lo que te gusta. No hace falta cuenta." demo={false} />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}
