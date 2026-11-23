// Puntuación de candidatos (sin llamadas externas, para poder probarla).
// Cuatro criterios de 0 a 1, ponderados según el modo (tabla del documento del proyecto):
//   género · similitud musical (de momento, la similitud de Last.fm) · relacionados · descubrimiento

export type Mode = 'parecidos' | 'descubrimiento' | 'fuera';

export interface Candidate {
  name: string;
  listeners: number;
  tags: string[];
  // Artistas de tu perfil con los que Last.fm lo relaciona (match de 0 a 1)
  links: { seed: string; match: number }[];
  // Géneros de tu perfil (o vecinos, en "fuera") en cuyo top aparece
  genreHits: string[];
  neighborHits: string[];
  // De 0 a 1: cuánto se parece a algo que te ha dicho "no me gusta" (baja la puntuación)
  penalty?: number;
}

export interface Recommendation {
  name: string;
  listeners: number;
  tags: string[];
  score: number;
  reason: string;
  emerging: boolean;
}

export const WEIGHTS: Record<Mode, { genre: number; musical: number; related: number; discovery: number }> = {
  parecidos: { genre: 0.35, musical: 0.35, related: 0.25, discovery: 0.05 },
  descubrimiento: { genre: 0.3, musical: 0.3, related: 0.2, discovery: 0.2 },
  fuera: { genre: 0.1, musical: 0.2, related: 0.1, discovery: 0.6 },
};

export const EMERGING_LISTENERS = 150_000;

const clamp = (n: number) => Math.max(0, Math.min(1, n));

// Etiquetas de Last.fm que no son estilos (décadas, países, voces, "seen live"...)
const NOT_GENRE =
  /^(\d+s?|\d0'?s|seen live|favou?rites?|my favou?rites?|female vocalists?|male vocalists?|british|english|american|usa|uk|canadian|australian|irish|scottish|german|french|swedish|japanese|korean|spanish|italian|spain|español|españa|mexican|mexico|argentina|argentinian|brazil|brazilian|colombian|chilean|latin american|all|music|awesome|love|beautiful|albums? i own|favou?rite albums?|best albums?|cover art|nice cover art|great cover|vinyl|cd|owned|to buy|wishlist|check out)$/;
export const isGenreTag = (t: string) => !NOT_GENRE.test(t);

// 1 000 oyentes o menos → 1; 3 millones o más → 0 (escala logarítmica)
export function discoveryScore(listeners: number): number {
  const l = Math.log10(Math.max(listeners, 1000));
  return clamp(1 - (l - 3) / (Math.log10(3_000_000) - 3));
}

export function formatListeners(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.', ',')} M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)} mil`;
  return String(n);
}

function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;
}

export function rank(
  candidates: Candidate[],
  options: { mode: Mode; emerging: number; userGenres: Set<string>; profileTags: Set<string>; limit?: number },
): Recommendation[] {
  const { mode, userGenres, profileTags } = options;
  // La preferencia de emergentes (30, 60 o 90) multiplica el peso de "descubrimiento": ×1, ×1,5 o ×2
  const base = WEIGHTS[mode];
  const w = { ...base, discovery: base.discovery * (0.5 + options.emerging / 60) };
  const total = w.genre + w.musical + w.related + w.discovery;

  const scored = candidates
    .filter((c) => c.listeners > 0)
    .map((c) => {
      const top = c.tags.filter(isGenreTag).slice(0, 5);
      const shared = top.filter((t) => profileTags.has(t));
      const genreSim = Math.max(clamp(shared.length / 3), c.genreHits.length > 0 ? 0.8 : 0);
      const novelTags = top.filter((t) => !profileTags.has(t));
      // En "fuera de mi zona" cuenta al revés: más puntos cuanto más nuevo es el estilo
      const genre = mode === 'fuera' ? clamp(novelTags.length / 3 + (c.neighborHits.length ? 0.4 : 0)) : genreSim;
      const musical = Math.max(0, ...c.links.map((l) => l.match));
      const related = clamp(c.links.length / 3);
      const discovery = discoveryScore(c.listeners);
      const raw = (w.genre * genre + w.musical * musical + w.related * related + w.discovery * discovery) / total;
      // Muy parecido a algo que no te gusta: hasta un 60 % menos
      const score = raw * (1 - 0.6 * Math.min(1, c.penalty ?? 0));
      return { c, score, shared, novelTags, musical };
    })
    // Fuera de "fuera de mi zona", solo lo relacionado con tus artistas o tus géneros;
    // "parecidos" además exige una relación clara. Nada por debajo de 20 puntos.
    .filter((x) => mode === 'fuera' || x.c.links.length > 0 || x.c.genreHits.length > 0)
    .filter((x) => mode !== 'parecidos' || x.musical >= 0.15 || x.c.genreHits.length > 0)
    // "Fuera de mi zona" solo con artistas que tengan algún estilo que no está en tu perfil
    .filter((x) => mode !== 'fuera' || x.novelTags.length > 0 || x.c.neighborHits.length > 0)
    .filter((x) => x.score >= 0.2)
    .sort((a, b) => b.score - a.score);

  // Variedad: como mucho 4 recomendaciones por cada artista de tu perfil en la primera pasada;
  // si faltan, se completa con las siguientes mejores
  const limit = options.limit ?? 12;
  const perSeed = new Map<string, number>();
  const picked: typeof scored = [];
  const rest: typeof scored = [];
  for (const x of scored) {
    const seed = [...x.c.links].sort((a, b) => b.match - a.match)[0]?.seed ?? `género:${x.c.genreHits[0] ?? ''}`;
    const n = perSeed.get(seed) ?? 0;
    if (n < 4 && picked.length < limit) {
      picked.push(x);
      perSeed.set(seed, n + 1);
    } else rest.push(x);
  }
  const chosen = [...picked, ...rest.slice(0, Math.max(0, limit - picked.length))].sort((a, b) => b.score - a.score);

  return chosen.map(({ c, score, shared, novelTags }) => {
    const parts: string[] = [];
    const seeds = [...c.links].sort((a, b) => b.match - a.match).map((l) => l.seed);
    if (seeds.length) parts.push(`se parece a ${joinNames(seeds.slice(0, 2))}`);
    const genre = c.genreHits[0] ?? shared.find((t) => userGenres.has(t));
    if (mode === 'fuera' && (c.neighborHits[0] ?? novelTags[0])) {
      parts.push(`te acerca al ${c.neighborHits[0] ?? novelTags[0]}, un estilo que aún no está en tu perfil`);
    } else if (genre) {
      parts.push(`encaja con tu gusto por el ${genre}`);
    }
    const emerging = c.listeners < EMERGING_LISTENERS;
    if (emerging) parts.push(`es un artista emergente (${formatListeners(c.listeners)} oyentes)`);
    const text = parts.slice(0, 3).join(', ') || 'aparece cerca de tus gustos';
    return {
      name: c.name,
      listeners: c.listeners,
      tags: c.tags.filter(isGenreTag).slice(0, 3),
      score: Math.round(score * 100),
      reason: text.charAt(0).toUpperCase() + text.slice(1),
      emerging,
    };
  });
}

