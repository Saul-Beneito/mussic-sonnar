import { api } from "./api-client";

// Respuestas del test de gustos. Sin cuenta se guardan solo en este navegador (localStorage);
// al registrarse o iniciar sesión se suben a la cuenta y se borran de aquí.

export type Mode = "parecidos" | "descubrimiento" | "fuera";
export type Energy = "calma" | "mezcla" | "energia";

export interface TestAnswers {
  genres: string[];
  artists: string[];
  tracks: { name: string; artist: string }[];
  mode: Mode | null;
  emerging: number | null;
  energy: Energy | null;
  languages: string[]; // vacío = todos
  finished: boolean;
}

const KEY = "mussic-test-v1";

// Lo máximo del test: se sube de una vez al crear la cuenta (MAX_PER_IMPORT en el backend)
export const MAX_GUSTOS = 1000;
export const countAnswers = (a: TestAnswers) => a.genres.length + a.artists.length + a.tracks.length;

export const emptyAnswers: TestAnswers = { genres: [], artists: [], tracks: [], mode: null, emerging: null, energy: null, languages: [], finished: false };

export function loadAnswers(): TestAnswers | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...emptyAnswers, ...(JSON.parse(raw) as Partial<TestAnswers>) } : null;
  } catch {
    return null;
  }
}

export function saveAnswers(a: TestAnswers) {
  try {
    localStorage.setItem(KEY, JSON.stringify(a));
  } catch {
    // modo privado o almacenamiento bloqueado: el test sigue funcionando, solo no se recuerda
  }
}

export function clearAnswers() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nada que borrar
  }
}

export function toImport(a: TestAnswers) {
  return {
    tastes: [
      ...a.genres.map((name) => ({ kind: "GENRE", name })),
      ...a.artists.map((name) => ({ kind: "ARTIST", name })),
      ...a.tracks.map((t) => ({ kind: "TRACK", name: t.name, artistName: t.artist })),
    ],
    preferences: a.mode && a.energy && a.emerging !== null ? { mode: a.mode, emerging: a.emerging, energy: a.energy } : undefined,
    languages: a.languages,
  };
}

// Sube a la cuenta un test terminado que estaba guardado en el navegador. Devuelve true si había uno.
export async function importPendingTest(): Promise<boolean> {
  const a = loadAnswers();
  if (!a?.finished) return false;
  try {
    await api("/me/import", { body: toImport(a) });
    clearAnswers();
    return true;
  } catch {
    return false; // se queda en el navegador y se reintenta la próxima vez
  }
}
