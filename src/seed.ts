import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';
import { AccountsService } from './accounts/accounts.service';
import { Account } from './accounts/account.entity';
import { AccountType, Role } from './common/enums';
import { Transaction } from './transactions/transaction.entity';
import { TxStatus, TxType } from './common/enums';
import { UsersService } from './users/users.service';

async function run() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const users = app.get(UsersService), accounts = app.get(AccountsService), ds = app.get(DataSource);

  const get = async (email: string, name: string, role: Role, pin?: string) =>
    (await users.findByEmail(email).then((u) => u && users.findById(u.id))) ?? (await users.create({ name, email, password: 'Password@123', role, pin }));

  await get('admin@bank.demo', 'Amina Rahman', Role.ADMIN);
  await get('staff@bank.demo', 'Tanvir Hasan', Role.STAFF);
  const rafi = await get('customer@bank.demo', 'Rafi Ahmed', Role.CUSTOMER, '1234');
  const nusrat = await get('nusrat@bank.demo', 'Nusrat Jahan', Role.CUSTOMER, '1234');

  for (const [u, types] of [[rafi, [AccountType.SAVINGS, AccountType.CURRENT]], [nusrat, [AccountType.SAVINGS]]] as const) {
    if ((await accounts.mine(u.id)).length) continue;
    for (const t of types) await accounts.create(u.id, t);
  }
  const [rafiSav] = await accounts.mine(rafi.id);
  const [nusSav] = await accounts.mine(nusrat.id);
  const repo = ds.getRepository(Account);

  if (!(await ds.getRepository(Transaction).count())) {
    // Opening balances recorded as completed deposits so the ledger always explains the balance
    const ledger = [
      { acc: rafiSav, amount: 250000, ago: 150 }, { acc: rafiSav, amount: 80000, ago: 90 },
      { acc: rafiSav, amount: 45000, ago: 40 }, { acc: nusSav, amount: 120000, ago: 60 },
    ];
    for (const [i, l] of ledger.entries()) {
      const bal = Number((await repo.findOneByOrFail({ id: l.acc.id })).balance) + l.amount;
      await repo.update(l.acc.id, { balance: bal.toFixed(2) });
      await ds.getRepository(Transaction).save({
        reference: `TXN-SEED-${1000 + i}`, type: TxType.DEPOSIT, status: TxStatus.COMPLETED,
        amount: l.amount.toFixed(2), receiverAccountId: l.acc.id, receiverBalanceAfter: bal.toFixed(2),
        description: 'Cash deposit', createdAt: new Date(Date.now() - l.ago * 86400000),
      });
    }
  }
  console.log('Seed complete. Password for all users: Password@123  |  PIN: 1234');
  await app.close();
}
run();
