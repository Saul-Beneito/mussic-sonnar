import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import type { CookieOptions, Request } from 'express';
import { AuthService, type PublicUser } from './auth.service.js';

export const SESSION_COOKIE = 'ms_session';
export const SESSION_DAYS = 30;

export function sessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  };
}

// Lee una cookie de la cabecera sin depender de cookie-parser.
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

type RequestWithUser = Request & { user?: PublicUser; sessionToken?: string };

// Protege las rutas que necesitan sesión iniciada y deja el usuario en la petición.
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const token = readCookie(req, SESSION_COOKIE);
    const user = token ? await this.auth.userForSession(token) : null;
    if (!user) throw new UnauthorizedException('Inicia sesión para continuar');
    req.user = user;
    req.sessionToken = token;
    return true;
  }
}

export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext) => {
  return context.switchToHttp().getRequest<RequestWithUser>().user!;
});
