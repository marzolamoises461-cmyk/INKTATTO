import { MigrationInterface, QueryRunner } from 'typeorm';

type UnmatchedBooking = {
  id: number;
  artist: string;
  match_count: number | string;
};

export class ReplaceBookingArtistText1794530000000 implements MigrationInterface {
  name = 'ReplaceBookingArtistText1794530000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const unmatched = await queryRunner.query(`
      SELECT b.id, b.artist, COUNT(s.id) AS match_count
      FROM bookings b
      LEFT JOIN staff_members s
        ON LOWER(TRIM(s.name)) = LOWER(TRIM(b.artist))
      WHERE b.artist_id IS NULL
      GROUP BY b.id, b.artist
      HAVING COUNT(s.id) <> 1
    `) as UnmatchedBooking[];

    if (unmatched.length > 0) {
      const ids = unmatched.map(({ id }) => id).join(', ');
      const examples = unmatched.slice(0, 20)
        .map(({ id, artist, match_count }) => `#${id} "${artist}" (${match_count} coincidencias)`)
        .join(', ');
      throw new Error(
        `No se puede reemplazar bookings.artist: ${unmatched.length} reservas no tienen una coincidencia única en staff_members. Asigna manualmente artist_id para los IDs: ${ids}. Ejemplos: ${examples}. No se modificaron datos ni esquema.`,
      );
    }

    await queryRunner.query(`
      UPDATE bookings b
      INNER JOIN (
        SELECT LOWER(TRIM(name)) AS normalized_name, MIN(id) AS id
        FROM staff_members
        GROUP BY LOWER(TRIM(name))
        HAVING COUNT(*) = 1
      ) s ON s.normalized_name = LOWER(TRIM(b.artist))
      SET b.artist_id = s.id
      WHERE b.artist_id IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE bookings
        DROP FOREIGN KEY FK_bookings_artist_id,
        MODIFY COLUMN artist_id INT NOT NULL,
        DROP COLUMN artist,
        ADD CONSTRAINT FK_bookings_artist_id FOREIGN KEY (artist_id)
          REFERENCES staff_members(id) ON DELETE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE bookings ADD COLUMN artist VARCHAR(120) NULL');
    await queryRunner.query(`
      UPDATE bookings b
      INNER JOIN staff_members s ON s.id = b.artist_id
      SET b.artist = s.name
    `);
    await queryRunner.query(`
      ALTER TABLE bookings
        DROP FOREIGN KEY FK_bookings_artist_id,
        MODIFY COLUMN artist_id INT NULL,
        MODIFY COLUMN artist VARCHAR(120) NOT NULL,
        ADD CONSTRAINT FK_bookings_artist_id FOREIGN KEY (artist_id)
          REFERENCES staff_members(id) ON DELETE RESTRICT
    `);
  }
}
