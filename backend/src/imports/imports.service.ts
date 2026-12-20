import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { MusicService } from '../music/music.service.js';
import { mapLimit } from '../recommendations/recommendations.service.js';
import { canonicalTag, isGenreTag } from '../recommendations/scoring.js';

// Importar gustos: lo más escuchado de una cuenta de Last.fm y listas pegadas a mano.
// (El archivo de Spotify se lee en el navegador: aquí solo llegan los nombres elegidos.)

export const MAX_GENRES = 10;

export interface FoundItem {
  kind: 'ARTIST' | 'TRACK' | 'GENRE';
  name: string;
  artistName?: string;
  // Reproducciones del usuario (Last.fm), oyentes (lista) o artistas que lo tienen (géneros)
  count: number;
}
export interface ResolveResult {
  found: FoundItem[];
  missing: string[];
}

// "Artista - Canción" con cualquier guion rodeado de espacios (o tabulador)
export function splitLine(line: string): [string, string] | null {
  const m = /^(.+?)(?:\s+[-–—]\s+|\t+)(.+)$/.exec(line.trim());
  return m ? [m[1].trim(), m[2].trim()] : null;
}

@Injectable()
export class ImportsService {
  constructor(private readonly music: MusicService) {}

  async fromLastfm(user: string, period: string): Promise<{ user: string; found: FoundItem[] }> {
    const { artists, tracks } = await this.music.userTop(user, period);
    if (artists.length === 0 && tracks.length === 0) throw new NotFoundException('Esa cuenta no tiene reproducciones en ese periodo');
    return {
      user,
      found: [
        ...artists.map((a) => ({ kind: 'ARTIST' as const, name: a.name, count: a.plays })),
        ...tracks.map((t) => ({ kind: 'TRACK' as const, name: t.name, artistName: t.artist, count: t.plays })),
      ],
    };
  }

  // Cada línea puede ser un artista, "Artista - Canción" o "Canción - Artista"
  async resolve(lines: string[]): Promise<ResolveResult> {
    const results = await mapLimit(lines, 5, (line) => this.resolveLine(line));
    const found = new Map<string, FoundItem>();
    const missing: string[] = [];
    results.forEach((r, i) => {
      if (!r) missing.push(lines[i]);
      else found.set(`${r.kind}|${r.artistName ?? ''}|${r.name}`.toLowerCase(), r);
    });
    return { found: [...found.values()], missing };
  }

  private async resolveLine(line: string): Promise<FoundItem | null> {
    const parts = splitLine(line);
    if (parts) {
      // Se miran los dos órdenes y gana el más escuchado: existe una canción "Nirvana" de un grupo "Lithium"
      const [a, b] = parts;
      const options = (await Promise.all([this.track(a, b), this.track(b, a)])).flatMap((t) => (t ? [t] : []));
      if (options.length) return options.sort((x, y) => y.count - x.count)[0];
    }
    return this.artist(line);
  }

  // Los géneros más repetidos entre los artistas de una lista: cuenta cuántos artistas tienen cada uno
  // (sus 5 etiquetas principales) y desempata por lo que pesa cada artista en la lista
  async genres(artists: { name: string; count: number }[], limit = MAX_GENRES): Promise<FoundItem[]> {
    const briefs = await mapLimit(artists, 5, async (a) => ({ weight: a.count, tags: (await this.music.artistBrief(a.name).catch(() => null))?.tags ?? [] }));
    const found = new Map<string, { artists: number; weight: number }>();
    for (const b of briefs) {
      const tags = new Set(b.tags.slice(0, 5).map(canonicalTag).filter(isGenreTag));
      for (const t of tags) {
        const g = found.get(t) ?? { artists: 0, weight: 0 };
        found.set(t, { artists: g.artists + 1, weight: g.weight + b.weight });
      }
    }
    return [...found.entries()]
      .sort((a, b) => b[1].artists - a[1].artists || b[1].weight - a[1].weight)
      .slice(0, limit)
      .map(([name, g]) => ({ kind: 'GENRE' as const, name, count: g.artists }));
  }

  private async track(artist: string, name: string): Promise<FoundItem | null> {
    const t = await orNull(this.music.trackInfo(artist, name));
    return t && { kind: 'TRACK', name: t.name, artistName: t.artist, count: t.listeners };
  }

  private async artist(name: string): Promise<FoundItem | null> {
    const a = (await orNull(this.music.findArtist(name))) ?? (await orNull(this.music.artistBrief(name)));
    return a && a.listeners > 0 ? { kind: 'ARTIST', name: a.name, count: a.listeners } : null;
  }
}

// "No existe" (404) es un resultado normal; que el servicio no responda es un error y se avisa
async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (err) {
    if (err instanceof HttpException && err.getStatus() === 404) return null;
    throw err;
  }
}
