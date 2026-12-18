import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { RedisKeys } from './redis-keys';
import { Offer, Candidate, SearchQuery } from '../common/contracts';

@Injectable()
export class InventoryService {
  constructor(private readonly redisService: RedisService) {}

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

    const script = `
      local priceIds = redis.call(
        'ZRANGEBYSCORE', KEYS[1], ARGV[1], ARGV[2]
      )

      local capacityIds = redis.call(
        'ZRANGEBYSCORE', KEYS[2], ARGV[3], '+inf'
      )

      local capacitySet = {}
      local result = {}

      for _, id in ipairs(capacityIds) do
        capacitySet[id] = true
      end

      for _, id in ipairs(priceIds) do
        if capacitySet[id] and
          redis.call('SISMEMBER', KEYS[3], id) == 1 then
          table.insert(result, id)
        end
      end

      return result`;

    const ids = (await redis.eval(
      script,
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
}
