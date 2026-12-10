import { QueryRunner } from 'typeorm';
import { AddRejectedBookingStatus1794560000000 } from './migrations/1794560000000-AddRejectedBookingStatus';

describe('AddRejectedBookingStatus1794560000000', () => {
  it('adds rejected to the booking status enum', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new AddRejectedBookingStatus1794560000000().up({ query } as unknown as QueryRunner);

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain("'cancelled', 'rejected'");
  });

  it('maps rejected bookings to cancelled before rollback', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new AddRejectedBookingStatus1794560000000().down({ query } as unknown as QueryRunner);

    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toContain("SET status = 'cancelled' WHERE status = 'rejected'");
    expect(query.mock.calls[1][0]).toContain("ENUM('pending', 'quoted', 'confirmed', 'completed', 'cancelled')");
  });
});
