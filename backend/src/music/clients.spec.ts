import { MusicBrainzClient } from './clients.js';

// MusicBrainz saturado: no hay que dejar a la web esperando (con un MusicBrainz y un reloj de mentira)
describe('MusicBrainz', () => {
  const reply = (status: number) => new Response('{"artists":[]}', { status });
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('si falla una vez, reintenta', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(reply(503)).mockResolvedValue(reply(200));
    vi.stubGlobal('fetch', fetch);
    const asked = new MusicBrainzClient().get('/artist', {});
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await asked).toEqual({ artists: [] });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('tras varios fallos seguidos deja de preguntar, no hace esperar a la cola y vuelve a probar al minuto', async () => {
    const fetch = vi.fn(async () => reply(503));
    vi.stubGlobal('fetch', fetch);
    const mb = new MusicBrainzClient();
    const asked = Promise.allSettled(Array.from({ length: 10 }, () => mb.get('/artist', {})));
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await asked).every((r) => r.status === 'rejected')).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(mb.troubled).toBe(true);
    await expect(mb.get('/artist', {})).rejects.toThrow('descansando');
    expect(fetch).toHaveBeenCalledTimes(4);

    fetch.mockImplementation(async () => reply(200));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await mb.get('/artist', {})).toEqual({ artists: [] });
  });

  it('una petición mal hecha no cuenta como avería', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(400)));
    const mb = new MusicBrainzClient();
    await expect(mb.get('/artist', {})).rejects.toThrow('HTTP 400');
    expect(mb.troubled).toBe(false);
  });
});
