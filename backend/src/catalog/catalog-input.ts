import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import neo4j from 'neo4j-driver';

export interface AttractionInput {
  name: string;
  description: string;
  cityId: string;
  categoryId: string;
}

export interface AccommodationInput {
  name: string;
  address: string;
  description: string;
  cityId: string;
  priceCents: number;
  capacity: number;
  imageKey?: string | null;
  amenityIds: string[];
  near: { attractionId: string; distanceMeters: number }[];
}

function clean(value: string, field: string, min: number, max: number) {
  const text = typeof value === 'string' ? value.trim().normalize('NFC') : '';
  if (text.length < min || text.length > max) {
    throw new BadRequestException(
      field + ' mora imati od ' + min + ' do ' + max + ' znakova.',
    );
  }
  return text;
}

function checkIds(ids: string[]) {
  if (!Array.isArray(ids) || ids.some((id) => !isUUID(id))) {
    throw new BadRequestException('Neispravan ID.');
  }
  if (new Set(ids).size !== ids.length) {
    throw new BadRequestException('Isti ID je poslat više puta.');
  }
}

export function nameProperties(value: string, max = 100) {
  const name = clean(value, 'Naziv', 2, max).replace(/\s+/g, ' ');
  return { name, nameKey: name.toLowerCase().normalize('NFC') };
}

export function attractionProperties(input: AttractionInput) {
  checkIds([input.cityId]);
  checkIds([input.categoryId]);
  const { name, nameKey } = nameProperties(input.name, 150);
  return {
    name,
    nameKey,
    placeKey: input.cityId + '|' + nameKey,
    description: clean(input.description, 'Opis', 1, 3000),
  };
}

export function accommodationProperties(input: AccommodationInput) {
  checkIds([input.cityId]);
  checkIds(input.amenityIds);
  if (!Array.isArray(input.near)) {
    throw new BadRequestException('Nedostaje lista znamenitosti.');
  }
  checkIds(input.near.map((link) => link?.attractionId));
  for (const link of input.near) {
    const meters = link.distanceMeters;
    if (!Number.isSafeInteger(meters) || meters < 0 || meters > 50000) {
      throw new BadRequestException(
        'Udaljenost mora biti između 0 i 50000 metara.',
      );
    }
  }
  if (
    !Number.isSafeInteger(input.priceCents) ||
    input.priceCents < 1 ||
    input.priceCents > 1000000
  ) {
    throw new BadRequestException('Neispravna cena noćenja.');
  }
  if (
    !Number.isSafeInteger(input.capacity) ||
    input.capacity < 1 ||
    input.capacity > 20
  ) {
    throw new BadRequestException('Kapacitet mora biti između 1 i 20.');
  }
  return {
    name: nameProperties(input.name, 150).name,
    description: clean(input.description, 'Opis', 1, 5000),
    address: clean(input.address, 'Adresa', 3, 250),
    imageKey:
      input.imageKey == null
        ? null
        : clean(input.imageKey, 'Slika', 0, 250) || null,
    priceCents: neo4j.int(input.priceCents),
    capacity: neo4j.int(input.capacity),
  };
}
