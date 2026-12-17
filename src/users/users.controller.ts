import { Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { IsEmail, IsEnum, IsOptional, IsString, Matches, MinLength } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { Role, UserStatus } from '../common/enums';
import { UsersService } from './users.service';

class CreateUserDto {
  @IsString() @MinLength(2) name: string;
  @IsEmail() email: string;
  @IsString() @MinLength(8) password: string;
  @IsOptional() @IsEnum(Role) role?: Role;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @Matches(/^\d{4,6}$/) pin?: string;
}
class StatusDto { @IsEnum(UserStatus) status: UserStatus }
class PinDto { @Matches(/^\d{4,6}$/, { message: 'PIN must be 4 to 6 digits' }) pin: string }

@Controller('users')
export class UsersController {
  constructor(private users: UsersService) {}

  @Roles(Role.ADMIN, Role.STAFF) @Get()
  list(@Query('search') search?: string, @Query('role') role?: Role) { return this.users.list(search, role); }

  /** Staff may only register customers; only admins can create staff/admin users. */
  @Roles(Role.ADMIN, Role.STAFF) @Post()
  create(@Body() dto: CreateUserDto, @CurrentUser() me: AuthUser) {
    const role = dto.role ?? Role.CUSTOMER;
    if (me.role === Role.STAFF && role !== Role.CUSTOMER) throw new ForbiddenException('Staff can only register customers');
    return this.users.create({ ...dto, role });
  }

  @Roles(Role.ADMIN) @Patch(':id/status')
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: StatusDto) { return this.users.setStatus(id, dto.status); }

  @Patch('me/pin')
  setPin(@CurrentUser() me: AuthUser, @Body() dto: PinDto) { return this.users.setPin(me.id, dto.pin); }
}
