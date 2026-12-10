import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Between, FindOptionsWhere, In, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';
import { DataSource } from 'typeorm';
import { User } from '../user/entities/user.entity';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingStatusDto } from './dto/update-booking-status.dto';
import { Booking } from './entities/booking.entity';
import { StaffMember } from '../staff/entities/staff-member.entity';
import { BookingNotificationsService } from '../notifications/booking-notifications.service';
import { BookingImagesStorageService } from './booking-images-storage.service';
import { BookingImage } from './entities/booking-image.entity';
import { StaffSchedule } from '../staff/entities/staff-schedule.entity';
import { StaffTimeOff } from '../staff/entities/staff-time-off.entity';
import { getStudyDate } from '../common/study-date';
import { AdminBookingsQueryDto } from './dto/admin-bookings-query.dto';
import { BookingDepositPayment } from '../payments/entities/booking-deposit-payment.entity';

export interface PaginatedBookings {
  items: Booking[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

@Injectable()
export class BookingsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Booking) private readonly bookings: Repository<Booking>,
    @InjectRepository(StaffMember) private readonly staffMembers: Repository<StaffMember>,
    @InjectRepository(StaffSchedule) private readonly schedules: Repository<StaffSchedule>,
    @InjectRepository(StaffTimeOff) private readonly timeOff: Repository<StaffTimeOff>,
    private readonly imageStorage: BookingImagesStorageService,
    private readonly notifications: BookingNotificationsService,
  ) {}

  async create(user: User, dto: CreateBookingDto, files: Express.Multer.File[] = []): Promise<Booking> {
    const today = getStudyDate();
    if (dto.date < today) throw new BadRequestException('La fecha de la solicitud no puede estar en el pasado');

    const artistRef = await this.staffMembers.findOne({
      where: { id: dto.artistId, isActive: true },
    });
    if (!artistRef) throw new BadRequestException('El artista seleccionado no existe o no está activo');

    const available = await this.isAvailable(artistRef.id, dto.date, dto.time);
    if (!available) throw new BadRequestException('El horario está fuera de la jornada, bloqueado o ya ocupado para este artista');

    const storedImages = await this.imageStorage.upload(files);
    const booking = this.bookings.create({
      ...dto,
      artistRef,
      user,
      status: 'pending',
      images: storedImages.map((image) => ({
        url: image.url,
        mimeType: image.mimeType,
        sizeBytes: image.sizeBytes,
      })),
    });
    let saved: Booking;
    try {
      saved = await this.bookings.save(booking);
    } catch (error) {
      await this.imageStorage.delete(storedImages);
      throw error;
    }
    await this.notifications.notifyStatusChange(saved);
    return this.signImageUrls(saved);
  }

  async findMine(userId: number): Promise<Booking[]> {
    const bookings = await this.bookings.find({
      where: { user: { id: userId } },
      relations: { artistRef: true, images: true, depositPayments: true },
      order: { createdAt: 'DESC' },
    });
    return bookings.map((booking) => this.signImageUrls(booking, false));
  }

  async findAll(): Promise<Booking[]>;
  async findAll(query: AdminBookingsQueryDto): Promise<PaginatedBookings>;
  async findAll(query?: AdminBookingsQueryDto): Promise<PaginatedBookings | Booking[]> {
    if (!query) {
      const bookings = await this.bookings.find({
        relations: { user: true, artistRef: true, images: true, depositPayments: true },
        order: { createdAt: 'DESC' },
      });
      return bookings.map((booking) => this.signImageUrls(booking));
    }
    if (query.from && query.to && query.from > query.to) {
      throw new BadRequestException('La fecha inicial no puede ser posterior a la fecha final');
    }
    const where: FindOptionsWhere<Booking> = {};
    if (query.status) where.status = query.status;
    if (query.artistId) where.artistRef = { id: query.artistId };
    if (query.from && query.to) where.date = Between(query.from, query.to);
    else if (query.from) where.date = MoreThanOrEqual(query.from);
    else if (query.to) where.date = LessThanOrEqual(query.to);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const [bookings, total] = await this.bookings.findAndCount({
      where,
      relations: { user: true, artistRef: true, images: true, depositPayments: true },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return {
      items: bookings.map((booking) => this.signImageUrls(booking)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getReferenceImageUrl(
    bookingId: number,
    imageId: number,
    requester: User,
  ): Promise<{ url: string }> {
    const booking = await this.bookings.findOne({
      where: { id: bookingId },
      relations: { user: true, images: true },
    });
    if (!booking) throw new NotFoundException('La cita no existe');
    if (requester.role !== 'admin' && booking.user.id !== requester.id) {
      throw new ForbiddenException('No puedes acceder a imágenes de una cita ajena');
    }

    const image = booking.images.find((reference) => reference.id === imageId);
    if (!image) throw new NotFoundException('La imagen de referencia no existe');
    return { url: this.imageStorage.createSignedUrl(image.url) };
  }

  async getAvailability(artistId: number, date: string): Promise<{ date: string; artistId: number; durationMinutes: number; slots: Array<{ time: string; available: boolean }> }> {
    const dayOfWeek = this.getDayOfWeek(date);
    const artist = await this.staffMembers.findOne({ where: { id: artistId, isActive: true } });
    if (!artist) throw new NotFoundException('Artista no encontrado');

    const [schedules, bookings, timeOff] = await Promise.all([
      this.schedules.find({
        where: { staffMember: { id: artistId }, dayOfWeek },
        order: { startTime: 'ASC' },
      }),
      this.bookings.find({ where: { artistRef: { id: artistId }, date } }),
      this.timeOff.find({
        where: {
          staffMember: { id: artistId },
          startDate: LessThanOrEqual(date),
          endDate: MoreThanOrEqual(date),
        },
      }),
    ]);
    const slots = this.scheduledSlots(schedules);
    const availability = slots.map((time) => ({
      time,
      available: !this.hasTimeOff(time, timeOff) && this.hasNoBookingConflict(time, bookings),
    }));
    return { date, artistId, durationMinutes: 60, slots: availability };
  }

  async getAvailabilityBlocks(
    artistId: number,
    date: string,
  ): Promise<{ date: string; artistId: number; durationMinutes: number; blocks: Array<{ startTime: string; endTime: string }> }> {
    const availability = await this.getAvailability(artistId, date);
    const blocks: Array<{ startTime: string; endTime: string }> = [];
    for (const slot of availability.slots) {
      if (!slot.available) continue;
      const endTime = this.formatTime(this.minutes(slot.time) + availability.durationMinutes);
      const lastBlock = blocks[blocks.length - 1];
      if (lastBlock?.endTime === slot.time) {
        lastBlock.endTime = endTime;
      } else {
        blocks.push({ startTime: slot.time, endTime });
      }
    }
    return { date, artistId, durationMinutes: availability.durationMinutes, blocks };
  }

  private async isAvailable(artistId: number, date: string, time: string): Promise<boolean> {
    const dayOfWeek = this.getDayOfWeek(date);
    const [schedules, bookings, timeOff] = await Promise.all([
      this.schedules.find({ where: { staffMember: { id: artistId }, dayOfWeek } }),
      this.bookings.find({ where: { artistRef: { id: artistId }, date } }),
      this.timeOff.find({
        where: {
          staffMember: { id: artistId },
          startDate: LessThanOrEqual(date),
          endDate: MoreThanOrEqual(date),
        },
      }),
    ]);
    return this.isScheduledSlot(time, schedules)
      && !this.hasTimeOff(time, timeOff)
      && this.hasNoBookingConflict(time, bookings);
  }

  private getDayOfWeek(date: string): number {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('La fecha debe tener formato YYYY-MM-DD');
    }
    const parsed = new Date(`${date}T00:00:00.000Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      throw new BadRequestException('La fecha no es válida');
    }
    return parsed.getUTCDay();
  }

  private scheduledSlots(schedules: StaffSchedule[]): string[] {
    const slots = new Set<string>();
    for (const schedule of schedules) {
      const start = this.minutes(schedule.startTime);
      const end = this.minutes(schedule.endTime);
      for (let slotStart = start; slotStart + 60 <= end; slotStart += 60) {
        slots.add(this.formatTime(slotStart));
      }
    }
    return [...slots].sort();
  }

  private isScheduledSlot(time: string, schedules: StaffSchedule[]): boolean {
    const start = this.minutes(time);
    const end = start + 60;
    return schedules.some((schedule) => {
      const scheduleStart = this.minutes(schedule.startTime);
      const scheduleEnd = this.minutes(schedule.endTime);
      return start >= scheduleStart
        && end <= scheduleEnd
        && (start - scheduleStart) % 60 === 0;
    });
  }

  private hasTimeOff(time: string, entries: StaffTimeOff[]): boolean {
    const start = this.minutes(time);
    const end = start + 60;
    return entries.some((entry) => entry.startTime == null
      || (this.minutes(entry.startTime) < end && this.minutes(entry.endTime!) > start));
  }

  private hasNoBookingConflict(time: string, entries: Booking[]): boolean {
    const start = this.minutes(time);
    const end = start + 60;
    return entries.every((booking) => {
      if (booking.status === 'cancelled' || booking.status === 'rejected') return true;
      const bookedStart = this.minutes(booking.time);
      const bookedDuration = booking.estimatedDurationMinutes ?? 60;
      return end <= bookedStart || start >= bookedStart + bookedDuration;
    });
  }

  private minutes(time: string): number {
    const [hours, minutes] = time.slice(0, 5).split(':').map(Number);
    return hours * 60 + minutes;
  }

  private formatTime(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(remainingMinutes).padStart(2, '0')}`;
  }

  private signImageUrls(booking: Booking, includeAdminNotes = true): Booking {
    const response = Object.assign(new Booking(), booking);
    response.artistId = booking.artistRef.id;
    const latestPayment = [...(booking.depositPayments ?? [])]
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0];
    response.depositPaymentStatus = latestPayment?.status ?? null;
    response.depositPaymentPaidAt = latestPayment?.paidAt ?? null;
    delete response.depositPayments;
    if (!includeAdminNotes) response.adminNotes = null;
    response.images = booking.images?.map((image) => Object.assign(new BookingImage(), image, {
      url: this.imageStorage.createSignedUrl(image.url),
    })) ?? [];
    return response;
  }

  async cancelMine(id: number, user: User, cancellationReason: string): Promise<Booking> {
    if (!cancellationReason.trim()) throw new BadRequestException('Debes indicar el motivo de cancelación');
    const booking = await this.bookings.findOne({ where: { id }, relations: { user: true, artistRef: true } });
    if (!booking) throw new NotFoundException('La solicitud no existe');
    if (booking.user.id !== user.id) throw new ForbiddenException('No puedes cancelar una solicitud de otra persona');
    if (booking.status !== 'pending') throw new ForbiddenException('Solo se pueden cancelar solicitudes pendientes');
    booking.status = 'cancelled';
    booking.cancelledAt = new Date();
    booking.updatedById = user.id;
    booking.cancellationReason = cancellationReason.trim();
    const saved = await this.bookings.save(booking);
    await this.notifications.notifyStatusChange(saved);
    return this.signImageUrls(saved, false);
  }

  async updateStatus(id: number, dto: UpdateBookingStatusDto, updatedById: number): Promise<Booking> {
    const result = await this.dataSource.transaction(async (manager) => {
      const bookings = manager.getRepository(Booking);
      const booking = await bookings.findOne({
        where: { id },
        relations: { user: true, artistRef: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!booking) throw new NotFoundException('La solicitud no existe');
      const payments = manager.getRepository(BookingDepositPayment);
      if (dto.status === 'quoted'
        && (dto.quotedPrice !== undefined || dto.depositAmount !== undefined)) {
        const activePayment = await payments.findOne({
          where: { bookingId: id, status: In(['PENDING', 'APPROVED']) },
        });
        if (activePayment) {
          throw new BadRequestException('No puedes cambiar la cotización mientras el pago esté pendiente o aprobado');
        }
      }
      if (dto.status === 'confirmed' && booking.depositAmount !== null
        && Number(booking.depositAmount) > 0) {
        const approvedPayment = await payments.findOne({
          where: { bookingId: id, status: 'APPROVED' },
        });
        if (!approvedPayment
          || Number(approvedPayment.amountInCents) !== Math.round(Number(booking.depositAmount) * 100)) {
          throw new BadRequestException('La cita solo se puede confirmar después de aprobar el pago del anticipo');
        }
      }

      const allowedTransitions: Record<Booking['status'], Booking['status'][]> = {
        pending: ['quoted', 'cancelled', 'rejected'],
        quoted: ['confirmed', 'cancelled'],
        confirmed: ['completed', 'cancelled'],
        completed: [],
        cancelled: [],
        rejected: [],
      };
      if (dto.status !== booking.status && !allowedTransitions[booking.status].includes(dto.status)) {
        throw new BadRequestException(`No se puede cambiar una solicitud de ${booking.status} a ${dto.status}`);
      }
      if (dto.quotedPrice !== undefined && dto.status !== 'quoted') {
        throw new BadRequestException('El precio solo se puede definir o actualizar al cotizar la solicitud');
      }
      if (dto.estimatedDurationMinutes !== undefined && dto.status !== 'quoted') {
        throw new BadRequestException('La duración solo se puede definir o actualizar al cotizar la solicitud');
      }
      if (dto.depositAmount !== undefined && dto.status !== 'quoted') {
        throw new BadRequestException('El depósito solo se puede definir o actualizar al cotizar la solicitud');
      }
      if (dto.rejectionReason !== undefined && dto.status !== 'rejected') {
        throw new BadRequestException('El motivo de rechazo solo se admite al rechazar la solicitud');
      }
      if (dto.cancellationReason !== undefined && dto.status !== 'cancelled') {
        throw new BadRequestException('El motivo de cancelación solo se admite al cancelar la solicitud');
      }
      if (dto.status === 'quoted' && booking.quotedPrice == null && dto.quotedPrice === undefined) {
        throw new BadRequestException('Debes indicar el precio cotizado');
      }
      if (dto.status === 'quoted' && booking.estimatedDurationMinutes == null && dto.estimatedDurationMinutes === undefined) {
        throw new BadRequestException('Debes indicar la duración estimada en minutos al cotizar la solicitud');
      }
      if (dto.status === 'confirmed' && booking.status === 'quoted' && booking.estimatedDurationMinutes == null) {
        throw new BadRequestException('Debes indicar la duración estimada antes de confirmar la cotización');
      }

      const statusChanged = booking.status !== dto.status;
      if (statusChanged && dto.status === 'rejected' && !dto.rejectionReason?.trim()) {
        throw new BadRequestException('Debes indicar el motivo de rechazo');
      }
      if (statusChanged && dto.status === 'cancelled' && !dto.cancellationReason?.trim()) {
        throw new BadRequestException('Debes indicar el motivo de cancelación');
      }

      const effectiveQuotedPrice = dto.quotedPrice !== undefined
        ? dto.quotedPrice
        : booking.quotedPrice == null ? undefined : Number(booking.quotedPrice);
      const effectiveDepositAmount = dto.depositAmount !== undefined
        ? dto.depositAmount
        : booking.depositAmount == null ? undefined : Number(booking.depositAmount);
      if (effectiveDepositAmount !== undefined && effectiveQuotedPrice === undefined) {
        throw new BadRequestException('Debes indicar el precio cotizado antes de definir un depósito');
      }
      if (effectiveDepositAmount !== undefined && effectiveQuotedPrice !== undefined
        && Math.round(effectiveDepositAmount * 100) > Math.round(effectiveQuotedPrice * 100)) {
        throw new BadRequestException('El depósito no puede superar el precio cotizado');
      }

      if (dto.status === 'confirmed' && statusChanged) {
        const staffMember = await manager.getRepository(StaffMember).findOne({
          where: { id: booking.artistRef.id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!staffMember) throw new NotFoundException('El artista de la solicitud ya no existe');

        const sameDayBookings = await bookings.find({
          where: { artistRef: { id: booking.artistRef.id }, date: booking.date },
          lock: { mode: 'pessimistic_write' },
        });
        const requestedStart = this.minutes(booking.time);
        const requestedDuration = booking.estimatedDurationMinutes ?? 60;
        const overlaps = sameDayBookings.some((existing) => {
          if (existing.id === booking.id || existing.status === 'cancelled' || existing.status === 'rejected') return false;
          const existingStart = this.minutes(existing.time);
          const existingDuration = existing.estimatedDurationMinutes ?? 60;
          return requestedStart < existingStart + existingDuration
            && existingStart < requestedStart + requestedDuration;
        });
        if (overlaps) {
          throw new ConflictException('El horario ya está ocupado por otra solicitud de este artista');
        }
      }

      booking.status = dto.status;
      if (dto.status === 'cancelled' && statusChanged) booking.cancelledAt = new Date();
      booking.updatedById = updatedById;
      if (dto.quotedPrice !== undefined) booking.quotedPrice = dto.quotedPrice.toFixed(2);
      if (dto.depositAmount !== undefined) booking.depositAmount = dto.depositAmount.toFixed(2);
      if (dto.estimatedDurationMinutes !== undefined) {
        booking.estimatedDurationMinutes = dto.estimatedDurationMinutes;
      }
      if (dto.adminNotes !== undefined) booking.adminNotes = dto.adminNotes;
      if (dto.rejectionReason !== undefined) booking.rejectionReason = dto.rejectionReason.trim();
      if (dto.cancellationReason !== undefined) booking.cancellationReason = dto.cancellationReason.trim();
      return { booking: await bookings.save(booking), statusChanged };
    });

    if (result.statusChanged) await this.notifications.notifyStatusChange(result.booking);
    return result.booking;
  }
}
