import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../redis/redis.service';
import { RedisKeys } from '../redis-keys';
import {
  READ_CATALOG_EPOCH_SCRIPT,
  ACQUIRE_CATALOG_GATE_SCRIPT,
  ABORT_CATALOG_GATE_SCRIPT,
  PUBLISH_CATALOG_CHANGE_SCRIPT,
} from './catalog-state.scripts';
import { randomUUID } from 'node:crypto';

@Injectable()
export class CatalogStateService {
  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  async readEpoch(): Promise<string> {
    const redis = this.redisService.getClient();

    try {
      return (await redis.eval(
        READ_CATALOG_EPOCH_SCRIPT,
        4,
        RedisKeys.storeId,
        RedisKeys.catalogGate,
        RedisKeys.writePending,
        RedisKeys.catalogEpoch,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
      )) as string;
    } catch {
      throw new ServiceUnavailableException('Katalog trenutno nije dostupan.');
    }
  }

  async assertEpoch(expectedEpoch: string): Promise<void> {
    const currentEpoch = await this.readEpoch();

    if (currentEpoch !== expectedEpoch) {
      throw new ServiceUnavailableException(
        'Katalog je izmenjen tokom pretrage. Pokušajte ponovo.',
      );
    }
  }

  async acquireGate(operation: string, resourceId: string): Promise<string> {
    const redis = this.redisService.getClient();

    const token = JSON.stringify({
      id: randomUUID(),
      operation,
      resourceId,
    });

    try {
      await redis.eval(
        ACQUIRE_CATALOG_GATE_SCRIPT,
        4,
        RedisKeys.storeId,
        RedisKeys.catalogGate,
        RedisKeys.writePending,
        RedisKeys.catalogEpoch,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        token,
      );

      return token;
    } catch {
      throw new ServiceUnavailableException(
        'Katalog je trenutno zaključan ili nedostupan.',
      );
    }
  }

  async abortGate(token: string): Promise<void> {
    const redis = this.redisService.getClient();

    try {
      await redis.eval(
        ABORT_CATALOG_GATE_SCRIPT,
        3,
        RedisKeys.storeId,
        RedisKeys.catalogGate,
        RedisKeys.writePending,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        token,
      );
    } catch {
      throw new ServiceUnavailableException(
        'Nije moguće osloboditi zaključavanje kataloga.',
      );
    }
  }

  async publishCatalogChange(token: string): Promise<string> {
    const redis = this.redisService.getClient();

    try {
      return (await redis.eval(
        PUBLISH_CATALOG_CHANGE_SCRIPT,
        4,
        RedisKeys.storeId,
        RedisKeys.catalogGate,
        RedisKeys.writePending,
        RedisKeys.catalogEpoch,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        token,
      )) as string;
    } catch {
      throw new ServiceUnavailableException(
        'Objavljivanje izmene kataloga nije uspelo.',
      );
    }
  }
}
