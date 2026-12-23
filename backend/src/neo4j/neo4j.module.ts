import { Module } from '@nestjs/common';
import { CatalogRepository } from '../catalog/catalog.repository';
import { Neo4jService } from './neo4j.service';

@Module({
  providers: [Neo4jService, CatalogRepository],
  exports: [Neo4jService, CatalogRepository],
})
export class Neo4jModule {}