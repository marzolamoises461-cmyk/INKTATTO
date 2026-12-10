const DEFAULTS = {
  PORT: '3001',
  DB_PORT: '3306',
  JWT_EXPIRATION: '3600',
  CORS_ORIGIN: 'http://localhost:3000',
};

function requiredString(config: Record<string, unknown>, key: string): string {
  const value = config[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`La variable de entorno ${key} es obligatoria.`);
  }
  return value.trim();
}

function positiveInteger(value: unknown, key: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`La variable de entorno ${key} debe ser un entero positivo.`);
  }
  return parsed;
}

export function validateEnvironment(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const dbHost = requiredString(config, 'DB_HOST');
  const dbUsername = requiredString(config, 'DB_USERNAME');
  const dbPassword = requiredString(config, 'DB_PASSWORD');
  const dbDatabase = requiredString(config, 'DB_DATABASE');
  const jwtSecret = requiredString(config, 'JWT_SECRET');

  if (jwtSecret.length < 32 || /replace_with|change_me|secret_here/i.test(jwtSecret)) {
    throw new Error('JWT_SECRET debe ser una clave aleatoria de al menos 32 caracteres.');
  }

  const port = positiveInteger(config.PORT ?? DEFAULTS.PORT, 'PORT');
  if (port > 65535) throw new Error('PORT debe estar entre 1 y 65535.');

  const dbPort = positiveInteger(config.DB_PORT ?? DEFAULTS.DB_PORT, 'DB_PORT');
  if (dbPort > 65535) throw new Error('DB_PORT debe estar entre 1 y 65535.');

  const jwtExpiration = positiveInteger(
    config.JWT_EXPIRATION ?? DEFAULTS.JWT_EXPIRATION,
    'JWT_EXPIRATION',
  );

  const mailKeys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD', 'MAIL_FROM', 'MAIL_STUDIO_EMAIL'];
  const configuredMailKeys = mailKeys.filter((key) => {
    const value = config[key];
    return typeof value === 'string' && value.trim().length > 0;
  });
  if (configuredMailKeys.length > 0 && configuredMailKeys.length !== mailKeys.length) {
    throw new Error('Configura todas las variables SMTP y MAIL para habilitar notificaciones por correo.');
  }
  if (config.NODE_ENV === 'production' && configuredMailKeys.length === 0) {
    throw new Error('Configura SMTP y MAIL_STUDIO_EMAIL para habilitar notificaciones por correo en producción.');
  }
  if (configuredMailKeys.length > 0) {
    positiveInteger(config.SMTP_PORT, 'SMTP_PORT');
    if (Number(config.SMTP_PORT) > 65535) throw new Error('SMTP_PORT debe estar entre 1 y 65535.');
    if (!['true', 'false'].includes(String(config.SMTP_SECURE).toLowerCase())) {
      throw new Error('SMTP_SECURE debe ser true o false.');
    }
    for (const key of ['MAIL_FROM', 'MAIL_STUDIO_EMAIL']) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(config[key]).trim())) {
        throw new Error(`${key} debe ser una dirección de correo válida.`);
      }
    }
  }

  const cloudinaryKeys = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
  const configuredCloudinaryKeys = cloudinaryKeys.filter((key) => {
    const value = config[key];
    return typeof value === 'string' && value.trim().length > 0;
  });
  if (configuredCloudinaryKeys.length > 0 && configuredCloudinaryKeys.length !== cloudinaryKeys.length) {
    throw new Error('Configura todas las variables CLOUDINARY para habilitar las imágenes de referencia.');
  }
  if (config.NODE_ENV === 'production' && configuredCloudinaryKeys.length === 0) {
    throw new Error('Configura las variables CLOUDINARY para habilitar imágenes de citas en producción.');
  }

  const wompiKeys = ['WOMPI_PUBLIC_KEY', 'WOMPI_INTEGRITY_SECRET', 'WOMPI_EVENTS_SECRET'];
  const configuredWompiKeys = wompiKeys.filter((key) => {
    const value = config[key];
    return typeof value === 'string' && value.trim().length > 0;
  });
  if (configuredWompiKeys.length > 0 && configuredWompiKeys.length !== wompiKeys.length) {
    throw new Error('Configura WOMPI_PUBLIC_KEY, WOMPI_INTEGRITY_SECRET y WOMPI_EVENTS_SECRET juntas.');
  }
  if (config.NODE_ENV === 'production' && configuredWompiKeys.length === 0) {
    throw new Error('Configura las credenciales de Wompi para habilitar pagos de anticipos en producción.');
  }
  if (configuredWompiKeys.length === wompiKeys.length) {
    const publicKey = String(config.WOMPI_PUBLIC_KEY).trim();
    if (!/^(pub_test_|pub_prod_)[A-Za-z0-9]+$/.test(publicKey)) {
      throw new Error('WOMPI_PUBLIC_KEY debe ser una llave pública de sandbox o producción.');
    }
    if (config.WOMPI_REDIRECT_URL) {
      let redirectUrl: URL;
      try {
        redirectUrl = new URL(String(config.WOMPI_REDIRECT_URL).trim());
      } catch {
        throw new Error('WOMPI_REDIRECT_URL debe ser una URL válida.');
      }
      if (!['http:', 'https:'].includes(redirectUrl.protocol)) {
        throw new Error('WOMPI_REDIRECT_URL solo admite HTTP o HTTPS.');
      }
      if (config.NODE_ENV === 'production' && redirectUrl.protocol !== 'https:') {
        throw new Error('WOMPI_REDIRECT_URL debe usar HTTPS en producción.');
      }
    }
  }

  const corsOrigins = String(config.CORS_ORIGIN ?? DEFAULTS.CORS_ORIGIN)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => {
      if (origin === '*') {
        throw new Error('CORS_ORIGIN no puede permitir todos los orígenes (*).');
      }
      let parsed: URL;
      try {
        parsed = new URL(origin);
      } catch {
        throw new Error('Cada origen de CORS_ORIGIN debe ser una URL válida.');
      }
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error('CORS_ORIGIN solo admite orígenes HTTP o HTTPS.');
      }
      return parsed.origin;
    });

  if (corsOrigins.length === 0) {
    throw new Error('CORS_ORIGIN debe contener al menos un origen permitido.');
  }

  return {
    ...config,
    DB_HOST: dbHost,
    DB_USERNAME: dbUsername,
    DB_PASSWORD: dbPassword,
    DB_DATABASE: dbDatabase,
    JWT_SECRET: jwtSecret,
    PORT: String(port),
    DB_PORT: String(dbPort),
    JWT_EXPIRATION: String(jwtExpiration),
    CORS_ORIGIN: corsOrigins.join(','),
    ...(configuredMailKeys.length > 0
      ? {
          SMTP_HOST: String(config.SMTP_HOST).trim(),
          SMTP_PORT: String(Number(config.SMTP_PORT)),
          SMTP_SECURE: String(config.SMTP_SECURE).toLowerCase(),
          SMTP_USER: String(config.SMTP_USER).trim(),
          SMTP_PASSWORD: String(config.SMTP_PASSWORD),
          MAIL_FROM: String(config.MAIL_FROM).trim(),
          MAIL_STUDIO_EMAIL: String(config.MAIL_STUDIO_EMAIL).trim(),
        }
      : {}),
    ...(configuredCloudinaryKeys.length > 0
      ? {
          CLOUDINARY_CLOUD_NAME: String(config.CLOUDINARY_CLOUD_NAME).trim(),
          CLOUDINARY_API_KEY: String(config.CLOUDINARY_API_KEY).trim(),
          CLOUDINARY_API_SECRET: String(config.CLOUDINARY_API_SECRET),
        }
      : {}),
    ...(configuredWompiKeys.length > 0
      ? {
          WOMPI_PUBLIC_KEY: String(config.WOMPI_PUBLIC_KEY).trim(),
          WOMPI_INTEGRITY_SECRET: String(config.WOMPI_INTEGRITY_SECRET).trim(),
          WOMPI_EVENTS_SECRET: String(config.WOMPI_EVENTS_SECRET).trim(),
          ...(config.WOMPI_REDIRECT_URL
            ? { WOMPI_REDIRECT_URL: String(config.WOMPI_REDIRECT_URL).trim() }
            : {}),
        }
      : {}),
  };
}
