import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBookingDepositPayments1794630000000 implements MigrationInterface {
  name = 'CreateBookingDepositPayments1794630000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE booking_deposit_payments (
        id INT NOT NULL AUTO_INCREMENT,
        booking_id INT NOT NULL,
        reference VARCHAR(100) NOT NULL,
        amount_in_cents BIGINT NOT NULL,
        status ENUM('PENDING', 'APPROVED', 'DECLINED', 'ERROR', 'VOIDED') NOT NULL DEFAULT 'PENDING',
        transaction_id VARCHAR(100) NULL,
        paid_at DATETIME(6) NULL,
        created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        PRIMARY KEY (id),
        UNIQUE KEY UQ_booking_deposit_payment_reference (reference),
        KEY IDX_booking_deposit_payments_booking_status (booking_id, status),
        CONSTRAINT FK_booking_deposit_payments_booking
          FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE booking_deposit_payments');
  }
}
