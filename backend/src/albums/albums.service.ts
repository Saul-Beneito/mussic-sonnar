import { Injectable } from '@nestjs/common';
import { MusicService } from '../music/music.service.js';
import { baseTitle } from '../recommendations/scoring.js';
import { buildFacts, type AlbumTrack } from './album-facts.js';

// Ficha de un álbum: canciones, fecha, sello, duraciones y portada (de Deezer, a través de MusicService).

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

@Injectable()
export class AlbumsService {
  constructor(private readonly music: MusicService) {}

  async album(artist: string, name: string): Promise<AlbumPage> {
    const info = await this.music.albumInfo(artist, name);
    const [topTracks, topAlbums] = await Promise.all([this.music.topTracks(info.artist, 10).catch(() => [] as string[]), this.music.topAlbums(info.artist, 5).catch(() => [])]);

    // Se marcan las 3 canciones del disco que más arriba están en el top del artista
    const inAlbum = new Set(info.tracks.map((t) => baseTitle(t.name)));
    const popular = new Set(topTracks.map(baseTitle).filter((t) => inAlbum.has(t)).slice(0, 3));
    const tracks = info.tracks.map((t) => ({ name: t.name, duration: t.duration, popular: popular.has(baseTitle(t.name)) }));

    const { releaseDate, label } = info;
    return {
      name: info.name,
      artist: info.artist,
      image: info.image,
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
}
