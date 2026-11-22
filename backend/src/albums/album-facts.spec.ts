import { buildFacts, formatDuration } from './album-facts.js';

const base = {
  name: 'Ants From Up There',
  artist: 'Black Country, New Road',
  tracks: [
    { name: 'Intro', duration: 54, popular: false },
    { name: 'Concorde', duration: 363, popular: true },
    { name: 'Basketball Shoes', duration: 757, popular: false },
  ],
  listeners: 703_115,
  playcount: 40_812_248,
  tags: ['art rock', 'indie rock', 'post-rock'],
  releaseDate: '2022-02-04',
  label: 'Ninja Tune',
  artistTopTracks: ['The Place Where He Inserted The Blade', 'Concorde'],
  artistTopAlbums: ['Ants From Up There', 'For the First Time'],
};

describe('curiosidades del álbum', () => {
  it('saca datos reales: fecha, sello, duración, canción más larga y más escuchada', () => {
    const facts = buildFacts(base);
    expect(facts[0]).toMatch(/^Salió el 4 de febrero de 2022 .*con el sello Ninja Tune\.$/);
    expect(facts).toContain('Tiene 3 canciones y dura 20 minutos.');
    expect(facts).toContain('La canción más larga es «Basketball Shoes», con 12:37.');
    expect(facts).toContain('Su canción más escuchada es «Concorde», la número 2 de Black Country, New Road.');
    expect(facts).toContain('Es el disco más escuchado de Black Country, New Road.');
  });

  it('no inventa lo que no sabe', () => {
    const facts = buildFacts({ ...base, releaseDate: null, label: null, artistTopTracks: [], artistTopAlbums: [], tags: [] });
    expect(facts.some((f) => f.startsWith('Salió'))).toBe(false);
    expect(facts.some((f) => f.includes('más escuchad'))).toBe(false);
  });

  it('formatea duraciones', () => {
    expect(formatDuration(757)).toBe('12:37');
    expect(formatDuration(54)).toBe('0:54');
  });
});
