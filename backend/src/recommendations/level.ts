// Cuanto más sabe la web de ti, más recomendaciones y más secciones distintas.

export interface Level {
  level: number; // de 1 a 5
  points: number;
  // Puntos que faltan para el siguiente nivel (null en el último)
  missing: number | null;
  next: number | null;
  from: number; // puntos donde empieza este nivel
  limits: Limits;
}

export interface Limits {
  seeds: number;
  trackSeeds: number;
  genres: number;
  pool: number;
  artists: number; // por modo
  tracks: number;
  albums: number;
  sections: number; // secciones extra de "Más para ti"
}

const STEPS: { points: number; limits: Limits }[] = [
  { points: 0, limits: { seeds: 10, trackSeeds: 6, genres: 5, pool: 60, artists: 18, tracks: 20, albums: 12, sections: 2 } },
  { points: 12, limits: { seeds: 12, trackSeeds: 8, genres: 6, pool: 70, artists: 24, tracks: 30, albums: 16, sections: 4 } },
  { points: 30, limits: { seeds: 16, trackSeeds: 10, genres: 8, pool: 85, artists: 30, tracks: 40, albums: 20, sections: 6 } },
  { points: 60, limits: { seeds: 20, trackSeeds: 12, genres: 10, pool: 100, artists: 36, tracks: 50, albums: 24, sections: 9 } },
  { points: 110, limits: { seeds: 24, trackSeeds: 14, genres: 12, pool: 115, artists: 42, tracks: 60, albums: 30, sections: 12 } },
];

// Lo que más dice de ti vale más. Los no me gusta también ayudan a acertar.
export function points(d: { artists: number; tracks: number; genres: number; likes: number; dislikes: number }): number {
  return Math.round(d.artists * 2 + d.tracks * 2 + d.genres + d.likes + d.dislikes * 0.5);
}

export function levelFor(p: number): Level {
  let i = 0;
  while (i + 1 < STEPS.length && p >= STEPS[i + 1].points) i++;
  const next = STEPS[i + 1]?.points ?? null;
  return { level: i + 1, points: p, next, missing: next === null ? null : next - p, from: STEPS[i].points, limits: STEPS[i].limits };
}
