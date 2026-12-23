import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Body,
  Headers,
  Req,
  Res,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
} from '@nestjs/common';

import type { Response } from 'express';

import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import type { AuthenticatedRequest } from '../../auth/jwt-auth.guard';
import { RolesGuard } from '../../auth/roles.guard';
import { Roles } from '../../auth/roles.decorator';

import { BookingInventoryService } from './booking-inventory.service';
import { CreateHoldDto, BookingListDto } from './booking.dto';

import {
  requireIdempotencyKey,
  requireVersion,
} from '../../common/http-headers';

@ApiTags('Bookings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(['GUEST'])
@Controller()
export class BookingsController {
  constructor(private readonly bookingService: BookingInventoryService) {}

  @Post('holds')
  createHold(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateHoldDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.bookingService.createHold(
      request.user,
      body,
      requireIdempotencyKey(key),
    );
  }

  @Get('holds/:id')
  getHold(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bookingService.getHold(request.user, id);
  }

  @Delete('holds/:id')
  @HttpCode(204)
  async releaseHold(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.bookingService.releaseHold(request.user, id);
  }

  @Post('holds/:id/confirm')
  async confirmHold(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.bookingService.confirmHold(request.user, id);

    response.status(result.created ? 201 : 200).json(result.booking);
  }

  @Get('me/reservations')
  listBookings(
    @Req() request: AuthenticatedRequest,
    @Query() query: BookingListDto,
  ) {
    return this.bookingService.listGuestBookings(request.user, {
      status: query.status,
      page: query.page ? Number(query.page) : undefined,
      size: query.size ? Number(query.size) : undefined,
    });
  }

  @Get('reservations/:id')
  getBooking(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bookingService.getBooking(request.user, id);
  }

  @Delete('reservations/:id')
  @HttpCode(204)
  async cancelBooking(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') version?: string,
  ): Promise<void> {
    await this.bookingService.cancelBooking(
      request.user,
      id,
      requireVersion(version),
    );
  }
}
