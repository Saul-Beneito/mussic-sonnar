import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PreviewsService } from '../images/previews.service.js';
import { MusicService } from '../music/music.service.js';
import { describeSound, mergeProfiles, type EnergyPreference, type SoundProfile } from '../sound/profile.js';
import { SoundService, soundKey } from '../sound/sound.service.js';
import { applyLearning } from '../insights/learning.js';
import { InsightsService } from '../insights/insights.service.js';
import { LanguageService, LANGUAGE_TAGS, type LanguageFilter } from '../language/language.service.js';
import type { Language } from '../language/detect.js';
import { energyFit } from '../sound/profile.js';
import { loadConfig } from './config.js';
import { levelFor, points, type Level } from './level.js';
import { arrange, balance, type MoreSection } from './more.js';
import { Job } from './progress.js';
import { interleave, pickSeeds } from './seeds.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { canonicalTag, firstClause, isGenreTag, isListedGenre, rank, rankTracks, trackKey, type Candidate, type RankOptions, type TrackRecommendation, type Mode, type Recommendation } from './scoring.js';

// Recomendaciones a partir de los gustos y favoritos del usuario (Fase 3):
// 1. Semillas: tus artistas (de gustos, canciones y favoritos) y tus géneros.
// 2. Candidatos: artistas similares de cada semilla y los más escuchados de cada género.
//    Para "fuera de mi zona", también los de géneros vecinos que no están en tu perfil.
// 3. Se piden oyentes, etiquetas y perfil de sonido de los mejores candidatos y se puntúan en los tres modos.

export interface RecommendationsResult {
  empty: boolean;
  profile: { artists: number; tracks: number; genres: number; likes: number };
  defaultMode: Mode;
  modes: Record<Mode, Recommendation[]>;
  tracks: TrackRecommendation[];
  albums: { name: string; artist: string; image: string | null; reason: string }[];
  // Géneros cercanos a tus gustos que aún no están en tu perfil, y por qué
  newGenres: { tag: string; reason: string }[];
  // Cuánto sabe la web de ti: con más datos, más recomendaciones
  level: Omit<Level, 'limits'>;
  // Idiomas elegidos (vacío = todos) y artistas cuyo idioma aún se está averiguando
  languages: Language[];
  languagesPending: number;
}

// Lo que hace falta para las secciones extra
interface Context {
  seeds: string[];
  trackSeeds: { name: string; artist: string }[];
  genres: string[];
  all: Candidate[];
  rankOptions: Omit<RankOptions, 'mode'>;
  level: Level;
  filter: LanguageFilter | null;
  knownTracks: Set<string>;
  savedAlbums: Set<string>;
  disliked: { artists: Set<string>; tracks: Set<string>; albums: Set<string> };
  result: RecommendationsResult;
}

export interface MoreResult {
  sections: MoreSection[];
  level: Omit<Level, 'limits'>;
}
// Las secciones extra que ya están listas. Solo se añaden al final: lo enseñado no se mueve.
export interface MoreProgress extends MoreResult {
  job: string;
  version: number;
  done: boolean;
}
interface MoreJob {
  id: string;
  kind: MoreSection['kind'];
  run: () => Promise<MoreSection | null>;
}

// Lo que hay calculado hasta ahora, para ir enseñándolo
export type Stage = 'artistas' | 'canciones' | 'listo';
type Draft = RecommendationsResult & { stage: Stage };
export interface Progress {
  // Cambia si cambian los gustos: lo anterior ya no vale
  job: string;
  version: number;
  done: boolean;
  stage: Stage;
  result: RecommendationsResult;
}
type Prepared =
  | { empty: RecommendationsResult }
  | { empty: null; key: string; start: RecommendationsResult; hit: Context | null; compute: (publish: (patch: Partial<Draft>) => void) => Promise<Context> };

export interface UserSound {
  profile: SoundProfile | null;
  description: string | null;
  // Con cuántos de tus artistas se ha calculado y cuántos tienes
  artists: number;
  total: number;
  pending: number;
  extremes: { calm: string; intense: string } | null;
}

// Averiguar idiomas la primera vez tarda; lo que no llegue a tiempo se queda calculándose
const LANGUAGE_WAIT_MS = 15_000;
const LANGUAGE_STEP_MS = 3_000;
const LANGUAGE_POOL = 90;
const LANGUAGE_BATCH = 24;
const CACHE_MS = 30 * 60 * 1000;
// Si faltan perfiles de sonido por calcular, el resultado se guarda menos tiempo
const PARTIAL_CACHE_MS = 3 * 60 * 1000;
// Con MusicBrainz fallando, los géneros vienen de Wikidata o Deezer: valen, pero se vuelve a mirar antes
const DEGRADED_CACHE_MS = 15 * 60 * 1000;
const WAITING_CACHE_MS = 30 * 1000; // faltan idiomas: suelen llegar en segundos
const SOUND_WAIT_MS = 10_000;
const SOUND_STEP_MS = 2_500;
// Primeros artistas que se enseñan mientras se calcula el resto
const FIRST_CANDIDATES = 14;
const FIRST_ARTISTS = 6;
const PROGRESS_WAIT_MS = 8_000;
const PLAYABLE_BATCH = 12;
const ALBUM_BATCH = 6;
// Lo máximo que se espera por una sección extra: si no llega, se sigue con las demás
const SECTION_WAIT_MS = 12_000;
const SECTION_LANGUAGE_MS = 5_000;
const SECTIONS_AT_ONCE = 4;
const DAY_MS = 24 * 60 * 60 * 1000;

const lower = (s: string) => s.trim().toLowerCase();

// Ejecuta como mucho `limit` llamadas a la vez (Last.fm limita la frecuencia)
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = Array.from({ length: items.length });
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}

// Lo que devuelva `work`, o null si tarda más de `ms` (sigue por su cuenta, y lo que consiga queda en la caché)
async function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), ms)));
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

