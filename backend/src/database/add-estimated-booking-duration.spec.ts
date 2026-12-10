import { QueryRunner } from 'typeorm';
import { AddEstimatedBookingDuration1794550000000 } from './migrations/1794550000000-AddEstimatedBookingDuration';

describe('AddEstimatedBookingDuration1794550000000', () => {
  it('adds a nullable positive-minute field for existing bookings', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new AddEstimatedBookingDuration1794550000000().up({ query } as unknown as QueryRunner);

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain('ADD COLUMN estimated_duration_minutes INT NULL');
    expect(query.mock.calls[0][0]).toContain('estimated_duration_minutes IS NULL OR estimated_duration_minutes > 0');
  });

  it('removes the constraint and field when rolled back', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new AddEstimatedBookingDuration1794550000000().down({ query } as unknown as QueryRunner);

    expect(query.mock.calls[0][0]).toContain('DROP CHECK CHK_bookings_estimated_duration');
    expect(query.mock.calls[0][0]).toContain('DROP COLUMN estimated_duration_minutes');
  });
});
