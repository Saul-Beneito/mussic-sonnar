import { Injectable, Logger } from '@nestjs/common';

// Cliente común para la API pública de Deezer (fotos de artistas, fragmentos y álbumes).
// Deezer permite unas 50 peticiones cada 5 segundos; si se pasan, responde
// {"error":{"code":4,"message":"Quota limit exceeded"}} en vez de datos. Una página como Descubrir
// pide más de 40 fotos de golpe, así que:
//  - se hacen como mucho 45 peticiones cada 5 s; las demás esperan su turno en cola;
//  - si aun así Deezer corta, se espera y se reintenta (hasta 3 veces);
//  - si falla, se lanza un error: quien llama NO debe guardarlo como "no hay datos".

const WINDOW_MS = 5000;
const MAX_IN_WINDOW = 45;
const QUOTA_CODE = 4;

export class DeezerUnavailableError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Cola de turnos: no pasa de `max` peticiones por ventana. Se dan en orden de llegada, pero los que pueden esperar
// (`later`) van detrás de todos los demás.
export class RateLimiter {
  private readonly times: number[] = [];
  private readonly first: (() => void)[] = [];
  private readonly last: (() => void)[] = [];
  private running = false;

  constructor(
    private readonly max = MAX_IN_WINDOW,
    private readonly windowMs = WINDOW_MS,
    private readonly now = () => Date.now(),
    private readonly wait = sleep,
  ) {}

  // Espera a que haya hueco y lo reserva
  slot(later = false): Promise<void> {
    return new Promise((resolve) => {
      (later ? this.last : this.first).push(resolve);
      if (!this.running) void this.run();
    });
  }

  private async run() {
    this.running = true;
    while (this.first.length + this.last.length > 0) {
      const t = this.now();
      while (this.times.length && t - this.times[0] >= this.windowMs) this.times.shift();
      if (this.times.length >= this.max) {
        await this.wait(this.windowMs - (t - this.times[0]) + 10);
        continue;
      }
      this.times.push(t);
      (this.first.shift() ?? this.last.shift())!();
    }
    this.running = false;
  }
}

@Injectable()
export class DeezerClient {
  private readonly logger = new Logger('Deezer');
  private readonly limiter = new RateLimiter();

  // `later`: cálculos de fondo, que ceden el turno a lo que alguien está esperando ver
  async get<T>(path: string, params: Record<string, string> = {}, later = false): Promise<T> {
    const url = `https://api.deezer.com${path}${Object.keys(params).length ? `?${new URLSearchParams(params).toString()}` : ''}`;
    for (let attempt = 0; attempt < 4; attempt++) {
      await this.limiter.slot(later);
      let json: T & { error?: { code?: number; message?: string } };
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        json = (await res.json()) as typeof json;
      } catch (err) {
        if (attempt < 3) continue;
        throw new DeezerUnavailableError((err as Error).message);
      }
      if (json.error) {
        if (json.error.code === QUOTA_CODE && attempt < 3) {
          await sleep(1500 * (attempt + 1));
          continue;
        }
        this.logger.warn(`${path}: ${json.error.message ?? 'error'}`);
        throw new DeezerUnavailableError(json.error.message ?? 'Deezer error');
      }
      return json;
    }
    throw new DeezerUnavailableError('Deezer no responde');
  }
}
