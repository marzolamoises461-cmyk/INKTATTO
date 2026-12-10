import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ContactNotificationsService } from '../notifications/contact-notifications.service';
import { CreateContactMessageDto } from './dto/create-contact-message.dto';
import { ContactMessage } from './entities/contact-message.entity';

@Injectable()
export class ContactService {
  constructor(
    @InjectRepository(ContactMessage)
    private readonly messages: Repository<ContactMessage>,
    private readonly notifications: ContactNotificationsService,
  ) {}

  async create(dto: CreateContactMessageDto): Promise<{ id: number; notificationSent: boolean }> {
    const message = await this.messages.save(this.messages.create({
      name: dto.name,
      email: dto.email.toLowerCase(),
      message: dto.message,
    }));
    const notificationSent = await this.notifications.notifyStudy(message);
    return { id: message.id, notificationSent };
  }
}
