import type { MusicService } from '../music/music.service.js';
import type { PreviewsService } from '../images/previews.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { RecommendationsService } from '../recommendations/recommendations.service.js';
import type { SoundService } from '../sound/sound.service.js';
import type { LanguageService } from '../language/language.service.js';
import { PlaylistsService } from './playlists.service.js';

describe('PlaylistsService.suggest', () => {
  const items = [
    { id: '1', name: 'Bravo Murillo', artistName: 'La Paloma' },
    { id: '2', name: 'Misil', artistName: 'Carolina Durante' },
    { id: '3', name: 'Normal', artistName: 'Carolina Durante' },
  ];
  // La radio de cada artista: 12 canciones de 12 grupos; una ya está en la playlist y otra no le gusta
  const radio = (seed: string) =>
    Array.from({ length: 12 }, (_, i) => ({ name: `${seed} ${i}`, artist: `Grupo ${i}`, match: 1 - i / 12 })).concat([
      { name: 'Misil', artist: 'Carolina Durante', match: 0.99 },
      { name: 'Odiada', artist: 'Grupo 0', match: 0.98 },
    ]);
  const prisma = {
    playlist: { findFirst: async () => ({ id: 'p', name: 'P', items, updatedAt: new Date() }) },
    dislike: { findMany: async () => [{ kind: 'TRACK', name: 'Odiada', artistName: 'Grupo 0' }] },
    user: { findUniqueOrThrow: async () => ({ languages: [] }) },
  } as unknown as PrismaService;
  const music = {
    similarTracks: async (artist: string) => radio(artist),
    similarArtists: async () => [],
    topTracks: async () => [],
  } as unknown as MusicService;
  const previews = { find: async () => 'url' } as unknown as PreviewsService;
  const service = new PlaylistsService(prisma, {} as RecommendationsService, music, previews, {} as SoundService, {} as LanguageService);

  it('10 canciones nuevas, una por artista, sin lo que ya está, lo que no le gusta ni lo ya enseñado', async () => {
    const songs = await service.suggest('u', 'p', [{ name: 'La Paloma 1', artist: 'Grupo 1' }]);
    expect(songs).toHaveLength(10);
    expect(new Set(songs.map((s) => s.artist)).size).toBe(10);
    const names = songs.map((s) => s.name);
    expect(names).not.toContain('Misil');
    expect(names).not.toContain('Odiada');
    expect(names).not.toContain('La Paloma 1');
  });

  it('una playlist vacía no tiene recomendadas', async () => {
    const empty = { ...prisma, playlist: { findFirst: async () => ({ id: 'p', name: 'P', items: [], updatedAt: new Date() }) } } as unknown as PrismaService;
    expect(await new PlaylistsService(empty, {} as RecommendationsService, music, previews, {} as SoundService, {} as LanguageService).suggest('u', 'p')).toEqual([]);
  });
});
