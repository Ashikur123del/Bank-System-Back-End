import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Account } from '../accounts/account.entity';
import { AccountStatus, LoanStatus, RepaymentStatus, Role, TxStatus, TxType } from '../common/enums';
import { Transaction } from '../transactions/transaction.entity';
import { LoanRepayment } from './loan-repayment.entity';
import { Loan } from './loan.entity';
import { AdminDecisionLoanDto, ApplyLoanDto, RepayLoanDto, StaffReviewLoanDto } from './loans.dto';

const toCents = (val: string | number): bigint => {
  const [whole, frac = ''] = String(val).split('.');
  const sign = whole.startsWith('-') ? -1n : 1n;
  const absWhole = whole.replace('-', '') || '0';
  const paddedFrac = (frac + '00').slice(0, 2);
  return sign * (BigInt(absWhole) * 100n + BigInt(paddedFrac));
};

const fromCents = (cents: bigint): string => {
  const sign = cents < 0n ? '-' : '';
  const abs = cents < 0n ? -cents : cents;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${sign}${whole}.${frac}`;
};

@Injectable()
export class LoansService {
  constructor(
    @InjectRepository(Loan) private readonly loans: Repository<Loan>,
    @InjectRepository(LoanRepayment) private readonly repayments: Repository<LoanRepayment>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    private readonly dataSource: DataSource,
  ) {}

  async apply(userId: string, dto: ApplyLoanDto) {
    const account = await this.accounts.findOne({ where: { id: dto.accountId, ownerId: userId } });
    if (!account) throw new NotFoundException('Account not found');
    if (account.status !== AccountStatus.ACTIVE) {
      throw new BadRequestException('Account must be active to apply for a loan');
    }

    const loan = this.loans.create({
      userId,
      accountId: dto.accountId,
      loanType: dto.loanType,
      requestedAmountCents: String(dto.requestedAmountCents),
      durationMonths: dto.durationMonths,
      monthlyIncomeCents: String(dto.monthlyIncomeCents),
      employmentStatus: dto.employmentStatus,
      description: dto.description,
      status: LoanStatus.PENDING,
      remainingBalanceCents: '0',
    });
    return this.loans.save(loan);
  }

  async findMyLoans(userId: string) {
    return this.loans.find({
      where: { userId },
      relations: ['account', 'repayments'],
      order: { createdAt: 'DESC' },
    });
  }

  async findAll(status?: LoanStatus) {
    const where = status ? { status } : {};
    return this.loans.find({
      where,
      relations: ['user', 'account', 'repayments'],
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string, userId: string, role: Role) {
    const loan = await this.loans.findOne({
      where: { id },
      relations: ['user', 'account', 'repayments'],
      order: { repayments: { installmentNumber: 'ASC' } },
    });
    if (!loan) throw new NotFoundException('Loan not found');
    if (role === Role.CUSTOMER && loan.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }
    return loan;
  }

  async staffReview(id: string, staffId: string, dto: StaffReviewLoanDto) {
    const loan = await this.loans.findOne({ where: { id } });
    if (!loan) throw new NotFoundException('Loan not found');
    if (loan.userId === staffId) {
      throw new ForbiddenException('Staff cannot review their own loan application');
    }
    if (loan.status !== LoanStatus.PENDING && loan.status !== LoanStatus.UNDER_REVIEW) {
      throw new BadRequestException('Only pending or under-review loans can be reviewed');
    }
    loan.staffNotes = dto.staffNotes;
    loan.reviewedByStaffId = staffId;
    loan.status = LoanStatus.UNDER_REVIEW;
    return this.loans.save(loan);
  }

  async adminApprove(id: string, adminId: string, dto: AdminDecisionLoanDto) {
    return this.dataSource.transaction(async (manager) => {
      const loan = await manager.findOne(Loan, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!loan) throw new NotFoundException('Loan not found');
      if (loan.status !== LoanStatus.PENDING && loan.status !== LoanStatus.UNDER_REVIEW) {
        throw new BadRequestException('Loan is not awaiting approval');
      }

      const account = await manager.findOne(Account, {
        where: { id: loan.accountId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account) throw new NotFoundException('Disbursement account not found');
      if (account.status !== AccountStatus.ACTIVE) {
        throw new BadRequestException('Disbursement account is frozen');
      }

      const principalCents = BigInt(dto.approvedAmountCents ?? loan.requestedAmountCents);
      const rateBps = dto.interestRateBps ?? loan.interestRateBps ?? 850;
      const totalInterestCents =
        (principalCents * BigInt(rateBps) * BigInt(loan.durationMonths)) / (10000n * 12n);
      const totalRepayableCents = principalCents + totalInterestCents;

      const newBalanceCents = toCents(account.balance) + principalCents;
      account.balance = fromCents(newBalanceCents);
      await manager.save(Account, account);

      const txRef = `LN-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const tx = manager.create(Transaction, {
        reference: txRef,
        type: TxType.LOAN_DISBURSEMENT,
        status: TxStatus.COMPLETED,
        senderAccountId: null,
        receiverAccountId: account.id,
        amount: fromCents(principalCents),
        fee: '0.00',
        senderBalanceAfter: null,
        receiverBalanceAfter: fromCents(newBalanceCents),
        description: `Loan disbursement (${loan.loanType})`,
      });
      await manager.save(Transaction, tx);

      loan.approvedAmountCents = String(principalCents);
      loan.interestRateBps = rateBps;
      loan.remainingBalanceCents = String(totalRepayableCents);
      loan.status = LoanStatus.ACTIVE;
      loan.approvedByAdminId = adminId;
      loan.disbursedAt = new Date();
      if (dto.staffNotes) loan.staffNotes = dto.staffNotes;
      await manager.save(Loan, loan);

      const baseInstallment = totalRepayableCents / BigInt(loan.durationMonths);
      const remainder = totalRepayableCents % BigInt(loan.durationMonths);
      const schedule: LoanRepayment[] = [];
      const now = new Date();
      for (let i = 1; i <= loan.durationMonths; i++) {
        const dueDate = new Date(now);
        dueDate.setMonth(dueDate.getMonth() + i);
        const amount = i === loan.durationMonths ? baseInstallment + remainder : baseInstallment;
        schedule.push(
          manager.create(LoanRepayment, {
            loanId: loan.id,
            installmentNumber: i,
            dueDate,
            amountCents: String(amount),
            paidAmountCents: '0',
            status: RepaymentStatus.PENDING,
          }),
        );
      }
      await manager.save(LoanRepayment, schedule);

      return manager.findOne(Loan, {
        where: { id: loan.id },
        relations: ['repayments', 'account'],
      });
    });
  }

  async adminReject(id: string, adminId: string, staffNotes?: string) {
    const loan = await this.loans.findOne({ where: { id } });
    if (!loan) throw new NotFoundException('Loan not found');
    if (loan.status !== LoanStatus.PENDING && loan.status !== LoanStatus.UNDER_REVIEW) {
      throw new BadRequestException('Only pending or under-review loans can be rejected');
    }
    loan.status = LoanStatus.REJECTED;
    loan.approvedByAdminId = adminId;
    if (staffNotes) loan.staffNotes = staffNotes;
    return this.loans.save(loan);
  }

  async repay(loanId: string, userId: string, dto: RepayLoanDto) {
    return this.dataSource.transaction(async (manager) => {
      const loan = await manager.findOne(Loan, {
        where: { id: loanId, userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!loan) throw new NotFoundException('Loan not found');
      if (loan.status !== LoanStatus.ACTIVE) {
        throw new BadRequestException('Loan is not active');
      }

      const repayment = dto.repaymentId
        ? await manager.findOne(LoanRepayment, {
            where: { id: dto.repaymentId, loanId: loan.id, status: RepaymentStatus.PENDING },
            lock: { mode: 'pessimistic_write' },
          })
        : await manager.findOne(LoanRepayment, {
            where: { loanId: loan.id, status: RepaymentStatus.PENDING },
            order: { installmentNumber: 'ASC' },
            lock: { mode: 'pessimistic_write' },
          });

      if (!repayment) throw new BadRequestException('No pending installment found');

      const account = await manager.findOne(Account, {
        where: { id: dto.accountId, ownerId: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account) throw new NotFoundException('Account not found');
      if (account.status !== AccountStatus.ACTIVE) {
        throw new BadRequestException('Account is frozen');
      }

      const payAmount = BigInt(repayment.amountCents);
      const currentBal = toCents(account.balance);
      const minBal = toCents(account.minimumBalance);
      if (currentBal - payAmount < minBal) {
        throw new BadRequestException('Insufficient balance for loan repayment');
      }

      const newBal = currentBal - payAmount;
      account.balance = fromCents(newBal);
      await manager.save(Account, account);

      const txRef = `RP-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const tx = manager.create(Transaction, {
        reference: txRef,
        type: TxType.LOAN_REPAYMENT,
        status: TxStatus.COMPLETED,
        senderAccountId: account.id,
        receiverAccountId: null,
        amount: fromCents(payAmount),
        fee: '0.00',
        senderBalanceAfter: fromCents(newBal),
        receiverBalanceAfter: null,
        description: `Loan repayment installment #${repayment.installmentNumber}`,
      });
      const savedTx = await manager.save(Transaction, tx);

      repayment.paidAmountCents = String(payAmount);
      repayment.status = RepaymentStatus.PAID;
      repayment.paidAt = new Date();
      repayment.transactionId = savedTx.id;
      await manager.save(LoanRepayment, repayment);

      const remaining = BigInt(loan.remainingBalanceCents) - payAmount;
      loan.remainingBalanceCents = remaining > 0n ? String(remaining) : '0';
      if (remaining <= 0n) {
        loan.status = LoanStatus.COMPLETED;
      }
      await manager.save(Loan, loan);

      return { loan, repayment, transaction: savedTx };
    });
  }
}
