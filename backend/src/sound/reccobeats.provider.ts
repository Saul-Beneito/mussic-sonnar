import { Injectable, Logger } from '@nestjs/common';
import { normalizeName } from '../images/artist-images.service.js';
import { DeezerClient, RateLimiter } from '../images/deezer.client.js';
import { baseTitle } from '../recommendations/scoring.js';
import type { Features } from './profile.js';
import { SoundProvider } from './sound-provider.js';

// Perfiles de sonido con ReccoBeats (gratis, sin clave).
// Buscar por nombre no vale: hay muchos homónimos (110 "Nirvana"). Se identifica al artista por sus
// canciones: Deezer (el mismo artista de las fotos) → ISRC de los discos de sus canciones más
// escuchadas → esas mismas grabaciones en ReccoBeats. Si salen pocas, se completa con su catálogo.

const API = 'https://api.reccobeats.com/v1';
const MAX_ALBUMS = 4;
const PER_ALBUM = 14; // para que no pese todo en un solo disco
const MAX_ISRC = 40;
const WANTED = 30; // canciones con las que se calcula el perfil
const ENOUGH = 5;

export interface RbTrack {
  id: string;
  trackTitle: string;
  popularity: number | null;
  artists: { id: string; name: string }[];
}
interface Page<T> {
  content?: T[];
  totalPages?: number;
}
interface DzTrack {
  id: number;
  title: string;
  isrc?: string;
  artist?: { id: number };
  album?: { id: number };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isArtist = (t: RbTrack, target: string) => t.artists.some((a) => normalizeName(a.name) === target);

// Una canción puede salir varias veces (reediciones): se queda la más escuchada de cada título
export function pickTracks(tracks: RbTrack[], artist: string, limit = WANTED): RbTrack[] {
  const target = normalizeName(artist);
  const best = new Map<string, RbTrack>();
  for (const t of tracks) {
    if (!isArtist(t, target)) continue;
    const key = baseTitle(t.trackTitle) || t.trackTitle.toLowerCase();
    const cur = best.get(key);
    if (!cur || (t.popularity ?? 0) > (cur.popularity ?? 0)) best.set(key, t);
  }
  return [...best.values()].sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0)).slice(0, limit);
}

@Injectable()
export class ReccoBeatsProvider extends SoundProvider {
  private readonly logger = new Logger('ReccoBeats');
  private readonly limiter = new RateLimiter(30, 5000);

  constructor(private readonly deezer: DeezerClient) {
    super();
  }

  async artistFeatures(name: string): Promise<Features[]> {
    const { isrcs, titles } = await this.deezerTracks(name);
    const found = isrcs.length ? await this.get<Page<RbTrack>>('/track', { ids: isrcs.join(',') }) : {};
    let tracks = pickTracks(found.content ?? [], name);
    if (tracks.length < ENOUGH) {
      const id = this.artistId(tracks, name) ?? (await this.artistByName(name, titles));
      if (id) tracks = pickTracks([...tracks, ...(await this.catalogue(id))], name);
    }
    if (tracks.length === 0) return [];
    const features = await this.get<Page<Features>>('/audio-features', { ids: tracks.map((t) => t.id).join(',') });
    return features.content ?? [];
  }

  // ISRC de los discos de sus canciones más escuchadas, y los títulos de estas
  private async deezerTracks(name: string): Promise<{ isrcs: string[]; titles: string[] }> {
    const target = normalizeName(name);
    const search = await this.deezer.get<{ data?: { id: number; name: string; nb_fan?: number }[] }>('/search/artist', { q: name, limit: '5' }, true);
    const artist = (search.data ?? [])
      .filter((a) => normalizeName(a.name) === target)
      .sort((a, b) => (b.nb_fan ?? 0) - (a.nb_fan ?? 0))[0];
    if (!artist) return { isrcs: [], titles: [] };
    const top = (await this.deezer.get<{ data?: DzTrack[] }>(`/artist/${artist.id}/top`, { limit: '10' }, true)).data ?? [];
    const topIds = new Set(top.map((t) => t.id));
    const albums = [...new Set(top.flatMap((t) => (t.album ? [t.album.id] : [])))].slice(0, MAX_ALBUMS);
    const all: DzTrack[] = [];
    for (const id of albums) {
      const r = await this.deezer.get<{ data?: DzTrack[] }>(`/album/${id}/tracks`, { limit: '50' }, true);
      const own = (r.data ?? []).filter((t) => topIds.has(t.id) || t.artist?.id === artist.id);
      all.push(...own.sort((a, b) => Number(topIds.has(b.id)) - Number(topIds.has(a.id))).slice(0, PER_ALBUM));
    }
    // Primero las más escuchadas; después, el resto de esos discos
    const ordered = [...all.filter((t) => topIds.has(t.id)), ...all.filter((t) => !topIds.has(t.id))];
    const isrcs = [...new Set(ordered.flatMap((t) => (t.isrc ? [t.isrc] : [])))].slice(0, MAX_ISRC);
    return { isrcs, titles: top.map((t) => baseTitle(t.title)) };
  }

  private artistId(tracks: RbTrack[], name: string): string | null {
    const target = normalizeName(name);
    return tracks.flatMap((t) => t.artists).find((a) => normalizeName(a.name) === target)?.id ?? null;
  }

  // Por nombre, solo si es único o si alguno tiene canciones con los mismos títulos que en Deezer
  private async artistByName(name: string, titles: string[]): Promise<string | null> {
    const target = normalizeName(name);
    const r = await this.get<Page<{ id: string; name: string }>>('/artist/search', { searchText: name, size: '25' });
    const same = (r.content ?? []).filter((a) => normalizeName(a.name) === target);
    if (same.length === 1) return same[0].id;
    for (const a of same.slice(0, 4)) {
      const page = await this.get<Page<RbTrack>>(`/artist/${a.id}/track`, { size: '50' });
      if ((page.content ?? []).filter((t) => titles.includes(baseTitle(t.trackTitle))).length >= 2) return a.id;
    }
    return null;
  }

  private async catalogue(id: string): Promise<RbTrack[]> {
    const out: RbTrack[] = [];
    for (let page = 0; page < 3; page++) {
      const r = await this.get<Page<RbTrack>>(`/artist/${id}/track`, { size: '50', page: String(page) });
      out.push(...(r.content ?? []));
      if (page + 1 >= (r.totalPages ?? 0)) break;
    }
    return out;
  }

  private async get<T>(path: string, params: Record<string, string>): Promise<T> {
    const url = `${API}${path}?${new URLSearchParams(params).toString()}`;
    for (let attempt = 0; ; attempt++) {
      await this.limiter.slot();
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) }).catch((err: Error) => {
        if (attempt >= 2) throw err;
        return null;
      });
      if (res?.ok) return (await res.json()) as T;
      if (res?.status === 404) return {} as T;
      if (attempt >= 2) {
        this.logger.warn(`${path}: ${res?.status ?? 'sin respuesta'}`);
        throw new Error(`ReccoBeats ${res?.status ?? 'sin respuesta'}`);
      }
      const retry = Number(res?.headers.get('retry-after'));
      await sleep(Number.isFinite(retry) && retry > 0 ? Math.min(retry, 10) * 1000 : 1500 * (attempt + 1));
    }
  }
}
