import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnprocessableEntityException,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import neo4j, { type ManagedTransaction } from 'neo4j-driver';
import { Neo4jService } from '../neo4j/neo4j.service';

import { isUUID } from 'class-validator';
import {
  nameProperties,
  attractionProperties,
  accommodationProperties,
  type AttractionInput,
  type AccommodationInput,
} from './catalog-input';
import {
  CATEGORY,
  ATTRACTION,
  ACCOMMODATION,
  lockNode,
  connectAccommodation,
  type CategoryRecord,
  type AttractionRecord,
  type AccommodationRecord,
} from './catalog-queries';

export interface CityInput {
  name: string;
  countryCode: string;
  zone: string;
}

export interface CityRecord extends CityInput {
  id: string;
  version: number;
}

export interface AmenityRecord {
  id: string;
  name: string;
  version: number;
}

const CITY_RECORD = `city {
  .id, .name, .countryCode, .zone,
  version: toFloat(city.version)
}`;

const AMENITY_RECORD = `amenity {
  .id, .name,
  version: toFloat(amenity.version)
}`;

@Injectable()
export class CatalogService {
  constructor(private readonly neo4jService: Neo4jService) {}

  async listCities(): Promise<CityRecord[]> {
    const session = this.neo4jService.getDriver().session({
      defaultAccessMode: neo4j.session.READ,
    });

    try {
      const result = await session.run(`
        MATCH (city:City)
        WHERE city.id IS NOT NULL
        RETURN ${CITY_RECORD} AS item
        ORDER BY item.name, item.id
      `);

      return result.records.map((record) => record.get('item') as CityRecord);
    } finally {
      await session.close();
    }
  }

  async getCity(id: string): Promise<CityRecord | null> {
    const session = this.neo4jService.getDriver().session({
      defaultAccessMode: neo4j.session.READ,
    });

    try {
      const result = await session.run(
        `
        MATCH (city:City {id: $id})
        RETURN ${CITY_RECORD} AS item
        `,
        { id },
      );

      const record = result.records[0];
      return record ? (record.get('item') as CityRecord) : null;
    } finally {
      await session.close();
    }
  }

  async createCity(input: CityInput): Promise<CityRecord> {
    const properties = this.cityProperties(input);
    const id = randomUUID();

    return this.writeCatalog('create', async (tx) => {
      const result = await tx.run(
        `
        CREATE (city:City {id: $id, version: 1})
        SET city += $properties
        RETURN ${CITY_RECORD} AS item
        `,
        { id, properties },
      );

      return result.records[0].get('item') as CityRecord;
    });
  }

  async updateCity(
    id: string,
    expectedVersion: number,
    input: CityInput,
  ): Promise<CityRecord> {
    this.validateVersion(expectedVersion);
    const properties = this.cityProperties(input);

    return this.writeCatalog('update', async (tx) => {
      const current = await this.lockCity(tx, id, expectedVersion);

      if (current.zoneLocked && current.zone !== properties.zone) {
        throw new ConflictException({
          code: 'ZONE_LOCKED',
          message: 'Vremenska zona ovog grada više ne može da se promeni.',
        });
      }

      const result = await tx.run(
        `
        MATCH (city:City {id: $id})
        SET city += $properties,
            city.zoneLocked = $zoneLocked,
            city.version = city.version + 1
        RETURN ${CITY_RECORD} AS item
        `,
        { id, properties, zoneLocked: current.zoneLocked },
      );

      return result.records[0].get('item') as CityRecord;
    });
  }

  async deleteCity(id: string, expectedVersion: number): Promise<void> {
    this.validateVersion(expectedVersion);

    await this.writeCatalog('delete', async (tx) => {
      const current = await this.lockCity(tx, id, expectedVersion);

      if (current.references > 0) {
        throw new ConflictException({
          code: 'IN_USE',
          message: 'Grad ne može da se obriše jer je i dalje u upotrebi.',
          fields: { references: current.references },
        });
      }

      await tx.run('MATCH (city:City {id: $id}) DELETE city', { id });
    });
  }

  async listAmenities(): Promise<AmenityRecord[]> {
    const session = this.neo4jService.getDriver().session({
      defaultAccessMode: neo4j.session.READ,
    });

    try {
      const result = await session.run(`
        MATCH (amenity:Amenity)
        WHERE amenity.id IS NOT NULL
        RETURN ${AMENITY_RECORD} AS item
        ORDER BY item.name, item.id
      `);

      return result.records.map(
        (record) => record.get('item') as AmenityRecord,
      );
    } finally {
      await session.close();
    }
  }

