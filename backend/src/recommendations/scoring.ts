// Puntuación de candidatos (sin llamadas externas, para poder probarla).
// Cuatro criterios de 0 a 1, ponderados según el modo (tabla del documento del proyecto):
//   género · similitud musical (perfil de sonido y similitud de Last.fm) · relacionados · descubrimiento
// Los pesos están en config/recomendaciones.json (ver config.ts).

import { GENRE_ALIASES, GENRE_TAGS } from '../genres/genre-tags.js';
import { CONFIDENT_TRACKS, describeSound, energyFit, soundSimilarity, type EnergyPreference, type SoundProfile } from '../sound/profile.js';
import { DEFAULT_CONFIG, type RecommendationConfig } from './config.js';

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
  // Perfil de sonido (null o ausente = no hay datos)
  sound?: SoundProfile | null;
  // Ya se le ha recomendado otro día
  shown?: boolean;
  // Encontrado por cantar en un idioma elegido, o por parecerse a otro recomendado en ese idioma
  languageHit?: boolean;
  via?: string;
}

export interface Recommendation {
  name: string;
  listeners: number;
  tags: string[];
  score: number;
  reason: string;
  emerging: boolean;
  // Cuánto puntúa en cada criterio (para aprender de las opiniones; no se envía a la web)
  criteria?: { genre: number; musical: number | null; related: number; discovery: number };
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));

// Etiquetas de Last.fm que no son estilos (décadas, países, voces, "seen live"...)
const NOT_GENRE =
  /^(\d+s?|\d0'?s|seen live|favou?rites?|my favou?rites?|female vocalists?|male vocalists?|british|english|american|usa|uk|canadian|australian|irish|scottish|german|french|swedish|japanese|korean|spanish|italian|spain|español|españa|mexican|mexico|argentina|argentinian|brazil|brazilian|colombian|chilean|latin american|all|music|awesome|love|beautiful|albums? i own|favou?rite albums?|best albums?|cover art|nice cover art|great cover|vinyl|cd|owned|to buy|wishlist|check out)$/;
// Países, ciudades, sellos, instrumentos y otras etiquetas que tampoco son estilos
const NOT_GENRE_WORDS = new Set(
  `colombia|peru|peruvian|chile|venezuela|venezuelan|uruguay|ecuador|bolivia|paraguay|cuba|cuban|puerto rico|puerto rican|dominican|dominican republic|panama|guatemala|costa rica
  |france|germany|sweden|norway|norwegian|finland|finnish|denmark|danish|iceland|icelandic|netherlands|dutch|belgium|belgian|italy|portugal|portuguese|greece|greek|turkey|turkish|russia|russian|ukraine|ukrainian|poland|polish|czech|hungary|hungarian|romania|romanian|austria|austrian|switzerland|swiss|ireland|scotland|wales|welsh|england|united kingdom|united states|america|canada|australia|new zealand|japan|korea|china|chinese|taiwan|thai|indonesia|indonesian|india|indian|israel|africa|african|nigeria|nigerian|europe|european|scandinavian|latin america
  |london|manchester|bristol|glasgow|new york|new york city|nyc|brooklyn|los angeles|california|san francisco|bay area|seattle|portland|chicago|detroit|atlanta|texas|austin|houston|memphis|nashville|boston|philadelphia|vancouver|toronto|montreal|quebec|berlin|paris|madrid|barcelona|sevilla|andalucia|galicia|euskadi|valencia|catalonia|catalan|melbourne|sydney|tokyo|medellin|buenos aires
  |4ad|creation records|sub pop|matador|warp|ninja tune|captured tracks|domino|rough trade|epitaph|fueled by ramen|under 2000 listeners|underrated|legend|legends|genius|epic|sexy|cool|amazing|good|best|fun|sad|happy|chill vibes|male|female|male vocalist|female vocalist|female fronted|female fronted metal|vocal|vocals|singer|singers|guitar|guitarist|piano|bass|drums|guitar virtuoso|instrumental|live|covers|cover|remix|supergroup|duo|trio|band|bands|lgbt|lgbtq|queer|gay|black|death|suicide|drugs|summer|oldies|classic|modern|new|old|other|unknown|spotify|youtube|tiktok|itunes|bandcamp|soundcloud
  |galiza|galego|galician|catala|catalans|catalunya|basque|euskara|euskera|euskal herria|euskal musika|nederlandstalig|nederlands|the netherlands|deutsch|polskie|arabic|egypt|egyptian|lebanon|lebanese|brasil|brazilian music|musica brasileira|italia|italiano|italiana|musica italiana|francais|francophone|quebecois|latinoamerica|composer|my top songs|final fantasy|touhou|bts|x factor|swag|goat|political|comedy|trumpet|urban|underground|west coast|disney|eurovision|girl group|girl groups`
    .split('|')
    .map((t) => t.trim()),
);
export const isGenreTag = (t: string) => !NOT_GENRE.test(t) && !NOT_GENRE_WORDS.has(t) && t.length > 1;

// La misma etiqueta se escribe de varias formas ("dreampop", "dream-pop", "hip hop", "r&b")
const squash = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9&]/g, '');
const ALIASES = new Map(
  Object.entries({ 'r&b': 'rnb', dnb: 'drum and bass', 'drum&bass': 'drum and bass', drumnbass: 'drum and bass', regueton: 'reggaeton', electronica: 'electronic', ...GENRE_ALIASES }).map(([k, v]) => [squash(k), v]),
);
const CANON = new Map(GENRE_TAGS.map((t) => [squash(t), t]));
const GENRE_SET = new Set(GENRE_TAGS);
export function canonicalTag(tag: string): string {
  const t = tag.trim().toLowerCase();
  return CANON.get(squash(t)) ?? ALIASES.get(squash(t)) ?? t;
}

