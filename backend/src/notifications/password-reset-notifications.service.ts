import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';

@Injectable()
export class PasswordResetNotificationsService {
  private readonly logger = new Logger(PasswordResetNotificationsService.name);
  private readonly transporter?: Transporter;
  private readonly from?: string;

  constructor(config: ConfigService) {
    const host = config.get<string>('SMTP_HOST');
    const from = config.get<string>('MAIL_FROM');
    if (host && from) {
      this.transporter = createTransport({
        host,
        port: Number(config.get<string>('SMTP_PORT')),
        secure: config.get<string>('SMTP_SECURE') === 'true',
        auth: {
          user: config.getOrThrow<string>('SMTP_USER'),
          pass: config.getOrThrow<string>('SMTP_PASSWORD'),
        },
      });
      this.from = from;
    }
  }

  async sendPasswordReset(email: string, token: string): Promise<boolean> {
    if (!this.transporter || !this.from) {
      this.logger.warn('Correo de recuperación omitido: SMTP no está configurado.');
      return false;
    }

    try {
      await this.transporter.sendMail({
        from: this.from,
        to: email,
        subject: 'INKTATTO: recuperación de contraseña',
        text: [
          'Recibimos una solicitud para restablecer tu contraseña.',
          `Tu token de recuperación es: ${token}`,
          'El token vence en 60 minutos y solo se puede usar una vez.',
          'Si no solicitaste este cambio, puedes ignorar este mensaje.',
        ].join('\n\n'),
      });
      return true;
    } catch (error) {
      const details = error instanceof Error ? error.stack : String(error);
      this.logger.error('No se pudo enviar el correo de recuperación de contraseña.', details);
      return false;
    }
  }
}
