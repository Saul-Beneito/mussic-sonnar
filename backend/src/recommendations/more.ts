import { trackKey } from './scoring.js';

// Reparto de las secciones extra de "Más para ti" (sin llamadas externas, para poder probarlo).

export interface MoreArtist {
  name: string;
  reason: string;
}
export interface MoreTrack {
  name: string;
  artist: string;
  reason: string;
}
export interface MoreAlbum {
  name: string;
  artist: string;
  image: string | null;
  reason: string;
}
export type MoreSection =
  | { id: string; title: string; subtitle: string; kind: 'ARTIST'; items: MoreArtist[] }
  | { id: string; title: string; subtitle: string; kind: 'TRACK'; items: MoreTrack[] }
  | { id: string; title: string; subtitle: string; kind: 'ALBUM'; items: MoreAlbum[] };

const MIN_ITEMS = 3;
const MAX_ITEMS: Record<MoreSection['kind'], number> = { ARTIST: 8, TRACK: 10, ALBUM: 8 };
const keyOf = (kind: string, item: { name: string; artist?: string }) =>
  kind === 'ARTIST' ? `ARTIST|${item.name.trim().toLowerCase()}` : `${kind}|${trackKey(item.artist ?? '', item.name)}`;

// Quita lo que ya se ha enseñado y lo repetido entre secciones, descarta las que se quedan cortas y
// alterna tipos (artistas, canciones, discos) para que haya variedad. Primero una de cada clase (una radio, un
// «porque te gusta»...) y solo si sobra sitio se repiten.
export function arrange(sections: MoreSection[], shown: { artists: string[]; tracks: { name: string; artist: string }[]; albums: { name: string; artist: string }[] }, limit: number): MoreSection[] {
  const seen = new Set<string>([
    ...shown.artists.map((name) => keyOf('ARTIST', { name })),
    ...shown.tracks.map((t) => keyOf('TRACK', t)),
    ...shown.albums.map((a) => keyOf('ALBUM', a)),
  ]);
  const ready: MoreSection[] = [];
  for (const s of sections) {
    const fresh: MoreSection['items'][number][] = [];
    const keys: string[] = [];
    const perArtist = new Map<string, number>();
    for (const item of s.items) {
      const k = keyOf(s.kind, item);
      if (seen.has(k) || keys.includes(k) || fresh.length >= MAX_ITEMS[s.kind]) continue;
      // Como mucho 2 cosas del mismo artista por sección
      const artist = ('artist' in item ? item.artist : item.name).toLowerCase();
      if ((perArtist.get(artist) ?? 0) >= 2) continue;
      perArtist.set(artist, (perArtist.get(artist) ?? 0) + 1);
      fresh.push(item);
      keys.push(k);
    }
    if (fresh.length < MIN_ITEMS) continue;
    keys.forEach((k) => seen.add(k));
    ready.push({ ...s, items: fresh } as MoreSection);
  }

  return balance(ready).slice(0, limit);
}

// Orden con variedad: primero una de cada clase y alternando tipos
export function balance<T extends { id: string; kind: MoreSection['kind'] }>(sections: T[]): T[] {
  const out: T[] = [];
  const queue = [...sections];
  const type = (s: T) => s.id.split(':')[0];
  const used = new Map<string, number>();
  while (queue.length) {
    const last = out.at(-1)?.kind;
    const least = Math.min(...queue.map((s) => used.get(type(s)) ?? 0));
    const fewest = queue.filter((s) => (used.get(type(s)) ?? 0) === least);
    const next = fewest.find((s) => s.kind !== last) ?? fewest[0];
    queue.splice(queue.indexOf(next), 1);
    used.set(type(next), least + 1);
    out.push(next);
  }
  return out;
}
