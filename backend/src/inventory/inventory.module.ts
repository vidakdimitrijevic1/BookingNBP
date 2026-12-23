import { Module } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { InventoryController } from './inventory.controller';
import { RedisModule } from '../redis/redis.module';
import { OffersService } from './offers/offers.service';
import { AvailabilityService } from './availability/availability.service';
import { BlocksService } from './blocks/blocks.service';
import { BookingInventoryService } from './bookings/booking-inventory.service';
import { AuthModule } from '../auth/auth.module';
import { BlocksController } from './blocks/blocks.controller';
import { BookingsController } from './bookings/bookings.controller';
import { CatalogStateService } from './catalog-state/catalog-state.service';

@Module({
  imports: [RedisModule, AuthModule],
  providers: [
    InventoryService,
    OffersService,
    AvailabilityService,
    BlocksService,
    BookingInventoryService,
    CatalogStateService,
  ],
  controllers: [InventoryController, BlocksController, BookingsController],
  exports: [InventoryService],
})
export class InventoryModule {}
