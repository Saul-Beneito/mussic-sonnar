import { HttpException, Injectable, Logger } from '@nestjs/common';
import { normalizeName } from '../images/artist-images.service.js';
import { DeezerClient } from '../images/deezer.client.js';
import { LastfmService } from '../lastfm/lastfm.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { soundKey } from '../sound/sound.service.js';
import { INSTRUMENTAL, detectArtist, titleLanguage, type ArtistLanguages, type Language } from './detect.js';

// Idioma de cada artista, guardado en la base de datos. Los que faltan se calculan en segundo plano.

const DAY = 24 * 60 * 60 * 1000;
const KNOWN_MS = 90 * DAY;
const UNKNOWN_MS = 7 * DAY;
const CONCURRENCY = 5;
const MAX_QUEUE = 600;
const ENOUGH_TITLES = 12;

export interface LanguageFilter {
  // Si el artista canta en alguno de los idiomas elegidos (sin datos: no, porque se ha pedido solo ese idioma)
  artist: (name: string) => boolean;
  // Por canción: un artista puede cantar en varios idiomas
  track: (artist: string, title: string) => boolean;
  languagesOf: (name: string) => ArtistLanguages | undefined;
  pending: number;
}

export function makeFilter(selected: Language[], found: Map<string, ArtistLanguages>, pending = 0): LanguageFilter {
  const wanted = new Set<Language>(selected);
  const all = (l: ArtistLanguages | undefined): Language[] => {
    if (!l) return [];
    return l.main ? [l.main, ...l.others] : l.others;
  };
  return {
    artist: (name) => all(found.get(soundKey(name))).some((l) => wanted.has(l)),
    track: (artist, title) => {
      const langs = found.get(soundKey(artist));
      const own = all(langs);
      // Si es de un artista instrumental, no tiene idioma aunque el título esté en inglés
      if (langs?.main === INSTRUMENTAL) return wanted.has(INSTRUMENTAL);
      const clear = titleLanguage(title, langs?.main ?? null);
      // El título en inglés de un artista japonés o coreano no dice en qué canta
      const trusted = clear && !(clear === 'en' && (langs?.main === 'ja' || langs?.main === 'ko' || langs?.main === 'zh')) ? clear : null;
      if (trusted) return wanted.has(trusted);
      return langs?.main ? wanted.has(langs.main) : own.some((l) => wanted.has(l));
    },
    languagesOf: (name) => found.get(soundKey(name)),
    pending,
  };
}

