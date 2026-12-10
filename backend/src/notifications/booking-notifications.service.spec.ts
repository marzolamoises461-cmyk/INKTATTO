import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { Booking } from '../bookings/entities/booking.entity';
import { BookingNotificationsService } from './booking-notifications.service';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

describe('BookingNotificationsService', () => {
  const sendMail = jest.fn().mockResolvedValue(undefined);
  const booking = {
    id: 8,
    status: 'quoted',
    quotedPrice: '250.50',
    depositAmount: '100.00',
    estimatedDurationMinutes: 120,
    adminNotes: 'Confirmar tamaño del diseño.',
    rejectionReason: null,
    cancellationReason: null,
    artistRef: { name: 'Artista' },
    date: '2027-01-15',
    time: '10:00:00',
    bodyArea: 'Brazo',
    size: 'Mediano',
    idea: 'Diseño floral',
    user: { fullName: 'Cliente', email: 'cliente@ejemplo.com' },
  } as Booking;

  beforeEach(() => {
    sendMail.mockClear();
    (createTransport as jest.Mock).mockReturnValue({ sendMail });
  });

  it('sends separate status emails, includes the deposit, and keeps admin notes internal', async () => {
    const config = new ConfigService({
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'mailer@example.com',
      SMTP_PASSWORD: 'test-password',
      MAIL_FROM: 'mailer@example.com',
      MAIL_STUDIO_EMAIL: 'estudio@example.com',
    });
    const service = new BookingNotificationsService(config);

    await service.notifyStatusChange(booking);

    expect(sendMail).toHaveBeenCalledTimes(2);
    const customerMessage = sendMail.mock.calls.find(([message]) => message.to === booking.user.email)?.[0];
    const studioMessage = sendMail.mock.calls.find(([message]) => message.to === 'estudio@example.com')?.[0];
    expect(customerMessage.html).toContain('$250.50');
    expect(customerMessage.html).toContain('$100.00');
    expect(customerMessage.html).toContain('120 minutos');
    expect(customerMessage.html).not.toContain('Confirmar tamaño del diseño.');
    expect(studioMessage.html).toContain('Confirmar tamaño del diseño.');
  });

  it('includes the rejection reason in customer and studio notifications', async () => {
    const config = new ConfigService({
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'mailer@example.com',
      SMTP_PASSWORD: 'test-password',
      MAIL_FROM: 'mailer@example.com',
      MAIL_STUDIO_EMAIL: 'estudio@example.com',
    });
    const service = new BookingNotificationsService(config);

    await service.notifyStatusChange({
      ...booking,
      status: 'rejected',
      rejectionReason: 'No se ajusta al proyecto.',
    });

    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: booking.user.email,
      html: expect.stringContaining('No se ajusta al proyecto.'),
    }));
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'estudio@example.com',
      html: expect.stringContaining('No se ajusta al proyecto.'),
    }));
  });

  it('uses the rejected status label in notification emails', async () => {
    const config = new ConfigService({
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'mailer@example.com',
      SMTP_PASSWORD: 'test-password',
      MAIL_FROM: 'mailer@example.com',
      MAIL_STUDIO_EMAIL: 'estudio@example.com',
    });
    const service = new BookingNotificationsService(config);

    await service.notifyStatusChange({ ...booking, status: 'rejected' });

    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      subject: 'INKTATTO: cita #8 rechazada',
    }));
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      html: expect.stringContaining('Rechazada'),
    }));
  });

  it('sends a reminder with the appointment time to the customer', async () => {
    const config = new ConfigService({
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'mailer@example.com',
      SMTP_PASSWORD: 'test-password',
      MAIL_FROM: 'mailer@example.com',
      MAIL_STUDIO_EMAIL: 'estudio@example.com',
    });
    const service = new BookingNotificationsService(config);

    await expect(service.sendBookingReminder(booking)).resolves.toBe(true);

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: booking.user.email,
      subject: 'INKTATTO: recordatorio de tu cita #8',
      text: expect.stringContaining('2027-01-15 a las 10:00'),
    }));
  });

  it('reports a failed reminder delivery so it can be retried', async () => {
    sendMail.mockRejectedValueOnce(new Error('SMTP no disponible'));
    const loggedError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const service = new BookingNotificationsService(new ConfigService({
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'mailer@example.com',
      SMTP_PASSWORD: 'test-password',
      MAIL_FROM: 'mailer@example.com',
      MAIL_STUDIO_EMAIL: 'estudio@example.com',
    }));

    await expect(service.sendBookingReminder(booking)).resolves.toBe(false);
    expect(loggedError).toHaveBeenCalledWith(
      expect.stringContaining('No se pudo enviar el correo'),
      expect.any(String),
    );
    loggedError.mockRestore();
  });

  it('logs a warning when SMTP is not configured', async () => {
    const service = new BookingNotificationsService(new ConfigService({}));
    const warning = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    await service.notifyStatusChange(booking);

    expect(sendMail).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('SMTP no está configurado'));
    warning.mockRestore();
  });
});
