import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBookingImages1794510000000 implements MigrationInterface {
  name = 'CreateBookingImages1794510000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS booking_images (
        id INT NOT NULL AUTO_INCREMENT,
        booking_id INT NOT NULL,
        url VARCHAR(2048) NOT NULL,
        storage_public_id VARCHAR(255) NOT NULL,
        created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (id),
        INDEX IDX_booking_images_booking_id (booking_id),
        CONSTRAINT FK_booking_images_booking_id FOREIGN KEY (booking_id)
          REFERENCES bookings(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS booking_images');
  }
}
