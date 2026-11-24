import { BadGatewayException, Injectable } from '@nestjs/common';
import { LastfmService, type AlbumResult } from '../lastfm/lastfm.service.js';
import { loadConfig } from '../recommendations/config.js';
import { mapLimit } from '../recommendations/recommendations.service.js';

export interface GenrePage {
  tag: string;
  description: string | null;
  artists: { name: string; listeners: number }[];
  emerging: { name: string; listeners: number }[];
  tracks: { name: string; artist: string }[];
  albums: AlbumResult[];
}

const ARTISTS = 12;
const EMERGING = 8;
const TRACKS = 12;
const ALBUMS = 12;

// Deja solo lo de artistas comprobados del género, con un máximo por artista
export function pickVerified<T extends { artist: string }>(items: T[], verified: Set<string>, max: number, perArtist: number): T[] {
  const used = new Map<string, number>();
  return items
    .filter((x) => {
      const a = x.artist.toLowerCase();
      const n = used.get(a) ?? 0;
      if (!verified.has(a) || n >= perArtist) return false;
      used.set(a, n + 1);
      return true;
    })
    .slice(0, max);
}

// Datos de la página de un género en Explorar.
@Injectable()
export class GenresService {
  constructor(private readonly lastfm: LastfmService) {}

  async genre(rawTag: string): Promise<GenrePage> {
    const tag = rawTag.toLowerCase();
    const [description, top, deep, tracks, albums] = await Promise.all([
      this.lastfm.tagDescription(tag),
      this.lastfm.tagArtistsPage(tag, 1, 30).catch(() => null),
      // Los puestos 151 a 200: ya no son los de siempre, y suele haber emergentes
      this.lastfm.tagArtistsPage(tag, 4, 50).catch(() => [] as string[]),
      this.lastfm.tagTopTracks(tag, 40).catch(() => []),
      this.lastfm.tagTopAlbums(tag, 30).catch(() => []),
    ]);
    if (!top) throw new BadGatewayException('El servicio de música no responde. Prueba de nuevo en un momento.');

    const brief = async (names: string[]) =>
      (await mapLimit(names, 6, (n) => this.lastfm.artistBrief(n).catch(() => null))).flatMap((b) =>
        b ? [{ name: b.name, listeners: b.listeners }] : [],
      );
    const artists = await brief(top.slice(0, ARTISTS));
    const small = await brief([...top.slice(ARTISTS), ...deep]);
    const limit = loadConfig().oyentesEmergente;
    const isSmall = (a: { listeners: number }) => a.listeners > 0 && a.listeners < limit;
    let emerging = small.filter(isSmall);
    // En géneros enormes (rock, pop) hasta el puesto 200 es muy conocido: se mira más abajo, y si aun así
    // faltan se enseñan los que menos oyentes tienen
    const more: string[] = [];
    for (const page of [10, 19]) {
      if (emerging.length >= EMERGING / 2) break;
      const names = await this.lastfm.tagArtistsPage(tag, page, 50).catch(() => [] as string[]);
      more.push(...names);
      small.push(...(await brief(names)));
      emerging = small.filter(isSmall);
    }
    if (emerging.length < EMERGING / 2) {
      emerging = small.filter((a) => a.listeners > 0).sort((a, b) => a.listeners - b.listeners);
    }
    emerging = [...new Map(emerging.map((a) => [a.name.toLowerCase(), a])).values()].slice(0, EMERGING);

    // En Last.fm hay canciones y discos etiquetados en broma: solo valen los de artistas comprobados
    const candidates = [...new Set([...tracks, ...albums].map((x) => x.artist))];
    const verified = new Set([...top, ...deep, ...more, ...(await this.lastfm.onlyGenreArtists(candidates, tag))].map((n) => n.toLowerCase()));
    return {
      tag,
      description,
      artists,
      emerging,
      tracks: pickVerified(tracks, verified, TRACKS, 2),
      albums: pickVerified(albums, verified, ALBUMS, 1),
    };
  }
}
