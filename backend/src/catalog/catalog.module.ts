import { Module } from '@nestjs/common';
import { Neo4jModule } from '../neo4j/neo4j.module';
import { CatalogService } from './catalog.service';
import { GraphService } from './graph.service';

@Module({
  imports: [Neo4jModule],
  providers: [CatalogService, GraphService],
  exports: [CatalogService, GraphService],
})
export class CatalogModule {}
