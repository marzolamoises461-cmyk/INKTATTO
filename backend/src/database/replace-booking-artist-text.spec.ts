import { QueryRunner } from 'typeorm';
import { ReplaceBookingArtistText1794530000000 } from './migrations/1794530000000-ReplaceBookingArtistText';

describe('ReplaceBookingArtistText1794530000000', () => {
  it('aborts before changing schema or data when a booking has no unique staff match', async () => {
    const query = jest.fn().mockResolvedValue([
      { id: 17, artist: 'Artista desconocido', match_count: '0' },
      { id: 18, artist: 'Nombre duplicado', match_count: '2' },
    ]);

    await expect(new ReplaceBookingArtistText1794530000000().up({ query } as unknown as QueryRunner))
      .rejects.toThrow(/#17 "Artista desconocido" \(0 coincidencias\).*#18 "Nombre duplicado" \(2 coincidencias\)/);

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain('SELECT b.id, b.artist');
  });

  it('fills only missing artist ids and then replaces the text column', async () => {
    const query = jest.fn().mockResolvedValue([]);

    await new ReplaceBookingArtistText1794530000000().up({ query } as unknown as QueryRunner);

    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[1][0]).toContain('SET b.artist_id = s.id');
    expect(query.mock.calls[2][0]).toContain('MODIFY COLUMN artist_id INT NOT NULL');
    expect(query.mock.calls[2][0]).toContain('DROP COLUMN artist');
  });
});
