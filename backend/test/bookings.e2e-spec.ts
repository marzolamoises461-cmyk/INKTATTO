import { ConflictException, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { BookingsController } from '../src/bookings/bookings.controller';
import { BookingsService } from '../src/bookings/bookings.service';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { MAX_BOOKING_IMAGE_SIZE } from '../src/bookings/booking-images-storage.service';

describe('Booking image upload and reference access contract', () => {
  let app: INestApplication;
  const bookingsService = Object.assign(Object.create(BookingsService.prototype), {
    create: jest.fn().mockResolvedValue({ id: 21 }),
    updateStatus: jest.fn().mockRejectedValue(
      new ConflictException('El horario ya está ocupado por otra solicitud de este artista'),
    ),
    bookings: {
      findOne: jest.fn().mockResolvedValue({
        id: 10,
        user: { id: 5 },
        images: [{
          id: 21,
          url: 'https://res.cloudinary.com/test/image/authenticated/v1/inktattoo/bookings/a.png',
        }],
      }),
    },
    imageStorage: {
      createSignedUrl: jest.fn().mockReturnValue('https://signed.example/reference.png'),
    },
  });
  const validBooking = {
    artistId: '1',
    date: '2027-01-15',
    time: '10:00',
    bodyArea: 'Brazo',
    size: 'Mediano',
    idea: 'Diseño de prueba suficientemente largo',
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [BookingsController],
      providers: [{ provide: BookingsService, useValue: bookingsService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
      canActivate: (context: { switchToHttp: () => { getRequest: () => {
        headers: Record<string, string | undefined>;
        user?: { id: number; role: 'user' | 'admin' };
      } } }) => {
        const req = context.switchToHttp().getRequest();
        req.user = {
          id: Number(req.headers['x-test-user-id'] ?? 5),
          role: req.headers['x-test-role'] === 'admin' ? 'admin' : 'user',
        };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }));
    await app.init();
  });

  beforeEach(() => {
    bookingsService.create.mockClear();
    bookingsService.updateStatus.mockClear();
    bookingsService.bookings.findOne.mockClear();
    bookingsService.imageStorage.createSignedUrl.mockClear();
  });
  afterAll(async () => app.close());

  it('accepts an authenticated booking with a valid PNG reference image', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/bookings')
      .field(validBooking)
      .attach('referenceImages', Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/r4sAAAAASUVORK5CYII=',
        'base64',
      ), {
        filename: 'reference.png',
        contentType: 'image/png',
      });
    expect(response.status).toBe(201);
    expect(response.body.id).toBe(21);

    expect(bookingsService.create).toHaveBeenCalledWith(
      expect.objectContaining({ id: 5 }),
      expect.objectContaining({ artistId: 1 }),
      expect.arrayContaining([expect.objectContaining({ mimetype: 'image/png' })]),
    );
  });

  it('rejects a booking without a reference image', async () => {
    await request(app.getHttpServer())
      .post('/api/bookings')
      .field(validBooking)
      .expect(400);

    expect(bookingsService.create).not.toHaveBeenCalled();
  });

  it('rejects a reference image with an unsupported file type', async () => {
    await request(app.getHttpServer())
      .post('/api/bookings')
      .field(validBooking)
      .attach('referenceImages', Buffer.from('GIF89a'), {
        filename: 'reference.gif',
        contentType: 'image/gif',
      })
      .expect(400);

    expect(bookingsService.create).not.toHaveBeenCalled();
  });

  it('rejects a reference image larger than 5 MB with HTTP 400', async () => {
    const oversizedImage = Buffer.alloc(MAX_BOOKING_IMAGE_SIZE + 1);
    oversizedImage.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    await request(app.getHttpServer())
      .post('/api/bookings')
      .field(validBooking)
      .attach('referenceImages', oversizedImage, {
        filename: 'reference.png',
        contentType: 'image/png',
      })
      .expect(400);

    expect(bookingsService.create).not.toHaveBeenCalled();
  });

  it('lets the booking owner access a signed reference image URL', async () => {
    await request(app.getHttpServer())
      .get('/api/bookings/10/images/21/url')
      .set('x-test-user-id', '5')
      .expect(200)
      .expect(({ body }) => expect(body.url).toBe('https://signed.example/reference.png'));
  });

  it('returns 403 when a different customer requests the image URL', async () => {
    await request(app.getHttpServer())
      .get('/api/bookings/10/images/21/url')
      .set('x-test-user-id', '99')
      .expect(403);

    expect(bookingsService.imageStorage.createSignedUrl).not.toHaveBeenCalled();
  });

  it('lets an administrator access a signed reference image URL', async () => {
    await request(app.getHttpServer())
      .get('/api/bookings/10/images/21/url')
      .set('x-test-user-id', '99')
      .set('x-test-role', 'admin')
      .expect(200)
      .expect(({ body }) => expect(body.url).toBe('https://signed.example/reference.png'));
  });

  it('returns 409 when an administrator confirms an overlapping booking', async () => {
    await request(app.getHttpServer())
      .patch('/api/bookings/11/status')
      .set('x-test-user-id', '99')
      .set('x-test-role', 'admin')
      .send({ status: 'confirmed' })
      .expect(409);

    expect(bookingsService.updateStatus).toHaveBeenCalledWith(
      11,
      expect.objectContaining({ status: 'confirmed' }),
      99,
    );
  });
});
