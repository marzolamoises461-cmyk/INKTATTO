import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';
import { ContactMessage } from '../contact/entities/contact-message.entity';

@Injectable()
export class ContactNotificationsService {
  private readonly logger = new Logger(ContactNotificationsService.name);
  private readonly transporter?: Transporter;
  private readonly from?: string;
  private readonly studioEmail?: string;

  constructor(config: ConfigService) {
    const host = config.get<string>('SMTP_HOST');
    const from = config.get<string>('MAIL_FROM');
    const studioEmail = config.get<string>('MAIL_STUDIO_EMAIL');
    if (host && from && studioEmail) {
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
      this.studioEmail = studioEmail;
    }
  }

  async notifyStudy(message: ContactMessage): Promise<boolean> {
    if (!this.transporter || !this.from || !this.studioEmail) {
      this.logger.warn(`Notificación del mensaje de contacto ${message.id} omitida: SMTP no está configurado.`);
      return false;
    }

    try {
      await this.transporter.sendMail({
        from: this.from,
        to: this.studioEmail,
        replyTo: message.email,
        subject: 'Nuevo mensaje desde el formulario de contacto',
        text: [
          `Nombre: ${message.name}`,
          `Correo: ${message.email}`,
          '',
          message.message,
        ].join('\n'),
      });
      return true;
    } catch (error) {
      const details = error instanceof Error ? error.stack : String(error);
      this.logger.error(
        `No se pudo notificar al estudio sobre el mensaje de contacto ${message.id}.`,
        details,
      );
      return false;
    }
  }
}
