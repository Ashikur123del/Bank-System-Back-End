import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomInt } from 'crypto';
import { Repository } from 'typeorm';
import { AccountStatus, AccountType } from '../common/enums';
import { Account } from './account.entity';

@Injectable()
export class AccountsService {
  constructor(@InjectRepository(Account) private repo: Repository<Account>) {}

  mine(ownerId: string) { return this.repo.find({ where: { ownerId }, order: { createdAt: 'ASC' } }); }
  all() { return this.repo.find({ relations: { owner: true }, order: { createdAt: 'DESC' }, take: 200 }); }

  async create(ownerId: string, type: AccountType) {
    for (let i = 0; i < 5; i++) {
      const accountNumber = 'BNK' + String(randomInt(0, 1e10)).padStart(10, '0');
      if (!(await this.repo.exist({ where: { accountNumber } }))) {
        return this.repo.save(this.repo.create({ ownerId, type, accountNumber }));
      }
    }
    throw new Error('Could not generate a unique account number');
  }

  async setStatus(id: string, status: AccountStatus) {
    if (!(await this.repo.exist({ where: { id } }))) throw new NotFoundException('Account not found');
    await this.repo.update(id, { status });
    return this.repo.findOneByOrFail({ id });
  }

  async setLimits(id: string, l: { dailyTransferLimit?: number; maxSingleTransaction?: number; minimumBalance?: number }) {
    if (!(await this.repo.exist({ where: { id } }))) throw new NotFoundException('Account not found');
    const patch: Record<string, string> = {};
    for (const [k, v] of Object.entries(l)) if (v !== undefined) patch[k] = v.toFixed(2);
    await this.repo.update(id, patch);
    return this.repo.findOneByOrFail({ id });
  }
}
