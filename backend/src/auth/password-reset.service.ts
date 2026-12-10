import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import { DataSource, IsNull, Repository } from 'typeorm';
import { User } from '../user/entities/user.entity';
import { PasswordResetNotificationsService } from '../notifications/password-reset-notifications.service';
import { PasswordResetToken } from './entities/password-reset-token.entity';

const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
const PASSWORD_HASH_ROUNDS = 10;
const RECOVERY_MESSAGE = 'Si el correo está asociado a una cuenta activa, recibirás instrucciones para restablecer la contraseña.';

@Injectable()
export class PasswordResetService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(PasswordResetToken)
    private readonly resetTokens: Repository<PasswordResetToken>,
    private readonly dataSource: DataSource,
    private readonly notifications: PasswordResetNotificationsService,
  ) {}

  async requestReset(email: string): Promise<{ message: string }> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.users.findOne({
      where: { email: normalizedEmail },
      select: ['id', 'email', 'isActive'],
    });

    if (user?.isActive) {
      const token = randomBytes(32).toString('hex');
      await this.resetTokens.upsert(
        {
          userId: user.id,
          tokenHash: this.hashToken(token),
          expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
          consumedAt: null,
        },
        ['userId'],
      );
      await this.notifications.sendPasswordReset(user.email, token);
    }

    return { message: RECOVERY_MESSAGE };
  }

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    const tokenHash = this.hashToken(token);
    const candidate = await this.resetTokens.findOneBy({ tokenHash });
    if (!this.isUsable(candidate, new Date())) {
      throw new BadRequestException('El token de recuperación es inválido o expiró.');
    }

    await this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, {
        where: { id: candidate.userId },
        select: ['id', 'isActive'],
        lock: { mode: 'pessimistic_write' },
      });
      const lockedToken = await manager.findOne(PasswordResetToken, {
        where: { id: candidate.id, tokenHash },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user?.isActive || !this.isUsable(lockedToken, new Date())) {
        throw new BadRequestException('El token de recuperación es inválido o expiró.');
      }

      const passwordHash = await bcrypt.hash(newPassword, PASSWORD_HASH_ROUNDS);
      const passwordUpdate = await manager.update(
        User,
        { id: user.id, isActive: true },
        { password: passwordHash },
      );
      if (!passwordUpdate.affected) {
        throw new BadRequestException('El token de recuperación es inválido o expiró.');
      }
      const tokenUpdate = await manager.update(
        PasswordResetToken,
        { userId: user.id, consumedAt: IsNull() },
        { consumedAt: new Date() },
      );
      if (!tokenUpdate.affected) {
        throw new BadRequestException('El token de recuperación es inválido o expiró.');
      }
    });

    return { message: 'La contraseña fue restablecida correctamente.' };
  }

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    if (currentPassword === newPassword) {
      throw new BadRequestException('La nueva contraseña debe ser distinta a la actual.');
    }

    await this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, {
        where: { id: userId },
        select: ['id', 'password', 'isActive'],
        lock: { mode: 'pessimistic_write' },
      });
      if (!user?.isActive || !(await bcrypt.compare(currentPassword, user.password))) {
        throw new UnauthorizedException('La contraseña actual es incorrecta.');
      }

      const passwordHash = await bcrypt.hash(newPassword, PASSWORD_HASH_ROUNDS);
      const passwordUpdate = await manager.update(
        User,
        { id: userId },
        { password: passwordHash },
      );
      if (!passwordUpdate.affected) {
        throw new UnauthorizedException('La contraseña actual es incorrecta.');
      }
      await manager.update(
        PasswordResetToken,
        { userId, consumedAt: IsNull() },
        { consumedAt: new Date() },
      );
    });

    return { message: 'La contraseña fue actualizada correctamente.' };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private isUsable(token: PasswordResetToken | null, now: Date): token is PasswordResetToken {
    return Boolean(token && !token.consumedAt && token.expiresAt.getTime() > now.getTime());
  }
}
