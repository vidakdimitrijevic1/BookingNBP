import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import neo4j, { Driver } from 'neo4j-driver';
import type { SearchQuery } from '../common/contracts';

interface AccommodationDetail {
  id: string;
  name: string;
  description: string;
  address: string;
  priceCents: number;
  capacity: number;
  imageKey: string | null;
  version: number;
  city: { id: string; name: string; zone: string };
  amenities: Array<{ id: string; name: string }>;
  attractions: Array<{
    id: string;
    name: string;
    categoryId: string;
    categoryName: string;
    distanceMeters: number;
  }>;
}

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

async findApartmentsNearAttractionCategory(params: {
  cityId: string;
  categoryId: string;
  maxMeters: number;
  candidateIds: string[];
}): Promise<Array<{ id: string; distanceMeters: number }>> {
  const session = this.getDriver().session({
    defaultAccessMode: neo4j.session.READ,
  });

  try {
    const result = await session.run(
      `
      MATCH (city:City {id: $cityId})<-[:LOCATED_IN]-(a:Accommodation)
      MATCH (a)-[near:NEAR]->(attraction:Attraction)
            -[:BELONGS_TO]->(:AttractionCategory {id: $categoryId})
      MATCH (attraction)-[:LOCATED_IN]->(city)
      WHERE a.id IN $candidateIds
        AND near.distanceMeters <= $maxMeters
      RETURN a.id AS id,
             toFloat(min(near.distanceMeters)) AS distanceMeters
      ORDER BY distanceMeters, id
      `,
      params,
    );

    return result.records.map((record) => ({
      id: record.get('id'),
      distanceMeters: record.get('distanceMeters'),
    }));
  } finally {
    await session.close();
  }
}

async getAccommodationDetail(id: string): Promise<AccommodationDetail | null> {
  const session = this.getDriver().session({
    defaultAccessMode: neo4j.session.READ,
  });

  try {
    const result = await session.run(
      `
      MATCH (a:Accommodation {id: $id})-[:LOCATED_IN]->(city:City)
      RETURN a {
        .id,
        .name,
        .description,
        .address,
        priceCents: toFloat(a.priceCents),
        capacity: toFloat(a.capacity),
        .imageKey,
        version: toFloat(a.version),
        city: city { .id, .name, .zone },
        amenities: COLLECT {
          MATCH (a)-[:HAS_AMENITY]->(amenity:Amenity)
          RETURN amenity { .id, .name } AS item
          ORDER BY item.name, item.id
        },
        attractions: COLLECT {
          MATCH (a)-[near:NEAR]->(t:Attraction)
                -[:BELONGS_TO]->(category:AttractionCategory)
          RETURN t {
            .id,
            .name,
            categoryId: category.id,
            categoryName: category.name,
            distanceMeters: toFloat(near.distanceMeters)
          } AS item
          ORDER BY item.distanceMeters, item.id
        }
      } AS detail
      `,
      { id },
    );

    return result.records[0]?.get('detail') ?? null;
  } finally {
    await session.close();
  }
}

async findSimilarAccommodations(
  id: string,
  candidateIds?: string[],
): Promise<Array<{
  id: string;
  name: string;
  score: number;
  sharedAmenities: string[];
  sharedAttractions: string[];
}>> {
  const session = this.getDriver().session({
    defaultAccessMode: neo4j.session.READ,
  });

  try {
    const result = await session.run(
      `
      MATCH (original:Accommodation {id: $id})-[:LOCATED_IN]->(city:City)
      MATCH (candidate:Accommodation)-[:LOCATED_IN]->(city)
      WHERE candidate.id <> original.id
        AND ($candidateIds IS NULL OR candidate.id IN $candidateIds)

      WITH candidate,
           abs(original.priceCents - candidate.priceCents) AS priceDifference,
           COLLECT {
             MATCH (original)-[:HAS_AMENITY]->(amenity:Amenity)
                   <-[:HAS_AMENITY]-(candidate)
             WITH DISTINCT amenity
             RETURN amenity.name AS name ORDER BY name
           } AS sharedAmenities,
           COLLECT {
             MATCH (original)-[first:NEAR]->(attraction:Attraction)
                   <-[second:NEAR]-(candidate)
             WHERE first.distanceMeters <= 1000 AND second.distanceMeters <= 1000
             WITH DISTINCT attraction
             RETURN attraction.name AS name ORDER BY name
           } AS sharedAttractions

      WITH candidate, priceDifference, sharedAmenities, sharedAttractions,
           size(sharedAmenities) + 2 * size(sharedAttractions) AS score
      WHERE score > 0
      RETURN candidate.id AS id, candidate.name AS name,
             toFloat(score) AS score, sharedAmenities, sharedAttractions
      ORDER BY score DESC, priceDifference ASC, id ASC
      LIMIT 3
      `,
      { id, candidateIds: candidateIds ?? null },
    );

    return result.records.map((record) => ({
      id: record.get('id'),
      name: record.get('name'),
      score: record.get('score'),
      sharedAmenities: record.get('sharedAmenities'),
      sharedAttractions: record.get('sharedAttractions'),
    }));
  } finally {
    await session.close();
  }
}

