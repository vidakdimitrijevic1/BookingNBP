import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { RedisService } from '../../redis/redis.service';
import { RedisKeys } from '../redis-keys';
import type { Offer, Candidate, SearchQuery } from '../../common/contracts';
import { ConfigService } from '@nestjs/config';

import {
  FIND_INDEXED_CANDIDATES_SCRIPT,
  UPSERT_OFFER_SCRIPT,
  REMOVE_OFFER_SCRIPT,
} from './offers.scripts';

@Injectable()
export class OffersService {
  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  async upsertOffer(offer: Offer, token: string): Promise<void> {
    const redis = this.redisService.getClient();

    try {
      if (
        !offer.id ||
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
        throw new Error('Invalid offer');
      }

      const oldOffer = await this.getOffer(offer.id);

      await redis.eval(
        UPSERT_OFFER_SCRIPT,
        9,
        RedisKeys.storeId,
        RedisKeys.catalogGate,
        RedisKeys.writePending,
        RedisKeys.catalogEpoch,
        RedisKeys.item(offer.id),
        RedisKeys.city(oldOffer?.cityId ?? offer.cityId),
        RedisKeys.city(offer.cityId),
        RedisKeys.price,
        RedisKeys.capacity,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        token,
        offer.id,
        offer.cityId,
        offer.hostId,
        offer.name,
        offer.priceCents,
        offer.capacity,
        offer.zone,
        offer.version,
        oldOffer?.cityId ?? '',
      );
    } catch {
      throw new ServiceUnavailableException(
        'Ažuriranje Redis ponude nije uspelo.',
      );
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

  async removeOffer(id: string, token: string): Promise<boolean> {
    const redis = this.redisService.getClient();

    try {
      const offer = await this.getOffer(id);

      if (!offer) {
        throw new Error('Missing offer in Redis');
      }

      const result = await redis.eval(
        REMOVE_OFFER_SCRIPT,
        8,
        RedisKeys.storeId,
        RedisKeys.catalogGate,
        RedisKeys.writePending,
        RedisKeys.catalogEpoch,
        RedisKeys.item(id),
        RedisKeys.city(offer.cityId),
        RedisKeys.price,
        RedisKeys.capacity,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        token,
        id,
        offer.cityId,
        offer.version,
      );

      return result === 1;
    } catch {
      throw new ServiceUnavailableException(
        'Uklanjanje Redis ponude nije uspelo.',
      );
    }
  }
}
