import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Account } from '../accounts/account.entity';
import { LoanStatus, LoanType } from '../common/enums';
import { User } from '../users/user.entity';
import { LoanRepayment } from './loan-repayment.entity';

@Entity('loans')
export class Loan {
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

  @Column({ type: 'enum', enum: LoanType, name: 'loan_type' })
  loanType: LoanType;

  @Column({ type: 'bigint', name: 'requested_amount_cents' })
  requestedAmountCents: string;

  @Column({ type: 'bigint', name: 'approved_amount_cents', nullable: true })
  approvedAmountCents: string | null;

  @Column({ type: 'int', name: 'interest_rate_bps', default: 850 })
  interestRateBps: number;

  @Column({ type: 'int', name: 'duration_months' })
  durationMonths: number;

  @Column({ type: 'bigint', name: 'monthly_income_cents' })
  monthlyIncomeCents: string;

  @Column({ name: 'employment_status', length: 80 })
  employmentStatus: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'enum', enum: LoanStatus, default: LoanStatus.PENDING })
  status: LoanStatus;

  @Column({ type: 'text', name: 'staff_notes', nullable: true })
  staffNotes: string | null;

  @Column({ type: 'varchar', name: 'reviewed_by_staff_id', nullable: true })
  reviewedByStaffId: string | null;

  @Column({ type: 'varchar', name: 'approved_by_admin_id', nullable: true })
  approvedByAdminId: string | null;

  @Column({ type: 'bigint', name: 'remaining_balance_cents', default: '0' })
  remainingBalanceCents: string;

  @Column({ type: 'timestamptz', name: 'disbursed_at', nullable: true })
  disbursedAt: Date | null;

  @OneToMany(() => LoanRepayment, (r) => r.loan)
  repayments: LoanRepayment[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
