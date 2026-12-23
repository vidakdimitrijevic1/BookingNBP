import { Module } from '@nestjs/common';
import { SearchService } from './search.service';
import { SearchController } from './search.controller';
import { InventoryModule } from '../inventory/inventory.module';
import { CatalogModule } from '../catalog/catalog.module';

@Module({
  imports: [InventoryModule, CatalogModule],
  providers: [SearchService],
  controllers: [SearchController],
})
export class SearchModule {}
