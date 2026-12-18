import { Controller, Post, Get, Param } from '@nestjs/common';
import { InventoryService } from './inventory.service';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Post('test-offer')
  async testOffer() {
    await this.inventoryService.upsertOffer({
      id: 'demo-1',
      cityId: 'demo-nis',
      hostId: 'demo-host',
      name: 'Apartman Centar',
      priceCents: 5000,
      capacity: 4,
      zone: 'Europe/Belgrade',
      version: 1,
    });

    return { success: true };
  }

  @Get('test-offer/:id')
  async testGetOffer(@Param('id') id: string) {
    return this.inventoryService.getOffer(id);
  }
}
