import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { LastfmService } from '../lastfm/lastfm.service.js';
import { mapLimit } from '../recommendations/recommendations.service.js';

// Importar gustos: lo más escuchado de una cuenta de Last.fm y listas pegadas a mano.
// (El archivo de Spotify se lee en el navegador: aquí solo llegan los nombres elegidos.)

export interface FoundItem {
  kind: 'ARTIST' | 'TRACK';
  name: string;
  artistName?: string;
  // Reproducciones del usuario (Last.fm) u oyentes (lista)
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
  constructor(private readonly lastfm: LastfmService) {}

  async fromLastfm(user: string, period: string): Promise<{ user: string; found: FoundItem[] }> {
    const { artists, tracks } = await this.lastfm.userTop(user, period);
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

  private async track(artist: string, name: string): Promise<FoundItem | null> {
    const t = await orNull(this.lastfm.trackInfo(artist, name));
    return t && { kind: 'TRACK', name: t.name, artistName: t.artist, count: t.listeners };
  }

  private async artist(name: string): Promise<FoundItem | null> {
    const a = (await orNull(this.lastfm.findArtist(name))) ?? (await orNull(this.lastfm.artistBrief(name)));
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
