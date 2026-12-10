import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StaffMember } from './entities/staff-member.entity';
import { StaffMemberDto } from './dto/staff-member.dto';
import { UpdateStaffMemberDto } from './dto/update-staff-member.dto';
import { StaffSchedule } from './entities/staff-schedule.entity';
import { StaffTimeOff } from './entities/staff-time-off.entity';
import { StaffScheduleDto } from './dto/staff-schedule.dto';
import { UpdateStaffScheduleDto } from './dto/update-staff-schedule.dto';
import { StaffTimeOffDto } from './dto/staff-time-off.dto';
import { UpdateStaffTimeOffDto } from './dto/update-staff-time-off.dto';

@Injectable()
export class StaffService {
  constructor(
    @InjectRepository(StaffMember) private readonly repo: Repository<StaffMember>,
    @InjectRepository(StaffSchedule) private readonly schedules: Repository<StaffSchedule>,
    @InjectRepository(StaffTimeOff) private readonly timeOff: Repository<StaffTimeOff>,
  ) {}

  findPublic() { return this.repo.find({ where: { isActive: true }, order: { name: 'ASC' } }); }
  findAll() { return this.repo.find({ order: { createdAt: 'DESC' } }); }
  create(dto: StaffMemberDto) { return this.repo.save(this.repo.create(dto)); }

  async update(id: number, dto: UpdateStaffMemberDto) {
    const item = await this.repo.findOneBy({ id });
    if (!item) throw new NotFoundException('Trabajador no encontrado');
    this.repo.merge(item, dto);
    return this.repo.save(item);
  }

  async remove(id: number) { return this.update(id, { isActive: false }); }

  async findSchedules(staffId: number): Promise<StaffSchedule[]> {
    await this.requireStaffMember(staffId);
    return this.schedules.find({
      where: { staffMember: { id: staffId } },
      order: { dayOfWeek: 'ASC', startTime: 'ASC' },
    });
  }

  async createSchedule(staffId: number, dto: StaffScheduleDto): Promise<StaffSchedule> {
    const staffMember = await this.requireStaffMember(staffId);
    this.validateSchedule(dto.dayOfWeek, dto.startTime, dto.endTime);
    await this.ensureScheduleDoesNotOverlap(staffId, dto.dayOfWeek, dto.startTime, dto.endTime);
    return this.schedules.save(this.schedules.create({ ...dto, staffMember }));
  }

  async updateSchedule(staffId: number, scheduleId: number, dto: UpdateStaffScheduleDto): Promise<StaffSchedule> {
    const item = await this.schedules.findOne({
      where: { id: scheduleId, staffMember: { id: staffId } },
      relations: { staffMember: true },
    });
    if (!item) throw new NotFoundException('Horario no encontrado');

    const dayOfWeek = dto.dayOfWeek ?? item.dayOfWeek;
    const startTime = dto.startTime ?? item.startTime;
    const endTime = dto.endTime ?? item.endTime;
    this.validateSchedule(dayOfWeek, startTime, endTime);
    await this.ensureScheduleDoesNotOverlap(staffId, dayOfWeek, startTime, endTime, item.id);
    Object.assign(item, dto);
    return this.schedules.save(item);
  }

  async removeSchedule(staffId: number, scheduleId: number): Promise<StaffSchedule> {
    const item = await this.schedules.findOne({
      where: { id: scheduleId, staffMember: { id: staffId } },
      relations: { staffMember: true },
    });
    if (!item) throw new NotFoundException('Horario no encontrado');
    return this.schedules.remove(item);
  }

  async findTimeOff(staffId: number): Promise<StaffTimeOff[]> {
    await this.requireStaffMember(staffId);
    return this.timeOff.find({
      where: { staffMember: { id: staffId } },
      order: { startDate: 'ASC', startTime: 'ASC' },
    });
  }

  async createTimeOff(staffId: number, dto: StaffTimeOffDto): Promise<StaffTimeOff> {
    const staffMember = await this.requireStaffMember(staffId);
    this.validateTimeOff(dto);
    return this.timeOff.save(this.timeOff.create({
      ...dto,
      startTime: dto.startTime ?? null,
      endTime: dto.endTime ?? null,
      reason: dto.reason ?? null,
      staffMember,
    }));
  }

