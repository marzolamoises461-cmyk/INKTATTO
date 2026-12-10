import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { StaffService } from './staff.service';
import { StaffMemberDto } from './dto/staff-member.dto';
import { UpdateStaffMemberDto } from './dto/update-staff-member.dto';
import { StaffScheduleDto } from './dto/staff-schedule.dto';
import { UpdateStaffScheduleDto } from './dto/update-staff-schedule.dto';
import { StaffTimeOffDto } from './dto/staff-time-off.dto';
import { UpdateStaffTimeOffDto } from './dto/update-staff-time-off.dto';
import { ApiTags } from '@nestjs/swagger';

@Controller('staff')
@ApiTags('staff')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get() findPublic() { return this.staff.findPublic(); }
  @Get('admin') @UseGuards(JwtAuthGuard, RolesGuard) @Roles('admin') findAll() { return this.staff.findAll(); }
  @Post() @UseGuards(JwtAuthGuard, RolesGuard) @Roles('admin') create(@Body() dto: StaffMemberDto) { return this.staff.create(dto); }
  @Patch(':id') @UseGuards(JwtAuthGuard, RolesGuard) @Roles('admin') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateStaffMemberDto) { return this.staff.update(id, dto); }
  @Delete(':id') @UseGuards(JwtAuthGuard, RolesGuard) @Roles('admin') remove(@Param('id', ParseIntPipe) id: number) { return this.staff.remove(id); }

  @Get(':id/schedules')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  findSchedules(@Param('id', ParseIntPipe) id: number) {
    return this.staff.findSchedules(id);
  }

  @Post(':id/schedules')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  createSchedule(@Param('id', ParseIntPipe) id: number, @Body() dto: StaffScheduleDto) {
    return this.staff.createSchedule(id, dto);
  }

  @Patch(':id/schedules/:scheduleId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  updateSchedule(
    @Param('id', ParseIntPipe) id: number,
    @Param('scheduleId', ParseIntPipe) scheduleId: number,
    @Body() dto: UpdateStaffScheduleDto,
  ) {
    return this.staff.updateSchedule(id, scheduleId, dto);
  }

  @Delete(':id/schedules/:scheduleId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  removeSchedule(
    @Param('id', ParseIntPipe) id: number,
    @Param('scheduleId', ParseIntPipe) scheduleId: number,
  ) {
    return this.staff.removeSchedule(id, scheduleId);
  }

  @Get(':id/time-off')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  findTimeOff(@Param('id', ParseIntPipe) id: number) {
    return this.staff.findTimeOff(id);
  }

  @Post(':id/time-off')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  createTimeOff(@Param('id', ParseIntPipe) id: number, @Body() dto: StaffTimeOffDto) {
    return this.staff.createTimeOff(id, dto);
  }

  @Patch(':id/time-off/:timeOffId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  updateTimeOff(
    @Param('id', ParseIntPipe) id: number,
    @Param('timeOffId', ParseIntPipe) timeOffId: number,
    @Body() dto: UpdateStaffTimeOffDto,
  ) {
    return this.staff.updateTimeOff(id, timeOffId, dto);
  }

  @Delete(':id/time-off/:timeOffId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  removeTimeOff(
    @Param('id', ParseIntPipe) id: number,
    @Param('timeOffId', ParseIntPipe) timeOffId: number,
  ) {
    return this.staff.removeTimeOff(id, timeOffId);
  }
}