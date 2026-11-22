// Curiosidades de un álbum a partir de datos reales (sin inventar nada).

import { baseTitle } from '../recommendations/scoring.js';

export interface AlbumTrack {
  name: string;
  duration: number; // segundos (0 si no se sabe)
  popular: boolean; // entre las más escuchadas del artista
}

export interface AlbumFactsInput {
  name: string;
  artist: string;
  tracks: AlbumTrack[];
  listeners: number;
  playcount: number;
  tags: string[];
  releaseDate: string | null; // AAAA-MM-DD
  label: string | null;
  artistTopTracks: string[]; // de más a menos escuchada
  artistTopAlbums: string[]; // de más a menos escuchado
}

const dateFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function formatDuration(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.', ',')} millones de`;
  if (n >= 1_000) return `${Math.round(n / 1_000).toLocaleString('es')} mil`;
  return String(n);
}

export function buildFacts(a: AlbumFactsInput): string[] {
  const facts: string[] = [];

  if (a.releaseDate && /^\d{4}-\d{2}-\d{2}$/.test(a.releaseDate) && !a.releaseDate.endsWith('-00')) {
    const date = dateFormat.format(new Date(`${a.releaseDate}T00:00:00Z`));
    const years = new Date().getUTCFullYear() - Number(a.releaseDate.slice(0, 4));
    const ago = years >= 2 ? ` (hace ${years} años)` : '';
    facts.push(a.label ? `Salió el ${date}${ago} con el sello ${a.label}.` : `Salió el ${date}${ago}.`);
  }

  const total = a.tracks.reduce((s, t) => s + t.duration, 0);
  if (a.tracks.length > 0) {
    const min = Math.round(total / 60);
    facts.push(total > 0 ? `Tiene ${a.tracks.length} canciones y dura ${min} minutos.` : `Tiene ${a.tracks.length} canciones.`);
  }

  const longest = [...a.tracks].sort((x, y) => y.duration - x.duration)[0];
  if (longest && longest.duration >= 60 && a.tracks.length > 2) {
    facts.push(`La canción más larga es «${longest.name}», con ${formatDuration(longest.duration)}.`);
  }

  // La más escuchada del disco, según el top de canciones del artista
  const inAlbum = new Set(a.tracks.map((t) => baseTitle(t.name)));
  const top = a.artistTopTracks.find((t) => inAlbum.has(baseTitle(t)));
  if (top) {
    const pos = a.artistTopTracks.indexOf(top);
    facts.push(
      pos === 0
        ? `Incluye «${top}», la canción más escuchada de ${a.artist}.`
        : `Su canción más escuchada es «${top}», la número ${pos + 1} de ${a.artist}.`,
    );
  }

  const rank = a.artistTopAlbums.findIndex((n) => baseTitle(n) === baseTitle(a.name));
  if (rank === 0) facts.push(`Es el disco más escuchado de ${a.artist}.`);
  else if (rank > 0 && rank < 5) facts.push(`Es el ${rank + 1}.º disco más escuchado de ${a.artist}.`);

  if (a.listeners > 0) {
    facts.push(`Lo han escuchado ${formatCount(a.listeners)} personas, con ${formatCount(a.playcount)} reproducciones en total.`);
  }

  if (a.tags.length >= 2) facts.push(`Se suele describir como ${a.tags.slice(0, 3).join(', ').toLowerCase()}.`);

  return facts;
}
