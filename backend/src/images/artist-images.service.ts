import { Injectable, Logger } from '@nestjs/common';
import { DeezerClient } from './deezer.client.js';

// Fotos de artistas. Last.fm ya no las da, así que se buscan en la API pública de Deezer
// (gratuita y sin clave). Solo se acepta la foto si el nombre coincide exactamente,
// para no enseñar la de otro artista. Se guarda en memoria una semana (también "no hay foto"; los errores de Deezer no se guardan).

const TTL_MS = 7 * 24 * 60 * 60 * 1000;

// "Lole y Manuel" = "Lole Y Manuel", "Sílvia Pérez Cruz" = "Silvia Perez Cruz"
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '');
}

interface DeezerArtist {
  name: string;
  picture_big?: string;
  picture_xl?: string;
  nb_fan?: number;
}

// Elige la foto del resultado con el mismo nombre (y más seguidores si hay varios)
export function pickPicture(name: string, results: DeezerArtist[], size: 'big' | 'xl' = 'big'): string | null {
  const target = normalizeName(name);
  const same = results.filter((a) => normalizeName(a.name) === target).sort((a, b) => (b.nb_fan ?? 0) - (a.nb_fan ?? 0));
  const url = size === 'xl' ? same[0]?.picture_xl : same[0]?.picture_big;
  // Sin foto, Deezer devuelve una ruta vacía: /images/artist//...
  return url && !url.includes('/artist//') ? url : null;
}

@Injectable()
export class ArtistImagesService {
  private readonly logger = new Logger('Fotos');
  private readonly cache = new Map<string, { expires: number; value: DeezerArtist[] }>();

  constructor(private readonly deezer: DeezerClient) {}

  // null = no hay foto; undefined = Deezer no ha respondido ahora (no se guarda, se puede reintentar)
  async find(name: string, size: 'big' | 'xl' = 'big'): Promise<string | null | undefined> {
    const key = normalizeName(name);
    if (!key) return null;
    let results = this.cache.get(key);
    if (!results || results.expires < Date.now()) {
      let data: DeezerArtist[] = [];
      try {
        const json = await this.deezer.get<{ data?: DeezerArtist[] }>('/search/artist', { q: name, limit: '5' });
        data = json.data ?? [];
      } catch (err) {
        this.logger.warn(`${name}: ${(err as Error).message}`);
        return undefined; // no se guarda: se reintentará
      }
      if (this.cache.size > 5000) this.cache.clear();
      results = { expires: Date.now() + TTL_MS, value: data };
      this.cache.set(key, results);
    }
    return pickPicture(name, results.value, size);
  }
}
