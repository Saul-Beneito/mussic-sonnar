import { readFileSync } from 'node:fs';
import { canonicalTag, isGenreTag, listedGenres } from '../recommendations/scoring.js';
import { GENRE_ALIASES, GENRE_TAGS } from './genre-tags.js';

describe('géneros', () => {
  it('son los mismos en el test (web) y en las fichas de los artistas (servidor)', () => {
    const web = readFileSync(new URL('../../../frontend/src/lib/genres.ts', import.meta.url), 'utf8');
    expect([...web.matchAll(/\{ tag: "([^"]+)", label:/g)].map((m) => m[1])).toEqual([...GENRE_TAGS]);
  });

  it('sin repetir, y todos cuentan como género', () => {
    expect(new Set(GENRE_TAGS).size).toBe(GENRE_TAGS.length);
    expect(GENRE_TAGS.filter((t) => !isGenreTag(t))).toEqual([]);
    expect(GENRE_TAGS.filter((t) => canonicalTag(t) !== t)).toEqual([]);
    expect(Object.values(GENRE_ALIASES).filter((t) => !GENRE_TAGS.includes(t))).toEqual([]);
  });

  it('un artista enseña los de la lista; si no tiene ninguno, los suyos', () => {
    expect(listedGenres(['Galiza', 'PowerPop', 'power pop', 'rap francais', 'crank wave', 'seen live'])).toEqual(['power pop', 'french rap']);
    expect(listedGenres(['crank wave', 'spanish'])).toEqual(['crank wave']);
  });
});
