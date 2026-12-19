import { BadGatewayException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException, type OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '../generated/prisma/client.js';
import { normalizeName } from '../images/artist-images.service.js';
import { DeezerClient } from '../images/deezer.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { canonicalTag, isGenreTag, isListedGenre, listedGenres } from '../recommendations/scoring.js';
import { ListenBrainzClient, MusicBrainzClient, RestingError, WikidataClient, WikipediaClient } from './clients.js';
import { cuts, mainArtist } from './solo.js';

// Datos musicales públicos. Desde diciembre de 2026 Last.fm solo deja usar su API con una suscripción Pro,
// así que salen de fuentes gratuitas y sin clave:
//  - Deezer: búsqueda, artistas (con su número de fans), canciones, discos, parecidos y la "radio" de un artista.
//  - MusicBrainz: géneros de cada artista y artistas de cada género.
//  - ListenBrainz: canciones populares de un género.
//  - Wikipedia: biografías y descripciones de géneros.
// "listeners" son ahora los fans del artista en Deezer (más o menos 1 por cada 10 oyentes que daba Last.fm).
// Last.fm solo se usa para importar lo que escucha una cuenta de Last.fm, y solo funciona con una clave Pro.
// Las respuestas se guardan en memoria y en la base de datos (tabla api_cache). Si una fuente no responde,
// se usa la última respuesta guardada aunque haya caducado (hasta 30 días).

const LASTFM_API = 'https://ws.audioscrobbler.com/2.0/';
const STALE_MS = 30 * 24 * 60 * 60 * 1000;
const DAY = 86400; // en segundos
const WEEK = 7 * DAY;
const BATCH = 15; // artistas por consulta a MusicBrainz
// Lo máximo que se espera por los géneros de un artista
const MB_WAIT_MS = 6000;
const WD_WAIT_MS = 4000;
const WD_BATCH = 50;

// Géneros de los discos de Deezer (son pocos y generales), con el nombre que usa la web
const DEEZER_GENRES = new Map([
  [132, 'pop'], [116, 'hip-hop'], [122, 'reggaeton'], [152, 'rock'], [113, 'dance'], [165, 'rnb'], [85, 'alternative'], [106, 'electronic'], [466, 'folk'],
  [144, 'reggae'], [129, 'jazz'], [67, 'salsa'], [98, 'classical'], [464, 'metal'], [169, 'soul'], [153, 'blues'], [71, 'cumbia'], [197, 'latin'],
]);
// De dónde han salido los géneros de un artista; null si no ha contestado nadie
type TagSource = 'musicbrainz' | 'wikidata' | 'deezer' | null;

export interface ArtistResult {
  name: string;
  listeners: number;
}
export interface TrackResult {
  name: string;
  artist: string;
  listeners: number;
}
export interface AlbumResult {
  name: string;
  artist: string;
  image: string | null;
}
export interface SearchResults {
  artists: ArtistResult[];
  tracks: TrackResult[];
  albums: AlbumResult[];
  genres: string[];
}
export interface ArtistInfo {
  name: string;
  listeners: number;
  playcount: number;
  url: string;
  bio: string | null;
  tags: string[];
  topTracks: { name: string; listeners: number }[];
  topAlbums: AlbumResult[];
  similar: { name: string; match: number }[];
}

type Json = Record<string, any>;
type Tag = { name: string; count: number };
interface DzArtist {
  id: number;
  name: string;
  fans: number;
  link: string;
}
interface MbArtist {
  mbid: string | null;
  tags: Tag[];
}

// Colaboraciones que se listan como si fueran un artista ("Extremoduro, Albert Pla", "X feat. Y").
// Con "feat.", "ft." o "with" siempre lo son. Con coma, "&", " y " o " x " solo se quitan si alguna de las
// partes ya aparece sola en la misma lista: así "Black Country, New Road" o "Simon & Garfunkel" se quedan.
const FEAT = /\s(feat\.?|ft\.?|featuring|with)\s/i;
const JOIN = /\s*(?:,|&|\s\+\s|\sy\s|\sx\s|\sand\s|\/)\s*/i;

export function withoutCollabs(names: string[], alsoKnown: string[] = []): string[] {
  const known = new Set([...names, ...alsoKnown].map((n) => n.trim().toLowerCase()));
  return names.filter((name) => {
    if (FEAT.test(name)) return false;
    const parts = name.split(JOIN).map((p) => p.trim().toLowerCase()).filter(Boolean);
    // Tres o más nombres completos seguidos ("Harold Budd, Simon Raymonde, Robin Guthrie & Elizabeth Fraser")
    if (parts.length >= 3 && parts.every((p) => p.includes(' '))) return false;
    return parts.length < 2 || !parts.some((p) => p !== name.toLowerCase() && known.has(p));
  });
}

// Título de un disco sin la edición: "Holy Diver (Deluxe Edition)" y "Holy Diver - Remastered 2012" son "Holy Diver"
const EDITION_WORDS = /deluxe|remaster|edition|edición|expanded|anniversary|aniversario|bonus|version|versión|reissue/i;
export function withoutEdition(title: string): string {
  return title
    .replace(/\s+-\s+[^-]*$/, (m) => (EDITION_WORDS.test(m) ? '' : m))
    .replace(/\s*[([][^)\]]*[)\]]\s*$/, (m) => (EDITION_WORDS.test(m) ? '' : m))
    .trim();
}

// Etiquetas de MusicBrainz ordenadas, con la principal valiendo 100
function tagsOf(raw: Json[] | undefined): Tag[] {
  const tags = (raw ?? []).map((t) => ({ name: String(t.name).toLowerCase(), count: Number(t.count) || 0 })).filter((t) => t.count > 0);
  const top = Math.max(1, ...tags.map((t) => t.count));
  return tags.sort((a, b) => b.count - a.count).map((t) => ({ name: t.name, count: Math.round((t.count * 100) / top) }));
}

