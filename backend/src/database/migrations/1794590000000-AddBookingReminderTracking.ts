import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBookingReminderTracking1794590000000 implements MigrationInterface {
  name = 'AddBookingReminderTracking1794590000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings
        ADD COLUMN reminder_sent_at DATETIME(6) NULL,
        ADD COLUMN reminder_claimed_at DATETIME(6) NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings
        DROP COLUMN reminder_claimed_at,
        DROP COLUMN reminder_sent_at
    `);
  }
}
