import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { User } from '../user/entities/user.entity';
import { Booking } from './entities/booking.entity';
import { BookingImagesStorageService, StoredBookingImage } from './booking-images-storage.service';
import { StaffMember } from '../staff/entities/staff-member.entity';
import { StaffSchedule } from '../staff/entities/staff-schedule.entity';
import { StaffTimeOff } from '../staff/entities/staff-time-off.entity';
import { BookingsService } from './bookings.service';
import { BookingDepositPayment } from '../payments/entities/booking-deposit-payment.entity';

describe('BookingsService', () => {
  let service: BookingsService;
  const notifications = { notifyStatusChange: jest.fn().mockResolvedValue(undefined) };
  const imageStorage = {
    upload: jest.fn<Promise<StoredBookingImage[]>, [Express.Multer.File[]]>().mockResolvedValue([]),
    delete: jest.fn<Promise<void>, [StoredBookingImage[]]>().mockResolvedValue(undefined),
    createSignedUrl: jest.fn((url: string) => `https://signed.example/${url}`),
  };
  let repository: {
    create: jest.Mock;
    save: jest.Mock;
    find: jest.Mock;
    findAndCount: jest.Mock;
    findOne: jest.Mock;
  };
  const staffMembers = {
    findOne: jest.fn().mockResolvedValue({ id: 1, name: 'Artista de prueba', isActive: true }),
  };
  const schedules = {
    find: jest.fn().mockResolvedValue([{
      id: 1,
      dayOfWeek: 5,
      startTime: '09:00:00',
      endTime: '18:00:00',
    }]),
  };
  const timeOff = {
    find: jest.fn().mockResolvedValue([]),
  };
  const depositPayments = {
    findOne: jest.fn().mockResolvedValue(null),
  };
  const dataSource = {
    transaction: jest.fn<Promise<unknown>, [(manager: unknown) => Promise<unknown>]>(),
  };

  const customer = { id: 5, email: 'cliente@ejemplo.com', fullName: 'Cliente' } as User;
  const pending = {
    id: 10,
    user: customer,
    status: 'pending',
    quotedPrice: null,
    depositAmount: null,
    estimatedDurationMinutes: null,
    adminNotes: null,
    rejectionReason: null,
    cancellationReason: null,
    artistRef: { id: 1, name: 'Artista de prueba' },
    date: '2027-01-15',
    time: '10:00:00',
    bodyArea: 'Brazo',
    size: 'Mediano',
    idea: 'Diseño de prueba suficientemente largo',
  } as Booking;

  beforeEach(() => {
    repository = {
      create: jest.fn((value: Partial<Booking>) => value),
      save: jest.fn(async (value: Booking) => value),
      find: jest.fn().mockResolvedValue([]),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      findOne: jest.fn().mockImplementation(async () => ({ ...pending })),
    };
    notifications.notifyStatusChange.mockClear();
    imageStorage.upload.mockReset().mockResolvedValue([]);
    imageStorage.delete.mockReset().mockResolvedValue(undefined);
    imageStorage.createSignedUrl.mockClear();
    staffMembers.findOne.mockReset().mockResolvedValue({ id: 1, name: 'Artista de prueba', isActive: true });
    schedules.find.mockReset().mockResolvedValue([{
      id: 1,
      dayOfWeek: 5,
      startTime: '09:00:00',
      endTime: '18:00:00',
    }]);
    timeOff.find.mockReset().mockResolvedValue([]);
    depositPayments.findOne.mockReset().mockResolvedValue(null);
    dataSource.transaction.mockReset().mockImplementation(async (callback) => callback({
      getRepository: (entity: unknown) => entity === Booking
        ? repository
        : entity === BookingDepositPayment ? depositPayments : staffMembers,
    }));
    service = new BookingsService(
      dataSource as unknown as DataSource,
      repository as unknown as Repository<Booking>,
      staffMembers as unknown as Repository<StaffMember>,
      schedules as unknown as Repository<StaffSchedule>,
      timeOff as unknown as Repository<StaffTimeOff>,
      imageStorage as unknown as BookingImagesStorageService,
      notifications as never,
    );
  });

  it('creates a pending booking associated with the authenticated user', async () => {
    const result = await service.create(customer, {
      artistId: 1,
      date: '2027-01-15',
      time: '10:00',
      bodyArea: 'Brazo',
      size: 'Mediano',
      idea: 'Diseño de prueba suficientemente largo',
    });
    expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ user: customer, status: 'pending' }));
    expect(result.status).toBe('pending');
    expect(result.artistId).toBe(1);
    expect(notifications.notifyStatusChange).toHaveBeenCalledWith(expect.objectContaining({
      status: 'pending',
      user: customer,
    }));
  });

  it('does not expose administrator notes in customer booking results', async () => {
    repository.find.mockResolvedValue([{ ...pending, adminNotes: 'Nota privada' }]);

    const mine = await service.findMine(customer.id);
    const all = await service.findAll();

    expect(mine[0].adminNotes).toBeNull();
    expect(all[0].adminNotes).toBe('Nota privada');
  });

  it('includes signed reference image URLs in the administrator booking list', async () => {
    repository.find.mockResolvedValue([{
      ...pending,
      images: [{
        id: 21,
        url: 'https://res.cloudinary.com/test/image/authenticated/v1/inktattoo/bookings/a.png',
        mimeType: 'image/png',
        sizeBytes: 1234,
      }],
    }]);

    const bookings = await service.findAll();

    expect(bookings[0]?.images[0]?.url)
      .toBe('https://signed.example/https://res.cloudinary.com/test/image/authenticated/v1/inktattoo/bookings/a.png');
  });

  it('paginates and filters the administrative booking list', async () => {
    repository.findAndCount.mockResolvedValue([[
      {
        ...pending,
        images: [{
          id: 21,
          url: 'https://res.cloudinary.com/test/image/authenticated/v1/inktattoo/bookings/a.png',
          mimeType: 'image/png',
          sizeBytes: 1234,
        }],
      },
    ], 21]);

    const result = await service.findAll({
      page: 2,
      limit: 10,
      status: 'pending',
      artistId: 1,
      from: '2027-01-10',
      to: '2027-01-20',
    });

    expect(result).toEqual(expect.objectContaining({
      total: 21,
      page: 2,
      limit: 10,
      totalPages: 3,
    }));
    expect(repository.findAndCount).toHaveBeenCalledWith(expect.objectContaining({
      skip: 10,
      take: 10,
      where: expect.objectContaining({ status: 'pending', artistRef: { id: 1 } }),
    }));
    if (!Array.isArray(result)) {
      expect(result.items[0]?.images[0]?.url)
        .toBe('https://signed.example/https://res.cloudinary.com/test/image/authenticated/v1/inktattoo/bookings/a.png');
    }
  });

  it('rejects a missing or inactive staff member', async () => {
    staffMembers.findOne.mockResolvedValue(null);

    await expect(service.create(customer, {
      artistId: 99,
      date: '2027-01-15',
      time: '10:00',
      bodyArea: 'Brazo',
      size: 'Mediano',
      idea: 'Diseño de prueba suficientemente largo',
    })).rejects.toBeInstanceOf(BadRequestException);

    expect(repository.create).not.toHaveBeenCalled();
  });

  it('rejects a booking outside the configured staff schedule', async () => {
    schedules.find.mockResolvedValue([]);

    await expect(service.create(customer, {
      artistId: 1,
      date: '2027-01-15',
      time: '10:00',
      bodyArea: 'Brazo',
      size: 'Mediano',
      idea: 'Diseño de prueba suficientemente largo',
    })).rejects.toBeInstanceOf(BadRequestException);

    expect(repository.create).not.toHaveBeenCalled();
  });

  it('returns hourly availability from schedules minus bookings and time off', async () => {
    repository.find.mockResolvedValue([{ ...pending, time: '10:00:00' }]);
    timeOff.find.mockResolvedValue([{
      id: 4,
      startDate: '2027-01-15',
      endDate: '2027-01-15',
      startTime: '11:00:00',
      endTime: '12:00:00',
    }]);

    const result = await service.getAvailability(1, '2027-01-15');

    expect(result.slots).toHaveLength(9);
    expect(result.slots).toEqual(expect.arrayContaining([
      { time: '09:00', available: true },
      { time: '10:00', available: false },
      { time: '11:00', available: false },
      { time: '12:00', available: true },
    ]));
  });

  it('blocks availability for the full estimated duration of an existing booking', async () => {
    repository.find.mockResolvedValue([{
      ...pending,
      time: '10:00:00',
      estimatedDurationMinutes: 120,
    }]);

    const result = await service.getAvailability(1, '2027-01-15');

    expect(result.slots.find((slot) => slot.time === '11:00')?.available).toBe(false);
    expect(result.slots.find((slot) => slot.time === '12:00')?.available).toBe(true);
  });

  it('does not reserve availability for rejected bookings', async () => {
    repository.find.mockResolvedValue([{ ...pending, status: 'rejected', time: '10:00:00' }]);

    const result = await service.getAvailability(1, '2027-01-15');

    expect(result.slots.find((slot) => slot.time === '10:00')?.available).toBe(true);
  });

  it('groups contiguous free hourly slots into availability blocks', async () => {
    repository.find.mockResolvedValue([{ ...pending, time: '10:00:00' }]);
    timeOff.find.mockResolvedValue([{
      id: 4,
      startDate: '2027-01-15',
      endDate: '2027-01-15',
      startTime: '11:00:00',
      endTime: '12:00:00',
    }]);

    await expect(service.getAvailabilityBlocks(1, '2027-01-15')).resolves.toMatchObject({
      date: '2027-01-15',
      artistId: 1,
      durationMinutes: 60,
      blocks: [
        { startTime: '09:00', endTime: '10:00' },
        { startTime: '12:00', endTime: '18:00' },
      ],
    });
  });

  it('keeps availability blocks within each configured artist schedule', async () => {
    schedules.find.mockResolvedValue([
      { id: 1, dayOfWeek: 5, startTime: '09:30', endTime: '12:00' },
      { id: 2, dayOfWeek: 5, startTime: '13:30', endTime: '16:30' },
    ]);

    await expect(service.getAvailabilityBlocks(1, '2027-01-15')).resolves.toMatchObject({
      blocks: [
        { startTime: '09:30', endTime: '11:30' },
        { startTime: '13:30', endTime: '16:30' },
      ],
    });
  });

  it('stores uploaded image references with the booking', async () => {
    imageStorage.upload.mockResolvedValue([{
      url: 'https://cdn.example/ref.png',
      publicId: 'booking/ref',
      mimeType: 'image/png',
      sizeBytes: 1234,
    }]);

    await service.create(customer, {
      artistId: 1,
      date: '2027-01-15',
      time: '10:00',
      bodyArea: 'Brazo',
      size: 'Mediano',
      idea: 'Diseño de prueba suficientemente largo',
    }, [{} as Express.Multer.File]);

    expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({
      images: [{ url: 'https://cdn.example/ref.png', mimeType: 'image/png', sizeBytes: 1234 }],
    }));
  });

  it('deletes uploaded images when the booking cannot be persisted', async () => {
    const stored = {
      url: 'https://cdn.example/ref.png',
      publicId: 'booking/ref',
      mimeType: 'image/png',
      sizeBytes: 1234,
    };
    imageStorage.upload.mockResolvedValue([stored]);
    repository.save.mockRejectedValue(new Error('database unavailable'));

    await expect(service.create(customer, {
      artistId: 1,
      date: '2027-01-15',
      time: '10:00',
      bodyArea: 'Brazo',
      size: 'Mediano',
      idea: 'Diseño de prueba suficientemente largo',
    }, [{} as Express.Multer.File])).rejects.toThrow('database unavailable');

    expect(imageStorage.delete).toHaveBeenCalledWith([stored]);
  });

  it('only gives the booking owner an image URL', async () => {
    repository.findOne.mockResolvedValue({
      ...pending,
      images: [{ id: 21, url: 'https://res.cloudinary.com/test/image/authenticated/v1/inktattoo/bookings/a.png' }],
    });

    await expect(service.getReferenceImageUrl(10, 21, customer)).resolves.toEqual({
      url: 'https://signed.example/https://res.cloudinary.com/test/image/authenticated/v1/inktattoo/bookings/a.png',
    });
    await expect(service.getReferenceImageUrl(10, 21, { ...customer, id: 999 }))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows an administrator to get a signed image URL', async () => {
    repository.findOne.mockResolvedValue({
      ...pending,
      images: [{ id: 21, url: 'https://res.cloudinary.com/test/image/authenticated/v1/inktattoo/bookings/a.png' }],
    });

    await expect(service.getReferenceImageUrl(10, 21, { ...customer, role: 'admin' }))
      .resolves.toHaveProperty('url');
  });

  it('rejects a booking date in the past', async () => {
    await expect(service.create(customer, {
      artistId: 1,
      date: '2000-01-15',
      time: '10:00',
      bodyArea: 'Brazo',
      size: 'Mediano',
      idea: 'Diseño de prueba suficientemente largo',
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('allows the owner to cancel a pending booking', async () => {
    const result = await service.cancelMine(10, customer, 'Ya no puedo asistir');
    expect(result.status).toBe('cancelled');
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({
      status: 'cancelled',
      cancelledAt: expect.any(Date),
      updatedById: customer.id,
      cancellationReason: 'Ya no puedo asistir',
    }));
    expect(result.adminNotes).toBeNull();
    expect(notifications.notifyStatusChange).toHaveBeenCalledWith(expect.objectContaining({
      status: 'cancelled',
      cancellationReason: 'Ya no puedo asistir',
    }));
  });

  it('records the administrator and cancellation time when cancelling a booking', async () => {
    const result = await service.updateStatus(10, {
      status: 'cancelled',
      cancellationReason: 'No se confirmó la cotización.',
    }, 99);

    expect(result).toMatchObject({
      status: 'cancelled',
      updatedById: 99,
      cancelledAt: expect.any(Date),
      cancellationReason: 'No se confirmó la cotización.',
    });
    expect(notifications.notifyStatusChange).toHaveBeenCalledWith(result);
  });

  it('prevents another user from cancelling the booking', async () => {
    await expect(service.cancelMine(10, { ...customer, id: 999 }, 'Ya no puedo asistir'))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns 404 when a booking does not exist', async () => {
    repository.findOne.mockResolvedValue(null);
    await expect(service.cancelMine(404, customer, 'Ya no puedo asistir')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('requires a quote before moving a booking to quoted', async () => {
    await expect(service.updateStatus(10, { status: 'quoted' }, 99)).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('allows rejecting a pending booking and sends the status notification', async () => {
    const result = await service.updateStatus(10, {
      status: 'rejected',
      rejectionReason: 'La propuesta no se ajusta al proyecto.',
    }, 99);

    expect(result.status).toBe('rejected');
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({
      status: 'rejected',
      updatedById: 99,
      rejectionReason: 'La propuesta no se ajusta al proyecto.',
    }));
    expect(notifications.notifyStatusChange).toHaveBeenCalledWith(result);
  });

  it('requires a reason for rejection and cancellation transitions', async () => {
    await expect(service.updateStatus(10, { status: 'rejected' }, 99))
      .rejects.toThrow('Debes indicar el motivo de rechazo');
    await expect(service.updateStatus(10, { status: 'cancelled' }, 99))
      .rejects.toThrow('Debes indicar el motivo de cancelación');
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('accepts an optional deposit no greater than the quoted price', async () => {
    const result = await service.updateStatus(10, {
      status: 'quoted',
      quotedPrice: 250.5,
      depositAmount: 125.25,
      estimatedDurationMinutes: 90,
      adminNotes: 'Revisar el diseño antes de la sesión.',
    }, 99);

    expect(result).toMatchObject({
      quotedPrice: '250.50',
      depositAmount: '125.25',
      adminNotes: 'Revisar el diseño antes de la sesión.',
    });
  });

  it('rejects a deposit above the quote, including when an existing deposit is invalidated by a price update', async () => {
    await expect(service.updateStatus(10, {
      status: 'quoted',
      quotedPrice: 250,
      depositAmount: 250.01,
      estimatedDurationMinutes: 90,
    }, 99)).rejects.toThrow('El depósito no puede superar el precio cotizado');

    repository.findOne.mockResolvedValue({
      ...pending,
      status: 'quoted',
      quotedPrice: '250.00',
      depositAmount: '100.00',
      estimatedDurationMinutes: 90,
    });
    await expect(service.updateStatus(10, {
      status: 'quoted',
      quotedPrice: 99,
    }, 99)).rejects.toThrow('El depósito no puede superar el precio cotizado');
  });

  it('requires an estimated duration when quoting and rejects duration on other states', async () => {
    await expect(service.updateStatus(10, {
      status: 'quoted',
      quotedPrice: 250,
    }, 99)).rejects.toThrow('Debes indicar la duración estimada en minutos al cotizar la solicitud');

    await expect(service.updateStatus(10, {
      status: 'pending',
      estimatedDurationMinutes: 90,
    }, 99)).rejects.toThrow('La duración solo se puede definir o actualizar al cotizar la solicitud');
  });

  it('requires legacy quoted bookings to have an estimate before confirmation', async () => {
    repository.findOne.mockResolvedValue({
      ...pending,
      status: 'quoted',
      quotedPrice: '250.00',
      estimatedDurationMinutes: null,
    });
    await expect(service.updateStatus(10, { status: 'confirmed' }, 99))
      .rejects.toThrow('Debes indicar la duración estimada antes de confirmar la cotización');
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('requires a verified deposit payment before confirming a quoted booking', async () => {
    repository.findOne.mockResolvedValue({
      ...pending,
      status: 'quoted',
      quotedPrice: '250.00',
      depositAmount: '100.00',
      estimatedDurationMinutes: 90,
    });

    await expect(service.updateStatus(10, { status: 'confirmed' }, 99))
      .rejects.toThrow('La cita solo se puede confirmar después de aprobar el pago del anticipo');

    depositPayments.findOne.mockResolvedValue({ amountInCents: '10000', status: 'APPROVED' });
    await expect(service.updateStatus(10, { status: 'confirmed' }, 99))
      .resolves.toMatchObject({ status: 'confirmed' });
  });

  it('rejects confirmation with 409 when another booking overlaps the estimated duration', async () => {
    repository.findOne.mockResolvedValue({
      ...pending,
      status: 'quoted',
      quotedPrice: '250.00',
      estimatedDurationMinutes: 120,
    });
    repository.find.mockResolvedValue([{
      ...pending,
      id: 11,
      time: '11:00:00',
      status: 'pending',
      estimatedDurationMinutes: null,
    }]);

    await expect(service.updateStatus(10, { status: 'confirmed' }, 99))
      .rejects.toBeInstanceOf(ConflictException);

    expect(dataSource.transaction).toHaveBeenCalled();
    expect(staffMembers.findOne).toHaveBeenCalledWith(expect.objectContaining({
      lock: { mode: 'pessimistic_write' },
    }));
    expect(repository.find).toHaveBeenCalledWith(expect.objectContaining({
      lock: { mode: 'pessimistic_write' },
    }));
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('stores the quote and studio notes when quoting', async () => {
    const result = await service.updateStatus(10, {
      status: 'quoted',
      quotedPrice: 250.5,
      estimatedDurationMinutes: 120,
      adminNotes: 'La cotización incluye el diseño acordado.',
    }, 99);

    expect(result).toMatchObject({
      status: 'quoted',
      quotedPrice: '250.50',
      estimatedDurationMinutes: 120,
      adminNotes: 'La cotización incluye el diseño acordado.',
      updatedById: 99,
    });
    expect(notifications.notifyStatusChange).toHaveBeenCalledWith(result);
  });

  it('rejects skipping a booking workflow state', async () => {
    await expect(service.updateStatus(10, { status: 'confirmed' }, 99)).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('only allows the next state or cancellation from quoted', async () => {
    repository.findOne.mockResolvedValue({ ...pending, status: 'quoted', quotedPrice: '250.00', estimatedDurationMinutes: 120 });

    const result = await service.updateStatus(10, { status: 'confirmed' }, 99);
    expect(result.status).toBe('confirmed');
    expect(notifications.notifyStatusChange).toHaveBeenCalledWith(result);

    repository.findOne.mockResolvedValue({ ...pending, status: 'quoted', quotedPrice: '250.00', estimatedDurationMinutes: 120 });
    await expect(service.updateStatus(10, { status: 'completed' }, 99)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('does not allow rejecting a booking after it has been quoted', async () => {
    repository.findOne.mockResolvedValue({
      ...pending,
      status: 'quoted',
      quotedPrice: '250.00',
      estimatedDurationMinutes: 120,
    });

    await expect(service.updateStatus(10, { status: 'rejected' }, 99)).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('does not allow a rejected booking to move to another status', async () => {
    repository.findOne.mockResolvedValue({ ...pending, status: 'rejected' });

    await expect(service.updateStatus(10, { status: 'pending' }, 99)).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('does not treat rejected bookings as conflicts when confirming another booking', async () => {
    repository.findOne.mockResolvedValue({
      ...pending,
      status: 'quoted',
      quotedPrice: '250.00',
      estimatedDurationMinutes: 120,
    });
    repository.find.mockResolvedValue([{
      ...pending,
      id: 11,
      time: '11:00:00',
      status: 'rejected',
    }]);

    await expect(service.updateStatus(10, { status: 'confirmed' }, 99))
      .resolves.toMatchObject({ status: 'confirmed' });
  });

  it('uses the study timezone when deciding whether a booking date is in the past', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-26T04:30:00.000Z'));
    try {
      await expect(service.create(customer, {
        artistId: 1,
        date: '2026-11-25',
        time: '10:00',
        bodyArea: 'Brazo',
        size: 'Mediano',
        idea: 'Diseño de prueba suficientemente largo',
      })).resolves.toMatchObject({ status: 'pending' });
    } finally {
      jest.useRealTimers();
    }
  });
});
