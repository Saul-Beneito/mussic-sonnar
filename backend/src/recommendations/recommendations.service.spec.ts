import type { PreviewsService } from '../images/previews.service.js';
import type { MusicService } from '../music/music.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { SoundProfile } from '../sound/profile.js';
import { soundKey, type SoundService } from '../sound/sound.service.js';
import type { InsightsService } from '../insights/insights.service.js';
import { learn } from '../insights/learning.js';
import type { Language } from '../language/detect.js';
import { makeFilter, type LanguageService } from '../language/language.service.js';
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

// Los artistas pares cantan en español y los impares en inglés
function setup(preferences: object = {}, languages: string[] = []) {
  const shown: string[] = [];
  const prisma = {
    user: { findUniqueOrThrow: async () => ({ preferences, learnFromLikes: true, languages }) },
    taste: { findMany: async () => seeds.map((name, i) => ({ id: String(i), kind: 'ARTIST', name, artistName: null, source: 'MANUAL' })) },
    favorite: { findMany: async () => [] },
    dislike: { findMany: async () => [{ id: 'd', kind: 'ARTIST', name: 'Artista 2', artistName: null }] },
    shownRecommendation: {
      findMany: async () => [],
      createMany: ({ data }: any) => shown.push(...data.map((d: any) => d.artistKey)),
      updateMany: () => undefined,
      update: () => undefined,
    },
    $transaction: async (x: unknown[]) => x,
  } as unknown as PrismaService;
  const lastfm = {
    degraded: false,
    artistBrief: async (name: string) => artists.find((a) => a.name === name) ?? { name, listeners: 800_000, tags: ['shoegaze'] },
    similarArtists: async (name: string) => {
      const start = Math.max(0, seeds.indexOf(name));
      return artists.filter((_, i) => i % 3 === start || i % 4 === 0).map((a, i) => ({ name: a.name, match: Math.max(0.05, 0.9 - i * 0.04) }));
    },
    tagTopArtists: async (tag: string) => artists.filter((a) => a.tags[0] === tag).map((a) => a.name),
    similarTracks: async () => [],
    tagArtistNames: async () => artists.slice(40).map((a) => a.name),
    tagTopTracks: async () => [],
    onlyGenreArtists: async (n: string[]) => n,
    topTracks: async (name: string) => [1, 2, 3, 4, 5].map((i) => `Xqz${i} ${name}`),
    topAlbums: async (name: string) => [{ name: `Disco de ${name}`, artist: name, image: null }],
  } as unknown as MusicService;
  const sounds = {
    profiles: async (names: string[]) => ({
      profiles: new Map(names.map((n) => [soundKey(n), sound(seeds.includes(n) ? 0.6 : (Number(n.split(' ')[1]) % 10) / 10 + 0.05)])),
      pending: 0,
    }),
  } as unknown as SoundService;
  const insights = { learning: async () => learn([]) } as unknown as InsightsService;
  const previews = { find: async () => 'https://ejemplo/preview.mp3' } as unknown as PreviewsService;
  const langs = {
    filter: async (selected: Language[], names: string[]) =>
      makeFilter(selected, new Map(names.map((n) => [soundKey(n), { main: Number(n.split(' ')[1]) % 2 === 0 ? ('es' as const) : ('en' as const), others: [] }]))),
  } as unknown as LanguageService;
  return { service: new RecommendationsService(prisma, lastfm, previews, sounds, insights, langs), shown, music: lastfm as any };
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

describe('idiomas', () => {
  const es = (n: string) => Number(n.split(' ')[1]) % 2 === 0;

  it('con un idioma elegido solo salen artistas, canciones y discos de ese idioma', async () => {
    const r = await setup({}, ['es']).service.forUser('u1');
    const names = [...Object.values(r.modes).flat().map((x) => x.name), ...r.tracks.map((t) => t.artist), ...r.albums.map((a) => a.artist)];
    expect(names.length).toBeGreaterThan(20);
    expect(names.every(es)).toBe(true);
    expect(r.languages).toEqual(['es']);
  });

  it('con varios, o con todos, salen de varios', async () => {
    for (const langs of [['es', 'en'], []]) {
      const names = (await setup({}, langs).service.forUser('u1')).modes.descubrimiento.map((x) => x.name);
      expect(names.some(es) && names.some((n) => !es(n))).toBe(true);
    }
  });

  it('un idioma sin artistas da listas vacías, no un error', async () => {
    const r = await setup({}, ['ja']).service.forUser('u1');
    expect(r.modes.descubrimiento).toEqual([]);
    expect(r.empty).toBe(false);
  });
});

describe('más para ti', () => {
  it('secciones variadas, sin repetir lo que ya sale arriba ni lo que no gusta', async () => {
    const { service } = setup();
    const main = await service.forUser('u1');
    const { sections, level } = await service.more('u1');
    expect(sections.length).toBeGreaterThan(0);
    expect(sections.length).toBeLessThanOrEqual(2); // nivel 1
    expect(level.level).toBe(1);
    // Por partes se acaba en lo mismo
    const p = await service.moreProgress('u1', undefined, -1);
    expect(p.done).toBe(true);
    expect(p.sections).toEqual(sections);
    const tracks = new Set(main.tracks.map((t) => `${t.artist}|${t.name}`));
    for (const s of sections) {
      expect(s.items.length).toBeGreaterThanOrEqual(3);
      if (s.kind === 'TRACK') expect(s.items.some((i) => tracks.has(`${i.artist}|${i.name}`))).toBe(false);
      expect(s.items.some((i) => i.name === 'Artista 2')).toBe(false);
    }
  });

  it('una sección que no contesta no impide ver las demás, y lo enseñado no se mueve', async () => {
    const { service, music } = setup();
    await service.forUser('u1');
    // Los discos no llegan nunca
    music.topAlbums = () => new Promise(() => undefined);
    vi.useFakeTimers();
    try {
      let p = await service.moreProgress('u1', undefined, -1);
      let seen = p.sections.map((x) => x.id);
      for (let i = 0; i < 40 && !p.done; i++) {
        const asked = service.moreProgress('u1', p.job, p.version);
        await vi.advanceTimersByTimeAsync(8_000);
        p = await asked;
        expect(p.sections.slice(0, seen.length).map((x) => x.id)).toEqual(seen);
        seen = p.sections.map((x) => x.id);
      }
      expect(p.done).toBe(true);
      expect(seen.length).toBeGreaterThan(0);
      expect(seen).not.toContain('discos');
    } finally {
      vi.useRealTimers();
    }
  });
});
