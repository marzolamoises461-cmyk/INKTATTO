import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';
import { Booking } from '../bookings/entities/booking.entity';

const STATUS_LABELS: Record<Booking['status'], string> = {
  pending: 'Pendiente',
  quoted: 'Cotizada',
  confirmed: 'Confirmada',
  completed: 'Realizada',
  cancelled: 'Cancelada',
  rejected: 'Rechazada',
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Injectable()
export class BookingNotificationsService {
  private readonly logger = new Logger(BookingNotificationsService.name);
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

  async notifyStatusChange(booking: Booking): Promise<void> {
    if (!this.transporter || !this.from || !this.studioEmail) {
      this.logger.warn(`Notificaciones por correo omitidas para la cita ${booking.id}: SMTP no está configurado.`);
      return;
    }

    const status = STATUS_LABELS[booking.status];
    const subject = `INKTATTO: cita #${booking.id} ${status.toLowerCase()}`;
    const quote = booking.quotedPrice ? `<p><strong>Precio cotizado:</strong> $${escapeHtml(booking.quotedPrice)}</p>` : '';
    const deposit = booking.depositAmount == null
      ? ''
      : `<p><strong>Depósito:</strong> $${escapeHtml(booking.depositAmount)}</p>`;
    const duration = booking.estimatedDurationMinutes
      ? `<p><strong>Duración estimada:</strong> ${booking.estimatedDurationMinutes} minutos</p>`
      : '';
    const adminNotes = booking.adminNotes
      ? `<p><strong>Notas internas:</strong> ${escapeHtml(booking.adminNotes)}</p>`
      : '';
    const statusReason = booking.status === 'rejected'
      ? booking.rejectionReason
      : booking.status === 'cancelled' ? booking.cancellationReason : null;
    const reason = statusReason ? `<p><strong>Motivo:</strong> ${escapeHtml(statusReason)}</p>` : '';
    const depositText = booking.depositAmount == null ? '' : ` Depósito: $${booking.depositAmount}.`;
    const reasonText = statusReason ? ` Motivo: ${statusReason}` : '';
    const commonDetails = [
      `<p><strong>Estado:</strong> ${status}</p>`,
      `<p><strong>Artista:</strong> ${escapeHtml(booking.artistRef.name)}</p>`,
      `<p><strong>Fecha y hora:</strong> ${escapeHtml(booking.date)} ${escapeHtml(booking.time.slice(0, 5))}</p>`,
      `<p><strong>Zona:</strong> ${escapeHtml(booking.bodyArea)}</p>`,
      `<p><strong>Tamaño:</strong> ${escapeHtml(booking.size)}</p>`,
      quote,
      deposit,
      duration,
      reason,
    ].join('');
    const customerHtml = `<h2>Actualización de tu cita</h2>${commonDetails}`;
    const studioHtml = [
      '<h2>Actualización de cita</h2>',
      `<p><strong>Cliente:</strong> ${escapeHtml(booking.user.fullName)} (${escapeHtml(booking.user.email)})</p>`,
      commonDetails,
      `<p><strong>Idea:</strong> ${escapeHtml(booking.idea)}</p>`,
      adminNotes,
    ].join('');

    await Promise.all([
      this.deliver(booking.id, 'cliente', {
        from: this.from,
        to: booking.user.email,
        subject,
        text: `Tu cita #${booking.id} está ${status.toLowerCase()}. Artista: ${booking.artistRef.name}. Fecha: ${booking.date} ${booking.time.slice(0, 5)}.${booking.quotedPrice ? ` Precio cotizado: $${booking.quotedPrice}.` : ''}${booking.estimatedDurationMinutes ? ` Duración estimada: ${booking.estimatedDurationMinutes} minutos.` : ''}${depositText}${reasonText}`,
        html: customerHtml,
      }),
      this.deliver(booking.id, 'estudio', {
        from: this.from,
        to: this.studioEmail,
        subject,
        text: `La cita #${booking.id} de ${booking.user.fullName} (${booking.user.email}) está ${status.toLowerCase()}. Artista: ${booking.artistRef.name}. Fecha: ${booking.date} ${booking.time.slice(0, 5)}. Zona: ${booking.bodyArea}. Tamaño: ${booking.size}. Idea: ${booking.idea}.${booking.quotedPrice ? ` Precio cotizado: $${booking.quotedPrice}.` : ''}${booking.estimatedDurationMinutes ? ` Duración estimada: ${booking.estimatedDurationMinutes} minutos.` : ''}${depositText}${reasonText}${booking.adminNotes ? ` Notas internas: ${booking.adminNotes}` : ''}`,
        html: studioHtml,
      }),
    ]);
  }

  async sendBookingReminder(booking: Booking): Promise<boolean> {
    if (!this.transporter || !this.from || !this.studioEmail) {
      this.logger.warn(`Recordatorio por correo omitido para la cita ${booking.id}: SMTP no está configurado.`);
      return false;
    }

    const time = booking.time.slice(0, 5);
    return this.deliver(booking.id, 'cliente', {
      from: this.from,
      to: booking.user.email,
      subject: `INKTATTO: recordatorio de tu cita #${booking.id}`,
      text: `Te recordamos tu cita con ${booking.artistRef.name} el ${booking.date} a las ${time}.`,
      html: [
        '<h2>Recordatorio de tu cita</h2>',
        `<p>Te esperamos el <strong>${escapeHtml(booking.date)}</strong> a las <strong>${escapeHtml(time)}</strong>.</p>`,
        `<p><strong>Artista:</strong> ${escapeHtml(booking.artistRef.name)}</p>`,
        `<p><strong>Zona:</strong> ${escapeHtml(booking.bodyArea)}</p>`,
      ].join(''),
    });
  }

  private async deliver(
    bookingId: number,
    recipient: 'cliente' | 'estudio',
    message: { from: string; to: string; subject: string; text: string; html: string },
  ): Promise<boolean> {
    try {
      await this.transporter!.sendMail(message);
      return true;
    } catch (error) {
      const details = error instanceof Error ? error.stack : String(error);
      this.logger.error(`No se pudo enviar el correo de la cita ${bookingId} al ${recipient}.`, details);
      return false;
    }
  }
}
