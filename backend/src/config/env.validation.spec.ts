import { validateEnvironment } from './env.validation';

const validEnvironment = () => ({
  DB_HOST: '127.0.0.1',
  DB_USERNAME: 'inktatto_app',
  DB_PASSWORD: 'local-test-password',
  DB_DATABASE: 'inktatto_db',
  JWT_SECRET: 'a-random-test-secret-with-more-than-32-characters',
});

describe('validateEnvironment', () => {
  it('applies safe defaults and normalizes configured CORS origins', () => {
    const result = validateEnvironment({
      ...validEnvironment(),
      CORS_ORIGIN: 'http://localhost:3000/, https://inktatto.example',
    });

    expect(result.PORT).toBe('3001');
    expect(result.DB_PORT).toBe('3306');
    expect(result.JWT_EXPIRATION).toBe('3600');
    expect(result.CORS_ORIGIN).toBe('http://localhost:3000,https://inktatto.example');
  });

  it('requires database credentials and a strong JWT secret', () => {
    expect(() => validateEnvironment({
      ...validEnvironment(),
      DB_PASSWORD: '',
    })).toThrow('DB_PASSWORD es obligatoria');

    expect(() => validateEnvironment({
      ...validEnvironment(),
      JWT_SECRET: 'short',
    })).toThrow('JWT_SECRET debe ser una clave aleatoria');
  });

  it('rejects wildcard CORS and invalid ports', () => {
    expect(() => validateEnvironment({
      ...validEnvironment(),
      CORS_ORIGIN: '*',
    })).toThrow('CORS_ORIGIN no puede permitir todos los orígenes');

    expect(() => validateEnvironment({
      ...validEnvironment(),
      DB_PORT: '70000',
    })).toThrow('DB_PORT debe estar entre 1 y 65535');
  });

  it('requires complete SMTP settings and validates the notification recipients', () => {
    expect(() => validateEnvironment({
      ...validEnvironment(),
      SMTP_HOST: 'smtp.example.com',
    })).toThrow('Configura todas las variables SMTP y MAIL');

    expect(() => validateEnvironment({
      ...validEnvironment(),
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'mailer@example.com',
      SMTP_PASSWORD: 'smtp-password',
      MAIL_FROM: 'mailer@example.com',
      MAIL_STUDIO_EMAIL: 'not-an-email',
    })).toThrow('MAIL_STUDIO_EMAIL debe ser una dirección');
  });

  it('requires SMTP configuration in production', () => {
    expect(() => validateEnvironment({
      ...validEnvironment(),
      NODE_ENV: 'production',
    })).toThrow('Configura SMTP y MAIL_STUDIO_EMAIL');
  });

  it('requires complete Cloudinary credentials when image storage is configured', () => {
    expect(() => validateEnvironment({
      ...validEnvironment(),
      CLOUDINARY_CLOUD_NAME: 'inktatto',
    })).toThrow('Configura todas las variables CLOUDINARY');
  });

  it('requires all Wompi keys together and validates the public key', () => {
    expect(() => validateEnvironment({
      ...validEnvironment(),
      WOMPI_PUBLIC_KEY: 'pub_test_sample',
    })).toThrow('Configura WOMPI_PUBLIC_KEY, WOMPI_INTEGRITY_SECRET y WOMPI_EVENTS_SECRET juntas');

    expect(() => validateEnvironment({
      ...validEnvironment(),
      WOMPI_PUBLIC_KEY: 'invalid',
      WOMPI_INTEGRITY_SECRET: 'integrity',
      WOMPI_EVENTS_SECRET: 'events',
    })).toThrow('WOMPI_PUBLIC_KEY debe ser una llave pública');
  });
});
