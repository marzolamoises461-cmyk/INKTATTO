import { QueryRunner } from 'typeorm';
import { CreateBookingDepositPayments1794630000000 } from './migrations/1794630000000-CreateBookingDepositPayments';

describe('CreateBookingDepositPayments1794630000000', () => {
  it('creates an auditable payment table linked to bookings', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new CreateBookingDepositPayments1794630000000().up({ query } as unknown as QueryRunner);

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain('CREATE TABLE booking_deposit_payments');
    expect(query.mock.calls[0][0]).toContain('UNIQUE KEY UQ_booking_deposit_payment_reference (reference)');
    expect(query.mock.calls[0][0]).toContain('REFERENCES bookings(id) ON DELETE CASCADE');
  });

  it('drops the table when rolled back', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new CreateBookingDepositPayments1794630000000().down({ query } as unknown as QueryRunner);

    expect(query).toHaveBeenCalledWith('DROP TABLE booking_deposit_payments');
  });
});
