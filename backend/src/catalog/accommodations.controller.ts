import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Req,
  Headers,
  HttpCode,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';

import { ApiTags, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { CatalogService } from './catalog.service';
import { SyncService } from './sync.service';
import { AccommodationDto, CreateAccommodationDto } from './accommodation.dto';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { requireVersion } from '../common/http-headers';

@ApiTags('Accommodations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(['HOST'])
@Controller()
export class AccommodationsController {
  constructor(
    private readonly catalogService: CatalogService,
    private readonly syncService: SyncService,
  ) {}

  @Get('host/accommodations')
  async listHostAccommodations(@Req() request: AuthenticatedRequest) {
    return {
      items: await this.catalogService.listHostAccommodations(request.user.id),
    };
  }

  @Post('accommodations')
  createAccommodation(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateAccommodationDto,
  ) {
    const { id, ...input } = body;

    return this.syncService.createAccommodation(id, request.user.id, input);
  }

  @Put('accommodations/:id')
  @ApiHeader({ name: 'If-Match', required: true, example: '1' })
  updateAccommodation(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') version: string,
    @Body() input: AccommodationDto,
  ) {
    return this.syncService.updateAccommodation(
      id,
      request.user.id,
      requireVersion(version),
      input,
    );
  }

  @Delete('accommodations/:id')
  @HttpCode(204)
  @ApiHeader({ name: 'If-Match', required: true, example: '1' })
  deleteAccommodation(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') version: string,
  ) {
    return this.syncService.deleteAccommodation(
      id,
      request.user.id,
      requireVersion(version),
    );
  }
}
