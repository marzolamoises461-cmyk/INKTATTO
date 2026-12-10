import { PartialType } from '@nestjs/mapped-types';
import { StaffScheduleDto } from './staff-schedule.dto';

export class UpdateStaffScheduleDto extends PartialType(StaffScheduleDto) {}
