import { Injectable } from '@nestjs/common';
import { LastfmService } from '../lastfm/lastfm.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { loadConfig } from '../recommendations/config.js';
import { canonicalTag, isGenreTag, type Mode } from '../recommendations/scoring.js';
import { SoundService, soundKey } from '../sound/sound.service.js';
import { evolution, tagShares, type Evolution, type TasteEvent } from './evolution.js';
import { learn, type Learning, type Reaction } from './learning.js';

// Estadísticas, evolución y aprendizaje de cada usuario.

const DAY = 86_400_000;
const MAX_ARTISTS = 80;
const TAG_WEIGHTS = [1, 0.6, 0.4];
const GENRE_WEIGHT = 2; // un género elegido pesa como un artista y medio

export interface Stats {
  recommended: number;
  discovered: { name: string; emerging: boolean | null }[];
  discoveredTotal: number;
  emergingShare: number | null;
  likes: number;
  dislikes: number;
  modes: { mode: Mode; likes: number; dislikes: number }[];
  genres: { tag: string; share: number }[];
  evolution: Evolution;
  learning: Learning & { enabled: boolean };
}

interface Opinions {
  liked: Map<string, { name: string; date: Date }>;
  disliked: Map<string, Date>;
}

@Injectable()
export class InsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lastfm: LastfmService,
    private readonly sounds: SoundService,
  ) {}

  // Lo aprendido de sus opiniones (neutro si lo tiene desactivado o faltan datos)
  async learning(userId: string): Promise<Learning> {
    const opinions = await this.opinions(userId);
    return learn(await this.reactions(userId, opinions));
  }

  async stats(userId: string): Promise<Stats> {
    const [user, shown, opinions, likes, dislikes] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { learnFromLikes: true } }),
      this.prisma.shownRecommendation.findMany({ where: { userId } }),
      this.opinions(userId),
      this.prisma.favorite.count({ where: { userId } }),
      this.prisma.dislike.count({ where: { userId } }),
    ]);

    // Descubierto: te lo recomendamos y después le diste me gusta (a él, a una canción o a un disco suyo)
    const limit = loadConfig().oyentesEmergente;
    const discovered = shown
      .flatMap((s) => {
        const like = opinions.liked.get(s.artistKey);
        return like && like.date >= s.firstShownAt ? [{ ...like, emerging: s.listeners === null ? null : s.listeners < limit }] : [];
      })
      .sort((a, b) => b.date.getTime() - a.date.getTime());
    const known = discovered.filter((d) => d.emerging !== null);

    const modes = (['parecidos', 'descubrimiento', 'fuera'] as Mode[]).map((mode) => {
      const rows = shown.filter((s) => s.modes.includes(mode));
      return {
        mode,
        likes: rows.filter((s) => (opinions.liked.get(s.artistKey)?.date ?? 0) >= s.firstShownAt).length,
        dislikes: rows.filter((s) => (opinions.disliked.get(s.artistKey) ?? 0) >= s.firstShownAt).length,
      };
    });

    const events = await this.events(userId);
    return {
      recommended: shown.length,
      discovered: discovered.slice(0, 12).map(({ name, emerging }) => ({ name, emerging })),
      discoveredTotal: discovered.length,
      emergingShare: known.length >= 3 ? known.filter((d) => d.emerging).length / known.length : null,
      likes,
      dislikes,
      modes,
      genres: tagShares(events).slice(0, 8).map(([tag, share]) => ({ tag, share })),
      evolution: evolution(events),
      learning: { ...learn(await this.reactions(userId, opinions)), enabled: user.learnFromLikes },
    };
  }

  // Opiniones por artista: un me gusta a una canción o a un disco también cuenta para su artista
  private async opinions(userId: string): Promise<Opinions> {
    const [favorites, dislikes] = await Promise.all([
      this.prisma.favorite.findMany({ where: { userId } }),
      this.prisma.dislike.findMany({ where: { userId, kind: 'ARTIST' } }),
    ]);
    const liked: Opinions['liked'] = new Map();
    for (const f of favorites) {
      const name = f.kind === 'ARTIST' ? f.name : (f.artistName ?? '');
      const key = soundKey(name);
      const cur = liked.get(key);
      if (key && (!cur || f.createdAt > cur.date)) liked.set(key, { name, date: f.createdAt });
    }
    return { liked, disliked: new Map(dislikes.map((d) => [soundKey(d.name), d.createdAt])) };
  }

  private async reactions(userId: string, { liked, disliked }: Opinions): Promise<Reaction[]> {
    const rows = await this.prisma.shownRecommendation.findMany({ where: { userId, genre: { not: null } } });
    return rows.flatMap((s): Reaction[] => {
      const value =
        (disliked.get(s.artistKey) ?? 0) >= s.firstShownAt
          ? 'dislike'
          : (liked.get(s.artistKey)?.date ?? 0) >= s.firstShownAt
            ? 'like'
            : // Solo se da por ignorado lo que lleva al menos un día recomendado
              Date.now() - s.firstShownAt.getTime() > DAY
              ? 'ignored'
              : null;
      if (!value) return [];
      return [{ value, criteria: { genero: s.genre, musical: s.musical, relacionados: s.related, descubrimiento: s.discovery } }];
    });
  }

  // Gustos y favoritos con sus estilos y su sonido. Lo que Last.fm no responda se salta.
  private async events(userId: string): Promise<TasteEvent[]> {
    const [tastes, favorites] = await Promise.all([
      this.prisma.taste.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.favorite.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    ]);
    // Cada artista cuenta una vez, desde la primera vez que apareció
    const artists = new Map<string, { name: string; date: Date }>();
    for (const t of [...tastes.filter((x) => x.kind !== 'GENRE'), ...favorites]) {
      const name = t.kind === 'ARTIST' ? t.name : (t.artistName ?? '');
      const key = soundKey(name);
      const cur = artists.get(key);
      if (key && (!cur || t.createdAt < cur.date)) artists.set(key, { name, date: t.createdAt });
    }
    const list = [...artists.entries()].slice(0, MAX_ARTISTS);
    const [tags, { profiles }] = await Promise.all([
      Promise.all(list.map(([, a]) => this.lastfm.artistBrief(a.name).then((b) => b.tags).catch(() => [] as string[]))),
      this.sounds.profiles(list.map(([, a]) => a.name), 2000),
    ]);
    const events = list.flatMap(([key, a], i): TasteEvent[] => {
      const own = [...new Set(tags[i].map(canonicalTag))].filter((t) => isGenreTag(t) && t !== a.name.toLowerCase()).slice(0, TAG_WEIGHTS.length);
      const sound = profiles.get(key);
      if (own.length === 0 && !sound) return [];
      return [{ date: a.date, tags: Object.fromEntries(own.map((t, j) => [t, TAG_WEIGHTS[j]])), energy: sound?.energy, valence: sound?.valence }];
    });
    const genres = tastes.filter((t) => t.kind === 'GENRE').map((t): TasteEvent => ({ date: t.createdAt, tags: { [canonicalTag(t.name)]: GENRE_WEIGHT } }));
    return [...events, ...genres];
  }
}
