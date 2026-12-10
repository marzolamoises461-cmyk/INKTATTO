import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBookingAuditFields1794570000000 implements MigrationInterface {
  name = 'AddBookingAuditFields1794570000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings
        ADD COLUMN updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
          ON UPDATE CURRENT_TIMESTAMP(6),
        ADD COLUMN cancelled_at DATETIME(6) NULL,
        ADD COLUMN updated_by_id INT NULL,
        ADD CONSTRAINT FK_bookings_updated_by
          FOREIGN KEY (updated_by_id) REFERENCES users(id) ON DELETE SET NULL
    `);
    await queryRunner.query(`
      UPDATE bookings SET cancelled_at = updated_at WHERE status = 'cancelled'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings
        DROP FOREIGN KEY FK_bookings_updated_by,
        DROP COLUMN updated_by_id,
        DROP COLUMN cancelled_at,
        DROP COLUMN updated_at
    `);
  }
}
