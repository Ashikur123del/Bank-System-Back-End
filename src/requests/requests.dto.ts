import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Min, MinLength } from 'class-validator';
import { RequestType } from '../common/enums';

export class CreateBalanceRequestDto {
  @IsUUID()
  accountId: string;

  @IsEnum(RequestType)
  type: RequestType;

  @IsInt()
  @Min(100) // min $1.00
  amountCents: number;

  @IsString()
  @MinLength(3)
  description: string;
}

export class ReviewBalanceRequestDto {
  @IsOptional()
  @IsString()
  reviewNote?: string;
}
