import { CreateDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn, Unique, JoinColumn, Column } from 'typeorm';
import { User } from '../../user/entities/user.entity';

@Entity('user_favorites')
@Unique('UQ_user_favorite', ['userId', 'designSlug'])
export class UserFavorite {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'user_id' })
  userId!: number;

  @Column({ name: 'design_slug', length: 190 })
  designSlug!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
