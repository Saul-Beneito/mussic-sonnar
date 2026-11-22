import { Injectable, Logger } from '@nestjs/common';
import { baseTitle } from '../recommendations/scoring.js';
import { normalizeName } from './artist-images.service.js';
import { DeezerClient } from './deezer.client.js';

// Fragmentos de 30 segundos de las canciones (API pública de Deezer, sin clave).
// El enlace del fragmento caduca a los ~15 minutos, así que se guarda solo 10 minutos.
// Solo se acepta si coinciden artista y título (sin contar "(Edit)", "- Remastered", tildes...).

interface DeezerTrack {
  title: string;
  title_short?: string;
  preview?: string;
  artist?: { name: string };
}

const FOUND_MS = 10 * 60 * 1000;
const MISSING_MS = 60 * 60 * 1000;

export function pickPreview(artist: string, track: string, results: DeezerTrack[]): string | null {
  const a = normalizeName(artist);
  const t = normalizeName(baseTitle(track));
  const match = results.find(
    (r) =>
      r.preview &&
      normalizeName(r.artist?.name ?? '') === a &&
      (normalizeName(baseTitle(r.title)) === t || normalizeName(baseTitle(r.title_short ?? '')) === t),
  );
  return match?.preview ?? null;
}

@Injectable()
export class PreviewsService {
  private readonly logger = new Logger('Fragmentos');
  private readonly cache = new Map<string, { expires: number; value: string | null }>();

  constructor(private readonly deezer: DeezerClient) {}

  // Olvida un enlace (por ejemplo, porque ha caducado) para pedir uno nuevo
  forget(artist: string, track: string): void {
    this.cache.delete(`${normalizeName(artist)}|${normalizeName(baseTitle(track))}`);
  }

  async find(artist: string, track: string): Promise<string | null> {
    const key = `${normalizeName(artist)}|${normalizeName(baseTitle(track))}`;
    const hit = this.cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    let value: string | null = null;
    try {
      const json = await this.deezer.get<{ data?: DeezerTrack[] }>('/search/track', { q: `${artist} ${baseTitle(track) || track}`, limit: '10' });
      value = pickPreview(artist, track, json.data ?? []);
    } catch (err) {
      this.logger.warn(`${artist} - ${track}: ${(err as Error).message}`);
      return null;
    }
    if (this.cache.size > 5000) this.cache.clear();
    this.cache.set(key, { expires: Date.now() + (value ? FOUND_MS : MISSING_MS), value });
    return value;
  }
}
