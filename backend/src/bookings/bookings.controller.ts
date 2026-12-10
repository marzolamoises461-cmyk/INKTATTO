import {
  ArgumentsHost,
  BadRequestException,
  Body,
  Catch,
  Controller,
  ExceptionFilter,
  FileValidator,
  Get,
  HttpStatus,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  ParseIntPipe,
  PayloadTooLargeException,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { User } from '../user/entities/user.entity';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { CancelBookingDto } from './dto/cancel-booking.dto';
import { UpdateBookingStatusDto } from './dto/update-booking-status.dto';
import { Booking } from './entities/booking.entity';
import {
  hasSupportedBookingImageSignature,
  MAX_BOOKING_IMAGE_SIZE,
} from './booking-images-storage.service';
import { AdminBookingsQueryDto } from './dto/admin-bookings-query.dto';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

@Catch(PayloadTooLargeException)
class BookingImageSizeExceptionFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    response
      .status(HttpStatus.BAD_REQUEST)
      .json(new BadRequestException('Cada imagen debe pesar como máximo 5 MB').getResponse());
  }
}

class BookingImageTypeValidator extends FileValidator<{ message: string }, Express.Multer.File> {
  isValid(file?: Express.Multer.File): boolean {
    return file !== undefined && hasSupportedBookingImageSignature(file);
  }

  buildErrorMessage(): string {
    return this.validationOptions.message;
  }
}

@Controller('bookings')
@ApiTags('bookings')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  @UseFilters(new BookingImageSizeExceptionFilter())
  @UseInterceptors(FilesInterceptor('referenceImages', 5, {
    limits: { fileSize: MAX_BOOKING_IMAGE_SIZE, files: 5 },
  }))
  create(
    @GetUser() user: User,
    @Body() dto: CreateBookingDto,
    @UploadedFiles(new ParseFilePipe({
      fileIsRequired: true,
      validators: [
        new MaxFileSizeValidator({
          maxSize: MAX_BOOKING_IMAGE_SIZE,
          message: 'Cada imagen debe pesar como máximo 5 MB',
        }),
        new BookingImageTypeValidator({ message: 'Las imágenes deben ser JPEG, PNG o WebP' }),
      ],
    })) files: Express.Multer.File[] = [],
  ): Promise<Booking> {
    return this.bookings.create(user, dto, files);
  }

  @Get('mine')
  findMine(@GetUser() user: User): Promise<Booking[]> {
    return this.bookings.findMine(user.id);
  }

  @Get(':bookingId/images/:imageId/url')
  getReferenceImageUrl(
    @Param('bookingId', ParseIntPipe) bookingId: number,
    @Param('imageId', ParseIntPipe) imageId: number,
    @GetUser() user: User,
  ): Promise<{ url: string }> {
    return this.bookings.getReferenceImageUrl(bookingId, imageId, user);
  }

  @Patch(':id/cancel')
  cancelMine(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CancelBookingDto,
    @GetUser() user: User,
  ): Promise<Booking> {
    return this.bookings.cancelMine(id, user, dto.cancellationReason);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  findAll(@Query() query: AdminBookingsQueryDto) {
    return this.bookings.findAll(query);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateBookingStatusDto,
    @GetUser() user: User,
  ): Promise<Booking> {
    return this.bookings.updateStatus(id, dto, user.id);
  }
}

@Controller('availability')
export class BookingAvailabilityController {
  constructor(private readonly bookings: BookingsService) {}

  @Get('artists/:artistId')
  getArtistAvailability(
    @Param('artistId', ParseIntPipe) artistId: number,
    @Query('date') date: string,
  ) {
    return this.bookings.getAvailability(artistId, date);
  }
}

@Controller('staff')
export class StaffAvailabilityController {
  constructor(private readonly bookings: BookingsService) {}

  @Get(':id/availability')
  getStaffAvailability(
    @Param('id', ParseIntPipe) id: number,
    @Query('date') date: string,
  ) {
    return this.bookings.getAvailabilityBlocks(id, date);
  }
}
