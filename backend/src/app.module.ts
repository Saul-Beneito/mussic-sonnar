import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { clientTracker } from './common/client-ip.js';
import { AlbumsService } from './albums/albums.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { SessionGuard } from './auth/session.js';
import { FriendsController } from './friends/friends.controller.js';
import { FriendsService } from './friends/friends.service.js';
import { HealthController } from './health/health.controller.js';
import { ArtistImagesService } from './images/artist-images.service.js';
import { DeezerClient } from './images/deezer.client.js';
import { PreviewsService } from './images/previews.service.js';
import { MusicService } from './music/music.service.js';
import { ListenBrainzClient, MusicBrainzClient, WikidataClient, WikipediaClient } from './music/clients.js';
import { MusicController } from './music/music.controller.js';
import { MailService } from './mail/mail.service.js';
import { MeController } from './me/me.controller.js';
import { InsightsService } from './insights/insights.service.js';
import { ListensController } from './listens/listens.controller.js';
import { ListensService } from './listens/listens.service.js';
import { PlaylistsController } from './playlists/playlists.controller.js';
import { PlaylistsService } from './playlists/playlists.service.js';
import { LanguageService } from './language/language.service.js';
import { ImportsService } from './imports/imports.service.js';
import { GenresService } from './genres/genres.service.js';
import { ReccoBeatsProvider } from './sound/reccobeats.provider.js';
import { SoundProvider } from './sound/sound-provider.js';
import { SoundService } from './sound/sound.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RecommendationsService } from './recommendations/recommendations.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    // Límite general por IP: 300 peticiones por minuto (las rutas de cuenta tienen uno más estricto)
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 300 }], getTracker: (req) => clientTracker(req as never) }),
  ],
  controllers: [HealthController, AuthController, MusicController, PlaylistsController, ListensController, FriendsController, MeController],
  providers: [AuthService, SessionGuard, MailService, MusicService, MusicBrainzClient, ListenBrainzClient, WikidataClient, WikipediaClient, RecommendationsService, ArtistImagesService, AlbumsService, DeezerClient, PreviewsService, SoundService, GenresService, ImportsService, InsightsService, PlaylistsService, LanguageService, ListensService, FriendsService, { provide: SoundProvider, useClass: ReccoBeatsProvider }, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
