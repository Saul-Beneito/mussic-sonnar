import { Controller, Get, NotFoundException, Query, Req, Res } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { SESSION_COOKIE, readCookie } from '../auth/session.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AlbumsService } from '../albums/albums.service.js';
import { ArtistImagesService } from '../images/artist-images.service.js';
import { PreviewsService } from '../images/previews.service.js';
import { fetchUpstream, sendBody } from '../common/upstream.js';
import { GenresService } from '../genres/genres.service.js';
import { describeSound } from '../sound/profile.js';
import { SoundService } from '../sound/sound.service.js';
import type { Language } from '../language/detect.js';
import { LanguageService } from '../language/language.service.js';
import { z } from 'zod';
import { LastfmService } from './lastfm.service.js';
import { moreLike } from '../recommendations/more-like.js';
import { trackKey } from '../recommendations/scoring.js';

const SearchQuery = z.object({ q: z.string().trim().max(100).default('') });
const TagQuery = z.object({ tag: z.string().trim().min(1).max(60) });
const ArtistQuery = z.object({ name: z.string().trim().min(1).max(200) });
const AlbumQuery = z.object({ artist: z.string().trim().min(1).max(200), name: z.string().trim().min(1).max(300) });
const PreviewQuery = z.object({ artist: z.string().trim().min(1).max(200), track: z.string().trim().min(1).max(300) });
const MoreLikeQuery = z.object({
  kind: z.enum(['TRACK', 'ARTIST', 'ALBUM']),
  artist: z.string().trim().min(1).max(200),
  name: z.string().trim().min(1).max(300).optional(),
  // Cuántos devolver (3 tras un me gusta; más en el test de gustos)
  count: z.coerce.number().int().min(1).max(10).default(3),
});
const ImageQuery = z.object({ name: z.string().trim().min(1).max(200), size: z.enum(['big', 'xl']).default('big') });

// Datos musicales públicos (no hace falta sesión).
@Controller('music')
export class MusicController {
  constructor(
    private readonly lastfm: LastfmService,
    private readonly images: ArtistImagesService,
    private readonly albums: AlbumsService,
    private readonly previews: PreviewsService,
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly sounds: SoundService,
    private readonly genres: GenresService,
    private readonly languages: LanguageService,
  ) {}

