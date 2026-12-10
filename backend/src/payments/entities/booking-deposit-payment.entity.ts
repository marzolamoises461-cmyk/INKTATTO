import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Booking } from '../../bookings/entities/booking.entity';

export type DepositPaymentStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'ERROR' | 'VOIDED';

@Entity('booking_deposit_payments')
export class BookingDepositPayment {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'booking_id' })
  bookingId!: number;

  @ManyToOne(() => Booking, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'booking_id' })
  booking!: Booking;

  @Column({ unique: true, length: 100 })
  reference!: string;

  @Column({ name: 'amount_in_cents', type: 'bigint' })
  amountInCents!: string;

  @Column({
    type: 'enum',
    enum: ['PENDING', 'APPROVED', 'DECLINED', 'ERROR', 'VOIDED'],
    default: 'PENDING',
  })
  status!: DepositPaymentStatus;

  @Column({ name: 'transaction_id', length: 100, nullable: true })
  transactionId!: string | null;

  @Column({ name: 'paid_at', type: 'datetime', precision: 6, nullable: true })
  paidAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt!: Date;
}
