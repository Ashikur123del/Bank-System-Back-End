import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { Role } from '../common/enums';
import { ListTransactionsDto, TransferDto } from './transactions.dto';
import { TransactionsService } from './transactions.service';

@Controller('transactions')
export class TransactionsController {
  constructor(private tx: TransactionsService) {}

  @Roles(Role.CUSTOMER) @Post('transfer')
  transfer(@CurrentUser() me: AuthUser, @Body() dto: TransferDto) { return this.tx.transfer(me.id, dto); }

  @Roles(Role.CUSTOMER) @Get('summary')
  summary(@CurrentUser() me: AuthUser) { return this.tx.customerSummary(me.id); }

  @Get() list(@CurrentUser() me: AuthUser, @Query() q: ListTransactionsDto) { return this.tx.list(me, q); }
  @Get(':id') one(@CurrentUser() me: AuthUser, @Param('id') id: string) { return this.tx.findOneFor(me, id); }
}
