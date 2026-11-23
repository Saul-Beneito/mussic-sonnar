import { discoveryScore, firstClause, isGenreTag, rank, rankTracks, trackKey, type Candidate } from './scoring.js';

const cand = (name: string, listeners: number, tags: string[], links: [string, number][] = [], genreHits: string[] = []): Candidate => ({
  name,
  listeners,
  tags,
  links: links.map(([seed, match]) => ({ seed, match })),
  genreHits,
  neighborHits: [],
});

const options = { emerging: 30, userGenres: new Set(['shoegaze']), profileTags: new Set(['shoegaze', 'dream pop']) };

describe('discoveryScore', () => {
  it('da más puntos cuanto menos oyentes', () => {
    expect(discoveryScore(500)).toBe(1);
    expect(discoveryScore(5_000_000)).toBe(0);
    expect(discoveryScore(50_000)).toBeGreaterThan(discoveryScore(500_000));
  });
});

describe('isGenreTag', () => {
  it('descarta décadas, países y "seen live"', () => {
    expect(['90s', '1990s', 'seen live', 'spain', 'british'].some(isGenreTag)).toBe(false);
    expect(['shoegaze', 'post-punk', 'flamenco'].every(isGenreTag)).toBe(true);
  });
});

describe('rank', () => {
  const famoso = cand('Famoso', 2_500_000, ['shoegaze'], [['Slowdive', 0.9]], ['shoegaze']);
  const pequeno = cand('Pequeño', 20_000, ['shoegaze'], [['Slowdive', 0.6]], ['shoegaze']);
  const lejano = cand('Lejano', 30_000, ['jazz', 'fusion', 'funk'], [['Slowdive', 0.12]]);
  const suelto = cand('Suelto', 10_000, ['pop']);

  it('en "parecidos" gana el más similar; en "fuera", lo nuevo y poco conocido', () => {
    const parecidos = rank([famoso, pequeno, lejano], { ...options, mode: 'parecidos' }).map((r) => r.name);
    expect(parecidos[0]).toBe('Famoso');
    expect(parecidos).not.toContain('Lejano'); // relación demasiado débil
    const fuera = rank([famoso, pequeno, lejano], { ...options, mode: 'fuera' }).map((r) => r.name);
    expect(fuera[0]).toBe('Lejano');
  });

  it('preferir emergentes sube a los artistas pequeños', () => {
    const conDescubrimiento = (emerging: number) =>
      rank([famoso, pequeno], { ...options, emerging, mode: 'descubrimiento' }).map((r) => r.name);
    expect(conDescubrimiento(90)[0]).toBe('Pequeño');
  });

  it('no recomienda lo que no tiene relación con tus gustos (salvo en "fuera")', () => {
    expect(rank([suelto], { ...options, mode: 'descubrimiento' })).toHaveLength(0);
  });

  it('explica el motivo', () => {
    const [r] = rank([pequeno], { ...options, mode: 'descubrimiento' });
    expect(r.reason).toBe('Se parece a Slowdive, encaja con tu gusto por el shoegaze, es un artista emergente (20 mil oyentes)');
    expect(r.emerging).toBe(true);
  });

  it('reparte entre tus artistas: como mucho 4 por artista si hay alternativas', () => {
    const deA = Array.from({ length: 8 }, (_, i) => cand(`A${i}`, 50_000, ['shoegaze'], [['A', 0.9 - i * 0.01]], ['shoegaze']));
    const deB = Array.from({ length: 4 }, (_, i) => cand(`B${i}`, 50_000, ['shoegaze'], [['B', 0.5]], ['shoegaze']));
    const names = rank([...deA, ...deB], { ...options, mode: 'descubrimiento', limit: 8 }).map((r) => r.name);
    expect(names.filter((n) => n.startsWith('B'))).toHaveLength(4);
  });
});

describe('rankTracks', () => {
  const seeds = [
    { name: 'Alison', artist: 'Slowdive' },
    { name: 'Creep', artist: 'Radiohead' },
  ];
  const lists = [
    [
      { name: 'When You Sleep', artist: 'my bloody valentine', match: 0.4 },
      { name: 'Sometimes', artist: 'my bloody valentine', match: 0.35 },
      { name: 'Loomer', artist: 'my bloody valentine', match: 0.3 },
      { name: 'Alison', artist: 'Slowdive', match: 0.9 },
    ],
    [
      { name: 'Karma Police', artist: 'Radiohead', match: 0.2 },
      { name: 'When You Sleep', artist: 'my bloody valentine', match: 0.1 },
    ],
  ];

  it('mezcla las canciones de cada semilla, no repite las tuyas y limita por artista', () => {
    const out = rankTracks(seeds, lists, { known: new Set([trackKey('Slowdive', 'Alison')]) });
    const names = out.map((t) => t.name);
    expect(names).not.toContain('Alison');
    expect(names).toContain('Karma Police');
    expect(names.filter((n) => ['When You Sleep', 'Sometimes', 'Loomer'].includes(n))).toHaveLength(2);
  });

  it('explica de qué canción sale y sube las que se parecen a varias', () => {
    const out = rankTracks(seeds, lists, { known: new Set() });
    expect(out.find((t) => t.name === 'Karma Police')?.reason).toBe('Parecida a «Creep» de Radiohead');
    expect(out.find((t) => t.name === 'When You Sleep')?.reason).toBe('Parecida a «Alison» y «Creep»');
  });
});

describe('firstClause', () => {
  it('se queda con el primer motivo en minúscula', () => {
    expect(firstClause('Se parece a Slowdive, encaja con tu gusto por el shoegaze')).toBe('se parece a Slowdive');
  });
});

describe('trackKey', () => {
  it('trata como la misma canción las versiones editadas o remasterizadas', () => {
    expect(trackKey('Lole Y Manuel', 'Tu Mira (Edit)')).toBe(trackKey('lole y manuel', 'Tu Mira - Edit'));
    expect(trackKey('Radiohead', 'Creep [Remastered]')).toBe(trackKey('Radiohead', 'Creep'));
  });
});

describe('no me gusta', () => {
  it('lo muy parecido a algo que no te gusta baja en la clasificación', () => {
    const a = cand('Parecido a lo que no te gusta', 50_000, ['shoegaze'], [['Slowdive', 0.8]], ['shoegaze']);
    const b = cand('Otro', 50_000, ['shoegaze'], [['Slowdive', 0.7]], ['shoegaze']);
    expect(rank([a, b], { ...options, mode: 'descubrimiento' })[0].name).toBe('Parecido a lo que no te gusta');
    a.penalty = 0.9;
    const after = rank([a, b], { ...options, mode: 'descubrimiento' });
    expect(after[0].name).toBe('Otro');
    expect(after.find((r) => r.name === 'Parecido a lo que no te gusta')!.score).toBeLessThan(after[0].score);
  });
});