async filterApartmentsForSearch(
  params: Pick<
    SearchQuery,
    'cityId' | 'amenityIds' | 'attractionId' | 'categoryId' | 'maxMeters'
  > & { candidateIds: string[] },
): Promise<Array<{ id: string; nearestMeters: number | null }>> {
  const session = this.getDriver().session({
    defaultAccessMode: neo4j.session.READ,
  });

  try {
    const result = await session.run(
      `
      MATCH (a:Accommodation)-[:LOCATED_IN]->(city:City {id: $cityId})
      WHERE a.id IN $candidateIds

      OPTIONAL MATCH (a)-[:HAS_AMENITY]->(amenity:Amenity)
      WHERE amenity.id IN $amenityIds
      WITH a, city, count(DISTINCT amenity.id) AS matchedCount
      WHERE matchedCount = size($amenityIds)

      OPTIONAL MATCH (a)-[near:NEAR]->(t:Attraction)-[:LOCATED_IN]->(city)
      WHERE ($attractionId IS NOT NULL OR $categoryId IS NOT NULL)
        AND ($attractionId IS NULL OR t.id = $attractionId)
        AND ($categoryId IS NULL OR EXISTS {
          MATCH (t)-[:BELONGS_TO]->(:AttractionCategory {id: $categoryId})
        })
        AND near.distanceMeters <= $maxMeters

      WITH a, min(near.distanceMeters) AS nearestMeters
      WHERE ($attractionId IS NULL AND $categoryId IS NULL)
        OR nearestMeters IS NOT NULL
      RETURN a.id AS id, toFloat(nearestMeters) AS nearestMeters
      ORDER BY id
      `,
      {
        ...params,
        amenityIds: [...new Set(params.amenityIds ?? [])],
        attractionId: params.attractionId ?? null,
        categoryId: params.categoryId ?? null,
        maxMeters: params.maxMeters ?? 1000,
      },
    );

    return result.records.map((record) => ({
      id: record.get('id'),
      nearestMeters: record.get('nearestMeters'),
    }));
  } finally {
    await session.close();
  }
}
async getCityCatalogStats(): Promise<Array<{
  cityId: string;
  cityName: string;
  totalApartments: number;
  amenities: Array<{ id: string; name: string; apartmentCount: number }>;
}>> {
  const session = this.getDriver().session({
    defaultAccessMode: neo4j.session.READ,
  });

  try {
    const result = await session.run(`
      MATCH (city:City)
      WHERE city.id IS NOT NULL
      OPTIONAL MATCH (a:Accommodation)-[:LOCATED_IN]->(city)
      WITH city, count(DISTINCT a) AS totalApartments

      RETURN city.id AS cityId, city.name AS cityName,
             toFloat(totalApartments) AS totalApartments,
             COLLECT {
               MATCH (a:Accommodation)-[:LOCATED_IN]->(city)
               MATCH (a)-[:HAS_AMENITY]->(amenity:Amenity)
               WITH amenity, count(DISTINCT a) AS apartmentCount
               RETURN amenity {
                 .id,
                 .name,
                 apartmentCount: toFloat(apartmentCount)
               } AS item
               ORDER BY item.name, item.id
             } AS amenities
      ORDER BY cityName, cityId
    `);

    return result.records.map((record) => ({
      cityId: record.get('cityId'),
      cityName: record.get('cityName'),
      totalApartments: record.get('totalApartments'),
      amenities: record.get('amenities'),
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
