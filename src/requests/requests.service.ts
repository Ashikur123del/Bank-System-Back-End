import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Account } from '../accounts/account.entity';
import { AccountStatus, RequestStatus, RequestType, TxStatus, TxType } from '../common/enums';
import { Transaction } from '../transactions/transaction.entity';
import { BalanceRequest } from './balance-request.entity';
import { CreateBalanceRequestDto, ReviewBalanceRequestDto } from './requests.dto';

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
export class RequestsService {
  constructor(
    @InjectRepository(BalanceRequest) private readonly requests: Repository<BalanceRequest>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    private readonly dataSource: DataSource,
  ) {}

  async create(userId: string, dto: CreateBalanceRequestDto) {
    const account = await this.accounts.findOne({ where: { id: dto.accountId, ownerId: userId } });
    if (!account) throw new NotFoundException('Account not found');
    if (account.status !== AccountStatus.ACTIVE) {
      throw new BadRequestException('Account is frozen');
    }

    if (dto.type === RequestType.WITHDRAWAL) {
      const bal = toCents(account.balance);
      const minBal = toCents(account.minimumBalance);
      if (bal - BigInt(dto.amountCents) < minBal) {
        throw new BadRequestException('Insufficient balance for withdrawal request');
      }
    }

    const req = this.requests.create({
      userId,
      accountId: dto.accountId,
      type: dto.type,
      amountCents: String(dto.amountCents),
      description: dto.description,
      status: RequestStatus.PENDING,
    });
    return this.requests.save(req);
  }

  async findMy(userId: string) {
    return this.requests.find({
      where: { userId },
      relations: ['account'],
      order: { createdAt: 'DESC' },
    });
  }

  async findAll(status?: RequestStatus) {
    const where = status ? { status } : {};
    return this.requests.find({
      where,
      relations: ['user', 'account'],
      order: { createdAt: 'DESC' },
    });
  }

  async approve(id: string, reviewerId: string, dto: ReviewBalanceRequestDto) {
    return this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(BalanceRequest, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!req) throw new NotFoundException('Request not found');
      if (req.userId === reviewerId) {
        throw new ForbiddenException('You cannot approve your own request');
      }
      if (req.status !== RequestStatus.PENDING) {
        throw new BadRequestException('Request has already been processed');
      }

      const account = await manager.findOne(Account, {
        where: { id: req.accountId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account) throw new NotFoundException('Account not found');
      if (account.status !== AccountStatus.ACTIVE) {
        throw new BadRequestException('Account is frozen');
      }

      const amount = BigInt(req.amountCents);
      const currentBal = toCents(account.balance);
      let newBal: bigint;

      if (req.type === RequestType.DEPOSIT) {
        newBal = currentBal + amount;
      } else {
        const minBal = toCents(account.minimumBalance);
        if (currentBal - amount < minBal) {
          throw new BadRequestException('Insufficient account balance');
        }
        newBal = currentBal - amount;
      }

      account.balance = fromCents(newBal);
      await manager.save(Account, account);

      const prefix = req.type === RequestType.DEPOSIT ? 'DP' : 'WD';
      const txRef = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const tx = manager.create(Transaction, {
        reference: txRef,
        type: req.type === RequestType.DEPOSIT ? TxType.DEPOSIT : TxType.WITHDRAWAL,
        status: TxStatus.COMPLETED,
        senderAccountId: req.type === RequestType.WITHDRAWAL ? account.id : null,
        receiverAccountId: req.type === RequestType.DEPOSIT ? account.id : null,
        amount: fromCents(amount),
        fee: '0.00',
        senderBalanceAfter: req.type === RequestType.WITHDRAWAL ? fromCents(newBal) : null,
        receiverBalanceAfter: req.type === RequestType.DEPOSIT ? fromCents(newBal) : null,
        description: req.description,
      });
      const savedTx = await manager.save(Transaction, tx);

      req.status = RequestStatus.APPROVED;
      req.reviewedById = reviewerId;
      req.reviewNote = dto.reviewNote ?? null;
      req.transactionId = savedTx.id;
      return manager.save(BalanceRequest, req);
    });
  }

  async reject(id: string, reviewerId: string, dto: ReviewBalanceRequestDto) {
    const req = await this.requests.findOne({ where: { id } });
    if (!req) throw new NotFoundException('Request not found');
    if (req.userId === reviewerId) {
      throw new ForbiddenException('You cannot reject your own request');
    }
    if (req.status !== RequestStatus.PENDING) {
      throw new BadRequestException('Request has already been processed');
    }
    req.status = RequestStatus.REJECTED;
    req.reviewedById = reviewerId;
    req.reviewNote = dto.reviewNote ?? null;
    return this.requests.save(req);
  }
}
