import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { AccountStatus, AccountType } from '../common/enums';
import { User } from '../users/user.entity';

@Entity('accounts')
export class Account {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ unique: true }) accountNumber: string;
  @Column({ type: 'enum', enum: AccountType, default: AccountType.SAVINGS }) type: AccountType;
  @Column({ type: 'enum', enum: AccountStatus, default: AccountStatus.ACTIVE }) status: AccountStatus;
  /** numeric(14,2) comes back as a string: never parse to float for arithmetic on the server. */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 }) balance: string;
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 100000 }) dailyTransferLimit: string;
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 50000 }) maxSingleTransaction: string;
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 }) minimumBalance: string;
  @Column() ownerId: string;
  @ManyToOne(() => User, { onDelete: 'RESTRICT' }) @JoinColumn({ name: 'ownerId' }) owner: User;
  @CreateDateColumn() createdAt: Date;
}
