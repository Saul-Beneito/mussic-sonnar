import type { Metadata } from "next";
import { Suspense } from "react";
import { GuestBanner } from "@/components/guest-banner";
import { ButtonLink, PageHeader } from "@/components/ui";
import { apiGet, getCurrentUser, getFavorites } from "@/lib/api-server";
import type { Progress } from "@/lib/types";
import { EnVivo } from "./en-vivo";
import { MasParaTi } from "./mas-para-ti";

export const metadata: Metadata = { title: "Descubrir" };

function Cargando({ text }: { text: string }) {
  return (
    <div>
      <p className="mb-6 text-sm text-muted">{text}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="aspect-[4/3] animate-pulse rounded-2xl bg-surface" />
        ))}
      </div>
    </div>
  );
}

async function Contenido() {
  const user = await getCurrentUser();
  // Sin sesión todavía: la cabecera está creando el usuario invitado y recargará la página
  if (!user) return <Cargando text="Preparando tu perfil de invitado…" />;

  // Contesta al momento con lo que haya; lo que falte lo va pidiendo la página
  const [progress, favorites] = await Promise.all([apiGet<Progress>("/me/recommendations/progress"), getFavorites()]);

  if (!progress) {
    return <p className="text-red-300">No se han podido calcular las recomendaciones ahora mismo. Prueba de nuevo en un momento.</p>;
  }

  if (progress.result.empty) {
    return (
      <>
        <GuestBanner user={user} className="mb-8" />
        <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
          <h2 className="text-xl font-semibold">Cuéntanos qué te gusta</h2>
          <p className="mt-2 max-w-lg text-muted">
            Para recomendarte música necesitamos saber qué escuchas. Haz el test (son cuatro pasos) o elige tus artistas, canciones y géneros a mano.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <ButtonLink href="/test">Hacer el test</ButtonLink>
            <ButtonLink href="/importar" variant="ghost">
              Importar lo que escucho
            </ButtonLink>
            <ButtonLink href="/mi-musica" variant="ghost">
              Elegir a mano
            </ButtonLink>
          </div>
        </div>
      </>
    );
  }

  const favIds = Object.fromEntries(favorites.map((f) => [`${f.kind}|${f.kind === "ARTIST" ? "" : f.artistName}|${f.name}`.toLowerCase(), f.id]));

  return (
    <>
      <GuestBanner
        user={user}
        className="mb-8"
        text="Estas recomendaciones salen de los gustos que has guardado como invitado, solo en este navegador. Crea una cuenta o inicia sesión para no perderlos y para que tus recomendaciones se vayan actualizando."
      />
      <EnVivo
        initial={progress}
        favorites={favorites}
        mas={
          // Con otra clave al cambiar de gustos o idiomas, para no retener la página hasta que estén
          <Suspense key={progress.job} fallback={<Cargando text="Preparando más secciones para ti…" />}>
            <MasParaTi favIds={favIds} />
          </Suspense>
        }
      />
    </>
  );
}

export default function DescubrirPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <PageHeader title="Descubrir" subtitle="Recomendaciones para ti, cada una con su motivo." />
      <Suspense fallback={<Cargando text="Buscando artistas, canciones y álbumes para ti…" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}
