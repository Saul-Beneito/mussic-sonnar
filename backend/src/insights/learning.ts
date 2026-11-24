// Aprender de los me gusta y no me gusta (sin llamadas externas, para poder probarlo).
// Se comparan los criterios de lo recomendado que gustó con los de lo que no gustó o se ignoró: si lo que
// te gusta puntúa más alto en "sonido", ese criterio pesa más en tus recomendaciones.

import type { RecommendationConfig } from '../recommendations/config.js';

export type Criterion = 'genero' | 'musical' | 'relacionados' | 'descubrimiento';
export const CRITERIA: Criterion[] = ['genero', 'musical', 'relacionados', 'descubrimiento'];

export interface Reaction {
  value: 'like' | 'dislike' | 'ignored';
  criteria: Record<Criterion, number | null>;
}

export interface Learning {
  // Si hay datos suficientes para cambiar algo
  active: boolean;
  likes: number;
  dislikes: number;
  // Cuántas opiniones faltan para empezar
  missing: number;
  factors: Record<Criterion, number>;
  // Lo que más y lo que menos te funciona
  best: Criterion | null;
  worst: Criterion | null;
}

const MIN_LIKES = 3;
const MIN_REACTIONS = 5;
const IGNORED_WEIGHT = 0.25; // no hacer nada no es lo mismo que no gustar
const STRENGTH = 0.35;
const NOTICEABLE = 0.08;

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export function learn(reactions: Reaction[]): Learning {
  const likes = reactions.filter((r) => r.value === 'like').length;
  const dislikes = reactions.filter((r) => r.value === 'dislike').length;
  const ignored = reactions.length - likes - dislikes;
  const factors = { genero: 1, musical: 1, relacionados: 1, descubrimiento: 1 };
  const missing = Math.max(0, MIN_LIKES - likes, MIN_REACTIONS - likes - dislikes);
  const neutral: Learning = { active: false, likes, dislikes, missing, factors, best: null, worst: null };
  // Hace falta con qué comparar
  if (missing > 0 || dislikes + ignored * IGNORED_WEIGHT < 2) return neutral;

  // Con pocas opiniones el cambio es pequeño
  const confidence = likes / (likes + 15);
  for (const c of CRITERIA) {
    const rows = reactions.flatMap((r) => {
      const x = r.criteria[c];
      return x === null ? [] : [{ x, like: r.value === 'like', w: r.value === 'ignored' ? IGNORED_WEIGHT : 1 }];
    });
    const mean = (list: typeof rows) => list.reduce((s, r) => s + r.x * r.w, 0) / list.reduce((s, r) => s + r.w, 0);
    const liked = rows.filter((r) => r.like);
    const rest = rows.filter((r) => !r.like);
    if (liked.length < MIN_LIKES || rest.length === 0) continue;
    const all = mean(rows);
    const sd = Math.sqrt(rows.reduce((s, r) => s + r.w * (r.x - all) ** 2, 0) / rows.reduce((s, r) => s + r.w, 0));
    const effect = clamp((mean(liked) - mean(rest)) / Math.max(sd, 0.08), -2, 2);
    factors[c] = Math.round(clamp(1 + STRENGTH * effect * confidence, 0.7, 1.4) * 20) / 20;
  }
  const sorted = [...CRITERIA].sort((a, b) => factors[b] - factors[a]);
  const best = factors[sorted[0]] >= 1 + NOTICEABLE ? sorted[0] : null;
  const worst = factors[sorted[3]] <= 1 - NOTICEABLE ? sorted[3] : null;
  return { active: true, likes, dislikes, missing: 0, factors, best, worst };
}

export function applyLearning(config: RecommendationConfig, learning: Learning): RecommendationConfig {
  if (!learning.active) return config;
  const modos = Object.fromEntries(
    Object.entries(config.modos).map(([mode, w]) => [mode, Object.fromEntries(CRITERIA.map((c) => [c, w[c] * learning.factors[c]]))]),
  ) as RecommendationConfig['modos'];
  return { ...config, modos };
}
