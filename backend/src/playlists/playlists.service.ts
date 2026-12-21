import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PreviewsService } from '../images/previews.service.js';
import { MusicService } from '../music/music.service.js';
import type { Language } from '../language/detect.js';
import { LanguageService } from '../language/language.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RecommendationsService, mapLimit } from '../recommendations/recommendations.service.js';
import { rankTracks, trackKey } from '../recommendations/scoring.js';
import { energyFit } from '../sound/profile.js';
import { SoundService, soundKey } from '../sound/sound.service.js';
import { pickVaried, shuffle, type Song } from './pick.js';

const MAX_PLAYLISTS = 50;
const MAX_ITEMS = 300;
type LanguageStep = (songs: Song[]) => Promise<Song[]>;

const SIZE = 25;
const ENOUGH_ARTISTS = 10;
// Recomendadas debajo de una playlist: cuántas, de cuántos artistas suyos se parte y entre cuántos se eligen
const SUGGEST_SIZE = 10;
const SUGGEST_SEEDS = 5;
const SUGGEST_POOL = 10;

export type GenerateType = 'hoy' | 'calma' | 'energia' | 'parecida';

const day = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });

@Injectable()
export class PlaylistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recommendations: RecommendationsService,
    private readonly music: MusicService,
    private readonly previews: PreviewsService,
    private readonly sounds: SoundService,
    private readonly languages: LanguageService,
  ) {}

  async list(userId: string) {
    const rows = await this.prisma.playlist.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { items: true } }, items: { orderBy: { position: 'asc' }, take: 4, select: { artistName: true } } },
    });
    return rows.map((p) => ({ id: p.id, name: p.name, count: p._count.items, artists: [...new Set(p.items.map((i) => i.artistName))], updatedAt: p.updatedAt }));
  }

  async get(userId: string, id: string) {
    const p = await this.prisma.playlist.findFirst({
      where: { id, userId },
      include: { items: { orderBy: { position: 'asc' }, select: { id: true, name: true, artistName: true } } },
    });
    if (!p) throw new NotFoundException('Esa playlist no existe');
    return { id: p.id, name: p.name, items: p.items, updatedAt: p.updatedAt };
  }

  async create(userId: string, name: string, songs: Song[] = []) {
    if ((await this.prisma.playlist.count({ where: { userId } })) >= MAX_PLAYLISTS) {
      throw new BadRequestException(`Puedes tener hasta ${MAX_PLAYLISTS} playlists`);
    }
    const { id } = await this.prisma.playlist.create({ data: { userId, name } });
    if (songs.length) await this.add(userId, id, songs);
    return this.get(userId, id);
  }

  async rename(userId: string, id: string, name: string) {
    await this.own(userId, id);
    await this.prisma.playlist.update({ where: { id }, data: { name } });
  }

  async remove(userId: string, id: string) {
    const { count } = await this.prisma.playlist.deleteMany({ where: { id, userId } });
    if (count === 0) throw new NotFoundException('Esa playlist no existe');
  }

  // Añade al final lo que no esté ya. Devuelve cuántas ha añadido.
  async add(userId: string, id: string, sent: Song[]): Promise<number> {
    await this.own(userId, id);
    const songs = await Promise.all(sent.map(async (s) => ({ ...s, artist: await this.music.solo(s.artist) })));
    const current = await this.prisma.playlistItem.aggregate({ where: { playlistId: id }, _count: true, _max: { position: true } });
    const room = MAX_ITEMS - current._count;
    if (room <= 0) throw new BadRequestException(`Una playlist puede tener hasta ${MAX_ITEMS} canciones`);
    const start = (current._max.position ?? -1) + 1;
    const { count } = await this.prisma.playlistItem.createMany({
      data: songs.slice(0, room).map((s, i) => ({ playlistId: id, name: s.name, artistName: s.artist, key: trackKey(s.artist, s.name), position: start + i })),
      skipDuplicates: true,
    });
    await this.touch(id);
    return count;
  }

  async removeItem(userId: string, id: string, itemId: string) {
    await this.own(userId, id);
    const { count } = await this.prisma.playlistItem.deleteMany({ where: { id: itemId, playlistId: id } });
    if (count === 0) throw new NotFoundException('Esa canción no está en la playlist');
    await this.touch(id);
  }

  // Nuevo orden: los ids de todas sus canciones, en orden
  async reorder(userId: string, id: string, ids: string[]) {
    await this.own(userId, id);
    const items = await this.prisma.playlistItem.findMany({ where: { playlistId: id }, select: { id: true } });
    const known = new Set(items.map((i) => i.id));
    if (new Set(ids).size !== known.size || ids.length !== known.size || ids.some((x) => !known.has(x))) {
      throw new BadRequestException('La playlist ha cambiado. Recarga la página y prueba de nuevo.');
    }
    await this.prisma.$transaction(ids.map((itemId, position) => this.prisma.playlistItem.update({ where: { id: itemId }, data: { position } })));
    await this.touch(id);
  }

  // ---- Generar ----

  async generate(userId: string, type: GenerateType, seed?: Song) {
    const ok = await this.allowed(userId);

    const { languages } = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { languages: true } });
    const inLanguage = (songs: Song[]) => this.inLanguage(languages as Language[], songs);

    const [songs, name] =
      type === 'parecida'
        ? [await this.similarTo(seed!, ok, inLanguage), `Más como «${seed!.name}»`]
        : type === 'hoy'
          ? [await this.forToday(userId, ok, inLanguage), `Para hoy · ${day.format(new Date())}`]
          : [await this.byEnergy(userId, type, ok, inLanguage), `${type === 'calma' ? 'Tranquila' : 'Con energía'} · ${day.format(new Date())}`];
    if (songs.length < 5) {
      throw new NotFoundException(
        languages.length
          ? 'No hemos encontrado bastantes canciones en los idiomas que has elegido. Prueba con otra canción o marca más idiomas.'
          : 'No hemos encontrado bastantes canciones. Prueba de nuevo en un momento.',
      );
    }
    return this.create(userId, name, songs);
  }

  // Tus recomendaciones mezcladas con algunas de tus canciones favoritas
  private async forToday(userId: string, ok: (s: Song) => boolean, inLanguage: LanguageStep): Promise<Song[]> {
    const rec = await this.recs(userId);
    const favorites = await this.prisma.favorite.findMany({ where: { userId, kind: 'TRACK' } });
    const mine = (await inLanguage(shuffle(favorites.map((f) => ({ name: f.name, artist: f.artistName! }))).filter(ok))).slice(0, 5);
    const artists = shuffle([...rec.modes.descubrimiento, ...rec.modes.parecidos].map((r) => r.name)).slice(0, 18);
    const extra = await inLanguage(await this.topOf(artists, 4));
    const found = shuffle([...rec.tracks.map((t) => ({ name: t.name, artist: t.artist })), ...extra].filter(ok));
    const fresh = await this.playableFirst(found.slice(0, 45));
    return shuffle(pickVaried([...mine, ...fresh], SIZE, 2));
  }

  // Los artistas recomendados que mejor encajan con esa energía
  private async byEnergy(userId: string, type: 'calma' | 'energia', ok: (s: Song) => boolean, inLanguage: LanguageStep): Promise<Song[]> {
    const rec = await this.recs(userId);
    const all = [...new Map(Object.values(rec.modes).flat().map((r) => [soundKey(r.name), r])).values()];
    const byFit = async (list: { name: string; tags: string[] }[], wait: number) => {
      const { profiles } = await this.sounds.profiles(list.map((r) => r.name), wait);
      return list
        .map((r) => ({ name: r.name, fit: energyFit(type, profiles.get(soundKey(r.name)), r.tags) }))
        .sort((a, b) => b.fit - a.fit);
    };
    const names = (list: { name: string; fit: number }[]) => list.filter((x) => x.fit >= 0.55).map((x) => x.name);
    const ranked = await byFit(all, 3000);
    let artists = names(ranked).slice(0, 18);
    // Si entre lo recomendado hay pocos (a quien escucha punk le sale poco tranquilo), se buscan entre los
    // parecidos a los que más encajan y, si aun así faltan, se completa con lo más cercano de lo suyo
    if (artists.length < ENOUGH_ARTISTS) {
      const have = new Set(all.map((r) => soundKey(r.name)));
      const similar = (await mapLimit(ranked.slice(0, 5), 5, (r) => this.music.similarArtists(r.name, 15).catch(() => []))).flat();
      const more = [...new Map(similar.filter((x) => !have.has(soundKey(x.name))).map((x) => [soundKey(x.name), x.name])).values()].slice(0, 30);
      const briefs = await mapLimit(more, 6, (n) => this.music.artistBrief(n).catch(() => null));
      const extra = await byFit(briefs.flatMap((b) => (b ? [b] : [])), 8000);
      const rest = [...ranked, ...extra].filter((x) => x.fit < 0.55).sort((a, b) => b.fit - a.fit).map((x) => x.name);
      artists = [...artists, ...names(extra), ...rest].slice(0, Math.max(ENOUGH_ARTISTS, Math.min(18, artists.length + names(extra).length)));
    }
    const songs = await inLanguage(await this.topOf(artists, 4));
    return pickVaried(await this.playableFirst(songs.filter(ok)), SIZE, 2);
  }

  // Como la radio de una canción: ella, las parecidas y, si faltan, las de artistas parecidos
  private async similarTo(seed: Song, ok: (s: Song) => boolean, inLanguage: LanguageStep): Promise<Song[]> {
    const similar = await this.music.similarTracks(seed.artist, seed.name, 80).catch(() => []);
    const ranked: Song[] = rankTracks([seed], [similar], { known: new Set([trackKey(seed.artist, seed.name)]), limit: 60, perArtist: 2 });
    let songs = await inLanguage(ranked.map((t) => ({ name: t.name, artist: t.artist })).filter(ok));
    if (songs.length < SIZE) {
      const artists = (await this.music.similarArtists(seed.artist, 15).catch(() => [])).map((a) => a.name);
      songs = [...songs, ...(await inLanguage((await this.topOf(artists, 3)).filter(ok)))];
    }
    if (songs.length === 0) return [];
    return pickVaried([seed, ...(await this.playableFirst(songs))], SIZE, 2);
  }

  // ---- Recomendadas para una playlist (como las de Spotify, debajo de la lista) ----

  // Mezcla la radio de los artistas que más salen en la playlist y quita lo que ya está en ella, lo que no le
  // gusta al usuario y lo que ya se le ha enseñado (`skip`, para «Ver otras»)
  async suggest(userId: string, id: string, skip: Song[] = []): Promise<Song[]> {
    const p = await this.get(userId, id);
    if (p.items.length === 0) return [];
    const ok = await this.allowed(userId);
    const { languages } = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { languages: true } });
    const known = new Set([...p.items.map((i) => trackKey(i.artistName, i.name)), ...skip.map((s) => trackKey(s.artist, s.name))]);

    // Los artistas de la playlist, de más a menos canciones; entre los primeros se cambia el orden para que
    // «Ver otras» no salga siempre igual
    const counts = new Map<string, { artist: string; n: number }>();
    for (const i of p.items) {
      const k = soundKey(i.artistName);
      counts.set(k, { artist: i.artistName, n: (counts.get(k)?.n ?? 0) + 1 });
    }
    const artists = [...counts.values()].sort((a, b) => b.n - a.n).map((a) => a.artist);
    const seeds = shuffle(artists.slice(0, SUGGEST_POOL)).slice(0, SUGGEST_SEEDS);
    const songsOf = (artist: string) => p.items.find((i) => i.artistName === artist)!;

    const similar = await mapLimit(seeds, 4, (a) => this.music.similarTracks(a, songsOf(a).name, 60).catch(() => []));
    const ranked = rankTracks(
      seeds.map((a) => ({ name: songsOf(a).name, artist: a })),
      similar,
      { known, limit: 40, perArtist: 2 },
    );
    let songs: Song[] = ranked.map((t) => ({ name: t.name, artist: t.artist })).filter(ok);
    // Si la radio da poco, lo más conocido de artistas parecidos
    if (songs.length < SUGGEST_SIZE * 2) {
      const near = (await this.music.similarArtists(seeds[0], 12).catch(() => [])).map((a) => a.name);
      songs = [...songs, ...(await this.topOf(shuffle(near).slice(0, 8), 2)).filter((s) => ok(s) && !known.has(trackKey(s.artist, s.name)))];
    }
    songs = await this.inLanguage(languages as Language[], pickVaried(songs, SUGGEST_SIZE * 3, 2));
    return pickVaried(await this.playableFirst(songs), SUGGEST_SIZE, 1);
  }

  // Lo que el usuario ha marcado como «no me gusta» no se le propone
  private async allowed(userId: string): Promise<(s: Song) => boolean> {
    const dislikes = await this.prisma.dislike.findMany({ where: { userId } });
    const badArtists = new Set(dislikes.filter((d) => d.kind === 'ARTIST').map((d) => soundKey(d.name)));
    const badTracks = new Set(dislikes.filter((d) => d.kind === 'TRACK').map((d) => trackKey(d.artistName ?? '', d.name)));
    return (s: Song) => !badArtists.has(soundKey(s.artist)) && !badTracks.has(trackKey(s.artist, s.name));
  }

  // Solo las de los idiomas elegidos (sin idiomas, todas)
  private async inLanguage(selected: Language[], songs: Song[]): Promise<Song[]> {
    if (selected.length === 0 || songs.length === 0) return songs;
    const filter = await this.languages.filter(selected, songs.map((s) => s.artist), 12_000);
    return songs.filter((s) => filter.track(s.artist, s.name));
  }

  private async recs(userId: string) {
    const rec = await this.recommendations.forUser(userId);
    if (rec.empty) throw new BadRequestException('Antes elige algunos artistas o géneros que te gusten.');
    return rec;
  }

  private async topOf(artists: string[], each: number): Promise<Song[]> {
    const tops = await mapLimit(artists, 6, (a) => this.music.topTracks(a, each).catch(() => [] as string[]));
    // Por turnos: la primera de cada artista, la segunda de cada artista...
    return Array.from({ length: each }, (_, i) => artists.flatMap((artist, a) => (tops[a][i] ? [{ name: tops[a][i], artist }] : []))).flat();
  }

  // Las que tienen fragmento para escuchar, delante (sin cambiar el orden entre ellas)
  private async playableFirst(songs: Song[]): Promise<Song[]> {
    const playable = await mapLimit(songs, 8, (s) => this.previews.find(s.artist, s.name).then((u) => !!u).catch(() => false));
    return [...songs.filter((_, i) => playable[i]), ...songs.filter((_, i) => !playable[i])];
  }

  private async own(userId: string, id: string) {
    if ((await this.prisma.playlist.count({ where: { id, userId } })) === 0) throw new NotFoundException('Esa playlist no existe');
  }

  private async touch(id: string) {
    await this.prisma.playlist.update({ where: { id }, data: { updatedAt: new Date() } });
  }
}
