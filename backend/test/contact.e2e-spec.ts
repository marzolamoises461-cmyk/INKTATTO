import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { ContactController } from '../src/contact/contact.controller';
import { ContactService } from '../src/contact/contact.service';

describe('Contact endpoint (e2e contract)', () => {
  let app: INestApplication;
  const contactService = {
    create: jest.fn().mockResolvedValue({ id: 21, notificationSent: true }),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 5 }])],
      controllers: [ContactController],
      providers: [{ provide: ContactService, useValue: contactService }],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }));
    await app.init();
  });

  afterAll(async () => app.close());

  it('accepts and validates a contact message', async () => {
    await request(app.getHttpServer())
      .post('/api/contact')
      .send({
        name: 'Cliente',
        email: 'cliente@ejemplo.com',
        message: 'Quiero consultar por un diseño.',
      })
      .expect(201)
      .expect(({ body }) => {
        expect(body).toEqual({ id: 21, notificationSent: true });
      });

    expect(contactService.create).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Cliente',
      email: 'cliente@ejemplo.com',
      message: 'Quiero consultar por un diseño.',
    }));
  });

  it('rejects invalid contact data and unknown fields', async () => {
    await request(app.getHttpServer())
      .post('/api/contact')
      .send({
        name: 'Cliente',
        email: 'invalid',
        message: 'Corto',
        extra: 'not allowed',
      })
      .expect(400);

    expect(contactService.create).toHaveBeenCalledTimes(1);
  });
});
