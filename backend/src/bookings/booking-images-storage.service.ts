import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import { randomUUID } from 'node:crypto';

export const MAX_BOOKING_IMAGES = 5;
export const MAX_BOOKING_IMAGE_SIZE = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function hasSupportedBookingImageSignature(file: Express.Multer.File): boolean {
  if (!ALLOWED_MIME_TYPES.includes(file.mimetype) || !file.buffer) return false;
  const bytes = file.buffer;
  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = bytes.length >= 8
    && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isWebp = bytes.length >= 12
    && bytes.toString('ascii', 0, 4) === 'RIFF'
    && bytes.toString('ascii', 8, 12) === 'WEBP';
  return (file.mimetype === 'image/jpeg' && isJpeg)
    || (file.mimetype === 'image/png' && isPng)
    || (file.mimetype === 'image/webp' && isWebp);
}

export interface StoredBookingImage {
  url: string;
  publicId: string;
  mimeType: string;
  sizeBytes: number;
}

@Injectable()
export class BookingImagesStorageService {
  private readonly logger = new Logger(BookingImagesStorageService.name);
  private readonly configured: boolean;

  constructor(config: ConfigService) {
    const cloudName = config.get<string>('CLOUDINARY_CLOUD_NAME');
    const apiKey = config.get<string>('CLOUDINARY_API_KEY');
    const apiSecret = config.get<string>('CLOUDINARY_API_SECRET');
    this.configured = Boolean(cloudName && apiKey && apiSecret);
    if (this.configured) {
      cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });
    }
  }

  async upload(files: Express.Multer.File[]): Promise<StoredBookingImage[]> {
    if (files.length > MAX_BOOKING_IMAGES) {
      throw new BadRequestException(`Puedes adjuntar hasta ${MAX_BOOKING_IMAGES} imágenes por cita`);
    }
    if (files.length === 0) return [];
    files.forEach((file) => this.validateFile(file));
    if (!this.configured) {
      throw new ServiceUnavailableException('El almacenamiento de imágenes no está configurado');
    }

    const uploaded: StoredBookingImage[] = [];
    try {
      for (const file of files) {
        const stored = await this.uploadBuffer(file.buffer);
        uploaded.push({ ...stored, mimeType: file.mimetype, sizeBytes: file.size });
      }
      return uploaded;
    } catch (error) {
      const details = error instanceof Error ? error.stack : String(error);
      this.logger.error('Falló la carga de imágenes de referencia en Cloudinary.', details);
      await this.delete(uploaded);
      throw new ServiceUnavailableException('No se pudieron guardar las imágenes de referencia');
    }
  }

  async delete(images: StoredBookingImage[]): Promise<void> {
    await Promise.all(images.map(async ({ publicId }) => {
      try {
        await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
      } catch (error) {
        const details = error instanceof Error ? error.stack : String(error);
        this.logger.error('No se pudo eliminar una imagen de cita de Cloudinary.', details);
      }
    }));
  }

  createSignedUrl(storedUrl: string): string {
    const parsedUrl = new URL(storedUrl);
    const path = parsedUrl.pathname.split('/').filter(Boolean);
    const imageSegment = path.findIndex((segment) => segment === 'image');
    if (imageSegment < 0 || path[imageSegment + 1] !== 'authenticated') {
      throw new ServiceUnavailableException('La referencia de imagen no es privada');
    }

    const assetSegments = path.slice(imageSegment + 2);
    if (assetSegments[0]?.startsWith('s--')) assetSegments.shift();
    if (assetSegments[0] && /^v\d+$/.test(assetSegments[0])) assetSegments.shift();
    const assetPath = decodeURIComponent(assetSegments.join('/'));
    const extensionIndex = assetPath.lastIndexOf('.');
    const publicId = assetPath.slice(0, extensionIndex);
    const format = assetPath.slice(extensionIndex + 1).toLowerCase();
    if (
      extensionIndex <= 0
      || !publicId.startsWith('inktattoo/bookings/')
      || !/^[a-z0-9]+$/.test(format)
    ) {
      throw new ServiceUnavailableException('No se pudo identificar la imagen privada');
    }

    return cloudinary.utils.private_download_url(publicId, format, {
      resource_type: 'image',
      type: 'authenticated',
      expires_at: Math.floor(Date.now() / 1000) + 300,
      attachment: false,
    });
  }

  private validateFile(file: Express.Multer.File): void {
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException('Las imágenes deben ser JPEG, PNG o WebP');
    }
    if (!file.buffer || file.size > MAX_BOOKING_IMAGE_SIZE || file.buffer.length > MAX_BOOKING_IMAGE_SIZE) {
      throw new BadRequestException('Cada imagen debe pesar como máximo 5 MB');
    }

    if (!hasSupportedBookingImageSignature(file)) {
      throw new BadRequestException('El contenido del archivo no coincide con su tipo de imagen');
    }
  }

  private uploadBuffer(buffer: Buffer): Promise<{ url: string; publicId: string }> {
    return new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        {
          folder: 'inktattoo/bookings',
          resource_type: 'image',
          type: 'authenticated',
          public_id: randomUUID(),
          unique_filename: false,
          overwrite: false,
        },
        (error, result?: UploadApiResponse) => {
          if (error) {
            reject(error);
            return;
          }
          if (!result?.secure_url || !result.public_id) {
            reject(new Error('Cloudinary no devolvió la referencia de la imagen'));
            return;
          }
          resolve({
            url: cloudinary.url(result.public_id, {
              resource_type: 'image',
              type: 'authenticated',
              secure: true,
              version: result.version,
              format: result.format,
            }),
            publicId: result.public_id,
          });
        },
      ).end(buffer);
    });
  }
}
