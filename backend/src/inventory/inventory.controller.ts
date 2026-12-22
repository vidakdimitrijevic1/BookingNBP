import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';

import { ApiTags } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { AvailabilityQueryDto } from './availability/availability.dto';

@ApiTags('Inventory')
@Controller()
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('accommodations/:a/availability')
  async checkAvailability(
    @Param('a', ParseUUIDPipe) a: string,
    @Query() query: AvailabilityQueryDto,
  ) {
    return this.inventoryService.checkAvailability(a, {
      from: query.from,
      to: query.to,
      guests: Number(query.guests),
    });
  }
}