// Comillas para las búsquedas de MusicBrainz (sintaxis de Lucene)
const quote = (s: string) => `"${s.replace(/[\\"]/g, '\\$&')}"`;

// ¿Es de verdad de ese género? Hay etiquetas puestas en broma o de pasada, así que se exige:
//  1. que el género esté entre sus 5 etiquetas principales con al menos un 40 % del peso de la primera;
//  2. en metal, punk y "-core", que tenga además otra etiqueta de esa familia.
export function isOfGenre(allTags: Tag[], tag: string): boolean {
  const t = tag.toLowerCase();
  const family = /metal|punk|core/.exec(t)?.[0];
  const tags = allTags.filter((x) => isGenreTag(x.name));
  const idx = tags.findIndex((x) => x.name === t || x.name.includes(t));
  let pass = idx >= 0 && idx < 5 && tags[idx].count >= 40;
  if (pass && family) pass = tags.slice(0, 6).some((x, j) => j !== idx && /metal|punk|core|grind|sludge|djent/.test(x.name));
  return pass;
}

@Injectable()
export class MusicService implements OnModuleInit {
  private readonly logger = new Logger('Música');
  private readonly cache = new Map<string, { expires: number; value: unknown }>();
  private readonly lastfmKey: string | undefined;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly deezer: DeezerClient,
    private readonly mb: MusicBrainzClient,
    private readonly lb: ListenBrainzClient,
    private readonly wiki: WikipediaClient,
    private readonly wikidata: WikidataClient,
  ) {
    this.lastfmKey = config.get<string>('LASTFM_API_KEY') || undefined;
  }

  // Al arrancar se borra lo que lleva más de 30 días caducado
  async onModuleInit() {
    await this.prisma.apiCache.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - STALE_MS) } } }).catch(() => undefined);
  }

  // ---- Colaboraciones ----

  private readonly soloCache = new Map<string, { expires: number; value: string }>();

  // El artista principal de "Carolina Durante, Barry B"; los demás nombres se devuelven igual (ver solo.ts).
  // Si el servicio no responde, se deja el nombre como está y no se guarda.
  async solo(name: string): Promise<string> {
    if (cuts(name).length === 0) return name;
    const key = name.trim().toLowerCase();
    const hit = this.soloCache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    try {
      const value =
        (await mainArtist(name, async (n) => {
          const found = await this.dzArtistOrNull(n);
          return found && { name: found.name, listeners: found.fans };
        })) ?? name;
      if (this.soloCache.size > 5000) this.soloCache.clear();
      this.soloCache.set(key, { expires: Date.now() + WEEK * 1000, value });
      return value;
    } catch {
      return name;
    }
  }

  // Lista de artistas sin colaboraciones
  private async onlySolo<T extends { name: string }>(items: T[]): Promise<T[]> {
    const solo = await Promise.all(items.map((i) => this.solo(i.name)));
    return items.filter((i, n) => normalizeName(solo[n]) === normalizeName(i.name));
  }

  // Artistas de una búsqueda: sin copias con muy pocos fans ni colaboraciones. Si una colaboración lleva a un
  // artista que encaja con lo buscado y no ha salido ("carolina dur" → Carolina Durante), se añade.
  private async searchedArtists(query: string, found: ArtistResult[], most: number): Promise<ArtistResult[]> {
    const solo = await Promise.all(found.map((a) => this.solo(a.name)));
    const own = found.filter((a, i) => normalizeName(solo[i]) === normalizeName(a.name) && a.listeners >= most * 0.01);
    const key = normalizeName(query);
    const missing = [...new Set(solo)].filter((n, i, all) => {
      const k = normalizeName(n);
      return (k.includes(key) || (k.length >= 4 && key.includes(k))) && !own.some((a) => normalizeName(a.name) === k) && all.findIndex((x) => normalizeName(x) === k) === i && !found.some((a) => a.name === n);
    });
    const extra = await Promise.all(missing.slice(0, 4).map((n) => this.dzArtistOrNull(n).catch(() => null)));
    const all = [...own, ...extra.flatMap((b) => (b ? [{ name: b.name, listeners: b.fans }] : []))];
    // "Tyler The Creator" y "Tyler, The Creator" son el mismo: se queda el que tiene más fans
    const best = new Map<string, ArtistResult>();
    for (const a of all) {
      const k = normalizeName(a.name) || a.name;
      if (a.listeners > (best.get(k)?.listeners ?? -1)) best.set(k, a);
    }
    const kept = all.filter((a) => best.get(normalizeName(a.name) || a.name) === a);
    const top = Math.max(0, ...kept.map((a) => a.listeners));
    // Primero el que se llama exactamente como lo buscado, luego los grandes
    const exact = (a: ArtistResult) => Number(normalizeName(a.name) === key);
    return kept
      .filter((a) => a.listeners >= top * 0.01)
      .sort((a, b) => exact(b) - exact(a) || Number(b.listeners >= top * 0.2) - Number(a.listeners >= top * 0.2));
  }

  // Canciones o discos a nombre del artista principal, sin repetir
  private async withSolo<T extends { name: string; artist: string }>(items: T[]): Promise<T[]> {
    const names = [...new Set(items.map((i) => i.artist))];
    const solo = new Map(await Promise.all(names.map(async (n): Promise<[string, string]> => [n, await this.solo(n)])));
    const seen = new Set<string>();
    return items.flatMap((i) => {
      const artist = solo.get(i.artist) ?? i.artist;
      const key = `${artist}|${i.name}`.toLowerCase();
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ ...i, artist }];
    });
  }

  // ---- Búsqueda ----

  async search(query: string): Promise<SearchResults> {
    const q = query.trim();
    if (!q) return { artists: [], tracks: [], albums: [], genres: [] };
    const [artists, tracks, albums, genres] = await Promise.all([
      this.cached(`dz:search-artist:${q.toLowerCase()}`, 3600, () => this.deezer.get<Json>('/search/artist', { q, limit: '8' })),
      this.cached(`dz:search-track:${q.toLowerCase()}`, 3600, () => this.deezer.get<Json>('/search/track', { q, limit: '8' })),
      this.cached(`dz:search-album:${q.toLowerCase()}`, 3600, () => this.deezer.get<Json>('/search/album', { q, limit: '6' })),
      this.searchGenres(q).catch(() => [] as string[]),
    ]);
    // Deezer también devuelve artistas parecidos ("dio" → Iron Maiden): solo los que se llaman como lo buscado
    const qKey = normalizeName(q);
    const named = (n: string) => {
      const k = normalizeName(n);
      return !qKey || k.includes(qKey) || (k.length >= 3 && qKey.includes(k));
    };
    this.learnArtists((artists.data ?? []) as Json[]);
    const allArtists = ((artists.data ?? []) as Json[]).map((a) => ({ name: String(a.name), listeners: Number(a.nb_fan) || 0 }));
    const foundArtists = allArtists.some((a) => named(a.name)) ? allArtists.filter((a) => named(a.name)) : allArtists;
    // Quita copias mal escritas o subidas por error cuando hay un resultado mucho mayor. Un artista emergente
    // buscado por su nombre sigue saliendo: es el primero.
    const most = Math.max(0, ...foundArtists.map((a) => a.listeners));
    const solo = new Set(withoutCollabs(foundArtists.map((a) => a.name), [q]));
    const [soloArtists, soloTracks, soloAlbums] = await Promise.all([
      this.searchedArtists(q, foundArtists.filter((a) => solo.has(a.name)), most),
      this.withSolo(((tracks.data ?? []) as Json[]).map((t) => ({ name: String(t.title), artist: String(t.artist?.name ?? ''), listeners: 0 })).filter((t) => t.artist)),
      this.withSolo(
        ((albums.data ?? []) as Json[])
          .filter((a) => a.title && a.artist?.name)
          .map((a) => ({ name: String(a.title), artist: String(a.artist.name), image: (a.cover_xl as string | undefined) ?? null })),
      ),
    ]);
    return {
      artists: soloArtists,
      tracks: soloTracks,
      albums: soloAlbums,
      genres,
    };
  }

  // Géneros con una palabra que empieza por lo buscado ("gaze" no, "shoe" sí; "metal" → "black metal"),
  // de la lista de géneros de MusicBrainz
  private async searchGenres(q: string): Promise<string[]> {
    const lower = q.toLowerCase();
    if (lower.length < 3) return [];
    const all = await this.cached('mb:genres', WEEK, () => this.mb.genres());
    const start = new RegExp(`(^|[\\s/-])${lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
    const matches = all.filter((g) => start.test(g));
    // Primero los de la lista del test, y sin lo que no son géneros
    const found = [...new Set(matches.map(canonicalTag))].filter(isGenreTag).sort((a, b) => Number(b === lower) - Number(a === lower));
    return [...found.filter(isListedGenre), ...found.filter((t) => !isListedGenre(t))].slice(0, 8);
  }

  // ---- Artistas ----

  // El artista de Deezer con ese nombre (sin contar tildes ni mayúsculas) y más fans, o null si no hay
  private async dzArtistOrNull(name: string): Promise<DzArtist | null> {
    const key = normalizeName(name) || name.trim().toLowerCase();
    if (!key) return null;
    return this.cached(`dz:artist:${key}`, WEEK, async () => {
      const data = await this.deezer.get<Json>('/search/artist', { q: name, limit: '10' });
      this.learnArtists((data.data ?? []) as Json[]);
      const best = ((data.data ?? []) as Json[]).filter((a) => (normalizeName(String(a.name)) || String(a.name).toLowerCase()) === key).sort((a, b) => (Number(b.nb_fan) || 0) - (Number(a.nb_fan) || 0))[0];
      return best ? { id: Number(best.id), name: String(best.name), fans: Number(best.nb_fan) || 0, link: String(best.link ?? '') } : null;
    });
  }

  // Las respuestas de Deezer con listas de artistas (parecidos, búsquedas) ya traen sus fans: se apuntan para no
  // tener que buscar luego cada artista uno a uno. Solo en memoria: la lista de la que salen sí está guardada, y al
  // volver a leerla se apuntan otra vez. Con dos artistas del mismo nombre se queda el de más fans, como al buscar.
  private learnArtists(list: Json[]) {
    const expires = Date.now() + WEEK * 1000;
    for (const a of list) {
      if (a.nb_fan === undefined || !a.name || !a.id) continue;
      const key = `dz:artist:${normalizeName(String(a.name)) || String(a.name).trim().toLowerCase()}`;
      const known = this.cache.get(key);
      const fans = Number(a.nb_fan) || 0;
      if (known && known.expires > Date.now() && ((known.value as { v: DzArtist | null }).v?.fans ?? -1) >= fans) continue;
      this.remember(key, { v: { id: Number(a.id), name: String(a.name), fans, link: String(a.link ?? '') } }, expires);
    }
  }

  private async dzArtist(name: string): Promise<DzArtist> {
    const found = await this.dzArtistOrNull(name);
    if (!found) throw new NotFoundException('No hemos encontrado ese artista');
    return found;
  }

  async artist(requested: string): Promise<ArtistInfo> {
    const name = await this.solo(requested);
    const a = await this.dzArtist(name);
    const [tracks, albums, similar, mb, { tags }] = await Promise.all([
      this.dzTop(a, 10),
      this.dzAlbums(a),
      this.dzRelated(a, 9),
      this.artistMb(a.name).catch(() => ({ mbid: null, tags: [] }) as MbArtist),
      this.artistTags(a),
    ]);
    const bio = mb.mbid ? await this.artistBio(mb.mbid).catch(() => null) : null;
    return {
      name: a.name,
      listeners: a.fans,
      playcount: 0,
      url: a.link,
      bio,
      // Los mismos géneros que se pueden elegir en el test (sin países, décadas, etc.)
      tags: listedGenres(tags.map((t) => canonicalTag(t.name))),
      topTracks: tracks.map((t) => ({ name: t, listeners: 0 })),
      topAlbums: albums.slice(0, 8).map((al) => ({ name: al.name, artist: a.name, image: al.image })),
      similar: await this.onlySolo(similar.filter((s) => new Set(withoutCollabs(similar.map((x) => x.name), [a.name])).has(s.name))),
    };
  }

  // Ficha corta: nombre corregido, fans y etiquetas principales
  async artistBrief(name: string): Promise<{ name: string; listeners: number; tags: string[] }> {
    const a = await this.dzArtist(name);
    const { tags } = await this.artistTags(a);
    return { name: a.name, listeners: a.fans, tags: tags.map((t) => t.name) };
  }

  // El artista con ese nombre exacto (sin contar tildes ni mayúsculas) y más fans ("rosalia" → ROSALÍA)
  async findArtist(name: string): Promise<{ name: string; listeners: number } | null> {
    const a = await this.dzArtistOrNull(name);
    return a && { name: a.name, listeners: a.fans };
  }

  // Canciones más escuchadas de un artista en Deezer
  private async dzTop(a: DzArtist, limit: number): Promise<string[]> {
    const data = await this.cached(`dz:top:${a.id}`, DAY, () => this.deezer.get<Json>(`/artist/${a.id}/top`, { limit: '50' }));
    const seen = new Set<string>();
    return ((data.data ?? []) as Json[])
      .map((t) => String(t.title_short || t.title))
      .filter((t) => {
        const k = normalizeName(withoutEdition(t)) || t;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, limit);
  }

  private dzAlbumList(a: DzArtist): Promise<Json> {
    return this.cached(`dz:albums:${a.id}`, DAY, () => this.deezer.get<Json>(`/artist/${a.id}/albums`, { limit: '100' }));
  }

  // Sus discos ordenados por fans, sin repetir ediciones ("Deluxe", "Remastered"...) ni sencillos
  private async dzAlbums(a: DzArtist): Promise<AlbumResult[]> {
    const data = await this.dzAlbumList(a);
    const best = new Map<string, Json>();
    for (const al of (data.data ?? []) as Json[]) {
      if (!al.title || al.record_type === 'single') continue;
      const k = normalizeName(withoutEdition(String(al.title))) || String(al.title);
      if ((Number(al.fans) || 0) > (Number(best.get(k)?.fans) || -1)) best.set(k, al);
    }
    return [...best.values()]
      .sort((x, y) => (Number(y.fans) || 0) - (Number(x.fans) || 0))
      .map((al) => ({ name: withoutEdition(String(al.title)), artist: a.name, image: (al.cover_xl as string | undefined) ?? null }));
  }

  // Artistas parecidos según Deezer; "match" baja con el puesto
  private async dzRelated(a: DzArtist, limit: number): Promise<{ name: string; match: number }[]> {
    const data = await this.cached(`dz:related:${a.id}`, DAY, () => this.deezer.get<Json>(`/artist/${a.id}/related`, { limit: '50' }));
    this.learnArtists((data.data ?? []) as Json[]);
    const all = ((data.data ?? []) as Json[]).map((s) => String(s.name));
    return all.slice(0, limit).map((name, i) => ({ name, match: Math.max(0.05, 1 - i / Math.max(all.length, 10)) }));
  }

  // ---- MusicBrainz: géneros de cada artista ----
  // Se piden de 15 en 15 en una sola consulta (MusicBrainz solo permite una por segundo).

  private readonly mbWaiting = new Map<string, { name: string; stale: MbArtist | null; done: ((v: MbArtist | Error) => void)[] }>();
  private mbTimer: NodeJS.Timeout | null = null;
  private mbBusy = false;

  // MusicBrainz ha fallado hace poco: puede faltar el género de algunos artistas
  get degraded(): boolean {
    return this.mb.troubled;
  }

  private async artistMb(name: string): Promise<MbArtist> {
    const key = `mb:artist:${normalizeName(name) || name.trim().toLowerCase()}`;
    const mem = this.cache.get(key);
    if (mem && mem.expires > Date.now()) return (mem.value as { v: MbArtist }).v;
    const stored = await this.prisma.apiCache.findUnique({ where: { key } }).catch(() => null);
    const storedValue = stored ? (stored.value as unknown as { v: MbArtist }).v : null;
    if (stored && stored.expiresAt.getTime() > Date.now()) {
      this.remember(key, stored.value as Json, stored.expiresAt.getTime());
      return storedValue!;
    }
    return new Promise<MbArtist>((resolve, reject) => {
      // Si tarda demasiado, quien pregunta sigue sin géneros; la respuesta se guarda igual para la próxima vez
      const timer = setTimeout(() => (storedValue ? resolve(storedValue) : reject(new Error('MusicBrainz tarda demasiado'))), MB_WAIT_MS);
      const entry = this.mbWaiting.get(key) ?? { name, stale: storedValue, done: [] };
      entry.done.push((v) => {
        clearTimeout(timer);
        if (v instanceof Error) reject(v);
        else resolve(v);
      });
      this.mbWaiting.set(key, entry);
      this.planMb();
    });
  }

  // De una en una: mientras se espera respuesta se van juntando más artistas para la siguiente consulta
  private planMb() {
    if (this.mbBusy || this.mbTimer || this.mbWaiting.size === 0) return;
    this.mbTimer = setTimeout(() => {
      this.mbTimer = null;
      this.mbBusy = true;
      void this.flushMb().finally(() => {
        this.mbBusy = false;
        this.planMb();
      });
    }, 40);
  }

  private async flushMb() {
    const batch = [...this.mbWaiting.entries()].slice(0, BATCH);
    batch.forEach(([key]) => this.mbWaiting.delete(key));
    try {
      const data = await this.mb.get('/artist', { query: batch.map(([, e]) => `artist:${quote(e.name)}`).join(' OR '), limit: '100' });
      for (const [key, entry] of batch) {
        const target = normalizeName(entry.name) || entry.name.toLowerCase();
        // Con el mismo nombre puede haber varios: se queda el más etiquetado (el conocido)
        const best = ((data.artists ?? []) as Json[])
          .filter((a) => (normalizeName(String(a.name)) || String(a.name).toLowerCase()) === target)
          .map((a) => ({ a, votes: ((a.tags ?? []) as Json[]).reduce((s, t) => s + (Number(t.count) || 0), 0) }))
          .sort((x, y) => y.votes - x.votes)[0]?.a;
        const value: MbArtist = { mbid: (best?.id as string | undefined) ?? null, tags: tagsOf(best?.tags) };
        await this.store(key, { v: value }, best ? WEEK : DAY);
        entry.done.forEach((d) => d(value));
      }
    } catch (err) {
      this.logger.debug(`MusicBrainz: ${(err as Error).message}`);
      for (const [, entry] of batch) entry.done.forEach((d) => d(entry.stale ?? new BadGatewayException('El servicio de música no responde. Prueba de nuevo en un momento.')));
    }
  }

  // ---- Géneros de un artista: MusicBrainz y Wikidata a la vez ----

  // MusicBrainz es el más completo. Si falla, tarda o no tiene géneros, valen los de Wikidata, que se piden al
  // mismo tiempo para no esperar dos veces; y si tampoco, los de sus discos en Deezer.
  private async artistTags(a: DzArtist): Promise<{ tags: Tag[]; source: TagSource }> {
    const backup = Promise.race([this.artistWd(a.id).catch(() => [] as string[]), new Promise<string[]>((r) => setTimeout(() => r([]), WD_WAIT_MS))]);
    const mb = await this.artistMb(a.name).catch(() => null);
    if (mb?.tags.length) return { tags: mb.tags, source: 'musicbrainz' };
    const wd = await backup;
    if (wd.length) return { tags: wd.map((name) => ({ name, count: 100 })), source: 'wikidata' };
    const dz = await this.deezerGenres(a).catch(() => [] as Tag[]);
    return { tags: dz, source: dz.length ? 'deezer' : null };
  }

  private readonly wdWaiting = new Map<number, ((v: string[] | Error) => void)[]>();
  private wdBusy = false;

  // Como con MusicBrainz, los que se piden a la vez van juntos en una consulta
  private async artistWd(id: number): Promise<string[]> {
    return this.cached(`wd:artist:${id}`, WEEK, () =>
      new Promise<string[]>((resolve, reject) => {
        this.wdWaiting.set(id, [...(this.wdWaiting.get(id) ?? []), (v) => (v instanceof Error ? reject(v) : resolve(v))]);
        if (this.wdBusy) return;
        this.wdBusy = true;
        setTimeout(() => void this.flushWd(), 40);
      }),
    );
  }

  private async flushWd() {
    while (this.wdWaiting.size) {
      const batch = [...this.wdWaiting.entries()].slice(0, WD_BATCH);
      batch.forEach(([id]) => this.wdWaiting.delete(id));
      const found = await this.wikidata.genres(batch.map(([id]) => id)).catch((err: Error) => err);
      batch.forEach(([id, done]) => done.forEach((d) => d(found instanceof Error ? found : (found.get(id) ?? []))));
    }
    this.wdBusy = false;
  }

  // Los géneros que más se repiten en sus discos
  private async deezerGenres(a: DzArtist): Promise<Tag[]> {
    const data = await this.dzAlbumList(a);
    const counts = new Map<string, number>();
    for (const al of (data.data ?? []) as Json[]) {
      const tag = DEEZER_GENRES.get(Number(al.genre_id));
      if (tag) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return tagsOf([...counts].map(([name, count]) => ({ name, count }))).filter((t) => t.count >= 30).slice(0, 3);
  }

  // Biografía de Wikipedia (en español si existe), a través del enlace a Wikidata de MusicBrainz
  private async artistBio(mbid: string): Promise<string | null> {
    return this.cached(`wiki:artist:${mbid}`, WEEK, async () => {
      const data = await this.mb.get(`/artist/${mbid}`, { inc: 'url-rels' });
      const wikidata = ((data.relations ?? []) as Json[]).find((r) => r.type === 'wikidata')?.url?.resource as string | undefined;
      const qid = wikidata?.split('/').pop();
      if (!qid) return null;
      const links = await this.wiki.sitelinks(qid);
      const page = (links.es && (await this.wiki.summary('es', links.es))) || (links.en && (await this.wiki.summary('en', links.en))) || null;
      return page?.extract ?? null;
    });
  }

  // Deja solo los artistas que de verdad son de ese género (ver isOfGenre). Los que no se han podido
  // comprobar se quedan: la lista de la que vienen ya es de ese género.
  async onlyGenreArtists(names: string[], tag: string): Promise<string[]> {
    const found = await Promise.all(names.map((n) => this.dzArtist(n).then((a) => this.artistTags(a)).catch(() => null)));
    const t = tag.toLowerCase();
    return names.filter((_, i) => {
      const f = found[i];
      // Los géneros de Deezer son demasiado generales para descartar a nadie
      if (!f || f.source === null || f.source === 'deezer') return true;
      return f.source === 'wikidata' ? f.tags.some((x) => canonicalTag(x.name).includes(t)) : isOfGenre(f.tags, tag);
    });
  }

  // ---- Consultas que usa el motor de recomendaciones ----

  async similarArtists(requested: string, limit = 30): Promise<{ name: string; match: number }[]> {
    const a = await this.dzArtist(await this.solo(requested));
    const all = await this.dzRelated(a, limit);
    const solo = new Set(withoutCollabs(all.map((s) => s.name), [a.name]));
    return this.onlySolo(all.filter((s) => solo.has(s.name)));
  }

  // Artistas de un género por relevancia en MusicBrainz (página 1 = los más etiquetados), ya comprobados
  // Si MusicBrainz no responde y no hay nada guardado, los de las canciones populares del género en ListenBrainz.
  async tagArtistsPage(tag: string, page: number, limit: number): Promise<string[]> {
    let found: { name: string; tags: Tag[] }[];
    try {
      found = await this.tagArtists(tag, page, limit);
    } catch (err) {
      if (page !== 1) throw err;
      const names = [...new Set((await this.tagTopTracks(tag, 40)).map((t) => t.artist))].slice(0, limit);
      if (names.length === 0) throw err;
      return this.genreSolo(names);
    }
    return this.genreSolo(found.filter((a) => isOfGenre(a.tags, tag)).map((a) => a.name));
  }

  // Página 1: de los 100 más relevantes, los que más gente ha etiquetado con ese género (los conocidos).
  // Las demás páginas, en el orden de MusicBrainz (cada vez menos conocidos: ahí salen los emergentes).
  private async tagArtists(tag: string, page: number, limit: number): Promise<{ name: string; tags: Tag[] }[]> {
    const t = tag.toLowerCase();
    const found = await this.cached(`mb:tag-artists:${t}:${page}:${limit}`, WEEK, async () => {
      const first = page === 1;
      const data = await this.mb.get('/artist', { query: `tag:${quote(t)}`, limit: String(first ? 100 : Math.min(100, limit)), offset: String((page - 1) * limit) });
      const all = ((data.artists ?? []) as Json[]).map((a) => ({
        name: String(a.name),
        mbid: String(a.id),
        tags: tagsOf(a.tags),
        votes: Number(((a.tags ?? []) as Json[]).find((x) => String(x.name).toLowerCase() === t)?.count) || 0,
      }));
      return (first ? all.sort((a, b) => b.votes - a.votes).slice(0, limit) : all).map(({ votes: _, ...a }) => a);
    });
    // Ya se saben sus etiquetas: se apuntan para no volver a pedirlas
    for (const a of found) this.remember(`mb:artist:${normalizeName(a.name) || a.name.toLowerCase()}`, { v: { mbid: a.mbid, tags: a.tags } }, Date.now() + WEEK * 1000);
    return found;
  }

  async tagTopArtists(tag: string, limit = 40): Promise<string[]> {
    return this.tagArtistsPage(tag, 1, limit);
  }

  // Artistas comprobados de un género, sin colaboraciones
  private async genreSolo(names: string[]): Promise<string[]> {
    return (await this.onlySolo(withoutCollabs(names).map((name) => ({ name })))).map((a) => a.name);
  }

  // Artistas de una etiqueta sin comprobar el género (las de idioma: "spanish", "j-pop"...)
  async tagArtistNames(tag: string, limit = 60): Promise<string[]> {
    return this.genreSolo((await this.tagArtists(tag, 1, limit)).map((a) => a.name));
  }

  // Artistas más conocidos de un género para el test (12, ya comprobados)
  async genreArtists(tag: string): Promise<{ artists: string[] }> {
    return { artists: (await this.tagArtistsPage(tag, 1, 30)).slice(0, 12) };
  }

  // Canciones parecidas a una canción: la "radio" de Deezer de su artista, sin el propio artista
  async similarTracks(requested: string, _track: string, limit = 40): Promise<{ name: string; artist: string; match: number }[]> {
    const a = await this.dzArtist(await this.solo(requested));
    const data = await this.cached(`dz:radio:${a.id}`, DAY, () => this.deezer.get<Json>(`/artist/${a.id}/radio`, { limit: '100' }));
    const all = ((data.data ?? []) as Json[])
      .map((t) => ({ name: String(t.title_short || t.title), artist: String(t.artist?.name ?? '') }))
      .filter((t) => t.name && t.artist && normalizeName(t.artist) !== normalizeName(a.name))
      .slice(0, limit);
    return this.withSolo(all.map((t, i) => ({ ...t, match: Math.max(0.05, 1 - i / Math.max(all.length, 10)) })));
  }

  // Títulos de sus canciones (para saber en qué idioma canta)
  async trackTitles(name: string): Promise<string[]> {
    return this.dzTop(await this.dzArtist(name), 50);
  }

  async topTracks(name: string, limit = 10): Promise<string[]> {
    return this.dzTop(await this.dzArtist(name), Math.min(limit, 10));
  }

  async topTrack(name: string): Promise<string | null> {
    return (await this.topTracks(name, 1))[0] ?? null;
  }

  async topAlbums(name: string, limit = 3): Promise<AlbumResult[]> {
    const a = await this.dzArtist(name);
    return (await this.dzAlbums(a)).slice(0, limit).map((al) => ({ ...al, artist: name }));
  }

  // ---- Discos y canciones ----

  // Ficha de un disco: canciones, géneros, fans, fecha y sello (Deezer) y descripción (Wikipedia)
  async albumInfo(artist: string, album: string) {
    const found = await this.cached(`dz:album:${normalizeName(artist)}:${normalizeName(album)}`, DAY, async () => {
      // La búsqueda avanzada de Deezer (artist:"…" album:"…") falla con discos que sí tiene: se busca en texto libre
      const search = await this.deezer.get<Json>('/search/album', { q: `${artist} ${album}`, limit: '25' });
      const target = normalizeName(withoutEdition(album));
      const candidates = ((search.data ?? []) as Json[]).filter((a) => normalizeName(String(a.artist?.name ?? '')) === normalizeName(artist));
      // Primero el título exacto y, entre esos, el de menos canciones (las reediciones añaden extras); luego otra edición
      const fewest = (list: Json[]) => list.sort((x, y) => (Number(x.nb_tracks) || 99) - (Number(y.nb_tracks) || 99))[0];
      const pick =
        fewest(candidates.filter((a) => normalizeName(String(a.title)) === normalizeName(album))) ??
        fewest(candidates.filter((a) => normalizeName(withoutEdition(String(a.title))) === target)) ??
        null;
      return pick ? this.deezer.get<Json>(`/album/${pick.id}`) : null;
    });
    if (!found) throw new NotFoundException('No hemos encontrado ese disco');
    const name = withoutEdition(String(found.title));
    const albumArtist = await this.solo(String(found.artist?.name ?? artist));
    return {
      name,
      artist: albumArtist,
      image: (found.cover_xl as string | undefined) ?? null,
      listeners: Number(found.fans) || 0,
      playcount: 0,
      tags: listedGenres(((found.genres?.data ?? []) as Json[]).map((g) => String(g.name).toLowerCase())),
      description: await this.albumDescription(albumArtist, name).catch(() => null),
      releaseDate: (found.release_date as string | undefined) || null,
      label: (found.label as string | undefined) || null,
      tracks: ((found.tracks?.data ?? []) as Json[]).map((t) => ({ name: String(t.title_short || t.title), duration: Number(t.duration) || 0 })),
    };
  }

  // Descripción del disco en Wikipedia (en español si existe). Solo vale una página que hable de ese disco
  // de ese artista: con el título del disco, el nombre del artista y la palabra "álbum" (o "album", "EP").
  private async albumDescription(artist: string, album: string): Promise<string | null> {
    return this.cached(`wiki:album:${normalizeName(artist)}:${normalizeName(album)}`, WEEK, async () => {
      const albumKey = normalizeName(album);
      const artistKey = normalizeName(artist);
      for (const [lang, hint, kind] of [
        ['es', 'álbum de', /(?<!\p{L})(álbum|disco|EP|recopilatorio)(?!\p{L})/iu],
        ['en', 'album by', /(?<!\p{L})(album|EP|compilation)(?!\p{L})/iu],
      ] as const) {
        const title = await this.wiki.search(lang, `${album} ${hint} ${artist}`);
        // El título de la página empieza por el del disco ("Nevermind", "Nevermind (álbum)"; no "Classic Albums: Nirvana - Nevermind")
        if (!title || !albumKey || !normalizeName(title).startsWith(albumKey)) continue;
        const page = await this.wiki.summary(lang, title);
        const text = `${page?.description ?? ''} ${page?.extract ?? ''}`;
        // La canción que da nombre al disco ("Holy Diver es el primer sencillo… de su álbum Holy Diver") no vale
        const first = (page?.extract ?? '').split(/\.\s/)[0];
        const song = first.search(/(?<!\p{L})(sencillo|canción|single|song)(?!\p{L})/iu);
        const isAlbum = first.search(kind);
        if (song >= 0 && (isAlbum < 0 || song < isAlbum)) continue;
        if (page && kind.test(text) && normalizeName(text).includes(artistKey)) return page.extract;
      }
      return null;
    });
  }

  // Comprueba que una canción existe (con el nombre corregido). "listeners" es su popularidad en Deezer.
  async trackInfo(artist: string, track: string): Promise<{ name: string; artist: string; listeners: number }> {
    const found = await this.cached(`dz:track:${normalizeName(artist)}:${normalizeName(track)}`, DAY, async () => {
      const search = await this.deezer.get<Json>('/search/track', { q: `${artist} ${track}`, limit: '25' });
      const byArtist = ((search.data ?? []) as Json[]).filter((x) => normalizeName(String(x.artist?.name ?? '')) === normalizeName(artist));
      const t = byArtist.find((x) => normalizeName(String(x.title_short || x.title)) === normalizeName(track)) ?? byArtist.find((x) => normalizeName(withoutEdition(String(x.title))) === normalizeName(withoutEdition(track)));
      return t ? { name: String(t.title_short || t.title), artist: String(t.artist.name), rank: Number(t.rank) || 0 } : null;
    });
    if (!found) throw new NotFoundException('No hemos encontrado esa canción');
    return { name: found.name, artist: await this.solo(found.artist), listeners: found.rank };
  }

  // ---- Página de un género ----

  // Descripción del género en Wikipedia (en español si existe)
  async tagDescription(tag: string): Promise<string | null> {
    return this.cached(`wiki:genre:${tag.toLowerCase()}`, WEEK, async () => {
      for (const [lang, hint, ok] of [
        ['es', 'género musical', /g[ée]nero|estilo|m[úu]sica/i],
        ['en', 'music genre', /genre|style|music/i],
      ] as const) {
        const title = await this.wiki.search(lang, `${tag} ${hint}`);
        const page = title ? await this.wiki.summary(lang, title) : null;
        if (page && ok.test(`${page.description} ${page.extract.slice(0, 200)}`)) return page.extract;
      }
      return null;
    });
  }

  // Canciones populares de un género (ListenBrainz), como mucho 2 por artista
  async tagTopTracks(tag: string, limit: number): Promise<{ name: string; artist: string }[]> {
    const t = tag.toLowerCase();
    const tracks = await this.cached(`lb:tag-tracks:${t}:${limit}`, WEEK, async () => {
      const radio = await this.lb.get('/lb-radio/tags', { tag: t, operator: 'or', pop_begin: '60', pop_end: '100', count: String(Math.min(100, limit * 3)) });
      const ids = ((Array.isArray(radio) ? radio : []) as Json[]).map((r) => String(r.recording_mbid ?? '')).filter(Boolean);
      const out: { name: string; artist: string }[] = [];
      for (let i = 0; i < ids.length; i += 25) {
        const meta = await this.lb.get('/metadata/recording/', { recording_mbids: ids.slice(i, i + 25).join(','), inc: 'artist' });
        for (const m of Object.values(meta) as Json[]) {
          const name = String(m.recording?.name ?? '');
          const artist = String(m.artist?.artists?.[0]?.name ?? m.artist?.name ?? '');
          if (name && artist) out.push({ name, artist });
        }
      }
      return out;
    });
    const perArtist = new Map<string, number>();
    const kept = tracks.filter((x) => {
      const k = normalizeName(x.artist);
      perArtist.set(k, (perArtist.get(k) ?? 0) + 1);
      return (perArtist.get(k) ?? 0) <= 2;
    });
    return (await this.withSolo(kept)).slice(0, limit);
  }

  // Discos de un género: el disco con más fans de cada uno de sus artistas más conocidos (con portada de Deezer)
  async tagTopAlbums(tag: string, limit: number): Promise<AlbumResult[]> {
    const names = await this.tagArtistsPage(tag, 1, Math.max(limit, 30));
    const albums = await Promise.all(names.map((n) => this.topAlbums(n, 1).catch(() => [] as AlbumResult[])));
    return albums.flat().slice(0, limit);
  }

  // ---- Importar gustos desde una cuenta de Last.fm (necesita una clave de Last.fm con Pro) ----

  // Lo más escuchado de una cuenta de Last.fm. Son datos de una persona: no se guardan en ninguna caché.
  async userTop(user: string, period: string) {
    const [artists, tracks] = await Promise.all([this.lastfmUser('user.getTopArtists', { user, period, limit: '40' }), this.lastfmUser('user.getTopTracks', { user, period, limit: '25' })]);
    const list = (v: unknown) => (v === undefined ? [] : Array.isArray(v) ? (v as Json[]) : [v as Json]);
    const all = list(artists.topartists?.artist).map((a) => ({ name: a.name as string, plays: Number(a.playcount) || 0 }));
    const solo = new Set(withoutCollabs(all.map((a) => a.name)));
    return {
      artists: (await this.onlySolo(all.filter((a) => solo.has(a.name)))).slice(0, 25),
      tracks: await this.withSolo(
        list(tracks.toptracks?.track)
          .map((t) => ({ name: t.name as string, artist: (t.artist?.name ?? '') as string, plays: Number(t.playcount) || 0 }))
          .filter((t) => t.name && t.artist),
      ),
    };
  }

  // Sus canciones más escuchadas, con el número de veces. Página a página y sin caché: son datos de una persona.
  async userTracks(user: string, period: string, max: number): Promise<{ name: string; artistName: string; plays: number }[]> {
    const out: { name: string; artistName: string; plays: number }[] = [];
    const limit = 500;
    for (let page = 1; out.length < max; page++) {
      const data = await this.lastfmUser('user.getTopTracks', { user, period, limit: String(limit), page: String(page) });
      const raw = data.toptracks?.track;
      const rows = (raw === undefined ? [] : Array.isArray(raw) ? raw : [raw]) as Json[];
      out.push(
        ...rows
          .map((t) => ({ name: String(t.name ?? '').trim(), artistName: String(t.artist?.name ?? '').trim(), plays: Number(t.playcount) || 0 }))
          .filter((t) => t.name && t.artistName && t.plays > 0),
      );
      if (rows.length < limit || page >= (Number(data.toptracks?.['@attr']?.totalPages) || 1)) break;
    }
    return out.slice(0, max);
  }

  private async lastfmUser(method: string, params: Record<string, string>): Promise<Json> {
    if (!this.lastfmKey) throw new ServiceUnavailableException('Importar desde Last.fm no está disponible: falta la clave de Last.fm.');
    const url = new URL(LASTFM_API);
    url.search = new URLSearchParams({ method, ...params, api_key: this.lastfmKey, format: 'json' }).toString();
    let data: Json;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'MussicSonnar/0.1' } });
      data = (await res.json()) as Json;
    } catch (err) {
      this.logger.warn(`Last.fm ${method}: ${(err as Error).message}`);
      throw new BadGatewayException('Last.fm no responde. Prueba de nuevo en un momento.');
    }
    if (!data.error) return data;
    if (data.error === 6) throw new NotFoundException('No existe ninguna cuenta de Last.fm con ese nombre');
    // 17: el usuario ha ocultado lo que escucha
    if (data.error === 17) throw new ForbiddenException('Esa cuenta tiene oculto lo que escucha. Puede cambiarlo en los ajustes de privacidad de Last.fm.');
    // 33: desde diciembre de 2026 Last.fm pide que la clave sea de una cuenta con Pro
    if (data.error === 33) throw new ServiceUnavailableException('Last.fm ya no deja importar sin una suscripción Pro. Importa desde Spotify, Apple Music, YouTube Music o una lista.');
    this.logger.warn(`Last.fm ${method}: error ${data.error} ${data.message}`);
    throw new BadGatewayException('No se han podido cargar los datos de Last.fm. Prueba de nuevo en un momento.');
  }

  // ---- Caché ----

  // Devuelve lo guardado si no ha caducado; si no, lo pide. Si la fuente falla, usa lo caducado.
  // Los errores HTTP (404...) se lanzan tal cual. Se guarda envuelto ({ v }) para poder guardar también null.
  private async cached<T>(key: string, ttlSeconds: number, fetcher: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && hit.expires > Date.now()) return (hit.value as { v: T }).v;
    const stored = await this.prisma.apiCache.findUnique({ where: { key } }).catch(() => null);
    if (stored && stored.expiresAt.getTime() > Date.now()) {
      this.remember(key, stored.value as Json, stored.expiresAt.getTime());
      return (stored.value as { v: T }).v;
    }
    let value: T;
    try {
      value = await fetcher();
    } catch (err) {
      if (err instanceof HttpException) throw err;
      if (!(err instanceof RestingError)) this.logger.warn(`${key}: ${(err as Error).message}${stored ? ' (se usa lo guardado)' : ''}`);
      if (stored) return (stored.value as { v: T }).v;
      throw new BadGatewayException('El servicio de música no responde. Prueba de nuevo en un momento.');
    }
    await this.store(key, { v: value }, ttlSeconds);
    return value;
  }

  // Guardarlo es opcional: si falla, la respuesta vale igual
  private async store(key: string, value: Json, ttlSeconds: number) {
    const expires = Date.now() + ttlSeconds * 1000;
    this.remember(key, value, expires);
    const row = { value: value as Prisma.InputJsonObject, expiresAt: new Date(expires) };
    await this.prisma.apiCache.upsert({ where: { key }, create: { key, ...row }, update: row }).catch((err: Error) => this.logger.warn(`No se ha podido guardar ${key}: ${err.message}`));
  }

  private remember(key: string, value: Json, expires: number) {
    if (this.cache.size > 5000) this.cache.clear();
    this.cache.set(key, { expires, value });
  }
}
