import { Body, Controller, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { User } from '../user/entities/user.entity';
import { WompiPaymentService } from './wompi-payment.service';

@ApiTags('payments')
@Controller('bookings')
export class BookingDepositPaymentController {
  constructor(private readonly payments: WompiPaymentService) {}

  @Post(':id/deposit-payment')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT')
  createCheckout(@Param('id', ParseIntPipe) id: number, @GetUser() user: User) {
    return this.payments.createCheckout(id, user.id);
  }
}

@ApiTags('payments')
@Controller('payments/wompi')
export class WompiWebhookController {
  constructor(private readonly payments: WompiPaymentService) {}

  @Post('events')
  handleEvent(@Body() event: Parameters<WompiPaymentService['handleEvent']>[0]) {
    return this.payments.handleEvent(event);
  }
}
