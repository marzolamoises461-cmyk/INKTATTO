import { MigrationInterface, QueryRunner } from 'typeorm';

export class LinkBookingsToArtist1794490000000 implements MigrationInterface {
  name = 'LinkBookingsToArtist1794490000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE bookings ADD COLUMN artist_id INT NULL');
    await queryRunner.query('CREATE INDEX IDX_bookings_artist_date ON bookings (artist_id, booking_date)');
    await queryRunner.query(`
      ALTER TABLE bookings
      ADD CONSTRAINT FK_bookings_artist_id FOREIGN KEY (artist_id)
      REFERENCES staff_members(id) ON DELETE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE bookings DROP FOREIGN KEY FK_bookings_artist_id');
    await queryRunner.query('DROP INDEX IDX_bookings_artist_date ON bookings');
    await queryRunner.query('ALTER TABLE bookings DROP COLUMN artist_id');
  }
}
