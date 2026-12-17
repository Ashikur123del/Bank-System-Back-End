import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, Min, MinLength } from 'class-validator';
import { LoanType } from '../common/enums';

export class ApplyLoanDto {
  @IsUUID()
  accountId: string;

  @IsEnum(LoanType)
  loanType: LoanType;

  @IsInt()
  @Min(10000) // min $100.00
  requestedAmountCents: number;

  @IsInt()
  @Min(3)
  @Max(360)
  durationMonths: number;

  @IsInt()
  @Min(0)
  monthlyIncomeCents: number;

  @IsString()
  @MinLength(2)
  employmentStatus: string;

  @IsString()
  @MinLength(5)
  description: string;
}

export class StaffReviewLoanDto {
  @IsString()
  @MinLength(3)
  staffNotes: string;
}

export class AdminDecisionLoanDto {
  @IsOptional()
  @IsInt()
  @Min(10000)
  approvedAmountCents?: number;

  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(5000)
  interestRateBps?: number;

  @IsOptional()
  @IsString()
  staffNotes?: string;
}

export class RepayLoanDto {
  @IsUUID()
  accountId: string;

  @IsOptional()
  @IsUUID()
  repaymentId?: string;
}
