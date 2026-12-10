import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';

describe('Auth endpoints (e2e contract)', () => {
  let app: INestApplication;
  const authService = {
    register: jest.fn().mockResolvedValue({
      token: 'token',
      user: { id: 1, email: 'a@b.com', fullName: 'Test', role: 'user' },
    }),
    login: jest.fn().mockResolvedValue({
      token: 'token',
      user: { id: 1, email: 'a@b.com', fullName: 'Test', role: 'user' },
    }),
    requestPasswordReset: jest.fn().mockResolvedValue({ message: 'Si el correo está asociado a una cuenta activa, recibirás instrucciones para restablecer la contraseña.' }),
    resetPassword: jest.fn().mockResolvedValue({ message: 'La contraseña fue restablecida correctamente.' }),
    changePassword: jest.fn().mockResolvedValue({ message: 'La contraseña fue actualizada correctamente.' }),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 5 }])],
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: { switchToHttp: () => { getRequest: () => { user?: { id: number } } } }) => {
          context.switchToHttp().getRequest().user = { id: 1 };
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

  afterAll(async () => app.close());

  it('registers a user and returns a token (201 Created)', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'a@b.com', password: 'secret123', fullName: 'Test' })
      .expect(201)
      .expect(({ body }) => {
        expect(body.token).toBe('token');
        expect(body.user).not.toHaveProperty('password');
      });
  });

  it('rejects malformed email and unknown fields', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'bad', password: 'secret123', fullName: 'Test', role: 'admin' })
      .expect(400);
  });

  it('logs in with a valid payload and returns 200 OK', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'secret123' })
      .expect(200)
      .expect(({ body }) => expect(body.token).toBe('token'));
  });

  it('requests a password reset without revealing whether the email exists', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/password/forgot')
      .send({ email: 'a@b.com' })
      .expect(200)
      .expect(({ body }) => expect(body.message).toMatch(/Si el correo está asociado/));

    expect(authService.requestPasswordReset).toHaveBeenCalledWith('a@b.com');
  });

  it('resets the password with a token and protects the current-password route', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/password/reset')
      .send({ token: 'a'.repeat(64), newPassword: 'newpass1' })
      .expect(200);
    await request(app.getHttpServer())
      .patch('/api/auth/password')
      .send({ currentPassword: 'oldpass1', newPassword: 'newpass1' })
      .expect(200);

    expect(authService.resetPassword).toHaveBeenCalledWith('a'.repeat(64), 'newpass1');
    expect(authService.changePassword).toHaveBeenCalledWith(1, 'oldpass1', 'newpass1');
  });

  it('rejects invalid recovery tokens and passwords', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/password/reset')
      .send({ token: 'invalid', newPassword: 'short' })
      .expect(400);
  });

  it('limits login requests to five per minute per IP', async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'a@b.com', password: 'secret123' })
        .expect(200);
    }

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'secret123' })
      .expect(429);
  });

  it('requires eight characters when registering', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'short@b.com', password: 'short12', fullName: 'Test' })
      .expect(400);
  });

  it('requires eight characters for password reset and authenticated changes', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/password/reset')
      .send({ token: 'a'.repeat(64), newPassword: 'short12' })
      .expect(400);
    await request(app.getHttpServer())
      .patch('/api/auth/password')
      .send({ currentPassword: 'current1', newPassword: 'short12' })
      .expect(400);
  });
});
