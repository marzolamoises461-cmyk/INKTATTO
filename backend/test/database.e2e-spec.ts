import { ClassSerializerInterceptor, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Reflector } from '@nestjs/core';
import * as bcrypt from 'bcrypt';
import { Repository, In } from 'typeorm';
import request from 'supertest';
import { User } from '../src/user/entities/user.entity';
import { StaffMember } from '../src/staff/entities/staff-member.entity';
import { StaffSchedule } from '../src/staff/entities/staff-schedule.entity';
import { BookingImagesStorageService } from '../src/bookings/booking-images-storage.service';

const runDatabaseE2e = process.env.RUN_DB_E2E === 'true';

(runDatabaseE2e ? describe : describe.skip)('API real con MySQL (integration e2e)', () => {
  let app: INestApplication | null = null;
  let users: Repository<User> | null = null;
  let staffMembers: Repository<StaffMember> | null = null;
  let staffSchedules: Repository<StaffSchedule> | null = null;
  let artistId = 0;
  let customerId = 0;
  let adminId = 0;
  let customerToken = '';
  let secondCustomerToken = '';
  let adminToken = '';
  let bookingId = 0;
  let cancellableBookingId = 0;
  let overlappingBookingId = 0;

  const suffix = `${Date.now()}-${process.pid}`;
  const referencePng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/r4sAAAAASUVORK5CYII=',
    'base64',
  );
  const customerEmail = `cliente-${suffix}@inktatto.test`;
  const secondEmail = `cliente-dos-${suffix}@inktatto.test`;
  const adminEmail = `admin-${suffix}@inktatto.test`;
  const password = 'TestPassword-2026!';

  beforeAll(async () => {
    const database = process.env.DB_DATABASE ?? '';
    if (!/_test$/i.test(database)) {
      throw new Error(
        'Las pruebas MySQL reales solo pueden ejecutarse contra una base cuyo nombre termine en _test. No uses inktatto_db.',
      );
    }

    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(BookingImagesStorageService)
      .useValue({
        upload: jest.fn(async (files: Express.Multer.File[]) => files.map((file, index) => ({
          url: `https://res.cloudinary.com/test/image/authenticated/v1/inktattoo/bookings/${suffix}-${index}.png`,
          publicId: `inktattoo/bookings/${suffix}-${index}`,
          mimeType: file.mimetype,
          sizeBytes: file.size,
        }))),
        delete: jest.fn().mockResolvedValue(undefined),
        createSignedUrl: jest.fn((url: string) => `https://signed.example/${url}`),
      })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();

    users = app.get<Repository<User>>(getRepositoryToken(User));
    staffMembers = app.get<Repository<StaffMember>>(getRepositoryToken(StaffMember));
    staffSchedules = app.get<Repository<StaffSchedule>>(getRepositoryToken(StaffSchedule));
    const artist = await staffMembers.create({
      name: `Artista de pruebas ${suffix}`,
      specialty: 'Pruebas',
      isActive: true,
    });
    const savedArtist = await staffMembers.save(artist);
    artistId = savedArtist.id;
    await staffSchedules.save(Array.from({ length: 7 }, (_, dayOfWeek) => staffSchedules!.create({
      staffMember: savedArtist,
      dayOfWeek,
      startTime: '09:00',
      endTime: '18:00',
    })));
    const admin = users!.create({
      email: adminEmail,
      password: await bcrypt.hash(password, 10),
      fullName: 'Administrador de pruebas',
      role: 'admin',
      isActive: true,
    });
    adminId = (await users!.save(admin)).id;
  });

  afterAll(async () => {
    if (users) {
      await users.delete({ email: In([customerEmail, secondEmail, adminEmail]) });
    }
    if (staffMembers && artistId) await staffMembers.delete({ id: artistId });
    if (app) await app.close();
  });

  it('rechaza rutas protegidas sin token', async () => {
    await request(app!.getHttpServer()).get('/api/bookings/mine').expect(401);
    await request(app!.getHttpServer()).get('/api/users').expect(401);
  });

  it('registra clientes sin permitir autoasignarse el rol admin', async () => {
    const registration = await request(app!.getHttpServer())
      .post('/api/auth/register')
      .send({ email: customerEmail, password, fullName: 'Cliente de pruebas' })
      .expect(201);

    customerToken = registration.body.token;
    customerId = registration.body.user.id;
    expect(registration.body.user.role).toBe('user');
    expect(registration.body.user).not.toHaveProperty('password');

    await request(app!.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: `escalamiento-${suffix}@inktatto.test`,
        password,
        fullName: 'Intento de escalamiento',
        role: 'admin',
      })
      .expect(400);

    const login = await request(app!.getHttpServer())
      .post('/api/auth/login')
      .send({ email: customerEmail, password })
      .expect(200);
    expect(login.body.token).toBeTruthy();

    const profile = await request(app!.getHttpServer())
      .get('/api/auth/profile')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(profile.body.user.email).toBe(customerEmail);
    expect(profile.body.user).not.toHaveProperty('password');
  });

  it('limita las reservas al propietario y respeta el estado pendiente', async () => {
    const second = await request(app!.getHttpServer())
      .post('/api/auth/register')
      .send({ email: secondEmail, password, fullName: 'Segundo cliente' })
      .expect(201);
    secondCustomerToken = second.body.token;

    await request(app!.getHttpServer())
      .get(`/api/staff/${artistId}/availability?date=2099-12-31`)
      .expect(200)
      .expect(({ body }) => expect(body.blocks).toEqual([
        { startTime: '09:00', endTime: '18:00' },
      ]));

    const created = await request(app!.getHttpServer())
      .post('/api/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .field({
        artistId,
        date: '2099-12-31',
        time: '10:00',
        bodyArea: 'Brazo',
        size: 'Mediano',
        idea: 'Diseño de prueba para validar la persistencia real en MySQL.',
      })
      .attach('referenceImages', referencePng, {
        filename: 'reference.png',
        contentType: 'image/png',
      })
      .expect(201);

    bookingId = created.body.id;
    expect(created.body.status).toBe('pending');
    expect(created.body.artistId).toBe(artistId);
    expect(created.body.artistRef).toMatchObject({ id: artistId, name: `Artista de pruebas ${suffix}` });
    expect(created.body).not.toHaveProperty('artist');

    const cancellable = await request(app!.getHttpServer())
      .post('/api/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .field({
        artistId,
        date: '2099-12-31',
        time: '12:00',
        bodyArea: 'Pierna',
        size: 'Pequeño',
        idea: 'Diseño adicional para validar la cancelación del propietario.',
      })
      .attach('referenceImages', referencePng, {
        filename: 'reference.png',
        contentType: 'image/png',
      })
      .expect(201);
    cancellableBookingId = cancellable.body.id;

    await request(app!.getHttpServer())
      .get(`/api/staff/${artistId}/availability?date=2099-12-31`)
      .expect(200)
      .expect(({ body }) => expect(body.blocks).toEqual([
        { startTime: '09:00', endTime: '10:00' },
        { startTime: '11:00', endTime: '12:00' },
        { startTime: '13:00', endTime: '18:00' },
      ]));

    const overlapping = await request(app!.getHttpServer())
      .post('/api/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .field({
        artistId,
        date: '2099-12-31',
        time: '11:00',
        bodyArea: 'Hombro',
        size: 'Pequeño',
        idea: 'Reserva para probar el conflicto al confirmar una duración larga.',
      })
      .attach('referenceImages', referencePng, {
        filename: 'reference.png',
        contentType: 'image/png',
      })
      .expect(201);
    overlappingBookingId = overlapping.body.id;

    const mine = await request(app!.getHttpServer())
      .get('/api/bookings/mine')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(mine.body.map((item: { id: number }) => item.id)).toContain(bookingId);

    await request(app!.getHttpServer())
      .patch(`/api/bookings/${cancellableBookingId}/cancel`)
      .set('Authorization', `Bearer ${secondCustomerToken}`)
      .send({ cancellationReason: 'Solicitud de prueba ajena.' })
      .expect(403);

    await request(app!.getHttpServer())
      .patch(`/api/bookings/${cancellableBookingId}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ cancellationReason: 'No podré asistir.' })
      .expect(200)
      .expect(({ body }) => {
        expect(body.status).toBe('cancelled');
        expect(body.cancelledAt).toBeTruthy();
        expect(body.updatedById).toBe(customerId);
      });

    await request(app!.getHttpServer())
      .patch(`/api/bookings/${cancellableBookingId}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ cancellationReason: 'Intento de cancelar nuevamente.' })
      .expect(403);
  });

  it('permite al admin gestionar usuarios y reservas sin exponer contraseñas', async () => {
    const login = await request(app!.getHttpServer())
      .post('/api/auth/login')
      .send({ email: adminEmail, password })
      .expect(200);
    adminToken = login.body.token;

    await request(app!.getHttpServer())
      .get('/api/users')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get(`/api/staff/${artistId}/schedules`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get(`/api/staff/${artistId}/schedules`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
      .expect(({ body }) => expect(body).toHaveLength(7));

    const vacation = await request(app!.getHttpServer())
      .post(`/api/staff/${artistId}/time-off`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        startDate: '2099-12-31',
        endDate: '2099-12-31',
        type: 'vacation',
        reason: 'Prueba de integración',
      })
      .expect(201);

    await request(app!.getHttpServer())
      .get(`/api/availability/artists/${artistId}?date=2099-12-31`)
      .expect(200)
      .expect(({ body }) => expect(body.slots.every((slot: { available: boolean }) => !slot.available)).toBe(true));

    await request(app!.getHttpServer())
      .delete(`/api/staff/${artistId}/time-off/${vacation.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const userList = await request(app!.getHttpServer())
      .get('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(userList.body.some((user: { email: string }) => user.email === customerEmail)).toBe(true);
    expect(userList.body.every((user: { password?: string }) => !('password' in user))).toBe(true);

    await request(app!.getHttpServer())
      .get('/api/bookings')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
      .expect(({ body }) => {
        const booking = body.find((item: { id: number }) => item.id === bookingId);
        expect(booking).toBeTruthy();
        expect(booking.user).not.toHaveProperty('password');
      });

    await request(app!.getHttpServer())
      .patch(`/api/bookings/${bookingId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'quoted',
        quotedPrice: 250.5,
        depositAmount: 75,
        estimatedDurationMinutes: 120,
        adminNotes: 'Cotización de prueba.',
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body.status).toBe('quoted');
        expect(body.quotedPrice).toBe('250.50');
        expect(body.depositAmount).toBe('75.00');
        expect(body.estimatedDurationMinutes).toBe(120);
        expect(body.adminNotes).toBe('Cotización de prueba.');
        expect(body.updatedById).toBe(adminId);
        expect(body.updatedAt).toBeTruthy();
        expect(body.cancelledAt).toBeNull();
      });

    await request(app!.getHttpServer())
      .patch(`/api/bookings/${bookingId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'confirmed' })
      .expect(409);

    await request(app!.getHttpServer())
      .patch(`/api/bookings/${overlappingBookingId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'cancelled', cancellationReason: 'Cambio de disponibilidad.' })
      .expect(200)
      .expect(({ body }) => {
        expect(body.status).toBe('cancelled');
        expect(body.cancelledAt).toBeTruthy();
        expect(body.updatedById).toBe(adminId);
      });

    await request(app!.getHttpServer())
      .patch(`/api/bookings/${bookingId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'confirmed' })
      .expect(200)
      .expect(({ body }) => expect(body.status).toBe('confirmed'));

    await request(app!.getHttpServer())
      .patch(`/api/bookings/${bookingId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'completed' })
      .expect(200)
      .expect(({ body }) => expect(body.status).toBe('completed'));
  });

  it('invalida el token cuando la cuenta se desactiva', async () => {
    await users!.update({ email: customerEmail }, { isActive: false });

    await request(app!.getHttpServer())
      .get('/api/auth/profile')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(401);
  });
});
