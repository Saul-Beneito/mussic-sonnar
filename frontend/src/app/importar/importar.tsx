"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ButtonLink, inputClass } from "@/components/ui";
import { api } from "@/lib/api-client";
import { olvidar } from "@/lib/guardados";
import { genreLabel } from "@/lib/genres";
import { DEFAULT_ARTISTS, DEFAULT_TRACKS, MAX_LINES, MAX_LISTENS, MAX_TASTES, IMPORT_BATCH, listenBatches, parseLines, readImportFiles, type ImportItem, type Listen, type Service } from "@/lib/importar";
import { SOURCE_LABEL, itemKey, type ImportSource, type ListenSummary, type PlaylistFull, type Taste } from "@/lib/types";

type Method = "FILE" | "LASTFM" | "LIST";
type Source = ImportSource;

const METHODS: { id: Method; title: string; text: string }[] = [
  { id: "FILE", title: "Archivo de mi música", text: "Tu copia de datos de Spotify, Apple Music o YouTube Music. Gratis y sin contraseñas." },
  { id: "LIST", title: "Pegar una lista", text: "Escribe o pega artistas y canciones, o sube una playlist." },
];
const PERIODS = [
  { id: "overall", label: "Desde siempre" },
  { id: "12month", label: "Último año" },
  { id: "6month", label: "Últimos 6 meses" },
  { id: "1month", label: "Último mes" },
];

const primary = "rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-white hover:bg-accent-strong disabled:opacity-60";
const ghost = "rounded-full border border-line px-5 py-2.5 text-sm hover:border-accent/60 disabled:opacity-60";
const SINGULAR: Record<string, string> = { puntos: "punto", escuchas: "escucha", canciones: "canción" };
const keyOf = (i: ImportItem) => `${i.kind}|${itemKey(i.name, i.artistName)}`;

type Kind = ImportItem["kind"];
// Qué se puede guardar: se elige uno, dos o los tres
const KINDS: { kind: Kind; title: string; text: string }[] = [
  { kind: "ARTIST", title: "Artistas", text: "Quién canta o toca" },
  { kind: "TRACK", title: "Canciones", text: "Temas concretos" },
  { kind: "GENRE", title: "Géneros", text: "Los estilos de esos artistas" },
];
const DEFAULT_GENRES = 5;
// Artistas que se miran para sacar los géneros
const MAX_LIST_ARTISTS = 25;
// Los que se ven de cada tipo antes de pulsar «Ver más»
const SHOWN = 24;
type GenreState = "loading" | "ready" | "error";

// Una playlist de Mussic Sonnar, como si fuera una lista importada: artistas por número de canciones
function fromPlaylist(p: PlaylistFull): Found {
  const artists = new Map<string, ImportItem>();
  for (const i of p.items) {
    const k = i.artistName.toLowerCase();
    const a = artists.get(k) ?? { kind: "ARTIST" as const, name: i.artistName, count: 0 };
    a.count += 1;
    artists.set(k, a);
  }
  const tracks = p.items.map((i) => ({ kind: "TRACK" as const, name: i.name, artistName: i.artistName, count: 1 }));
  return {
    source: "LIST",
    playlist: p.name,
    items: [...[...artists.values()].sort((a, b) => b.count - a.count).slice(0, 1000), ...tracks.slice(0, 1000)],
    missing: [],
    unit: "canciones",
    listens: [],
  };
}

interface Found {
  source: Source;
  items: ImportItem[];
  missing: string[];
  // Cómo se lee el número de cada elemento
  unit: string;
  // Escuchas que se pueden guardar: leídas del archivo, o en la cuenta de la que se buscaron
  listens: Listen[];
  account?: { user: string; period: string };
  // Si viene de una playlist de la web, su nombre
  playlist?: string;
}

