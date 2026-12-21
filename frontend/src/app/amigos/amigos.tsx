"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { FotoPerfil } from "@/components/foto-perfil";
import { SectionTitle, inputClass } from "@/components/ui";
import { api } from "@/lib/api-client";
import type { Avatar, FriendCard, FriendsList, Relation } from "@/lib/types";

interface Found {
  username: string;
  name: string | null;
  avatar?: Avatar | null;
  relation: Relation;
}

const small = "rounded-full px-3.5 py-1.5 text-sm transition disabled:opacity-60";
const primary = `${small} bg-accent text-white hover:bg-accent-strong`;
const ghost = `${small} border border-line text-muted hover:border-accent/60 hover:text-foreground`;
const dateFormat = new Intl.DateTimeFormat("es", { day: "numeric", month: "long", year: "numeric" });

function Persona({ person, href, children }: { person: { username: string; name: string | null; avatar?: Avatar | null }; href?: string; children?: ReactNode }) {
  const body = (
    <>
      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full border border-line">
        <FotoPerfil avatar={person.avatar} seed={person.username} className="h-full w-full" />
      </div>
      <div className="min-w-0">
        <p className="truncate font-medium">{person.name ?? `@${person.username}`}</p>
        {person.name && <p className="truncate text-sm text-muted">@{person.username}</p>}
      </div>
    </>
  );
  return (
    <li className="flex items-center gap-3 rounded-xl py-2.5 sm:px-3">
      {href ? (
        <Link href={href} className="flex min-w-0 flex-1 items-center gap-3 hover:text-accent-soft">
          {body}
        </Link>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3">{body}</div>
      )}
      <div className="flex shrink-0 flex-wrap justify-end gap-2">{children}</div>
    </li>
  );
}

// Elegir o cambiar el nombre con el que te encuentran
function NombreUsuario({ username, onSaved }: { username: string | null; onSaved: (u: string) => void }) {
  const [editing, setEditing] = useState(username === null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get("username") ?? "");
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ username: string }>("/me/friends/username", { method: "PUT", body: { username: value } });
      onSaved(res.username);
      setEditing(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!editing && username) {
    return (
      <p className="text-sm text-muted">
        Tus amigos te encuentran como <span className="font-medium text-foreground">@{username}</span>.{" "}
        <button type="button" onClick={() => setEditing(true)} className="text-accent-soft hover:underline">
          Cambiar
        </button>
      </p>
    );
  }
  return (
    <form onSubmit={save} className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <label htmlFor="username" className="font-semibold">
        {username ? "Cambia tu nombre de usuario" : "Elige tu nombre de usuario"}
      </label>
      <p className="mt-1 text-sm text-muted">Es como te encontrarán tus amigos. Nadie verá tu email.</p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-sm text-muted">@</span>
          <input
            id="username"
            name="username"
            defaultValue={username ?? ""}
            required
            maxLength={20}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="tu_nombre"
            className={`${inputClass} pl-8`}
            aria-describedby="username-ayuda"
          />
        </div>
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className="rounded-xl bg-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-strong disabled:opacity-60">
            {busy ? "Guardando…" : "Guardar"}
          </button>
          {username && (
            <button type="button" onClick={() => setEditing(false)} className="rounded-xl border border-line px-4 py-2.5 text-sm text-muted hover:text-foreground">
              Cancelar
            </button>
          )}
        </div>
      </div>
      <p id="username-ayuda" className="mt-2 text-xs text-muted">
        De 3 a 20 letras sin acentos, números, puntos o guiones bajos.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-300">
          {error}
        </p>
      )}
    </form>
  );
}

