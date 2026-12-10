import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Booking } from './entities/booking.entity';
import { StaffMember } from '../staff/entities/staff-member.entity';
import { StaffSchedule } from '../staff/entities/staff-schedule.entity';
import { StaffTimeOff } from '../staff/entities/staff-time-off.entity';
import { BookingImage } from './entities/booking-image.entity';
import { BookingAvailabilityController, BookingsController, StaffAvailabilityController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { BookingImagesStorageService } from './booking-images-storage.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { PaymentsModule } from '../payments/payments.module';

@Module({
  imports: [TypeOrmModule.forFeature([Booking, BookingImage, StaffMember, StaffSchedule, StaffTimeOff]), NotificationsModule, PaymentsModule],
  controllers: [BookingsController, BookingAvailabilityController, StaffAvailabilityController],
  providers: [BookingsService, BookingImagesStorageService, JwtAuthGuard, RolesGuard],
})
export class BookingsModule {}
