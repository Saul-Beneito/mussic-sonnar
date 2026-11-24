import type { SoundProfile } from '../sound/profile.js';
import { DEFAULT_CONFIG } from './config.js';
import { canonicalTag, discoveryScore, firstClause, isGenreTag, musicalScore, rank, rankTracks, soundMatch, trackKey, type Candidate } from './scoring.js';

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

describe('perfiles de sonido', () => {
  const sound = (energy: number, valence = 0.3): SoundProfile => ({
    energy,
    valence,
    danceability: 0.3,
    acousticness: 0.1,
    instrumentalness: 0,
    tempo: 120,
    tracks: 10,
  });
  const seedSounds = [{ name: 'Slowdive', sound: sound(0.8) }];
  const make = (name: string, s: SoundProfile | null): Candidate => ({ ...cand(name, 500_000, ['shoegaze'], [['Slowdive', 0.5]], ['shoegaze']), sound: s });

  it('con todo lo demás igual, gana el que suena más parecido', () => {
    const out = rank([make('Distinto', sound(0.2)), make('Igual', sound(0.82))], { ...options, mode: 'parecidos', seedSounds });
    expect(out.map((r) => r.name)).toEqual(['Igual', 'Distinto']);
    expect(out[0].reason).toContain('su sonido es enérgico y oscuro, como el de Slowdive');
  });

  it('no penaliza a quien no tiene datos', () => {
    expect(musicalScore(null, 0.5, 0.5)).toBe(0.5);
    expect(musicalScore(null, null, 0.5)).toBeNull();
    const [r] = rank([cand('Diminuto', 900, ['shoegaze'], [], ['shoegaze'])], { ...options, mode: 'descubrimiento', seedSounds });
    expect(r.score).toBeGreaterThan(40);
  });

  it('la energía del test cambia el orden y sale en el motivo', () => {
    const list = [make('Tranquilo', sound(0.2)), make('Intenso', sound(0.95))];
    const calma = rank(list, { ...options, mode: 'descubrimiento', energy: 'calma' });
    const energia = rank(list, { ...options, mode: 'descubrimiento', energy: 'energia' });
    expect(calma[0].name).toBe('Tranquilo');
    expect(calma[0].reason).toContain('tiene el sonido tranquilo que buscas');
    expect(energia[0].name).toBe('Intenso');
  });

  it('lo que ya se recomendó otro día baja un poco', () => {
    const visto = { ...make('Visto', null), shown: true };
    expect(rank([visto, make('Nuevo', null)], { ...options, mode: 'descubrimiento' })[0].name).toBe('Nuevo');
  });

  it('los pesos salen de la configuración', () => {
    const soloDescubrimiento = { genero: 0, musical: 0, relacionados: 0, descubrimiento: 1 };
    const config = { ...DEFAULT_CONFIG, modos: { ...DEFAULT_CONFIG.modos, parecidos: soloDescubrimiento } };
    const list = [cand('Grande', 3_000_000, ['shoegaze'], [['Slowdive', 1]], ['shoegaze']), cand('Pequeño', 5_000, ['shoegaze'], [['Slowdive', 0.2]], ['shoegaze'])];
    expect(rank(list, { ...options, mode: 'parecidos' })[0].name).toBe('Grande');
    expect(rank(list, { ...options, mode: 'parecidos', config })[0].name).toBe('Pequeño');
  });
});

describe('soundMatch', () => {
  it('no compara a un artista consigo mismo', () => {
    const s = { energy: 0.5, valence: 0.5, danceability: 0.5, acousticness: 0.5, instrumentalness: 0, tempo: 120, tracks: 10 };
    expect(soundMatch('Slowdive', s, [{ name: 'slowdive', sound: s }])).toBeNull();
    expect(soundMatch('Ride', s, [{ name: 'Slowdive', sound: s }])?.value).toBe(1);
  });
});

describe('etiquetas', () => {
  it('descarta ciudades, sellos y países, y unifica las que se escriben distinto', () => {
    expect(['vancouver', 'colombia', '4ad', 'puerto rico', 'guitar'].some(isGenreTag)).toBe(false);
    expect(['dreampop', 'Dream-Pop', 'hip hop', 'r&b', 'reguetón'].map(canonicalTag)).toEqual(['dream pop', 'dream pop', 'hip-hop', 'rnb', 'reggaeton']);
    expect(canonicalTag('spanish rock')).toBe('spanish rock');
  });
});
