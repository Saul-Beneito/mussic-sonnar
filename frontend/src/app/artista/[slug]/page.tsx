import type { Metadata } from "next";
import { Suspense } from "react";
import { ArtistaLastfm } from "./artista-lastfm";

function nameFromSlug(slug: string) {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

export async function generateMetadata({ params }: PageProps<"/artista/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: nameFromSlug(slug) };
}

async function Artista({ params }: { params: PageProps<"/artista/[slug]">["params"] }) {
  const { slug } = await params;
  return <ArtistaLastfm name={nameFromSlug(slug)} />;
}

// Leer los parámetros de la URL dentro de <Suspense> permite que la navegación sea instantánea (Next 16).
export default function Page({ params }: PageProps<"/artista/[slug]">) {
  return (
    <Suspense fallback={<main className="flex-1" />}>
      <Artista params={params} />
    </Suspense>
  );
}