  async updateTimeOff(staffId: number, timeOffId: number, dto: UpdateStaffTimeOffDto): Promise<StaffTimeOff> {
    const item = await this.timeOff.findOne({
      where: { id: timeOffId, staffMember: { id: staffId } },
      relations: { staffMember: true },
    });
    if (!item) throw new NotFoundException('Bloqueo no encontrado');

    const next = {
      startDate: dto.startDate ?? item.startDate,
      endDate: dto.endDate ?? item.endDate,
      startTime: dto.startTime === undefined ? item.startTime : dto.startTime ?? null,
      endTime: dto.endTime === undefined ? item.endTime : dto.endTime ?? null,
      type: dto.type ?? item.type,
    };
    this.validateTimeOff(next);
    Object.assign(item, dto);
    if (dto.startTime !== undefined) item.startTime = dto.startTime ?? null;
    if (dto.endTime !== undefined) item.endTime = dto.endTime ?? null;
    if (dto.reason !== undefined) item.reason = dto.reason ?? null;
    return this.timeOff.save(item);
  }

  async removeTimeOff(staffId: number, timeOffId: number): Promise<StaffTimeOff> {
    const item = await this.timeOff.findOne({
      where: { id: timeOffId, staffMember: { id: staffId } },
      relations: { staffMember: true },
    });
    if (!item) throw new NotFoundException('Bloqueo no encontrado');
    return this.timeOff.remove(item);
  }

  private async requireStaffMember(id: number): Promise<StaffMember> {
    const staffMember = await this.repo.findOneBy({ id });
    if (!staffMember) throw new NotFoundException('Trabajador no encontrado');
    return staffMember;
  }

  private validateSchedule(dayOfWeek: number, startTime: string, endTime: string): void {
    if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
      throw new BadRequestException('El día de la semana debe estar entre 0 (domingo) y 6 (sábado)');
    }
    if (this.minutes(startTime) >= this.minutes(endTime)) {
      throw new BadRequestException('La hora de inicio debe ser anterior a la hora de fin');
    }
  }

  private async ensureScheduleDoesNotOverlap(
    staffId: number,
    dayOfWeek: number,
    startTime: string,
    endTime: string,
    excludedScheduleId?: number,
  ): Promise<void> {
    const schedules = await this.schedules.find({ where: { staffMember: { id: staffId }, dayOfWeek } });
    const start = this.minutes(startTime);
    const end = this.minutes(endTime);
    const overlaps = schedules.some((schedule) =>
      schedule.id !== excludedScheduleId
      && start < this.minutes(schedule.endTime)
      && end > this.minutes(schedule.startTime));
    if (overlaps) throw new BadRequestException('El horario se superpone con otro horario de este día');
  }

  private validateTimeOff(value: {
    startDate: string;
    endDate: string;
    startTime?: string | null;
    endTime?: string | null;
    type: 'block' | 'vacation';
  }): void {
    if (!this.isValidDate(value.startDate) || !this.isValidDate(value.endDate) || value.startDate > value.endDate) {
      throw new BadRequestException('El rango de fechas del bloqueo no es válido');
    }
    const hasStartTime = Boolean(value.startTime);
    const hasEndTime = Boolean(value.endTime);
    if (hasStartTime !== hasEndTime) {
      throw new BadRequestException('Debes indicar la hora de inicio y fin del bloqueo, o dejar ambas vacías');
    }
    if (hasStartTime && value.startDate !== value.endDate) {
      throw new BadRequestException('Los bloqueos con horario deben corresponder a un solo día');
    }
    if (hasStartTime && value.type === 'vacation') {
      throw new BadRequestException('Las vacaciones deben bloquear días completos');
    }
    if (hasStartTime && this.minutes(value.startTime!) >= this.minutes(value.endTime!)) {
      throw new BadRequestException('La hora de inicio debe ser anterior a la hora de fin');
    }
  }

  private isValidDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }

  private minutes(time: string): number {
    const [hours, minutes] = time.slice(0, 5).split(':').map(Number);
    return hours * 60 + minutes;
  }
}