  async getAmenity(id: string): Promise<AmenityRecord | null> {
    const session = this.neo4jService.getDriver().session({
      defaultAccessMode: neo4j.session.READ,
    });

    try {
      const result = await session.run(
        `
        MATCH (amenity:Amenity {id: $id})
        RETURN ${AMENITY_RECORD} AS item
        `,
        { id },
      );

      const record = result.records[0];
      return record ? (record.get('item') as AmenityRecord) : null;
    } finally {
      await session.close();
    }
  }

  async createAmenity(input: { name: string }): Promise<AmenityRecord> {
    const properties = this.amenityProperties(input);
    const id = randomUUID();

    return this.writeCatalog(
      'create',
      async (tx) => {
        const result = await tx.run(
          `
          CREATE (amenity:Amenity {id: $id, version: 1})
          SET amenity += $properties
          RETURN ${AMENITY_RECORD} AS item
          `,
          { id, properties },
        );

        return result.records[0].get('item') as AmenityRecord;
      },
      'amenity',
    );
  }

  async updateAmenity(
    id: string,
    expectedVersion: number,
    input: { name: string },
  ): Promise<AmenityRecord> {
    this.validateVersion(expectedVersion);
    const properties = this.amenityProperties(input);

    return this.writeCatalog(
      'update',
      async (tx) => {
        await this.lockAmenity(tx, id, expectedVersion);

        const result = await tx.run(
          `
          MATCH (amenity:Amenity {id: $id})
          SET amenity += $properties,
              amenity.version = amenity.version + 1
          RETURN ${AMENITY_RECORD} AS item
          `,
          { id, properties },
        );

        return result.records[0].get('item') as AmenityRecord;
      },
      'amenity',
    );
  }

  async deleteAmenity(id: string, expectedVersion: number): Promise<void> {
    this.validateVersion(expectedVersion);

    await this.writeCatalog(
      'delete',
      async (tx) => {
        const references = await this.lockAmenity(tx, id, expectedVersion);

        if (references > 0) {
          throw new ConflictException({
            code: 'IN_USE',
            message: 'Sadržaj ne može da se obriše jer je i dalje u upotrebi.',
            fields: { references },
          });
        }

        await tx.run('MATCH (amenity:Amenity {id: $id}) DELETE amenity', {
          id,
        });
      },
      'amenity',
    );
  }

  private async readItems<T>(
    query: string,
    params: Record<string, unknown> = {},
  ): Promise<T[]> {
    const session = this.neo4jService
      .getDriver()
      .session({ defaultAccessMode: neo4j.session.READ });
    try {
      const result = await session.run(query, params);
      return result.records.map((row) => row.get('item') as T);
    } finally {
      await session.close();
    }
  }

  listCategories() {
    return this.readItems<CategoryRecord>(`
      MATCH (n:AttractionCategory)
      WHERE n.id IS NOT NULL
      RETURN ${CATEGORY} AS item ORDER BY item.name, item.id
    `);
  }

  async getCategory(id: string): Promise<CategoryRecord | null> {
    const items = await this.readItems<CategoryRecord>(
      `
      MATCH (n:AttractionCategory {id: $id}) RETURN ${CATEGORY} AS item
    `,
      { id },
    );
    return items[0] ?? null;
  }

  createCategory(input: { name: string }) {
    const props = nameProperties(input.name);
    const id = randomUUID();
    return this.writeCatalog(
      'create',
      async (tx) => {
        const result = await tx.run(
          `
        CREATE (n:AttractionCategory {id: $id, version: 1})
        SET n += $props
        RETURN ${CATEGORY} AS item
      `,
          { id, props },
        );
        return result.records[0].get('item') as CategoryRecord;
      },
      'category',
    );
  }

  updateCategory(id: string, version: number, input: { name: string }) {
    this.validateVersion(version);
    const props = nameProperties(input.name);
    return this.writeCatalog(
      'update',
      async (tx) => {
        await lockNode(tx, 'AttractionCategory', id, version);
        const result = await tx.run(
          `
        MATCH (n:AttractionCategory {id: $id})
        SET n += $props, n.version = n.version + 1
        RETURN ${CATEGORY} AS item
      `,
          { id, props },
        );
        return result.records[0].get('item') as CategoryRecord;
      },
      'category',
    );
  }

