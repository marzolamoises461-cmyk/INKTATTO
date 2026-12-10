import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { getStudyDateTime } from '../common/study-date';
import { Booking } from '../bookings/entities/booking.entity';
import { BookingNotificationsService } from './booking-notifications.service';

const REMINDER_LEASE_MINUTES = 15;
const HOURS_IN_MILLISECONDS = 60 * 60 * 1000;

@Injectable()
export class BookingReminderService {
  private readonly logger = new Logger(BookingReminderService.name);

  constructor(
    @InjectRepository(Booking)
    private readonly bookings: Repository<Booking>,
    private readonly notifications: BookingNotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async sendDueReminders(): Promise<void> {
    await this.processDueReminders(new Date());
  }

  async processDueReminders(now: Date): Promise<void> {
    const current = getStudyDateTime(now);
    const cutoff = getStudyDateTime(new Date(now.getTime() + 24 * HOURS_IN_MILLISECONDS));
    const expiredLease = new Date(now.getTime() - REMINDER_LEASE_MINUTES * 60 * 1000);
    const dueBookings = await this.bookings
      .createQueryBuilder('booking')
      .select('booking.id', 'id')
      .where('booking.status = :status', { status: 'confirmed' })
      .andWhere('booking.reminder_sent_at IS NULL')
      .andWhere('(booking.reminder_claimed_at IS NULL OR booking.reminder_claimed_at < :expiredLease)', {
        expiredLease,
      })
      .andWhere(
        '(booking.booking_date > :currentDate OR (booking.booking_date = :currentDate AND booking.preferred_time > :currentTime))',
        { currentDate: current.date, currentTime: current.time },
      )
      .andWhere(
        '(booking.booking_date < :cutoffDate OR (booking.booking_date = :cutoffDate AND booking.preferred_time <= :cutoffTime))',
        { cutoffDate: cutoff.date, cutoffTime: cutoff.time },
      )
      .orderBy('booking.booking_date', 'ASC')
      .addOrderBy('booking.preferred_time', 'ASC')
      .getRawMany<{ id: number }>();

    for (const { id } of dueBookings) {
      await this.processBookingReminder(id, now, expiredLease);
    }
  }

  private async processBookingReminder(
    bookingId: number,
    now: Date,
    expiredLease: Date,
  ): Promise<void> {
    const claim = await this.bookings
      .createQueryBuilder()
      .update(Booking)
      .set({ reminderClaimedAt: now })
      .where('id = :bookingId', { bookingId })
      .andWhere('status = :status', { status: 'confirmed' })
      .andWhere('reminder_sent_at IS NULL')
      .andWhere('(reminder_claimed_at IS NULL OR reminder_claimed_at < :expiredLease)', {
        expiredLease,
      })
      .execute();
    if (!claim.affected) return;

    try {
      const booking = await this.bookings.findOne({
        where: { id: bookingId, status: 'confirmed', reminderSentAt: IsNull() },
        relations: { user: true, artistRef: true },
      });
      if (!booking) {
        await this.releaseClaim(bookingId, now);
        return;
      }

      const sent = await this.notifications.sendBookingReminder(booking);
      if (!sent) {
        await this.releaseClaim(bookingId, now);
        return;
      }

      await this.bookings.update(
        { id: bookingId, status: 'confirmed', reminderSentAt: IsNull(), reminderClaimedAt: now },
        { reminderSentAt: now, reminderClaimedAt: null },
      );
    } catch (error) {
      await this.releaseClaim(bookingId, now);
      const details = error instanceof Error ? error.stack : String(error);
      this.logger.error(`No se pudo procesar el recordatorio de la cita ${bookingId}.`, details);
    }
  }

  private async releaseClaim(bookingId: number, claimedAt: Date): Promise<void> {
    await this.bookings.update(
      { id: bookingId, reminderClaimedAt: claimedAt, reminderSentAt: IsNull() },
      { reminderClaimedAt: null },
    );
  }
}
