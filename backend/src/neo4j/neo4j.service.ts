import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import neo4j, { Driver } from 'neo4j-driver';

@Injectable()
export class Neo4jService implements OnModuleInit, OnModuleDestroy {
  private driver: Driver;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit() {
    this.driver = neo4j.driver(
      this.configService.getOrThrow<string>('NEO4J_URI'),
      neo4j.auth.basic(
        this.configService.getOrThrow<string>('NEO4J_USERNAME'),
        this.configService.getOrThrow<string>('NEO4J_PASSWORD'),
      ),
    );

    await this.driver.verifyConnectivity();
    
  }
  

  getDriver(): Driver {
    return this.driver;
  }

  async findApartmentsNearAttraction(params: {
  cityId: string;
  attractionId: string;
  maxMeters: number;
  candidateIds: string[];
}): Promise<Array<{
  id: string;
  attractionId: string;
  distanceMeters: number;
}>> {
  const session = this.getDriver().session({
    defaultAccessMode: neo4j.session.READ,
  });

  try {
    const result = await session.run(
      `
      MATCH (city:City {id: $cityId})<-[:LOCATED_IN]-(a:Accommodation)
      MATCH (a)-[r:NEAR]->(t:Attraction {id: $attractionId})-[:LOCATED_IN]->(city)
      WHERE a.id IN $candidateIds
        AND r.distanceMeters <= $maxMeters
      RETURN a.id AS id, t.id AS attractionId,
             toFloat(r.distanceMeters) AS distanceMeters
      ORDER BY distanceMeters, id
      `,
      params,
    );

    return result.records.map((record) => ({
      id: record.get('id'),
      attractionId: record.get('attractionId'),
      distanceMeters: record.get('distanceMeters'),
    }));
  } finally {
    await session.close();
  }
}

  async filterApartmentsByAmenities(params: {
  cityId: string;
  candidateIds: string[];
  amenityIds: string[];
}): Promise<string[]> {
  const amenityIds = [...new Set(params.amenityIds)];
  const session = this.getDriver().session({
    defaultAccessMode: neo4j.session.READ,
  });

  try {
    const result = await session.run(
      `
      MATCH (a:Accommodation)-[:LOCATED_IN]->(:City {id: $cityId})
      WHERE a.id IN $candidateIds
      OPTIONAL MATCH (a)-[:HAS_AMENITY]->(amenity:Amenity)
      WHERE amenity.id IN $amenityIds
      WITH a, count(DISTINCT amenity.id) AS matchedCount
      WHERE matchedCount = size($amenityIds)
      RETURN a.id AS id
      `,
      { ...params, amenityIds },
    );

    return result.records.map((record) => record.get('id'));
  } finally {
    await session.close();
  }
}

  async onModuleDestroy() {
    await this.driver.close();
  }
}
