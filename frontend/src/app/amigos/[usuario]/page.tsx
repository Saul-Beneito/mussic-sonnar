import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FotoPerfil } from "@/components/foto-perfil";
import { FadeIn } from "@/components/fade-in";
import { LoginPrompt } from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api-server";
import { artistHref, type FriendProfile } from "@/lib/types";
import { DejarDeSerAmigos, GustosAmigo } from "./gustos-amigo";

type Params = PageProps<"/amigos/[usuario]">["params"];

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { usuario } = await params;
  return { title: `@${decodeURIComponent(usuario)}` };
}

const monthYear = new Intl.DateTimeFormat("es", { month: "long", year: "numeric" });

function NoEsAmigo() {
  return (
    <div className="mt-14 rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <p className="text-foreground/90">Solo puedes ver los gustos de tus amigos. Si aún no lo sois, añádelo desde la página de amigos y espera a que acepte.</p>
      <Link href="/amigos" className="mt-4 inline-block text-sm text-accent-soft hover:underline">
        Ir a Amigos
      </Link>
    </div>
  );
}

async function Contenido({ params }: { params: Params }) {
  const { usuario } = await params;
  const user = await getCurrentUser();
  if (!user || user.isGuest) {
    return (
      <div className="mt-14">
        <LoginPrompt next={`/amigos/${usuario}`} text="Crea una cuenta o inicia sesión para ver los gustos de tus amigos." />
      </div>
    );
  }
  const data = await apiGet<FriendProfile>(`/me/friends/${encodeURIComponent(decodeURIComponent(usuario))}`);
  if (!data) return <NoEsAmigo />;
  const { user: friend, commonArtists } = data;

  return (
    <>
      <FadeIn className="flex flex-wrap items-center gap-5 pt-10 sm:gap-7 sm:pt-14">
        <div className="h-24 w-24 shrink-0 overflow-hidden rounded-full border-2 border-accent/70 shadow-[0_0_40px_-6px] shadow-accent/60 sm:h-32 sm:w-32">
          <FotoPerfil avatar={friend.avatar} seed={friend.username} className="h-full w-full" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-3xl font-semibold tracking-tight sm:text-4xl">{friend.name ?? `@${friend.username}`}</h1>
          <p className="mt-1 text-muted">
            {friend.name && <>@{friend.username} · </>}Amigos desde {monthYear.format(new Date(friend.since))}
          </p>
        </div>
        <DejarDeSerAmigos username={friend.username} />
      </FadeIn>

      <section className="mt-8 rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="font-semibold">Lo que tenéis en común</h2>
        {commonArtists.length === 0 ? (
          <p className="mt-1 text-sm text-muted">Todavía no compartís ningún artista. Mira abajo lo que escucha y dale al corazón a lo que te guste.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">
              {commonArtists.length === 1 ? "Os gusta a los dos:" : `Os gustan a los dos ${commonArtists.length} artistas:`}
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {commonArtists.slice(0, 30).map((name) => (
                <li key={name}>
                  <Link href={artistHref(name)} className="inline-block rounded-full border border-accent/50 bg-accent/10 px-3 py-1 text-sm text-accent-soft hover:bg-accent/20">
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <div className="mt-10">
        <GustosAmigo data={data} />
      </div>
    </>
  );
}

export default function AmigoPage({ params }: PageProps<"/amigos/[usuario]">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <Link href="/amigos" className="mt-6 inline-block text-sm text-muted hover:text-foreground">
        ← Amigos
      </Link>
      <Suspense fallback={<div className="mt-14 h-64 animate-pulse rounded-2xl bg-surface" />}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}
