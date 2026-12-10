import { QueryRunner } from 'typeorm';
import { AddBookingAuditFields1794570000000 } from './migrations/1794570000000-AddBookingAuditFields';

describe('AddBookingAuditFields1794570000000', () => {
  it('adds timestamps and the last-updater foreign key, and backfills existing cancellations', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new AddBookingAuditFields1794570000000().up({ query } as unknown as QueryRunner);

    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toContain('ADD COLUMN updated_at DATETIME(6)');
    expect(query.mock.calls[0][0]).toContain('ADD COLUMN cancelled_at DATETIME(6) NULL');
    expect(query.mock.calls[0][0]).toContain('REFERENCES users(id) ON DELETE SET NULL');
    expect(query.mock.calls[1][0]).toContain("SET cancelled_at = updated_at WHERE status = 'cancelled'");
  });

  it('drops the audit foreign key and fields when rolled back', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new AddBookingAuditFields1794570000000().down({ query } as unknown as QueryRunner);

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain('DROP FOREIGN KEY FK_bookings_updated_by');
    expect(query.mock.calls[0][0]).toContain('DROP COLUMN updated_at');
  });
});
