import { Repository } from 'typeorm';
import { ContactNotificationsService } from '../notifications/contact-notifications.service';
import { ContactMessage } from './entities/contact-message.entity';
import { ContactService } from './contact.service';

describe('ContactService', () => {
  const savedMessage = {
    id: 21,
    name: 'Cliente',
    email: 'cliente@ejemplo.com',
    message: 'Quiero consultar por un diseño.',
  } as ContactMessage;
  const messages = {
    create: jest.fn((value: Partial<ContactMessage>) => value),
    save: jest.fn().mockResolvedValue(savedMessage),
  };
  const notifications = {
    notifyStudy: jest.fn().mockResolvedValue(true),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    messages.save.mockResolvedValue(savedMessage);
    notifications.notifyStudy.mockResolvedValue(true);
  });

  it('saves the contact message before notifying the study', async () => {
    const service = new ContactService(
      messages as unknown as Repository<ContactMessage>,
      notifications as unknown as ContactNotificationsService,
    );

    await expect(service.create({
      name: 'Cliente',
      email: 'CLIENTE@EJEMPLO.COM',
      message: 'Quiero consultar por un diseño.',
    })).resolves.toEqual({ id: savedMessage.id, notificationSent: true });

    expect(messages.create).toHaveBeenCalledWith({
      name: 'Cliente',
      email: 'cliente@ejemplo.com',
      message: 'Quiero consultar por un diseño.',
    });
    expect(messages.save).toHaveBeenCalled();
    expect(notifications.notifyStudy).toHaveBeenCalledWith(savedMessage);
    expect(messages.save.mock.invocationCallOrder[0])
      .toBeLessThan(notifications.notifyStudy.mock.invocationCallOrder[0]);
  });

  it('keeps the saved message and reports when notification delivery fails', async () => {
    notifications.notifyStudy.mockResolvedValue(false);
    const service = new ContactService(
      messages as unknown as Repository<ContactMessage>,
      notifications as unknown as ContactNotificationsService,
    );

    await expect(service.create({
      name: 'Cliente',
      email: 'cliente@ejemplo.com',
      message: 'Quiero consultar por un diseño.',
    })).resolves.toEqual({ id: savedMessage.id, notificationSent: false });

    expect(messages.save).toHaveBeenCalled();
  });
});