  deleteCategory(id: string, version: number) {
    this.validateVersion(version);
    return this.writeCatalog(
      'delete',
      async (tx) => {
        const current = await lockNode(tx, 'AttractionCategory', id, version);
        if (current.hasAttractions) {
          throw new ConflictException({
            code: 'IN_USE',
            message: 'Kategorija još ima znamenitosti.',
          });
        }
        await tx.run('MATCH (n:AttractionCategory {id: $id}) DELETE n', { id });
      },
      'category',
    );
  }

  listAttractions(cityId?: string, categoryId?: string) {
    return this.readItems<AttractionRecord>(
      `
      MATCH (n:Attraction)-[:LOCATED_IN]->(city:City)
      MATCH (n)-[:BELONGS_TO]->(category:AttractionCategory)
      WHERE n.id IS NOT NULL AND ($cityId IS NULL OR city.id = $cityId)
        AND ($categoryId IS NULL OR category.id = $categoryId)
      RETURN ${ATTRACTION} AS item ORDER BY item.name, item.id
    `,
      { cityId: cityId ?? null, categoryId: categoryId ?? null },
    );
  }

  async getAttraction(id: string): Promise<AttractionRecord | null> {
    const items = await this.readItems<AttractionRecord>(
      `
      MATCH (n:Attraction {id: $id})-[:LOCATED_IN]->(city:City)
      MATCH (n)-[:BELONGS_TO]->(category:AttractionCategory)
      RETURN ${ATTRACTION} AS item
    `,
      { id },
    );
    return items[0] ?? null;
  }

  createAttraction(input: AttractionInput) {
    const id = randomUUID();
    return this.writeCatalog(
      'create',
      async (tx) => {
        await tx.run('CREATE (:Attraction {id: $id, version: 1})', { id });
        return this.saveAttraction(tx, id, input);
      },
      'attraction',
    );
  }

  updateAttraction(id: string, version: number, input: AttractionInput) {
    this.validateVersion(version);
    return this.writeCatalog(
      'update',
      async (tx) => {
        const current = await lockNode(tx, 'Attraction', id, version);
        if (current.hasApartments && current.cityId !== input.cityId) {
          throw new ConflictException({
            code: 'IN_USE',
            message: 'Pre promene grada ukloni veze sa apartmanima.',
          });
        }
        await tx.run(
          `
        MATCH (n:Attraction {id: $id})
        SET n.version = n.version + 1
        WITH n
        OPTIONAL MATCH (n)-[r:LOCATED_IN|BELONGS_TO]->()
        DELETE r
      `,
          { id },
        );
        return this.saveAttraction(tx, id, input);
      },
      'attraction',
    );
  }

  private async saveAttraction(
    tx: ManagedTransaction,
    id: string,
    input: AttractionInput,
  ) {
    const props = attractionProperties(input);
    const result = await tx.run(
      `
      MATCH (n:Attraction {id: $id}), (city:City {id: $cityId}),
            (category:AttractionCategory {id: $categoryId})
      SET n += $props, city.zoneLocked = true
      CREATE (n)-[:LOCATED_IN]->(city)
      CREATE (n)-[:BELONGS_TO]->(category)
      RETURN ${ATTRACTION} AS item
    `,
      { id, props, cityId: input.cityId, categoryId: input.categoryId },
    );
    if (!result.records.length) {
      throw new UnprocessableEntityException('Grad ili kategorija ne postoji.');
    }
    return result.records[0].get('item') as AttractionRecord;
  }

  deleteAttraction(id: string, version: number) {
    this.validateVersion(version);
    return this.writeCatalog(
      'delete',
      async (tx) => {
        const current = await lockNode(tx, 'Attraction', id, version);
        if (current.hasApartments) {
          throw new ConflictException({
            code: 'IN_USE',
            message: 'Znamenitost je povezana sa apartmanima.',
          });
        }
        await tx.run(
          `
        MATCH (n:Attraction {id: $id})
        OPTIONAL MATCH (n)-[r:LOCATED_IN|BELONGS_TO]->()
        DELETE r WITH DISTINCT n DELETE n
      `,
          { id },
        );
      },
      'attraction',
    );
  }

  listHostAccommodations(hostId: string) {
    return this.readItems<AccommodationRecord>(
      `
      MATCH (n:Accommodation {hostId: $hostId})-[:LOCATED_IN]->(city:City)
      RETURN ${ACCOMMODATION} AS item ORDER BY item.name, item.id
    `,
      { hostId },
    );
  }