@Injectable()
export class RecommendationsService {
  private readonly logger = new Logger('Recomendaciones');
  private readonly cache = new Map<string, { expires: number; value: Context }>();
  private readonly jobs = new Map<string, Job<Draft, Context>>();
  private readonly moreCache = new Map<string, { expires: number; value: MoreSection[] }>();
  private readonly moreJobs = new Map<string, Job<{ sections: MoreSection[] }, MoreSection[]>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly music: MusicService,
    private readonly previews: PreviewsService,
    private readonly sounds: SoundService,
    private readonly insights: InsightsService,
    private readonly languages: LanguageService,
  ) {}

  // Tu perfil de sonido: la media de tus artistas (de gustos, canciones y favoritos)
  async userSound(userId: string): Promise<UserSound> {
    const [tastes, favorites] = await Promise.all([
      this.prisma.taste.findMany({ where: { userId, kind: { not: 'GENRE' } }, orderBy: { createdAt: 'desc' } }),
      this.prisma.favorite.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    ]);
    const names = new Map<string, string>();
    for (const t of [...tastes, ...favorites]) {
      const n = t.kind === 'ARTIST' ? t.name : t.artistName;
      if (n && !names.has(soundKey(n))) names.set(soundKey(n), n);
    }
    const list = [...names.values()].slice(0, 40);
    const { profiles, pending } = await this.sounds.profiles(list, 8000);
    const known = [...profiles.entries()].map(([k, p]) => ({ name: names.get(k)!, p })).sort((a, b) => a.p.energy - b.p.energy);
    const profile = mergeProfiles(known.map((x) => x.p));
    return {
      profile,
      description: profile && describeSound(profile),
      artists: known.length,
      total: list.length,
      pending,
      extremes: known.length >= 2 ? { calm: known[0].name, intense: known[known.length - 1].name } : null,
    };
  }

  async forUser(userId: string): Promise<RecommendationsResult> {
    const r = await this.build(userId);
    return 'result' in r ? r.result : r;
  }

  // Lo que ya se sabe, sin esperar a tenerlo todo. Con `since`, espera un poco a que haya algo más nuevo.
  async progress(userId: string, job: string | undefined, since: number): Promise<Progress> {
    const p = await this.prepare(userId);
    if (p.empty) return { job: 'vacio', version: 0, done: true, stage: 'listo', result: p.empty };
    const id = p.key.slice(0, 16);
    if (p.hit) return { job: id, version: 0, done: true, stage: 'listo', result: p.hit.result };
    const running = this.job(p);
    // Si preguntan por otro cálculo (han cambiado los gustos), se contesta ya
    await running.next(since, job === id ? PROGRESS_WAIT_MS : 0);
    if (running.done) return { job: id, version: running.version, done: true, stage: 'listo', result: (await running.promise).result };
    const { stage, ...result } = running.partial;
    return { job: id, version: running.version, done: false, stage, result };
  }

  // Empieza a calcular sin esperar (al guardar el test), para que al llegar a Descubrir ya haya algo
  async warm(userId: string): Promise<void> {
    try {
      const p = await this.prepare(userId);
      if (!p.empty && !p.hit) this.job(p);
    } catch (err) {
      this.logger.warn(`No se ha podido empezar antes: ${(err as Error).message}`);
    }
  }

  // Todo lo calculado, o solo el resultado vacío si aún no hay gustos
  private async build(userId: string): Promise<Context | RecommendationsResult> {
    const p = await this.prepare(userId);
    if (p.empty) return p.empty;
    return p.hit ?? this.job(p).promise;
  }

  // Un solo cálculo por perfil, aunque lo pidan varias páginas a la vez
  private job(p: Exclude<Prepared, { empty: RecommendationsResult }>): Job<Draft, Context> {
    const running = this.jobs.get(p.key);
    if (running) return running;
    const job = new Job<Draft, Context>(p.key.slice(0, 16), { ...p.start, stage: 'artistas' }, (j) =>
      p.compute((patch) => j.publish({ ...j.partial, ...patch })).finally(() => this.jobs.delete(p.key)),
    );
    this.jobs.set(p.key, job);
    return job;
  }

  private async prepare(userId: string): Promise<Prepared> {
    const [user, tastes, allFavorites, dislikes] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { preferences: true, learnFromLikes: true, languages: true } }),
      this.prisma.taste.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.favorite.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.dislike.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    ]);
    // Si lo apaga en Ajustes, sus favoritos no cambian las recomendaciones (lo que no le gusta sí)
    const favorites = user.learnFromLikes ? allFavorites : [];
    // "No me gusta": nunca se recomienda y lo muy parecido baja
    const dislikedArtists = new Set(dislikes.filter((d) => d.kind === 'ARTIST').map((d) => lower(d.name)));
    const dislikedTracks = new Set(dislikes.filter((d) => d.kind === 'TRACK' && d.artistName).map((d) => trackKey(d.artistName!, d.name)));
    const dislikedAlbums = new Set(dislikes.filter((d) => d.kind === 'ALBUM' && d.artistName).map((d) => trackKey(d.artistName!, d.name)));
    const prefs = (user.preferences ?? {}) as { mode?: Mode; emerging?: number; energy?: EnergyPreference };
    const defaultMode: Mode = prefs.mode ?? 'descubrimiento';
    const emerging = prefs.emerging ?? 30;
    const energy = prefs.energy ?? 'mezcla';
    const learned = user.learnFromLikes ? await this.insights.learning(userId) : null;
    const config = learned ? applyLearning(loadConfig(), learned) : loadConfig();

    const selected = user.languages as Language[];
    const count = (k: string) => tastes.filter((t) => t.kind === k).length;
    const level = levelFor(points({ artists: count('ARTIST'), tracks: count('TRACK'), genres: count('GENRE'), likes: favorites.length, dislikes: dislikes.length }));
    const { limits } = level;
    const publicLevel = { level: level.level, points: level.points, missing: level.missing, next: level.next, from: level.from };

    // Semillas: la base son tus gustos (test y Mi Música). Los me gusta solo suman un poco:
    // al principio, 3 artistas y 2 canciones (más cuando ya hay muchos datos), para que un solo corazón no cambie todas las recomendaciones.
    const tasteSeeds = [
      ...tastes.filter((t) => t.kind === 'ARTIST').map((t) => ({ name: t.name, source: t.source })),
      ...tastes.filter((t) => t.kind === 'TRACK').map((t) => ({ name: t.artistName ?? '', source: t.source })),
    ];
    const likedArtists = [
      ...favorites.filter((f) => f.kind === 'ARTIST').map((f) => f.name),
      ...favorites.filter((f) => f.kind !== 'ARTIST').map((f) => f.artistName),
    ].filter((n): n is string => !!n);
    const seeds = pickSeeds(tasteSeeds, likedArtists, limits.seeds, 2 + level.level);

    // Canciones semilla: las del test primero; de las que tienen corazón, como mucho 2
    const trackSeeds: { name: string; artist: string }[] = [];
    for (const t of [...interleave(tastes.filter((x) => x.kind === 'TRACK')), ...favorites.filter((f) => f.kind === 'TRACK').slice(0, 1 + level.level)]) {
      if (t.artistName && !trackSeeds.some((x) => trackKey(x.artist, x.name) === trackKey(t.artistName!, t.name))) {
        trackSeeds.push({ name: t.name, artist: t.artistName });
      }
    }
    trackSeeds.splice(limits.trackSeeds);
    // No se recomiendan las canciones de tus gustos. Las que tienen me gusta sí pueden seguir saliendo
    // (con el corazón lleno), para que no desaparezcan al darles me gusta.
    const knownTracks = new Set(tastes.filter((t) => t.kind === 'TRACK' && t.artistName).map((t) => trackKey(t.artistName!, t.name)));
    dislikedTracks.forEach((k) => knownTracks.add(k));
    const genres = tastes.filter((t) => t.kind === 'GENRE').map((t) => lower(t.name)).slice(0, limits.genres);

    const profile = {
      artists: tastes.filter((t) => t.kind === 'ARTIST').length,
      tracks: tastes.filter((t) => t.kind === 'TRACK').length,
      genres: genres.length,
      likes: favorites.length,
    };
    const emptyModes = { parecidos: [], descubrimiento: [], fuera: [] };
    if (seeds.length === 0 && genres.length === 0) {
      return { empty: { empty: true, profile, defaultMode, modes: emptyModes, tracks: [], albums: [], newGenres: [], level: publicLevel, languages: selected, languagesPending: 0 } };
    }

    const cacheKey = createHash('sha256')
      .update(JSON.stringify([userId, seeds, trackSeeds, genres, emerging, energy, config, defaultMode, favorites.length, dislikes.map((d) => d.id), selected, level.level]))
      .digest('hex');
    const start: RecommendationsResult = { empty: false, profile, defaultMode, modes: emptyModes, tracks: [], albums: [], newGenres: [], level: publicLevel, languages: selected, languagesPending: 0 };
    const compute = async (publish: (patch: Partial<Draft>) => void): Promise<Context> => {
      // No se recomiendan los artistas de tus gustos. Los que tienen me gusta sí pueden seguir saliendo.
      const tasteArtists = new Set(
        tastes.filter((t) => t.kind !== 'GENRE').map((t) => lower(t.kind === 'ARTIST' ? t.name : (t.artistName ?? ''))).filter(Boolean),
      );
      const known = new Set([...tasteArtists, ...dislikedArtists]);

      // 1. Fichas de las semillas (nombre corregido y etiquetas)
      const briefs = await mapLimit(seeds, 30, async (seed) => ({ seed, brief: await this.music.artistBrief(seed).catch(() => null) }));
      const seedBriefs = briefs.flatMap((b) => (b.brief ? [b.brief] : []));
      // Nombre corregido por Last.fm de los artistas de tus gustos
      briefs.forEach((b) => {
        if (b.brief && tasteArtists.has(lower(b.seed))) known.add(lower(b.brief.name));
      });
      const userGenres = new Set(genres);
      const profileTags = new Set([...genres, ...seedBriefs.flatMap((b) => b.tags.map(canonicalTag).slice(0, 4))]);

      // 2. Candidatos
      const pool = new Map<string, Candidate>();
      const get = (name: string) => {
        const k = lower(name);
        if (known.has(k)) return null;
        let c = pool.get(k);
        if (!c) {
          c = { name, listeners: 0, tags: [], links: [], genreHits: [], neighborHits: [] };
          pool.set(k, c);
        }
        return c;
      };

      // Un mismo artista de tu perfil cuenta una vez por candidato (con el parecido más alto)
      const link = (name: string, seed: string, match: number) => {
        const c = get(name);
        if (!c) return;
        const l = c.links.find((x) => lower(x.seed) === lower(seed));
        if (l) l.match = Math.max(l.match, match);
        else c.links.push({ seed, match });
      };
      const [similars, genreTops, trackLists] = await Promise.all([
        mapLimit(seedBriefs, 6, (b) => this.music.similarArtists(b.name, 40).catch(() => [])),
        mapLimit(genres, 5, (g) => this.music.tagTopArtists(g, 40).catch(() => [])),
        mapLimit(trackSeeds, 6, (t) => this.music.similarTracks(t.artist, t.name, 50).catch(() => [])),
      ]);
      similars.forEach((list, i) => list.forEach((s) => link(s.name, seedBriefs[i].name, s.match)));
      // Los artistas de canciones parecidas a las que te gustan también son candidatos
      trackLists.forEach((list, i) => list.forEach((t) => link(t.artist, trackSeeds[i].artist, t.match * 0.8)));
      genreTops.forEach((list, i) => list.forEach((name) => get(name)?.genreHits.push(genres[i])));

      // Lo parecido a los artistas que no te gustan baja (Last.fm: artistas similares a cada uno), y lo ya recomendado
      // otro día puntúa un poco menos en "descubrimiento" (lo que te gusta no cuenta como visto)
      const near = new Map<string, number>();
      const seenKeys = new Set<string>();
      const prepareRanking = async () => {
        const disliked = dislikes.filter((d) => d.kind === 'ARTIST').slice(0, 5);
        const lists = await mapLimit(disliked, 5, (d) => this.music.similarArtists(d.name, 30).catch(() => []));
        lists.flat().forEach((s) => near.set(lower(s.name), Math.max(near.get(lower(s.name)) ?? 0, s.match)));
        const likedKeys = new Set(allFavorites.filter((f) => f.kind === 'ARTIST').map((f) => soundKey(f.name)));
        const seen = await this.prisma.shownRecommendation.findMany({ where: { userId, firstShownAt: { lt: new Date(Date.now() - DAY_MS) } }, select: { artistKey: true } });
        seen.map((s) => s.artistKey).filter((k) => !likedKeys.has(k)).forEach((k) => seenKeys.add(k));
      };
      const ranking = (list: Candidate[], sounds: Map<string, SoundProfile>, limit: number) => {
        const seedSounds = seedBriefs.flatMap((b) => {
          const sound = sounds.get(soundKey(b.name));
          return sound ? [{ name: b.name, sound }] : [];
        });
        list.forEach((c) => {
          c.sound = sounds.get(soundKey(c.name)) ?? null;
          c.shown = seenKeys.has(soundKey(c.name));
          const m = near.get(lower(c.name)) ?? 0;
          if (m >= 0.25) c.penalty = m;
        });
        const tagCounts = new Map<string, number>();
        list.flatMap((c) => c.tags.slice(0, 5)).forEach((t) => tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1));
        const commonTags = new Set([...tagCounts].filter(([, n]) => n >= 2).map(([t]) => t));
        const opts = { emerging, energy, seedSounds, config, userGenres, profileTags, commonTags, limit };
        const modes = {
          parecidos: rank(list, { ...opts, mode: 'parecidos' }),
          descubrimiento: rank(list, { ...opts, mode: 'descubrimiento' }),
          fuera: rank(list.filter((c) => c.links.length > 0 || c.neighborHits.length > 0 || c.languageHit), { ...opts, mode: 'fuera' }),
        };
        return { modes, opts };
      };
      const toPublic = (modes: Record<Mode, Recommendation[]>) =>
        Object.fromEntries(Object.entries(modes).map(([m, list]) => [m, list.map((r) => ({ ...r, criteria: undefined }))])) as Record<Mode, Recommendation[]>;
      // Enseña lo mejor hasta ahora, con los perfiles de sonido que ya haya
      const preview = async (list: Candidate[], limit: number) => {
        const { profiles } = await this.sounds.profiles([...seedBriefs, ...list].map((x) => x.name), 0);
        const { modes } = ranking(list, profiles, limit);
        if (list.length > 0) publish({ modes: toPublic(modes) });
        return modes;
      };

      // 3. Fichas de los mejores candidatos. La mitad del cupo se reparte a partes iguales entre tus artistas y
      // géneros: Last.fm da parecidos más altos a unos que a otros y, si no, uno solo llenaría la lista.
      const pre = (c: Candidate) => Math.max(0, ...c.links.map((l) => l.match)) + 0.25 * c.links.length + (c.genreHits.length ? 0.5 : 0);
      const sorted = [...pool.values()].sort((a, b) => pre(b) - pre(a));
      const origins = [...seedBriefs.map((b) => (c: Candidate) => c.links.some((l) => l.seed === b.name)), ...genres.map((g) => (c: Candidate) => c.genreHits.includes(g))];
      const perOrigin = Math.ceil(limits.pool / 2 / Math.max(1, origins.length));
      const chosen = new Set(origins.flatMap((from) => sorted.filter(from).slice(0, perOrigin)));
      for (const c of sorted) if (chosen.size < limits.pool) chosen.add(c);
      const best = [...chosen].sort((a, b) => pre(b) - pre(a));
      // El sonido de los mejores se va averiguando mientras tanto
      void this.sounds.profiles([...seedBriefs.map((b) => b.name), ...best.map((c) => c.name)], 0).catch(() => undefined);
      await prepareRanking();
      const first = best.slice(0, FIRST_CANDIDATES);
      await this.enrich(first);
      if (selected.length > 0) {
        const quick = await this.languages.filter(selected, first.map((c) => c.name), 2500);
        await preview(first.filter((c) => quick.artist(c.name)), FIRST_ARTISTS);
      } else await preview(first, FIRST_ARTISTS);
      await this.enrich(best.slice(FIRST_CANDIDATES));

      // Géneros vecinos: etiquetas frecuentes entre los candidatos que no están en tu perfil
      const counts = new Map<string, number>();
      best.flatMap((c) => c.tags.slice(0, 5)).filter((t) => !profileTags.has(t) && isGenreTag(t))
        .forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1));
      const sortedTags = [...counts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
      const neighbors = sortedTags.slice(0, 2).map(([t]) => t);
      const neighborTops = await mapLimit(neighbors, 2, (t) => this.music.tagTopArtists(t, 30).catch(() => []));
      const neighborCands: Candidate[] = [];
      neighborTops.forEach((list, i) =>
        list.slice(0, 15).forEach((name) => {
          const c = get(name);
          if (!c) return;
          c.neighborHits.push(neighbors[i]);
          if (!best.includes(c) && !neighborCands.includes(c)) neighborCands.push(c);
        }),
      );
      await this.enrich(neighborCands);
      let all = [...best, ...neighborCands];
      const unfiltered = all.length;

      // Solo los idiomas elegidos. Si quedan pocos, se buscan más artistas que canten en ellos.
      let filter: LanguageFilter | null = null;
      if (selected.length > 0 && all.length > 0) {
        // A trozos, enseñando lo que se va sabiendo
        for (let left = LANGUAGE_WAIT_MS; left > 0; left -= LANGUAGE_STEP_MS) {
          filter = await this.languages.filter(selected, all.map((c) => c.name), LANGUAGE_STEP_MS);
          await preview(all.filter((c) => filter!.artist(c.name)), Math.ceil(limits.artists / 2));
          if (!filter.pending) break;
        }
        let allowed = all.filter((c) => filter!.artist(c.name));
        if (allowed.length < limits.artists * 1.5) {
          const found = await this.inLanguages(selected, allowed, get, new Set(all));
          // Por tandas, enseñando lo que sale de cada una. De los que solo vienen por el idioma, los que comparten estilo contigo.
          const fits = (c: Candidate) => !!c.via || c.links.length > 0 || c.genreHits.length > 0 || c.tags.some((t) => profileTags.has(t)) || c.tags.length === 0;
          const extra: Candidate[] = [];
          const until = Date.now() + LANGUAGE_WAIT_MS;
          for (let i = 0; i < found.length; i += LANGUAGE_BATCH) {
            const batch = found.slice(i, i + LANGUAGE_BATCH);
            await this.enrich(batch);
            extra.push(...batch.filter(fits));
            filter = await this.languages.filter(selected, [...all, ...extra].map((c) => c.name), LANGUAGE_STEP_MS);
            allowed = [...all, ...extra].filter((c) => filter!.artist(c.name));
            await preview(allowed, Math.ceil((limits.artists * Math.min(2, 1 + i / LANGUAGE_BATCH)) / 3));
          }
          if (filter!.pending && Date.now() < until) {
            filter = await this.languages.filter(selected, [...all, ...extra].map((c) => c.name), until - Date.now());
            allowed = [...all, ...extra].filter((c) => filter!.artist(c.name));
          }
        }
        all = allowed;
      }

      // Si no ha salido ningún candidato es que Last.fm no ha respondido: error (no se guarda un
      // resultado vacío 30 minutos ni se dice "no hay recomendaciones")
      if (unfiltered === 0) throw new ServiceUnavailableException('El servicio de música no responde. Prueba de nuevo en un momento.');

      // Con estos se empiezan ya las canciones y los discos, sin esperar a los perfiles de sonido
      const early = (await preview(all, Math.ceil((limits.artists * 2) / 3)))[defaultMode];

      // Canciones: las parecidas a tus canciones y, después, las más escuchadas de los artistas
      // recomendados en tu modo
      // Como mucho la mitad salen de canciones parecidas a tus canciones (radio); el resto, de los
      // artistas recomendados, para que un me gusta no llene toda la sección
      // Se reúnen el doble de candidatas de las necesarias para poder quedarse con las que se pueden escuchar
      let radio = rankTracks(trackSeeds, trackLists, { known: knownTracks, limit: limits.tracks * (filter ? 3 : 1), minMatch: 0.03 }).filter(
        (t) => !dislikedArtists.has(lower(t.artist)),
      );
      // Las canciones se miran una a una: un artista puede cantar en varios idiomas
      let trackFilter = filter;
      const radioReady = (async () => {
        if (filter) {
          trackFilter = await this.languages.filter(selected, [...radio.map((t) => t.artist), ...all.map((c) => c.name)], 8000);
          radio = radio.filter((t) => trackFilter!.track(t.artist, t.name)).slice(0, limits.tracks);
        }
      })();
      const tracks: TrackRecommendation[] = [];
      // ¿Tiene fragmento de 30 s en Deezer? (muchas canciones de grupos muy pequeños no están). Primero las que se pueden
      // escuchar, y se van enseñando por tandas.
      const addPlayable = async (list: TrackRecommendation[], max: number) => {
        for (let i = 0; i < list.length && tracks.length < max; i += PLAYABLE_BATCH) {
          const batch = list.slice(i, i + PLAYABLE_BATCH);
          const playable = await mapLimit(batch, 8, (t) => this.previews.find(t.artist, t.name).then((u) => !!u).catch(() => false));
          batch.forEach((t, n) => (t.playable = playable[n]));
          tracks.push(...batch.filter((t) => t.playable).slice(0, max - tracks.length));
          if (tracks.length > 0) publish({ tracks: [...tracks] });
        }
      };
      // La mitad, como mucho, de canciones parecidas a las tuyas. No dependen del orden de los artistas: se empieza ya
      const radioDone = radioReady.then(() => addPlayable(radio, Math.floor(limits.tracks / 2)));
      radioDone.catch(() => undefined);

      // Después, las más escuchadas de los artistas recomendados en tu modo
      const fill: TrackRecommendation[] = [];
      const fillFrom = async (sources: Recommendation[]) => {
        const tops = await mapLimit(sources, 6, (r) => this.music.topTracks(r.name, filter ? 5 : 2).catch(() => [] as string[]));
        const found: TrackRecommendation[] = [];
        sources.forEach((r, i) =>
          tops[i].filter((name) => !trackFilter || trackFilter.track(r.name, name)).slice(0, 2).forEach((name) => {
            const key = trackKey(r.name, name);
            if (knownTracks.has(key) || [...radio, ...fill, ...found].some((t) => trackKey(t.artist, t.name) === key)) return;
            if (dislikedArtists.has(lower(r.name))) return;
            found.push({ name, artist: r.name, score: r.score, reason: `De ${r.name}, que ${firstClause(r.reason)}` });
          }),
        );
        fill.push(...found);
        await addPlayable(found, limits.tracks);
      };
      // Álbumes: el disco más escuchado de cada artista recomendado
      const albums: RecommendationsResult['albums'] = [];
      const albumsFrom = async (list: Recommendation[]) => {
        for (let i = 0; i < list.length && albums.length < limits.albums; i += ALBUM_BATCH) {
          const batch = list.slice(i, i + ALBUM_BATCH);
          const found = await mapLimit(batch, ALBUM_BATCH, (r) => this.music.topAlbums(r.name, 2).catch(() => []));
          batch.forEach((r, n) => {
            const al = found[n].find((x) => !dislikedAlbums.has(trackKey(r.name, x.name)));
            if (al && albums.length < limits.albums) albums.push({ ...al, reason: `Disco de ${r.name}, que ${firstClause(r.reason)}` });
          });
          if (albums.length > 0) publish({ albums: [...albums] });
        }
      };
      const earlyTracks = radioDone.then(() => fillFrom(early));
      const earlyAlbums = albumsFrom(early);
      earlyTracks.catch(() => undefined);
      earlyAlbums.catch(() => undefined);

      // Perfiles de sonido de tus artistas (primero) y de los candidatos. Los que tarden se quedan calculándose:
      // mientras tanto, esos artistas puntúan con la similitud de Last.fm. Se espera a trozos, enseñando alguno más.
      const everyone = [...seedBriefs, ...all].map((x) => x.name);
      let { profiles: soundProfiles, pending } = await this.sounds.profiles(everyone, 0);
      for (let left = SOUND_WAIT_MS; left > 0 && pending > 0; left -= SOUND_STEP_MS) {
        ({ profiles: soundProfiles, pending } = await this.sounds.profiles(everyone, Math.min(left, SOUND_STEP_MS)));
        if (pending > 0) await preview(all, Math.ceil(limits.artists * Math.min(1, 1 - (left - SOUND_STEP_MS) / SOUND_WAIT_MS / 3)));
      }
      const { modes, opts } = ranking(all, soundProfiles, limits.artists);
      publish({ modes: toPublic(modes), stage: 'canciones' });

      const main = modes[defaultMode];
      const used = new Set(early.map((r) => r.name));
      const rest = main.filter((r) => !used.has(r.name));
      await Promise.all([earlyTracks.then(() => fillFrom(rest)), earlyAlbums.then(() => albumsFrom(rest))]);
      // Si faltan canciones, se completa con las que no tienen fragmento
      for (const t of [...radio, ...fill].filter((x) => !x.playable)) if (tracks.length < limits.tracks) tracks.push(t);

      // Géneros nuevos: los más frecuentes entre los candidatos, con los artistas tuyos que llevan a ellos
      const newGenres = sortedTags.filter(([tag]) => isListedGenre(tag)).slice(0, 8).map(([tag]) => {
        const via = new Map<string, number>();
        best.filter((c) => c.tags.slice(0, 5).includes(tag)).flatMap((c) => c.links).forEach((l) => via.set(l.seed, (via.get(l.seed) ?? 0) + 1));
        const top = [...via.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n);
        return { tag, reason: top.length ? `Cerca de ${top.join(' y ')}` : 'Cerca de tus géneros' };
      });

      await this.markShown(userId, modes);
      const publicModes = toPublic(modes);
      const waiting = filter ? Math.max(filter.pending, trackFilter?.pending ?? 0) : 0;
      const result: RecommendationsResult = { empty: false, profile, defaultMode, modes: publicModes, tracks, albums, newGenres, level: publicLevel, languages: selected, languagesPending: waiting };
      const context: Context = {
        seeds: seedBriefs.map((b) => b.name),
        trackSeeds,
        genres,
        all,
        rankOptions: opts,
        level,
        filter,
        knownTracks: new Set([...knownTracks, ...allFavorites.filter((f) => f.kind === 'TRACK').map((f) => trackKey(f.artistName ?? '', f.name))]),
        savedAlbums: new Set(allFavorites.filter((f) => f.kind === 'ALBUM').map((f) => trackKey(f.artistName ?? '', f.name))),
        disliked: { artists: dislikedArtists, tracks: dislikedTracks, albums: dislikedAlbums },
        result,
      };
      if (this.cache.size > 500) this.cache.clear();
      this.cache.set(cacheKey, { expires: Date.now() + (waiting ? WAITING_CACHE_MS : pending ? PARTIAL_CACHE_MS : this.music.degraded ? DEGRADED_CACHE_MS : CACHE_MS), value: context });
      this.logger.log(`${seedBriefs.length} artistas, ${trackSeeds.length} canciones y ${genres.length} géneros → ${all.length} candidatos, ${all.filter((c) => c.sound).length} con perfil de sonido${pending ? ` (${pending} calculándose)` : ''}${selected.length ? `, idiomas ${selected.join(' ')}${waiting ? ` (${waiting} por averiguar)` : ''}` : ''}, nivel ${level.level}`);
      return context;
    };
    const hit = this.cache.get(cacheKey);
    return { empty: null, key: cacheKey, start, hit: hit && hit.expires > Date.now() ? hit.value : null, compute };
  }

  // Más artistas que cantan en los idiomas elegidos: los de las etiquetas de cada idioma que comparten estilo
  // contigo, y los parecidos a los que ya han salido
  private async inLanguages(selected: Language[], allowed: Candidate[], get: (name: string) => Candidate | null, have: Set<Candidate>): Promise<Candidate[]> {
    const tags = selected.slice(0, 4).flatMap((l) => (LANGUAGE_TAGS[l] ?? []).slice(0, Math.ceil(8 / Math.min(4, selected.length))));
    const strongest = [...allowed].sort((a, b) => Math.max(0, ...b.links.map((l) => l.match)) - Math.max(0, ...a.links.map((l) => l.match))).slice(0, 8);
    const [byTag, bySimilar] = await Promise.all([
      mapLimit(tags, 4, (t) => this.music.tagArtistNames(t, 50).catch(() => [] as string[])),
      mapLimit(strongest, 4, (c) => this.music.similarArtists(c.name, 20).catch(() => [])),
    ]);
    const extra: Candidate[] = [];
    const add = (name: string) => {
      const c = get(name);
      if (!c) return null;
      if (!have.has(c)) {
        have.add(c);
        extra.push(c);
      }
      return c;
    };
    bySimilar.forEach((list, i) =>
      list.forEach((s) => {
        const c = add(s.name);
        if (c) c.via ??= strongest[i].name;
      }),
    );
    // Por turnos, para que ninguna etiqueta se quede con todo el cupo
    for (let i = 0; extra.length < LANGUAGE_POOL && i < 50; i++) {
      for (const list of byTag) {
        if (list[i] === undefined || extra.length >= LANGUAGE_POOL) continue;
        const c = add(list[i]);
        if (c) c.languageHit = true;
      }
    }
    return extra;
  }

  // Todas las secciones extra, cuando estén
  async more(userId: string): Promise<MoreResult> {
    const ctx = await this.build(userId);
    if (!('result' in ctx)) return { sections: [], level: ctx.level };
    const { key, hit } = this.preparedMore(userId, ctx);
    return { sections: hit ?? (await this.moreJob(key, ctx).promise), level: ctx.result.level };
  }

  // Las secciones extra que ya están, sin esperar a las demás. Con `since`, espera un poco a que haya otra.
  async moreProgress(userId: string, job: string | undefined, since: number): Promise<MoreProgress> {
    const p = await this.prepare(userId);
    if (p.empty) return { job: 'vacio', version: 0, done: true, sections: [], level: p.empty.level };
    const { level } = p.start;
    // Salen de las recomendaciones de arriba: primero tienen que estar esas
    const ctx = p.hit ?? (await within(this.job(p).promise, job ? PROGRESS_WAIT_MS : 0));
    if (!ctx) return { job: 'espera', version: 0, done: false, sections: [], level };
    const { key, hit } = this.preparedMore(userId, ctx);
    const id = key.slice(0, 16);
    if (hit) return { job: id, version: 0, done: true, sections: hit, level };
    const running = this.moreJob(key, ctx);
    await running.next(since, job === id ? PROGRESS_WAIT_MS : 0);
    if (running.done) return { job: id, version: running.version, done: true, sections: await running.promise, level };
    return { job: id, version: running.version, done: false, sections: running.partial.sections, level };
  }

  private preparedMore(userId: string, ctx: Context): { key: string; hit: MoreSection[] | null } {
    const day = Math.floor(Date.now() / DAY_MS);
    const key = createHash('sha256').update(JSON.stringify([userId, day, ctx.seeds, ctx.trackSeeds, ctx.genres, ctx.result.languages, ctx.level.points, ctx.result.languagesPending, [...ctx.disliked.artists]])).digest('hex');
    const hit = this.moreCache.get(key);
    return { key, hit: hit && hit.expires > Date.now() ? hit.value : null };
  }

  // Un solo cálculo aunque lo pidan varias páginas a la vez
  private moreJob(key: string, ctx: Context): Job<{ sections: MoreSection[] }, MoreSection[]> {
    const running = this.moreJobs.get(key);
    if (running) return running;
    const job = new Job<{ sections: MoreSection[] }, MoreSection[]>(key.slice(0, 16), { sections: [] }, (j) =>
      this.buildMore(key, ctx, (sections) => j.publish({ sections })).finally(() => this.moreJobs.delete(key)),
    );
    this.moreJobs.set(key, job);
    return job;
  }

  // Secciones extra y variadas. Cuantos más datos hay, más secciones.
  private async buildMore(key: string, ctx: Context, publish: (sections: MoreSection[]) => void): Promise<MoreSection[]> {
    const { limits } = ctx.level;
    const dayOfYear = Math.floor(Date.now() / DAY_MS);

    // Cada día se empieza por otro artista, canción y género, para que las secciones cambien
    const rotate = <T>(list: T[]) => (list.length ? [...list.slice(dayOfYear % list.length), ...list.slice(0, dayOfYear % list.length)] : []);
    const n = ctx.level.level;
    // Con idiomas elegidos, primero los artistas y canciones en esos idiomas: de los demás apenas saldría nada
    const spoken = ctx.result.languages.length ? await this.languages.filter(ctx.result.languages, [...ctx.seeds, ...ctx.trackSeeds.map((t) => t.artist)], LANGUAGE_WAIT_MS) : null;
    const first = <T>(list: T[], ok: (x: T) => boolean) => (spoken ? [...list.filter(ok), ...list.filter((x) => !ok(x))] : list);
    const seeds = first(rotate(ctx.seeds), (x) => spoken!.artist(x));
    const trackSeeds = first(rotate(ctx.trackSeeds), (t) => spoken!.track(t.artist, t.name));
    const ranked = rank(ctx.all, { ...ctx.rankOptions, mode: 'descubrimiento', limit: 400 });
    const byName = new Map(ctx.all.map((c) => [lower(c.name), c]));
    const artist = (name: string, reason: string) => ({ name, reason });
    const topOf = async (names: string[], from: number, to: number): Promise<string[][]> => mapLimit(names, 5, (x) => this.music.topTracks(x, to).then((t) => t.slice(from)).catch(() => [] as string[]));

    const jobs: MoreJob[] = [];
    const job = (id: string, kind: MoreJob['kind'], run: MoreJob['run']) => jobs.push({ id, kind, run });

    // Canciones de tus propios artistas que no has guardado
    job('tus-artistas', 'TRACK', async () => {
      const list = seeds.slice(0, 8);
      const tops = await topOf(list, 2, 8);
      const items = [0, 1].flatMap((i) => list.flatMap((a, j) => (tops[j][(dayOfYear + i * 3) % Math.max(1, tops[j].length)] ? [{ name: tops[j][(dayOfYear + i * 3) % tops[j].length], artist: a, reason: `De ${a}, que ya te gusta` }] : [])));
      return { id: 'tus-artistas', title: 'De tus artistas, quizá no las conoces', subtitle: 'Canciones de quienes ya te gustan, más allá de las más sonadas.', kind: 'TRACK', items };
    });
    // Porque te gusta X
    seeds.slice(0, spoken ? n + 3 : n).forEach((seed) =>
      job(`porque:${seed}`, 'ARTIST', async () => ({
        id: `porque:${seed}`,
        title: `Porque te gusta ${seed}`,
        subtitle: 'Artistas cercanos, del más al menos parecido.',
        kind: 'ARTIST',
        items: ctx.all
          .flatMap((c) => c.links.filter((l) => l.seed === seed).map((l) => ({ c, match: l.match })))
          .sort((a, b) => b.match - a.match)
          .map(({ c }) => artist(c.name, `Se parece a ${seed}`)),
      })),
    );
    // Discos de tus artistas
    job('discos', 'ALBUM', async () => {
      const list = seeds.slice(0, 10);
      const albums = await mapLimit(list, 5, (a) => this.music.topAlbums(a, 4).catch(() => []));
      const items = [1, 2, 0].flatMap((i) => list.flatMap((a, j) => (albums[j][i] ? [{ ...albums[j][i], artist: a, reason: `Disco de ${a}, que ya te gusta` }] : [])));
      return { id: 'discos', title: 'Discos de tus artistas', subtitle: 'Para escuchar enteros.', kind: 'ALBUM', items };
    });
    // Joyas ocultas y muy conocidos que encajan
    job('joyas', 'ARTIST', async () => ({ id: 'joyas', title: 'Joyas ocultas', subtitle: 'Artistas muy pequeños que encajan contigo.', kind: 'ARTIST', items: ranked.filter((r) => r.listeners < 4_000).map((r) => artist(r.name, r.reason)) }));
    // Canciones parecidas a una tuya
    trackSeeds.slice(0, Math.max(1, n - 1)).forEach((t) =>
      job(`radio:${t.artist}:${t.name}`, 'TRACK', async () => {
        const similar = await this.music.similarTracks(t.artist, t.name, 60).catch(() => []);
        return { id: `radio:${t.artist}:${t.name}`, title: `La radio de «${t.name}»`, subtitle: `Canciones parecidas a la de ${t.artist}.`, kind: 'TRACK', items: similar.map((s) => ({ name: s.name, artist: s.artist, reason: `Parecida a «${t.name}»` })) };
      }),
    );
    // Según el momento
    for (const [type, title, subtitle] of [['calma', 'Para relajarte', 'Lo más tranquilo de lo que encaja contigo.'], ['energia', 'Para venirte arriba', 'Lo más enérgico de lo que encaja contigo.']] as const) {
      job(type, 'TRACK', async () => {
        const list = ranked
          .map((r) => ({ r, fit: energyFit(type, byName.get(lower(r.name))?.sound, r.tags) }))
          .filter((x) => x.fit >= 0.6)
          .sort((a, b) => b.fit - a.fit)
          .slice(0, 12)
          .map((x) => x.r);
        const tops = await topOf(list.map((r) => r.name), 0, 2);
        const items = [0, 1].flatMap((i) => list.flatMap((r, j) => (tops[j][i] ? [{ name: tops[j][i], artist: r.name, reason: `De ${r.name}, que ${firstClause(r.reason)}` }] : [])));
        return { id: type, title, subtitle, kind: 'TRACK', items };
      });
    }
    // Lo mejor de cada uno de tus géneros
    rotate(ctx.genres).slice(0, n).forEach((g) =>
      job(`genero:${g}`, 'TRACK', async () => {
        const tracks = await this.music.tagTopTracks(g, 40).catch(() => []);
        const ok = new Set((await this.music.onlyGenreArtists([...new Set(tracks.map((t) => t.artist))], g)).map(lower));
        return { id: `genero:${g}`, title: `Imprescindibles de ${g}`, subtitle: 'De las más escuchadas del género.', kind: 'TRACK', items: tracks.filter((t) => ok.has(lower(t.artist))).map((t) => ({ ...t, reason: `De tu género ${g}` })) };
      }),
    );
    job('grandes', 'ARTIST', async () => ({ id: 'grandes', title: 'Muy conocidos que quizá te faltan', subtitle: 'Nombres grandes cercanos a tus gustos.', kind: 'ARTIST', items: ranked.filter((r) => r.listeners >= 100_000).map((r) => artist(r.name, r.reason)) }));
    // Asomarse a géneros nuevos
    rotate(ctx.result.newGenres).slice(0, Math.max(1, n - 1)).forEach((g) =>
      job(`nuevo:${g.tag}`, 'ARTIST', async () => {
        const names = await this.music.tagTopArtists(g.tag, 30).catch(() => [] as string[]);
        return { id: `nuevo:${g.tag}`, title: `Para asomarte a ${g.tag}`, subtitle: `${g.reason}, y todavía no está en tus gustos.`, kind: 'ARTIST', items: names.filter((x) => !ctx.seeds.some((s) => lower(s) === lower(x))).map((x) => artist(x, `De los más escuchados de ${g.tag}`)) };
      }),
    );
    // Discos de las joyas
    job('discos-emergentes', 'ALBUM', async () => {
      const list = ranked.filter((r) => r.emerging).slice(0, 14);
      const albums = await mapLimit(list, 5, (r) => this.music.topAlbums(r.name, 2).catch(() => []));
      return { id: 'discos-emergentes', title: 'Discos de artistas emergentes', subtitle: 'De quienes encajan contigo y casi nadie conoce.', kind: 'ALBUM', items: list.flatMap((r, i) => (albums[i][0] ? [{ ...albums[i][0], artist: r.name, reason: `Disco de ${r.name}, que ${firstClause(r.reason)}` }] : [])) };
    });

    // Sin lo que no te gusta ni lo que ya tienes, y solo en tus idiomas
    const languages = ctx.result.languages;
    const { artists, tracks, albums } = ctx.disliked;
    let incomplete = false;
    const keep = async (s: MoreSection): Promise<MoreSection> => {
      const names = [...new Set(s.kind === 'ARTIST' ? s.items.slice(0, 25).map((i) => i.name) : s.items.slice(0, 25).map((i) => i.artist))];
      const filter = languages.length ? await this.languages.filter(languages, names, SECTION_LANGUAGE_MS) : null;
      if (filter?.pending) incomplete = true;
      if (s.kind === 'ARTIST') return { ...s, items: s.items.filter((i) => !artists.has(lower(i.name)) && (!filter || filter.artist(i.name))) };
      if (s.kind === 'TRACK') {
        return { ...s, items: s.items.filter((i) => !artists.has(lower(i.artist)) && !tracks.has(trackKey(i.artist, i.name)) && !ctx.knownTracks.has(trackKey(i.artist, i.name)) && (!filter || filter.track(i.artist, i.name))) };
      }
      return { ...s, items: s.items.filter((i) => !artists.has(lower(i.artist)) && !albums.has(trackKey(i.artist, i.name)) && !ctx.savedAlbums.has(trackKey(i.artist, i.name)) && (!filter || filter.artist(i.artist))) };
    };

    // El orden se decide antes de empezar. Cada sección se enseña en cuanto están ella y las de antes, así lo que
    // ya se ve no se mueve. Una sección que falla o tarda demasiado no retiene a las demás.
    const main = ctx.result;
    const shown = { artists: main.modes[main.defaultMode].map((r) => r.name), tracks: [...main.tracks] as { name: string; artist: string }[], albums: [...main.albums] as { name: string; artist: string }[] };
    const sections: MoreSection[] = [];
    const ready = new Map<number, MoreSection | null>();
    let next = 0;
    const release = () => {
      const before = sections.length;
      for (; ready.has(next); next++) {
        const s = ready.get(next);
        ready.delete(next);
        const [fresh] = s && sections.length < limits.sections ? arrange([s], shown, 1) : [];
        if (!fresh) continue;
        sections.push(fresh);
        if (fresh.kind === 'ARTIST') shown.artists.push(...fresh.items.map((i) => i.name));
        else if (fresh.kind === 'TRACK') shown.tracks.push(...fresh.items);
        else shown.albums.push(...fresh.items);
      }
      if (sections.length > before) publish([...sections]);
    };
    const planned = balance(jobs);
    await mapLimit(planned.map((j, i) => ({ ...j, i })), SECTIONS_AT_ONCE, async ({ run, i }) => {
      if (sections.length >= limits.sections) return;
      const section = await within(run().then((s) => s && keep(s)).catch(() => null), SECTION_WAIT_MS);
      if (!section) incomplete = true;
      ready.set(i, section);
      release();
    });

    if (this.moreCache.size > 300) this.moreCache.clear();
    this.moreCache.set(key, { expires: Date.now() + (incomplete ? PARTIAL_CACHE_MS : this.music.degraded ? DEGRADED_CACHE_MS : CACHE_MS), value: sections });
    return sections;
  }

  // Apunta lo que se le ha recomendado, en qué modos y cuánto puntuó (no es grave si falla)
  private async markShown(userId: string, modes: Record<Mode, Recommendation[]>): Promise<void> {
    const rows = new Map<string, { modes: string[]; rec: Recommendation }>();
    // "fuera" el último: ahí el género puntúa al revés, y se guarda lo de los otros modos si los hay
    for (const mode of ['descubrimiento', 'parecidos', 'fuera'] as const) {
      for (const rec of modes[mode]) {
        const key = soundKey(rec.name);
        const cur = rows.get(key);
        if (cur) cur.modes.push(mode);
        else rows.set(key, { modes: [mode], rec });
      }
    }
    const keys = [...rows.keys()];
    try {
      const existing = new Map(
        (await this.prisma.shownRecommendation.findMany({ where: { userId, artistKey: { in: keys } } })).map((r) => [r.artistKey, r]),
      );
      const data = (k: string) => {
        const { rec } = rows.get(k)!;
        // Del modo "fuera" solo no se guardan los criterios: no son comparables
        const c = rows.get(k)!.modes[0] === 'fuera' ? undefined : rec.criteria;
        return { genre: c?.genre ?? null, musical: c?.musical ?? null, related: c?.related ?? null, discovery: c?.discovery ?? null, listeners: rec.listeners };
      };
      await this.prisma.shownRecommendation.createMany({
        data: keys.filter((k) => !existing.has(k)).map((artistKey) => ({ userId, artistKey, modes: rows.get(artistKey)!.modes, ...data(artistKey) })),
        skipDuplicates: true,
      });
      await this.prisma.shownRecommendation.updateMany({ where: { userId, artistKey: { in: keys } }, data: { lastShownAt: new Date() } });
      // Lo ya apuntado: modos nuevos, o criterios que faltaban
      const changed = keys.filter((k) => {
        const old = existing.get(k);
        return old && (old.genre === null || rows.get(k)!.modes.some((m) => !old.modes.includes(m)));
      });
      await this.prisma.$transaction(
        changed.map((artistKey) => {
          const old = existing.get(artistKey)!;
          return this.prisma.shownRecommendation.update({
            where: { userId_artistKey: { userId, artistKey } },
            data: { modes: [...new Set([...old.modes, ...rows.get(artistKey)!.modes])], ...(old.genre === null ? data(artistKey) : {}) },
          });
        }),
      );
    } catch (err) {
      this.logger.warn(`No se ha podido apuntar lo recomendado: ${(err as Error).message}`);
    }
  }

  private async enrich(cands: Candidate[]): Promise<void> {
    // Muchos a la vez: los géneros se piden juntando varios artistas en cada consulta
    await mapLimit(cands, 50, async (c) => {
      const b = await this.music.artistBrief(c.name).catch(() => null);
      if (b) {
        c.listeners = b.listeners;
        c.tags = [...new Set(b.tags.map(canonicalTag))];
      }
    });
  }
}