// Los géneros de un artista que se enseñan: los mismos que se pueden elegir en el test. Si no tiene ninguno de la
// lista (estilos muy raros), los suyos tal cual.
export const isListedGenre = (t: string) => GENRE_SET.has(t);
export function listedGenres(tags: string[]): string[] {
  const all = [...new Set(tags.map(canonicalTag))].filter(isGenreTag);
  const listed = all.filter(isListedGenre);
  return listed.length ? listed : all;
}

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

// Parecido de sonido con tus artistas: la media de los dos que más se le parecen (la media de todos no
// diría nada si escuchas estilos muy distintos). null si no hay datos para comparar.
// Un artista con me gusta puede ser a la vez semilla y candidato: no se compara consigo mismo.
export function soundMatch(name: string, sound: SoundProfile | null | undefined, seeds: { name: string; sound: SoundProfile }[]) {
  const others = seeds.filter((s) => s.name.toLowerCase() !== name.toLowerCase());
  if (!sound || others.length === 0) return null;
  const sims = others.map((s) => ({ ...s, sim: soundSimilarity(sound, s.sound) })).sort((a, b) => b.sim - a.sim);
  const top = sims.slice(0, 2);
  return { value: top.reduce((s, x) => s + x.sim, 0) / top.length, closest: sims[0] };
}

// Parecido musical = perfil de sonido + similitud de Last.fm; si falta uno de los dos, solo el otro.
// null = no hay ningún dato: el criterio no cuenta (no se penaliza a los artistas muy pequeños).
export function musicalScore(sound: number | null, lastfm: number | null, soundShare: number, confident = true): number | null {
  if (sound === null) return lastfm;
  if (lastfm === null) return sound;
  const share = confident ? soundShare : soundShare / 2;
  return share * sound + (1 - share) * lastfm;
}

export interface RankOptions {
  mode: Mode;
  emerging: number;
  userGenres: Set<string>;
  profileTags: Set<string>;
  limit?: number;
  energy?: EnergyPreference;
  // Perfiles de sonido de tus artistas
  seedSounds?: { name: string; sound: SoundProfile }[];
  config?: RecommendationConfig;
  // Etiquetas que comparten varios candidatos: solo esas cuentan como estilo nuevo
  commonTags?: Set<string>;
}

