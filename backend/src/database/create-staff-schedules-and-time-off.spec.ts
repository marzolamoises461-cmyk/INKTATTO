import { QueryRunner } from 'typeorm';
import { CreateStaffSchedulesAndTimeOff1794540000000 } from './migrations/1794540000000-CreateStaffSchedulesAndTimeOff';

describe('CreateStaffSchedulesAndTimeOff1794540000000', () => {
  it('creates both staff tables with cascading foreign keys and range constraints', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new CreateStaffSchedulesAndTimeOff1794540000000().up({ query } as unknown as QueryRunner);

    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toContain('CREATE TABLE staff_schedules');
    expect(query.mock.calls[0][0]).toContain('REFERENCES staff_members(id) ON DELETE CASCADE');
    expect(query.mock.calls[1][0]).toContain('CREATE TABLE staff_time_off');
    expect(query.mock.calls[1][0]).toContain("ENUM('block', 'vacation')");
    expect(query.mock.calls[1][0]).toContain('start_date <= end_date');
  });

  it('drops time off before schedules when rolling back', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new CreateStaffSchedulesAndTimeOff1794540000000().down({ query } as unknown as QueryRunner);

    expect(query.mock.calls.map(([statement]) => statement)).toEqual([
      'DROP TABLE staff_time_off',
      'DROP TABLE staff_schedules',
    ]);
  });
});
