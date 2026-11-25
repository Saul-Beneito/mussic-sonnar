import { Injectable, NotFoundException } from '@nestjs/common';
import type { TasteSource } from '../generated/prisma/enums.js';
import { LastfmService } from '../lastfm/lastfm.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { itemKey } from '../me/item-key.js';
import { summarize, type ListenSummary, type ListenedTrack } from './merge.js';

// Las escuchas que cada persona ha querido guardar al importar. Solo canción, artista y número de veces.

// Por sitio se guardan las más escuchadas
export const MAX_LISTENS = 2000;

@Injectable()
export class ListensService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lastfm: LastfmService,
  ) {}

  async summary(userId: string): Promise<ListenSummary> {
    return summarize(await this.prisma.listen.findMany({ where: { userId } }));
  }

  // Si la canción ya estaba, se queda el número mayor: así volver a importar lo mismo no suma dos veces
  async save(userId: string, source: TasteSource, items: ListenedTrack[]): Promise<{ saved: number }> {
    const rows = new Map<string, ListenedTrack>();
    for (const i of items) {
      const key = itemKey(i.name, i.artistName);
      const cur = rows.get(key);
      rows.set(key, cur ? { ...cur, plays: cur.plays + i.plays } : i);
    }
    const list = [...rows.values()];
    if (list.length > 0) {
      await this.prisma.$executeRaw`
        INSERT INTO "listens" ("user_id", "source", "key", "name", "artist_name", "plays", "updated_at")
        SELECT ${userId}::uuid, ${source}::"taste_source", t.k, t.n, t.a, t.p, now() AT TIME ZONE 'utc'
        FROM unnest(${[...rows.keys()]}::text[], ${list.map((i) => i.name)}::text[], ${list.map((i) => i.artistName)}::text[], ${list.map((i) => i.plays)}::int[]) AS t(k, n, a, p)
        ON CONFLICT ("user_id", "source", "key")
        DO UPDATE SET "plays" = GREATEST("listens"."plays", EXCLUDED."plays"), "updated_at" = EXCLUDED."updated_at"`;
      await this.prisma.$executeRaw`
        DELETE FROM "listens" WHERE "user_id" = ${userId}::uuid AND "source" = ${source}::"taste_source" AND "key" IN (
          SELECT "key" FROM "listens" WHERE "user_id" = ${userId}::uuid AND "source" = ${source}::"taste_source"
          ORDER BY "plays" DESC, "key" OFFSET ${MAX_LISTENS}::int)`;
    }
    return { saved: list.length };
  }

  async saveLastfm(userId: string, user: string, period: string): Promise<{ saved: number }> {
    const tracks = await this.lastfm.userTracks(user, period, MAX_LISTENS);
    if (tracks.length === 0) throw new NotFoundException('Esa cuenta no tiene canciones en ese periodo');
    return this.save(userId, 'LASTFM', tracks);
  }

  async remove(userId: string, source?: TasteSource): Promise<{ removed: number }> {
    const { count } = await this.prisma.listen.deleteMany({ where: { userId, source } });
    return { removed: count };
  }
}
