import type { PrismaService } from '../prisma/prisma.service.js';
import type { Features } from './profile.js';
import { SoundProvider } from './sound-provider.js';
import { SoundService, soundKey } from './sound.service.js';

const song: Features = { energy: 0.7, valence: 0.5, danceability: 0.6, acousticness: 0.2, instrumentalness: 0, tempo: 120 };

// Base de datos y proveedor de mentira
function setup(features: (name: string) => Promise<Features[]>) {
  const rows = new Map<string, any>();
  const prisma = {
    artistSound: {
      findMany: async ({ where }: any) => where.key.in.flatMap((k: string) => (rows.has(k) ? [rows.get(k)] : [])),
      upsert: async ({ where, create }: any) => rows.set(where.key, { ...create, updatedAt: new Date() }),
    },
  } as unknown as PrismaService;
  const asked: string[] = [];
  class Fake extends SoundProvider {
    artistFeatures(name: string) {
      asked.push(name);
      return features(name);
    }
  }
  return { service: new SoundService(prisma, new Fake()), rows, asked };
}

describe('SoundService', () => {
  it('calcula una vez y después usa lo guardado (también "no hay datos")', async () => {
    const { service, asked } = setup(async (n) => (n === 'Balocento' ? [] : [song, song, song]));
    const first = await service.profiles(['Slowdive', 'SLOWDIVE', 'Balocento'], 1000);
    expect(first.profiles.get(soundKey('Slowdive'))?.tracks).toBe(3);
    expect(first.profiles.has(soundKey('Balocento'))).toBe(false);
    await service.profiles(['Slowdive', 'Balocento'], 1000);
    expect(asked).toHaveLength(2);
  });

  it('un fallo del servicio no se guarda y se reintenta', async () => {
    let fail = true;
    const { service, rows } = setup(async () => {
      if (fail) throw new Error('caído');
      return [song, song, song];
    });
    expect(await service.profile('Slowdive', 1000)).toBeNull();
    expect(rows.size).toBe(0);
    fail = false;
    expect((await service.profile('Slowdive', 1000))?.energy).toBe(0.7);
  });

  it('no espera más de lo pedido y avisa de lo que queda', async () => {
    let finish: () => void = () => undefined;
    const { service } = setup(
      () =>
        new Promise((resolve) => {
          finish = () => resolve([song, song, song]);
        }),
    );
    const res = await service.profiles(['Slowdive'], 30);
    expect(res.pending).toBe(1);
    expect(res.profiles.size).toBe(0);
    finish();
    expect((await service.profiles(['Slowdive'], 1000)).profiles.size).toBe(1);
  });
});
