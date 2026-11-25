import { mergeListens, summarize, type ListenRow } from './merge.js';

const row = (source: ListenRow['source'], artistName: string, name: string, plays: number, day = 1): ListenRow => ({
  source,
  key: `${artistName}::${name}`.toLowerCase(),
  name,
  artistName,
  plays,
  updatedAt: new Date(2026, 0, day),
});

describe('escuchas de varios sitios', () => {
  it('suma los servicios, pero no Last.fm, que suele repetir lo mismo', () => {
    const rows = [row('SPOTIFY', 'Nirvana', 'Lithium', 40), row('YOUTUBE', 'Nirvana', 'Lithium', 5), row('LASTFM', 'Nirvana', 'Lithium', 30), row('LASTFM', 'Marea', 'Saltos', 90), row('SPOTIFY', 'Marea', 'Saltos', 10)];
    expect(mergeListens(rows)).toEqual([
      { name: 'Saltos', artistName: 'Marea', plays: 90 },
      { name: 'Lithium', artistName: 'Nirvana', plays: 45 },
    ]);
  });

  it('resumen: totales, artistas y de dónde salen', () => {
    const s = summarize([row('SPOTIFY', 'Nirvana', 'Lithium', 4, 1), row('SPOTIFY', 'Nirvana', 'Polly', 3, 5), row('APPLE', 'Marea', 'Saltos', 6, 2)], 2, 1);
    expect(s).toMatchObject({ plays: 13, songs: 3, artists: [{ name: 'Nirvana', plays: 7 }] });
    expect(s.tracks.map((t) => t.name)).toEqual(['Saltos', 'Lithium']);
    expect(s.sources).toEqual([
      { source: 'SPOTIFY', songs: 2, plays: 7, updatedAt: new Date(2026, 0, 5) },
      { source: 'APPLE', songs: 1, plays: 6, updatedAt: new Date(2026, 0, 2) },
    ]);
    expect(summarize([])).toEqual({ plays: 0, songs: 0, sources: [], tracks: [], artists: [] });
  });
});
