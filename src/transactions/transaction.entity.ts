import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Account } from '../accounts/account.entity';
import { TxStatus, TxType } from '../common/enums';

@Entity('transactions')
@Index(['senderAccountId', 'createdAt'])
@Index(['receiverAccountId', 'createdAt'])
export class Transaction {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ unique: true }) reference: string;
  @Column({ type: 'enum', enum: TxType }) type: TxType;
  @Column({ type: 'enum', enum: TxStatus, default: TxStatus.COMPLETED }) status: TxStatus;
  @Column({ type: 'numeric', precision: 14, scale: 2 }) amount: string;
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 }) fee: string;
  @Column({ type: 'varchar', nullable: true }) description: string | null;
  @Column({ type: 'varchar', nullable: true }) senderAccountId: string | null;
  @ManyToOne(() => Account, { nullable: true }) @JoinColumn({ name: 'senderAccountId' }) senderAccount: Account | null;
  @Column({ type: 'varchar', nullable: true }) receiverAccountId: string | null;
  @ManyToOne(() => Account, { nullable: true }) @JoinColumn({ name: 'receiverAccountId' }) receiverAccount: Account | null;
  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true }) senderBalanceAfter: string | null;
  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true }) receiverBalanceAfter: string | null;
  /** "<userId>:<clientKey>" - a unique index makes duplicate submissions impossible. */
  @Column({ type: 'varchar', nullable: true, unique: true }) idempotencyKey: string | null;
  @CreateDateColumn() createdAt: Date;
}
