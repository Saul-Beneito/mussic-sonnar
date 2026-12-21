import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import type { PublicUser } from '../auth/auth.service.js';
import { isDeezerImage, type Avatar } from '../auth/avatar.js';
import { Prisma } from '../generated/prisma/client.js';
import { CurrentUser, SessionGuard } from '../auth/session.js';
import { InsightsService } from '../insights/insights.service.js';
import { ImportsService } from '../imports/imports.service.js';
import { LANGUAGES } from '../language/detect.js';
import { MusicService } from '../music/music.service.js';
import { ListensService } from '../listens/listens.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RecommendationsService } from '../recommendations/recommendations.service.js';
import { Throttle } from '@nestjs/throttler';
import { itemKey } from './item-key.js';
import { LastfmSchema } from './lastfm-schema.js';

// Gustos de referencia y favoritos del usuario con sesión iniciada.

const text = z.string().trim().min(1).max(200);

const TasteSchema = z
  .object({ kind: z.enum(['ARTIST', 'TRACK', 'GENRE']), name: text, artistName: text.optional() })
  .refine((t) => t.kind !== 'TRACK' || t.artistName, { message: 'Una canción necesita su artista', path: ['artistName'] });

const FavoriteSchema = z
  .object({ kind: z.enum(['ARTIST', 'TRACK', 'ALBUM']), name: text, artistName: text.optional() })
  .refine((f) => f.kind === 'ARTIST' || f.artistName, { message: 'Falta el artista', path: ['artistName'] });

const LikeSchema = z
  .object({ kind: z.enum(['ARTIST', 'TRACK']), name: text, artistName: text.optional() })
  .refine((l) => l.kind !== 'TRACK' || l.artistName, { message: 'Una canción necesita su artista', path: ['artistName'] });

const Id = z.string().uuid();

// Preferencias del test de gustos (las usa el algoritmo de recomendación)
export const PreferencesSchema = z.object({
  mode: z.enum(['parecidos', 'descubrimiento', 'fuera']),
  emerging: z.number().int().min(0).max(100),
  energy: z.enum(['calma', 'mezcla', 'energia']),
});

// Tope de seguridad (en la práctica, sin límite) y lo que se puede guardar de una vez
const MAX_TASTES = 10_000;
const MAX_PER_IMPORT = 1000;
const MAX_FAVORITES = 2000;

// Test hecho sin cuenta: al registrarse o entrar se sube entero de una vez
const ImportSchema = z.object({
  tastes: z
    .array(z.object({ kind: z.enum(['ARTIST', 'TRACK', 'GENRE']), name: text, artistName: text.optional() }))
    .max(MAX_PER_IMPORT, `Como mucho ${MAX_PER_IMPORT} gustos cada vez`),
  preferences: PreferencesSchema.optional(),
  languages: z.lazy(() => Languages).optional(),
  source: z.enum(['MANUAL', 'LASTFM', 'SPOTIFY', 'APPLE', 'YOUTUBE', 'LIST']).default('MANUAL'),
});

const AvatarSchema = z
  .object({ kind: z.enum(['ARTIST', 'ALBUM']), name: text, artist: text.optional() })
  .refine((a) => a.kind === 'ARTIST' || a.artist, { message: 'Falta el artista del disco', path: ['artist'] });

const GenresSchema = z.object({
  artists: z.array(z.object({ name: text, count: z.number().min(0).max(1e9) })).min(1, 'Elige al menos un artista').max(50, 'Como mucho 50 artistas'),
});

const ResolveSchema = z.object({
  lines: z.array(z.string().trim().min(1).max(300)).min(1, 'Escribe al menos un artista o una canción').max(60, 'Como mucho 60 líneas cada vez'),
});
const Languages = z.array(z.enum(LANGUAGES)).max(LANGUAGES.length).transform((l) => [...new Set(l)]);
const SettingsSchema = z.object({ learnFromLikes: z.boolean().optional(), languages: Languages.optional() });
const settingsFields = { learnFromLikes: true, languages: true } as const;
const ProgressQuery = z.object({ job: z.string().max(40).optional(), since: z.coerce.number().int().min(-1).default(-1) });
const SourceQuery = z.object({ source: z.enum(['LASTFM', 'SPOTIFY', 'APPLE', 'YOUTUBE', 'LIST']) });

const fields = { id: true, kind: true, name: true, artistName: true, createdAt: true } as const;
const tasteFields = { ...fields, source: true } as const;

