import { Controller, Get, UseGuards, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { Response } from 'express';
import { AnalyticsService } from './analytics.service';
import { JwtAuthGuard } from 'src/guards/jwt-auth.guard';
import { RolesGuard } from 'src/guards/roles.guard';
import { Roles } from 'src/decorator/roles.decorator';
import { GetUser } from 'src/decorator/user.decorator';
import { USER_ROLES } from 'src/constants/user.constant';
import { ANALYTICS_ROUTES } from './constants/routes';

@Controller(ANALYTICS_ROUTES.ANALYTICS)
@ApiTags('Analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get()
  @Roles(USER_ROLES.CUSTOMER, USER_ROLES.VENDOR)
  @ApiOperation({
    summary: 'Get analytics',
    description:
      'Retrieve analytics based on user role. For customers: average bookings, total events, key metrics (total spent, favourite services count, completed events), and new bookings. For vendors: total customers, repeat customers, average CLV, key metrics (total revenue, monthly bookings, average rating, repeat rate), and new bookings',
  })
  async getAnalytics(@GetUser('id') userId: string, @Res() res: Response) {
    const response = await this.analyticsService.getAnalytics(userId);
    return res.status(response.status).json(response);
  }
}
