import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
  ServiceUnavailableException,
  ConflictException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../redis/redis.service';
import { RedisKeys } from '../redis-keys';
import { OffersService } from '../offers/offers.service';
import {
  listStayNights,
  listBookingHorizonNights,
} from '../../common/date-utils';
import { CatalogStateService } from '../catalog-state/catalog-state.service';

import type {
  Candidate,
  SearchQuery,
  DateRangeWithGuests,
} from '../../common/contracts';

import {
  READ_FREE_NIGHTS_SCRIPT,
  READ_NIGHT_MARKERS_SCRIPT,
  CHECK_ACTIVE_NIGHTS_SCRIPT,
} from './availability.scripts';

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly offersService: OffersService,
    private readonly catalogStateService: CatalogStateService,
  ) {}

  private async readFreeNights(nightKeys: string[]): Promise<boolean[]> {
    const redis = this.redisService.getClient();

    try {
      const result = (await redis.eval(
        READ_FREE_NIGHTS_SCRIPT,
        nightKeys.length + 3,
        RedisKeys.storeId,
        RedisKeys.catalogGate,
        RedisKeys.writePending,
        ...nightKeys,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
      )) as number[];

      return result.map((value) => value === 1);
    } catch {
      throw new ServiceUnavailableException(
        'Dostupnost termina trenutno nije moguće proveriti.',
      );
    }
  }

  async checkAvailability(id: string, query: DateRangeWithGuests) {
    const epoch = await this.catalogStateService.readEpoch();
    const offer = await this.offersService.getOffer(id);

    if (!offer) {
      await this.catalogStateService.assertEpoch(epoch);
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

    await this.catalogStateService.assertEpoch(epoch);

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
    const epoch = await this.catalogStateService.readEpoch();
    const candidates = await this.offersService.findIndexedCandidates(query);

    if (candidates.length === 0) {
      await this.catalogStateService.assertEpoch(epoch);
      return [];
    }

    const firstOffer = await this.offersService.getOffer(candidates[0].id);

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

    await this.catalogStateService.assertEpoch(epoch);

    return result;
  }

  async readNightMarkers(nightKeys: string[]): Promise<(string | null)[]> {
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

  async assertNoActiveNights(id: string, token: string): Promise<void> {
    const redis = this.redisService.getClient();

    let result: number;

    try {
      const offer = await this.offersService.getOffer(id);

      if (!offer) {
        throw new Error('Missing offer in Redis');
      }

      const nights = listBookingHorizonNights(offer.zone);

      const keys = nights.map((date) => RedisKeys.night(id, date));

      result = (await redis.eval(
        CHECK_ACTIVE_NIGHTS_SCRIPT,
        keys.length + 3,
        RedisKeys.storeId,
        RedisKeys.catalogGate,
        RedisKeys.writePending,
        ...keys,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        token,
      )) as number;
    } catch {
      throw new ServiceUnavailableException(
        'Provera aktivnih termina nije moguća.',
      );
    }

    if (result === 1) {
      throw new ConflictException(
        'Smeštaj ima aktivne rezervacije, zadržavanja ili blokade.',
      );
    }
  }
}
