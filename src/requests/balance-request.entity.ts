import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Account } from '../accounts/account.entity';
import { RequestStatus, RequestType } from '../common/enums';
import { User } from '../users/user.entity';

@Entity('balance_requests')
export class BalanceRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ name: 'account_id' })
  accountId: string;

  @ManyToOne(() => Account, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'account_id' })
  account: Account;

  @Column({ type: 'enum', enum: RequestType })
  type: RequestType;

  @Column({ type: 'bigint', name: 'amount_cents' })
  amountCents: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'enum', enum: RequestStatus, default: RequestStatus.PENDING })
  status: RequestStatus;

  @Column({ type: 'varchar', name: 'reviewed_by_id', nullable: true })
  reviewedById: string | null;

  @Column({ type: 'text', name: 'review_note', nullable: true })
  reviewNote: string | null;

  @Column({ type: 'varchar', name: 'transaction_id', nullable: true })
  transactionId: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
