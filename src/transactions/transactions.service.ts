import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { Account } from '../accounts/account.entity';
import { AuthUser } from '../common/auth.decorators';
import { AccountStatus, Role, TxStatus, TxType } from '../common/enums';
import { UsersService } from '../users/users.service';
import { ListTransactionsDto, TransferDto } from './transactions.dto';
import { Transaction } from './transaction.entity';

const toCents = (v: string | number) => Math.round(Number(v) * 100);
const fromCents = (c: number) => (c / 100).toFixed(2);
/** Fee: free between your own accounts, 0.1% (max 50.00) to other customers. */
const feeCents = (amountCents: number, own: boolean) => (own ? 0 : Math.min(Math.round(amountCents * 0.001), 5000));

@Injectable()
export class TransactionsService {
  constructor(
    @InjectDataSource() private ds: DataSource,
    @InjectRepository(Transaction) private repo: Repository<Transaction>,
    private users: UsersService,
  ) {}

  /**
   * Atomic transfer. Everything below runs in ONE database transaction:
   * if any step throws, nothing is written (no one-sided debit).
   */
  async transfer(userId: string, dto: TransferDto) {
    // 1) PIN is verified server-side, before touching any money
    const user = await this.users.findWithPin(userId);
    if (!user?.pinHash) throw new BadRequestException('Set a transaction PIN before transferring money');
    if (!(await bcrypt.compare(dto.pin, user.pinHash))) throw new ForbiddenException('Incorrect transaction PIN');

    const key = dto.idempotencyKey ? `${userId}:${dto.idempotencyKey}` : null;
    try {
      const txId = await this.ds.transaction(async (m) => {
        if (key) {
          const dup = await m.findOne(Transaction, { where: { idempotencyKey: key } });
          if (dup) return dup.id; // duplicate submit: return the original result
        }

        const receiverLookup = await m.findOne(Account, { where: { accountNumber: dto.toAccountNumber } });
        if (!receiverLookup) throw new NotFoundException('Recipient account not found');
        if (receiverLookup.id === dto.fromAccountId) throw new BadRequestException('You cannot transfer to the same account');

        // 2) Lock both rows in a fixed order (by id) to prevent deadlocks and double-spend races
        const locked = await m.createQueryBuilder(Account, 'a').setLock('pessimistic_write')
          .where('a.id IN (:...ids)', { ids: [dto.fromAccountId, receiverLookup.id] }).orderBy('a.id').getMany();
        const sender = locked.find((a) => a.id === dto.fromAccountId);
        const receiver = locked.find((a) => a.id === receiverLookup.id)!;

        // Ownership: never reveal whether someone else's account id exists
        if (!sender || sender.ownerId !== userId) throw new NotFoundException('Source account not found');
        if (sender.status !== AccountStatus.ACTIVE) throw new ForbiddenException('Your account is frozen');
        if (receiver.status !== AccountStatus.ACTIVE) throw new BadRequestException('Recipient account cannot receive funds right now');

        // 3) Amounts are computed in integer cents from the server-side balance only
        const amount = toCents(dto.amount);
        const own = receiver.ownerId === userId;
        const fee = feeCents(amount, own);
        if (amount > toCents(sender.maxSingleTransaction)) throw new BadRequestException(`Limit per transfer is ${sender.maxSingleTransaction}`);

        const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
        const { sum } = await m.createQueryBuilder(Transaction, 't').select('COALESCE(SUM(t.amount),0)', 'sum')
          .where('t.senderAccountId = :id', { id: sender.id }).andWhere('t.type = :type', { type: TxType.TRANSFER })
          .andWhere('t.status = :st', { st: TxStatus.COMPLETED }).andWhere('t.createdAt >= :start', { start: startOfDay }).getRawOne();
        if (toCents(sum) + amount > toCents(sender.dailyTransferLimit)) throw new BadRequestException('Daily transfer limit exceeded');

        const senderAfter = toCents(sender.balance) - amount - fee;
        if (senderAfter < toCents(sender.minimumBalance)) throw new BadRequestException('Insufficient balance');
        const receiverAfter = toCents(receiver.balance) + amount;

        // 4) Both sides updated + one ledger record, committed together
        await m.update(Account, sender.id, { balance: fromCents(senderAfter) });
        await m.update(Account, receiver.id, { balance: fromCents(receiverAfter) });
        const tx = await m.save(m.create(Transaction, {
          reference: `TXN-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomBytes(4).toString('hex').toUpperCase()}`,
          type: TxType.TRANSFER, status: TxStatus.COMPLETED,
          amount: fromCents(amount), fee: fromCents(fee), description: dto.description?.trim() || null,
          senderAccountId: sender.id, receiverAccountId: receiver.id,
          senderBalanceAfter: fromCents(senderAfter), receiverBalanceAfter: fromCents(receiverAfter),
          idempotencyKey: key,
        }));
        return tx.id;
      });
      return this.findOneFor({ id: userId, role: Role.CUSTOMER } as AuthUser, txId);
    } catch (e: any) {
      if (e?.code === '23505' && key) { // concurrent duplicate hit the unique index
        const dup = await this.repo.findOneByOrFail({ idempotencyKey: key });
        return this.findOneFor({ id: userId, role: Role.CUSTOMER } as AuthUser, dup.id);
      }
      throw e;
    }
  }

