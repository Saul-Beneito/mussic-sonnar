"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { inputClass } from "@/components/ui";
import { api } from "@/lib/api-client";
import { clearAnswers, emptyAnswers, loadAnswers, saveAnswers, toImport, type Energy, type Mode, type TestAnswers } from "@/lib/test-storage";
import type { SearchResults } from "@/lib/types";

// Géneros del primer paso, de más a menos popular: ordenados por el número de personas que usan
// cada etiqueta en Last.fm (dato "reach", consultado el 22/11/2026). `tag` es la etiqueta que se guarda.
const GENRES: { tag: string; label: string }[] = [
  { tag: "rock", label: "Rock" },
  { tag: "alternative", label: "Alternativo" },
  { tag: "electronic", label: "Electrónica" },
  { tag: "indie", label: "Indie" },
  { tag: "pop", label: "Pop" },
  { tag: "metal", label: "Metal" },
  { tag: "folk", label: "Folk" },
  { tag: "ambient", label: "Ambient" },
  { tag: "jazz", label: "Jazz" },
  { tag: "experimental", label: "Experimental" },
  { tag: "punk", label: "Punk" },
  { tag: "classic rock", label: "Rock clásico" },
  { tag: "dance", label: "Dance" },
  { tag: "hip-hop", label: "Hip hop" },
  { tag: "hard rock", label: "Hard rock" },
  { tag: "rap", label: "Rap" },
  { tag: "singer-songwriter", label: "Cantautor" },
  { tag: "chillout", label: "Chill out" },
  { tag: "soul", label: "Soul" },
  { tag: "progressive rock", label: "Rock progresivo" },
  { tag: "blues", label: "Blues" },
  { tag: "heavy metal", label: "Heavy metal" },
  { tag: "soundtrack", label: "Bandas sonoras" },
  { tag: "industrial", label: "Industrial" },
  { tag: "funk", label: "Funk" },
  { tag: "reggae", label: "Reggae" },
  { tag: "psychedelic", label: "Psicodelia" },
  { tag: "house", label: "House" },
  { tag: "classical", label: "Música clásica" },
  { tag: "death metal", label: "Death metal" },
  { tag: "techno", label: "Techno" },
  { tag: "trip-hop", label: "Trip-hop" },
  { tag: "grunge", label: "Grunge" },
  { tag: "metalcore", label: "Metalcore" },
  { tag: "emo", label: "Emo" },
  { tag: "post-rock", label: "Post-rock" },
  { tag: "trance", label: "Trance" },
  { tag: "new wave", label: "New wave" },
  { tag: "black metal", label: "Black metal" },
  { tag: "thrash metal", label: "Thrash metal" },
  { tag: "progressive metal", label: "Metal progresivo" },
  { tag: "britpop", label: "Britpop" },
  { tag: "post-punk", label: "Post-punk" },
  { tag: "country", label: "Country" },
  { tag: "rnb", label: "R&B" },
  { tag: "ska", label: "Ska" },
  { tag: "nu metal", label: "Nu metal" },
  { tag: "power metal", label: "Power metal" },
  { tag: "synthpop", label: "Synthpop" },
  { tag: "pop punk", label: "Pop punk" },
  { tag: "symphonic metal", label: "Metal sinfónico" },
  { tag: "shoegaze", label: "Shoegaze" },
  { tag: "doom metal", label: "Doom metal" },
  { tag: "latin", label: "Latina" },
  { tag: "dubstep", label: "Dubstep" },
  { tag: "drum and bass", label: "Drum and bass" },
  { tag: "disco", label: "Disco" },
  { tag: "new age", label: "New age" },
  { tag: "lo-fi", label: "Lo-fi" },
  { tag: "folk metal", label: "Folk metal" },
  { tag: "dream pop", label: "Dream pop" },
  { tag: "hardcore punk", label: "Hardcore" },
  { tag: "opera", label: "Ópera" },
  { tag: "gospel", label: "Gospel" },
  { tag: "k-pop", label: "K-pop" },
  { tag: "trap", label: "Trap" },
  { tag: "flamenco", label: "Flamenco" },
  { tag: "tango", label: "Tango" },
  { tag: "video game music", label: "Música de videojuegos" },
  { tag: "salsa", label: "Salsa" },
  { tag: "samba", label: "Samba" },
  { tag: "reggaeton", label: "Reguetón" },
  { tag: "hyperpop", label: "Hyperpop" },
  { tag: "cumbia", label: "Cumbia" },
  { tag: "bachata", label: "Bachata" },
  { tag: "folklore", label: "Música tradicional" },
  { tag: "merengue", label: "Merengue" },
  { tag: "bolero", label: "Bolero" },
  { tag: "phonk", label: "Phonk" },
  { tag: "drill", label: "Drill" },
  { tag: "afrobeats", label: "Afro pop" },
  { tag: "dembow", label: "Dembow" },
];
const genreLabel = (tag: string) => GENRES.find((g) => g.tag === tag)?.label ?? tag;

