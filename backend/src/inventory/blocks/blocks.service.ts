import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  GoneException,
  UnprocessableEntityException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { RedisService } from '../../redis/redis.service';
import { RedisKeys } from '../redis-keys';
import { OffersService } from '../offers/offers.service';
import { AvailabilityService } from '../availability/availability.service';

import {
  listNights,
  listStayNights,
  listCalendarDays,
  isBeforeArrivalDay,
} from '../../common/date-utils';

import type { Actor, DateRange } from '../../common/contracts';

import type {
  Block,
  CreateBlockInput,
  UpdateBlockInput,
  CalendarDay,
  HostCalendar,
} from './block.types';

import {
  CREATE_BLOCK_SCRIPT,
  UPDATE_BLOCK_SCRIPT,
  REMOVE_BLOCK_SCRIPT,
} from './block.scripts';

@Injectable()
export class BlocksService {
  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly offersService: OffersService,
    private readonly availabilityService: AvailabilityService,
  ) {}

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
    const offer = await this.offersService.getOffer(a);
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
    const offer = await this.offersService.getOffer(block.a);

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

  async getHostCalendar(
    actor: Actor,
    a: string,
    range: DateRange,
  ): Promise<HostCalendar> {
    if (actor.role !== 'HOST') {
      throw new ForbiddenException();
    }

    const offer = await this.offersService.getOffer(a);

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
    const markers = await this.availabilityService.readNightMarkers(keys);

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
