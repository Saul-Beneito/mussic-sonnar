import { Injectable, Logger } from '@nestjs/common';
import { normalizeName } from '../images/artist-images.service.js';
import { DeezerClient } from '../images/deezer.client.js';
import { LastfmService } from '../lastfm/lastfm.service.js';
import { baseTitle } from '../recommendations/scoring.js';
import { buildFacts, type AlbumTrack } from './album-facts.js';

// Ficha de un álbum: canciones y descripción (Last.fm) + fecha, sello, duraciones y portada (Deezer).

export interface AlbumPage {
  name: string;
  artist: string;
  image: string | null;
  description: string | null;
  releaseDate: string | null;
  label: string | null;
  tags: string[];
  tracks: AlbumTrack[];
  facts: string[];
}

interface DeezerAlbum {
  release_date?: string;
  label?: string;
  cover_xl?: string;
  tracks?: { data?: { title: string; duration: number }[] };
}

const TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class AlbumsService {
  private readonly logger = new Logger('Álbumes');
  private readonly cache = new Map<string, { expires: number; value: DeezerAlbum | null }>();

  constructor(
    private readonly lastfm: LastfmService,
    private readonly deezer: DeezerClient,
  ) {}

  async album(artist: string, name: string): Promise<AlbumPage> {
    const info = await this.lastfm.albumInfo(artist, name);
    const [deezer, topTracks, topAlbums] = await Promise.all([
      this.deezerAlbum(info.artist, info.name),
      this.lastfm.topTracks(info.artist, 10).catch(() => [] as string[]),
      this.lastfm.topAlbums(info.artist, 5).catch(() => []),
    ]);

    // Duraciones: Deezer es más fiable; si no está, la de Last.fm
    const deezerTracks = deezer?.tracks?.data ?? [];
    const durationOf = (title: string) => deezerTracks.find((t) => baseTitle(t.title) === baseTitle(title))?.duration ?? 0;
    const source = info.tracks.length > 0 ? info.tracks : deezerTracks.map((t) => ({ name: t.title, duration: t.duration }));
    // Se marcan las 3 canciones del disco que más arriba están en el top del artista
    const inAlbum = new Set(source.map((t) => baseTitle(t.name)));
    const popular = new Set(topTracks.map(baseTitle).filter((t) => inAlbum.has(t)).slice(0, 3));
    const tracks = source.map((t) => ({
      name: t.name,
      duration: durationOf(t.name) || t.duration,
      popular: popular.has(baseTitle(t.name)),
    }));

    const releaseDate = deezer?.release_date ?? null;
    const label = deezer?.label || null;
    return {
      name: info.name,
      artist: info.artist,
      image: info.image ?? deezer?.cover_xl ?? null,
      // Si no hay descripción, una frase corta con lo que sí se sabe
      description:
        info.description ??
        `«${info.name}» es un disco de ${info.artist}${releaseDate ? ` publicado en ${releaseDate.slice(0, 4)}` : ''}${
          info.tags.length ? `, de ${info.tags.slice(0, 2).join(' y ').toLowerCase()}` : ''
        }${label ? ` con el sello ${label}` : ''}.`,
      releaseDate,
      label,
      tags: info.tags.slice(0, 5),
      tracks,
      facts: buildFacts({
        name: info.name,
        artist: info.artist,
        tracks,
        listeners: info.listeners,
        playcount: info.playcount,
        tags: info.tags,
        releaseDate,
        label,
        artistTopTracks: topTracks,
        artistTopAlbums: topAlbums.map((a) => a.name),
      }),
    };
  }

  // Busca el disco en Deezer y solo lo acepta si coinciden artista y título
  private async deezerAlbum(artist: string, name: string): Promise<DeezerAlbum | null> {
    const key = `${normalizeName(artist)}|${normalizeName(name)}`;
    const hit = this.cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    let value: DeezerAlbum | null = null;
    try {
      const search = await this.deezer.get<{ data?: { id: number; title: string; artist?: { name: string } }[] }>('/search/album', {
        q: `artist:"${artist}" album:"${name}"`,
        limit: '5',
      });
      const match = (search.data ?? []).find(
        (a) => normalizeName(a.artist?.name ?? '') === normalizeName(artist) && normalizeName(baseTitle(a.title)) === normalizeName(baseTitle(name)),
      );
      if (match) {
        value = await this.deezer.get<DeezerAlbum>(`/album/${match.id}`);
      }
    } catch (err) {
      this.logger.warn(`${artist} - ${name}: ${(err as Error).message}`);
      return null;
    }
    if (this.cache.size > 2000) this.cache.clear();
    this.cache.set(key, { expires: Date.now() + TTL_MS, value });
    return value;
  }
}
