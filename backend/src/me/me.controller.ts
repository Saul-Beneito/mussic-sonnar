import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import type { PublicUser } from '../auth/auth.service.js';
import { CurrentUser, SessionGuard } from '../auth/session.js';
import { ImportsService } from '../imports/imports.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RecommendationsService } from '../recommendations/recommendations.service.js';
import { Throttle } from '@nestjs/throttler';

// Gustos de referencia y favoritos del usuario con sesión iniciada.

const text = z.string().trim().min(1).max(200);

const TasteSchema = z
  .object({ kind: z.enum(['ARTIST', 'TRACK', 'GENRE']), name: text, artistName: text.optional() })
  .refine((t) => t.kind !== 'TRACK' || t.artistName, { message: 'Una canción necesita su artista', path: ['artistName'] });

const FavoriteSchema = z
  .object({ kind: z.enum(['ARTIST', 'TRACK', 'ALBUM']), name: text, artistName: text.optional() })
  .refine((f) => f.kind === 'ARTIST' || f.artistName, { message: 'Falta el artista', path: ['artistName'] });

const Id = z.string().uuid();

// Preferencias del test de gustos (las usa el algoritmo de recomendación)
export const PreferencesSchema = z.object({
  mode: z.enum(['parecidos', 'descubrimiento', 'fuera']),
  emerging: z.number().int().min(0).max(100),
  energy: z.enum(['calma', 'mezcla', 'energia']),
});

// Test hecho sin cuenta: al registrarse o entrar se sube entero de una vez
const ImportSchema = z.object({
  tastes: z
    .array(z.object({ kind: z.enum(['ARTIST', 'TRACK', 'GENRE']), name: text, artistName: text.optional() }))
    .max(60, 'Demasiados gustos en el test'),
  preferences: PreferencesSchema.optional(),
  source: z.enum(['MANUAL', 'LASTFM', 'SPOTIFY', 'APPLE', 'YOUTUBE', 'LIST']).default('MANUAL'),
});

const LastfmSchema = z.object({
  user: z
    .string()
    .trim()
    .regex(/^[A-Za-z][A-Za-z0-9_-]{1,14}$/, 'Ese nombre de usuario no es válido. Escribe solo el nombre, sin espacios ni enlaces.'),
  period: z.enum(['overall', '12month', '6month', '1month']).default('overall'),
});
const ResolveSchema = z.object({
  lines: z.array(z.string().trim().min(1).max(300)).min(1, 'Escribe al menos un artista o una canción').max(60, 'Como mucho 60 líneas cada vez'),
});
const SourceQuery = z.object({ source: z.enum(['LASTFM', 'SPOTIFY', 'APPLE', 'YOUTUBE', 'LIST']) });

const MAX_TASTES = 300;
const MAX_FAVORITES = 2000;

// Clave para no guardar dos veces lo mismo (sin distinguir mayúsculas ni espacios)
export function itemKey(name: string, artistName?: string | null): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  return artistName ? `${norm(artistName)}::${norm(name)}` : norm(name);
}

const fields = { id: true, kind: true, name: true, artistName: true, createdAt: true } as const;
const tasteFields = { ...fields, source: true } as const;

