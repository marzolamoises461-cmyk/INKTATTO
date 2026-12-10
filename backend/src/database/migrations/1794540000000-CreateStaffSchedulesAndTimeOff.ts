import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateStaffSchedulesAndTimeOff1794540000000 implements MigrationInterface {
  name = 'CreateStaffSchedulesAndTimeOff1794540000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE staff_schedules (
        id INT NOT NULL AUTO_INCREMENT,
        staff_member_id INT NOT NULL,
        day_of_week TINYINT UNSIGNED NOT NULL,
        start_time TIME NOT NULL,
        end_time TIME NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        INDEX IDX_staff_schedules_staff_day (staff_member_id, day_of_week),
        CONSTRAINT CHK_staff_schedules_day CHECK (day_of_week BETWEEN 0 AND 6),
        CONSTRAINT CHK_staff_schedules_time CHECK (start_time < end_time),
        CONSTRAINT FK_staff_schedules_staff_member FOREIGN KEY (staff_member_id)
          REFERENCES staff_members(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);
    await queryRunner.query(`
      CREATE TABLE staff_time_off (
        id INT NOT NULL AUTO_INCREMENT,
        staff_member_id INT NOT NULL,
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        start_time TIME NULL,
        end_time TIME NULL,
        type ENUM('block', 'vacation') NOT NULL DEFAULT 'block',
        reason VARCHAR(500) NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        INDEX IDX_staff_time_off_staff_dates (staff_member_id, start_date, end_date),
        CONSTRAINT CHK_staff_time_off_dates CHECK (start_date <= end_date),
        CONSTRAINT CHK_staff_time_off_time CHECK (
          (start_time IS NULL AND end_time IS NULL)
          OR (start_time IS NOT NULL AND end_time IS NOT NULL AND start_date = end_date AND start_time < end_time)
        ),
        CONSTRAINT FK_staff_time_off_staff_member FOREIGN KEY (staff_member_id)
          REFERENCES staff_members(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE staff_time_off');
    await queryRunner.query('DROP TABLE staff_schedules');
  }
}
