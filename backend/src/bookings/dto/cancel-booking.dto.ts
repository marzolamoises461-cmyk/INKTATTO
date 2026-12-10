import { IsString, Matches, MaxLength } from 'class-validator';

export class CancelBookingDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  cancellationReason!: string;
}
