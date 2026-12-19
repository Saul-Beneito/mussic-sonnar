import { RateLimiter } from './deezer.client.js';

describe('límite de peticiones a Deezer', () => {
  it('no deja pasar más de `max` peticiones por ventana: las demás esperan su turno', async () => {
    let now = 0;
    const waits: number[] = [];
    const limiter = new RateLimiter(
      3,
      5000,
      () => now,
      async (ms) => {
        waits.push(ms);
        now += ms; // el reloj avanza lo que se espera
      },
    );
    const order: number[] = [];
    await Promise.all([0, 1, 2, 3, 4].map((i) => limiter.slot().then(() => order.push(i))));
    expect(order).toEqual([0, 1, 2, 3, 4]); // en orden de llegada
    expect(waits.length).toBeGreaterThan(0); // la 4.ª y la 5.ª han tenido que esperar
    expect(now).toBeGreaterThanOrEqual(5000);
  });
});

it('lo que puede esperar cede el turno', async () => {
  let t = 0;
  const limiter = new RateLimiter(1, 1000, () => t, async (ms) => void (t += ms));
  const order: string[] = [];
  const ask = (name: string, later: boolean) => limiter.slot(later).then(() => order.push(name));
  await Promise.all([ask('a', true), ask('fondo 1', true), ask('fondo 2', true), ask('b', false), ask('c', false)]);
  expect(order).toEqual(['a', 'b', 'c', 'fondo 1', 'fondo 2']);
});
