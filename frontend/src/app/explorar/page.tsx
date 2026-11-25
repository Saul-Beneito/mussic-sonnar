import type { Metadata } from "next";
import { Suspense } from "react";
import { inputClass } from "@/components/ui";
import { getCurrentUser, getTastes } from "@/lib/api-server";
import { Explorador } from "./explorador";

export const metadata: Metadata = { title: "Explorar" };

async function Contenido({ searchParams }: { searchParams: PageProps<"/explorar">["searchParams"] }) {
  const { q } = await searchParams;
  const user = await getCurrentUser();
  return <Explorador initialQuery={typeof q === "string" ? q.trim().slice(0, 100) : ""} tastes={user ? await getTastes() : []} loggedIn={user !== null} />;
}

export default function ExplorarPage({ searchParams }: PageProps<"/explorar">) {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 sm:px-6">
      <header className="pt-10 pb-6 text-center sm:pt-14">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Explorar</h1>
        <p className="mx-auto mt-3 max-w-xl text-balance text-muted">Busca artistas y canciones. Dale al corazón a lo que te guste y se guardará en tus gustos.</p>
      </header>
      <Suspense fallback={<div className={`${inputClass} mx-auto h-12 max-w-2xl`} />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