@Controller('me')
@UseGuards(SessionGuard)
export class MeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recommendations: RecommendationsService,
    private readonly imports: ImportsService,
    private readonly insights: InsightsService,
    private readonly music: MusicService,
    private readonly listens: ListensService,
  ) {}

  // Se guarda a nombre del artista principal: "Kase.O, Rozalén" → Kase.O
  private async solo<T extends { kind: string; name: string; artistName?: string }>(item: T): Promise<T> {
    if (item.kind === 'ARTIST') return { ...item, name: await this.music.solo(item.name) };
    return item.artistName && item.kind !== 'GENRE' ? { ...item, artistName: await this.music.solo(item.artistName) } : item;
  }


  // Recomendaciones en los tres modos (también para invitados)
  // Secciones extra: más cuantos más datos hay
  @Get('recommendations/more')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  more(@CurrentUser() user: PublicUser) {
    return this.recommendations.more(user.id);
  }

  // Las secciones extra según van estando
  @Get('recommendations/more/progress')
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  moreProgress(@CurrentUser() user: PublicUser, @Query({ schema: ProgressQuery }) query: z.infer<typeof ProgressQuery>) {
    return this.recommendations.moreProgress(user.id, query.job, query.since);
  }

  // Las recomendaciones, contestando con lo que ya tenga: la página lo va enseñando y vuelve a preguntar
  @Get('recommendations/progress')
  // Las peticiones llegan desde el proxy de Next (misma IP para todos)
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  progress(@CurrentUser() user: PublicUser, @Query({ schema: ProgressQuery }) query: z.infer<typeof ProgressQuery>) {
    return this.recommendations.progress(user.id, query.job, query.since);
  }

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

  // Estadísticas, evolución de los gustos y lo aprendido de sus opiniones
  @Get('stats')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  stats(@CurrentUser() user: PublicUser) {
    return this.insights.stats(user.id);
  }

  @Get('settings')
  async settings(@CurrentUser() user: PublicUser) {
    return this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: settingsFields });
  }

  @Patch('settings')
  async saveSettings(@CurrentUser() user: PublicUser, @Body({ schema: SettingsSchema }) body: z.infer<typeof SettingsSchema>) {
    return this.prisma.user.update({ where: { id: user.id }, data: body, select: settingsFields });
  }

  // Foto de perfil: la de un artista o la portada de un álbum. Se comprueba que existe en Deezer.
  @Put('avatar')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async setAvatar(@CurrentUser() user: PublicUser, @Body({ schema: AvatarSchema }) body: z.infer<typeof AvatarSchema>) {
    let avatar: Avatar;
    if (body.kind === 'ARTIST') {
      const found = (await this.music.findArtist(body.name).catch(() => null)) ?? (await this.music.artistBrief(body.name).catch(() => null));
      if (!found) throw new NotFoundException('No hemos encontrado ese artista');
      avatar = { kind: 'ARTIST', name: found.name };
    } else {
      const album = await this.music.albumInfo(body.artist!, body.name);
      if (!album.image || !isDeezerImage(album.image)) throw new BadRequestException('Ese disco no tiene portada');
      avatar = { kind: 'ALBUM', name: album.name, artist: album.artist, image: album.image };
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { avatar } });
    return { avatar };
  }

  @Delete('avatar')
  @HttpCode(204)
  async removeAvatar(@CurrentUser() user: PublicUser) {
    await this.prisma.user.update({ where: { id: user.id }, data: { avatar: Prisma.DbNull } });
  }

  @Get('tastes')
  async tastes(@CurrentUser() user: PublicUser) {
    const items = await this.prisma.taste.findMany({ where: { userId: user.id }, select: tasteFields, orderBy: { createdAt: 'asc' } });
    return { items };
  }

  @Post('tastes')
  async addTaste(@CurrentUser() user: PublicUser, @Body({ schema: TasteSchema }) sent: z.infer<typeof TasteSchema>) {
    const body = await this.solo(sent);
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

  // Quita de una vez todo lo importado de un sitio, también las escuchas
  @Delete('tastes')
  async removeImported(@CurrentUser() user: PublicUser, @Query({ schema: SourceQuery }) query: z.infer<typeof SourceQuery>) {
    const { count } = await this.prisma.taste.deleteMany({ where: { userId: user.id, source: query.source } });
    await this.listens.remove(user.id, query.source);
    return { removed: count };
  }

  // Quita todos los gustos guardados, vengan de donde vengan. Las escuchas se quedan.
  @Delete('tastes/all')
  async removeAllTastes(@CurrentUser() user: PublicUser) {
    const { count } = await this.prisma.taste.deleteMany({ where: { userId: user.id } });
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

  // Los géneros de los artistas de una lista importada o de una playlist (no guarda nada)
  @Post('import/genres')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  importGenres(@Body({ schema: GenresSchema }) body: z.infer<typeof GenresSchema>) {
    return this.imports.genres(body.artists).then((found) => ({ found }));
  }

  // Guarda de una vez el test de gustos hecho sin cuenta o lo elegido al importar. Lo que ya estaba guardado no se duplica.
  @Post('import')
  async import(@CurrentUser() user: PublicUser, @Body({ schema: ImportSchema }) body: z.infer<typeof ImportSchema>) {
    const now = Date.now();
    const current = await this.prisma.taste.count({ where: { userId: user.id } });
    const tastes = await Promise.all(body.tastes.map((t) => this.solo(t)));
    const valid = tastes.filter((t) => t.kind !== 'TRACK' || t.artistName);
    const room = Math.max(0, MAX_TASTES - current);
    const rows = valid
      .slice(0, room)
      .map((t, i) => {
        const name = t.kind === 'GENRE' ? t.name.toLowerCase() : t.name;
        const artistName = t.kind === 'TRACK' ? t.artistName! : null;
        // Los primeros (los más escuchados) quedan como los más recientes: son los que más pesan
        return { userId: user.id, kind: t.kind, name, artistName, key: itemKey(name, artistName), source: body.source, createdAt: new Date(now - i) };
      });
    const { count } = await this.prisma.taste.createMany({ data: rows, skipDuplicates: true });
    if (body.preferences || body.languages) {
      await this.prisma.user.update({ where: { id: user.id }, data: { preferences: body.preferences, languages: body.languages } });
    }
    // Que al llegar a Descubrir ya esté empezado
    void this.recommendations.warm(user.id);
    // Los que no caben en el máximo, para poder avisar
    return { imported: count, skipped: Math.max(0, valid.length - room) };
  }

  // Me gusta de Explorar: entra en los gustos y también queda como favorito (el corazón de toda la web).
  // El id que se devuelve es el del gusto.
  @Post('likes')
  async addLike(@CurrentUser() user: PublicUser, @Body({ schema: LikeSchema }) sent: z.infer<typeof LikeSchema>) {
    const { kind, name, artistName: artist } = await this.solo(sent);
    const artistName = kind === 'TRACK' ? artist! : null;
    const key = itemKey(name, artistName);
    const own = { userId: user.id, kind, key };
    const [taste, tastes, favorite, favorites] = await Promise.all([
      this.prisma.taste.count({ where: own }),
      this.prisma.taste.count({ where: { userId: user.id } }),
      this.prisma.favorite.count({ where: own }),
      this.prisma.favorite.count({ where: { userId: user.id } }),
    ]);
    if (!taste && tastes >= MAX_TASTES) throw new BadRequestException(`Puedes guardar hasta ${MAX_TASTES} gustos`);
    if (!favorite && favorites >= MAX_FAVORITES) throw new BadRequestException(`Puedes guardar hasta ${MAX_FAVORITES} favoritos`);
    const row = { ...own, name, artistName };
    const [item] = await this.prisma.$transaction([
      this.prisma.taste.upsert({ where: { userId_kind_key: own }, create: row, update: {}, select: fields }),
      this.prisma.favorite.upsert({ where: { userId_kind_key: own }, create: row, update: {}, select: fields }),
      this.prisma.dislike.deleteMany({ where: own }),
    ]);
    return { item };
  }

  // Quitar ese me gusta: sale de los gustos y de los favoritos
  @Delete('likes/:id')
  @HttpCode(204)
  async removeLike(@CurrentUser() user: PublicUser, @Param('id', { schema: Id }) id: string) {
    const taste = await this.prisma.taste.findFirst({ where: { id, userId: user.id, kind: { in: ['ARTIST', 'TRACK'] } } });
    if (!taste) throw new NotFoundException('Ese gusto no existe');
    await this.prisma.$transaction([
      this.prisma.taste.delete({ where: { id } }),
      this.prisma.favorite.deleteMany({ where: { userId: user.id, kind: taste.kind as 'ARTIST' | 'TRACK', key: taste.key } }),
    ]);
  }

  @Get('favorites')
  async favorites(@CurrentUser() user: PublicUser) {
    const items = await this.prisma.favorite.findMany({ where: { userId: user.id }, select: fields, orderBy: { createdAt: 'desc' } });
    return { items };
  }

  @Post('favorites')
  async addFavorite(@CurrentUser() user: PublicUser, @Body({ schema: FavoriteSchema }) sent: z.infer<typeof FavoriteSchema>) {
    const body = await this.solo(sent);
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
  async addDislike(@CurrentUser() user: PublicUser, @Body({ schema: FavoriteSchema }) sent: z.infer<typeof FavoriteSchema>) {
    const body = await this.solo(sent);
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