  async getOwnedAccommodation(
    id: string,
    hostId: string,
  ): Promise<AccommodationRecord | null> {
    const items = await this.readItems<AccommodationRecord>(
      `
      MATCH (n:Accommodation {id: $id, hostId: $hostId})-[:LOCATED_IN]->(city:City)
      RETURN ${ACCOMMODATION} AS item
    `,
      { id, hostId },
    );
    return items[0] ?? null;
  }

  createAccommodation(id: string, hostId: string, input: AccommodationInput) {
    if (!isUUID(id) || !hostId?.trim())
      throw new BadRequestException('Neispravan ID apartmana ili domaćina.');
    const props = accommodationProperties(input);
    return this.writeCatalog(
      'create',
      async (tx) => {
        await tx.run(
          `
        CREATE (n:Accommodation {id: $id, hostId: $hostId, version: 1})
        SET n += $props
      `,
          { id, hostId, props },
        );
        return connectAccommodation(tx, id, input);
      },
      'accommodation',
    );
  }

  updateAccommodation(
    id: string,
    hostId: string,
    version: number,
    input: AccommodationInput,
  ) {
    this.validateVersion(version);
    if (!hostId?.trim()) throw new BadRequestException('Nedostaje domaćin.');
    const props = accommodationProperties(input);
    return this.writeCatalog(
      'update',
      async (tx) => {
        await lockNode(tx, 'Accommodation', id, version, hostId);
        // Iz forme stiže ceo spisak, pa stare veze mogu da sklonim.
        await tx.run(
          `
        MATCH (n:Accommodation {id: $id})
        SET n += $props, n.version = n.version + 1
        WITH n
        OPTIONAL MATCH (n)-[r:LOCATED_IN|HAS_AMENITY|NEAR]->()
        DELETE r
      `,
          { id, props },
        );
        return connectAccommodation(tx, id, input);
      },
      'accommodation',
    );
  }

  deleteAccommodation(id: string, hostId: string, version: number) {
    this.validateVersion(version);
    if (!hostId?.trim()) throw new BadRequestException('Nedostaje domaćin.');
    return this.writeCatalog(
      'delete',
      async (tx) => {
        await lockNode(tx, 'Accommodation', id, version, hostId);
        await tx.run(
          `
        MATCH (n:Accommodation {id: $id})
        OPTIONAL MATCH (n)-[r:LOCATED_IN|HAS_AMENITY|NEAR]->()
        DELETE r WITH DISTINCT n DELETE n
      `,
          { id },
        );
      },
      'accommodation',
    );
  }

  private cityProperties(input: CityInput): CityInput & { nameKey: string } {
    if (
      typeof input !== 'object' ||
      input === null ||
      typeof input.name !== 'string' ||
      typeof input.countryCode !== 'string' ||
      typeof input.zone !== 'string'
    ) {
      throw new BadRequestException(
        'Unesi naziv grada, oznaku države i vremensku zonu u tekstualnom obliku.',
      );
    }

    const name = input.name.trim().replace(/\s+/g, ' ').normalize('NFC');
    const countryCode = input.countryCode.trim();
    const zone = input.zone.trim();

    if (name.length < 2 || name.length > 100) {
      throw new BadRequestException(
        'Naziv grada mora da ima između 2 i 100 znakova.',
      );
    }

    if (!/^[A-Za-z]{2}$/.test(countryCode)) {
      throw new BadRequestException(
        'Oznaka države mora da ima tačno dva slova, na primer RS.',
      );
    }

    const zoneError =
      'Vremenska zona nije ispravna. Unesi, na primer, Europe/Belgrade.';

    if (!zone || /^[+-]/.test(zone)) {
      throw new BadRequestException(zoneError);
    }

    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
    } catch {
      throw new BadRequestException(zoneError);
    }

