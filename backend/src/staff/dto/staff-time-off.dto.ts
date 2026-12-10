import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class StaffTimeOffDto {
  @Matches(DATE_PATTERN, { message: 'La fecha debe tener formato YYYY-MM-DD' })
  startDate!: string;

  @Matches(DATE_PATTERN, { message: 'La fecha debe tener formato YYYY-MM-DD' })
  endDate!: string;

  @IsOptional()
  @Matches(TIME_PATTERN, { message: 'La hora debe tener formato HH:mm' })
  startTime?: string | null;

  @IsOptional()
  @Matches(TIME_PATTERN, { message: 'La hora debe tener formato HH:mm' })
  endTime?: string | null;

  @IsIn(['block', 'vacation'])
  type!: 'block' | 'vacation';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string | null;
}
