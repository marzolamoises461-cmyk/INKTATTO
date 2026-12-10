import { ClassSerializerInterceptor, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory, Reflector } from '@nestjs/core';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.use(helmet());
  app.use(json({ limit: '6mb' }));
  app.use(urlencoded({ extended: true, limit: '6mb' }));
  const config = app.get(ConfigService);
  app.setGlobalPrefix('api');

  const corsOrigins = config.getOrThrow<string>('CORS_ORIGIN')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({ origin: corsOrigins });

  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }));
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  if (config.get<string>('NODE_ENV') !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('INKTATTO API')
      .setDescription('API para autenticación, catálogo, reservas, personal y contacto.')
      .setVersion('1.0')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', in: 'header' },
        'JWT',
      )
      .addTag('auth', 'Registro, inicio de sesión y perfil')
      .addTag('users', 'Administración de usuarios')
      .addTag('catalog', 'Catálogo y favoritos')
      .addTag('bookings', 'Solicitudes y disponibilidad')
      .addTag('staff', 'Personal, horarios y ausencias')
      .addTag('contact', 'Formulario de contacto')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      jsonDocumentUrl: 'api/docs-json',
      yamlDocumentUrl: 'api/docs-yaml',
      swaggerOptions: { persistAuthorization: true },
    });
  }

  const port = Number(config.getOrThrow<string>('PORT'));
  await app.listen(port, '0.0.0.0');
}

void bootstrap();
