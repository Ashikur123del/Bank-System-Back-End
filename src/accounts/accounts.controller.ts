import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { IsEnum, IsNumber, IsOptional, IsUUID, Min } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { AccountStatus, AccountType, Role } from '../common/enums';
import { AccountsService } from './accounts.service';

class CreateAccountDto { @IsUUID() ownerId: string; @IsEnum(AccountType) type: AccountType }
class StatusDto { @IsEnum(AccountStatus) status: AccountStatus }
class LimitsDto {
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) dailyTransferLimit?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) maxSingleTransaction?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) minimumBalance?: number;
}

@Controller('accounts')
export class AccountsController {
  constructor(private accounts: AccountsService) {}

  @Get('mine') mine(@CurrentUser() me: AuthUser) { return this.accounts.mine(me.id); }

  @Roles(Role.ADMIN, Role.STAFF) @Get() all() { return this.accounts.all(); }
  @Roles(Role.ADMIN, Role.STAFF) @Post() create(@Body() dto: CreateAccountDto) { return this.accounts.create(dto.ownerId, dto.type); }

  // Freezing and limits are bank-wide controls: admin only
  @Roles(Role.ADMIN) @Patch(':id/status')
  status(@Param('id', ParseUUIDPipe) id: string, @Body() dto: StatusDto) { return this.accounts.setStatus(id, dto.status); }
  @Roles(Role.ADMIN) @Patch(':id/limits')
  limits(@Param('id', ParseUUIDPipe) id: string, @Body() dto: LimitsDto) { return this.accounts.setLimits(id, dto); }
}