export function Importar({ tastes, listens, playlist = null }: { tastes: Taste[]; listens: ListenSummary["sources"]; playlist?: PlaylistFull | null }) {
  const router = useRouter();
  const [method, setMethod] = useState<Method>("FILE");
  const [found, setFound] = useState<Found | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ added: number; already: number; skipped: number; listens: number; listensError: string | null } | null>(null);
  // Guardar las escuchas solo si lo pide
  const [keep, setKeep] = useState(false);
  // Qué tipos se guardan y cómo va la búsqueda de géneros
  const [kinds, setKinds] = useState<Set<Kind>>(new Set(KINDS.map((k) => k.kind)));
  const [genres, setGenres] = useState<GenreState>("loading");
  const asked = useRef(0);
  const top = useRef<HTMLDivElement>(null);

  const saved = new Set(tastes.map((t) => `${t.kind}|${itemKey(t.name, t.artistName)}`));
  // Cuántos gustos más caben en el perfil
  const room = Math.max(0, MAX_TASTES - tastes.length);

  function toTop() {
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Enseña lo encontrado con lo principal ya marcado (en una lista escrita a mano, todo)
  function review(f: Found) {
    const pick = (kind: ImportItem["kind"], max: number) =>
      f.items
        .filter((i) => i.kind === kind && !saved.has(keyOf(i)))
        .slice(0, f.source === "LIST" ? MAX_TASTES : max)
        .map(keyOf);
    const first = [...pick("ARTIST", DEFAULT_ARTISTS), ...pick("TRACK", DEFAULT_TRACKS)].slice(0, room);
    setFound(f);
    setKeep(false);
    setKinds(new Set(KINDS.map((k) => k.kind)));
    setSelected(new Set(first));
    toTop();
    void findGenres(f, first.length);
  }

  // Los géneros salen de los artistas encontrados; llegan después y se añaden a la lista
  async function findGenres(f: Found, chosen: number) {
    const id = ++asked.current;
    const artists = f.items.filter((i) => i.kind === "ARTIST").slice(0, MAX_LIST_ARTISTS);
    if (artists.length === 0) return setGenres("ready");
    setGenres("loading");
    try {
      const r = await api<{ found: ImportItem[] }>("/me/import/genres", { body: { artists: artists.map(({ name, count }) => ({ name, count })) } });
      if (id !== asked.current) return;
      const free = r.found.filter((g) => !saved.has(keyOf(g)));
      setFound((cur) => (cur ? { ...cur, items: [...cur.items.filter((i) => i.kind !== "GENRE"), ...r.found] } : cur));
      setSelected((cur) => new Set([...cur, ...free.slice(0, Math.max(0, Math.min(DEFAULT_GENRES, room - chosen))).map(keyOf)]));
      setGenres("ready");
    } catch {
      if (id === asked.current) setGenres("error");
    }
  }

  // Desde una playlist (botón «Pasar a mis gustos»): se abre ya para elegir
  const opened = useRef(false);
  useEffect(() => {
    if (!playlist || opened.current) return;
    opened.current = true;
    review(fromPlaylist(playlist));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playlist]);

  // El servicio se reconoce por el propio archivo, se haya elegido el que se haya elegido
  const fromFiles = (files: File[]) =>
    run(async () => {
      const r = await readImportFiles(files);
      review({ source: r.service, items: [...r.artists, ...r.tracks], missing: [], unit: r.service === "LIST" ? "canciones" : "puntos", listens: r.listens });
    });

  const fromLastfm = (user: string, period: string) =>
    run(async () => {
      const r = await api<{ found: ImportItem[] }>("/me/import/lastfm", { body: { user, period } });
      review({ source: "LASTFM", items: r.found, missing: [], unit: "escuchas", listens: [], account: { user, period } });
    });

  const fromLines = (lines: string[]) =>
    run(async () => {
      const r = await api<{ found: ImportItem[]; missing: string[] }>("/me/import/resolve", { body: { lines } });
      if (r.found.length === 0) throw new Error("No hemos reconocido nada de esa lista. Revisa cómo están escritos los nombres.");
      review({ source: "LIST", items: r.found, missing: r.missing, unit: "", listens: [] });
    });

  async function saveListens(f: Found): Promise<number> {
    if (f.account) return (await api<{ saved: number }>("/me/listens/lastfm", { body: f.account })).saved;
    let saved = 0;
    for (const items of listenBatches(f.listens)) saved += (await api<{ saved: number }>("/me/listens", { body: { source: f.source, items } })).saved;
    return saved;
  }

  const save = () =>
    run(async () => {
      const f = found!;
      const chosen = f.items.filter((i) => kinds.has(i.kind) && selected.has(keyOf(i)));
      // En tandas: el servidor admite un tamaño máximo por petición
      let imported = 0;
      let skipped = 0;
      for (let i = 0; i < chosen.length; i += IMPORT_BATCH) {
        const r = await api<{ imported: number; skipped: number }>("/me/import", {
          body: { tastes: chosen.slice(i, i + IMPORT_BATCH).map(({ kind, name, artistName }) => ({ kind, name, artistName })), source: f.source },
        });
        imported += r.imported;
        skipped += r.skipped;
      }
      // Los gustos ya están guardados: si fallan las escuchas, se dice sin perderlos
      let heard = 0;
      let listensError: string | null = null;
      if (keep) {
        try {
          heard = await saveListens(f);
        } catch (err) {
          listensError = (err as Error).message;
        }
      }
      setDone({ added: imported, already: Math.max(0, chosen.length - imported - skipped), skipped, listens: heard, listensError });
      setFound(null);
      olvidar("tastes");
      router.refresh();
      toTop();
    });

  return (
    <div ref={top} className="scroll-mt-24">
      {done && (
        <div role="status" className="mb-8 rounded-2xl border border-accent/40 bg-accent/[0.07] p-5 sm:p-6">
          <p className="text-lg font-medium">
            {done.added === 0 && done.listens > 0 ? "Hemos guardado tus escuchas." : done.added === 0 ? (done.skipped > 0 ? "No hemos añadido nada." : "No había nada nuevo: ya lo tenías todo.") : `Hemos añadido ${done.added} ${done.added === 1 ? "gusto" : "gustos"} a tu perfil.`}
          </p>
          {done.added > 0 && done.already > 0 && <p className="mt-1 text-sm text-muted">{done.already === 1 ? "Otro ya lo tenías." : `Otros ${done.already} ya los tenías.`}</p>}
          {done.skipped > 0 && <p className="mt-1 text-sm text-muted">{`${done.skipped === 1 ? "1 no ha cabido" : `${done.skipped} no han cabido`}: se pueden guardar hasta ${MAX_TASTES.toLocaleString("es")} gustos. Quita alguno en Mi Música para añadir más.`}</p>}
          {done.listens > 0 && <p className="mt-1 text-sm text-muted">{`Escuchas guardadas de ${done.listens === 1 ? "1 canción" : `${done.listens.toLocaleString("es")} canciones`}. Las tienes en Mi Música.`}</p>}
          {done.listensError && (
            <p role="alert" className="mt-1 text-sm text-red-300">
              Las escuchas no se han podido guardar del todo: {done.listensError} Puedes repetir la importación; no se sumarán dos veces.
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <ButtonLink href="/descubrir">Ver recomendaciones</ButtonLink>
            <ButtonLink href="/mi-musica" variant="ghost">
              Ver mis gustos
            </ButtonLink>
          </div>
        </div>
      )}

      {found ? (
        <Revisar
          found={found}
          saved={saved}
          selected={selected}
          setSelected={setSelected}
          kinds={kinds}
          setKinds={setKinds}
          room={room}
          genres={genres}
          onRetryGenres={() => found && void findGenres(found, selected.size)}
          keep={keep}
          setKeep={setKeep}
          busy={busy}
          error={error}
          onSave={save}
          onBack={() => {
            setFound(null);
            setError(null);
          }}
        />
      ) : (
        <>
          <SoloMusica />
          <div role="tablist" aria-label="De dónde importar" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {METHODS.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                id={`tab-${m.id}`}
                aria-selected={method === m.id}
                aria-controls="panel-importar"
                onClick={() => {
                  setMethod(m.id);
                  setError(null);
                }}
                className={`rounded-2xl border p-4 text-left transition ${method === m.id ? "border-accent bg-accent/15 shadow-[0_0_24px_-8px] shadow-accent" : "border-line bg-surface hover:border-accent/60"}`}
              >
                <span className="block font-medium">{m.title}</span>
                <span className="mt-1 block text-sm text-muted">{m.text}</span>
              </button>
            ))}
          </div>

          <div id="panel-importar" role="tabpanel" aria-labelledby={`tab-${method}`} className="mt-6 rounded-2xl border border-line bg-surface p-5 sm:p-6">
            {method === "FILE" && <DesdeArchivo busy={busy} onFiles={fromFiles} />}
            {method === "LASTFM" && <DesdeLastfm busy={busy} onSubmit={fromLastfm} />}
            {method === "LIST" && <DesdeLista busy={busy} onLines={fromLines} onFiles={fromFiles} />}
            {error && (
              <p role="alert" className="mt-4 text-sm text-red-300">
                {error}
              </p>
            )}
          </div>
          <Importado tastes={tastes} listens={listens} />
        </>
      )}
    </div>
  );
}

