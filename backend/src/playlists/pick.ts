import { trackKey } from '../recommendations/scoring.js';

export interface Song {
  name: string;
  artist: string;
}

export function shuffle<T>(list: T[], random = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Las primeras `limit`, sin repetir canción y con un máximo por artista (si faltan, se relaja el máximo)
export function pickVaried(songs: Song[], limit: number, perArtist: number): Song[] {
  const seen = new Set<string>();
  const unique = songs.filter((s) => {
    const k = trackKey(s.artist, s.name);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const used = new Map<string, number>();
  const out: Song[] = [];
  const rest: Song[] = [];
  for (const s of unique) {
    const a = s.artist.trim().toLowerCase();
    const n = used.get(a) ?? 0;
    if (n < perArtist) {
      used.set(a, n + 1);
      out.push(s);
    } else rest.push(s);
  }
  return [...out, ...rest].slice(0, limit);
}
