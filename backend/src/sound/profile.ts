// Perfil de sonido de un artista (sin llamadas externas, para poder probarlo).

export interface SoundProfile {
  energy: number; // 0-1
  valence: number; // 0-1: de triste u oscuro a alegre
  danceability: number; // 0-1
  acousticness: number; // 0-1
  instrumentalness: number; // 0-1
  tempo: number; // BPM
  tracks: number; // con cuántas canciones se ha calculado
}

// Características de una canción. `loudness` (dB) solo sirve para detectar análisis erróneos.
export type Features = Omit<SoundProfile, 'tracks'> & { loudness?: number };
export type EnergyPreference = 'calma' | 'mezcla' | 'energia';

export const FEATURES = ['energy', 'valence', 'danceability', 'acousticness', 'instrumentalness', 'tempo'] as const;
// Con menos canciones no hay perfil; con menos de 5, es de menor confianza
export const MIN_TRACKS = 3;
export const CONFIDENT_TRACKS = 5;

const clamp = (n: number) => Math.max(0, Math.min(1, n));

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// ReccoBeats analiza mal algunas canciones (sobre todo recientes): una salsa de Bad Bunny sale con
// energía 0,003 y volumen −46 dB. Se descartan los valores imposibles y las canciones que suenan 14 dB
// por debajo de lo normal en ese artista; el resto se resume con la mediana, que aguanta los valores raros.
export function isPlausible(f: Features): boolean {
  return FEATURES.every((k) => Number.isFinite(f[k])) && f.energy > 0.01 && f.valence > 0.001 && f.danceability > 0.02 && f.tempo >= 30 && f.tempo <= 260;
}

export function buildProfile(list: Features[]): SoundProfile | null {
  const plausible = list.filter(isPlausible);
  const loud = plausible.flatMap((f) => (f.loudness === undefined ? [] : [f.loudness]));
  const usual = loud.length ? median(loud) : 0;
  const ok = plausible.filter((f) => f.loudness === undefined || f.loudness >= usual - 14);
  if (ok.length < MIN_TRACKS) return null;
  const profile = { tracks: ok.length } as SoundProfile;
  for (const k of FEATURES) profile[k] = median(ok.map((f) => f[k]));
  return profile;
}

// Resumen de varios artistas (el perfil del usuario)
export function mergeProfiles(profiles: SoundProfile[]): SoundProfile | null {
  if (profiles.length === 0) return null;
  const out = { tracks: profiles.reduce((s, p) => s + p.tracks, 0) } as SoundProfile;
  for (const k of FEATURES) out[k] = profiles.reduce((s, p) => s + p[k], 0) / profiles.length;
  return out;
}

const tempo01 = (bpm: number) => clamp((bpm - 60) / 120);

// Parecido de 0 a 1 entre dos perfiles
export function soundSimilarity(a: SoundProfile, b: SoundProfile): number {
  const parts: [number, number][] = [
    [a.energy - b.energy, 1.3],
    [a.valence - b.valence, 1],
    [a.danceability - b.danceability, 1],
    [a.acousticness - b.acousticness, 1],
    [tempo01(a.tempo) - tempo01(b.tempo), 0.4],
  ];
  const total = parts.reduce((s, [, w]) => s + w, 0);
  const d = Math.sqrt(parts.reduce((s, [x, w]) => s + w * x * x, 0) / total);
  return clamp(1 - d / 0.4);
}

// "tranquilo y melancólico", "enérgico, oscuro y bailable"... null si no destaca en nada
export function describeSound(p: SoundProfile): string | null {
  const words: string[] = [];
  if (p.energy >= 0.7) words.push('enérgico');
  else if (p.energy <= 0.42) words.push('tranquilo');
  if (p.valence >= 0.6) words.push('alegre');
  else if (p.valence <= 0.35) words.push(p.energy >= 0.7 ? 'oscuro' : 'melancólico');
  if (p.danceability >= 0.65) words.push('bailable');
  if (p.acousticness >= 0.55) words.push('acústico');
  if (p.instrumentalness >= 0.5) words.push('instrumental');
  const w = words.slice(0, 3);
  if (w.length === 0) return null;
  if (w.length === 1) return w[0];
  const last = w[w.length - 1];
  return `${w.slice(0, -1).join(', ')} ${last.startsWith('i') ? 'e' : 'y'} ${last}`;
}

// Etiquetas que delatan la energía cuando no hay perfil de sonido
const CALM_TAGS =
  /ambient|chill|acoustic|singer-songwriter|lo-fi|downtempo|new age|classical|piano|dream pop|slowcore|bossa|bolero|folk(?! metal| punk)|sleep|relax|jazz|meditat/;
const LOUD_TAGS =
  /metal|punk|hardcore|techno|drum and bass|dubstep|hard rock|thrash|grindcore|trance|house|edm|phonk|\bska\b|screamo|industrial|hyperpop|dembow|reggaeton|merengue/;

// Cuánto encaja un artista con la energía pedida en el test: de 0 (nada) a 1 (mucho); 0,5 = ni sí ni no
export function energyFit(pref: EnergyPreference, sound: SoundProfile | null | undefined, tags: string[]): number {
  if (pref === 'mezcla') return 0.5;
  let level: number; // 0 = muy tranquilo, 1 = mucha energía
  if (sound) {
    level = clamp((0.75 * sound.energy + 0.25 * sound.danceability - 0.3) / 0.5);
    if (sound.tracks < CONFIDENT_TRACKS) level = 0.5 + (level - 0.5) * 0.6;
  } else {
    const top = tags.slice(0, 5);
    const loud = top.filter((t) => LOUD_TAGS.test(t)).length;
    const calm = top.filter((t) => CALM_TAGS.test(t)).length;
    level = clamp(0.5 + 0.2 * (loud - calm));
  }
  return pref === 'energia' ? level : 1 - level;
}
