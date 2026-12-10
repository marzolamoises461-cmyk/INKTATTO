import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRejectedBookingStatus1794560000000 implements MigrationInterface {
  name = 'AddRejectedBookingStatus1794560000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings
      MODIFY status ENUM('pending', 'quoted', 'confirmed', 'completed', 'cancelled', 'rejected')
      NOT NULL DEFAULT 'pending'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE bookings SET status = 'cancelled' WHERE status = 'rejected'
    `);
    await queryRunner.query(`
      ALTER TABLE bookings
      MODIFY status ENUM('pending', 'quoted', 'confirmed', 'completed', 'cancelled')
      NOT NULL DEFAULT 'pending'
    `);
  }
}
