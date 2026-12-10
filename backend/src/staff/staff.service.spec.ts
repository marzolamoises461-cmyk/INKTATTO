import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { StaffMember } from './entities/staff-member.entity';
import { StaffSchedule } from './entities/staff-schedule.entity';
import { StaffTimeOff } from './entities/staff-time-off.entity';
import { StaffService } from './staff.service';

describe('StaffService schedules and time off', () => {
  const member = { id: 3, name: 'Artista de prueba', isActive: true } as StaffMember;
  const staffRepository = {
    findOneBy: jest.fn().mockResolvedValue(member),
  };
  const scheduleRepository = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    create: jest.fn((value: Partial<StaffSchedule>) => value),
    save: jest.fn(async (value: StaffSchedule) => value),
    remove: jest.fn(),
  };
  const timeOffRepository = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    create: jest.fn((value: Partial<StaffTimeOff>) => value),
    save: jest.fn(async (value: StaffTimeOff) => value),
    remove: jest.fn(),
  };
  let service: StaffService;

  beforeEach(() => {
    staffRepository.findOneBy.mockReset().mockResolvedValue(member);
    scheduleRepository.find.mockReset().mockResolvedValue([]);
    scheduleRepository.findOne.mockReset();
    scheduleRepository.create.mockClear();
    scheduleRepository.save.mockClear();
    timeOffRepository.find.mockReset().mockResolvedValue([]);
    timeOffRepository.findOne.mockReset();
    timeOffRepository.create.mockClear();
    timeOffRepository.save.mockClear();
    service = new StaffService(
      staffRepository as unknown as Repository<StaffMember>,
      scheduleRepository as unknown as Repository<StaffSchedule>,
      timeOffRepository as unknown as Repository<StaffTimeOff>,
    );
  });

  it('creates non-overlapping weekly schedule ranges', async () => {
    scheduleRepository.find.mockResolvedValue([
      { id: 4, startTime: '09:00:00', endTime: '12:00:00' },
    ]);

    await expect(service.createSchedule(3, {
      dayOfWeek: 1,
      startTime: '11:00',
      endTime: '13:00',
    })).rejects.toBeInstanceOf(BadRequestException);

    expect(scheduleRepository.save).not.toHaveBeenCalled();
  });

  it('allows adjacent schedule ranges and associates them with the staff member', async () => {
    scheduleRepository.find.mockResolvedValue([
      { id: 4, startTime: '09:00:00', endTime: '12:00:00' },
    ]);

    await service.createSchedule(3, {
      dayOfWeek: 1,
      startTime: '12:00',
      endTime: '17:00',
    });

    expect(scheduleRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      dayOfWeek: 1,
      startTime: '12:00',
      endTime: '17:00',
      staffMember: member,
    }));
  });

  it('rejects invalid date ranges and timed vacation entries', async () => {
    await expect(service.createTimeOff(3, {
      startDate: '2027-02-30',
      endDate: '2027-03-01',
      type: 'vacation',
    })).rejects.toBeInstanceOf(BadRequestException);

    await expect(service.createTimeOff(3, {
      startDate: '2027-03-01',
      endDate: '2027-03-01',
      startTime: '09:00',
      endTime: '12:00',
      type: 'vacation',
    })).rejects.toBeInstanceOf(BadRequestException);

    expect(timeOffRepository.save).not.toHaveBeenCalled();
  });
});
