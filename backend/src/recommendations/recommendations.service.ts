import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PreviewsService } from '../images/previews.service.js';
import { LastfmService } from '../lastfm/lastfm.service.js';
import { describeSound, mergeProfiles, type EnergyPreference, type SoundProfile } from '../sound/profile.js';
import { SoundService, soundKey } from '../sound/sound.service.js';
import { loadConfig } from './config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { canonicalTag, firstClause, isGenreTag, rank, rankTracks, trackKey, type Candidate, type TrackRecommendation, type Mode, type Recommendation } from './scoring.js';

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
}

export interface UserSound {
  profile: SoundProfile | null;
  description: string | null;
  // Con cuántos de tus artistas se ha calculado y cuántos tienes
  artists: number;
  total: number;
  pending: number;
  extremes: { calm: string; intense: string } | null;
}

const MAX_SEEDS = 10;
const MAX_TRACK_SEEDS = 6;
const ARTISTS_PER_MODE = 18;
const TRACKS = 20;
const ALBUMS = 12;
const MAX_GENRES = 5;
const POOL = 60;
const CACHE_MS = 30 * 60 * 1000;
// Si faltan perfiles de sonido por calcular, el resultado se guarda menos tiempo
const PARTIAL_CACHE_MS = 3 * 60 * 1000;
const SOUND_WAIT_MS = 10_000;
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

