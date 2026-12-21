import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { readAvatar, type Avatar } from '../auth/avatar.js';
import type { PublicUser } from '../auth/auth.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isValidUsername, normalizeUsername, USERNAME_RULES } from './username.js';

// Relación con otra persona, vista desde quien pregunta
export type Relation = 'amigos' | 'enviada' | 'recibida' | 'ninguna';

export interface FriendCard {
  username: string;
  name: string | null;
  avatar: Avatar | null;
  since: Date;
}

const MAX_PENDING = 100;
const MAX_FRIENDS = 500;
const SEARCH_LIMIT = 20;

const card = { id: true, username: true, name: true, avatar: true } as const;

@Injectable()
export class FriendsService {
  constructor(private readonly prisma: PrismaService) {}

  // Los invitados no tienen amigos: hace falta una cuenta para que los demás sepan quién eres
  private registered(user: PublicUser) {
    if (user.isGuest) throw new ForbiddenException('Crea una cuenta para buscar amigos y compartir tus gustos');
  }

  private async withUsername(user: PublicUser) {
    this.registered(user);
    if (!user.username) throw new BadRequestException('Elige primero tu nombre de usuario');
  }

  // Otra persona registrada con ese nombre de usuario (nunca uno mismo)
  private async other(me: PublicUser, username: string) {
    const target = await this.prisma.user.findUnique({ where: { username: normalizeUsername(username) }, select: { ...card, isGuest: true } });
    if (!target || target.isGuest || !target.username) throw new NotFoundException('No hay nadie con ese nombre de usuario');
    if (target.id === me.id) throw new BadRequestException('Ese eres tú');
    return target as typeof target & { username: string };
  }

  private pair(a: string, b: string) {
    return { OR: [{ requesterId: a, addresseeId: b }, { requesterId: b, addresseeId: a }] };
  }

