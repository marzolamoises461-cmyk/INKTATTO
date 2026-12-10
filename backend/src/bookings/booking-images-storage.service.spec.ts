import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import {
  BookingImagesStorageService,
  MAX_BOOKING_IMAGE_SIZE,
} from './booking-images-storage.service';

jest.mock('cloudinary', () => ({
  v2: {
    config: jest.fn(),
    url: jest.fn(),
    uploader: {
      upload_stream: jest.fn(),
      destroy: jest.fn(),
    },
    utils: {
      private_download_url: jest.fn(),
    },
  },
}));

describe('BookingImagesStorageService', () => {
  let service: BookingImagesStorageService;

  beforeEach(() => {
    jest.clearAllMocks();
    (cloudinary.url as jest.Mock).mockReturnValue(
      'https://res.cloudinary.com/inktatto/image/authenticated/v123/inktattoo/bookings/test.png',
    );
    service = new BookingImagesStorageService(new ConfigService({
      CLOUDINARY_CLOUD_NAME: 'inktatto',
      CLOUDINARY_API_KEY: 'test-key',
      CLOUDINARY_API_SECRET: 'test-secret',
    }));
  });

  it('rejects unsupported image MIME types', async () => {
    await expect(service.upload([{
      mimetype: 'image/gif',
      size: 12,
      buffer: Buffer.from('GIF89a'),
    } as Express.Multer.File])).rejects.toThrow('Las imágenes deben ser JPEG, PNG o WebP');
    expect(cloudinary.uploader.upload_stream).not.toHaveBeenCalled();
  });

  it('rejects a file whose content signature does not match its MIME type', async () => {
    await expect(service.upload([{
      mimetype: 'image/png',
      size: 4,
      buffer: Buffer.from('nope'),
    } as Express.Multer.File])).rejects.toThrow('El contenido del archivo no coincide');
    expect(cloudinary.uploader.upload_stream).not.toHaveBeenCalled();
  });

  it('rejects an image larger than 5 MB', async () => {
    await expect(service.upload([{
      mimetype: 'image/png',
      size: MAX_BOOKING_IMAGE_SIZE + 1,
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    } as Express.Multer.File])).rejects.toThrow('Cada imagen debe pesar como máximo 5 MB');
    expect(cloudinary.uploader.upload_stream).not.toHaveBeenCalled();
  });

  it('rejects more than five images per booking', async () => {
    await expect(service.upload(Array.from({ length: 6 }, () => ({} as Express.Multer.File))))
      .rejects.toThrow('Puedes adjuntar hasta 5 imágenes');
  });

  it('uploads images as authenticated assets and returns a short-lived signed URL', async () => {
    const end = jest.fn();
    (cloudinary.uploader.upload_stream as jest.Mock).mockImplementation((_options, callback) => {
      callback(undefined, {
        public_id: 'inktattoo/bookings/test',
        secure_url: 'unused',
        version: 123,
        format: 'png',
      });
      return { end };
    });
    (cloudinary.utils.private_download_url as jest.Mock).mockReturnValue('https://signed.example/image');

    const [image] = await service.upload([{
      mimetype: 'image/png',
      size: 8,
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    } as Express.Multer.File]);

    expect(cloudinary.uploader.upload_stream).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'authenticated' }),
      expect.any(Function),
    );
    expect(image).toMatchObject({ mimeType: 'image/png', sizeBytes: 8 });
    expect(image.url).toContain('/image/authenticated/');

    expect(service.createSignedUrl(image.url)).toBe('https://signed.example/image');
    expect(cloudinary.utils.private_download_url).toHaveBeenCalledWith(
      'inktattoo/bookings/test',
      'png',
      expect.objectContaining({
        type: 'authenticated',
        expires_at: expect.any(Number),
      }),
    );
  });
});
