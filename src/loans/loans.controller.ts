import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { LoanStatus, Role } from '../common/enums';
import { AdminDecisionLoanDto, ApplyLoanDto, RepayLoanDto, StaffReviewLoanDto } from './loans.dto';
import { LoansService } from './loans.service';

@Controller('loans')
export class LoansController {
  constructor(private readonly loans: LoansService) {}

  @Post()
  @Roles(Role.CUSTOMER)
  apply(@CurrentUser() user: { id: string }, @Body() dto: ApplyLoanDto) {
    return this.loans.apply(user.id, dto);
  }

  @Get('my')
  @Roles(Role.CUSTOMER)
  findMyLoans(@CurrentUser() user: { id: string }) {
    return this.loans.findMyLoans(user.id);
  }

  @Get()
  @Roles(Role.ADMIN, Role.STAFF)
  findAll(@Query('status') status?: LoanStatus) {
    return this.loans.findAll(status);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: { id: string; role: Role }) {
    return this.loans.findOne(id, user.id, user.role);
  }

  @Patch(':id/review')
  @Roles(Role.STAFF)
  staffReview(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Body() dto: StaffReviewLoanDto,
  ) {
    return this.loans.staffReview(id, user.id, dto);
  }

  @Patch(':id/approve')
  @Roles(Role.ADMIN)
  adminApprove(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Body() dto: AdminDecisionLoanDto,
  ) {
    return this.loans.adminApprove(id, user.id, dto);
  }

  @Patch(':id/reject')
  @Roles(Role.ADMIN)
  adminReject(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Body() dto: AdminDecisionLoanDto,
  ) {
    return this.loans.adminReject(id, user.id, dto.staffNotes);
  }

  @Post(':id/repay')
  @Roles(Role.CUSTOMER)
  repay(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Body() dto: RepayLoanDto,
  ) {
    return this.loans.repay(id, user.id, dto);
  }
}
