import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExpandBookingReferenceImages1794520000000 implements MigrationInterface {
  name = 'ExpandBookingReferenceImages1794520000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('RENAME TABLE booking_images TO booking_reference_images');
    await queryRunner.query(`
      ALTER TABLE booking_reference_images
      DROP FOREIGN KEY FK_booking_images_booking_id,
      DROP INDEX IDX_booking_images_booking_id,
      DROP COLUMN storage_public_id,
      ADD COLUMN mime_type VARCHAR(100) NOT NULL DEFAULT 'application/octet-stream',
      ADD COLUMN size_bytes INT UNSIGNED NOT NULL DEFAULT 0,
      ADD INDEX IDX_booking_reference_images_booking_id (booking_id),
      ADD CONSTRAINT FK_booking_reference_images_booking_id FOREIGN KEY (booking_id)
        REFERENCES bookings(id) ON DELETE CASCADE
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE booking_reference_images
      DROP FOREIGN KEY FK_booking_reference_images_booking_id,
      DROP INDEX IDX_booking_reference_images_booking_id,
      DROP COLUMN mime_type,
      DROP COLUMN size_bytes,
      ADD COLUMN storage_public_id VARCHAR(255) NOT NULL DEFAULT '',
      ADD INDEX IDX_booking_images_booking_id (booking_id),
      ADD CONSTRAINT FK_booking_images_booking_id FOREIGN KEY (booking_id)
        REFERENCES bookings(id) ON DELETE CASCADE
    `);
    await queryRunner.query('RENAME TABLE booking_reference_images TO booking_images');
  }
}