    return {
      name,
      countryCode: countryCode.toUpperCase(),
      zone,
      nameKey: name.toLowerCase().normalize('NFC'),
    };
  }

  private amenityProperties(input: { name: string }): {
    name: string;
    nameKey: string;
  } {
    if (typeof input?.name !== 'string') {
      throw new BadRequestException(
        'Unesi naziv sadržaja u tekstualnom obliku.',
      );
    }

    const name = input.name.trim().replace(/\s+/g, ' ').normalize('NFC');

    if (name.length < 2 || name.length > 100) {
      throw new BadRequestException(
        'Naziv sadržaja mora da ima između 2 i 100 znakova.',
      );
    }

    return {
      name,
      nameKey: name.toLowerCase().normalize('NFC'),
    };
  }

  private validateVersion(expectedVersion: number): void {
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      throw new BadRequestException('Verzija mora biti ceo broj veći od nule.');
    }
  }

  private async lockCity(
    tx: ManagedTransaction,
    id: string,
    expectedVersion: number,
  ): Promise<{ zone: string; zoneLocked: boolean; references: number }> {
    // Zaključavamo grad do kraja transakcije da ne bi došlo do istovremenih izmena.
    const result = await tx.run(
      `
      MATCH (city:City {id: $id})
      SET city._catalogWriteLock = true
      REMOVE city._catalogWriteLock
      WITH city
      RETURN toFloat(city.version) AS version,
             city.zone AS zone,
             (coalesce(city.zoneLocked, false) OR
               COUNT { MATCH (city)<-[:LOCATED_IN]-() } > 0) AS zoneLocked,
             toFloat(COUNT {
               MATCH (city)-[link]-()
               RETURN DISTINCT link
             }) AS references
      `,
      { id },
    );

    const city = result.records[0];

    if (!city) {
      throw new NotFoundException('Grad nije pronađen.');
    }

    if (city.get('version') !== expectedVersion) {
      throw new ConflictException({
        code: 'STALE_VERSION',
        message:
          'Podaci o gradu su u međuvremenu promenjeni. Osveži podatke i pokušaj ponovo.',
      });
    }

    return {
      zone: city.get('zone') as string,
      zoneLocked: city.get('zoneLocked') as boolean,
      references: city.get('references') as number,
    };
  }

  private async lockAmenity(
    tx: ManagedTransaction,
    id: string,
    expectedVersion: number,
  ): Promise<number> {
    const result = await tx.run(
      `
      MATCH (amenity:Amenity {id: $id})
      SET amenity._catalogWriteLock = true
      REMOVE amenity._catalogWriteLock
      WITH amenity
      OPTIONAL MATCH (amenity)-[link]-()
      RETURN toFloat(amenity.version) AS version,
             toFloat(count(DISTINCT link)) AS references
      `,
      { id },
    );

    const amenity = result.records[0];

    if (!amenity) {
      throw new NotFoundException('Sadržaj nije pronađen.');
    }

    if (amenity.get('version') !== expectedVersion) {
      throw new ConflictException({
        code: 'STALE_VERSION',
        message:
          'Podaci o sadržaju su u međuvremenu promenjeni. Osveži podatke i pokušaj ponovo.',
      });
    }

    return amenity.get('references') as number;
  }

  private async writeCatalog<T>(
    operation: 'create' | 'update' | 'delete',
    work: (tx: ManagedTransaction) => Promise<T>,
    resource:
      'city' | 'amenity' | 'category' | 'attraction' | 'accommodation' = 'city',
  ): Promise<T> {
    const session = this.neo4jService.getDriver().session();

    try {
      return await session.executeWrite(work);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? error.code
          : undefined;

      const names = {
        city: 'Grad',
        amenity: 'Sadržaj',
        category: 'Kategorija',
        attraction: 'Znamenitost',
        accommodation: 'Apartman',
      };
      const name = names[resource];

      if (
        operation !== 'create' &&
        code === 'Neo.ClientError.Statement.EntityNotFound'
      ) {
        throw new NotFoundException(name + ' više ne postoji.');
      }

      if (
        code === 'Neo.ClientError.Schema.ConstraintValidationFailed' ||
        code === 'Neo.ClientError.Schema.ConstraintViolation'
      ) {
        if (operation === 'delete') {
          throw new ConflictException({
            code: 'IN_USE',
            message: name + ' je i dalje u upotrebi.',
          });
        }

        const duplicate = {
          city: 'U ovoj državi već postoji grad sa tim nazivom.',
          amenity: 'Sadržaj sa tim nazivom već postoji.',
          category: 'Kategorija sa tim nazivom već postoji.',
          attraction: 'U ovom gradu već postoji znamenitost sa tim nazivom.',
          accommodation: 'Apartman sa tim ID-jem već postoji.',
        };
        throw new ConflictException(duplicate[resource]);
      }

      throw error;
    } finally {
      await session.close();
    }
  }
}