// Para el buscador de géneros: sin tildes, mayúsculas ni signos ("musica" encuentra "Música clásica")
const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9&]+/g, " ")
    .trim();

const MODES: { id: Mode; title: string; text: string }[] = [
  { id: "parecidos", title: "Parecido a lo que ya escucho", text: "Artistas cercanos a tus gustos. Pocas sorpresas." },
  { id: "descubrimiento", title: "Un poco de todo", text: "Parecidos, pero con algún descubrimiento de vez en cuando." },
  { id: "fuera", title: "Sorpréndeme", text: "Cosas distintas a lo habitual, fuera de tu zona de confort." },
];
const EMERGING: { value: number; title: string; text: string }[] = [
  { value: 30, title: "Me da igual", text: "Conocidos y desconocidos por igual." },
  { value: 60, title: "Prefiero emergentes", text: "Más artistas pequeños que grandes." },
  { value: 90, title: "Solo joyas ocultas", text: "Casi todo, artistas con pocos oyentes." },
];
const ENERGY: { id: Energy; title: string; text: string }[] = [
  { id: "mezcla", title: "De todo", text: "Depende del momento." },
  { id: "calma", title: "Tranquila", text: "Para concentrarme o relajarme." },
  { id: "energia", title: "Con energía", text: "Para moverme, entrenar o salir." },
];

const STEPS = ["Géneros", "Artistas", "Canciones", "Preferencias", "Resultado"];

// Espera a estar en el navegador para leer lo guardado (en el servidor no hay localStorage)
const subscribe = () => () => undefined;
export function TestGustos({ loggedIn, isGuest }: { loggedIn: boolean; isGuest: boolean }) {
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!mounted) return <div className="h-96 animate-pulse rounded-2xl bg-surface" />;
  return <Test loggedIn={loggedIn} isGuest={isGuest} initial={loadAnswers() ?? emptyAnswers} />;
}

function Option({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`rounded-2xl border p-4 text-left transition ${selected ? "border-accent bg-accent/15 shadow-[0_0_24px_-8px] shadow-accent" : "border-line bg-surface hover:border-accent/60"}`}
    >
      {children}
    </button>
  );
}

function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`rounded-full border px-4 py-2 text-sm transition ${selected ? "border-accent bg-accent/25 text-foreground" : "border-line text-foreground/85 hover:border-accent/60"}`}
    >
      {selected && <span aria-hidden="true">✓ </span>}
      {children}
    </button>
  );
}

