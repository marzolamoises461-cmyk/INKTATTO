import { createHash } from 'crypto';
import { Booking } from '../bookings/entities/booking.entity';
import { WompiPaymentService } from './wompi-payment.service';

describe('WompiPaymentService', () => {
  type MockManager = { getRepository: (entity: unknown) => unknown };
  const configValues: Record<string, string> = {
    WOMPI_PUBLIC_KEY: 'pub_test_sample',
    WOMPI_INTEGRITY_SECRET: 'integrity-secret',
    WOMPI_EVENTS_SECRET: 'events-secret',
    CORS_ORIGIN: 'https://inktatto.example',
  };
  const config = {
    get: (key: string) => configValues[key],
    getOrThrow: (key: string) => {
      const value = configValues[key];
      if (!value) throw new Error(`Missing config ${key}`);
      return value;
    },
  };
  const notifications = { notifyStatusChange: jest.fn().mockResolvedValue(undefined) };

  it('creates a checkout with a server-generated integrity signature and fixed deposit', async () => {
    const booking = {
      id: 8,
      status: 'quoted',
      depositAmount: '125.50',
      user: { id: 5, email: 'client@example.com', fullName: 'Client Name' },
    };
    const paymentRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ ...value, id: 3 })),
    };
    const manager = {
      getRepository: (entity: unknown) => entity === Booking
        ? { findOne: jest.fn().mockResolvedValue(booking) }
        : paymentRepository,
    };
    const dataSource = {
      transaction: (callback: (transactionManager: MockManager) => Promise<unknown>) => callback(manager),
    };
    const service = new WompiPaymentService(dataSource as never, config as never, notifications as never);

    const result = await service.createCheckout(8, 5);
    const checkout = new URL(result.checkoutUrl);
    const expectedSignature = createHash('sha256')
      .update(`${result.reference}12550COPintegrity-secret`)
      .digest('hex');

    expect(checkout.origin).toBe('https://checkout.wompi.co');
    expect(checkout.searchParams.get('amount-in-cents')).toBe('12550');
    expect(checkout.searchParams.get('signature:integrity')).toBe(expectedSignature);
    expect(result.amountInCents).toBe(12550);
  });

  it('confirms the booking only after an authentic approved Wompi event', async () => {
    const payment = {
      id: 3,
      bookingId: 8,
      reference: 'booking-8-ref',
      amountInCents: '10000',
      status: 'PENDING',
      paidAt: null,
    };
    const booking = {
      id: 8,
      status: 'quoted',
      depositAmount: '100.00',
      user: { id: 5, email: 'client@example.com', fullName: 'Client Name' },
      artistRef: { id: 2, name: 'Artist' },
    };
    const paymentRepository = {
      findOne: jest.fn()
        .mockResolvedValueOnce(payment)
        .mockResolvedValueOnce(payment)
        .mockResolvedValueOnce(payment),
      save: jest.fn(async (value) => value),
    };
    const bookingRepository = {
      findOne: jest.fn().mockResolvedValue(booking),
      save: jest.fn(async (value) => value),
    };
    const manager = {
      getRepository: (entity: unknown) => entity === Booking ? bookingRepository : paymentRepository,
    };
    const dataSource = {
      transaction: async (callback: (transactionManager: MockManager) => Promise<unknown>) => callback(manager),
    };
    const service = new WompiPaymentService(dataSource as never, config as never, notifications as never);
    const event = {
      event: 'transaction.updated',
      data: { transaction: {
        id: 'transaction-123',
        reference: payment.reference,
        amount_in_cents: 10000,
        currency: 'COP',
        status: 'APPROVED' as const,
      } },
      environment: 'test',
      signature: { properties: ['transaction.id', 'transaction.status'], checksum: '' },
      timestamp: 1700000000,
    };
    event.signature.checksum = createHash('sha256')
      .update(`transaction-123APPROVED${event.timestamp}events-secret`)
      .digest('hex');

    await expect(service.handleEvent(event)).resolves.toEqual({ received: true });

    expect(bookingRepository.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'confirmed' }));
    expect(notifications.notifyStatusChange).toHaveBeenCalledWith(booking);
  });

  it('rejects events with an invalid checksum', async () => {
    const service = new WompiPaymentService({} as never, config as never, notifications as never);
    await expect(service.handleEvent({
      event: 'transaction.updated',
      data: { transaction: {
        id: 'transaction-123',
        reference: 'booking-8-ref',
        amount_in_cents: 10000,
        currency: 'COP',
        status: 'APPROVED',
      } },
      environment: 'test',
      signature: { properties: ['transaction.id'], checksum: '00' },
      timestamp: 1700000000,
    })).rejects.toThrow('Firma de evento Wompi inválida');
  });
});
