import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import type { PublicUser } from '../auth/auth.service.js';
import { CurrentUser, SessionGuard } from '../auth/session.js';
import { FriendsService } from './friends.service.js';

const Username = z.string().trim().min(1).max(40);
const UsernameSchema = z.object({ username: z.string().max(40, 'Es demasiado largo') });
const SearchQuery = z.object({ q: z.string().max(60).default('') });
const RequestSchema = z.object({ username: Username });

@Controller('me/friends')
@UseGuards(SessionGuard)
export class FriendsController {
  constructor(private readonly friends: FriendsService) {}

  @Get()
  list(@CurrentUser() user: PublicUser) {
    return this.friends.list(user);
  }

  @Put('username')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async setUsername(@CurrentUser() user: PublicUser, @Body({ schema: UsernameSchema }) body: z.infer<typeof UsernameSchema>) {
    return { username: await this.friends.setUsername(user, body.username) };
  }

  // Límite para que no se pueda recorrer la lista de usuarios
  @Get('search')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  search(@CurrentUser() user: PublicUser, @Query({ schema: SearchQuery }) query: z.infer<typeof SearchQuery>) {
    return this.friends.search(user, query.q);
  }

  @Post('requests')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async request(@CurrentUser() user: PublicUser, @Body({ schema: RequestSchema }) body: z.infer<typeof RequestSchema>) {
    return { relation: await this.friends.request(user, body.username) };
  }

  @Post('requests/:username/accept')
  @HttpCode(204)
  accept(@CurrentUser() user: PublicUser, @Param('username', { schema: Username }) username: string) {
    return this.friends.accept(user, username);
  }

  @Get(':username')
  profile(@CurrentUser() user: PublicUser, @Param('username', { schema: Username }) username: string) {
    return this.friends.profile(user, username);
  }

  // Rechazar, cancelar o dejar de ser amigos
  @Delete(':username')
  @HttpCode(204)
  remove(@CurrentUser() user: PublicUser, @Param('username', { schema: Username }) username: string) {
    return this.friends.remove(user, username);
  }
}
