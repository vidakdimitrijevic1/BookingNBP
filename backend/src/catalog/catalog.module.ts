import { Module } from '@nestjs/common';
import { Neo4jModule } from '../neo4j/neo4j.module';
import { InventoryModule } from '../inventory/inventory.module';
import { AuthModule } from '../auth/auth.module';
import { CatalogService } from './catalog.service';
import { GraphService } from './graph.service';
import { SyncService } from './sync.service';
import { CatalogController } from './catalog.controller';
import { AccommodationsController } from './accommodations.controller';

@Module({
  imports: [Neo4jModule, InventoryModule, AuthModule],
  providers: [CatalogService, GraphService, SyncService],
  controllers: [CatalogController, AccommodationsController],
  exports: [CatalogService, GraphService, SyncService],
})
export class CatalogModule {}
