import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
  ServiceUnavailableException,
  ConflictException,
  ForbiddenException,
  GoneException,
  BadRequestException,
} from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { RedisKeys } from './redis-keys';
import {
  Offer,
  Candidate,
  SearchQuery,
  DateRangeWithGuests,
} from '../common/contracts';
import { listStayNights } from '../common/date-utils';
import { createHash, randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import {
  CREATE_BLOCK_SCRIPT,
  UPDATE_BLOCK_SCRIPT,
  REMOVE_BLOCK_SCRIPT,
} from './block.scripts';
import type {
  Block,
  CreateBlockInput,
  UpdateBlockInput,
  CalendarDay,
  HostCalendar,
} from './block.types';
import type { Actor, DateRange } from '../common/contracts';
import {
  isBeforeArrivalDay,
  listNights,
  listCalendarDays,
} from '../common/date-utils';
import {
  FIND_INDEXED_CANDIDATES_SCRIPT,
  READ_FREE_NIGHTS_SCRIPT,
  READ_NIGHT_MARKERS_SCRIPT,
} from './inventory.scripts';

@Injectable()
export class InventoryService {
  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  async upsertOffer(offer: Offer): Promise<void> {
    const redis = this.redisService.getClient();

    const itemKey = RedisKeys.item(offer.id);
    const oldCityId = await redis.hget(itemKey, 'cityId');

    const transaction = redis.multi();

    if (oldCityId && oldCityId !== offer.cityId) {
      transaction.srem(RedisKeys.city(oldCityId), offer.id);
    }

    transaction.hset(itemKey, {
      id: offer.id,
      cityId: offer.cityId,
      hostId: offer.hostId,
      name: offer.name,
      priceCents: offer.priceCents,
      capacity: offer.capacity,
      zone: offer.zone,
      version: offer.version,
    });

    transaction.sadd(RedisKeys.city(offer.cityId), offer.id);

    transaction.zadd(RedisKeys.price, offer.priceCents, offer.id);

    transaction.zadd(RedisKeys.capacity, offer.capacity, offer.id);

    const results = await transaction.exec();

    if (!results || results.some(([error]) => error)) {
      throw new Error('Redis indexing failed');
    }
  }

  async getOffer(id: string): Promise<Offer | null> {
    const redis = this.redisService.getClient();

    const data = await redis.hgetall(RedisKeys.item(id));

    if (Object.keys(data).length === 0) {
      return null;
    }

    const offer: Offer = {
      id: data.id,
      cityId: data.cityId,
      hostId: data.hostId,
      name: data.name,
      priceCents: Number(data.priceCents),
      capacity: Number(data.capacity),
      zone: data.zone,
      version: Number(data.version),
    };

    if (
      offer.id !== id ||
      !offer.cityId ||
      !offer.hostId ||
      !offer.name ||
      !offer.zone ||
      !Number.isSafeInteger(offer.priceCents) ||
      offer.priceCents < 1 ||
      !Number.isSafeInteger(offer.capacity) ||
      offer.capacity < 1 ||
      !Number.isSafeInteger(offer.version) ||
      offer.version < 1
    ) {
      throw new Error('Invalid offer data in Redis');
    }

    return offer;
  }

  async removeOffer(id: string): Promise<boolean> {
    const redis = this.redisService.getClient();

    const offer = await this.getOffer(id);

    if (!offer) {
      return false;
    }

    const transaction = redis.multi();

    transaction.del(RedisKeys.item(id));
    transaction.srem(RedisKeys.city(offer.cityId), id);
    transaction.zrem(RedisKeys.price, id);
    transaction.zrem(RedisKeys.capacity, id);

    const results = await transaction.exec();

    if (!results || results.some(([error]) => error)) {
      throw new Error('Redis offer removal failed');
    }

    return true;
  }

  async findIndexedCandidates(
    query: Pick<
      SearchQuery,
      'cityId' | 'minCents' | 'maxCents' | 'guests' | 'sort'
    >,
  ): Promise<Candidate[]> {
    const redis = this.redisService.getClient();

    const ids = (await redis.eval(
      FIND_INDEXED_CANDIDATES_SCRIPT,
      3,
      RedisKeys.price,
      RedisKeys.capacity,
      RedisKeys.city(query.cityId),
      query.minCents ?? '-inf',
      query.maxCents ?? '+inf',
      query.guests,
    )) as string[];

    const candidates = await Promise.all(
      ids.map(async (id): Promise<Candidate> => {
        const offer = await this.getOffer(id);

        if (!offer) {
          throw new Error('Inconsistent Redis index');
        }

        return {
          id: offer.id,
          priceCents: offer.priceCents,
          version: offer.version,
        };
      }),
    );

    candidates.sort((a, b) => {
      const difference =
        query.sort === 'priceDesc'
          ? b.priceCents - a.priceCents
          : a.priceCents - b.priceCents;

      return difference || a.id.localeCompare(b.id);
    });

    return candidates;
  }

  private async readFreeNights(nightKeys: string[]): Promise<boolean[]> {
    const redis = this.redisService.getClient();

    try {
      const result = (await redis.eval(
        READ_FREE_NIGHTS_SCRIPT,
        nightKeys.length + 2,
        RedisKeys.catalogGate,
        RedisKeys.writePending,
        ...nightKeys,
      )) as number[];

      return result.map((value) => value === 1);
    } catch {
      throw new ServiceUnavailableException(
        'Dostupnost termina trenutno nije moguće proveriti.',
      );
    }
  }

  async checkAvailability(id: string, query: DateRangeWithGuests) {
    const offer = await this.getOffer(id);

    if (!offer) {
      throw new NotFoundException('Apartman ne postoji.');
    }

    if (
      !Number.isInteger(query.guests) ||
      query.guests < 1 ||
      query.guests > 20
    ) {
      throw new UnprocessableEntityException('Nevažeći broj gostiju.');
    }

    let nights: string[];

    try {
      nights = listStayNights(query, offer.zone);
    } catch (error) {
      if (error instanceof RangeError) {
        throw new UnprocessableEntityException(error.message);
      }

      throw error;
    }

    const keys = nights.map((date) => RedisKeys.night(id, date));

    const freeNights = await this.readFreeNights(keys);

    const days = nights.map((date, index) => ({
      date,
      free: freeNights[index],
    }));

    return {
      available:
        query.guests <= offer.capacity && freeNights.every((free) => free),
      days,
      version: offer.version,
      unitCents: offer.priceCents,
      totalCents: offer.priceCents * nights.length,
    };
  }

  async findCandidates(query: SearchQuery): Promise<Candidate[]> {
    const candidates = await this.findIndexedCandidates(query);

    if (candidates.length === 0) {
      return [];
    }

    const firstOffer = await this.getOffer(candidates[0].id);

    if (!firstOffer) {
      throw new ServiceUnavailableException(
        'Nedosledni podaci u Redis indeksima.',
      );
    }

    let nights: string[];

    try {
      nights = listStayNights(query, firstOffer.zone);
    } catch (error) {
      if (error instanceof RangeError) {
        throw new UnprocessableEntityException(error.message);
      }

      throw error;
    }

    const result: Candidate[] = [];
    const batchSize = 10;

    for (let i = 0; i < candidates.length; i += batchSize) {
      const batch = candidates.slice(i, i + batchSize);

      const keys = batch.flatMap((candidate) =>
        nights.map((date) => RedisKeys.night(candidate.id, date)),
      );

      const freeNights = await this.readFreeNights(keys);

      for (let j = 0; j < batch.length; j++) {
        const start = j * nights.length;

        const apartmentNights = freeNights.slice(start, start + nights.length);

        if (
          apartmentNights.length === nights.length &&
          apartmentNights.every((free) => free)
        ) {
          result.push(batch[j]);
        }
      }
    }

    return result;
  }

  async createBlock(
    actor: Actor,
    a: string,
    input: CreateBlockInput,
    requestKey: string,
  ): Promise<Block> {
    if (actor.role !== 'HOST') {
      throw new ForbiddenException();
    }

    if (
      !Number.isSafeInteger(input.offerVersion) ||
      input.offerVersion < 1 ||
      !requestKey
    ) {
      throw new BadRequestException('Nevažeći zahtev.');
    }

    if (typeof input.from !== 'string' || typeof input.to !== 'string') {
      throw new UnprocessableEntityException('Nevažeći datumi.');
    }

    const redis = this.redisService.getClient();
    const offer = await this.getOffer(a);
    const id = randomUUID();

    let nights: string[] = [];
    let dateStatus = 'NO_OFFER';

    if (offer) {
      try {
        nights = listStayNights(input, offer.zone);
        dateStatus = 'READY';
      } catch (error) {
        if (!(error instanceof RangeError)) {
          throw error;
        }

        dateStatus = 'INVALID_DATES';
      }
    }

    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify([
          'CREATE_BLOCK',
          a,
          input.from,
          input.to,
          input.offerVersion,
        ]),
      )
      .digest('hex');

    const keys = [
      RedisKeys.storeId,
      RedisKeys.catalogGate,
      RedisKeys.writePending,
      RedisKeys.item(a),
      RedisKeys.block(id),
      RedisKeys.request(actor.id, requestKey),
      ...nights.map((date) => RedisKeys.night(a, date)),
    ];

    let result: string[];

    try {
      result = (await redis.eval(
        CREATE_BLOCK_SCRIPT,
        keys.length,
        ...keys,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        actor.id,
        a,
        id,
        input.from,
        input.to,
        input.offerVersion,
        fingerprint,
        dateStatus,
      )) as string[];
    } catch {
      throw new ServiceUnavailableException(
        'Kreiranje blokade trenutno nije dostupno.',
      );
    }

    switch (result[0]) {
      case 'CREATED':
        return {
          id,
          a,
          from: input.from,
          to: input.to,
          version: 1,
        };

      case 'REPLAY':
        try {
          return await this.getBlock(actor, result[1]);
        } catch (error) {
          if (error instanceof NotFoundException) {
            throw new GoneException('Blokada je uklonjena.');
          }

          throw error;
        }

      case 'NOT_FOUND':
        throw new NotFoundException('Apartman ne postoji.');

      case 'FORBIDDEN':
        throw new ForbiddenException('Nisi vlasnik apartmana.');

      case 'BUSY':
        throw new ConflictException('Termin je zauzet.');

      case 'OFFER_CHANGED':
        throw new ConflictException('Oglas je izmenjen.');

      case 'REQUEST_CONFLICT':
        throw new ConflictException('Ključ zahteva je već iskorišćen.');

      case 'INVALID_DATES':
        throw new UnprocessableEntityException('Nevažeći period.');

      default:
        throw new ServiceUnavailableException(
          'Redis skladište trenutno nije dostupno.',
        );
    }
  }

  async getBlock(actor: Actor, id: string): Promise<Block> {
    if (actor.role !== 'HOST') {
      throw new ForbiddenException();
    }

    const redis = this.redisService.getClient();
    const data = await redis.hgetall(RedisKeys.block(id));

    if (Object.keys(data).length === 0) {
      throw new NotFoundException('Blokada ne postoji.');
    }

    if (data.hostId !== actor.id) {
      throw new ForbiddenException();
    }

    const version = Number(data.version);

    if (
      data.id !== id ||
      !data.a ||
      !data.from ||
      !data.to ||
      !Number.isSafeInteger(version) ||
      version < 1
    ) {
      throw new ServiceUnavailableException('Neispravni podaci blokade.');
    }

    return {
      id: data.id,
      a: data.a,
      from: data.from,
      to: data.to,
      version,
    };
  }

  async updateBlock(
    actor: Actor,
    id: string,
    input: UpdateBlockInput,
  ): Promise<Block> {
    const block = await this.getBlock(actor, id);
    const offer = await this.getOffer(block.a);

    if (!offer || offer.hostId !== actor.id) {
      throw new ServiceUnavailableException('Nedosledni podaci o apartmanu.');
    }

    if (!Number.isSafeInteger(input.version) || input.version < 1) {
      throw new BadRequestException('Nevažeća verzija.');
    }

    if (block.version !== input.version) {
      throw new ConflictException('Blokada je već izmenjena.');
    }

    const now = new Date();

    if (!isBeforeArrivalDay(block.from, offer.zone, now)) {
      throw new ConflictException('Blokada je već počela.');
    }

    const oldNights = listStayNights(block, offer.zone, now);

    let newNights: string[];

    try {
      newNights = listStayNights(input, offer.zone, now);
    } catch (error) {
      if (error instanceof RangeError) {
        throw new UnprocessableEntityException(error.message);
      }

      throw error;
    }

    const redis = this.redisService.getClient();

    const keys = [
      RedisKeys.storeId,
      RedisKeys.catalogGate,
      RedisKeys.writePending,
      RedisKeys.block(id),
      RedisKeys.item(block.a),
      ...oldNights.map((date) => RedisKeys.night(block.a, date)),
      ...newNights.map((date) => RedisKeys.night(block.a, date)),
    ];

    let result: string;

    try {
      result = (await redis.eval(
        UPDATE_BLOCK_SCRIPT,
        keys.length,
        ...keys,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        actor.id,
        id,
        block.a,
        block.from,
        block.to,
        input.version,
        input.from,
        input.to,
        oldNights.length,
        offer.version,
      )) as string;
    } catch {
      throw new ServiceUnavailableException(
        'Izmena blokade trenutno nije dostupna.',
      );
    }

    switch (result) {
      case 'UPDATED':
        return {
          id,
          a: block.a,
          from: input.from,
          to: input.to,
          version: block.version + 1,
        };

      case 'BUSY':
        throw new ConflictException('Novi termin je zauzet.');

      case 'CHANGED':
        throw new ConflictException('Podaci su već izmenjeni.');

      case 'NOT_FOUND':
        throw new NotFoundException('Blokada ne postoji.');

      case 'FORBIDDEN':
        throw new ForbiddenException();

      default:
        throw new ServiceUnavailableException('Izmena blokade nije dostupna.');
    }
  }

  async removeBlock(actor: Actor, id: string, version: number): Promise<void> {
    const block = await this.getBlock(actor, id);

    if (!Number.isSafeInteger(version) || version < 1) {
      throw new BadRequestException('Nevažeća verzija.');
    }

    if (block.version !== version) {
      throw new ConflictException('Blokada je već izmenjena.');
    }

    const nights = listNights(block);

    if (nights.length > 30) {
      throw new ServiceUnavailableException('Neispravan period blokade.');
    }

    const redis = this.redisService.getClient();

    const keys = [
      RedisKeys.storeId,
      RedisKeys.catalogGate,
      RedisKeys.writePending,
      RedisKeys.block(id),
      ...nights.map((date) => RedisKeys.night(block.a, date)),
    ];

    let result: string;

    try {
      result = (await redis.eval(
        REMOVE_BLOCK_SCRIPT,
        keys.length,
        ...keys,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        actor.id,
        id,
        block.a,
        block.from,
        block.to,
        version,
      )) as string;
    } catch {
      throw new ServiceUnavailableException(
        'Brisanje blokade trenutno nije dostupno.',
      );
    }

    switch (result) {
      case 'REMOVED':
        return;

      case 'NOT_FOUND':
        throw new NotFoundException('Blokada ne postoji.');

      case 'FORBIDDEN':
        throw new ForbiddenException();

      case 'CHANGED':
        throw new ConflictException('Blokada je već izmenjena.');

      default:
        throw new ServiceUnavailableException(
          'Brisanje blokade nije dostupno.',
        );
    }
  }

  private async readNightMarkers(
    nightKeys: string[],
  ): Promise<(string | null)[]> {
    const redis = this.redisService.getClient();

    try {
      const result = (await redis.eval(
        READ_NIGHT_MARKERS_SCRIPT,
        nightKeys.length + 3,
        RedisKeys.storeId,
        RedisKeys.catalogGate,
        RedisKeys.writePending,
        ...nightKeys,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
      )) as string[];

      return result.map((value) => (value === '' ? null : value));
    } catch {
      throw new ServiceUnavailableException('Kalendar trenutno nije dostupan.');
    }
  }

  async getHostCalendar(
    actor: Actor,
    a: string,
    range: DateRange,
  ): Promise<HostCalendar> {
    if (actor.role !== 'HOST') {
      throw new ForbiddenException();
    }

    const offer = await this.getOffer(a);

    if (!offer) {
      throw new NotFoundException('Apartman ne postoji.');
    }

    if (offer.hostId !== actor.id) {
      throw new ForbiddenException();
    }

    let dates: string[];

    try {
      dates = listCalendarDays(range, offer.zone);
    } catch (error) {
      if (error instanceof RangeError) {
        throw new UnprocessableEntityException(error.message);
      }

      throw error;
    }

    const keys = dates.map((date) => RedisKeys.night(a, date));
    const markers = await this.readNightMarkers(keys);

    const days: CalendarDay[] = dates.map((date, i) => {
      const marker = markers[i];

      if (!marker) {
        return { date, state: 'FREE' };
      }

      if (marker.startsWith('H:')) {
        return { date, state: 'HELD' };
      }

      if (marker.startsWith('R:')) {
        return { date, state: 'BOOKED' };
      }

      return {
        date,
        state: 'BLOCKED',
        blockId: marker.slice(2),
      };
    });

    return {
      a,
      version: offer.version,
      days,
    };
  }
}
