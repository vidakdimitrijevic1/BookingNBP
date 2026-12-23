import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import neo4j, { type ManagedTransaction } from 'neo4j-driver';
import { Neo4jService } from '../neo4j/neo4j.service';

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
    resource: 'city' | 'amenity' = 'city',
  ): Promise<T> {
    const session = this.neo4jService.getDriver().session();

    try {
      return await session.executeWrite(work);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? error.code
          : undefined;

      const isCity = resource === 'city';

      if (
        operation !== 'create' &&
        code === 'Neo.ClientError.Statement.EntityNotFound'
      ) {
        throw new NotFoundException(
          isCity ? 'Grad nije pronađen.' : 'Sadržaj nije pronađen.',
        );
      }

      if (
        code === 'Neo.ClientError.Schema.ConstraintValidationFailed' ||
        code === 'Neo.ClientError.Schema.ConstraintViolation'
      ) {
        if (operation === 'delete') {
          throw new ConflictException({
            code: 'IN_USE',
            message: isCity
              ? 'Grad ne može da se obriše jer je i dalje u upotrebi.'
              : 'Sadržaj ne može da se obriše jer je i dalje u upotrebi.',
          });
        }

        throw new ConflictException(
          isCity
            ? 'U ovoj državi već postoji grad sa tim nazivom.'
            : 'Sadržaj sa tim nazivom već postoji.',
        );
      }

      throw error;
    } finally {
      await session.close();
    }
  }
}