// Qué se usa y qué no, antes de elegir de dónde importar
function SoloMusica() {
  return (
    <aside className="mb-6 flex gap-4 rounded-2xl border border-accent/40 bg-accent/[0.07] p-5">
      <svg viewBox="0 0 24 24" className="mt-0.5 h-6 w-6 shrink-0 text-accent-soft" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3 5 6v5.5c0 4.3 2.9 7.8 7 9.5 4.1-1.7 7-5.2 7-9.5V6z" />
        <path d="m9 12 2.2 2.2L15.5 10" />
      </svg>
      <div className="text-sm">
        <p className="font-medium">Solo tus gustos musicales, nada de tus datos privados</p>
        <p className="mt-1 text-foreground/85">
          De lo que importes solo guardamos los artistas y canciones que tú elijas, de qué servicio vienen y, solo si lo marcas, cuántas veces has escuchado cada canción. De esos servicios no usamos ni guardamos tu correo, contraseñas, pagos, dirección, ubicación, búsquedas ni mensajes.
        </p>
        <p className="mt-1 text-muted">El archivo no sale de tu dispositivo. Y puedes quitar lo importado cuando quieras.</p>
      </div>
    </aside>
  );
}

// Zona para soltar o elegir archivos
function Archivos({ label, hint, accept, busy, onFiles }: { label: string; hint: string; accept: string; busy: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const pick = (list: FileList | null) => {
    if (list?.length) onFiles([...list]);
    if (input.current) input.current.value = ""; // para poder elegir el mismo archivo otra vez
  };
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!busy) pick(e.dataTransfer.files);
      }}
      className={`flex flex-col items-center gap-3 rounded-2xl border border-dashed px-4 py-8 text-center transition ${over ? "border-accent bg-accent/10" : "border-line"}`}
    >
      <input ref={input} type="file" multiple accept={accept} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => pick(e.target.files)} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className={primary}>
        {busy ? "Leyendo…" : label}
      </button>
      <p className="text-xs text-muted">{hint}</p>
    </div>
  );
}

