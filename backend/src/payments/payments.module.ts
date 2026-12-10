import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Booking } from '../bookings/entities/booking.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { BookingDepositPayment } from './entities/booking-deposit-payment.entity';
import { BookingDepositPaymentController, WompiWebhookController } from './wompi-payment.controller';
import { WompiPaymentService } from './wompi-payment.service';

@Module({
  imports: [TypeOrmModule.forFeature([Booking, BookingDepositPayment]), NotificationsModule],
  controllers: [BookingDepositPaymentController, WompiWebhookController],
  providers: [WompiPaymentService],
  exports: [WompiPaymentService],
})
export class PaymentsModule {}
