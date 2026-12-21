import { ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DUMMY_HASH, hashPassword, newToken, sha256, verifyPassword } from './crypto.js';

export interface PublicUser {
  id: string;
  email: string | null;
  name: string | null;
  // Nombre público para los amigos (null hasta que lo elige)
  username: string | null;
  isGuest: boolean;
  // Foto de perfil tal como está guardada (se lee con readAvatar)
  avatar: Prisma.JsonValue | null;
  createdAt: Date;
}

const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const RESET_MS = 60 * 60 * 1000;
// Los invitados sin sesión válida desde hace más de esto se borran
const GUEST_CLEANUP_MS = 45 * 24 * 60 * 60 * 1000;

const publicFields = { id: true, email: true, name: true, username: true, isGuest: true, avatar: true, createdAt: true } as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  // Cuenta de invitado: se crea sola al entrar en la web, sin email ni contraseña.
  async createGuest(): Promise<{ user: PublicUser; token: string }> {
    await this.cleanupGuests();
    const user = await this.prisma.user.create({ data: { isGuest: true }, select: publicFields });
    return { user, token: await this.createSession(user.id) };
  }

  // Registro. Si quien se registra es un invitado, su cuenta se convierte en normal y conserva
  // sus gustos, favoritos y preferencias (y la misma sesión).
  async register(
    email: string,
    password: string,
    name: string | undefined,
    current: PublicUser | null,
  ): Promise<{ user: PublicUser; token: string | null }> {
    const exists = await this.prisma.user.findUnique({ where: { email } });
    if (exists) throw new ConflictException('Ya existe una cuenta con ese email');
    const data = { email, name: name || null, passwordHash: await hashPassword(password), isGuest: false };
    if (current?.isGuest) {
      const user = await this.prisma.user.update({ where: { id: current.id }, data, select: publicFields });
      return { user, token: null };
    }
    const user = await this.prisma.user.create({ data, select: publicFields });
    return { user, token: await this.createSession(user.id) };
  }

  // Inicio de sesión. Si venía de invitado, lo que guardó como invitado se pasa a su cuenta.
  async login(email: string, password: string, current: PublicUser | null): Promise<{ user: PublicUser; token: string }> {
    const found = await this.prisma.user.findUnique({ where: { email } });
    const ok = await verifyPassword(password, found?.passwordHash ?? DUMMY_HASH);
    if (!found || !ok) throw new UnauthorizedException('Email o contraseña incorrectos');
    if (current?.isGuest && current.id !== found.id) await this.mergeGuest(current.id, found.id);
    const user = { id: found.id, email: found.email, name: found.name, username: found.username, isGuest: false, avatar: found.avatar, createdAt: found.createdAt };
    return { user, token: await this.createSession(found.id) };
  }

  async logout(token: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  }

  // Devuelve el usuario de una sesión válida. Si le quedan menos de 15 días, la alarga.
  async userForSession(token: string): Promise<PublicUser | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: { select: publicFields } },
    });
    if (!session) return null;
    const now = Date.now();
    if (session.expiresAt.getTime() <= now) {
      await this.prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      return null;
    }
    if (session.expiresAt.getTime() - now < SESSION_MS / 2) {
      await this.prisma.session.update({ where: { id: session.id }, data: { expiresAt: new Date(now + SESSION_MS) } });
    }
    return session.user;
  }

  async updateProfile(userId: string, name: string | null): Promise<PublicUser> {
    return this.prisma.user.update({ where: { id: userId }, data: { name }, select: publicFields });
  }

  async changePassword(userId: string, current: string, next: string, keepToken: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.passwordHash) throw new ForbiddenException('Crea una cuenta para poner contraseña');
    if (!(await verifyPassword(current, user.passwordHash))) {
      throw new UnauthorizedException('La contraseña actual no es correcta');
    }
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next) } }),
      // Cierra las demás sesiones abiertas
      this.prisma.session.deleteMany({ where: { userId, NOT: { tokenHash: sha256(keepToken) } } }),
    ]);
  }

  async deleteAccount(userId: string, password: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
      throw new UnauthorizedException('La contraseña no es correcta');
    }
    // Sesiones, gustos y favoritos se borran en cascada
    await this.prisma.user.delete({ where: { id: userId } });
  }

  // Siempre responde igual, exista o no el email, para no revelar quién tiene cuenta.
  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user?.email) return;
    const token = newToken();
    await this.prisma.passwordReset.create({
      data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_MS) },
    });
    const frontend = this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
    await this.mail.sendPasswordReset(user.email, `${frontend}/restablecer?token=${token}`);
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const reset = await this.prisma.passwordReset.findUnique({ where: { tokenHash: sha256(token) } });
    if (!reset || reset.usedAt || reset.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('El enlace no es válido o ha caducado. Pide uno nuevo.');
    }
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: reset.userId }, data: { passwordHash: await hashPassword(password) } }),
      this.prisma.passwordReset.update({ where: { id: reset.id }, data: { usedAt: new Date() } }),
      // Por seguridad se cierran todas las sesiones abiertas
      this.prisma.session.deleteMany({ where: { userId: reset.userId } }),
    ]);
  }

  // Pasa gustos, favoritos, no me gusta y preferencias del invitado a la cuenta y borra al invitado.
  private async mergeGuest(guestId: string, userId: string): Promise<void> {
    const [guest, target, tastes, favorites, dislikes, shown] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: guestId } }),
      this.prisma.user.findUniqueOrThrow({ where: { id: userId } }),
      this.prisma.taste.findMany({ where: { userId: guestId } }),
      this.prisma.favorite.findMany({ where: { userId: guestId } }),
      this.prisma.dislike.findMany({ where: { userId: guestId } }),
      this.prisma.shownRecommendation.findMany({ where: { userId: guestId } }),
    ]);
    if (!guest?.isGuest) return;
    await this.prisma.$transaction([
      this.prisma.taste.createMany({
        data: tastes.map(({ kind, name, artistName, key, source, createdAt }) => ({ userId, kind, name, artistName, key, source, createdAt })),
        skipDuplicates: true,
      }),
      this.prisma.favorite.createMany({
        data: favorites.map(({ kind, name, artistName, key }) => ({ userId, kind, name, artistName, key })),
        skipDuplicates: true,
      }),
      this.prisma.dislike.createMany({
        data: dislikes.map(({ kind, name, artistName, key }) => ({ userId, kind, name, artistName, key })),
        skipDuplicates: true,
      }),
      this.prisma.shownRecommendation.createMany({
        data: shown.map((s) => ({ ...s, userId })),
        skipDuplicates: true,
      }),
      // Escuchas guardadas al importar: si las dos tienen la misma, el número mayor
      this.prisma.$executeRaw`
        INSERT INTO "listens" ("user_id", "source", "key", "name", "artist_name", "plays", "updated_at")
        SELECT ${userId}::uuid, "source", "key", "name", "artist_name", "plays", "updated_at" FROM "listens" WHERE "user_id" = ${guestId}::uuid
        ON CONFLICT ("user_id", "source", "key") DO UPDATE SET "plays" = GREATEST("listens"."plays", EXCLUDED."plays")`,
      // Las playlists pasan enteras a la cuenta
      this.prisma.playlist.updateMany({ where: { userId: guestId }, data: { userId } }),
      ...(guest.languages.length > 0 && target.languages.length === 0
        ? [this.prisma.user.update({ where: { id: userId }, data: { languages: guest.languages } })]
        : []),
      ...(guest.preferences && !target.preferences
        ? [this.prisma.user.update({ where: { id: userId }, data: { preferences: guest.preferences } })]
        : []),
      this.prisma.user.delete({ where: { id: guestId } }),
    ]);
  }

  private async cleanupGuests(): Promise<void> {
    const before = new Date(Date.now() - GUEST_CLEANUP_MS);
    await this.prisma.user
      .deleteMany({ where: { isGuest: true, createdAt: { lt: before }, sessions: { none: { expiresAt: { gt: new Date() } } } } })
      .catch(() => undefined);
  }

  private async createSession(userId: string): Promise<string> {
    const token = newToken();
    await this.prisma.session.create({
      data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + SESSION_MS) },
    });
    return token;
  }
}
