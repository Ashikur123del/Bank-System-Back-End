import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account } from '../accounts/account.entity';
import { LoanStatus, Role, TxStatus, TxType } from '../common/enums';
import { Loan } from '../loans/loan.entity';
import { Transaction } from '../transactions/transaction.entity';
import { User } from '../users/user.entity';

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(Transaction) private readonly txs: Repository<Transaction>,
    @InjectRepository(Loan) private readonly loans: Repository<Loan>,
  ) {}

  async getAdminOverview() {
    const [totalCustomers, totalAccounts, totalTransactions, pendingLoans] = await Promise.all([
      this.users.count({ where: { role: Role.CUSTOMER } }),
      this.accounts.count(),
      this.txs.count(),
      this.loans.count({ where: [{ status: LoanStatus.PENDING }, { status: LoanStatus.UNDER_REVIEW }] }),
    ]);

    const balanceRow = await this.accounts
      .createQueryBuilder('a')
      .select('COALESCE(SUM(a.balance), 0)', 'total')
      .getRawOne<{ total: string }>();

    const depositRow = await this.txs
      .createQueryBuilder('t')
      .select('COALESCE(SUM(t.amount), 0)', 'total')
      .where('t.type = :type AND t.status = :status', { type: TxType.DEPOSIT, status: TxStatus.COMPLETED })
      .getRawOne<{ total: string }>();

    const withdrawalRow = await this.txs
      .createQueryBuilder('t')
      .select('COALESCE(SUM(t.amount), 0)', 'total')
      .where('t.type = :type AND t.status = :status', { type: TxType.WITHDRAWAL, status: TxStatus.COMPLETED })
      .getRawOne<{ total: string }>();

    const accountDist = await this.accounts
      .createQueryBuilder('a')
      .select('a.type', 'type')
      .addSelect('COUNT(*)::int', 'count')
      .groupBy('a.type')
      .getRawMany<{ type: string; count: number }>();

    const loanStats = await this.loans
      .createQueryBuilder('l')
      .select('l.status', 'status')
      .addSelect('COUNT(*)::int', 'count')
      .groupBy('l.status')
      .getRawMany<{ status: string; count: number }>();

    const monthlyRaw = await this.txs
      .createQueryBuilder('t')
      .select("TO_CHAR(t.createdAt, 'YYYY-MM')", 'month')
      .addSelect('t.type', 'type')
      .addSelect('COALESCE(SUM(t.amount), 0)', 'total')
      .where('t.status = :status', { status: TxStatus.COMPLETED })
      .groupBy("TO_CHAR(t.createdAt, 'YYYY-MM')")
      .addGroupBy('t.type')
      .orderBy('month', 'ASC')
      .getRawMany<{ month: string; type: string; total: string }>();

    const monthlyMap = new Map<string, { month: string; deposits: number; withdrawals: number; transfers: number }>();
    for (const row of monthlyRaw) {
      const entry = monthlyMap.get(row.month) ?? { month: row.month, deposits: 0, withdrawals: 0, transfers: 0 };
      const val = Number(row.total);
      if (row.type === TxType.DEPOSIT) entry.deposits += val;
      else if (row.type === TxType.WITHDRAWAL) entry.withdrawals += val;
      else if (row.type === TxType.TRANSFER) entry.transfers += val;
      monthlyMap.set(row.month, entry);
    }

    return {
      totalCustomers,
      totalAccounts,
      totalBalanceCents: balanceRow?.total ?? '0',
      totalDepositsCents: depositRow?.total ?? '0',
      totalWithdrawalsCents: withdrawalRow?.total ?? '0',
      totalTransactions,
      pendingLoans,
      accountDistribution: accountDist,
      loanApprovalStats: loanStats,
      monthlyVolume: Array.from(monthlyMap.values()),
    };
  }
}
