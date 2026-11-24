// Artistas y canciones de partida de las recomendaciones.

const MAX_LIKES = 3;
const RESERVED_LIKES = 2;

// Por turnos entre lo elegido a mano y lo importado de cada sitio: importar 25 artistas no borra lo que
// elegiste tú
export function interleave<T extends { source: string }>(items: T[]): T[] {
  const queues = new Map<string, T[]>();
  for (const t of items) queues.set(t.source, [...(queues.get(t.source) ?? []), t]);
  const out: T[] = [];
  for (let round = 0; out.length < items.length; round++) {
    for (const q of queues.values()) if (round < q.length) out.push(q[round]);
  }
  return out;
}

// Después de los gustos, como mucho 3 me gusta (con sitio reservado para 2)
export function pickSeeds(tastes: { name: string; source: string }[], liked: string[], max: number): string[] {
  const norm = (s: string) => s.trim().toLowerCase();
  const unique = (names: string[], skip = new Set<string>()) =>
    names.filter((n) => {
      const k = norm(n);
      if (!k || skip.has(k)) return false;
      skip.add(k);
      return true;
    });
  const names = unique(interleave(tastes).map((t) => t.name));
  const likes = unique(liked, new Set(names.map(norm))).slice(0, MAX_LIKES);
  return [...names.slice(0, max - Math.min(RESERVED_LIKES, likes.length)), ...likes].slice(0, max);
}
