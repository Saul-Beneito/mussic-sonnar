import { BadGatewayException, ForbiddenException, Injectable, Logger, NotFoundException, type OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '../generated/prisma/client.js';
import { normalizeName } from '../images/artist-images.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { canonicalTag, isGenreTag, isListedGenre, listedGenres } from '../recommendations/scoring.js';
import { cuts, mainArtist } from './solo.js';

// Cliente de la API de Last.fm (solo lectura, con la API key; no usa el shared secret).
// Guarda las respuestas en memoria y en la base de datos (tabla api_cache) para no repetir llamadas.
// Si Last.fm no responde, se usa la última respuesta guardada aunque haya caducado (hasta 30 días).

const API = 'https://ws.audioscrobbler.com/2.0/';
const STALE_MS = 30 * 24 * 60 * 60 * 1000;
const WEEK = 7 * 86400; // en segundos
const NOT_FOUND: Record<string, string> = {
  album: 'No hemos encontrado ese disco',
  track: 'No hemos encontrado esa canción',
  user: 'No existe ninguna cuenta de Last.fm con ese nombre',
};
// Imagen genérica (una estrella) que Last.fm devuelve cuando no tiene foto
const PLACEHOLDER = '2a96cbd8b46e442fc41c2b86b821562f';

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

type Img = { '#text': string; size: string }[] | undefined;
type Json = Record<string, any>;

function image(images: Img): string | null {
  const url = images?.find((i) => i.size === 'extralarge')?.['#text'] || images?.at(-1)?.['#text'];
  return url && !url.includes(PLACEHOLDER) ? url : null;
}

// Last.fm a veces devuelve un objeto suelto en vez de una lista cuando solo hay un resultado
function list<T>(value: T | T[] | undefined): T[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
}

// Colaboraciones que Last.fm lista como si fueran un artista ("Extremoduro, Albert Pla", "X feat. Y").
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

function cleanBio(html: string | undefined): string | null {
  if (!html) return null;
  const text = html
    .replace(/<a [^>]*>Read more on Last\.fm<\/a>\.?/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 0 ? text : null;
}

@Injectable()
export class LastfmService implements OnModuleInit {
  private readonly logger = new Logger('Last.fm');
  private readonly cache = new Map<string, { expires: number; value: unknown }>();
  private readonly apiKey: string | undefined;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.apiKey = config.get<string>('LASTFM_API_KEY') || undefined;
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
          const brief = await this.artistBrief(n).catch((err: unknown) => {
            if (err instanceof NotFoundException) return null;
            throw err;
          });
          // "Barry B." o "BarryB" son copias casi sin oyentes de Barry B: se mira el bueno
          if (brief && brief.listeners >= 1000) return brief;
          const found = await this.findArtist(n);
          return found && found.listeners > (brief?.listeners ?? 0) ? found : brief;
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

  // Artistas de una búsqueda: sin copias mal escritas ni colaboraciones. Si una colaboración lleva a un artista
  // que encaja con lo buscado y no ha salido ("carolina dur" → Carolina Durante), se añade.
  private async searchedArtists(query: string, found: ArtistResult[], most: number): Promise<ArtistResult[]> {
    const solo = await Promise.all(found.map((a) => this.solo(a.name)));
    const own = found.filter((a, i) => normalizeName(solo[i]) === normalizeName(a.name) && a.listeners >= most * 0.01);
    const key = normalizeName(query);
    const missing = [...new Set(solo)].filter((n, i, all) => {
      const k = normalizeName(n);
      return (k.includes(key) || (k.length >= 4 && key.includes(k))) && !own.some((a) => normalizeName(a.name) === k) && all.findIndex((x) => normalizeName(x) === k) === i && !found.some((a) => a.name === n);
    });
    const extra = await Promise.all(missing.slice(0, 4).map((n) => this.artistBrief(n).catch(() => null)));
    const all = [...own, ...extra.flatMap((b) => (b ? [{ name: b.name, listeners: b.listeners }] : []))];
    // "Tyler The Creator" y "Tyler, The Creator" son el mismo: se queda el más escuchado
    const best = new Map<string, ArtistResult>();
    for (const a of all) {
      const k = normalizeName(a.name) || a.name;
      if (a.listeners > (best.get(k)?.listeners ?? -1)) best.set(k, a);
    }
    const kept = all.filter((a) => best.get(normalizeName(a.name) || a.name) === a);
    const top = Math.max(0, ...kept.map((a) => a.listeners));
    return kept.filter((a) => a.listeners >= top * 0.01).sort((a, b) => Number(b.listeners >= top * 0.2) - Number(a.listeners >= top * 0.2));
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

  // Al arrancar se borra lo que lleva más de 30 días caducado
  async onModuleInit() {
    await this.prisma.apiCache.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - STALE_MS) } } }).catch(() => undefined);
  }

  async search(query: string): Promise<SearchResults> {
    const q = query.trim();
    if (!q) return { artists: [], tracks: [], albums: [], genres: [] };
    const [artists, tracks, albums, genres] = await Promise.all([
      this.call('artist.search', { artist: q, limit: '8' }, 3600),
      this.call('track.search', { track: q, limit: '8' }, 3600),
      this.call('album.search', { album: q, limit: '6' }, 3600),
      this.searchGenres(q),
    ]);
    const foundArtists = list<Json>(artists.results?.artistmatches?.artist).map((a) => ({
      name: a.name as string,
      listeners: Number(a.listeners) || 0,
    }));
    // Quita copias mal escritas o subidas por error ("radıohead", 117 oyentes) cuando hay un resultado
    // mucho mayor. Un artista emergente buscado por su nombre sigue saliendo: es el primero.
    const most = Math.max(0, ...foundArtists.map((a) => a.listeners));
    const solo = new Set(withoutCollabs(foundArtists.map((a) => a.name), [q]));
    const [soloArtists, soloTracks, soloAlbums] = await Promise.all([
      this.searchedArtists(q, foundArtists.filter((a) => solo.has(a.name)), most),
      this.withSolo(
        list<Json>(tracks.results?.trackmatches?.track).map((t) => ({
          name: t.name as string,
          artist: t.artist as string,
          listeners: Number(t.listeners) || 0,
        })),
      ),
      this.withSolo(
        list<Json>(albums.results?.albummatches?.album)
          .filter((a) => a.name && a.name !== '(null)')
          .map((a) => ({ name: a.name as string, artist: a.artist as string, image: image(a.image) })),
      ),
    ]);
    return {
      artists: soloArtists,
      tracks: soloTracks,
      albums: soloAlbums,
      // En Last.fm la gente etiqueta a los grupos con su propio nombre: eso no es un género
      genres: genres.filter((g) => !foundArtists.some((a) => a.name.toLowerCase() === g)),
    };
  }

  async artist(requested: string): Promise<ArtistInfo> {
    const name = await this.solo(requested);
    const params = { artist: name, autocorrect: '1' };
    const [info, infoEs, tracks, albums, similar] = await Promise.all([
      this.call('artist.getInfo', params, 86400),
      this.call('artist.getInfo', { ...params, lang: 'es' }, 86400).catch(() => ({}) as Json),
      this.call('artist.getTopTracks', { ...params, limit: '10' }, 86400),
      this.call('artist.getTopAlbums', { ...params, limit: '8' }, 86400),
      this.call('artist.getSimilar', { ...params, limit: '9' }, 86400),
    ]);
    const a = info.artist as Json;
    return {
      name: a.name,
      listeners: Number(a.stats?.listeners) || 0,
      playcount: Number(a.stats?.playcount) || 0,
      url: a.url,
      // Biografía en español si existe; si no, en inglés
      bio: cleanBio(infoEs.artist?.bio?.summary) ?? cleanBio(a.bio?.summary),
      // Los mismos géneros que se pueden elegir en el test (sin países, décadas ni "seen live")
      tags: listedGenres(list<Json>(a.tags?.tag).map((t) => String(t.name))),
      topTracks: list<Json>(tracks.toptracks?.track).map((t) => ({ name: t.name, listeners: Number(t.listeners) || 0 })),
      topAlbums: list<Json>(albums.topalbums?.album)
        .filter((al) => al.name && al.name !== '(null)')
        .map((al) => ({ name: al.name, artist: a.name, image: image(al.image) })),
      similar: await this.onlySolo(
        (() => {
          const all = list<Json>(similar.similarartists?.artist).map((s) => ({ name: s.name as string, match: Number(s.match) || 0 }));
          const solo = new Set(withoutCollabs(all.map((s) => s.name), [a.name]));
          return all.filter((s) => solo.has(s.name));
        })(),
      ),
    };
  }

  // ---- Consultas que usa el motor de recomendaciones (todas en caché 24 h) ----

  async similarArtists(requested: string, limit = 30): Promise<{ name: string; match: number }[]> {
    const name = await this.solo(requested);
    const data = await this.call('artist.getSimilar', { artist: name, autocorrect: '1', limit: String(limit) }, 86400);
    const all = list<Json>(data.similarartists?.artist).map((a) => ({ name: a.name as string, match: Number(a.match) || 0 }));
    const solo = new Set(withoutCollabs(all.map((a) => a.name), [name]));
    return this.onlySolo(all.filter((a) => solo.has(a.name)));
  }

  async tagTopArtists(tag: string, limit = 40): Promise<string[]> {
    const data = await this.call('tag.getTopArtists', { tag, limit: String(limit) }, 86400);
    return this.genreSolo(list<Json>(data.topartists?.artist).map((a) => a.name as string), tag);
  }

  // Artistas comprobados de un género, sin colaboraciones
  private async genreSolo(names: string[], tag: string): Promise<string[]> {
    const ok = await this.onlyGenreArtists(withoutCollabs(names), tag);
    return (await this.onlySolo(ok.map((name) => ({ name })))).map((a) => a.name);
  }

  // Ficha corta: nombre corregido, oyentes y etiquetas principales
  async artistBrief(name: string): Promise<{ name: string; listeners: number; tags: string[] }> {
    const data = await this.call('artist.getInfo', { artist: name, autocorrect: '1' }, 86400);
    const a = data.artist as Json;
    return {
      name: a.name,
      listeners: Number(a.stats?.listeners) || 0,
      tags: list<Json>(a.tags?.tag).map((t) => String(t.name).toLowerCase()),
    };
  }

  // Ficha de un álbum: canciones, descripción (en español si existe), etiquetas y oyentes
  async albumInfo(artist: string, album: string) {
    let params = { artist, album, autocorrect: '1' };
    let found: Json;
    try {
      found = await this.call('album.getInfo', params, 86400);
    } catch (err) {
      // Un disco a medias está en Last.fm a nombre de los dos: se busca ese nombre
      const joint = err instanceof NotFoundException ? await this.jointAlbumArtist(artist, album) : null;
      if (!joint) throw err;
      params = { ...params, artist: joint };
      found = await this.call('album.getInfo', params, 86400);
    }
    const [info, infoEs] = await Promise.all([
      Promise.resolve(found),
      this.call('album.getInfo', { ...params, lang: 'es' }, 86400).catch(() => ({}) as Json),
    ]);
    const a = info.album as Json;
    return {
      name: a.name as string,
      artist: await this.solo(a.artist as string),
      image: image(a.image),
      listeners: Number(a.listeners) || 0,
      playcount: Number(a.playcount) || 0,
      tags: listedGenres(list<Json>(a.tags?.tag).map((t) => String(t.name))),
      description: cleanBio(infoEs.album?.wiki?.summary) ?? cleanBio(a.wiki?.summary),
      tracks: list<Json>(a.tracks?.track).map((t) => ({ name: t.name as string, duration: Number(t.duration) || 0 })),
    };
  }

  private async jointAlbumArtist(artist: string, album: string): Promise<string | null> {
    const data = await this.call('album.search', { album, limit: '30' }, 3600).catch(() => ({}) as Json);
    for (const a of list<Json>(data.results?.albummatches?.album)) {
      const joint = String(a.artist ?? '');
      if (normalizeName(String(a.name)) !== normalizeName(album) || normalizeName(joint) === normalizeName(artist)) continue;
      if (normalizeName(await this.solo(joint)) === normalizeName(artist)) return joint;
    }
    return null;
  }

  // Canciones parecidas a una canción (como la "radio" de una canción)
  async similarTracks(requested: string, track: string, limit = 40): Promise<{ name: string; artist: string; match: number }[]> {
    const artist = await this.solo(requested);
    const data = await this.call('track.getSimilar', { artist, track, autocorrect: '1', limit: String(limit) }, 86400);
    return this.withSolo(
      list<Json>(data.similartracks?.track)
        .map((t) => ({ name: t.name as string, artist: (t.artist?.name ?? '') as string, match: Number(t.match) || 0 }))
        .filter((t) => t.name && t.artist),
    );
  }

  // Títulos de sus canciones (para saber en qué idioma canta)
  async trackTitles(name: string): Promise<string[]> {
    const data = await this.call('artist.getTopTracks', { artist: name, autocorrect: '1', limit: '50' }, WEEK);
    return list<Json>(data.toptracks?.track).map((t) => t.name as string);
  }

  // Artistas de una etiqueta sin comprobar el género (las de idioma: "spanish", "j-pop"...)
  async tagArtistNames(tag: string, limit = 60): Promise<string[]> {
    const data = await this.call('tag.getTopArtists', { tag, limit: String(limit) }, WEEK);
    const names = withoutCollabs(list<Json>(data.topartists?.artist).map((a) => a.name as string));
    return (await this.onlySolo(names.map((name) => ({ name })))).map((a) => a.name);
  }

  async topTracks(name: string, limit = 10): Promise<string[]> {
    const data = await this.call('artist.getTopTracks', { artist: name, autocorrect: '1', limit: '10' }, 86400);
    return list<Json>(data.toptracks?.track)
      .map((t) => t.name as string)
      .slice(0, limit);
  }

  async topAlbums(name: string, limit = 3): Promise<AlbumResult[]> {
    const data = await this.call('artist.getTopAlbums', { artist: name, autocorrect: '1', limit: '8' }, 86400);
    return list<Json>(data.topalbums?.album)
      .filter((al) => al.name && al.name !== '(null)')
      .map((al) => ({ name: al.name as string, artist: name, image: image(al.image) }))
      .slice(0, limit);
  }

  async topTrack(name: string): Promise<string | null> {
    const data = await this.call('artist.getTopTracks', { artist: name, autocorrect: '1', limit: '10' }, 86400);
    return (list<Json>(data.toptracks?.track)[0]?.name as string | undefined) ?? null;
  }

  // Etiquetas de un artista con su peso (la principal vale 100)
  async artistTopTags(name: string): Promise<{ name: string; count: number }[]> {
    const data = await this.call('artist.getTopTags', { artist: name, autocorrect: '1' }, 86400);
    return list<Json>(data.toptags?.tag).map((t) => ({ name: String(t.name).toLowerCase(), count: Number(t.count) || 0 }));
  }

  // Deja solo los artistas que de verdad son de ese género. En Last.fm hay etiquetas puestas en broma
  // (Justin Bieber y NAV salen arriba en "black metal"), así que se exige:
  //  1. que el género esté entre sus 5 etiquetas principales con al menos un 40 % del peso de la primera;
  //  2. en metal, punk y "-core", que tenga además otra etiqueta de esa familia.
  async onlyGenreArtists(names: string[], tag: string): Promise<string[]> {
    const t = tag.toLowerCase();
    const family = /metal|punk|core/.exec(t)?.[0];
    const ok: boolean[] = names.map(() => false);
    let next = 0;
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        while (next < names.length) {
          const i = next++;
          const tags = (await this.artistTopTags(names[i]).catch(() => [])).filter((x) => isGenreTag(x.name));
          const idx = tags.findIndex((x) => x.name === t || x.name.includes(t));
          let pass = idx >= 0 && idx < 5 && tags[idx].count >= 40;
          if (pass && family) {
            pass = tags.slice(0, 6).some((x, j) => j !== idx && /metal|punk|core|grind|sludge|djent/.test(x.name));
          }
          ok[i] = pass;
        }
      }),
    );
    return names.filter((_, i) => ok[i]);
  }

  // ---- Importar gustos ----

  // Lo más escuchado de una cuenta de Last.fm. Son datos de una persona: no se guardan en ninguna caché.
  async userTop(user: string, period: string) {
    const [artists, tracks] = await Promise.all([
      this.call('user.getTopArtists', { user, period, limit: '40' }, 0),
      this.call('user.getTopTracks', { user, period, limit: '25' }, 0),
    ]);
    const all = list<Json>(artists.topartists?.artist).map((a) => ({ name: a.name as string, plays: Number(a.playcount) || 0 }));
    const solo = new Set(withoutCollabs(all.map((a) => a.name)));
    return {
      artists: (await this.onlySolo(all.filter((a) => solo.has(a.name)))).slice(0, 25),
      tracks: await this.withSolo(
        list<Json>(tracks.toptracks?.track)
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
      const data = await this.call('user.getTopTracks', { user, period, limit: String(limit), page: String(page) }, 0);
      const rows = list<Json>(data.toptracks?.track);
      out.push(
        ...rows
          .map((t) => ({ name: String(t.name ?? '').trim(), artistName: String(t.artist?.name ?? '').trim(), plays: Number(t.playcount) || 0 }))
          .filter((t) => t.name && t.artistName && t.plays > 0),
      );
      if (rows.length < limit || page >= (Number(data.toptracks?.['@attr']?.totalPages) || 1)) break;
    }
    return out.slice(0, max);
  }

  // El artista más escuchado con ese nombre, sin contar tildes ni mayúsculas ("rosalia" → ROSALÍA)
  async findArtist(name: string): Promise<{ name: string; listeners: number } | null> {
    const key = normalizeName(name);
    if (!key) return null;
    const data = await this.call('artist.search', { artist: name, limit: '8' }, 3600);
    return (
      list<Json>(data.results?.artistmatches?.artist)
        .map((a) => ({ name: a.name as string, listeners: Number(a.listeners) || 0 }))
        .filter((a) => normalizeName(a.name) === key)
        .sort((x, y) => y.listeners - x.listeners)[0] ?? null
    );
  }

  // Comprueba que una canción existe (con el nombre corregido)
  async trackInfo(artist: string, track: string): Promise<{ name: string; artist: string; listeners: number }> {
    const data = await this.call('track.getInfo', { artist, track, autocorrect: '1' }, 86400);
    const t = data.track as Json;
    return { name: t.name, artist: await this.solo(t.artist?.name ?? artist), listeners: Number(t.listeners) || 0 };
  }

  // ---- Página de un género ----

  // Descripción de la etiqueta (en español si existe)
  async tagDescription(tag: string): Promise<string | null> {
    const [info, infoEs] = await Promise.all([
      this.call('tag.getInfo', { tag }, WEEK).catch(() => ({}) as Json),
      this.call('tag.getInfo', { tag, lang: 'es' }, WEEK).catch(() => ({}) as Json),
    ]);
    return cleanBio(infoEs.tag?.wiki?.summary) ?? cleanBio(info.tag?.wiki?.summary);
  }

  // Artistas de un género por posición (página 1 = los más escuchados), ya comprobados
  async tagArtistsPage(tag: string, page: number, limit: number): Promise<string[]> {
    const data = await this.call('tag.getTopArtists', { tag, limit: String(limit), page: String(page) }, WEEK);
    return this.genreSolo(list<Json>(data.topartists?.artist).map((a) => a.name as string), tag);
  }

  async tagTopTracks(tag: string, limit: number): Promise<{ name: string; artist: string }[]> {
    const data = await this.call('tag.getTopTracks', { tag, limit: String(limit) }, WEEK);
    return this.withSolo(
      list<Json>(data.tracks?.track)
        .map((t) => ({ name: t.name as string, artist: (t.artist?.name ?? '') as string }))
        .filter((t) => t.name && t.artist),
    );
  }

  async tagTopAlbums(tag: string, limit: number): Promise<AlbumResult[]> {
    const data = await this.call('tag.getTopAlbums', { tag, limit: String(limit) }, WEEK);
    return this.withSolo(
      list<Json>(data.albums?.album)
        .filter((al) => al.name && al.name !== '(null)' && al.artist?.name)
        .map((al) => ({ name: al.name as string, artist: al.artist.name as string, image: image(al.image) })),
    );
  }

  // Artistas más escuchados de un género para el test (12, ya comprobados). En caché 24 h.
  async genreArtists(tag: string): Promise<{ artists: string[] }> {
    const data = await this.call('tag.getTopArtists', { tag, limit: '30' }, 86400);
    const names = list<Json>(data.topartists?.artist).map((a) => a.name as string);
    return { artists: (await this.genreSolo(names, tag)).slice(0, 12) };
  }

  // Last.fm no tiene búsqueda de géneros: se filtra la lista de etiquetas más usadas
  // y, si el texto exacto es una etiqueta con uso, también se incluye.
  private async searchGenres(q: string): Promise<string[]> {
    const lower = q.toLowerCase();
    const top = await this.call('chart.getTopTags', { limit: '500' }, 86400).catch(() => ({}) as Json);
    const matches = list<Json>(top.tags?.tag)
      .map((t) => String(t.name).toLowerCase())
      .filter((n) => n.includes(lower));
    if (!matches.includes(lower)) {
      const exact = await this.call('tag.getInfo', { tag: q }, 86400).catch(() => ({}) as Json);
      if (Number(exact.tag?.total) > 0 || Number(exact.tag?.reach) > 0) matches.unshift(lower);
    }
    // Primero los de la lista del test, y sin lo que no son géneros
    const found = [...new Set(matches.map(canonicalTag))].filter(isGenreTag);
    return [...found.filter(isListedGenre), ...found.filter((t) => !isListedGenre(t))].slice(0, 8);
  }

  private async call(method: string, params: Record<string, string>, ttlSeconds: number): Promise<Json> {
    if (!this.apiKey) throw new ServiceUnavailableException('Falta LASTFM_API_KEY en el .env del backend');
    const url = new URL(API);
    url.search = new URLSearchParams({ method, ...params, api_key: this.apiKey, format: 'json' }).toString();
    const cacheKey = `${method}?${new URLSearchParams(params).toString()}`;
    const hit = this.cache.get(cacheKey);
    if (hit && hit.expires > Date.now()) return hit.value as Json;

    // Sin tiempo de caché (datos de una persona) no se lee ni se guarda nada
    const stored = ttlSeconds === 0 ? null : await this.prisma.apiCache.findUnique({ where: { key: cacheKey } }).catch(() => null);
    if (stored && stored.expiresAt.getTime() > Date.now()) {
      this.remember(cacheKey, stored.value as Json, stored.expiresAt.getTime());
      return stored.value as Json;
    }

    let data: Json;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'MussicSonnar/0.1' } });
      data = (await res.json()) as Json;
    } catch (err) {
      this.logger.warn(`${method}: ${(err as Error).message}${stored ? ' (se usa lo guardado)' : ''}`);
      if (stored) return stored.value as Json;
      throw new BadGatewayException('El servicio de música no responde. Prueba de nuevo en un momento.');
    }
    if (data.error) {
      if (data.error !== 6 && stored) return stored.value as Json;
      if (data.error === 6) throw new NotFoundException(NOT_FOUND[method.split('.')[0]] ?? 'No hemos encontrado ese artista');
      // 17: el usuario ha ocultado lo que escucha
      if (data.error === 17) throw new ForbiddenException('Esa cuenta tiene oculto lo que escucha. Puede cambiarlo en los ajustes de privacidad de Last.fm.');
      this.logger.warn(`${method}: error ${data.error} ${data.message}`);
      throw new BadGatewayException('No se han podido cargar los datos. Prueba de nuevo en un momento.');
    }
    if (ttlSeconds === 0) return data;
    const expires = Date.now() + ttlSeconds * 1000;
    this.remember(cacheKey, data, expires);
    const row = { value: data as Prisma.InputJsonObject, expiresAt: new Date(expires) };
    // Guardarla es opcional: si falla, la respuesta vale igual
    await this.prisma.apiCache
      .upsert({ where: { key: cacheKey }, create: { key: cacheKey, ...row }, update: row })
      .catch((err: Error) => this.logger.warn(`No se ha podido guardar ${method}: ${err.message}`));
    return data;
  }

  private remember(key: string, value: Json, expires: number) {
    if (this.cache.size > 2000) this.cache.clear();
    this.cache.set(key, { expires, value });
  }
}