// ---- Canciones: "radio" de las canciones que te gustan ----

export interface TrackRecommendation {
  name: string;
  artist: string;
  score: number;
  reason: string;
  // Si tiene fragmento de 30 s para escuchar (lo rellena el servicio)
  playable?: boolean;
}

// "Tu Mira (Edit)", "Tu Mira - Edit" y "Tu Mira [Remastered]" cuentan como la misma canción
export const baseTitle = (name: string) =>
  name
    .replace(/\s*[([].*?[)\]]/g, '')
    .replace(/\s+-\s+.*$/, '')
    .trim()
    .toLowerCase();
export const trackKey = (artist: string, name: string) => `${artist.trim().toLowerCase()}::${baseTitle(name) || name.trim().toLowerCase()}`;

// Junta las canciones parecidas a cada canción semilla. Una canción parecida a varias de tus
// canciones sube; como mucho `perArtist` canciones del mismo artista para que haya variedad.
export function rankTracks(
  seeds: { name: string; artist: string }[],
  lists: { name: string; artist: string; match: number }[][],
  options: { known: Set<string>; limit?: number; perArtist?: number; minMatch?: number },
): TrackRecommendation[] {
  const byKey = new Map<string, { name: string; artist: string; best: number; count: number; from: number[] }>();
  lists.forEach((list, i) =>
    list.forEach((t) => {
      const key = trackKey(t.artist, t.name);
      // Fuera las que Last.fm considera apenas parecidas (salían con un 5 % de afinidad)
      if (options.known.has(key) || t.match < (options.minMatch ?? 0)) return;
      const cur = byKey.get(key) ?? { name: t.name, artist: t.artist, best: 0, count: 0, from: [] };
      cur.best = Math.max(cur.best, t.match);
      cur.count += 1;
      if (!cur.from.includes(i)) cur.from.push(i);
      byKey.set(key, cur);
    }),
  );
  const perArtist = options.perArtist ?? 2;
  const limit = options.limit ?? 20;
  const value = (t: { best: number; count: number }) => t.best + 0.15 * (t.count - 1);
  const sorted = [...byKey.values()].sort((a, b) => value(b) - value(a));

  // Reparto: cada canción semilla aporta por turnos su mejor parecida (como mezclar varias radios)
  const queues = seeds.map((_, i) => sorted.filter((t) => t.from[0] === i));
  const ordered: typeof sorted = [];
  for (let round = 0; ordered.length < sorted.length; round++) {
    let added = false;
    for (const q of queues) {
      if (q[round]) {
        ordered.push(q[round]);
        added = true;
      }
    }
    if (!added) break;
  }

  const used = new Map<string, number>();
  const out: TrackRecommendation[] = [];
  for (const t of ordered) {
    if (out.length >= limit) break;
    const a = t.artist.toLowerCase();
    if ((used.get(a) ?? 0) >= perArtist) continue;
    used.set(a, (used.get(a) ?? 0) + 1);
    const names = t.from.slice(0, 2).map((i) => `«${seeds[i].name}»`);
    const reason =
      t.from.length === 1 ? `Parecida a «${seeds[t.from[0]].name}» de ${seeds[t.from[0]].artist}` : `Parecida a ${names.join(' y ')}`;
    // Last.fm da parecidos bajos (0,1 a 0,3 ya es muy parecido): la raíz cuadrada los pone en una escala legible
    out.push({ name: t.name, artist: t.artist, score: Math.round(Math.sqrt(Math.min(1, value(t))) * 100), reason });
  }
  return out.sort((a, b) => b.score - a.score);
}

// "Se parece a Slowdive, encaja con..." → "se parece a Slowdive"
export function firstClause(reason: string): string {
  const first = reason.split(', ')[0] ?? reason;
  return first.charAt(0).toLowerCase() + first.slice(1);
}
