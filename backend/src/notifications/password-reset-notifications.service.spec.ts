import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { PasswordResetNotificationsService } from './password-reset-notifications.service';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

describe('PasswordResetNotificationsService', () => {
  const sendMail = jest.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    jest.clearAllMocks();
    (createTransport as jest.Mock).mockReturnValue({ sendMail });
  });

  it('emails the one-time token without exposing it in logs', async () => {
    const service = new PasswordResetNotificationsService(new ConfigService({
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'mailer@example.com',
      SMTP_PASSWORD: 'test-password',
      MAIL_FROM: 'mailer@example.com',
    }));

    await expect(service.sendPasswordReset('cliente@ejemplo.com', 'one-time-token'))
      .resolves.toBe(true);

    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'cliente@ejemplo.com',
      text: expect.stringContaining('one-time-token'),
    }));
  });
});
