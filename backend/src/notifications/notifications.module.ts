import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Booking } from '../bookings/entities/booking.entity';
import { BookingNotificationsService } from './booking-notifications.service';
import { BookingReminderService } from './booking-reminder.service';
import { PasswordResetNotificationsService } from './password-reset-notifications.service';
import { ContactNotificationsService } from './contact-notifications.service';

@Module({
  imports: [TypeOrmModule.forFeature([Booking])],
  providers: [
    BookingNotificationsService,
    BookingReminderService,
    PasswordResetNotificationsService,
    ContactNotificationsService,
  ],
  exports: [
    BookingNotificationsService,
    PasswordResetNotificationsService,
    ContactNotificationsService,
  ],
})
export class NotificationsModule {}
