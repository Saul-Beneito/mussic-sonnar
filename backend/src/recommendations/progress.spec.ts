import { Job } from './progress.js';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('cálculo por etapas', () => {
  it('enseña lo que va teniendo y avisa a quien espera', async () => {
    const job = new Job('x', { a: 0, b: 0 }, async (j) => {
      await wait(20);
      j.publish({ a: 1 });
      await wait(20);
      j.publish({ b: 2 });
      await wait(20);
      return 'fin';
    });
    expect(job.version).toBe(0);
    await job.next(0, 1000);
    expect([job.version, job.partial, job.done]).toEqual([1, { a: 1, b: 0 }, false]);
    // Ya hay algo más nuevo: no espera
    await job.next(0, 1000);
    expect(job.version).toBe(1);
    await job.next(1, 1000);
    expect(job.partial).toEqual({ a: 1, b: 2 });
    await job.next(2, 1000);
    expect(job.done).toBe(true);
    expect(await job.promise).toBe('fin');
  });

  it('no espera más de lo dicho y un fallo no se queda sin avisar', async () => {
    const job = new Job('x', {}, async () => {
      await wait(60);
      throw new Error('mal');
    });
    const t = Date.now();
    await job.next(0, 15);
    expect(Date.now() - t).toBeLessThan(50);
    await job.next(0, 1000);
    expect(job.done).toBe(true);
    await expect(job.promise).rejects.toThrow('mal');
  });
});
