import { BadGatewayException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DeezerClient } from '../images/deezer.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { ListenBrainzClient, MusicBrainzClient, WikidataClient, WikipediaClient } from './clients.js';
import { MusicService, withoutEdition, isOfGenre } from './music.service.js';

// Caché en la base de datos, con una base de datos y un Deezer de mentira
function setup() {
  const rows = new Map<string, any>();
  const prisma = {
    apiCache: {
      findUnique: async ({ where }: any) => rows.get(where.key) ?? null,
      upsert: async ({ where, create }: any) => rows.set(where.key, create),
    },
  } as unknown as PrismaService;
  const make = (deezer: { get: (...args: any[]) => Promise<any> }, mb: object = {}, wikidata: object = {}) =>
    new MusicService(
      { get: () => undefined } as unknown as ConfigService,
      prisma,
      deezer as unknown as DeezerClient,
      mb as MusicBrainzClient,
      {} as ListenBrainzClient,
      {} as WikipediaClient,
      wikidata as WikidataClient,
    );
  return { rows, make };
}
const answer = { data: [{ id: 1, name: 'Slowdive', nb_fan: 300000, link: 'https://www.deezer.com/artist/1' }] };
const online = () => ({ get: vi.fn(async () => answer) });
const offline = () => ({ get: vi.fn(async () => Promise.reject(new Error('sin red'))) });

describe('caché de datos musicales', () => {
  it('tras reiniciar usa lo guardado sin volver a llamar', async () => {
    const { make } = setup();
    const deezer = online();
    await make(deezer).findArtist('slowdive');
    expect(await make(deezer).findArtist('Slowdive')).toEqual({ name: 'Slowdive', listeners: 300000 });
    expect(deezer.get).toHaveBeenCalledTimes(1);
  });

  it('si la fuente no responde, usa lo caducado; sin nada guardado, da error', async () => {
    const { rows, make } = setup();
    await make(online()).findArtist('Slowdive');
    rows.forEach((r) => (r.expiresAt = new Date(0)));
    expect((await make(offline()).findArtist('Slowdive'))?.listeners).toBe(300000);
    await expect(make(offline()).findArtist('Nadie')).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('un artista que no existe se guarda como "no existe" y no se vuelve a pedir', async () => {
    const { make } = setup();
    const deezer = { get: vi.fn(async () => ({ data: [] })) };
    expect(await make(deezer).findArtist('zzzz')).toBeNull();
    expect(await make(deezer).findArtist('zzzz')).toBeNull();
    expect(deezer.get).toHaveBeenCalledTimes(1);
  });
});

describe('fans que llegan con otras respuestas', () => {
  it('un artista que sale entre los parecidos no se vuelve a buscar', async () => {
    const { make } = setup();
    const deezer = {
      get: vi.fn(async (path: string) =>
        path.endsWith('/related') ? { data: [{ id: 2, name: 'Ride', nb_fan: 25000, link: '' }] } : { data: [{ id: 1, name: 'Slowdive', nb_fan: 300000, link: '' }] },
      ),
    };
    const music = make(deezer);
    expect(await music.similarArtists('Slowdive')).toEqual([{ name: 'Ride', match: 1 }]);
    expect(deezer.get).toHaveBeenCalledTimes(2);
    expect(await music.findArtist('ride')).toEqual({ name: 'Ride', listeners: 25000 });
    expect(deezer.get).toHaveBeenCalledTimes(2);
  });
});

describe('géneros de un artista', () => {
  const deezer = () => ({
    get: vi.fn(async (path: string) => (path.endsWith('/albums') ? { data: [{ title: 'A', genre_id: 464 }, { title: 'B', genre_id: 464 }, { title: 'C', genre_id: 152 }] } : answer)),
  });
  const down = () => Promise.reject(new Error('HTTP 503'));
  const mbOk = { get: async () => ({ artists: [{ id: 'x', name: 'Slowdive', tags: [{ name: 'shoegaze', count: 5 }] }] }) };
  const wdOk = { genres: async () => new Map([[1, ['dream pop']]]) };

  it('primero los de MusicBrainz', async () => {
    expect((await setup().make(deezer(), mbOk, wdOk).artistBrief('Slowdive')).tags).toEqual(['shoegaze']);
  });
  it('si MusicBrainz falla, los de Wikidata', async () => {
    expect((await setup().make(deezer(), { get: down }, wdOk).artistBrief('Slowdive')).tags).toEqual(['dream pop']);
  });
  it('si fallan los dos, los de sus discos en Deezer', async () => {
    expect((await setup().make(deezer(), { get: down }, { genres: down }).artistBrief('Slowdive')).tags).toEqual(['metal', 'rock']);
  });
});

describe('ediciones de un disco', () => {
  it('se quitan las ediciones especiales pero no el resto del título', () => {
    expect(withoutEdition('Holy Diver (Deluxe Edition)')).toBe('Holy Diver');
    expect(withoutEdition('Holy Diver - Remastered 2012')).toBe('Holy Diver');
    expect(withoutEdition('Dream Evil [Expanded Edition]')).toBe('Dream Evil');
    expect(withoutEdition('Live Evil (Live)')).toBe('Live Evil (Live)');
    expect(withoutEdition('Sgt. Pepper - Lonely Hearts')).toBe('Sgt. Pepper - Lonely Hearts');
  });
});

describe('comprobar el género de un artista', () => {
  const tags = (list: [string, number][]) => list.map(([name, count]) => ({ name, count }));
  it('vale si el género es de sus principales', () => {
    expect(isOfGenre(tags([['shoegaze', 100], ['dream pop', 80]]), 'shoegaze')).toBe(true);
    expect(isOfGenre(tags([['rock', 100], ['pop', 90], ['heavy metal', 10]]), 'heavy metal')).toBe(false);
  });
  it('en metal pide otra etiqueta de la familia', () => {
    expect(isOfGenre(tags([['black metal', 100], ['pop', 50]]), 'black metal')).toBe(false);
    expect(isOfGenre(tags([['black metal', 100], ['death metal', 50]]), 'black metal')).toBe(true);
  });
});
