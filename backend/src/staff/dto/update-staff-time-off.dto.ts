import { PartialType } from '@nestjs/mapped-types';
import { StaffTimeOffDto } from './staff-time-off.dto';

export class UpdateStaffTimeOffDto extends PartialType(StaffTimeOffDto) {}
