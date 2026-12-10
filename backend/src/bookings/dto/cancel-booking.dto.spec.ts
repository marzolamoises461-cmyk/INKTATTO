import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CancelBookingDto } from './cancel-booking.dto';

describe('CancelBookingDto', () => {
  it('requires a non-blank cancellation reason', () => {
    const empty = plainToInstance(CancelBookingDto, { cancellationReason: '   ' });
    const valid = plainToInstance(CancelBookingDto, { cancellationReason: 'Ya no puedo asistir.' });

    expect(validateSync(empty).some((error) => error.property === 'cancellationReason')).toBe(true);
    expect(validateSync(valid)).toHaveLength(0);
  });
});
