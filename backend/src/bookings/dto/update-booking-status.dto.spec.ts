import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateBookingStatusDto } from './update-booking-status.dto';

describe('UpdateBookingStatusDto estimated duration', () => {
  it('accepts the rejected terminal status', () => {
    const dto = plainToInstance(UpdateBookingStatusDto, { status: 'rejected' });

    expect(validateSync(dto)).toHaveLength(0);
  });

  it('rejects unknown booking statuses', () => {
    const dto = plainToInstance(UpdateBookingStatusDto, { status: 'refunded' });

    expect(validateSync(dto).some((error) => error.property === 'status')).toBe(true);
  });

  it('accepts a zero or positive deposit with at most two decimals', () => {
    const dto = plainToInstance(UpdateBookingStatusDto, {
      status: 'quoted',
      depositAmount: 0,
    });

    expect(validateSync(dto)).toHaveLength(0);
  });

  it.each([-0.01, 12.345, 100000000])('rejects invalid deposit amount %s', (depositAmount) => {
    const dto = plainToInstance(UpdateBookingStatusDto, {
      status: 'quoted',
      depositAmount,
    });

    expect(validateSync(dto).some((error) => error.property === 'depositAmount')).toBe(true);
  });

  it('rejects null as a deposit amount', () => {
    const dto = plainToInstance(UpdateBookingStatusDto, {
      status: 'quoted',
      depositAmount: null,
    });

    expect(validateSync(dto).some((error) => error.property === 'depositAmount')).toBe(true);
  });

  it('accepts a positive integer number of minutes, including multipart-style numeric strings', () => {
    const dto = plainToInstance(UpdateBookingStatusDto, {
      status: 'quoted',
      estimatedDurationMinutes: '90',
    });

    expect(validateSync(dto)).toHaveLength(0);
    expect(dto.estimatedDurationMinutes).toBe(90);
  });

  it.each([0, -1, 1.5, null])('rejects invalid duration %s', (duration) => {
    const dto = plainToInstance(UpdateBookingStatusDto, {
      status: 'quoted',
      estimatedDurationMinutes: duration,
    });

    expect(validateSync(dto).some((error) => error.property === 'estimatedDurationMinutes')).toBe(true);
  });
});
