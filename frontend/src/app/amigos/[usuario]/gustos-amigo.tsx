"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { BotonAbrirEn } from "@/components/boton-abrir-en";
import { BotonGuardar } from "@/components/boton-guardar";
import { BotonPreview } from "@/components/boton-preview";
import { CoverArt } from "@/components/cover-art";
import { Tabs } from "@/components/tabs";
import { ArtistTile, SectionTitle } from "@/components/ui";
import { api } from "@/lib/api-client";
import { genreHref, genreLabel } from "@/lib/genres";
import { albumHref, artistHref, type FriendItem, type FriendProfile } from "@/lib/types";

type Tab = "gustos" | "megusta";
const COMUN = "En común";

// Lo que tenéis en común, primero
const commonFirst = (items: FriendItem[]) => [...items].sort((a, b) => Number(b.common) - Number(a.common));
const heart = (i: FriendItem) => <BotonGuardar list="favorites" kind={i.kind} name={i.name} artistName={i.artistName ?? undefined} savedId={i.favoriteId} loggedIn size="sm" />;

function Artistas({ items }: { items: FriendItem[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {commonFirst(items).map((i) => (
        <ArtistTile key={i.name} name={i.name} badge={i.common ? COMUN : undefined} action={heart(i)} />
      ))}
    </div>
  );
}

function Canciones({ items }: { items: FriendItem[] }) {
  return (
    <ol>
      {commonFirst(items).map((i) => (
        <li key={`${i.artistName}|${i.name}`} className="flex items-center gap-3 rounded-xl py-3 transition-colors hover:bg-surface sm:gap-4 sm:px-3">
          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg">
            <CoverArt seed={`${i.artistName}${i.name}`} className="h-full w-full" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">
              {i.name}
              {i.common && <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 align-middle text-xs font-normal text-accent-soft">{COMUN}</span>}
            </p>
            <Link href={artistHref(i.artistName!)} className="truncate text-sm text-muted hover:text-accent-soft">
              {i.artistName}
            </Link>
          </div>
          <BotonPreview artist={i.artistName!} track={i.name} />
          <BotonAbrirEn artist={i.artistName!} track={i.name} />
          {heart(i)}
        </li>
      ))}
    </ol>
  );
}

function Albumes({ items }: { items: FriendItem[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {commonFirst(items).map((i) => (
        <div key={`${i.artistName}|${i.name}`}>
          <Link href={albumHref(i.artistName!, i.name)} className="relative block overflow-hidden rounded-2xl border border-line transition hover:border-accent/60 hover:opacity-90">
            <CoverArt seed={`${i.artistName}${i.name}`} className="aspect-square w-full" />
            {i.common && <span className="absolute top-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-accent-soft backdrop-blur">{COMUN}</span>}
          </Link>
          <div className="mt-3 flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <Link href={albumHref(i.artistName!, i.name)} className="block truncate font-medium hover:text-accent-soft">
                {i.name}
              </Link>
              <Link href={artistHref(i.artistName!)} className="text-sm text-muted hover:text-accent-soft">
                {i.artistName}
              </Link>
            </div>
            {heart(i)}
          </div>
        </div>
      ))}
    </div>
  );
}

function Generos({ items }: { items: FriendItem[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {commonFirst(items).map((i) => (
        <li key={i.name}>
          <Link
            href={genreHref(i.name)}
            className={`inline-block rounded-full border px-3.5 py-1.5 text-sm transition ${i.common ? "border-accent/50 bg-accent/10 text-accent-soft hover:bg-accent/20" : "border-line hover:border-accent/60"}`}
          >
            {genreLabel(i.name)}
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Un bloque por tipo; los vacíos no salen
function Bloques({ blocks, empty }: { blocks: { title: string; items: FriendItem[]; render: (items: FriendItem[]) => ReactNode }[]; empty: string }) {
  const shown = blocks.filter((b) => b.items.length > 0);
  if (shown.length === 0) return <p className="rounded-2xl border border-dashed border-line p-8 text-center text-muted">{empty}</p>;
  return (
    <div className="space-y-12">
      {shown.map((b) => (
        <section key={b.title}>
          <SectionTitle>
            {b.title} ({b.items.length})
          </SectionTitle>
          {b.render(b.items)}
        </section>
      ))}
    </div>
  );
}

export function GustosAmigo({ data }: { data: FriendProfile }) {
  const [tab, setTab] = useState<Tab>("gustos");
  const of = (list: FriendItem[], kind: string) => list.filter((i) => i.kind === kind);
  const name = data.user.name ?? `@${data.user.username}`;

  return (
    <>
      <Tabs
        label="Qué ver"
        tabs={[
          { id: "gustos", label: `Sus gustos (${data.tastes.length})` },
          { id: "megusta", label: `Sus me gusta (${data.favorites.length})` },
        ]}
        value={tab}
        onChange={setTab}
      />
      <motion.div key={tab} role="tabpanel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="mt-8">
        {tab === "gustos" ? (
          <Bloques
            empty={`${name} todavía no ha elegido sus gustos.`}
            blocks={[
              { title: "Artistas", items: of(data.tastes, "ARTIST"), render: (items) => <Artistas items={items} /> },
              { title: "Canciones", items: of(data.tastes, "TRACK"), render: (items) => <Canciones items={items} /> },
              { title: "Géneros", items: of(data.tastes, "GENRE"), render: (items) => <Generos items={items} /> },
            ]}
          />
        ) : (
          <Bloques
            empty={`${name} todavía no ha dado me gusta a nada.`}
            blocks={[
              { title: "Artistas", items: of(data.favorites, "ARTIST"), render: (items) => <Artistas items={items} /> },
              { title: "Canciones", items: of(data.favorites, "TRACK"), render: (items) => <Canciones items={items} /> },
              { title: "Álbumes", items: of(data.favorites, "ALBUM"), render: (items) => <Albumes items={items} /> },
            ]}
          />
        )}
      </motion.div>
    </>
  );
}

// Pide confirmación antes de quitar la amistad
export function DejarDeSerAmigos({ username }: { username: string }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api(`/me/friends/${encodeURIComponent(username)}`, { method: "DELETE" });
      router.push("/amigos");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (!confirm) {
    return (
      <button type="button" onClick={() => setConfirm(true)} className="rounded-full border border-line px-3.5 py-1.5 text-sm text-muted hover:border-red-400/60 hover:text-red-200">
        Dejar de ser amigos
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted">¿Seguro? Dejaréis de ver vuestros gustos.</span>
      <button type="button" disabled={busy} onClick={remove} className="rounded-full bg-red-500/80 px-3.5 py-1.5 text-white hover:bg-red-500 disabled:opacity-60">
        Sí, dejar de ser amigos
      </button>
      <button type="button" disabled={busy} onClick={() => setConfirm(false)} className="rounded-full border border-line px-3.5 py-1.5 text-muted hover:text-foreground">
        No
      </button>
      {error && (
        <span role="alert" className="text-red-300">
          {error}
        </span>
      )}
    </div>
  );
}