export function rank(candidates: Candidate[], options: RankOptions): Recommendation[] {
  const { mode, userGenres, profileTags } = options;
  const config = options.config ?? DEFAULT_CONFIG;
  const energy = options.energy ?? 'mezcla';
  const seedSounds = options.seedSounds ?? [];
  // La preferencia de emergentes (30, 60 o 90) multiplica el peso de "descubrimiento": ×1, ×1,5 o ×2
  const base = config.modos[mode];
  const w = { genre: base.genero, musical: base.musical, related: base.relacionados, discovery: base.descubrimiento * (0.5 + options.emerging / 60) };

  const scored = candidates
    .filter((c) => c.listeners > 0)
    .map((c) => {
      const top = c.tags.filter(isGenreTag).slice(0, 5);
      const shared = top.filter((t) => profileTags.has(t));
      const genreSim = Math.max(clamp(shared.length / 3), c.genreHits.length > 0 ? 0.8 : 0);
      const novelTags = top.filter((t) => !profileTags.has(t) && (!options.commonTags || options.commonTags.has(t)));
      // En "fuera de mi zona" cuenta al revés: más puntos cuanto más nuevo es el estilo
      const genre = mode === 'fuera' ? clamp(novelTags.length / 3 + (c.neighborHits.length ? 0.4 : 0)) : genreSim;
      const linked = Math.max(0, ...c.links.map((l) => l.match));
      const sound = soundMatch(c.name, c.sound, seedSounds);
      const musical = musicalScore(sound?.value ?? null, c.links.length ? linked : null, config.parteSonido, (c.sound?.tracks ?? 0) >= CONFIDENT_TRACKS);
      const related = clamp(c.links.length / 3);
      // Descubrimiento: pocos oyentes y, en parte, no haberse recomendado ya otro día
      const discovery = (1 - config.parteNovedad) * discoveryScore(c.listeners) + config.parteNovedad * (c.shown ? 0 : 1);
      const musicalWeight = musical === null ? 0 : w.musical;
      const total = w.genre + musicalWeight + w.related + w.discovery || 1;
      const raw = (w.genre * genre + musicalWeight * (musical ?? 0) + w.related * related + w.discovery * discovery) / total;
      // La energía elegida en el test sube o baja; lo muy parecido a algo que no te gusta baja
      const fit = energyFit(energy, c.sound, top);
      const score = clamp(raw * (1 + config.efectoEnergia * (2 * fit - 1))) * (1 - config.castigoNoMeGusta * Math.min(1, c.penalty ?? 0));
      return { c, score, shared, novelTags, musical: linked, sound, fit, criteria: { genre, musical, related, discovery } };
    })
    // Fuera de "fuera de mi zona", solo lo relacionado con tus artistas o tus géneros;
    // "parecidos" además exige una relación clara. Nada por debajo de 20 puntos.
    .filter((x) => mode === 'fuera' || x.c.links.length > 0 || x.c.genreHits.length > 0 || x.c.via || (x.c.languageHit && x.shared.length > 0))
    .filter((x) => mode !== 'parecidos' || x.musical >= 0.15 || x.c.genreHits.length > 0 || x.c.via || (x.c.languageHit && x.shared.length > 1))
    // "Fuera de mi zona" solo con artistas que tengan algún estilo que no está en tu perfil
    .filter((x) => mode !== 'fuera' || x.novelTags.length > 0 || x.c.neighborHits.length > 0)
    .filter((x) => x.score >= 0.2)
    .sort((a, b) => b.score - a.score);

  // Variedad: cada artista de tu perfil tiene su parte de la lista (4 como mínimo) en la primera pasada;
  // si faltan, se completa con las siguientes mejores
  const limit = options.limit ?? 12;
  const seedOf = (c: Candidate) => [...c.links].sort((a, b) => b.match - a.match)[0]?.seed ?? c.via ?? `género:${c.genreHits[0] ?? ''}`;
  const share = Math.max(4, Math.ceil(limit / Math.max(1, new Set(scored.map((x) => seedOf(x.c))).size)));
  const perSeed = new Map<string, number>();
  const picked: typeof scored = [];
  const rest: typeof scored = [];
  for (const x of scored) {
    const seed = seedOf(x.c);
    const n = perSeed.get(seed) ?? 0;
    if (n < share && picked.length < limit) {
      picked.push(x);
      perSeed.set(seed, n + 1);
    } else rest.push(x);
  }
  const chosen = [...picked, ...rest.slice(0, Math.max(0, limit - picked.length))].sort((a, b) => b.score - a.score);

  return chosen.map(({ c, score, shared, novelTags, sound, fit, criteria }) => {
    const parts: string[] = [];
    const seeds = [...c.links].sort((a, b) => b.match - a.match).map((l) => l.seed);
    if (seeds.length) parts.push(`se parece a ${joinNames(seeds.slice(0, 2))}`);
    else if (c.via) parts.push(`se parece a ${c.via}`);
    const genre = c.genreHits[0] ?? shared.find((t) => userGenres.has(t));
    if (mode === 'fuera' && (c.neighborHits[0] ?? novelTags[0])) {
      parts.push(`te acerca al ${c.neighborHits[0] ?? novelTags[0]}, un estilo que aún no está en tu perfil`);
    } else if (genre) {
      parts.push(`encaja con tu gusto por el ${genre}`);
    } else if (parts.length === 0 && shared[0]) {
      parts.push(`hace ${shared[0]}, como parte de lo que escuchas`);
    }
    // Sonido: la energía que pediste en el test o, si no, el mismo carácter que uno de tus artistas
    if (energy !== 'mezcla' && c.sound && fit >= 0.65) {
      parts.push(energy === 'calma' ? 'tiene el sonido tranquilo que buscas' : 'tiene la energía que buscas');
    } else if (c.sound && sound && sound.closest.sim >= 0.75) {
      // Con una sola palabra ("enérgico") la comparación no dice nada
      const words = describeSound(c.sound);
      if (words?.includes(' ') && words === describeSound(sound.closest.sound)) parts.push(`su sonido es ${words}, como el de ${sound.closest.name}`);
    }
    const emerging = c.listeners < config.oyentesEmergente;
    if (emerging) parts.push(`es un artista emergente (${formatListeners(c.listeners)} oyentes)`);
    const text = parts.join(', ') || 'aparece cerca de tus gustos';
    return {
      name: c.name,
      listeners: c.listeners,
      tags: c.tags.filter(isGenreTag).slice(0, 3),
      score: Math.round(score * 100),
      reason: text.charAt(0).toUpperCase() + text.slice(1),
      emerging,
      criteria,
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
