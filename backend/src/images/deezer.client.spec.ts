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
