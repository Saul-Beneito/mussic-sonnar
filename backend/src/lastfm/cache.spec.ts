import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service.js';
import { LastfmService } from './lastfm.service.js';

// Caché de Last.fm en la base de datos, con una base de datos y una red de mentira
function setup() {
  const rows = new Map<string, any>();
  const prisma = {
    apiCache: {
      findUnique: async ({ where }: any) => rows.get(where.key) ?? null,
      upsert: async ({ where, create }: any) => rows.set(where.key, create),
    },
  } as unknown as PrismaService;
  const make = () => new LastfmService({ get: () => 'clave-de-prueba' } as unknown as ConfigService, prisma);
  return { rows, make };
}
const answer = { artist: { name: 'Slowdive', stats: { listeners: '10' }, tags: { tag: [{ name: 'shoegaze' }] } } };
const online = () => vi.fn(async () => ({ json: async () => answer }));
const offline = () => vi.fn(async () => Promise.reject(new Error('sin red')));

describe('caché de Last.fm', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('tras reiniciar usa lo guardado sin volver a llamar, y no guarda la clave', async () => {
    const { rows, make } = setup();
    const fetchMock = online();
    vi.stubGlobal('fetch', fetchMock);
    await make().artistBrief('Slowdive');
    expect((await make().artistBrief('Slowdive')).name).toBe('Slowdive');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify([...rows])).not.toContain('clave-de-prueba');
  });

  it('si Last.fm no responde, usa lo caducado; sin nada guardado, da error', async () => {
    const { rows, make } = setup();
    vi.stubGlobal('fetch', online());
    await make().artistBrief('Slowdive');
    rows.forEach((r) => (r.expiresAt = new Date(0)));
    vi.stubGlobal('fetch', offline());
    expect((await make().artistBrief('Slowdive')).tags).toEqual(['shoegaze']);
    await expect(make().artistBrief('Otro')).rejects.toThrow('El servicio de música no responde');
  });
});
