import { Repository } from 'typeorm';
import { Booking } from '../bookings/entities/booking.entity';
import { BookingNotificationsService } from './booking-notifications.service';
import { BookingReminderService } from './booking-reminder.service';

describe('BookingReminderService', () => {
  const booking = {
    id: 8,
    status: 'confirmed',
    reminderSentAt: null,
    reminderClaimedAt: null,
    user: { email: 'cliente@ejemplo.com' },
    artistRef: { name: 'Artista' },
  } as Booking;

  function createQueryBuilder(getRawMany?: jest.Mock) {
    const queryBuilder = {
      select: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getRawMany: getRawMany ?? jest.fn().mockResolvedValue(undefined),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    return queryBuilder;
  }

  it('claims and sends due reminders using the study local date and time', async () => {
    const dueBookings = createQueryBuilder(jest.fn().mockResolvedValue([{ id: booking.id }]));
    const claim = createQueryBuilder();
    const bookings = {
      createQueryBuilder: jest.fn()
        .mockReturnValueOnce(dueBookings)
        .mockReturnValueOnce(claim),
      findOne: jest.fn().mockResolvedValue(booking),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    } as unknown as Repository<Booking>;
    const notifications = {
      sendBookingReminder: jest.fn().mockResolvedValue(true),
    } as unknown as BookingNotificationsService;
    const service = new BookingReminderService(bookings, notifications);
    const now = new Date('2027-01-15T10:00:00.000Z');

    await service.processDueReminders(now);

    expect(dueBookings.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('booking.booking_date > :currentDate'),
      { currentDate: '2027-01-15', currentTime: '05:00:00' },
    );
    expect(dueBookings.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('booking.booking_date < :cutoffDate'),
      { cutoffDate: '2027-01-16', cutoffTime: '05:00:00' },
    );
    expect(notifications.sendBookingReminder).toHaveBeenCalledWith(booking);
    expect(bookings.update).toHaveBeenCalledWith(
      {
        id: booking.id,
        status: 'confirmed',
        reminderSentAt: expect.anything(),
        reminderClaimedAt: now,
      },
      { reminderSentAt: now, reminderClaimedAt: null },
    );
  });

  it('releases the claim if the email could not be delivered', async () => {
    const dueBookings = createQueryBuilder(jest.fn().mockResolvedValue([{ id: booking.id }]));
    const claim = createQueryBuilder();
    const bookings = {
      createQueryBuilder: jest.fn()
        .mockReturnValueOnce(dueBookings)
        .mockReturnValueOnce(claim),
      findOne: jest.fn().mockResolvedValue(booking),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    } as unknown as Repository<Booking>;
    const notifications = {
      sendBookingReminder: jest.fn().mockResolvedValue(false),
    } as unknown as BookingNotificationsService;
    const service = new BookingReminderService(bookings, notifications);
    const now = new Date('2027-01-15T10:00:00.000Z');

    await service.processDueReminders(now);

    expect(bookings.update).toHaveBeenCalledWith(
      { id: booking.id, reminderClaimedAt: now, reminderSentAt: expect.anything() },
      { reminderClaimedAt: null },
    );
  });
});
