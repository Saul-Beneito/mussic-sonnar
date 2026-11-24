"use client";

import Link from "next/link";
import { useState } from "react";
import { CoverArt } from "@/components/cover-art";
import { inputClass } from "@/components/ui";
import { FAMILIES, GENRES, genreHref, genreHue, plain, type Family } from "@/lib/genres";

const POPULAR = 12;

// Todos los géneros: los más populares, por familias o buscando
export function ExploradorGeneros() {
  const [family, setFamily] = useState<Family | "populares" | "todos">("populares");
  const [query, setQuery] = useState("");
  const q = plain(query);

  const list = q
    ? GENRES.filter((g) => plain(g.label).includes(q) || plain(g.tag).includes(q))
    : family === "populares"
      ? GENRES.slice(0, POPULAR)
      : family === "todos"
        ? GENRES
        : GENRES.filter((g) => g.family === family);
  const options = [{ id: "populares" as const, label: "Populares" }, ...FAMILIES, { id: "todos" as const, label: "Todos" }];

  return (
    <section>
      <label htmlFor="buscar-genero" className="sr-only">
        Buscar un género
      </label>
      <input
        id="buscar-genero"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Busca un género…"
        autoComplete="off"
        className={`${inputClass} max-w-md`}
      />

      <div role="group" aria-label="Familias de géneros" className="mt-4 flex flex-wrap gap-2">
        {options.map((o) => {
          const active = !q && family === o.id;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setFamily(o.id);
                setQuery("");
              }}
              className={`rounded-full border px-4 py-1.5 text-sm transition ${active ? "border-accent bg-accent/25 text-foreground" : "border-line text-foreground/85 hover:border-accent/60"}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>

      {list.length === 0 && (
        <p className="mt-6 text-sm text-muted">
          No hay ningún género con ese nombre en la lista.{" "}
          <Link href={`/buscar?q=${encodeURIComponent(query.trim())}`} className="text-accent-soft hover:underline">
            Buscar «{query.trim()}» en toda la web
          </Link>
        </p>
      )}

      <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {list.map((g) => (
          <li key={g.tag}>
            <Link href={genreHref(g.tag)} className="group relative block overflow-hidden rounded-2xl border border-line transition hover:border-accent/60">
              <CoverArt seed={g.tag} hue={genreHue(g.tag)} variant="genre" className="aspect-[16/10] w-full transition duration-500 group-hover:scale-105" />
              <span className="absolute inset-x-4 bottom-3 text-base leading-tight font-semibold tracking-tight uppercase sm:text-xl">{g.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
