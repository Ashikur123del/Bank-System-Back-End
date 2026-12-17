import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from './accounts/accounts.module';
import { Account } from './accounts/account.entity';
import { AnalyticsModule } from './analytics/analytics.module';
import { AuthModule } from './auth/auth.module';
import { LoanRepayment } from './loans/loan-repayment.entity';
import { Loan } from './loans/loan.entity';
import { LoansModule } from './loans/loans.module';
import { BalanceRequest } from './requests/balance-request.entity';
import { RequestsModule } from './requests/requests.module';
import { Transaction } from './transactions/transaction.entity';
import { TransactionsModule } from './transactions/transactions.module';
import { User } from './users/user.entity';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        type: 'postgres',
        url: cfg.getOrThrow('DATABASE_URL'),
        ssl: cfg.get('DATABASE_SSL') === 'true' ? { rejectUnauthorized: false } : false,
        entities: [User, Account, Transaction, Loan, LoanRepayment, BalanceRequest],
        synchronize: true, // assessment convenience; use migrations in real production
      }),
    }),
    UsersModule, AccountsModule, TransactionsModule, AuthModule, LoansModule, RequestsModule, AnalyticsModule,
  ],
})
export class AppModule {}
