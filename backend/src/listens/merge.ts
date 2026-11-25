import type { TasteSource } from '../generated/prisma/enums.js';

// Suma lo escuchado en varios sitios. Last.fm suele apuntar lo mismo que Spotify, Apple o YouTube: no se suma
// a ellos, se queda el mayor de los dos números.

export interface ListenRow {
  source: TasteSource;
  key: string;
  name: string;
  artistName: string;
  plays: number;
  updatedAt: Date;
}
export interface ListenedTrack {
  name: string;
  artistName: string;
  plays: number;
}
export interface ListenSummary {
  plays: number;
  songs: number;
  sources: { source: TasteSource; songs: number; plays: number; updatedAt: Date }[];
  tracks: ListenedTrack[];
  artists: { name: string; plays: number }[];
}

export function mergeListens(rows: ListenRow[]): ListenedTrack[] {
  const songs = new Map<string, { name: string; artistName: string; lastfm: number; others: number }>();
  for (const r of rows) {
    const cur = songs.get(r.key) ?? { name: r.name, artistName: r.artistName, lastfm: 0, others: 0 };
    if (r.source === 'LASTFM') cur.lastfm = Math.max(cur.lastfm, r.plays);
    else cur.others += r.plays;
    songs.set(r.key, cur);
  }
  return [...songs.values()]
    .map(({ name, artistName, lastfm, others }) => ({ name, artistName, plays: Math.max(lastfm, others) }))
    .sort((a, b) => b.plays - a.plays);
}

export function summarize(rows: ListenRow[], maxTracks = 20, maxArtists = 10): ListenSummary {
  const tracks = mergeListens(rows);
  const artists = new Map<string, { name: string; plays: number }>();
  for (const t of tracks) {
    const key = t.artistName.toLowerCase();
    const cur = artists.get(key) ?? { name: t.artistName, plays: 0 };
    cur.plays += t.plays;
    artists.set(key, cur);
  }
  const sources = new Map<TasteSource, ListenSummary['sources'][number]>();
  for (const r of rows) {
    const cur = sources.get(r.source) ?? { source: r.source, songs: 0, plays: 0, updatedAt: r.updatedAt };
    cur.songs++;
    cur.plays += r.plays;
    if (r.updatedAt > cur.updatedAt) cur.updatedAt = r.updatedAt;
    sources.set(r.source, cur);
  }
  return {
    plays: tracks.reduce((n, t) => n + t.plays, 0),
    songs: tracks.length,
    sources: [...sources.values()].sort((a, b) => b.songs - a.songs),
    tracks: tracks.slice(0, maxTracks),
    artists: [...artists.values()].sort((a, b) => b.plays - a.plays).slice(0, maxArtists),
  };
}
