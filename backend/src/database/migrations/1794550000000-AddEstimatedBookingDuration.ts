import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEstimatedBookingDuration1794550000000 implements MigrationInterface {
  name = 'AddEstimatedBookingDuration1794550000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings
        ADD COLUMN estimated_duration_minutes INT NULL,
        ADD CONSTRAINT CHK_bookings_estimated_duration
          CHECK (estimated_duration_minutes IS NULL OR estimated_duration_minutes > 0)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings
        DROP CHECK CHK_bookings_estimated_duration,
        DROP COLUMN estimated_duration_minutes
    `);
  }
}