  // Fragmento de 30 s de una canción: redirige al mp3 (Deezer) o 404 si no hay
  @Get('preview')
  @SkipThrottle()
  // El audio pasa por aquí (no se redirige a Deezer): así el navegador solo habla con nuestra web
  // y no lo bloquean la protección contra rastreo de Firefox ni los bloqueadores.
  async preview(@Query({ schema: PreviewQuery }) query: z.infer<typeof PreviewQuery>, @Req() req: Request, @Res() res: Response) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const url = await this.previews.find(query.artist, query.track);
      if (!url) throw new NotFoundException('No hay fragmento de esta canción');
      const range = req.headers.range;
      const upstream = await fetchUpstream(url, range ? { Range: range } : {}, 15000, res);
      // El enlace de Deezer caduca a los ~15 min: si ya no vale, se pide uno nuevo y se reintenta
      if (!upstream || !upstream.ok || !upstream.body) {
        this.previews.forget(query.artist, query.track);
        continue;
      }
      res.status(upstream.status);
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
        const v = upstream.headers.get(h);
        if (v) res.setHeader(h, v);
      }
      res.setHeader('Cache-Control', 'private, max-age=600');
      sendBody(upstream.body, res);
      return;
    }
    res.status(502).json({ message: 'No se ha podido cargar el fragmento' });
  }

  // Ficha de un álbum: canciones, descripción y curiosidades
  // Tras un me gusta: 3 canciones, artistas o álbumes parecidos (del mismo tipo que lo que gustó)
  @Get('more-like')
  async moreLike(@Query({ schema: MoreLikeQuery }) query: z.infer<typeof MoreLikeQuery>, @Req() req: Request) {
    // Con sesión (también de invitado), no se sugieren artistas que ya están en sus gustos o favoritos
    const token = readCookie(req, SESSION_COOKIE);
    const user = token ? await this.auth.userForSession(token) : null;
    let known: string[] = [];
    let dislikedKeys = new Set<string>();
    if (user) {
      const [tastes, favorites, dislikes] = await Promise.all([
        this.prisma.taste.findMany({ where: { userId: user.id, kind: { not: 'GENRE' } }, select: { name: true, artistName: true, kind: true } }),
        this.prisma.favorite.findMany({ where: { userId: user.id, kind: 'ARTIST' }, select: { name: true } }),
        this.prisma.dislike.findMany({ where: { userId: user.id }, select: { name: true, artistName: true, kind: true } }),
      ]);
      // Tampoco se sugieren artistas, canciones ni álbumes que no le gustan
      known = [
        ...tastes.map((t) => (t.kind === 'ARTIST' ? t.name : (t.artistName ?? ''))),
        ...favorites.map((f) => f.name),
        ...dislikes.filter((d) => d.kind === 'ARTIST').map((d) => d.name),
      ].filter(Boolean);
      dislikedKeys = new Set(dislikes.filter((d) => d.kind !== 'ARTIST').map((d) => `${d.kind}|${trackKey(d.artistName ?? '', d.name)}`));
    }
    // Con idiomas elegidos se piden más, porque solo quedan los de esos idiomas
    const selected = user ? ((await this.prisma.user.findUnique({ where: { id: user.id }, select: { languages: true } }))?.languages as Language[] | undefined) ?? [] : [];
    const result = await moreLike(this.lastfm, query.kind, query.artist, query.name, known, selected.length ? query.count * 3 + 6 : query.count + 3);
    if (selected.length) {
      const names = [...(result.tracks ?? []).map((t) => t.artist), ...(result.artists ?? []).map((a) => a.name), ...(result.albums ?? []).map((a) => a.artist)];
      const filter = await this.languages.filter(selected, names, 6000);
      result.tracks = result.tracks?.filter((t) => filter.track(t.artist, t.name));
      result.artists = result.artists?.filter((a) => filter.artist(a.name));
      result.albums = result.albums?.filter((a) => filter.artist(a.artist));
    }
    const ok = (kind: string, artist: string, name: string) => !dislikedKeys.has(`${kind}|${trackKey(artist, name)}`);
    return {
      tracks: result.tracks?.filter((t) => ok('TRACK', t.artist, t.name)).slice(0, query.count),
      artists: result.artists?.slice(0, query.count),
      albums: result.albums?.filter((a) => ok('ALBUM', a.artist, a.name)).slice(0, query.count),
    };
  }

  @Get('album')
  album(@Query({ schema: AlbumQuery }) query: z.infer<typeof AlbumQuery>) {
    return this.albums.album(query.artist, query.name);
  }

  // Foto del artista: redirige a la imagen (Deezer) o 404 si no hay. La web la usa como <img src>.
  // Sin límite de peticiones: una página puede pedir 20 fotos a la vez y hay caché.
  @Get('artist-image')
  @SkipThrottle()
  async artistImage(@Query({ schema: ImageQuery }) query: z.infer<typeof ImageQuery>, @Res() res: Response) {
    const url = await this.images.find(query.name, query.size);
    if (url === undefined) {
      // Deezer no ha respondido: la web lo reintenta en unos segundos
      res.setHeader('Retry-After', '3');
      res.status(503).json({ message: 'Foto no disponible ahora mismo' });
      return;
    }
    if (!url) throw new NotFoundException('No hay foto de este artista');
    // La imagen pasa por aquí (no se redirige a Deezer), igual que el audio: así no la bloquean
    // la protección contra rastreo de Firefox ni los bloqueadores. El navegador la guarda un día.
    const upstream = await fetchUpstream(url, {}, 10000, res);
    if (!upstream?.ok || !upstream.body) {
      res.setHeader('Retry-After', '3');
      res.status(503).json({ message: 'Foto no disponible ahora mismo' });
      return;
    }
    res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'image/jpeg');
    const length = upstream.headers.get('content-length');
    if (length) res.setHeader('Content-Length', length);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    sendBody(upstream.body, res);
  }

  @Get('search')
  search(@Query({ schema: SearchQuery }) query: z.infer<typeof SearchQuery>) {
    return this.lastfm.search(query.q);
  }

  // Artistas más escuchados de un género (sugerencias del test de gustos)
  @Get('genre-artists')
  genreArtists(@Query({ schema: TagQuery }) query: z.infer<typeof TagQuery>) {
    return this.lastfm.genreArtists(query.tag);
  }

  // Página de un género: artistas, emergentes, canciones y álbumes
  @Get('genre')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  genre(@Query({ schema: TagQuery }) query: z.infer<typeof TagQuery>) {
    return this.genres.genre(query.tag);
  }

  // Perfil de sonido de un artista (la primera vez se calcula, hasta 10 s; sound = null si no hay datos)
  @Get('artist-sound')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async artistSound(@Query({ schema: ArtistQuery }) query: z.infer<typeof ArtistQuery>) {
    const sound = await this.sounds.profile(query.name, 10_000);
    return { sound, description: sound && describeSound(sound) };
  }

  @Get('artist')
  artist(@Query({ schema: ArtistQuery }) query: z.infer<typeof ArtistQuery>) {
    return this.lastfm.artist(query.name);
  }
}
