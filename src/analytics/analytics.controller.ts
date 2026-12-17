import { Controller, Get } from '@nestjs/common';
import { Roles } from '../common/auth.decorators';
import { Role } from '../common/enums';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  @Roles(Role.ADMIN, Role.STAFF)
  getOverview() {
    return this.analytics.getAdminOverview();
  }
}