// Buscador de Last.fm para añadir artistas o canciones que no salen en las sugerencias
function Buscador({ kind, onPick, exclude }: { kind: "artists" | "tracks"; onPick: (name: string, artist?: string) => void; exclude: Set<string> }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ name: string; artist?: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const term = q.trim();

  useEffect(() => {
    if (term.length < 2) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await api<SearchResults>(`/music/search?q=${encodeURIComponent(term)}`);
        if (!cancelled) setResults(kind === "artists" ? r.artists.slice(0, 6) : r.tracks.slice(0, 6));
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [term, kind]);

  const visible = term.length < 2 ? [] : results.filter((r) => !exclude.has(`${r.artist ?? ""}::${r.name}`.toLowerCase()));
  return (
    <div className="relative max-w-xl">
      <label htmlFor={`buscar-${kind}`} className="sr-only">
        {kind === "artists" ? "Buscar otro artista" : "Buscar una canción"}
      </label>
      <input
        id={`buscar-${kind}`}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={kind === "artists" ? "¿Falta alguno? Búscalo…" : "Busca una canción o un artista…"}
        className={inputClass}
        autoComplete="off"
      />
      {loading && <span className="absolute top-3.5 right-4 text-xs text-muted">Buscando…</span>}
      {visible.length > 0 && (
        <ul className="mt-2 overflow-hidden rounded-xl border border-line bg-surface">
          {visible.map((r) => (
            <li key={`${r.artist}-${r.name}`}>
              <button
                type="button"
                onClick={() => {
                  onPick(r.name, r.artist);
                  setQ("");
                }}
                className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-accent/15"
              >
                <span className="truncate">
                  {r.name}
                  {r.artist && <span className="text-muted"> · {r.artist}</span>}
                </span>
                <span className="text-muted" aria-hidden="true">
                  +
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Test({ loggedIn, isGuest, initial }: { loggedIn: boolean; isGuest: boolean; initial: TestAnswers }) {
  const router = useRouter();
  const [a, setA] = useState<TestAnswers>(initial);
  const [step, setStep] = useState(initial.finished ? 4 : 0);
  // Sugerencias guardadas por género y por artista elegido (se piden una vez cada una)
  const [byGenre, setByGenre] = useState<Record<string, string[]>>({});
  const [bySimilar, setBySimilar] = useState<Record<string, string[]>>({});
  const requested = useRef(new Set<string>());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [genreQuery, setGenreQuery] = useState("");

  const update = (patch: Partial<TestAnswers>) => {
    setA((prev) => {
      const next = { ...prev, ...patch };
      saveAnswers(next);
      return next;
    });
  };
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  // Sugerencias de artistas relacionadas con lo que has elegido:
  // los más escuchados de cada género y, por cada artista que marcas, sus artistas similares
  useEffect(() => {
    for (const g of a.genres) {
      const key = `g:${g}`;
      if (requested.current.has(key)) continue;
      requested.current.add(key);
      api<{ artists: string[] }>(`/music/genre-artists?tag=${encodeURIComponent(g)}`)
        .then((r) => setByGenre((prev) => ({ ...prev, [g]: r.artists })))
        .catch(() => requested.current.delete(key));
    }
    for (const name of a.artists) {
      const key = `a:${name}`;
      if (requested.current.has(key)) continue;
      requested.current.add(key);
      api<{ artists?: { name: string }[] }>(`/music/more-like?kind=ARTIST&artist=${encodeURIComponent(name)}&count=8`)
        .then((r) => setBySimilar((prev) => ({ ...prev, [name]: (r.artists ?? []).map((x) => x.name) })))
        .catch(() => requested.current.delete(key));
    }
  }, [a.genres, a.artists]);

  const canNext = [a.genres.length > 0, a.artists.length > 0, true, a.mode !== null && a.emerging !== null && a.energy !== null][step] ?? false;

  function next() {
    if (step === 3) {
      update({ finished: true });
      // Con sesión (también de invitado) se guarda en el perfil al terminar
      if (loggedIn) saveToProfile({ ...a, finished: true });
    }
    setStep((s) => Math.min(s + 1, 4));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveToProfile(answers: TestAnswers) {
    setSaving(true);
    setError(null);
    try {
      await api("/me/import", { body: toImport(answers) });
      clearAnswers();
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function restart() {
    clearAnswers();
    setA(emptyAnswers);
    setStep(0);
  }

  // Grupos del paso 2, sin repetir artistas entre grupos: primero los parecidos a los últimos
  // artistas que has marcado (lo más afinado), después los de cada género
  const shown = new Set(a.artists.map((n) => n.toLowerCase()));
  const take = (names: string[] | undefined, max: number) =>
    (names ?? []).filter((n) => !shown.has(n.toLowerCase())).slice(0, max).map((n) => (shown.add(n.toLowerCase()), n));
  const artistGroups = [
    ...[...a.artists]
      .reverse()
      .slice(0, 3)
      .map((name) => ({ key: `a:${name}`, title: `Parecidos a ${name}`, names: take(bySimilar[name], 6) })),
    ...a.genres.map((g) => ({ key: `g:${g}`, title: `De ${genreLabel(g).toLowerCase()}`, names: take(byGenre[g], 10) })),
  ].filter((grp) => grp.names.length > 0);
  const loadingSuggestions = a.genres.some((g) => !byGenre[g]);
  const excludeTracks = new Set(a.tracks.map((t) => `${t.artist}::${t.name}`.toLowerCase()));
  const excludeArtists = new Set(a.artists.map((n) => `::${n}`.toLowerCase()));

  return (
    <div>
      {/* Progreso */}
      <ol className="mb-8 flex gap-2" aria-label="Pasos del test">
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1" aria-current={i === step ? "step" : undefined}>
            <div className={`h-1.5 rounded-full transition-colors ${i <= step ? "bg-accent" : "bg-line"}`} />
            <span className={`mt-2 hidden text-xs sm:block ${i === step ? "text-foreground" : "text-muted"}`}>{s}</span>
          </li>
        ))}
      </ol>

      <AnimatePresence mode="wait">
        <motion.section key={step} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
          {step === 0 && (
            <>
              <h2 className="text-2xl font-semibold tracking-tight">¿Qué géneros te gustan?</h2>
              <p className="mt-2 text-muted">Elige todos los que quieras. Están ordenados de más a menos popular.</p>

              <div className="relative mt-6 max-w-md">
                <label htmlFor="buscar-genero" className="sr-only">
                  Buscar un género
                </label>
                <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  id="buscar-genero"
                  type="search"
                  value={genreQuery}
                  onChange={(e) => setGenreQuery(e.target.value)}
                  placeholder="Buscar un género…"
                  autoComplete="off"
                  className={`${inputClass} pl-11`}
                />
              </div>

              {/* Los elegidos se ven siempre, aunque no coincidan con la búsqueda */}
              {genreQuery.trim() && a.genres.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted">Elegidos:</span>
                  {a.genres.map((t) => (
                    <Chip key={t} selected onClick={() => update({ genres: toggle(a.genres, t) })}>
                      {genreLabel(t)}
                    </Chip>
                  ))}
                </div>
              )}

              {(() => {
                const q = plain(genreQuery);
                const visible = q ? GENRES.filter((g) => plain(g.label).includes(q) || plain(g.tag).includes(q)) : GENRES;
                if (visible.length === 0) {
                  return <p className="mt-6 text-sm text-muted">No hay ningún género con «{genreQuery.trim()}».</p>;
                }
                return (
                  <div className="mt-6 flex flex-wrap gap-2.5">
                    {visible.map((g) => (
                      <Chip key={g.tag} selected={a.genres.includes(g.tag)} onClick={() => update({ genres: toggle(a.genres, g.tag) })}>
                        {g.label}
                      </Chip>
                    ))}
                  </div>
                );
              })()}
            </>
          )}

          {step === 1 && (
            <>
              <h2 className="text-2xl font-semibold tracking-tight">¿Qué artistas te gustan?</h2>
              <p className="mt-2 text-muted">
                Según los géneros que has elegido. Cada artista que marques trae otros parecidos. Elige al menos uno; con tres o más, mejor.
              </p>

              {a.artists.length > 0 && (
                <div className="mt-6">
                  <h3 className="mb-2 text-xs tracking-[0.14em] text-muted uppercase">Tus artistas</h3>
                  <div className="flex flex-wrap gap-2.5">
                    {a.artists.map((name) => (
                      <Chip key={name} selected onClick={() => update({ artists: toggle(a.artists, name) })}>
                        {name}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}

              {artistGroups.length === 0 && loadingSuggestions && <p className="mt-6 text-sm text-muted">Cargando sugerencias…</p>}
              {artistGroups.map((grp) => (
                <div key={grp.key} className="mt-6">
                  <h3 className="mb-2 text-xs tracking-[0.14em] text-accent-soft uppercase">{grp.title}</h3>
                  <div className="flex flex-wrap gap-2.5">
                    {grp.names.map((name) => (
                      <Chip key={name} selected={false} onClick={() => update({ artists: [...a.artists, name] })}>
                        {name}
                      </Chip>
                    ))}
                  </div>
                </div>
              ))}
              <div className="mt-6">
                <Buscador kind="artists" exclude={excludeArtists} onPick={(name) => update({ artists: a.artists.includes(name) ? a.artists : [...a.artists, name] })} />
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="text-2xl font-semibold tracking-tight">¿Alguna canción que te encante?</h2>
              <p className="mt-2 text-muted">Opcional. Añade las que quieras o sáltate este paso.</p>
              {a.tracks.length > 0 && (
                <div className="mt-6 flex flex-wrap gap-2.5">
                  {a.tracks.map((t) => (
                    <Chip key={`${t.artist}-${t.name}`} selected onClick={() => update({ tracks: a.tracks.filter((x) => x !== t) })}>
                      {t.name} <span className="text-muted">· {t.artist}</span>
                    </Chip>
                  ))}
                </div>
              )}
              <div className="mt-6">
                <Buscador kind="tracks" exclude={excludeTracks} onPick={(name, artist) => update({ tracks: [...a.tracks, { name, artist: artist! }] })} />
              </div>
            </>
          )}

          {step === 3 && (
            <div className="space-y-10">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight">¿Qué tipo de recomendaciones quieres?</h2>
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  {MODES.map((m) => (
                    <Option key={m.id} selected={a.mode === m.id} onClick={() => update({ mode: m.id })}>
                      <p className="font-medium">{m.title}</p>
                      <p className="mt-1 text-sm text-muted">{m.text}</p>
                    </Option>
                  ))}
                </div>
              </div>
              <div>
                <h2 className="text-2xl font-semibold tracking-tight">¿Artistas conocidos o emergentes?</h2>
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  {EMERGING.map((e) => (
                    <Option key={e.value} selected={a.emerging === e.value} onClick={() => update({ emerging: e.value })}>
                      <p className="font-medium">{e.title}</p>
                      <p className="mt-1 text-sm text-muted">{e.text}</p>
                    </Option>
                  ))}
                </div>
              </div>
              <div>
                <h2 className="text-2xl font-semibold tracking-tight">¿Qué energía buscas?</h2>
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  {ENERGY.map((e) => (
                    <Option key={e.id} selected={a.energy === e.id} onClick={() => update({ energy: e.id })}>
                      <p className="font-medium">{e.title}</p>
                      <p className="mt-1 text-sm text-muted">{e.text}</p>
                    </Option>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <>
              <h2 className="text-3xl font-semibold tracking-tight">¡Listo! Este es tu perfil musical</h2>
              <dl className="mt-6 space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-6">
                <div>
                  <dt className="text-xs tracking-[0.14em] text-muted uppercase">Géneros</dt>
                  <dd className="mt-1">{a.genres.map(genreLabel).join(", ") || "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs tracking-[0.14em] text-muted uppercase">Artistas</dt>
                  <dd className="mt-1">{a.artists.join(", ") || "—"}</dd>
                </div>
                {a.tracks.length > 0 && (
                  <div>
                    <dt className="text-xs tracking-[0.14em] text-muted uppercase">Canciones</dt>
                    <dd className="mt-1">{a.tracks.map((t) => `${t.name} (${t.artist})`).join(", ")}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs tracking-[0.14em] text-muted uppercase">Preferencias</dt>
                  <dd className="mt-1">
                    {[MODES.find((m) => m.id === a.mode)?.title, EMERGING.find((e) => e.value === a.emerging)?.title, ENERGY.find((e) => e.id === a.energy)?.title]
                      .filter(Boolean)
                      .join(" · ")}
                  </dd>
                </div>
              </dl>

              {loggedIn ? (
                <div className="mt-8">
                  {saved || saving ? (
                    <Link
                      href="/descubrir"
                      aria-disabled={saving}
                      className={`bg-gradient-to-r from-[#8b5cf6] to-[#e14fd1] shadow-[0_0_24px_-6px_#e14fd1] inline-block rounded-full px-7 py-3 font-semibold text-white ${saving ? "pointer-events-none opacity-60" : ""}`}
                    >
                      {saving ? "Guardando tus gustos…" : "Ver mis recomendaciones"}
                    </Link>
                  ) : (
                    <button type="button" onClick={() => saveToProfile(a)} className="bg-gradient-to-r from-[#8b5cf6] to-[#e14fd1] shadow-[0_0_24px_-6px_#e14fd1] rounded-full px-7 py-3 font-semibold text-white">
                      Guardar y ver mis recomendaciones
                    </button>
                  )}
                  {error && (
                    <p role="alert" className="mt-3 text-sm text-red-300">
                      {error}
                    </p>
                  )}
                  {isGuest && (
                    <div className="mt-6 rounded-2xl border border-accent/40 bg-accent/[0.07] p-5 sm:p-6">
                      <p>
                        <strong>Estás como invitado.</strong> Tus gustos se han guardado solo en este navegador. Crea una cuenta o inicia sesión para no
                        perderlos y para que tus recomendaciones se vayan actualizando.
                      </p>
                      <div className="mt-4 flex flex-wrap gap-3">
                        <Link href="/registro?next=/descubrir" className="rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-white hover:bg-accent-strong">
                          Crear cuenta
                        </Link>
                        <Link href="/login?next=/descubrir" className="rounded-full border border-line px-6 py-2.5 text-sm hover:border-accent/60">
                          Iniciar sesión
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-8 rounded-2xl border border-accent/40 bg-accent/[0.07] p-5 sm:p-6">
                  <p>
                    Tus respuestas se han guardado <strong>en este navegador</strong>. Crea una cuenta para no perderlas: se añadirán a tu perfil al
                    momento.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <Link href="/registro?next=/mi-musica" className="bg-gradient-to-r from-[#8b5cf6] to-[#e14fd1] shadow-[0_0_24px_-6px_#e14fd1] rounded-full px-6 py-2.5 font-semibold text-white">
                      Crear cuenta
                    </Link>
                    <Link href="/login?next=/mi-musica" className="rounded-full border border-line px-6 py-2.5 hover:border-accent/60">
                      Ya tengo cuenta
                    </Link>
                  </div>
                </div>
              )}
              <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <Link href="/descubrir" className="text-accent-soft hover:underline">
                  Ver recomendaciones de ejemplo
                </Link>
                <button type="button" onClick={restart} className="text-muted hover:text-foreground">
                  Repetir el test
                </button>
              </div>
            </>
          )}
        </motion.section>
      </AnimatePresence>

      {step < 4 && (
        <div className="mt-10 flex items-center justify-between gap-4 border-t border-line pt-6">
          <button type="button" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0} className="rounded-full px-5 py-2.5 text-sm text-muted hover:text-foreground disabled:invisible">
            ← Atrás
          </button>
          <button
            type="button"
            onClick={next}
            disabled={!canNext}
            className="rounded-full bg-accent px-7 py-2.5 text-sm font-medium text-white transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-40"
          >
            {step === 2 && a.tracks.length === 0 ? "Saltar" : step === 3 ? "Ver resultado" : "Siguiente"}
          </button>
        </div>
      )}
    </div>
  );
}