@Injectable()
export class RecommendationsService {
  private readonly logger = new Logger('Recomendaciones');
  private readonly cache = new Map<string, { expires: number; value: RecommendationsResult }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly lastfm: LastfmService,
    private readonly previews: PreviewsService,
    private readonly sounds: SoundService,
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
    const [user, tastes, favorites, dislikes] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { preferences: true } }),
      this.prisma.taste.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.favorite.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.dislike.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    ]);
    // "No me gusta": nunca se recomienda y lo muy parecido baja
    const dislikedArtists = new Set(dislikes.filter((d) => d.kind === 'ARTIST').map((d) => lower(d.name)));
    const dislikedTracks = new Set(dislikes.filter((d) => d.kind === 'TRACK' && d.artistName).map((d) => trackKey(d.artistName!, d.name)));
    const dislikedAlbums = new Set(dislikes.filter((d) => d.kind === 'ALBUM' && d.artistName).map((d) => trackKey(d.artistName!, d.name)));
    const prefs = (user.preferences ?? {}) as { mode?: Mode; emerging?: number; energy?: EnergyPreference };
    const defaultMode: Mode = prefs.mode ?? 'descubrimiento';
    const emerging = prefs.emerging ?? 30;
    const energy = prefs.energy ?? 'mezcla';
    const config = loadConfig();

    // Semillas: la base son tus gustos (test y Mi Música). Los me gusta solo suman un poco:
    // como mucho 3 artistas y 2 canciones, para que un solo corazón no cambie todas las recomendaciones.
    const seedNames: string[] = [];
    const addSeed = (n: string | null) => {
      if (n && !seedNames.some((s) => lower(s) === lower(n))) seedNames.push(n);
    };
    tastes.filter((t) => t.kind === 'ARTIST').forEach((t) => addSeed(t.name));
    tastes.filter((t) => t.kind === 'TRACK').forEach((t) => addSeed(t.artistName));
    const likedArtists = [
      ...favorites.filter((f) => f.kind === 'ARTIST').map((f) => f.name),
      ...favorites.filter((f) => f.kind !== 'ARTIST').map((f) => f.artistName),
    ].filter((n): n is string => !!n && !seedNames.some((s) => lower(s) === lower(n)));
    [...new Set(likedArtists)].slice(0, 3).forEach(addSeed);

    // Canciones semilla: las del test primero; de las que tienen corazón, como mucho 2
    const trackSeeds: { name: string; artist: string }[] = [];
    for (const t of [...tastes.filter((x) => x.kind === 'TRACK'), ...favorites.filter((f) => f.kind === 'TRACK').slice(0, 2)]) {
      if (t.artistName && !trackSeeds.some((x) => trackKey(x.artist, x.name) === trackKey(t.artistName!, t.name))) {
        trackSeeds.push({ name: t.name, artist: t.artistName });
      }
    }
    trackSeeds.splice(MAX_TRACK_SEEDS);
    // No se recomiendan las canciones de tus gustos. Las que tienen me gusta sí pueden seguir saliendo
    // (con el corazón lleno), para que no desaparezcan al darles me gusta.
    const knownTracks = new Set(tastes.filter((t) => t.kind === 'TRACK' && t.artistName).map((t) => trackKey(t.artistName!, t.name)));
    dislikedTracks.forEach((k) => knownTracks.add(k));
    const genres = tastes.filter((t) => t.kind === 'GENRE').map((t) => lower(t.name)).slice(0, MAX_GENRES);
    const seeds = seedNames.slice(0, MAX_SEEDS);

    const profile = {
      artists: tastes.filter((t) => t.kind === 'ARTIST').length,
      tracks: tastes.filter((t) => t.kind === 'TRACK').length,
      genres: genres.length,
      likes: favorites.length,
    };
    const emptyModes = { parecidos: [], descubrimiento: [], fuera: [] };
    if (seeds.length === 0 && genres.length === 0) {
      return { empty: true, profile, defaultMode, modes: emptyModes, tracks: [], albums: [], newGenres: [] };
    }

    const cacheKey = createHash('sha256')
      .update(JSON.stringify([userId, seeds, trackSeeds, genres, emerging, energy, config, defaultMode, favorites.length, dislikes.map((d) => d.id)]))
      .digest('hex');
    const hit = this.cache.get(cacheKey);
    if (hit && hit.expires > Date.now()) return hit.value;

    // No se recomiendan los artistas de tus gustos. Los que tienen me gusta sí pueden seguir saliendo.
    const tasteArtists = new Set(
      tastes.filter((t) => t.kind !== 'GENRE').map((t) => lower(t.kind === 'ARTIST' ? t.name : (t.artistName ?? ''))).filter(Boolean),
    );
    const known = new Set([...tasteArtists, ...dislikedArtists]);

    // 1. Fichas de las semillas (nombre corregido y etiquetas)
    const briefs = await mapLimit(seeds, 6, async (seed) => ({ seed, brief: await this.lastfm.artistBrief(seed).catch(() => null) }));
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
      mapLimit(seedBriefs, 6, (b) => this.lastfm.similarArtists(b.name, 40).catch(() => [])),
      mapLimit(genres, 5, (g) => this.lastfm.tagTopArtists(g, 40).catch(() => [])),
      mapLimit(trackSeeds, 6, (t) => this.lastfm.similarTracks(t.artist, t.name, 50).catch(() => [])),
    ]);
    similars.forEach((list, i) => list.forEach((s) => link(s.name, seedBriefs[i].name, s.match)));
    // Los artistas de canciones parecidas a las que te gustan también son candidatos
    trackLists.forEach((list, i) => list.forEach((t) => link(t.artist, trackSeeds[i].artist, t.match * 0.8)));
    genreTops.forEach((list, i) => list.forEach((name) => get(name)?.genreHits.push(genres[i])));

    // 3. Fichas de los mejores candidatos. La mitad del cupo se reparte a partes iguales entre tus artistas y
    // géneros: Last.fm da parecidos más altos a unos que a otros y, si no, uno solo llenaría la lista.
    const pre = (c: Candidate) => Math.max(0, ...c.links.map((l) => l.match)) + 0.25 * c.links.length + (c.genreHits.length ? 0.5 : 0);
    const sorted = [...pool.values()].sort((a, b) => pre(b) - pre(a));
    const origins = [...seedBriefs.map((b) => (c: Candidate) => c.links.some((l) => l.seed === b.name)), ...genres.map((g) => (c: Candidate) => c.genreHits.includes(g))];
    const perOrigin = Math.ceil(POOL / 2 / Math.max(1, origins.length));
    const chosen = new Set(origins.flatMap((from) => sorted.filter(from).slice(0, perOrigin)));
    for (const c of sorted) if (chosen.size < POOL) chosen.add(c);
    const best = [...chosen].sort((a, b) => pre(b) - pre(a));
    await this.enrich(best);

    // Géneros vecinos: etiquetas frecuentes entre los candidatos que no están en tu perfil
    const counts = new Map<string, number>();
    best.flatMap((c) => c.tags.slice(0, 5)).filter((t) => !profileTags.has(t) && isGenreTag(t))
      .forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1));
    const sortedTags = [...counts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
    const neighbors = sortedTags.slice(0, 2).map(([t]) => t);
    const neighborTops = await mapLimit(neighbors, 2, (t) => this.lastfm.tagTopArtists(t, 30).catch(() => []));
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
    const all = [...best, ...neighborCands];

    // Si no ha salido ningún candidato es que Last.fm no ha respondido: error (no se guarda un
    // resultado vacío 30 minutos ni se dice "no hay recomendaciones")
    if (all.length === 0) throw new ServiceUnavailableException('El servicio de música no responde. Prueba de nuevo en un momento.');

    // Lo parecido a los artistas que no te gustan baja (Last.fm: artistas similares a cada uno)
    if (dislikedArtists.size > 0) {
      const disliked = dislikes.filter((d) => d.kind === 'ARTIST').slice(0, 5);
      const lists = await mapLimit(disliked, 5, (d) => this.lastfm.similarArtists(d.name, 30).catch(() => []));
      const near = new Map<string, number>();
      lists.flat().forEach((s) => near.set(lower(s.name), Math.max(near.get(lower(s.name)) ?? 0, s.match)));
      all.forEach((c) => {
        const m = near.get(lower(c.name)) ?? 0;
        if (m >= 0.25) c.penalty = m;
      });
    }

    // Perfiles de sonido de tus artistas (primero) y de los candidatos. Los que tarden se quedan
    // calculándose: mientras tanto, esos artistas puntúan con la similitud de Last.fm.
    const { profiles: soundProfiles, pending } = await this.sounds.profiles([...seedBriefs, ...all].map((x) => x.name), SOUND_WAIT_MS);
    const seedSounds = seedBriefs.flatMap((b) => {
      const sound = soundProfiles.get(soundKey(b.name));
      return sound ? [{ name: b.name, sound }] : [];
    });

    // Lo ya recomendado otro día puntúa un poco menos en "descubrimiento". Lo que te gusta no cuenta como visto.
    const likedKeys = new Set(favorites.filter((f) => f.kind === 'ARTIST').map((f) => soundKey(f.name)));
    const seen = await this.prisma.shownRecommendation.findMany({
      where: { userId, firstShownAt: { lt: new Date(Date.now() - DAY_MS) } },
      select: { artistKey: true },
    });
    const seenKeys = new Set(seen.map((s) => s.artistKey).filter((k) => !likedKeys.has(k)));
    all.forEach((c) => {
      c.sound = soundProfiles.get(soundKey(c.name)) ?? null;
      c.shown = seenKeys.has(soundKey(c.name));
    });

    const tagCounts = new Map<string, number>();
    all.flatMap((c) => c.tags.slice(0, 5)).forEach((t) => tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1));
    const commonTags = new Set([...tagCounts].filter(([, n]) => n >= 2).map(([t]) => t));

    const opts = { emerging, energy, seedSounds, config, userGenres, profileTags, commonTags, limit: ARTISTS_PER_MODE };
    const modes = {
      parecidos: rank(all, { ...opts, mode: 'parecidos' }),
      descubrimiento: rank(all, { ...opts, mode: 'descubrimiento' }),
      fuera: rank(all.filter((c) => c.links.length > 0 || c.neighborHits.length > 0), { ...opts, mode: 'fuera' }),
    };

    // Canciones: las parecidas a tus canciones y, después, las más escuchadas de los artistas
    // recomendados en tu modo
    // Como mucho la mitad salen de canciones parecidas a tus canciones (radio); el resto, de los
    // artistas recomendados, para que un me gusta no llene toda la sección
    // Se reúnen el doble de candidatas de las necesarias para poder quedarse con las que se pueden escuchar
    const radio = rankTracks(trackSeeds, trackLists, { known: knownTracks, limit: TRACKS, minMatch: 0.03 }).filter(
      (t) => !dislikedArtists.has(lower(t.artist)),
    );
    const main = modes[defaultMode];
    const fill: TrackRecommendation[] = [];
    const tops = await mapLimit(main.slice(0, 15), 6, (r) => this.lastfm.topTracks(r.name, 2).catch(() => [] as string[]));
    main.slice(0, 15).forEach((r, i) =>
      tops[i].forEach((name) => {
        const key = trackKey(r.name, name);
        if (knownTracks.has(key) || [...radio, ...fill].some((t) => trackKey(t.artist, t.name) === key)) return;
        if (dislikedArtists.has(lower(r.name))) return;
        fill.push({ name, artist: r.name, score: r.score, reason: `De ${r.name}, que ${firstClause(r.reason)}` });
      }),
    );
    // ¿Tiene fragmento de 30 s en Deezer? (muchas canciones de grupos muy pequeños no están)
    const candidates = [...radio, ...fill];
    const playable = await mapLimit(candidates, 8, (t) => this.previews.find(t.artist, t.name).then((u) => !!u).catch(() => false));
    candidates.forEach((t, i) => (t.playable = playable[i]));
    // Primero las que se pueden escuchar (la mitad, como mucho, de canciones parecidas a las tuyas);
    // si no llegan a 20, se completa con las que no tienen fragmento
    const tracks: TrackRecommendation[] = radio.filter((t) => t.playable).slice(0, Math.floor(TRACKS / 2));
    for (const t of fill.filter((x) => x.playable)) if (tracks.length < TRACKS) tracks.push(t);
    for (const t of candidates.filter((x) => !x.playable)) if (tracks.length < TRACKS) tracks.push(t);

    // Álbumes: el disco más escuchado de cada artista recomendado
    const albumLists = await mapLimit(main.slice(0, ALBUMS + 4), 6, (r) => this.lastfm.topAlbums(r.name, 2).catch(() => []));
    const albums = main
      .slice(0, ALBUMS + 4)
      .flatMap((r, i) => {
        const al = albumLists[i].find((a) => !dislikedAlbums.has(trackKey(r.name, a.name)));
        return al ? [{ ...al, reason: `Disco de ${r.name}, que ${firstClause(r.reason)}` }] : [];
      })
      .slice(0, ALBUMS);

    // Géneros nuevos: los más frecuentes entre los candidatos, con los artistas tuyos que llevan a ellos
    const newGenres = sortedTags.slice(0, 8).map(([tag]) => {
      const via = new Map<string, number>();
      best.filter((c) => c.tags.slice(0, 5).includes(tag)).flatMap((c) => c.links).forEach((l) => via.set(l.seed, (via.get(l.seed) ?? 0) + 1));
      const top = [...via.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n);
      return { tag, reason: top.length ? `Cerca de ${top.join(' y ')}` : 'Cerca de tus géneros' };
    });

    await this.markShown(userId, Object.values(modes).flat().map((r) => r.name));
    const result = { empty: false, profile, defaultMode, modes, tracks, albums, newGenres };
    if (this.cache.size > 500) this.cache.clear();
    this.cache.set(cacheKey, { expires: Date.now() + (pending ? PARTIAL_CACHE_MS : CACHE_MS), value: result });
    this.logger.log(`${seedBriefs.length} artistas, ${trackSeeds.length} canciones y ${genres.length} géneros → ${all.length} candidatos, ${all.filter((c) => c.sound).length} con perfil de sonido${pending ? ` (${pending} calculándose)` : ''}`);
    return result;
  }

  // Apunta lo que se le ha recomendado (no es grave si falla)
  private async markShown(userId: string, names: string[]): Promise<void> {
    const keys = [...new Set(names.map(soundKey))];
    try {
      await this.prisma.$transaction([
        this.prisma.shownRecommendation.createMany({ data: keys.map((artistKey) => ({ userId, artistKey })), skipDuplicates: true }),
        this.prisma.shownRecommendation.updateMany({ where: { userId, artistKey: { in: keys } }, data: { lastShownAt: new Date() } }),
      ]);
    } catch (err) {
      this.logger.warn(`No se ha podido apuntar lo recomendado: ${(err as Error).message}`);
    }
  }

  private async enrich(cands: Candidate[]): Promise<void> {
    await mapLimit(cands, 6, async (c) => {
      const b = await this.lastfm.artistBrief(c.name).catch(() => null);
      if (b) {
        c.listeners = b.listeners;
        c.tags = [...new Set(b.tags.map(canonicalTag))];
      }
    });
  }
}
