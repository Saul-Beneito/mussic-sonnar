import { Body, Controller, Delete, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import type { PublicUser } from '../auth/auth.service.js';
import { CurrentUser, SessionGuard } from '../auth/session.js';
import { LastfmSchema } from '../me/lastfm-schema.js';
import { ListensService } from './listens.service.js';

// Escuchas del propio usuario: guardarlas (lo pide él al importar), verlas y borrarlas.

// Postgres no admite el carácter nulo en un texto
const text = z.string().trim().min(1).max(200).refine((s) => !s.includes('\0'), 'Texto no válido');
const SaveSchema = z.object({
  source: z.enum(['SPOTIFY', 'APPLE', 'YOUTUBE', 'LIST']),
  items: z.array(z.object({ name: text, artistName: text, plays: z.number().int().min(1).max(1_000_000) })).min(1).max(500, 'Demasiadas canciones de una vez'),
});

@Controller('me/listens')
@UseGuards(SessionGuard)
export class ListensController {
  constructor(private readonly listens: ListensService) {}

  @Get()
  summary(@CurrentUser() user: PublicUser) {
    return this.listens.summary(user.id);
  }

  // Del archivo solo llega esto: canción, artista y número de veces
  @Post()
  @HttpCode(200)
  save(@CurrentUser() user: PublicUser, @Body({ schema: SaveSchema }) body: z.infer<typeof SaveSchema>) {
    return this.listens.save(user.id, body.source, body.items);
  }

  @Post('lastfm')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  saveLastfm(@CurrentUser() user: PublicUser, @Body({ schema: LastfmSchema }) body: z.infer<typeof LastfmSchema>) {
    return this.listens.saveLastfm(user.id, body.user, body.period);
  }

  @Delete()
  remove(@CurrentUser() user: PublicUser) {
    return this.listens.remove(user.id);
  }
}
