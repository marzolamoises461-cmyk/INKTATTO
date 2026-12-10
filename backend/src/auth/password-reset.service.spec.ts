import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { DataSource, EntityManager, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { User } from '../user/entities/user.entity';
import { PasswordResetNotificationsService } from '../notifications/password-reset-notifications.service';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { PasswordResetService } from './password-reset.service';

jest.mock('bcrypt', () => ({
  compare: jest.fn().mockResolvedValue(true),
  hash: jest.fn().mockResolvedValue('new-password-hash'),
}));

describe('PasswordResetService', () => {
  const account = {
    id: 3,
    email: 'cliente@ejemplo.com',
    isActive: true,
    password: 'stored-password-hash',
  } as User;
  let users: { findOne: jest.Mock };
  let resetTokens: { upsert: jest.Mock; findOneBy: jest.Mock };
  let manager: { findOne: jest.Mock; update: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let notifications: { sendPasswordReset: jest.Mock };
  let service: PasswordResetService;

  beforeEach(() => {
    jest.clearAllMocks();
    users = { findOne: jest.fn().mockResolvedValue(account) };
    resetTokens = {
      upsert: jest.fn().mockResolvedValue(undefined),
      findOneBy: jest.fn(),
    };
    manager = {
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    dataSource = {
      transaction: jest.fn((callback: (transactionManager: EntityManager) => Promise<unknown>) =>
        callback(manager as unknown as EntityManager)),
    };
    notifications = { sendPasswordReset: jest.fn().mockResolvedValue(true) };
    service = new PasswordResetService(
      users as unknown as Repository<User>,
      resetTokens as unknown as Repository<PasswordResetToken>,
      dataSource as unknown as DataSource,
      notifications as unknown as PasswordResetNotificationsService,
    );
  });

  it('stores only a hash of the emailed token and returns a generic response', async () => {
    const result = await service.requestReset(' CLIENTE@EJEMPLO.COM ');
    const [storedToken] = resetTokens.upsert.mock.calls[0];
    const emailedToken = notifications.sendPasswordReset.mock.calls[0][1] as string;

    expect(result.message).toMatch(/Si el correo está asociado/);
    expect(users.findOne).toHaveBeenCalledWith({
      where: { email: 'cliente@ejemplo.com' },
      select: ['id', 'email', 'isActive'],
    });
    expect(emailedToken).toMatch(/^[a-f0-9]{64}$/);
    expect(storedToken.tokenHash).toBe(
      createHash('sha256').update(emailedToken).digest('hex'),
    );
    expect(storedToken.tokenHash).not.toBe(emailedToken);
    expect(storedToken.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(resetTokens.upsert).toHaveBeenCalledWith(storedToken, ['userId']);
  });

  it('returns the same response and does not issue a token for an unknown email', async () => {
    users.findOne.mockResolvedValue(null);

    const result = await service.requestReset('missing@ejemplo.com');

    expect(result.message).toMatch(/Si el correo está asociado/);
    expect(resetTokens.upsert).not.toHaveBeenCalled();
    expect(notifications.sendPasswordReset).not.toHaveBeenCalled();
  });

  it('resets the password and consumes the token atomically', async () => {
    const rawToken = 'a'.repeat(64);
    const token = {
      id: 11,
      userId: account.id,
      tokenHash: createHash('sha256').update(rawToken).digest('hex'),
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
    } as PasswordResetToken;
    resetTokens.findOneBy.mockResolvedValue(token);
    manager.findOne
      .mockResolvedValueOnce({ id: account.id, isActive: true })
      .mockResolvedValueOnce(token);

    await expect(service.resetPassword(rawToken, 'new-password'))
      .resolves.toEqual({ message: 'La contraseña fue restablecida correctamente.' });

    expect(bcrypt.hash).toHaveBeenCalledWith('new-password', 10);
    expect(manager.update).toHaveBeenNthCalledWith(
      1,
      User,
      { id: account.id, isActive: true },
      { password: 'new-password-hash' },
    );
    expect(manager.update).toHaveBeenNthCalledWith(
      2,
      PasswordResetToken,
      { userId: account.id, consumedAt: expect.anything() },
      { consumedAt: expect.any(Date) },
    );
  });

  it('rejects expired or already-consumed tokens', async () => {
    resetTokens.findOneBy.mockResolvedValue({
      expiresAt: new Date(Date.now() - 1),
      consumedAt: null,
    });

    await expect(service.resetPassword('a'.repeat(64), 'new-password'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('rejects a token after it has already been consumed', async () => {
    resetTokens.findOneBy.mockResolvedValue({
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: new Date(),
    });

    await expect(service.resetPassword('a'.repeat(64), 'new-password'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('requires the current password and invalidates outstanding reset tokens', async () => {
    manager.findOne.mockResolvedValue({
      id: account.id,
      isActive: true,
      password: account.password,
    });

    await expect(service.changePassword(account.id, 'current-password', 'new-password'))
      .resolves.toEqual({ message: 'La contraseña fue actualizada correctamente.' });

    expect(bcrypt.compare).toHaveBeenCalledWith('current-password', account.password);
    expect(manager.update).toHaveBeenNthCalledWith(
      1,
      User,
      { id: account.id },
      { password: 'new-password-hash' },
    );
    expect(manager.update).toHaveBeenNthCalledWith(
      2,
      PasswordResetToken,
      { userId: account.id, consumedAt: expect.anything() },
      { consumedAt: expect.any(Date) },
    );
  });

  it('rejects an incorrect current password', async () => {
    (bcrypt.compare as jest.Mock).mockResolvedValueOnce(false);
    manager.findOne.mockResolvedValue({
      id: account.id,
      isActive: true,
      password: account.password,
    });

    await expect(service.changePassword(account.id, 'wrong-password', 'new-password'))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(manager.update).not.toHaveBeenCalled();
  });
});
