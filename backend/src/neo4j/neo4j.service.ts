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
  city: string;
  amenity: string;
  attraction: string;
  maxDistance: number;
}) {
  const session = this.getDriver().session();

  try {
    const result = await session.run(
      `
      MATCH (a:Apartment)-[:LOCATED_IN]->(:City {name: $city})
      MATCH (a)-[:HAS_AMENITY]->(:Amenity {name: $amenity})
      MATCH (a)-[r:NEAR]->(:Attraction {name: $attraction})
      WHERE r.distanceMeters <= $maxDistance
      RETURN a.id AS id, a.title AS title,
             toFloat(r.distanceMeters) AS distanceMeters
      ORDER BY distanceMeters
      `,
      params,
    );

    return result.records.map((record) => ({
      id: record.get('id'),
      title: record.get('title'),
      distanceMeters: record.get('distanceMeters'),
    }));
  } finally {
    await session.close();
  }
}

  async onModuleDestroy() {
    await this.driver.close();
  }
}
