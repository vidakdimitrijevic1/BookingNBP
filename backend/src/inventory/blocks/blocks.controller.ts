import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Query,
  Body,
  Headers,
  Req,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
} from '@nestjs/common';

import { ApiTags, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';

import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import type { AuthenticatedRequest } from '../../auth/jwt-auth.guard';
import { RolesGuard } from '../../auth/roles.guard';
import { Roles } from '../../auth/roles.decorator';

import { BlockDatesDto, CreateBlockDto } from './block.dto';

import {
  requireIdempotencyKey,
  requireVersion,
} from '../../common/http-headers';

import { BlocksService } from './blocks.service';

@ApiTags('Host calendar')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(['HOST'])
@Controller('host')
export class BlocksController {
  constructor(private readonly blocksService: BlocksService) {}

  @ApiQuery({
    name: 'from',
    required: true,
    type: String,
    example: '2027-02-10',
  })
  @ApiQuery({
    name: 'to',
    required: true,
    type: String,
    example: '2027-02-13',
  })
  @Get('accommodations/:a/calendar')
  getHostCalendar(
    @Req() request: AuthenticatedRequest,
    @Param('a', ParseUUIDPipe) a: string,
    @Query() query: BlockDatesDto,
  ) {
    return this.blocksService.getHostCalendar(request.user, a, query);
  }

  @Post('accommodations/:a/blocks')
  createBlock(
    @Req() request: AuthenticatedRequest,
    @Param('a', ParseUUIDPipe) a: string,
    @Body() body: CreateBlockDto,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.blocksService.createBlock(
      request.user,
      a,
      body,
      requireIdempotencyKey(key),
    );
  }

  @Get('blocks/:id')
  getBlock(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.blocksService.getBlock(request.user, id);
  }

  @Put('blocks/:id')
  updateBlock(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: BlockDatesDto,
    @Headers('if-match') version?: string,
  ) {
    return this.blocksService.updateBlock(request.user, id, {
      ...body,
      version: requireVersion(version),
    });
  }

  @Delete('blocks/:id')
  @HttpCode(204)
  async removeBlock(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') version?: string,
  ): Promise<void> {
    await this.blocksService.removeBlock(
      request.user,
      id,
      requireVersion(version),
    );
  }
}
