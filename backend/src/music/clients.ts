import { Injectable, Logger } from '@nestjs/common';
import { RateLimiter } from '../images/deezer.client.js';

// Clientes de las fuentes públicas y gratuitas (sin clave) que sustituyen a Last.fm:
//  - MusicBrainz: géneros de cada artista y artistas de cada género. Pide como mucho 1 petición por segundo.
//  - ListenBrainz: canciones populares de un género.
//  - Wikidata: géneros de los artistas por su ID de Deezer. Se pide a la vez que MusicBrainz, por si este falla.
//  - Wikipedia: biografías de artistas y descripciones de géneros.
// Si una fuente no responde lanzan UpstreamError: quien llama decide si usa lo guardado.

const USER_AGENT = 'MussicSonnar/0.1';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class UpstreamError extends Error {}
// No se le ha preguntado: hace poco que fallaba. Ya se avisó entonces en el registro.
export class RestingError extends UpstreamError {}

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

// Cuando MusicBrainz está saturado contesta 503 a muchas peticiones. Como solo se le puede preguntar una vez por
// segundo, insistir deja a toda la web esperando. Así que:
//  - cada petición se intenta 2 veces como mucho;
//  - tras MB_MAX_FAILS fallos seguidos se le deja descansar MB_REST_MS: lo que esperaba turno falla al momento
//    y quien llama sigue con lo guardado o sin géneros;
//  - si ya hay MB_MAX_QUEUE peticiones en cola, las nuevas tampoco esperan.
const MB_ATTEMPTS = 2;
const MB_MAX_FAILS = 4;
const MB_REST_MS = 60_000;
const MB_MAX_QUEUE = 12;
const MB_TROUBLE_MS = 2 * 60_000;

@Injectable()
export class MusicBrainzClient {
  private readonly logger = new Logger('MusicBrainz');
  // Su norma: una petición por segundo como mucho
  private readonly limiter = new RateLimiter(1, 1100);
  private fails = 0;
  private restUntil = 0;
  private lastTrouble = 0;
  // Los que esperan turno: se les avisa si se deja de preguntar
  private readonly waiting = new Set<(err: Error) => void>();

  // ¿Ha dejado algo sin contestar hace poco? Lo calculado entonces puede tener menos géneros
  get troubled(): boolean {
    return Date.now() - this.lastTrouble < MB_TROUBLE_MS;
  }

  async get(path: string, params: Record<string, string>): Promise<Json> {
    const url = `https://musicbrainz.org/ws/2${path}?${new URLSearchParams({ ...params, fmt: 'json' }).toString()}`;
    for (let attempt = 1; ; attempt++) {
      await this.turn();
      let problem: string;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
        if (res.ok || res.status === 404) {
          const data = res.ok ? ((await res.json()) as Json) : {};
          this.fails = 0;
          return data;
        }
        problem = `HTTP ${res.status}`;
        // Una petición mal hecha no significa que el servicio falle
        if (res.status < 500 && res.status !== 429) throw new UpstreamError(problem);
      } catch (err) {
        if (err instanceof UpstreamError) throw err;
        problem = (err as Error).message;
      }
      this.failed(problem);
      if (attempt >= MB_ATTEMPTS) throw new UpstreamError(problem);
    }
  }

  // Espera su turno; falla enseguida si se le está dejando descansar o hay demasiada cola
  private async turn(): Promise<void> {
    if (Date.now() < this.restUntil) throw this.trouble('descansando');
    if (this.waiting.size >= MB_MAX_QUEUE) throw this.trouble('demasiada cola');
    let leave!: (err: Error) => void;
    const stopped = new Promise<never>((_, reject) => (leave = reject));
    this.waiting.add(leave);
    try {
      await Promise.race([this.limiter.slot(), stopped]);
    } finally {
      this.waiting.delete(leave);
    }
  }

  private failed(problem: string) {
    this.lastTrouble = Date.now();
    if (++this.fails < MB_MAX_FAILS) return;
    // Al volver, si el primero también falla, descansa otra vez
    this.fails = MB_MAX_FAILS - 1;
    this.restUntil = Date.now() + MB_REST_MS;
    this.logger.warn(`${problem}: no responde bien, se le deja descansar ${MB_REST_MS / 1000} s (${this.waiting.size} en cola)`);
    [...this.waiting].forEach((leave) => leave(new RestingError('descansando')));
  }

  private trouble(reason: string): RestingError {
    this.lastTrouble = Date.now();
    return new RestingError(reason);
  }

  // Lista completa de géneros (unos 2 000), un nombre por línea
  async genres(): Promise<string[]> {
    await this.turn();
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

// A ratos tarda mucho: se le deja terminar (la respuesta se guarda), pero quien llama no espera tanto
const WD_REST_MS = 15_000;
const WD_TIMEOUT_MS = 20_000;

@Injectable()
export class WikidataClient {
  private readonly logger = new Logger('Wikidata');
  private readonly limiter = new RateLimiter(40, 60_000);
  private restUntil = 0;

  // Géneros (en inglés) de varios artistas de Deezer en una sola consulta. Los que no conoce quedan con la lista vacía.
  async genres(deezerIds: number[]): Promise<Map<number, string[]>> {
    if (Date.now() < this.restUntil) throw new RestingError('descansando');
    const ids = deezerIds.filter((id) => Number.isInteger(id));
    const query = `SELECT ?dz ?g WHERE { hint:Query hint:optimizer "None" . VALUES ?dz { ${ids.map((id) => `"${id}"`).join(' ')} } ?x wdt:P2722 ?dz . ?x p:P136 ?s . ?s ps:P136 ?genre . ?genre rdfs:label ?g . FILTER(LANG(?g) = "en") }`;
    await this.limiter.slot();
    try {
      const res = await fetch('https://query.wikidata.org/sparql?format=json', {
        method: 'POST',
        signal: AbortSignal.timeout(WD_TIMEOUT_MS),
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/sparql-results+json', 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ query }).toString(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const found = new Map(ids.map((id): [number, string[]] => [id, []]));
      for (const row of ((await res.json()) as Json).results?.bindings ?? []) {
        const list = found.get(Number(row.dz.value));
        // "heavy metal music" → "heavy metal"
        const genre = String(row.g.value).toLowerCase().replace(/ music$/, '');
        if (list && !list.includes(genre)) list.push(genre);
      }
      return found;
    } catch (err) {
      this.restUntil = Date.now() + WD_REST_MS;
      this.logger.warn((err as Error).message);
      throw new UpstreamError((err as Error).message);
    }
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