  async setUsername(user: PublicUser, raw: string): Promise<string> {
    this.registered(user);
    const username = normalizeUsername(raw);
    if (!isValidUsername(username)) throw new BadRequestException(USERNAME_RULES);
    try {
      await this.prisma.user.update({ where: { id: user.id }, data: { username } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Ese nombre de usuario ya lo tiene otra persona');
      }
      throw err;
    }
    return username;
  }

  // Amigos, solicitudes recibidas y solicitudes enviadas
  async list(user: PublicUser) {
    this.registered(user);
    const rows = await this.prisma.friendship.findMany({
      where: { OR: [{ requesterId: user.id }, { addresseeId: user.id }] },
      include: { requester: { select: card }, addressee: { select: card } },
      orderBy: { createdAt: 'desc' },
    });
    const friends: FriendCard[] = [];
    const incoming: FriendCard[] = [];
    const outgoing: FriendCard[] = [];
    for (const row of rows) {
      const mine = row.requesterId === user.id;
      const other = mine ? row.addressee : row.requester;
      if (!other.username) continue;
      const item = { username: other.username, name: other.name, avatar: readAvatar(other.avatar), since: row.acceptedAt ?? row.createdAt };
      if (row.accepted) friends.push(item);
      else (mine ? outgoing : incoming).push(item);
    }
    friends.sort((a, b) => (a.name ?? a.username).localeCompare(b.name ?? b.username, 'es'));
    return { username: user.username, friends, incoming, outgoing };
  }

  // Busca por nombre de usuario (empieza por) o por nombre (contiene). Nunca por email.
  async search(user: PublicUser, raw: string) {
    this.registered(user);
    const q = normalizeUsername(raw);
    if (q.length < 2) return { items: [] };
    const found = await this.prisma.user.findMany({
      where: {
        isGuest: false,
        username: { not: null },
        id: { not: user.id },
        OR: [{ username: { startsWith: q } }, { name: { contains: raw.trim(), mode: 'insensitive' } }],
      },
      select: card,
      orderBy: { username: 'asc' },
      take: SEARCH_LIMIT,
    });
    const links = await this.prisma.friendship.findMany({
      where: { OR: [{ requesterId: user.id, addresseeId: { in: found.map((f) => f.id) } }, { addresseeId: user.id, requesterId: { in: found.map((f) => f.id) } }] },
    });
    const relation = (id: string): Relation => {
      const link = links.find((l) => l.requesterId === id || l.addresseeId === id);
      if (!link) return 'ninguna';
      if (link.accepted) return 'amigos';
      return link.requesterId === user.id ? 'enviada' : 'recibida';
    };
    // Primero quien tiene exactamente ese nombre de usuario
    found.sort((a, b) => Number(b.username === q) - Number(a.username === q));
    return { items: found.map((f) => ({ username: f.username!, name: f.name, avatar: readAvatar(f.avatar), relation: relation(f.id) })) };
  }

  // Pide amistad. Si la otra persona ya te la había pedido, quedáis como amigos directamente.
  async request(user: PublicUser, username: string): Promise<Relation> {
    await this.withUsername(user);
    const target = await this.other(user, username);
    const existing = await this.prisma.friendship.findFirst({ where: this.pair(user.id, target.id) });
    if (existing?.accepted) return 'amigos';
    if (existing && existing.requesterId === user.id) return 'enviada';
    if (existing) {
      await this.prisma.friendship.update({ where: { id: existing.id }, data: { accepted: true, acceptedAt: new Date() } });
      return 'amigos';
    }
    const [pending, friends] = await Promise.all([
      this.prisma.friendship.count({ where: { requesterId: user.id, accepted: false } }),
      this.prisma.friendship.count({ where: { accepted: true, OR: [{ requesterId: user.id }, { addresseeId: user.id }] } }),
    ]);
    if (pending >= MAX_PENDING) throw new BadRequestException(`Tienes ${MAX_PENDING} solicitudes sin contestar. Espera a que respondan o cancela alguna.`);
    if (friends >= MAX_FRIENDS) throw new BadRequestException(`Puedes tener hasta ${MAX_FRIENDS} amigos`);
    await this.prisma.friendship.create({ data: { requesterId: user.id, addresseeId: target.id } }).catch((err) => {
      // Dos peticiones a la vez: la otra ya la ha creado
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
    });
    return 'enviada';
  }

  async accept(user: PublicUser, username: string): Promise<void> {
    await this.withUsername(user);
    const target = await this.other(user, username);
    const { count } = await this.prisma.friendship.updateMany({
      where: { requesterId: target.id, addresseeId: user.id, accepted: false },
      data: { accepted: true, acceptedAt: new Date() },
    });
    if (count === 0) throw new NotFoundException('Esa solicitud ya no existe');
  }

  // Rechazar una solicitud, cancelar la tuya o dejar de ser amigos
  async remove(user: PublicUser, username: string): Promise<void> {
    this.registered(user);
    const target = await this.other(user, username);
    await this.prisma.friendship.deleteMany({ where: this.pair(user.id, target.id) });
  }

  // Gustos y me gusta de un amigo, marcando lo que tenéis en común. Si no sois amigos, como si no existiera.
  async profile(user: PublicUser, username: string) {
    this.registered(user);
    const target = await this.other(user, username).catch(() => null);
    const link = target && (await this.prisma.friendship.findFirst({ where: { ...this.pair(user.id, target.id), accepted: true } }));
    if (!target || !link) throw new NotFoundException('Solo puedes ver los gustos de tus amigos');

    const fields = { kind: true, name: true, artistName: true, key: true } as const;
    const [theirTastes, theirFavorites, myTastes, myFavorites] = await Promise.all([
      this.prisma.taste.findMany({ where: { userId: target.id }, select: fields, orderBy: { createdAt: 'desc' } }),
      this.prisma.favorite.findMany({ where: { userId: target.id }, select: fields, orderBy: { createdAt: 'desc' } }),
      this.prisma.taste.findMany({ where: { userId: user.id }, select: fields }),
      this.prisma.favorite.findMany({ where: { userId: user.id }, select: { ...fields, id: true } }),
    ]);

    // Lo mío, por tipo y clave. Un artista o una canción cuenta igual si está en gustos o en favoritos.
    const id = (kind: string, key: string) => `${kind}|${key}`;
    const mine = new Set([...myTastes, ...myFavorites].map((t) => id(t.kind, t.key)));
    const myFavoriteId = new Map(myFavorites.map((f) => [id(f.kind, f.key), f.id]));
    const item = (t: { kind: string; name: string; artistName: string | null; key: string }) => ({
      kind: t.kind,
      name: t.name,
      artistName: t.artistName,
      common: mine.has(id(t.kind, t.key)),
      // Si ya está en mis favoritos, el corazón sale lleno
      favoriteId: myFavoriteId.get(id(t.kind, t.key)) ?? null,
    });

    const theirArtists = new Map([...theirTastes, ...theirFavorites].filter((t) => t.kind === 'ARTIST').map((t) => [t.key, t.name]));
    const commonArtists = [...theirArtists].filter(([key]) => mine.has(id('ARTIST', key))).map(([, name]) => name);

    return {
      user: { username: target.username, name: target.name, avatar: readAvatar(target.avatar), since: link.acceptedAt ?? link.createdAt },
      tastes: theirTastes.map(item),
      favorites: theirFavorites.map(item),
      commonArtists,
    };
  }
}
