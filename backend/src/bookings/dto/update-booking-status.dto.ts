import { IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { Type } from 'class-transformer';
import { BookingStatus } from '../entities/booking.entity';

export class UpdateBookingStatusDto {
  @IsIn(['pending', 'quoted', 'confirmed', 'completed', 'cancelled', 'rejected'])
  status!: BookingStatus;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(99999999.99)
  quotedPrice?: number;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  depositAmount?: number;

  @ValidateIf((_dto, value) => value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  estimatedDurationMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  adminNotes?: string | null;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  rejectionReason?: string;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  cancellationReason?: string;
}
