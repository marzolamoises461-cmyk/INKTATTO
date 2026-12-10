import { QueryRunner } from 'typeorm';
import { AddBookingDepositNotesAndReasons1794580000000 } from './migrations/1794580000000-AddBookingDepositNotesAndReasons';

describe('AddBookingDepositNotesAndReasons1794580000000', () => {
  it('renames internal notes and adds deposit and reason fields', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new AddBookingDepositNotesAndReasons1794580000000().up({ query } as unknown as QueryRunner);

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain('CHANGE COLUMN studio_notes admin_notes TEXT NULL');
    expect(query.mock.calls[0][0]).toContain('ADD COLUMN deposit_amount DECIMAL(10,2) NULL');
    expect(query.mock.calls[0][0]).toContain('ADD COLUMN rejection_reason VARCHAR(1000) NULL');
    expect(query.mock.calls[0][0]).toContain('ADD COLUMN cancellation_reason VARCHAR(1000) NULL');
  });

  it('removes new fields and restores the notes column on rollback', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new AddBookingDepositNotesAndReasons1794580000000().down({ query } as unknown as QueryRunner);

    expect(query.mock.calls[0][0]).toContain('DROP COLUMN deposit_amount');
    expect(query.mock.calls[0][0]).toContain('CHANGE COLUMN admin_notes studio_notes TEXT NULL');
  });
});
