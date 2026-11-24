import { createServer, get, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fetchUpstream, sendBody } from './upstream.js';

const listen = (s: Server) => new Promise<string>((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));
const servers: Server[] = [];
const start = (handler: Parameters<typeof createServer>[1]) => {
  const s = createServer(handler!);
  servers.push(s);
  return listen(s);
};
// Nuestro backend: reenvía lo que dé el otro servidor
const proxy = (origin: string, timeoutMs: number) =>
  start(async (_req, res) => {
    const up = await fetchUpstream(origin, {}, timeoutMs, res);
    if (!up?.body) return void res.writeHead(503).end();
    sendBody(up.body, res);
  });

describe('archivos de otros servidores', () => {
  afterEach(() => {
    servers.splice(0).forEach((s) => {
      s.closeAllConnections();
      s.close();
    });
  });

  it('un envío más lento que el límite llega entero', async () => {
    const origin = await start((_req, res) => {
      res.write('a');
      setTimeout(() => res.end('b'), 200);
    });
    expect(await (await fetch(await proxy(origin, 80))).text()).toBe('ab');
  });

  it('si el otro servidor no responde a tiempo, da 503', async () => {
    const origin = await start(() => undefined);
    expect((await fetch(await proxy(origin, 80))).status).toBe(503);
  });

  it('si el otro servidor se corta a medias, el backend sigue en pie', async () => {
    const origin = await start((_req, res) => {
      res.writeHead(200, { 'content-length': '1000' });
      res.write('a');
      setTimeout(() => res.destroy(), 30);
    });
    const url = await proxy(origin, 500);
    await expect(fetch(url).then((r) => r.text())).rejects.toThrow();
    await expect(fetch(url).then((r) => r.text())).rejects.toThrow(); // sigue respondiendo
  });

  it('si el navegador se va, deja de descargar', async () => {
    const closed = new Promise<boolean>((resolve) => {
      void start((_req, res) => {
        res.write('a');
        res.on('close', () => resolve(true));
      }).then(async (origin) => {
        const url = await proxy(origin, 500);
        const req = get(url, (r) => r.once('data', () => req.destroy()));
        req.on('error', () => undefined);
      });
    });
    expect(await closed).toBe(true);
  });
});
