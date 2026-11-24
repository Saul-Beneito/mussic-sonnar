"use client";

import { useSyncExternalStore } from "react";

// Fragmento de 30 s de una canción. Hay un único reproductor para toda la web:
// al empezar otra canción, la anterior se para. También puede ir pasando por una lista (playAll).

type Status = "loading" | "playing" | "paused";
interface PlayerState {
  key: string | null;
  status: Status;
  progress: number; // 0 a 1
  missing: ReadonlySet<string>; // canciones sin fragmento
  queue: boolean; // se está escuchando una lista seguida
}

export interface QueueItem {
  artist: string;
  track: string;
}

let state: PlayerState = { key: null, status: "paused", progress: 0, missing: new Set(), queue: false };
let pending: QueueItem[] = []; // lo que queda de la lista
let audio: HTMLAudioElement | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<PlayerState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function getAudio() {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = "none";
  audio.addEventListener("playing", () => set({ status: "playing" }));
  audio.addEventListener("pause", () => set({ status: "paused" }));
  audio.addEventListener("ended", () => (state.queue ? next() : set({ status: "paused", progress: 0, key: null })));
  audio.addEventListener("timeupdate", () => {
    if (audio && audio.duration) set({ progress: audio.currentTime / audio.duration });
  });
  audio.addEventListener("error", () => {
    if (!state.key) return;
    set({ missing: new Set([...state.missing, state.key]), key: null, status: "paused", progress: 0 });
    if (state.queue) next();
  });
  return audio;
}

const keyOf = (i: QueueItem) => `${i.artist}::${i.track}`;
const srcOf = (i: QueueItem) => `/api/music/preview?artist=${encodeURIComponent(i.artist)}&track=${encodeURIComponent(i.track)}`;

function start(key: string, src: string) {
  const a = getAudio();
  a.pause();
  set({ key, status: "loading", progress: 0 });
  a.src = src;
  void a.play().catch(() => undefined); // el evento "error" marca la canción sin fragmento
}

// Siguiente de la lista (saltando las que ya se sabe que no tienen fragmento)
function next() {
  let item = pending.shift();
  while (item && state.missing.has(keyOf(item))) item = pending.shift();
  if (item) start(keyOf(item), srcOf(item));
  else set({ queue: false, key: null, status: "paused", progress: 0 });
}

// Escucha una lista seguida, un fragmento detrás de otro
export function playAll(items: QueueItem[]) {
  pending = [...items];
  set({ queue: true });
  next();
}

function toggle(key: string, src: string) {
  const a = getAudio();
  if (state.key === key) {
    if (a.paused) void a.play().catch(() => undefined);
    else a.pause();
    return;
  }
  // Elegir otra canción a mano corta la lista
  pending = [];
  set({ queue: false });
  start(key, src);
}

// Para el fragmento que esté sonando (se usa al cambiar de página)
export function stopPreview() {
  pending = [];
  if (state.queue) set({ queue: false });
  if (audio && !audio.paused) audio.pause();
  if (state.key) set({ key: null, status: "paused", progress: 0 });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const serverState: PlayerState = { key: null, status: "paused", progress: 0, missing: new Set(), queue: false };

// Qué está sonando, para marcarlo en una lista
export function usePlaying(): { key: string | null; queue: boolean } {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => serverState,
  );
}

// `available={false}`: ya se sabe que no hay fragmento (el botón sale apagado desde el principio)
export function BotonPreview({
  artist,
  track,
  size = "sm",
  available,
}: {
  artist: string;
  track: string;
  size?: "sm" | "md";
  available?: boolean;
}) {
  const s = useSyncExternalStore(
    subscribe,
    () => state,
    () => serverState,
  );
  const key = keyOf({ artist, track });
  const mine = s.key === key;
  const missing = available === false || s.missing.has(key);
  const playing = mine && s.status === "playing";
  const loading = mine && s.status === "loading";
  const dim = size === "sm" ? 32 : 40;
  const r = dim / 2 - 2;
  const circ = 2 * Math.PI * r;
  const label = missing ? `No hay fragmento de «${track}»` : playing ? `Pausar «${track}»` : `Escuchar un fragmento de «${track}»`;

  return (
    <button
      type="button"
      onClick={() => toggle(key, srcOf({ artist, track }))}
      disabled={missing}
      aria-label={label}
      aria-pressed={playing}
      // Marca el botón de la canción que está sonando (o cargando), para poder pararla desde fuera
      data-preview-activo={mine ? "true" : undefined}
      title={label}
      style={{ width: dim, height: dim }}
      className={`relative grid shrink-0 place-items-center rounded-full transition ${
        missing ? "cursor-not-allowed text-muted/40" : mine ? "bg-accent/25 text-accent-soft" : "bg-white/5 text-foreground/80 hover:bg-accent/20 hover:text-foreground"
      }`}
    >
      {/* Anillo de progreso de los 30 segundos */}
      {mine && (
        <svg className="absolute inset-0 -rotate-90" viewBox={`0 0 ${dim} ${dim}`} aria-hidden="true">
          <circle cx={dim / 2} cy={dim / 2} r={r} fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - s.progress)}
            className={loading ? "animate-pulse" : ""}
          />
        </svg>
      )}
      <svg viewBox="0 0 24 24" className="relative h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
        {playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5.5v13l10.5-6.5z" />}
      </svg>
    </button>
  );
}
