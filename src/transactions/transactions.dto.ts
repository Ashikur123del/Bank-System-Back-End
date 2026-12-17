import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { TxType } from '../common/enums';

export class TransferDto {
  @IsUUID() fromAccountId: string;
  @Matches(/^[A-Z0-9]{8,20}$/, { message: 'Enter a valid account number' }) toAccountNumber: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(1, { message: 'Minimum transfer is 1.00' }) @Max(10_000_000) amount: number;
  @IsOptional() @IsString() @MaxLength(140) description?: string;
  @Matches(/^\d{4,6}$/, { message: 'PIN must be 4 to 6 digits' }) pin: string;
  @IsOptional() @IsString() @MaxLength(64) idempotencyKey?: string;
}

export class ListTransactionsDto {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsEnum(TxType) type?: TxType;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsUUID() accountId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number = 10;
}