const ext = "text-accent-soft hover:underline";
const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className={ext}>
    {children}
  </a>
);
const B = ({ children }: { children: ReactNode }) => <strong className="font-medium">{children}</strong>;

const SERVICES: { id: Exclude<Service, "LIST">; label: string; steps: ReactNode[]; tip?: ReactNode }[] = [
  {
    id: "SPOTIFY",
    label: "Spotify",
    steps: [
      <>
        Entra en <Out href="https://www.spotify.com/account/privacy/">la página de privacidad de tu cuenta de Spotify</Out>.
      </>,
      <>
        En «Descargar tus datos», marca <B>Datos de la cuenta</B> y pide la copia. Si quieres todo tu historial, marca también «Historial de reproducción ampliado» (tarda más).
      </>,
      <>Spotify te avisará por correo en unos días. Descarga el .zip y súbelo aquí tal cual.</>,
    ],
  },
  {
    id: "APPLE",
    label: "Apple Music",
    steps: [
      <>
        Entra en <Out href="https://privacy.apple.com/">privacy.apple.com</Out> y elige «Solicitar una copia de tus datos».
      </>,
      <>
        Marca solo <B>Información de los servicios multimedia de Apple</B> y pide la copia.
      </>,
      <>Apple te avisará por correo en unos días. Descarga el .zip y súbelo aquí tal cual.</>,
    ],
    tip: (
      <>
        <B>¿Tienes ordenador? Es más rápido:</B> en la app Música del Mac (o iTunes en Windows) ve a Archivo → Biblioteca → Exportar biblioteca y sube aquí el .xml.
      </>
    ),
  },
  {
    id: "YOUTUBE",
    label: "YouTube Music",
    steps: [
      <>
        Entra en <Out href="https://takeout.google.com/">takeout.google.com</Out>, pulsa «Desmarcar todo» y marca solo <B>YouTube y YouTube Music</B>.
      </>,
      <>
        En «Todos los datos de YouTube incluidos», deja solo <B>historial</B> y <B>música (biblioteca y subidas)</B>. Si puedes, en «Varios formatos» elige JSON para el historial.
      </>,
      <>Crea la exportación en .zip. Suele llegar al correo en minutos u horas. Descárgala y súbela aquí tal cual.</>,
    ],
    tip: <>Solo contamos lo que has oído en YouTube Music y en los canales oficiales de artistas, no los demás vídeos: esos los descartamos al leer el archivo. Si tienes el historial desactivado, usaremos tu biblioteca.</>,
  },
];

