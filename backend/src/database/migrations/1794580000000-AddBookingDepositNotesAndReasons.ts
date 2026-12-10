import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBookingDepositNotesAndReasons1794580000000 implements MigrationInterface {
  name = 'AddBookingDepositNotesAndReasons1794580000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings
        CHANGE COLUMN studio_notes admin_notes TEXT NULL,
        ADD COLUMN deposit_amount DECIMAL(10,2) NULL,
        ADD COLUMN rejection_reason VARCHAR(1000) NULL,
        ADD COLUMN cancellation_reason VARCHAR(1000) NULL,
        ADD CONSTRAINT CHK_bookings_deposit_amount
          CHECK (deposit_amount IS NULL OR deposit_amount >= 0)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings
        DROP CHECK CHK_bookings_deposit_amount,
        DROP COLUMN deposit_amount,
        DROP COLUMN rejection_reason,
        DROP COLUMN cancellation_reason,
        CHANGE COLUMN admin_notes studio_notes TEXT NULL
    `);
  }
}
