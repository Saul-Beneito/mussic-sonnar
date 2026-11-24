import { buildProfile, describeSound, energyFit, mergeProfiles, soundSimilarity, type Features, type SoundProfile } from './profile.js';
import { pickTracks, type RbTrack } from './reccobeats.provider.js';

const song = (f: Partial<Features> = {}): Features => ({
  energy: 0.7,
  valence: 0.5,
  danceability: 0.6,
  acousticness: 0.2,
  instrumentalness: 0,
  tempo: 120,
  loudness: -6,
  ...f,
});
const profile = (f: Partial<SoundProfile> = {}): SoundProfile => ({
  energy: 0.7,
  valence: 0.5,
  danceability: 0.6,
  acousticness: 0.2,
  instrumentalness: 0,
  tempo: 120,
  tracks: 10,
  ...f,
});

describe('buildProfile', () => {
  it('necesita 3 canciones con datos', () => {
    expect(buildProfile([song(), song()])).toBeNull();
    expect(buildProfile([song(), song(), song()])?.tracks).toBe(3);
  });

  it('usa la mediana y descarta los análisis erróneos', () => {
    const p = buildProfile([
      song({ energy: 0.6 }),
      song({ energy: 0.7 }),
      song({ energy: 0.8 }),
      song({ energy: 0.003, loudness: -46 }), // imposible
      song({ energy: 0.2, loudness: -35 }), // suena muy por debajo del resto del artista
      song({ valence: 0.00001 }),
    ]);
    expect(p).toMatchObject({ tracks: 3, energy: 0.7 });
  });

  it('no descarta a un artista que suena siempre bajito', () => {
    const quiet = [-27, -20, -19].map((loudness) => song({ energy: 0.1, loudness }));
    expect(buildProfile(quiet)?.tracks).toBe(3);
  });
});

describe('soundSimilarity', () => {
  it('1 si suenan igual y baja cuanto más distintos', () => {
    const a = profile();
    expect(soundSimilarity(a, a)).toBe(1);
    expect(soundSimilarity(a, profile({ energy: 0.8 }))).toBeGreaterThan(0.7);
    expect(soundSimilarity(a, profile({ energy: 0.1, acousticness: 0.95, danceability: 0.2 }))).toBe(0);
  });
});

describe('describeSound', () => {
  it('describe lo que destaca', () => {
    expect(describeSound(profile({ energy: 0.9, valence: 0.2 }))).toBe('enérgico y oscuro');
    expect(describeSound(profile({ energy: 0.3, valence: 0.2, danceability: 0.3, acousticness: 0.1, instrumentalness: 0.8 }))).toBe(
      'tranquilo, melancólico e instrumental',
    );
    expect(describeSound(profile({ energy: 0.6 }))).toBeNull();
  });
});

describe('energyFit', () => {
  it('con perfil de sonido', () => {
    const calm = profile({ energy: 0.2, danceability: 0.3 });
    expect(energyFit('calma', calm, [])).toBe(1);
    expect(energyFit('energia', calm, [])).toBe(0);
    expect(energyFit('mezcla', calm, [])).toBe(0.5);
  });

  it('sin perfil, según las etiquetas', () => {
    expect(energyFit('energia', null, ['thrash metal', 'metal'])).toBeGreaterThan(0.8);
    expect(energyFit('calma', null, ['ambient', 'piano'])).toBeGreaterThan(0.8);
    expect(energyFit('calma', null, ['pop'])).toBe(0.5);
    expect(energyFit('calma', null, ['folk metal'])).toBeLessThan(0.5);
  });
});

describe('mergeProfiles', () => {
  it('hace la media', () => {
    expect(mergeProfiles([])).toBeNull();
    expect(mergeProfiles([profile({ energy: 0.2 }), profile({ energy: 0.6 })])?.energy).toBeCloseTo(0.4);
  });
});

describe('pickTracks', () => {
  const t = (id: string, trackTitle: string, popularity: number, artist = 'ROSALÍA'): RbTrack => ({
    id,
    trackTitle,
    popularity,
    artists: [{ id: 'x', name: artist }],
  });

  it('solo las del artista, sin repetir título y por popularidad', () => {
    const out = pickTracks(
      [t('1', 'Malamente', 20), t('2', 'Malamente - Remastered', 60), t('3', 'Otra', 90, 'Otro artista'), t('4', 'Saoko', 70)],
      'Rosalía',
    );
    expect(out.map((x) => x.id)).toEqual(['4', '2']);
  });
});
