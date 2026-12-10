import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { ContactMessage } from '../contact/entities/contact-message.entity';
import { ContactNotificationsService } from './contact-notifications.service';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

describe('ContactNotificationsService', () => {
  const sendMail = jest.fn().mockResolvedValue(undefined);
  const message = {
    id: 21,
    name: 'Cliente',
    email: 'cliente@ejemplo.com',
    message: 'Quiero consultar por un diseño.',
  } as ContactMessage;

  beforeEach(() => {
    jest.clearAllMocks();
    (createTransport as jest.Mock).mockReturnValue({ sendMail });
  });

  it('notifies the studio and sets the sender as reply-to', async () => {
    const service = new ContactNotificationsService(new ConfigService({
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'mailer@example.com',
      SMTP_PASSWORD: 'test-password',
      MAIL_FROM: 'mailer@example.com',
      MAIL_STUDIO_EMAIL: 'estudio@example.com',
    }));

    await expect(service.notifyStudy(message)).resolves.toBe(true);

    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'estudio@example.com',
      replyTo: message.email,
      text: expect.stringContaining(message.message),
    }));
  });
});
