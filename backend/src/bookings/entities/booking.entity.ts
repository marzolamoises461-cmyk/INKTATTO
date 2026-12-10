import { Check, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, RelationId, UpdateDateColumn } from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { StaffMember } from '../../staff/entities/staff-member.entity';
import { BookingImage } from './booking-image.entity';
import { BookingDepositPayment, DepositPaymentStatus } from '../../payments/entities/booking-deposit-payment.entity';

export type BookingStatus = 'pending' | 'quoted' | 'confirmed' | 'completed' | 'cancelled' | 'rejected';

@Entity('bookings')
@Check('CHK_bookings_estimated_duration', 'estimated_duration_minutes IS NULL OR estimated_duration_minutes > 0')
export class Booking {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @ManyToOne(() => StaffMember, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'artist_id' })
  artistRef!: StaffMember;

  @RelationId((booking: Booking) => booking.artistRef)
  artistId!: number;

  @OneToMany(() => BookingImage, (image) => image.booking, { cascade: ['insert'] })
  images!: BookingImage[];

  @OneToMany(() => BookingDepositPayment, (payment) => payment.booking)
  depositPayments?: BookingDepositPayment[];

  depositPaymentStatus?: DepositPaymentStatus | null;
  depositPaymentPaidAt?: Date | null;

  @Column({ type: 'date', name: 'booking_date' })
  date!: string;

  @Column({ type: 'time', name: 'preferred_time' })
  time!: string;

  @Column({ name: 'body_area', length: 80 })
  bodyArea!: string;

  @Column({ length: 80 })
  size!: string;

  @Column({ type: 'varchar', length: 1200 })
  idea!: string;

  @Column({ type: 'enum', enum: ['pending', 'quoted', 'confirmed', 'completed', 'cancelled', 'rejected'], default: 'pending' })
  status!: BookingStatus;

  @Column({ type: 'decimal', precision: 10, scale: 2, name: 'quoted_price', nullable: true })
  quotedPrice!: string | null;

  @Column({ type: 'decimal', precision: 10, scale: 2, name: 'deposit_amount', nullable: true })
  depositAmount!: string | null;

  @Column({ type: 'int', name: 'estimated_duration_minutes', nullable: true })
  estimatedDurationMinutes!: number | null;

  @Column({ type: 'text', name: 'admin_notes', nullable: true })
  adminNotes!: string | null;

  @Column({ type: 'varchar', length: 1000, name: 'rejection_reason', nullable: true })
  rejectionReason!: string | null;

  @Column({ type: 'varchar', length: 1000, name: 'cancellation_reason', nullable: true })
  cancellationReason!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt!: Date;

  @Column({ type: 'datetime', precision: 6, name: 'cancelled_at', nullable: true })
  cancelledAt!: Date | null;

  @Column({ type: 'int', name: 'updated_by_id', nullable: true })
  updatedById!: number | null;

  @Column({ type: 'datetime', precision: 6, name: 'reminder_sent_at', nullable: true })
  reminderSentAt!: Date | null;

  @Column({ type: 'datetime', precision: 6, name: 'reminder_claimed_at', nullable: true })
  reminderClaimedAt!: Date | null;
}