function DesdeArchivo({ busy, onFiles }: { busy: boolean; onFiles: (files: File[]) => void }) {
  const [service, setService] = useState(SERVICES[0].id);
  const current = SERVICES.find((s) => s.id === service)!;
  return (
    <>
      <div role="group" aria-label="Servicio de música" className="mb-6 flex flex-wrap gap-2">
        {SERVICES.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={service === s.id}
            onClick={() => setService(s.id)}
            className={`rounded-full border px-4 py-1.5 text-sm transition ${service === s.id ? "border-accent bg-accent/25 text-foreground" : "border-line text-foreground/85 hover:border-accent/60"}`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <ol className="space-y-3 text-sm">
        {current.steps.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-accent/50 text-xs text-accent-soft">{i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
      {current.tip && <p className="mt-4 rounded-xl border border-line px-4 py-3 text-sm text-foreground/85">{current.tip}</p>}
      <div className="mt-6">
        <Archivos label="Elegir archivo" hint="También puedes arrastrarlo aquí. Reconocemos el archivo aunque sea de otro servicio." accept=".zip,.json,.csv,.txt,.xml,.html" busy={busy} onFiles={onFiles} />
      </div>
      <p className="mt-4 text-xs text-muted">
        La copia que te mandan puede traer otros datos tuyos: no los abrimos. Solo leemos, en tu navegador, lo de música (escuchas, biblioteca, playlists y favoritos).
      </p>
    </>
  );
}

function DesdeLastfm({ busy, onSubmit }: { busy: boolean; onSubmit: (user: string, period: string) => void }) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    onSubmit(String(data.get("user")).trim(), String(data.get("period")));
  }
  return (
    <form onSubmit={submit}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto]">
        <div>
          <label htmlFor="lastfm-user" className="mb-1.5 block text-sm">
            Tu nombre de usuario de Last.fm
          </label>
          <input id="lastfm-user" name="user" required maxLength={15} autoComplete="off" autoCapitalize="none" spellCheck={false} className={inputClass} />
        </div>
        <div>
          <label htmlFor="lastfm-period" className="mb-1.5 block text-sm">
            Qué mirar
          </label>
          <select id="lastfm-period" name="period" defaultValue="overall" className={inputClass}>
            {PERIODS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <button type="submit" disabled={busy} className={`mt-5 ${primary}`}>
        {busy ? "Buscando…" : "Buscar lo que escucho"}
      </button>
      <p className="mt-4 text-xs text-muted">
        Solo leemos los artistas y canciones que tu perfil enseña en público; no hace falta contraseña. Si enlazas Spotify con Last.fm, cuenta lo que escuches desde entonces.
      </p>
    </form>
  );
}

function DesdeLista({ busy, onLines, onFiles }: { busy: boolean; onLines: (lines: string[]) => void; onFiles: (files: File[]) => void }) {
  const [text, setText] = useState("");
  const lines = parseLines(text);
  return (
    <>
      <label htmlFor="lista" className="mb-1.5 block text-sm">
        Una línea por artista o canción
      </label>
      <textarea
        id="lista"
        rows={8}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={"Extremoduro\nROSALÍA\nNirvana - Lithium"}
        className={`${inputClass} resize-y leading-relaxed`}
      />
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button type="button" disabled={busy || lines.length === 0} onClick={() => onLines(lines.slice(0, MAX_LINES))} className={primary}>
          {busy ? "Buscando…" : "Reconocer la lista"}
        </button>
        <span className="text-sm text-muted" aria-live="polite">
          {lines.length > MAX_LINES ? `${lines.length} líneas: usaremos las ${MAX_LINES} primeras` : lines.length > 0 ? `${lines.length} ${lines.length === 1 ? "línea" : "líneas"}` : ""}
        </span>
      </div>
      <p className="mt-8 mb-3 text-sm">O sube el CSV o .txt de una playlist (por ejemplo, de Exportify, TuneMyMusic o la app Música):</p>
      <Archivos label="Elegir archivo" hint="Se lee en tu navegador y no se sube." accept=".csv,.txt,.tsv" busy={busy} onFiles={onFiles} />
    </>
  );
}

function Revisar({
  found,
  saved,
  selected,
  setSelected,
  kinds,
  setKinds,
  room,
  genres,
  onRetryGenres,
  keep,
  setKeep,
  busy,
  error,
  onSave,
  onBack,
}: {
  found: Found;
  saved: Set<string>;
  selected: Set<string>;
  setSelected: (s: Set<string>) => void;
  kinds: Set<Kind>;
  setKinds: (k: Set<Kind>) => void;
  room: number;
  genres: GenreState;
  onRetryGenres: () => void;
  keep: boolean;
  setKeep: (on: boolean) => void;
  busy: boolean;
  error: string | null;
  onSave: () => void;
  onBack: () => void;
}) {
  const groups = KINDS.filter((k) => kinds.has(k.kind)).map((g) => ({ ...g, items: found.items.filter((i) => i.kind === g.kind) }));
  // Solo cuenta lo marcado de los tipos elegidos
  const count = found.items.filter((i) => kinds.has(i.kind) && selected.has(keyOf(i))).length;
  // Tipos con la lista entera a la vista
  const [open, setOpen] = useState<Set<Kind>>(new Set());
  const flip = (k: Kind) => {
    const next = new Set(kinds);
    if (!next.delete(k)) next.add(k);
    setKinds(next);
  };
  const toggle = (k: string) => {
    const next = new Set(selected);
    if (!next.delete(k)) next.add(k);
    setSelected(next);
  };
  const setGroup = (items: ImportItem[], on: boolean) => {
    const next = new Set(selected);
    items.filter((i) => !saved.has(keyOf(i))).forEach((i) => (on ? next.add(keyOf(i)) : next.delete(keyOf(i))));
    setSelected(next);
  };

  return (
    <section>
      <p className="text-xs tracking-[0.14em] text-accent-soft uppercase">{SOURCE_LABEL[found.source]}</p>
      <h2 className="mt-1 text-2xl font-semibold tracking-tight">{found.playlist ? `Pasar «${found.playlist}» a tus gustos` : "Elige qué añadir"}</h2>
      <p className="mt-2 text-sm text-muted">{found.unit ? "Están ordenados de más a menos. " : ""}Marca los que quieras usar para tus recomendaciones.</p>

      <fieldset className="mt-6">
        <legend className="mb-2 text-sm font-medium">Qué guardar en tus gustos</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {KINDS.map((k) => (
            <label key={k.kind} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 text-sm transition ${kinds.has(k.kind) ? "border-accent bg-accent/15" : "border-line bg-surface hover:border-accent/60"}`}>
              <input type="checkbox" checked={kinds.has(k.kind)} onChange={() => flip(k.kind)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]" />
              <span>
                <span className="block font-medium">{k.title}</span>
                <span className="block text-xs text-muted">{k.text}</span>
              </span>
            </label>
          ))}
        </div>
        {kinds.size === 0 && <p className="mt-2 text-sm text-muted">Marca al menos uno para poder guardar.</p>}
      </fieldset>

      {found.missing.length > 0 && (
        <p className="mt-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          No hemos reconocido: <span className="text-muted">{found.missing.join(" · ")}</span>
        </p>
      )}

      {groups.map((g) => {
        if (g.kind === "GENRE" && g.items.length === 0)
          return (
            <div key={g.kind} className="mt-8">
              <h3 className="mb-3 text-sm font-medium">{g.title}</h3>
              {genres === "loading" ? (
                <p className="text-sm text-muted" aria-live="polite">
                  Buscando los géneros de tus artistas…
                </p>
              ) : genres === "error" ? (
                <p role="alert" className="text-sm text-muted">
                  No hemos podido sacar los géneros ahora.{" "}
                  <button type="button" onClick={onRetryGenres} className="text-accent-soft hover:underline">
                    Probar otra vez
                  </button>
                </p>
              ) : (
                <p className="text-sm text-muted">No hemos encontrado géneros para estos artistas.</p>
              )}
            </div>
          );
        if (g.items.length === 0) return null;
        const free = g.items.filter((i) => !saved.has(keyOf(i)));
        const all = free.length > 0 && free.every((i) => selected.has(keyOf(i)));
        return (
          <div key={g.kind} className="mt-8">
            <div className="mb-3 flex items-center justify-between gap-4">
              <h3 className="text-sm font-medium">
                {g.title} <span className="text-muted">({g.items.length})</span>
              </h3>
              {free.length > 0 && (
                <button type="button" onClick={() => setGroup(g.items, !all)} className="text-sm text-accent-soft hover:underline">
                  {all ? "Quitar todos" : "Marcar todos"}
                </button>
              )}
            </div>
            <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              {(open.has(g.kind) ? g.items : g.items.slice(0, SHOWN)).map((i) => {
                const k = keyOf(i);
                const have = saved.has(k);
                return (
                  <li key={k}>
                    <label className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${have ? "opacity-50" : "cursor-pointer hover:bg-surface"}`}>
                      <input type="checkbox" checked={have || selected.has(k)} disabled={have} onChange={() => toggle(k)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" />
                      <span className="min-w-0 flex-1 truncate">
                        {i.kind === "GENRE" ? genreLabel(i.name) : i.name}
                        {i.artistName && <span className="text-muted"> · {i.artistName}</span>}
                      </span>
                      <span className="shrink-0 text-xs text-muted tabular-nums">
                        {/* El número solo en artistas (de listas) o cuando son escuchas o puntos: en canciones de una lista y en géneros no dice nada */}
                        {have ? "Ya lo tienes" : i.kind === "GENRE" || (i.kind === "TRACK" && found.unit === "canciones") ? "" : found.unit ? `${i.count} ${i.count === 1 ? SINGULAR[found.unit] : found.unit}` : ""}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {g.items.length > SHOWN && (
              <button
                type="button"
                aria-expanded={open.has(g.kind)}
                onClick={() => {
                  const next = new Set(open);
                  if (!next.delete(g.kind)) next.add(g.kind);
                  setOpen(next);
                }}
                className="mt-2 px-3 text-sm text-accent-soft hover:underline"
              >
                {open.has(g.kind) ? "Ver menos" : `Ver ${g.items.length - SHOWN} más`}
              </button>
            )}
          </div>
        );
      })}

      {found.unit === "puntos" && <p className="mt-6 text-xs text-muted">Los puntos suman tus escuchas (1 cada una), lo que tienes en la biblioteca o en playlists (3) y lo que has guardado o marcado como favorito (10).</p>}

      {(found.account || found.listens.length > 0) && (
        <label className="mt-8 flex cursor-pointer gap-3 rounded-2xl border border-line bg-surface p-5 text-sm hover:border-accent/60">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]" />
          <span>
            <span className="font-medium">Guardar también cuántas veces he escuchado cada canción</span>
            <span className="mt-1 block text-muted">
              {found.account
                ? `Opcional. De hasta ${MAX_LISTENS.toLocaleString("es")} canciones: las que más has oído en el periodo elegido.`
                : `Opcional. ${found.listens.length === 1 ? "1 canción" : `${found.listens.length.toLocaleString("es")} canciones`}${found.listens.length === MAX_LISTENS ? ", las que más has oído" : ""}.`}{" "}
              Solo guardamos la canción, el artista y el número de veces. Lo ves únicamente tú, en Mi Música, y puedes borrarlo cuando quieras.
            </span>
          </span>
        </label>
      )}

      <div className="sticky bottom-16 z-10 mt-8 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-background/95 p-4 backdrop-blur lg:bottom-4">
        <button type="button" disabled={busy || (count === 0 && !keep) || count > room} onClick={onSave} className={primary}>
          {busy ? "Guardando…" : count === 0 && keep ? "Guardar mis escuchas" : `Añadir ${count} a mis gustos`}
        </button>
        {count > room && (
          <p className="text-sm text-muted">
            {room === 0 ? `Ya tienes ${MAX_TASTES.toLocaleString("es")} gustos, el máximo. Quita alguno en Mi Música para añadir más.` : `Te caben ${room} más (el máximo son ${MAX_TASTES.toLocaleString("es")}): quita ${count - room}.`}
          </p>
        )}
        <button type="button" disabled={busy} onClick={onBack} className={ghost}>
          Volver
        </button>
        {error && (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

// Lo ya importado, con un botón para quitarlo de una vez
function Importado({ tastes, listens }: { tastes: Taste[]; listens: ListenSummary["sources"] }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<Source | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const counts = (Object.keys(SOURCE_LABEL) as Source[])
    .map((id) => ({ id, n: tastes.filter((t) => t.source === id).length, songs: listens.find((l) => l.source === id)?.songs ?? 0 }))
    .filter((c) => c.n > 0 || c.songs > 0);
  if (counts.length === 0) return null;

  async function remove(source: Source) {
    setBusy(true);
    setError(null);
    try {
      await api(`/me/tastes?source=${source}`, { method: "DELETE" });
      setConfirm(null);
      olvidar("tastes");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-10">
      <h2 className="mb-3 text-sm font-medium">Lo que has importado</h2>
      <ul className="divide-y divide-line rounded-2xl border border-line">
        {counts.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
            <span>
              {SOURCE_LABEL[c.id]} <span className="text-muted">
                · {[c.n > 0 && (c.n === 1 ? "1 gusto" : `${c.n} gustos`), c.songs > 0 && `escuchas de ${c.songs === 1 ? "1 canción" : `${c.songs.toLocaleString("es")} canciones`}`].filter(Boolean).join(" · ")}
              </span>
            </span>
            {confirm === c.id ? (
              <span className="flex items-center gap-2">
                <button type="button" disabled={busy} onClick={() => remove(c.id)} className="rounded-full border border-red-400/40 px-4 py-1.5 text-red-300 hover:bg-red-400/10 disabled:opacity-60">
                  Sí, quitar
                </button>
                <button type="button" disabled={busy} onClick={() => setConfirm(null)} className="rounded-full border border-line px-4 py-1.5 hover:border-accent/60">
                  Cancelar
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirm(c.id)} className="rounded-full border border-line px-4 py-1.5 hover:border-accent/60">
                Quitar
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-300">
          {error}
        </p>
      )}
      <p className="mt-2 text-xs text-muted">
        «Quitar» borra los gustos y las escuchas de ese sitio. Para quitar solo algunos gustos, o solo las escuchas, ve a{" "}
        <Link href="/mi-musica" className="text-accent-soft hover:underline">
          Mi Música
        </Link>
        .
      </p>
    </section>
  );
}
