import { Injectable, Logger } from '@nestjs/common';
import { RateLimiter } from '../images/deezer.client.js';

// Clientes de las fuentes públicas y gratuitas (sin clave) que sustituyen a Last.fm:
//  - MusicBrainz: géneros de cada artista y artistas de cada género. Pide como mucho 1 petición por segundo.
//  - ListenBrainz: canciones populares de un género.
//  - Wikipedia: biografías de artistas y descripciones de géneros.
// Si una fuente no responde lanzan UpstreamError: quien llama decide si usa lo guardado.

const USER_AGENT = 'MussicSonnar/0.1';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class UpstreamError extends Error {}

type Json = Record<string, any>;

async function getJson(url: string, limiter: RateLimiter, retryOn: number[], logger: Logger): Promise<Json> {
  for (let attempt = 0; attempt < 3; attempt++) {
    await limiter.slot();
    let res: Response;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
    } catch (err) {
      if (attempt < 2) continue;
      throw new UpstreamError((err as Error).message);
    }
    if (retryOn.includes(res.status) && attempt < 2) {
      await sleep(1500 * (attempt + 1));
      continue;
    }
    if (res.status === 404) return {};
    if (!res.ok) {
      logger.warn(`${new URL(url).pathname}: ${res.status}`);
      throw new UpstreamError(`HTTP ${res.status}`);
    }
    return (await res.json()) as Json;
  }
  throw new UpstreamError('no responde');
}

@Injectable()
export class MusicBrainzClient {
  private readonly logger = new Logger('MusicBrainz');
  // Su norma: una petición por segundo como mucho
  private readonly limiter = new RateLimiter(1, 1100);

  get(path: string, params: Record<string, string>): Promise<Json> {
    const url = `https://musicbrainz.org/ws/2${path}?${new URLSearchParams({ ...params, fmt: 'json' }).toString()}`;
    return getJson(url, this.limiter, [503], this.logger);
  }

  // Lista completa de géneros (unos 2 000), un nombre por línea
  async genres(): Promise<string[]> {
    await this.limiter.slot();
    const res = await fetch('https://musicbrainz.org/ws/2/genre/all?fmt=txt', { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': USER_AGENT } }).catch((err: Error) => {
      throw new UpstreamError(err.message);
    });
    if (!res.ok) throw new UpstreamError(`HTTP ${res.status}`);
    return (await res.text())
      .split('\n')
      .map((g) => g.trim().toLowerCase())
      .filter(Boolean);
  }
}

@Injectable()
export class ListenBrainzClient {
  private readonly logger = new Logger('ListenBrainz');
  // Permite unas 30 cada 10 s
  private readonly limiter = new RateLimiter(25, 10000);

  get(path: string, params: Record<string, string>): Promise<Json> {
    return getJson(`https://api.listenbrainz.org/1${path}?${new URLSearchParams(params).toString()}`, this.limiter, [429, 503], this.logger);
  }
}

@Injectable()
export class WikipediaClient {
  private readonly logger = new Logger('Wikipedia');
  private readonly limiter = new RateLimiter(20, 1000);

  // Resumen (primer párrafo) de una página, o null si no existe
  async summary(lang: string, title: string): Promise<{ extract: string; description: string } | null> {
    const data = await getJson(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`, this.limiter, [429, 503], this.logger);
    if (!data.extract || data.type === 'disambiguation') return null;
    return { extract: String(data.extract), description: String(data.description ?? '') };
  }

  // Título de la primera página que encaja con la búsqueda
  async search(lang: string, query: string): Promise<string | null> {
    const params = new URLSearchParams({ action: 'query', list: 'search', srsearch: query, srlimit: '1', format: 'json' });
    const data = await getJson(`https://${lang}.wikipedia.org/w/api.php?${params.toString()}`, this.limiter, [429, 503], this.logger);
    return (data.query?.search?.[0]?.title as string | undefined) ?? null;
  }

  // Títulos de las páginas de una entidad de Wikidata en español e inglés
  async sitelinks(qid: string): Promise<{ es?: string; en?: string }> {
    const params = new URLSearchParams({ action: 'wbgetentities', ids: qid, props: 'sitelinks', sitefilter: 'eswiki|enwiki', format: 'json' });
    const data = await getJson(`https://www.wikidata.org/w/api.php?${params.toString()}`, this.limiter, [429, 503], this.logger);
    const links = data.entities?.[qid]?.sitelinks ?? {};
    return { es: links.eswiki?.title, en: links.enwiki?.title };
  }
}
