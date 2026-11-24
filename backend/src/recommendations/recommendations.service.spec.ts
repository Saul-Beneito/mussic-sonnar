import type { PreviewsService } from '../images/previews.service.js';
import type { LastfmService } from '../lastfm/lastfm.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { SoundProfile } from '../sound/profile.js';
import { soundKey, type SoundService } from '../sound/sound.service.js';
import { RecommendationsService } from './recommendations.service.js';

// Criterio de "terminada" de la Fase 3: con 3 artistas de partida salen recomendaciones distintas en
// cada modo, cada una con su motivo. Con un Last.fm y una base de datos de mentira.

const GENRES = ['shoegaze', 'dream pop', 'ambient', 'jazz', 'metal'];
// 60 artistas: cuanto más alto el número, menos oyentes y más lejos de los tuyos
const artists = Array.from({ length: 60 }, (_, i) => ({
  name: `Artista ${i}`,
  listeners: Math.round(3_000_000 / (1 + i * i)),
  tags: [GENRES[Math.floor(i / 12)], GENRES[Math.min(4, Math.floor(i / 12) + 1)]],
}));
const seeds = ['Semilla A', 'Semilla B', 'Semilla C'];
const sound = (energy: number): SoundProfile => ({ energy, valence: 0.3, danceability: 0.4, acousticness: 0.2, instrumentalness: 0, tempo: 120, tracks: 10 });

function setup(preferences: object = {}) {
  const shown: string[] = [];
  const prisma = {
    user: { findUniqueOrThrow: async () => ({ preferences }) },
    taste: { findMany: async () => seeds.map((name, i) => ({ id: String(i), kind: 'ARTIST', name, artistName: null, source: 'MANUAL' })) },
    favorite: { findMany: async () => [] },
    dislike: { findMany: async () => [{ id: 'd', kind: 'ARTIST', name: 'Artista 2', artistName: null }] },
    shownRecommendation: {
      findMany: async () => [],
      createMany: ({ data }: any) => shown.push(...data.map((d: any) => d.artistKey)),
      updateMany: () => undefined,
    },
    $transaction: async (x: unknown[]) => x,
  } as unknown as PrismaService;
  const lastfm = {
    artistBrief: async (name: string) => artists.find((a) => a.name === name) ?? { name, listeners: 800_000, tags: ['shoegaze'] },
    similarArtists: async (name: string) => {
      const start = Math.max(0, seeds.indexOf(name));
      return artists.filter((_, i) => i % 3 === start || i % 4 === 0).map((a, i) => ({ name: a.name, match: Math.max(0.05, 0.9 - i * 0.04) }));
    },
    tagTopArtists: async (tag: string) => artists.filter((a) => a.tags[0] === tag).map((a) => a.name),
    similarTracks: async () => [],
    topTracks: async (name: string) => [`Canción de ${name}`],
    topAlbums: async (name: string) => [{ name: `Disco de ${name}`, artist: name, image: null }],
  } as unknown as LastfmService;
  const sounds = {
    profiles: async (names: string[]) => ({
      profiles: new Map(names.map((n) => [soundKey(n), sound(seeds.includes(n) ? 0.6 : (Number(n.split(' ')[1]) % 10) / 10 + 0.05)])),
      pending: 0,
    }),
  } as unknown as SoundService;
  const previews = { find: async () => 'https://ejemplo/preview.mp3' } as unknown as PreviewsService;
  return { service: new RecommendationsService(prisma, lastfm, previews, sounds), shown };
}

describe('recomendaciones con 3 artistas de partida', () => {
  it('salen distintas en cada modo y cada una con su motivo', async () => {
    const { service, shown } = setup();
    const r = await service.forUser('u1');
    const names = Object.values(r.modes).map((list) => list.map((x) => x.name));
    for (const list of Object.values(r.modes)) {
      expect(list.length).toBeGreaterThanOrEqual(5);
      expect(list.every((x) => x.reason.length > 10)).toBe(true);
    }
    expect(new Set(names.map((n) => n.join('|'))).size).toBe(3);
    // Ni tus artistas ni los que no te gustan
    expect(names.flat().some((n) => seeds.includes(n) || n === 'Artista 2')).toBe(false);
    // Géneros nuevos (con su motivo), canciones y álbumes
    expect(r.newGenres.length).toBeGreaterThan(0);
    expect(r.newGenres.map((g) => g.tag)).not.toContain('shoegaze');
    expect(r.newGenres[0].reason).toMatch(/^Cerca de /);
    expect(r.tracks.length).toBeGreaterThan(0);
    expect(r.albums.length).toBeGreaterThan(0);
    // Queda apuntado lo recomendado
    expect(new Set(shown)).toEqual(new Set(names.flat().map(soundKey)));
  });

  it('la energía del test cambia las recomendaciones', async () => {
    const order = async (energy: string) =>
      (await setup({ mode: 'descubrimiento', emerging: 30, energy }).service.forUser('u1')).modes.descubrimiento.map((x) => x.name).join('|');
    expect(await order('calma')).not.toBe(await order('energia'));
  });
});
