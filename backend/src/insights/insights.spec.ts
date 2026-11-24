import { DEFAULT_CONFIG } from '../recommendations/config.js';
import { pickVaried, shuffle } from '../playlists/pick.js';
import { evolution, tagShares, type TasteEvent } from './evolution.js';
import { applyLearning, learn, type Reaction } from './learning.js';

const reaction = (value: Reaction['value'], musical: number | null, descubrimiento = 0.5): Reaction => ({
  value,
  criteria: { genero: 0.5, musical, relacionados: 0.5, descubrimiento },
});

describe('aprender de las opiniones', () => {
  it('con pocas opiniones no cambia nada y dice cuántas faltan', () => {
    const l = learn([reaction('like', 0.9), reaction('dislike', 0.1)]);
    expect(l).toMatchObject({ active: false, missing: 3, best: null });
    expect(applyLearning(DEFAULT_CONFIG, l)).toBe(DEFAULT_CONFIG);
  });

  it('sube el criterio que acierta y baja el que falla', () => {
    const l = learn([
      ...Array.from({ length: 6 }, (_, i) => reaction('like', 0.8 + i * 0.01, 0.2)),
      ...Array.from({ length: 4 }, (_, i) => reaction('dislike', 0.2 + i * 0.01, 0.8)),
    ]);
    expect(l.active).toBe(true);
    expect(l.best).toBe('musical');
    expect(l.worst).toBe('descubrimiento');
    expect(l.factors.musical).toBeGreaterThan(1.1);
    // Con 6 me gusta el cambio es pequeño
    expect(l.factors.musical).toBeLessThanOrEqual(1.25);
    expect(l.factors.musical).toBeLessThanOrEqual(1.4);
    expect(l.factors.descubrimiento).toBeGreaterThanOrEqual(0.7);
    expect(l.factors.genero).toBe(1);
    const c = applyLearning(DEFAULT_CONFIG, l);
    expect(c.modos.parecidos.musical).toBeGreaterThan(DEFAULT_CONFIG.modos.parecidos.musical);
    expect(c.modos.fuera.descubrimiento).toBeLessThan(DEFAULT_CONFIG.modos.fuera.descubrimiento);
  });

  it('lo ignorado cuenta poco, y un criterio sin datos no cambia', () => {
    const likes = Array.from({ length: 5 }, () => reaction('like', null, 0.6));
    expect(learn([...likes, reaction('ignored', null, 0.4)]).active).toBe(false); // casi nada con que comparar
    const l = learn([...likes, ...Array.from({ length: 20 }, () => reaction('ignored', null, 0.4))]);
    expect(l.active).toBe(true);
    expect(l.factors.musical).toBe(1);
    expect(l.factors.descubrimiento).toBeGreaterThan(1);
  });
});

describe('evolución', () => {
  const ev = (date: string, tags: Record<string, number>, energy?: number): TasteEvent => ({ date: new Date(date), tags, energy });
  const now = new Date('2026-11-24T12:00:00Z');

  it('sin datos, vacía', () => {
    expect(evolution([], now)).toEqual({ unit: 'week', series: [], periods: [] });
  });

  it('por semanas si es reciente: cada barra acumula lo que había y suma 1', () => {
    const e = evolution([ev('2026-11-10T10:00:00Z', { rock: 1 }, 0.8), ev('2026-11-18T10:00:00Z', { jazz: 1 }, 0.2), ev('2026-11-24T10:00:00Z', { jazz: 2 })], now);
    expect(e.unit).toBe('week');
    expect(e.periods.map((p) => p.start)).toEqual(['2026-11-09', '2026-11-16', '2026-11-23']);
    expect(e.periods.map((p) => p.shares.rock)).toEqual([1, 0.5, 0.25]);
    expect(e.periods[2].shares.jazz).toBe(0.75);
    expect(e.periods.map((p) => p.energy)).toEqual([0.8, 0.5, 0.5]);
    expect(e.series).toEqual(['jazz', 'rock']);
  });

  it('por meses si hay mucho tiempo, como mucho 12, y los estilos pequeños van a "otros"', () => {
    const e = evolution([ev('2025-01-10T10:00:00Z', { a: 5, b: 4, c: 3, d: 2, e: 1, f: 1 })], now);
    expect(e.unit).toBe('month');
    expect(e.periods).toHaveLength(12);
    expect(e.periods.at(-1)!.start).toBe('2026-11-01');
    expect(e.series).toEqual(['a', 'b', 'c', 'd', 'otros']);
    expect(Object.values(e.periods[0].shares).reduce((x, y) => x + y, 0)).toBeCloseTo(1);
  });

  it('reparto de estilos', () => {
    expect(tagShares([ev('2026-01-01', { rock: 3 }), ev('2026-01-01', { jazz: 1 })])).toEqual([['rock', 0.75], ['jazz', 0.25]]);
  });
});

describe('elegir canciones', () => {
  it('sin repetir y con variedad; si faltan, relaja el máximo por artista', () => {
    const s = (name: string, artist: string) => ({ name, artist });
    const list = [s('1', 'A'), s('2', 'A'), s('3', 'a'), s('1 (Live)', 'A'), s('1', 'B')];
    expect(pickVaried(list, 3, 2).map((x) => x.artist + x.name)).toEqual(['A1', 'A2', 'B1']);
    expect(pickVaried(list, 10, 2)).toHaveLength(4);
  });
  it('baraja sin perder nada', () => {
    expect(shuffle([1, 2, 3, 4]).sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
  });
});