  private baseQuery() {
    return this.repo.createQueryBuilder('t')
      .leftJoinAndSelect('t.senderAccount', 's').leftJoinAndSelect('s.owner', 'so')
      .leftJoinAndSelect('t.receiverAccount', 'r').leftJoinAndSelect('r.owner', 'ro');
  }

  async list(me: AuthUser, f: ListTransactionsDto) {
    const qb = this.baseQuery().orderBy('t.createdAt', 'DESC');
    // Customers are always scoped to their own accounts, no matter what the client sends
    if (me.role === Role.CUSTOMER) qb.where('(s.ownerId = :uid OR r.ownerId = :uid)', { uid: me.id });
    else qb.where('1=1');
    if (f.accountId) qb.andWhere('(t.senderAccountId = :aid OR t.receiverAccountId = :aid)', { aid: f.accountId });
    if (f.q) qb.andWhere('t.reference ILIKE :q', { q: `%${f.q.trim()}%` });
    if (f.type) qb.andWhere('t.type = :type', { type: f.type });
    if (f.from) qb.andWhere('t.createdAt >= :from', { from: new Date(f.from) });
    if (f.to) { const to = new Date(f.to); to.setHours(23, 59, 59, 999); qb.andWhere('t.createdAt <= :to', { to }); }
    const page = f.page ?? 1, limit = f.limit ?? 10;
    const [rows, total] = await qb.skip((page - 1) * limit).take(limit).getManyAndCount();
    return { data: rows.map((t) => this.present(t, me)), meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } };
  }

  async findOneFor(me: AuthUser, id: string) {
    const qb = this.baseQuery().where('(t.id = :id OR t.reference = :id)', { id });
    if (me.role === Role.CUSTOMER) qb.andWhere('(s.ownerId = :uid OR r.ownerId = :uid)', { uid: me.id });
    const tx = await qb.getOne();
    if (!tx) throw new NotFoundException('Transaction not found');
    return this.present(tx, me);
  }

  /** Shapes a row for the client; "direction" is relative to the viewing customer. */
  private present(t: Transaction, me: AuthUser) {
    const mineOut = t.senderAccount?.ownerId === me.id;
    const mineIn = t.receiverAccount?.ownerId === me.id;
    const direction = me.role !== Role.CUSTOMER ? null : mineOut && mineIn ? 'INTERNAL' : mineOut ? 'OUT' : 'IN';
    return {
      id: t.id, reference: t.reference, type: t.type, status: t.status, amount: t.amount, fee: t.fee,
      description: t.description, createdAt: t.createdAt, direction,
      sender: t.senderAccount && { accountNumber: t.senderAccount.accountNumber, name: t.senderAccount.owner?.name },
      receiver: t.receiverAccount && { accountNumber: t.receiverAccount.accountNumber, name: t.receiverAccount.owner?.name },
      balanceAfter: mineOut ? t.senderBalanceAfter : mineIn ? t.receiverBalanceAfter : null,
    };
  }

  /** Customer dashboard numbers, aggregated from real ledger rows. Own-account transfers are excluded. */
  async customerSummary(userId: string) {
    const filter = `t.status = 'COMPLETED' AND (s."ownerId" = $1 OR r."ownerId" = $1) AND s."ownerId" IS DISTINCT FROM r."ownerId"`;
    const from = `FROM transactions t LEFT JOIN accounts s ON s.id = t."senderAccountId" LEFT JOIN accounts r ON r.id = t."receiverAccountId"`;
    const [totals] = await this.ds.query(
      `SELECT COALESCE(SUM(CASE WHEN r."ownerId" = $1 THEN t.amount END),0) AS "totalIn",
              COALESCE(SUM(CASE WHEN s."ownerId" = $1 THEN t.amount + t.fee END),0) AS "totalOut" ${from} WHERE ${filter}`, [userId]);
    const monthly = await this.ds.query(
      `SELECT to_char(date_trunc('month', t."createdAt"), 'Mon') AS month, date_trunc('month', t."createdAt") AS m,
              COALESCE(SUM(CASE WHEN r."ownerId" = $1 THEN t.amount END),0)::float AS "in",
              COALESCE(SUM(CASE WHEN s."ownerId" = $1 THEN t.amount + t.fee END),0)::float AS "out"
       ${from} WHERE ${filter} AND t."createdAt" >= date_trunc('month', now()) - interval '5 months'
       GROUP BY m ORDER BY m`, [userId]);
    const byType = await this.ds.query(
      `SELECT t.type AS type, COUNT(*)::int AS count ${from} WHERE ${filter} GROUP BY t.type`, [userId]);
    return { totalIn: totals.totalIn, totalOut: totals.totalOut, monthly: monthly.map(({ month, in: i, out }: any) => ({ month, in: i, out })), byType };
  }
}
