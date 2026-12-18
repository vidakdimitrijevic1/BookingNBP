import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { RedisKeys } from './redis-keys';
//import { Offer } from '../common/contracts';

export interface Offer {
  id: string;
  cityId: string;
  hostId: string;
  name: string;
  priceCents: number;
  capacity: number;
  zone: string;
  version: number;
}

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
}
