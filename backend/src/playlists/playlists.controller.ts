import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import type { PublicUser } from '../auth/auth.service.js';
import { CurrentUser, SessionGuard } from '../auth/session.js';
import { PlaylistsService } from './playlists.service.js';

const Id = z.string().uuid();
const text = z.string().trim().min(1).max(300);
const Name = z.string().trim().min(1, 'Ponle un nombre a la playlist').max(80, 'El nombre puede tener hasta 80 letras');
const Song = z.object({ name: text, artist: text });
const CreateSchema = z.object({ name: Name, songs: z.array(Song).max(300).default([]) });
const RenameSchema = z.object({ name: Name });
const AddSchema = z.object({ songs: z.array(Song).min(1).max(300) });
const OrderSchema = z.object({ ids: z.array(Id).max(300) });
const SuggestSchema = z.object({ skip: z.array(Song).max(200).default([]) });
const GenerateSchema = z
  .object({ type: z.enum(['hoy', 'calma', 'energia', 'parecida']), seed: Song.optional() })
  .refine((g) => g.type !== 'parecida' || g.seed, { message: 'Falta la canción de partida', path: ['seed'] });

@Controller('me/playlists')
@UseGuards(SessionGuard)
export class PlaylistsController {
  constructor(private readonly playlists: PlaylistsService) {}

  @Get()
  async list(@CurrentUser() user: PublicUser) {
    return { items: await this.playlists.list(user.id) };
  }

  @Post()
  create(@CurrentUser() user: PublicUser, @Body({ schema: CreateSchema }) body: z.infer<typeof CreateSchema>) {
    return this.playlists.create(user.id, body.name, body.songs);
  }

  @Post('generate')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  generate(@CurrentUser() user: PublicUser, @Body({ schema: GenerateSchema }) body: z.infer<typeof GenerateSchema>) {
    return this.playlists.generate(user.id, body.type, body.seed);
  }

  @Get(':id')
  get(@CurrentUser() user: PublicUser, @Param('id', { schema: Id }) id: string) {
    return this.playlists.get(user.id, id);
  }

  @Patch(':id')
  @HttpCode(204)
  rename(@CurrentUser() user: PublicUser, @Param('id', { schema: Id }) id: string, @Body({ schema: RenameSchema }) body: z.infer<typeof RenameSchema>) {
    return this.playlists.rename(user.id, id, body.name);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: PublicUser, @Param('id', { schema: Id }) id: string) {
    return this.playlists.remove(user.id, id);
  }

  // Canciones parecidas para añadir (no guarda nada). `skip`: las que ya se han enseñado
  @Post(':id/suggestions')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async suggest(@CurrentUser() user: PublicUser, @Param('id', { schema: Id }) id: string, @Body({ schema: SuggestSchema }) body: z.infer<typeof SuggestSchema>) {
    return { items: await this.playlists.suggest(user.id, id, body.skip) };
  }

  @Post(':id/items')
  async add(@CurrentUser() user: PublicUser, @Param('id', { schema: Id }) id: string, @Body({ schema: AddSchema }) body: z.infer<typeof AddSchema>) {
    return { added: await this.playlists.add(user.id, id, body.songs) };
  }

  @Put(':id/order')
  @HttpCode(204)
  reorder(@CurrentUser() user: PublicUser, @Param('id', { schema: Id }) id: string, @Body({ schema: OrderSchema }) body: z.infer<typeof OrderSchema>) {
    return this.playlists.reorder(user.id, id, body.ids);
  }

  @Delete(':id/items/:itemId')
  @HttpCode(204)
  removeItem(@CurrentUser() user: PublicUser, @Param('id', { schema: Id }) id: string, @Param('itemId', { schema: Id }) itemId: string) {
    return this.playlists.removeItem(user.id, id, itemId);
  }
}
