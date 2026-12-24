import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ManagedTransaction } from 'neo4j-driver';
import type { Offer } from '../common/contracts';
import type { AttractionInput, AccommodationInput } from './catalog-input';

export interface CategoryRecord {
  id: string;
  name: string;
  version: number;
}

export interface AttractionRecord extends AttractionInput {
  id: string;
  version: number;
  cityName: string;
  categoryName: string;
}

export interface AccommodationRecord extends Offer {
  address: string;
  description: string;
  imageKey: string | null;
  amenityIds: string[];
  near: AccommodationInput['near'];
}

export const CATEGORY = `n { .id, .name, version: toFloat(n.version) }`;

export const ATTRACTION = `n {
  .id, .name, .description, version: toFloat(n.version),
  cityId: city.id, cityName: city.name,
  categoryId: category.id, categoryName: category.name
}`;

export const ACCOMMODATION = `n {
  .id, .name, .hostId, .description, .address, .imageKey,
  version: toFloat(n.version), priceCents: toFloat(n.priceCents),
  capacity: toFloat(n.capacity), cityId: city.id, zone: city.zone,
  amenityIds: COLLECT {
    MATCH (n)-[:HAS_AMENITY]->(a:Amenity)
    RETURN a.id AS id ORDER BY id
  },
  near: COLLECT {
    MATCH (n)-[r:NEAR]->(t:Attraction)
    RETURN {attractionId: t.id, distanceMeters: toFloat(r.distanceMeters)} AS link
    ORDER BY link.distanceMeters, link.attractionId
  }
}`;

type Label = 'AttractionCategory' | 'Attraction' | 'Accommodation';

export async function lockNode(
  tx: ManagedTransaction,
  label: Label,
  id: string,
  version: number,
  hostId?: string,
) {
  // Prvo zaključam čvor pa tek onda čitam verziju.
  const result = await tx.run(
    `
    MATCH (n:${label} {id: $id})
    WHERE $hostId IS NULL OR n.hostId = $hostId
    SET n._catalogWriteLock = true
    REMOVE n._catalogWriteLock
    WITH n
    RETURN toFloat(n.version) AS version,
           EXISTS { MATCH (n)<-[:NEAR]-(:Accommodation) } AS hasApartments,
           EXISTS { MATCH (n)<-[:BELONGS_TO]-(:Attraction) } AS hasAttractions,
           head([(n)-[:LOCATED_IN]->(city:City) | city.id]) AS cityId
  `,
    { id, hostId: hostId ?? null },
  );
  const row = result.records[0];
  if (!row) throw new NotFoundException('Zapis nije pronađen.');
  if (row.get('version') !== version) {
    throw new ConflictException({
      code: 'STALE_VERSION',
      message: 'Podaci su promenjeni. Osveži stranicu.',
    });
  }
  return {
    cityId: row.get('cityId') as string | null,
    hasApartments: row.get('hasApartments') as boolean,
    hasAttractions: row.get('hasAttractions') as boolean,
  };
}

export async function connectAccommodation(
  tx: ManagedTransaction,
  id: string,
  input: AccommodationInput,
) {
  const result = await tx.run(
    `
    MATCH (n:Accommodation {id: $id}), (city:City {id: $cityId})
    WHERE city.zone IS NOT NULL
    SET city.zoneLocked = true
    CREATE (n)-[:LOCATED_IN]->(city)
    RETURN city.id
  `,
    { id, cityId: input.cityId },
  );
  if (!result.records.length) {
    throw new UnprocessableEntityException(
      'Grad ne postoji ili nema vremensku zonu.',
    );
  }

  const amenities = await tx.run(
    `
    MATCH (n:Accommodation {id: $id})
    UNWIND $ids AS amenityId
    MATCH (a:Amenity {id: amenityId})
    CREATE (n)-[:HAS_AMENITY]->(a)
    RETURN a.id
  `,
    { id, ids: input.amenityIds },
  );
  if (amenities.records.length !== input.amenityIds.length) {
    throw new UnprocessableEntityException(
      'Neki od izabranih sadržaja ne postoje.',
    );
  }

  // Isti grad koristim za apartman i za znamenitost.
  const near = await tx.run(
    `
    MATCH (n:Accommodation {id: $id})-[:LOCATED_IN]->(city:City)
    UNWIND $links AS link
    MATCH (t:Attraction {id: link.attractionId})-[:LOCATED_IN]->(city)
    CREATE (n)-[:NEAR {distanceMeters: toInteger(link.distanceMeters)}]->(t)
    RETURN t.id
  `,
    { id, links: input.near },
  );
  if (near.records.length !== input.near.length) {
    throw new UnprocessableEntityException(
      'Znamenitost ne postoji u gradu apartmana.',
    );
  }

  const saved = await tx.run(
    `
    MATCH (n:Accommodation {id: $id})-[:LOCATED_IN]->(city:City)
    RETURN ${ACCOMMODATION} AS item
  `,
    { id },
  );
  return saved.records[0].get('item') as AccommodationRecord;
}
