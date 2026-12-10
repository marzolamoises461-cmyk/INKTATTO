import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHash, randomUUID, timingSafeEqual } from 'crypto';
import { DataSource } from 'typeorm';
import { Booking } from '../bookings/entities/booking.entity';
import { BookingNotificationsService } from '../notifications/booking-notifications.service';
import {
  BookingDepositPayment,
  DepositPaymentStatus,
} from './entities/booking-deposit-payment.entity';

interface WompiTransaction {
  id: string;
  reference: string;
  amount_in_cents: number;
  currency: string;
  status: DepositPaymentStatus;
}

interface WompiEvent {
  event: string;
  data: { transaction: WompiTransaction };
  environment: string;
  signature: { properties: string[]; checksum: string };
  timestamp: number;
}

@Injectable()
export class WompiPaymentService {
  private readonly logger = new Logger(WompiPaymentService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly notifications: BookingNotificationsService,
  ) {}

  async createCheckout(
    bookingId: number,
    userId: number,
  ): Promise<{ checkoutUrl: string; reference: string; amountInCents: number }> {
    const config = this.getWompiConfig();
    return this.dataSource.transaction(async (manager) => {
      const bookings = manager.getRepository(Booking);
      const booking = await bookings.findOne({
        where: { id: bookingId, user: { id: userId } },
        relations: { user: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!booking) throw new NotFoundException('La solicitud no existe');
      if (booking.status !== 'quoted') {
        throw new BadRequestException('Solo puedes pagar solicitudes cotizadas');
      }
      if (booking.depositAmount === null || Number(booking.depositAmount) <= 0) {
        throw new BadRequestException('Esta cotización no tiene un anticipo pendiente');
      }

      const amountInCents = Math.round(Number(booking.depositAmount) * 100);
      const payments = manager.getRepository(BookingDepositPayment);
      const approved = await payments.findOne({
        where: { bookingId, status: 'APPROVED' },
      });
      if (approved) throw new BadRequestException('El anticipo de esta cita ya fue pagado');

      let payment = await payments.findOne({
        where: { bookingId, status: 'PENDING' },
      });
      if (payment && Number(payment.amountInCents) !== amountInCents) {
        throw new BadRequestException('El anticipo cambió; contacta al estudio para actualizar el pago');
      }
      if (!payment) {
        payment = payments.create({
          bookingId,
          reference: `booking-${bookingId}-${randomUUID().replace(/-/g, '')}`,
          amountInCents: String(amountInCents),
          status: 'PENDING',
          transactionId: null,
          paidAt: null,
        });
        payment = await payments.save(payment);
      }

      const signature = createHash('sha256')
        .update(`${payment.reference}${amountInCents}COP${config.integritySecret}`)
        .digest('hex');
      const checkout = new URLSearchParams({
        'public-key': config.publicKey,
        currency: 'COP',
        'amount-in-cents': String(amountInCents),
        reference: payment.reference,
        'signature:integrity': signature,
        'customer-data:email': booking.user.email,
        'customer-data:full-name': booking.user.fullName,
      });
      const redirectUrl = this.config.get<string>('WOMPI_REDIRECT_URL')
        ?? `${this.config.getOrThrow<string>('CORS_ORIGIN').split(',')[0]}/profile?payment=returned`;
      checkout.set('redirect-url', redirectUrl);
      return {
        checkoutUrl: `https://checkout.wompi.co/p/?${checkout.toString()}`,
        reference: payment.reference,
        amountInCents,
      };
    });
  }

  async handleEvent(event: WompiEvent): Promise<{ received: true }> {
    if (!this.isValidEventSignature(event)) {
      throw new UnauthorizedException('Firma de evento Wompi inválida');
    }
    if (event.event !== 'transaction.updated') return { received: true };

    const transaction = event.data?.transaction;
    if (!transaction?.reference || !transaction.id || !transaction.status) {
      throw new BadRequestException('El evento de Wompi no contiene una transacción válida');
    }
    const config = this.getWompiConfig();
    const expectedEnvironment = config.publicKey.startsWith('pub_test_') ? 'test' : 'prod';
    if (event.environment !== expectedEnvironment) {
      throw new UnauthorizedException('El evento pertenece a otro ambiente de Wompi');
    }

    const notification = await this.dataSource.transaction(async (manager) => {
      const payments = manager.getRepository(BookingDepositPayment);
      const paymentSnapshot = await payments.findOne({
        where: { reference: transaction.reference },
      });
      if (!paymentSnapshot) {
        this.logger.warn(`Evento Wompi recibido para referencia desconocida: ${transaction.reference}`);
        return null;
      }
      const bookings = manager.getRepository(Booking);
      const booking = await bookings.findOne({
        where: { id: paymentSnapshot.bookingId },
        relations: { user: true, artistRef: true },
        lock: { mode: 'pessimistic_write' },
      });
      const payment = await payments.findOne({
        where: { id: paymentSnapshot.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!payment) return null;
      if (transaction.currency !== 'COP' || transaction.amount_in_cents !== Number(payment.amountInCents)) {
        this.logger.error(`Monto o moneda no coinciden para el pago ${payment.reference}`);
        return null;
      }
      if (!['APPROVED', 'DECLINED', 'ERROR', 'VOIDED', 'PENDING'].includes(transaction.status)) {
        return null;
      }
      if (payment.status === 'APPROVED' && transaction.status !== 'APPROVED') return null;
      if (payment.status !== 'PENDING' && transaction.status === 'PENDING') return null;

      payment.status = transaction.status;
      payment.transactionId = transaction.id;
      if (transaction.status === 'APPROVED') payment.paidAt = payment.paidAt ?? new Date();
      await payments.save(payment);
      if (transaction.status !== 'APPROVED') return null;

      if (!booking || booking.status !== 'quoted') return null;
      if (booking.depositAmount === null
        || Math.round(Number(booking.depositAmount) * 100) !== Number(payment.amountInCents)) {
        this.logger.error(`El anticipo aprobado ya no coincide con la cotización de la cita ${payment.bookingId}`);
        return null;
      }
      const otherApproved = await payments.findOne({
        where: { bookingId: payment.bookingId, status: 'APPROVED' },
      });
      if (otherApproved && otherApproved.id !== payment.id) {
        this.logger.error(`Se detectó más de un anticipo aprobado para la cita ${payment.bookingId}`);
        return null;
      }
      booking.status = 'confirmed';
      booking.updatedById = null;
      await bookings.save(booking);
      return booking;
    });

    if (notification) await this.notifications.notifyStatusChange(notification);
    return { received: true };
  }

  private getWompiConfig(): { publicKey: string; integritySecret: string; eventsSecret: string } {
    const publicKey = this.config.get<string>('WOMPI_PUBLIC_KEY');
    const integritySecret = this.config.get<string>('WOMPI_INTEGRITY_SECRET');
    const eventsSecret = this.config.get<string>('WOMPI_EVENTS_SECRET');
    if (!publicKey || !integritySecret || !eventsSecret) {
      throw new ServiceUnavailableException('Los pagos Wompi no están configurados');
    }
    return { publicKey, integritySecret, eventsSecret };
  }

  private isValidEventSignature(event: WompiEvent): boolean {
    const { eventsSecret } = this.getWompiConfig();
    if (!event || typeof event !== 'object'
      || !event.signature
      || !event.data
      || typeof event.data !== 'object'
      || !Array.isArray(event.signature.properties)
      || !event.signature.properties.every((property) => typeof property === 'string')
      || typeof event.signature.checksum !== 'string'
      || !Number.isInteger(event.timestamp)) return false;
    const values = event.signature.properties.map((property) => {
      const parts = property.split('.');
      if (!parts.length || parts.some((part) => !/^[a-zA-Z0-9_]+$/.test(part))) return null;
      let value: unknown = event.data;
      for (const part of parts) {
        if (typeof value !== 'object' || value === null || !(part in value)) return null;
        value = (value as Record<string, unknown>)[part];
      }
      return value === null || value === undefined ? null : String(value);
    });
    if (values.some((value) => value === null)) return false;
    const expected = createHash('sha256')
      .update(`${values.join('')}${event.timestamp}${eventsSecret}`)
      .digest('hex');
    const actualBuffer = Buffer.from(event.signature.checksum.toLowerCase(), 'hex');
    const expectedBuffer = Buffer.from(expected, 'hex');
    return actualBuffer.length === expectedBuffer.length
      && timingSafeEqual(actualBuffer, expectedBuffer);
  }
}
