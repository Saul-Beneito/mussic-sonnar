// Evolución de los gustos (sin llamadas externas, para poder probarlo).
// Cada gusto o favorito aporta sus estilos desde el día en que se añadió. Cada barra es el reparto de
// estilos de todo lo que tenías al acabar esa semana o ese mes.

export interface TasteEvent {
  date: Date;
  // estilo → peso
  tags: Record<string, number>;
  energy?: number;
  valence?: number;
}

export interface EvolutionPeriod {
  start: string; // AAAA-MM-DD
  shares: Record<string, number>; // de 0 a 1; incluye "otros"
  items: number;
  energy: number | null;
  valence: number | null;
}

export interface Evolution {
  unit: 'week' | 'month';
  series: string[]; // estilos, del que más al que menos; "otros" siempre el último si hay
  periods: EvolutionPeriod[];
}

export const OTHERS = 'otros';
const MAX_SERIES = 4;
const DAY = 86_400_000;

const startOfWeek = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)));
const startOfMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

export function tagShares(events: TasteEvent[]): [string, number][] {
  const sum = new Map<string, number>();
  for (const e of events) for (const [t, w] of Object.entries(e.tags)) sum.set(t, (sum.get(t) ?? 0) + w);
  const total = [...sum.values()].reduce((a, b) => a + b, 0);
  return [...sum.entries()].map(([t, w]): [string, number] => [t, w / total]).sort((a, b) => b[1] - a[1]);
}

export function evolution(events: TasteEvent[], now = new Date()): Evolution {
  if (events.length === 0) return { unit: 'week', series: [], periods: [] };
  const first = new Date(Math.min(...events.map((e) => e.date.getTime())));
  const unit = (now.getTime() - first.getTime()) / DAY < 63 ? 'week' : 'month';
  const starts: Date[] = [];
  let cursor = unit === 'week' ? startOfWeek(first) : startOfMonth(first);
  while (cursor <= now) {
    starts.push(cursor);
    cursor = unit === 'week' ? new Date(cursor.getTime() + 7 * DAY) : new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
  }
  const shown = starts.slice(unit === 'week' ? -8 : -12);

  // Los mismos estilos en todas las barras: los que más pesan ahora
  const series = tagShares(events).slice(0, MAX_SERIES).map(([t]) => t);
  let hasOthers = false;
  const periods = shown.map((start): EvolutionPeriod => {
    const i = starts.indexOf(start);
    const end = starts[i + 1] ?? new Date(now.getTime() + 1);
    const until = events.filter((e) => e.date < end);
    const shares: Record<string, number> = {};
    for (const [t, s] of tagShares(until)) {
      const key = series.includes(t) ? t : OTHERS;
      if (key === OTHERS) hasOthers = true;
      shares[key] = (shares[key] ?? 0) + s;
    }
    const avg = (k: 'energy' | 'valence') => {
      const xs = until.flatMap((e) => (e[k] === undefined ? [] : [e[k]]));
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    };
    return { start: start.toISOString().slice(0, 10), shares, items: until.length, energy: avg('energy'), valence: avg('valence') };
  });
  return { unit, series: hasOthers ? [...series, OTHERS] : series, periods };
}
