import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AuthService, type PublicUser } from './auth.service.js';
import { CurrentUser, SESSION_COOKIE, SessionGuard, readCookie, sessionCookieOptions } from './session.js';

const email = z.string().trim().toLowerCase().email('Escribe un email válido').max(254);
const newPassword = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres')
  .max(200, 'La contraseña es demasiado larga');
const name = z.string().trim().max(60, 'El nombre es demasiado largo');

const RegisterSchema = z.object({ name: name.optional(), email, password: newPassword });
const LoginSchema = z.object({ email, password: z.string().min(1).max(200) });
const ForgotSchema = z.object({ email });
const ResetSchema = z.object({ token: z.string().min(10).max(200), password: newPassword });
const ProfileSchema = z.object({ name });
const PasswordSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword });
const DeleteSchema = z.object({ password: z.string().min(1).max(200) });

// Límite estricto para las rutas que se podrían usar para adivinar contraseñas o enviar emails
const strict = { default: { limit: 10, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // Crea una cuenta de invitado (o devuelve la sesión que ya hay)
  @Post('guest')
  @HttpCode(200)
  // Las peticiones llegan desde el proxy de Next (misma IP para todos): límite algo más alto
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async guest(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const current = await this.currentUser(req);
    if (current) return { user: current };
    const { user, token } = await this.auth.createGuest();
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
    return { user };
  }

  @Post('register')
  @Throttle(strict)
  async register(
    @Body({ schema: RegisterSchema }) body: z.infer<typeof RegisterSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, token } = await this.auth.register(body.email, body.password, body.name, await this.currentUser(req));
    if (token) res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
    return { user };
  }

  @Post('login')
  @HttpCode(200)
  @Throttle(strict)
  async login(
    @Body({ schema: LoginSchema }) body: z.infer<typeof LoginSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const previous = readCookie(req, SESSION_COOKIE);
    const { user, token } = await this.auth.login(body.email, body.password, await this.currentUser(req));
    // La sesión anterior (de invitado o de otra cuenta) se cierra
    if (previous) await this.auth.logout(previous);
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
    return { user };
  }

  private async currentUser(req: Request): Promise<PublicUser | null> {
    const token = readCookie(req, SESSION_COOKIE);
    return token ? this.auth.userForSession(token) : null;
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) await this.auth.logout(token);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  @Get('me')
  @UseGuards(SessionGuard)
  me(@CurrentUser() user: PublicUser) {
    return { user };
  }

  @Patch('me')
  @UseGuards(SessionGuard)
  async updateMe(@CurrentUser() user: PublicUser, @Body({ schema: ProfileSchema }) body: z.infer<typeof ProfileSchema>) {
    return { user: await this.auth.updateProfile(user.id, body.name || null) };
  }

  @Post('password')
  @HttpCode(204)
  @Throttle(strict)
  @UseGuards(SessionGuard)
  async changePassword(
    @CurrentUser() user: PublicUser,
    @Req() req: Request,
    @Body({ schema: PasswordSchema }) body: z.infer<typeof PasswordSchema>,
  ) {
    await this.auth.changePassword(user.id, body.currentPassword, body.newPassword, readCookie(req, SESSION_COOKIE)!);
  }

  @Delete('me')
  @HttpCode(204)
  @Throttle(strict)
  @UseGuards(SessionGuard)
  async deleteMe(
    @CurrentUser() user: PublicUser,
    @Body({ schema: DeleteSchema }) body: z.infer<typeof DeleteSchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.deleteAccount(user.id, body.password);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  @Post('forgot')
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async forgot(@Body({ schema: ForgotSchema }) body: z.infer<typeof ForgotSchema>) {
    await this.auth.requestPasswordReset(body.email);
  }

  @Post('reset')
  @HttpCode(204)
  @Throttle(strict)
  async reset(@Body({ schema: ResetSchema }) body: z.infer<typeof ResetSchema>, @Res({ passthrough: true }) res: Response) {
    await this.auth.resetPassword(body.token, body.password);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }
}
