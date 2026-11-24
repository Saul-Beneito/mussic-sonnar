import { Injectable, Logger } from '@nestjs/common';
import { normalizeName } from '../images/artist-images.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { buildProfile, type SoundProfile } from './profile.js';
import { SoundProvider } from './sound-provider.js';

// Perfiles de sonido guardados en la base de datos. Los que faltan se calculan en segundo plano,
// de 3 en 3 (cada uno necesita varias peticiones a Deezer, que comparte límite con las fotos).

const DAY = 24 * 60 * 60 * 1000;
const FOUND_MS = 60 * DAY;
const MISSING_MS = 7 * DAY;
const CONCURRENCY = 3;
const MAX_QUEUE = 400;

// Los nombres en alfabetos no latinos se quedan vacíos al normalizar: se usa el nombre en minúsculas
export const soundKey = (name: string) => normalizeName(name) || name.trim().toLowerCase();

export interface SoundResult {
  profiles: Map<string, SoundProfile>;
  // Artistas que todavía se están calculando
  pending: number;
}

@Injectable()
export class SoundService {
  private readonly logger = new Logger('Sonido');
  private readonly jobs = new Map<string, Promise<void>>();
  private readonly queue: (() => void)[] = [];
  private running = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly provider: SoundProvider,
  ) {}

  // Perfiles de varios artistas (por `soundKey`). Espera como mucho `waitMs` a los que falten.
  async profiles(names: string[], waitMs: number): Promise<SoundResult> {
    const wanted = new Map(names.map((n) => [soundKey(n), n]));
    const keys = [...wanted.keys()];
    const known = await this.read(keys);
    const missing = keys.filter((k) => !known.has(k));
    if (missing.length) {
      const jobs = missing.map((k) => this.schedule(k, wanted.get(k)!));
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([Promise.all(jobs), new Promise((r) => (timer = setTimeout(r, waitMs)))]);
      clearTimeout(timer);
      (await this.read(missing)).forEach((v, k) => known.set(k, v));
    }
    const profiles = new Map<string, SoundProfile>();
    known.forEach((v, k) => v && profiles.set(k, v));
    return { profiles, pending: keys.filter((k) => !known.has(k) && this.jobs.has(k)).length };
  }

  async profile(name: string, waitMs: number): Promise<SoundProfile | null> {
    return (await this.profiles([name], waitMs)).profiles.get(soundKey(name)) ?? null;
  }

  // null = ya se comprobó que no hay datos; ausente = no se sabe o ha caducado
  private async read(keys: string[]): Promise<Map<string, SoundProfile | null>> {
    const rows = await this.prisma.artistSound.findMany({ where: { key: { in: keys } } });
    const out = new Map<string, SoundProfile | null>();
    for (const r of rows) {
      if (Date.now() - r.updatedAt.getTime() > (r.tracks ? FOUND_MS : MISSING_MS)) continue;
      const { energy, valence, danceability, acousticness, instrumentalness, tempo, tracks } = r;
      out.set(r.key, tracks ? { energy, valence, danceability, acousticness, instrumentalness, tempo, tracks } : null);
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
      const profile = buildProfile(await this.provider.artistFeatures(name));
      // Sin datos se guarda con 0 canciones, para no volver a preguntar en una semana
      const data = profile ?? { energy: 0, valence: 0, danceability: 0, acousticness: 0, instrumentalness: 0, tempo: 0, tracks: 0 };
      await this.prisma.artistSound.upsert({
        where: { key },
        create: { key, name, ...data },
        update: { name, ...data, updatedAt: new Date() },
      });
    } catch (err) {
      // El servicio no ha respondido: no se guarda, se reintentará la próxima vez
      this.logger.warn(`${name}: ${(err as Error).message}`);
    }
  }
}