@Injectable()
export class LanguageService {
  private readonly logger = new Logger('Idiomas');
  private readonly jobs = new Map<string, Promise<void>>();
  private readonly queue: (() => void)[] = [];
  private running = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly lastfm: LastfmService,
    private readonly deezer: DeezerClient,
  ) {}

  // Filtro para esos artistas. Espera como mucho `waitMs` a los que falten por calcular.
  async filter(selected: Language[], names: string[], waitMs: number): Promise<LanguageFilter> {
    const { found, pending } = await this.languages(names, waitMs);
    return makeFilter(selected, found, pending);
  }

  async languages(names: string[], waitMs: number): Promise<{ found: Map<string, ArtistLanguages>; pending: number }> {
    const wanted = new Map(names.map((n) => [soundKey(n), n]));
    const keys = [...wanted.keys()].filter(Boolean);
    const found = await this.read(keys);
    const missing = keys.filter((k) => !found.has(k));
    if (missing.length) {
      const jobs = missing.map((k) => this.schedule(k, wanted.get(k)!));
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([Promise.all(jobs), new Promise((r) => (timer = setTimeout(r, waitMs)))]);
      clearTimeout(timer);
      (await this.read(missing)).forEach((v, k) => found.set(k, v));
    }
    return { found, pending: keys.filter((k) => !found.has(k) && this.jobs.has(k)).length };
  }

  private async read(keys: string[]): Promise<Map<string, ArtistLanguages>> {
    const rows = await this.prisma.artistLanguage.findMany({ where: { key: { in: keys } } });
    const out = new Map<string, ArtistLanguages>();
    for (const r of rows) {
      if (Date.now() - r.updatedAt.getTime() > (r.main ? KNOWN_MS : UNKNOWN_MS)) continue;
      out.set(r.key, { main: r.main as Language | null, others: r.others as Language[] });
    }
    return out;
  }

  private schedule(key: string, name: string): Promise<void> {
    const running = this.jobs.get(key);
    if (running) return running;
    if (this.queue.length >= MAX_QUEUE) return Promise.resolve();
    const job = new Promise<void>((resolve) => {
      this.queue.push(() => {
        void this.compute(key, name).finally(() => {
          this.jobs.delete(key);
          this.running--;
          resolve();
          this.pump();
        });
      });
    });
    this.jobs.set(key, job);
    this.pump();
    return job;
  }

  private pump() {
    while (this.running < CONCURRENCY && this.queue.length) {
      this.running++;
      this.queue.shift()!();
    }
  }

  private async compute(key: string, name: string): Promise<void> {
    try {
      const { titles, tags } = await this.evidence(name);
      const { main, others } = detectArtist(titles, tags);
      const data = { name, main, others };
      await this.prisma.artistLanguage.upsert({ where: { key }, create: { key, ...data }, update: { ...data, updatedAt: new Date() } });
    } catch (err) {
      // El servicio no ha respondido: no se guarda, se reintentará la próxima vez
      this.logger.warn(`${name}: ${(err as Error).message}`);
    }
  }

  // Títulos y etiquetas. Primero Last.fm (una llamada); si faltan títulos, Deezer.
  private async evidence(name: string): Promise<{ titles: string[]; tags: string[] }> {
    const missing = (err: unknown) => err instanceof HttpException && err.getStatus() === 404;
    let failed = false;
    const safe = async <T>(p: Promise<T>, empty: T): Promise<T> =>
      p.catch((err: unknown) => {
        if (!missing(err)) failed = true;
        return empty;
      });
    const [titles, brief] = await Promise.all([safe(this.lastfm.trackTitles(name), [] as string[]), safe(this.lastfm.artistBrief(name), null)]);
    const tags = brief?.tags ?? [];
    if (titles.length >= ENOUGH_TITLES) return { titles, tags };
    const more = await this.deezerTitles(name).catch(() => {
      failed = true;
      return [] as string[];
    });
    const all = [...titles, ...more];
    // Sin ningún dato por un fallo: mejor reintentar que guardar "no se sabe"
    if (all.length === 0 && tags.length === 0 && failed) throw new Error('sin datos');
    return { titles: all, tags };
  }

  private async deezerTitles(name: string): Promise<string[]> {
    const target = normalizeName(name);
    const search = await this.deezer.get<{ data?: { id: number; name: string; nb_fan?: number }[] }>('/search/artist', { q: name, limit: '5' });
    const artist = (search.data ?? []).filter((a) => normalizeName(a.name) === target).sort((a, b) => (b.nb_fan ?? 0) - (a.nb_fan ?? 0))[0];
    if (!artist) return [];
    const top = await this.deezer.get<{ data?: { title: string }[] }>(`/artist/${artist.id}/top`, { limit: '50' });
    return (top.data ?? []).map((t) => t.title);
  }
}

// Etiquetas de Last.fm con artistas que cantan en cada idioma, para encontrar más cuando se elige uno
export const LANGUAGE_TAGS: Partial<Record<Language, string[]>> = {
  es: ['spanish', 'en español', 'rock en espanol', 'latin', 'indie español', 'spanish indie', 'latin pop', 'rap español'],
  en: ['british', 'american'],
  ca: ['catalan', 'català', 'rock catala', 'pop català'],
  gl: ['galego', 'galician', 'galicia'],
  eu: ['euskera', 'basque', 'euskal musika'],
  pt: ['brazilian', 'portuguese', 'mpb', 'fado', 'musica brasileira'],
  fr: ['french', 'chanson francaise', 'rap francais', 'francophone'],
  it: ['italian', 'italiano', 'cantautori', 'musica italiana'],
  de: ['german', 'deutsch', 'deutschrap', 'deutschrock', 'deutschpop'],
  nl: ['dutch', 'nederlandstalig', 'nederhop'],
  sv: ['swedish', 'svenskt', 'svensk pop'],
  is: ['icelandic'],
  pl: ['polish', 'polskie', 'polski rap'],
  tr: ['turkish', 'turkce', 'turkish rock'],
  ru: ['russian', 'russian rock', 'russian pop'],
  uk: ['ukrainian'],
  el: ['greek', 'ellinika'],
  ja: ['j-pop', 'j-rock', 'japanese', 'j-indie'],
  ko: ['k-pop', 'korean', 'k-indie', 'korean indie'],
  zh: ['mandopop', 'c-pop', 'cantopop', 'chinese'],
  ar: ['arabic', 'arabic pop', 'rai'],
  he: ['hebrew', 'israeli'],
  hi: ['hindi', 'bollywood', 'indian'],
  [INSTRUMENTAL]: ['instrumental', 'ambient', 'post-rock', 'classical'],
};
