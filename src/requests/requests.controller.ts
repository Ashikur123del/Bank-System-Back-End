import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { RequestStatus, Role } from '../common/enums';
import { CreateBalanceRequestDto, ReviewBalanceRequestDto } from './requests.dto';
import { RequestsService } from './requests.service';

@Controller('requests')
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Post()
  @Roles(Role.CUSTOMER)
  create(@CurrentUser() user: { id: string }, @Body() dto: CreateBalanceRequestDto) {
    return this.requests.create(user.id, dto);
  }

  @Get('my')
  @Roles(Role.CUSTOMER)
  findMy(@CurrentUser() user: { id: string }) {
    return this.requests.findMy(user.id);
  }

  @Get()
  @Roles(Role.ADMIN, Role.STAFF)
  findAll(@Query('status') status?: RequestStatus) {
    return this.requests.findAll(status);
  }

  @Patch(':id/approve')
  @Roles(Role.ADMIN, Role.STAFF)
  approve(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Body() dto: ReviewBalanceRequestDto,
  ) {
    return this.requests.approve(id, user.id, dto);
  }

  @Patch(':id/reject')
  @Roles(Role.ADMIN, Role.STAFF)
  reject(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Body() dto: ReviewBalanceRequestDto,
  ) {
    return this.requests.reject(id, user.id, dto);
  }
}
