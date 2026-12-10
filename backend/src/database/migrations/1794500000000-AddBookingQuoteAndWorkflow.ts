import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBookingQuoteAndWorkflow1794500000000 implements MigrationInterface {
  name = 'AddBookingQuoteAndWorkflow1794500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings
      MODIFY status ENUM('pending', 'quoted', 'confirmed', 'completed', 'cancelled') NOT NULL DEFAULT 'pending',
      ADD COLUMN quoted_price DECIMAL(10,2) NULL,
      ADD COLUMN studio_notes TEXT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE bookings
      SET status = CASE
        WHEN status = 'quoted' THEN 'pending'
        WHEN status = 'completed' THEN 'confirmed'
        ELSE status
      END
    `);
    await queryRunner.query(`
      ALTER TABLE bookings
      DROP COLUMN quoted_price,
      DROP COLUMN studio_notes,
      MODIFY status ENUM('pending', 'confirmed', 'cancelled') NOT NULL DEFAULT 'pending'
    `);
  }
}
