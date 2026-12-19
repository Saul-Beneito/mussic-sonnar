import { fileName, searchLink, toCsv, toText } from '../src/lib/exportar';

const s = (name: string, artistName: string) => ({ name, artistName });

describe('llevar una playlist a otro servicio', () => {
  it('CSV con comas, comillas y sin fórmulas', () => {
    const csv = toCsv('Mi "mezcla"', [s('Lithium', 'Nirvana'), s('Hello, Goodbye', 'The "Beatles"'), s('=HYPERLINK("x")', 'A')]);
    expect(csv.startsWith('﻿Track name,Artist name,Playlist name\r\n')).toBe(true);
    const rows = csv.trim().split('\r\n');
    expect(rows[1]).toBe('Lithium,Nirvana,"Mi ""mezcla"""');
    expect(rows[2]).toContain('"Hello, Goodbye","The ""Beatles"""');
    expect(rows[3].startsWith('"\'=HYPERLINK')).toBe(true);
  });

  it('texto', () => {
    expect(toText([s('Lithium', 'Nirvana'), s('Alison', 'Slowdive')])).toBe('Nirvana - Lithium\nSlowdive - Alison');
  });

  it('enlaces de búsqueda, sin "(Remastered)" y con caracteres escapados', () => {
    expect(searchLink('spotify', s('Creep (Remastered 2009)', 'Radiohead'))).toBe('https://open.spotify.com/search/Radiohead%20Creep/tracks');
    expect(searchLink('youtube', s('A & B - Remastered 2016', 'C/D'))).toBe('https://music.youtube.com/search?q=C%2FD%20A%20%26%20B');
    expect(searchLink('apple', s('Song (feat. X)', 'Y'))).toContain('feat.');
  });

  it('nombre de archivo válido', () => {
    expect(fileName('Para hoy · 24/11: "mezcla"?')).toBe('Para hoy · 24 11 mezcla.csv');
    expect(fileName('///')).toBe('playlist.csv');
    expect(fileName('Mía', 'txt')).toBe('Mía.txt');
  });
});