@Controller('me')
@UseGuards(SessionGuard)
export class MeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recommendations: RecommendationsService,
    private readonly imports: ImportsService,
  ) {}

  // Recomendaciones en los tres modos (también para invitados)
  @Get('recommendations')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  recommend(@CurrentUser() user: PublicUser) {
    return this.recommendations.forUser(user.id);
  }

  // Tu perfil de sonido
  @Get('sound')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  sound(@CurrentUser() user: PublicUser) {
    return this.recommendations.userSound(user.id);
  }

  @Get('tastes')
  async tastes(@CurrentUser() user: PublicUser) {
    const items = await this.prisma.taste.findMany({ where: { userId: user.id }, select: tasteFields, orderBy: { createdAt: 'asc' } });
    return { items };
  }

  @Post('tastes')
  async addTaste(@CurrentUser() user: PublicUser, @Body({ schema: TasteSchema }) body: z.infer<typeof TasteSchema>) {
    if ((await this.prisma.taste.count({ where: { userId: user.id } })) >= MAX_TASTES) {
      throw new BadRequestException(`Puedes guardar hasta ${MAX_TASTES} gustos`);
    }
    const name = body.kind === 'GENRE' ? body.name.toLowerCase() : body.name;
    const artistName = body.kind === 'TRACK' ? body.artistName! : null;
    const key = itemKey(name, artistName);
    const item = await this.prisma.taste.upsert({
      where: { userId_kind_key: { userId: user.id, kind: body.kind, key } },
      create: { userId: user.id, kind: body.kind, name, artistName, key },
      update: {},
      select: fields,
    });
    return { item };
  }

  // Quita de una vez todo lo importado de un sitio
  @Delete('tastes')
  async removeImported(@CurrentUser() user: PublicUser, @Query({ schema: SourceQuery }) query: z.infer<typeof SourceQuery>) {
    const { count } = await this.prisma.taste.deleteMany({ where: { userId: user.id, source: query.source } });
    return { removed: count };
  }

  @Delete('tastes/:id')
  @HttpCode(204)
  async removeTaste(@CurrentUser() user: PublicUser, @Param('id', { schema: Id }) id: string) {
    const { count } = await this.prisma.taste.deleteMany({ where: { id, userId: user.id } });
    if (count === 0) throw new NotFoundException('Ese gusto no existe');
  }

  @Get('preferences')
  async preferences(@CurrentUser() user: PublicUser) {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { preferences: true } });
    return { preferences: row.preferences ?? null };
  }

  @Put('preferences')
  async savePreferences(
    @CurrentUser() user: PublicUser,
    @Body({ schema: PreferencesSchema }) body: z.infer<typeof PreferencesSchema>,
  ) {
    await this.prisma.user.update({ where: { id: user.id }, data: { preferences: body } });
    return { preferences: body };
  }

  // Lo más escuchado de una cuenta de Last.fm, para elegir qué añadir (no guarda nada)
  @Post('import/lastfm')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  importLastfm(@Body({ schema: LastfmSchema }) body: z.infer<typeof LastfmSchema>) {
    return this.imports.fromLastfm(body.user, body.period);
  }

  // Reconoce los artistas y canciones de una lista pegada (no guarda nada)
  @Post('import/resolve')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  importResolve(@Body({ schema: ResolveSchema }) body: z.infer<typeof ResolveSchema>) {
    return this.imports.resolve(body.lines);
  }

  // Guarda de una vez el test de gustos hecho sin cuenta o lo elegido al importar. Lo que ya estaba guardado no se duplica.
  @Post('import')
  async import(@CurrentUser() user: PublicUser, @Body({ schema: ImportSchema }) body: z.infer<typeof ImportSchema>) {
    const now = Date.now();
    const current = await this.prisma.taste.count({ where: { userId: user.id } });
    const rows = body.tastes
      .filter((t) => t.kind !== 'TRACK' || t.artistName)
      .slice(0, Math.max(0, MAX_TASTES - current))
      .map((t, i) => {
        const name = t.kind === 'GENRE' ? t.name.toLowerCase() : t.name;
        const artistName = t.kind === 'TRACK' ? t.artistName! : null;
        // Los primeros (los más escuchados) quedan como los más recientes: son los que más pesan
        return { userId: user.id, kind: t.kind, name, artistName, key: itemKey(name, artistName), source: body.source, createdAt: new Date(now - i) };
      });
    const { count } = await this.prisma.taste.createMany({ data: rows, skipDuplicates: true });
    if (body.preferences) {
      await this.prisma.user.update({ where: { id: user.id }, data: { preferences: body.preferences } });
    }
    return { imported: count };
  }

  @Get('favorites')
  async favorites(@CurrentUser() user: PublicUser) {
    const items = await this.prisma.favorite.findMany({ where: { userId: user.id }, select: fields, orderBy: { createdAt: 'desc' } });
    return { items };
  }

  @Post('favorites')
  async addFavorite(@CurrentUser() user: PublicUser, @Body({ schema: FavoriteSchema }) body: z.infer<typeof FavoriteSchema>) {
    if ((await this.prisma.favorite.count({ where: { userId: user.id } })) >= MAX_FAVORITES) {
      throw new BadRequestException(`Puedes guardar hasta ${MAX_FAVORITES} favoritos`);
    }
    const artistName = body.kind === 'ARTIST' ? null : body.artistName!;
    const key = itemKey(body.name, artistName);
    const item = await this.prisma.favorite.upsert({
      where: { userId_kind_key: { userId: user.id, kind: body.kind, key } },
      create: { userId: user.id, kind: body.kind, name: body.name, artistName, key },
      update: {},
      select: fields,
    });
    // Me gusta y no me gusta no pueden convivir: si no te gustaba, deja de constar
    await this.prisma.dislike.deleteMany({ where: { userId: user.id, kind: body.kind, key } });
    return { item };
  }

  // "No me gusta": no se recomienda y sus parecidos bajan en las recomendaciones
  @Get('dislikes')
  async dislikes(@CurrentUser() user: PublicUser) {
    const items = await this.prisma.dislike.findMany({ where: { userId: user.id }, select: fields, orderBy: { createdAt: 'desc' } });
    return { items };
  }

  @Post('dislikes')
  async addDislike(@CurrentUser() user: PublicUser, @Body({ schema: FavoriteSchema }) body: z.infer<typeof FavoriteSchema>) {
    if ((await this.prisma.dislike.count({ where: { userId: user.id } })) >= MAX_FAVORITES) {
      throw new BadRequestException(`Puedes marcar hasta ${MAX_FAVORITES} cosas que no te gustan`);
    }
    const artistName = body.kind === 'ARTIST' ? null : body.artistName!;
    const key = itemKey(body.name, artistName);
    const item = await this.prisma.dislike.upsert({
      where: { userId_kind_key: { userId: user.id, kind: body.kind, key } },
      create: { userId: user.id, kind: body.kind, name: body.name, artistName, key },
      update: {},
      select: fields,
    });
    // Si estaba en favoritos, se quita
    await this.prisma.favorite.deleteMany({ where: { userId: user.id, kind: body.kind, key } });
    return { item };
  }

  @Delete('dislikes/:id')
  @HttpCode(204)
  async removeDislike(@CurrentUser() user: PublicUser, @Param('id', { schema: Id }) id: string) {
    const { count } = await this.prisma.dislike.deleteMany({ where: { id, userId: user.id } });
    if (count === 0) throw new NotFoundException('Ese no me gusta no existe');
  }

  @Delete('favorites/:id')
  @HttpCode(204)
  async removeFavorite(@CurrentUser() user: PublicUser, @Param('id', { schema: Id }) id: string) {
    const { count } = await this.prisma.favorite.deleteMany({ where: { id, userId: user.id } });
    if (count === 0) throw new NotFoundException('Ese favorito no existe');
  }
}
