import { CatalogService } from './catalog.service';
import { TattooDesign } from './entities/tattoo-design.entity';

describe('CatalogService favorites', () => {
  it('lists the favorites of a user', async () => {
    const favorites = {
      find: jest.fn().mockResolvedValue([
        { designSlug: 'mariposa-fine-line' },
        { designSlug: 'remote-4' },
      ]),
    };
    const designs = {} as TattooDesign;
    const service = new CatalogService(designs as never, favorites as never);

    await expect(service.findFavorites(12)).resolves.toEqual({
      favorites: ['mariposa-fine-line', 'remote-4'],
    });
  });

  it('adds and removes a favorite', async () => {
    const favorites = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 3, userId: 12, designSlug: 'remote-4' }),
      create: jest.fn().mockImplementation((value) => value),
      save: jest.fn().mockResolvedValue({ id: 3, userId: 12, designSlug: 'remote-4' }),
      remove: jest.fn().mockResolvedValue(undefined),
      find: jest.fn().mockResolvedValue([]),
    };
    const service = new CatalogService({} as TattooDesign as never, favorites as never);

    await service.toggleFavorite(12, 'remote-4');
    await service.toggleFavorite(12, 'remote-4');

    expect(favorites.save).toHaveBeenCalledWith({ userId: 12, designSlug: 'remote-4' });
    expect(favorites.remove).toHaveBeenCalledWith({ id: 3, userId: 12, designSlug: 'remote-4' });
  });
});
