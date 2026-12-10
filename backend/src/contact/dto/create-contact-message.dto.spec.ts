import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateContactMessageDto } from './create-contact-message.dto';

describe('CreateContactMessageDto', () => {
  it('trims and validates submitted contact details', async () => {
    const dto = plainToInstance(CreateContactMessageDto, {
      name: '  Cliente  ',
      email: ' cliente@ejemplo.com ',
      message: '  Quiero consultar por un diseño.  ',
    });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
    expect(dto.name).toBe('Cliente');
    expect(dto.email).toBe('cliente@ejemplo.com');
    expect(dto.message).toBe('Quiero consultar por un diseño.');
  });

  it('rejects invalid email addresses and short messages', async () => {
    const dto = plainToInstance(CreateContactMessageDto, {
      name: 'Cliente',
      email: 'not-an-email',
      message: 'Corto',
    });

    const errors = await validate(dto);

    expect(errors.map(({ property }) => property)).toEqual(expect.arrayContaining(['email', 'message']));
  });
});
