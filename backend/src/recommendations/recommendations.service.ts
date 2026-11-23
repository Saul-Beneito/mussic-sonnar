import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PreviewsService } from '../images/previews.service.js';
import { LastfmService } from '../lastfm/lastfm.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { firstClause, isGenreTag, rank, rankTracks, trackKey, type Candidate, type TrackRecommendation, type Mode, type Recommendation } from './scoring.js';

// Recomendaciones a partir de los gustos y favoritos del usuario (Fase 3, primera versión):
// 1. Semillas: tus artistas (de gustos, canciones y favoritos) y tus géneros.
// 2. Candidatos: artistas similares de cada semilla y los más escuchados de cada género.
//    Para "fuera de mi zona", también los de géneros vecinos que no están en tu perfil.
// 3. Se piden oyentes y etiquetas de los mejores candidatos y se puntúan en los tres modos.

export interface RecommendationsResult {
  empty: boolean;
  profile: { artists: number; tracks: number; genres: number; likes: number };
  defaultMode: Mode;
  modes: Record<Mode, Recommendation[]>;
  tracks: TrackRecommendation[];
  albums: { name: string; artist: string; image: string | null; reason: string }[];
}

const MAX_SEEDS = 10;
const MAX_TRACK_SEEDS = 6;
const ARTISTS_PER_MODE = 18;
const TRACKS = 20;
const ALBUMS = 12;
const MAX_GENRES = 5;
const POOL = 60;
const CACHE_MS = 30 * 60 * 1000;

const lower = (s: string) => s.trim().toLowerCase();

// Ejecuta como mucho `limit` llamadas a la vez (Last.fm limita la frecuencia)
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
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
  ) {}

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
    const prefs = (user.preferences ?? {}) as { mode?: Mode; emerging?: number };
    const defaultMode: Mode = prefs.mode ?? 'descubrimiento';
    const emerging = prefs.emerging ?? 30;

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
      return { empty: true, profile, defaultMode, modes: emptyModes, tracks: [], albums: [] };
    }

    const cacheKey = createHash('sha256')
      .update(JSON.stringify([userId, seeds, trackSeeds, genres, emerging, defaultMode, favorites.length, dislikes.map((d) => d.id)]))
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
    const profileTags = new Set([...genres, ...seedBriefs.flatMap((b) => b.tags.slice(0, 4))]);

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

    // 3. Fichas de los mejores candidatos
    const pre = (c: Candidate) => Math.max(0, ...c.links.map((l) => l.match)) + 0.25 * c.links.length + (c.genreHits.length ? 0.5 : 0);
    const best = [...pool.values()].sort((a, b) => pre(b) - pre(a)).slice(0, POOL);
    await this.enrich(best);

    // Géneros vecinos: etiquetas frecuentes entre los candidatos que no están en tu perfil
    const counts = new Map<string, number>();
    best.flatMap((c) => c.tags.slice(0, 5)).filter((t) => !profileTags.has(t) && isGenreTag(t))
      .forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1));
    const neighbors = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([t]) => t);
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

    const opts = { emerging, userGenres, profileTags, limit: ARTISTS_PER_MODE };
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

    const result = { empty: false, profile, defaultMode, modes, tracks, albums };
    if (this.cache.size > 500) this.cache.clear();
    this.cache.set(cacheKey, { expires: Date.now() + CACHE_MS, value: result });
    this.logger.log(`${seedBriefs.length} artistas, ${trackSeeds.length} canciones y ${genres.length} géneros → ${all.length} candidatos`);
    return result;
  }

  private async enrich(cands: Candidate[]): Promise<void> {
    await mapLimit(cands, 6, async (c) => {
      const b = await this.lastfm.artistBrief(c.name).catch(() => null);
      if (b) {
        c.listeners = b.listeners;
        c.tags = b.tags;
      }
    });
  }
}
