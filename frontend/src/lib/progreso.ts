import { MODES, type Mode, type Progress, type RecommendationsResult } from "./types";

// Las recomendaciones llegan por partes. Se enseñan siempre de más a menos afinidad: lo nuevo entra en su sitio.

const artistKey = (a: { name: string }) => a.name.toLowerCase();
const itemKeyOf = (t: { artist: string; name: string }) => `${t.artist}|${t.name}`.toLowerCase();

// Lo enseñado primero (con los datos nuevos si los hay) y después lo que falte, hasta el total de la lista nueva
export function append<T>(shown: T[], incoming: T[], key: (x: T) => string): T[] {
  const fresh = new Map(incoming.map((x) => [key(x), x]));
  const seen = new Set(shown.map(key));
  const kept = shown.map((x) => fresh.get(key(x)) ?? x);
  return [...kept, ...incoming.filter((x) => !seen.has(key(x)))].slice(0, Math.max(shown.length, incoming.length));
}

const byScore = (a: { score: number }, b: { score: number }) => b.score - a.score;

// De más a menos afinidad. Los discos no tienen la suya: va la del artista.
export function sortResult(r: RecommendationsResult): RecommendationsResult {
  const artists = new Map<string, number>();
  for (const a of [...MODES.flatMap((m) => r.modes[m]), ...r.modes[r.defaultMode]]) artists.set(artistKey(a), a.score);
  const album = (x: { artist: string }) => artists.get(x.artist.toLowerCase()) ?? 0;
  return {
    ...r,
    modes: Object.fromEntries(MODES.map((m) => [m, [...r.modes[m]].sort(byScore)])) as RecommendationsResult["modes"],
    tracks: [...r.tracks].sort(byScore),
    albums: [...r.albums].sort((a, b) => album(b) - album(a)),
  };
}

export function mergeResult(shown: RecommendationsResult, next: RecommendationsResult): RecommendationsResult {
  return sortResult({
    ...next,
    modes: Object.fromEntries(MODES.map((m) => [m, append(shown.modes[m], next.modes[m], artistKey)])) as Record<Mode, RecommendationsResult["modes"][Mode]>,
    tracks: append(shown.tracks, next.tracks, itemKeyOf),
    albums: append(shown.albums, next.albums, itemKeyOf),
  });
}

export interface LiveState {
  job: string;
  version: number;
  done: boolean;
  stage: Progress["stage"];
  data: RecommendationsResult;
  // Hay algo a la vista de antes (por ejemplo, tras un me gusta): se deja hasta tener lo nuevo entero
  hold: boolean;
}

export const initialState = (p: Progress): LiveState => ({ job: p.job, version: p.version, done: p.done, stage: p.stage, data: sortResult(p.result), hold: false });

// Lo que contesta el servidor al preguntar
export function advance(state: LiveState, p: Progress): LiveState {
  const same = p.job === state.job;
  if (state.hold) return p.done ? initialState(p) : { ...state, job: p.job, version: p.version, done: false };
  // Han cambiado los gustos a mitad: lo anterior ya no vale
  const data = same ? mergeResult(state.data, p.result) : sortResult(p.result);
  return { job: p.job, version: p.version, done: p.done, stage: p.stage, data, hold: false };
}

// La página se ha vuelto a pedir (idiomas, gustos, me gusta)
export function reload(state: LiveState, p: Progress): LiveState {
  if (p.done) return initialState(p);
  if (p.job === state.job) return state;
  const sameLanguages = [...p.result.languages].sort().join() === [...state.data.languages].sort().join();
  const something = state.data.tracks.length > 0 || MODES.some((m) => state.data.modes[m].length > 0);
  return sameLanguages && something ? { ...state, job: p.job, version: p.version, done: false, hold: true } : initialState(p);
}

// Cuánto va, para la barra (aproximado)
export function share(s: LiveState): number {
  if (s.done) return 100;
  const artists = MODES.reduce((n, m) => Math.max(n, s.data.modes[m].length), 0);
  return 6 + Math.min(34, artists * 3) + Math.min(25, s.data.tracks.length * 1.5) + Math.min(15, s.data.albums.length * 2) + (s.stage === "canciones" ? 15 : 0);
}