export function Amigos({ initial }: { initial: FriendsList }) {
  const [data, setData] = useState(initial);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ term: string; items: Found[] } | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const term = query.trim();

  async function reload() {
    setData(await api<FriendsList>("/me/friends"));
  }

  // Busca mientras se escribe
  useEffect(() => {
    if (term.replace(/^@+/, "").length < 2) return;
    const timer = setTimeout(() => {
      api<{ items: Found[] }>(`/me/friends/search?q=${encodeURIComponent(term)}`)
        .then((res) => {
          setFound({ term, items: res.items });
          setSearchError(null);
        })
        .catch((err: Error) => setSearchError(err.message));
    }, 300);
    return () => clearTimeout(timer);
  }, [term]);

  // Hace algo con otra persona y actualiza las listas (y la relación en los resultados)
  async function act(username: string, fn: () => Promise<Relation>) {
    setBusy(username);
    setError(null);
    try {
      const relation = await fn();
      setFound((cur) => cur && { ...cur, items: cur.items.map((i) => (i.username === username ? { ...i, relation } : i)) });
      await reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }
  const send = (u: string) => act(u, async () => (await api<{ relation: Relation }>("/me/friends/requests", { body: { username: u } })).relation);
  const accept = (u: string) => act(u, async () => (await api(`/me/friends/requests/${encodeURIComponent(u)}/accept`, { method: "POST" }), "amigos"));
  const drop = (u: string) => act(u, async () => (await api(`/me/friends/${encodeURIComponent(u)}`, { method: "DELETE" }), "ninguna"));

  function acciones(username: string, relation: Relation) {
    const off = busy === username;
    if (relation === "amigos") {
      return (
        <Link href={`/amigos/${encodeURIComponent(username)}`} className={primary}>
          Ver sus gustos
        </Link>
      );
    }
    if (relation === "enviada") {
      return (
        <button type="button" disabled={off} onClick={() => drop(username)} className={ghost}>
          Cancelar solicitud
        </button>
      );
    }
    if (relation === "recibida") {
      return (
        <>
          <button type="button" disabled={off} onClick={() => accept(username)} className={primary}>
            Aceptar
          </button>
          <button type="button" disabled={off} onClick={() => drop(username)} className={ghost}>
            Rechazar
          </button>
        </>
      );
    }
    return (
      <button type="button" disabled={off || !data.username} onClick={() => send(username)} className={primary} title={data.username ? undefined : "Elige primero tu nombre de usuario"}>
        Añadir
      </button>
    );
  }

  const showResults = term.replace(/^@+/, "").length >= 2;
  const results = found?.term === term ? found.items : null;

  return (
    <div className="space-y-12">
      <NombreUsuario username={data.username} onSaved={(username) => setData((d) => ({ ...d, username }))} />

      {error && (
        <p role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}

      <section>
        <SectionTitle>Buscar amigos</SectionTitle>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nombre o @usuario"
          aria-label="Buscar amigos por nombre o nombre de usuario"
          className={inputClass}
          maxLength={60}
        />
        {showResults && (
          <div className="mt-3" aria-live="polite">
            {searchError && found?.term !== term ? (
              <p className="text-sm text-red-300">{searchError}</p>
            ) : results === null ? (
              <p className="text-sm text-muted">Buscando…</p>
            ) : results.length === 0 ? (
              <p className="text-sm text-muted">No hay nadie con ese nombre. Pídele a tu amigo su @usuario de Mussic Sonnar.</p>
            ) : (
              <ul className="divide-y divide-line">
                {results.map((r) => (
                  <Persona key={r.username} person={r} href={r.relation === "amigos" ? `/amigos/${encodeURIComponent(r.username)}` : undefined}>
                    {acciones(r.username, r.relation)}
                  </Persona>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {data.incoming.length > 0 && (
        <section>
          <SectionTitle>Te quieren añadir ({data.incoming.length})</SectionTitle>
          <ul className="divide-y divide-line">
            {data.incoming.map((f) => (
              <Persona key={f.username} person={f}>
                {acciones(f.username, "recibida")}
              </Persona>
            ))}
          </ul>
        </section>
      )}

      <section>
        <SectionTitle>Tus amigos ({data.friends.length})</SectionTitle>
        {data.friends.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-muted">
            Aún no tienes amigos aquí. Búscalos arriba por su nombre o su @usuario.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {data.friends.map((f: FriendCard) => (
              <Persona key={f.username} person={f} href={`/amigos/${encodeURIComponent(f.username)}`}>
                <span className="hidden text-xs text-muted sm:inline">Desde el {dateFormat.format(new Date(f.since))}</span>
              </Persona>
            ))}
          </ul>
        )}
      </section>

      {data.outgoing.length > 0 && (
        <section>
          <SectionTitle>Esperando respuesta ({data.outgoing.length})</SectionTitle>
          <ul className="divide-y divide-line">
            {data.outgoing.map((f) => (
              <Persona key={f.username} person={f}>
                {acciones(f.username, "enviada")}
              </Persona>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
