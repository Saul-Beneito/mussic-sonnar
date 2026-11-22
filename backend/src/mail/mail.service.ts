import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';

// Envía los emails de la web. Si no hay SMTP configurado (SMTP_USER y SMTP_PASSWORD en .env),
// en vez de enviarlos los escribe en la consola del backend, para poder probar en local.
@Injectable()
export class MailService {
  private readonly logger = new Logger('Email');
  private readonly transport: Transporter | null;
  private readonly from: string;

  constructor(config: ConfigService) {
    const user = config.get<string>('SMTP_USER');
    const pass = config.get<string>('SMTP_PASSWORD');
    this.from = config.get<string>('SMTP_FROM') ?? (user ? `Mussic Sonnar <${user}>` : 'Mussic Sonnar');
    this.transport =
      user && pass
        ? nodemailer.createTransport({
            host: config.get<string>('SMTP_HOST') ?? 'smtp.gmail.com',
            port: Number(config.get<string>('SMTP_PORT') ?? 465),
            secure: Number(config.get<string>('SMTP_PORT') ?? 465) === 465,
            auth: { user, pass },
          })
        : null;
  }

  get configured(): boolean {
    return this.transport !== null;
  }

  async sendPasswordReset(to: string, link: string): Promise<void> {
    const subject = 'Restablece tu contraseña de Mussic Sonnar';
    const text = [
      'Hola,',
      '',
      'Has pedido restablecer la contraseña de tu cuenta de Mussic Sonnar. Abre este enlace para elegir una nueva (caduca en 1 hora):',
      '',
      link,
      '',
      'Si no lo has pedido tú, ignora este email: tu contraseña no cambia.',
    ].join('\n');

    if (!this.transport) {
      this.logger.warn(`SMTP sin configurar. Enlace para restablecer la contraseña de ${to}:\n${link}`);
      return;
    }
    try {
      await this.transport.sendMail({ from: this.from, to, subject, text });
    } catch (err) {
      // No se revela el fallo al usuario (la respuesta es siempre la misma), pero queda en el registro
      this.logger.error(`No se pudo enviar el email a ${to}: ${(err as Error).message}`);
    }
  }
}
