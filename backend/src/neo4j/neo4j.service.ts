import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import neo4j, { type Driver } from 'neo4j-driver';

@Injectable()
export class Neo4jService implements OnModuleInit, OnModuleDestroy {
  private driver: Driver;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit() {
    this.driver = neo4j.driver(
      this.configService.getOrThrow<string>('NEO4J_URI'),
      neo4j.auth.basic(
        this.configService.getOrThrow<string>('NEO4J_USERNAME'),
        this.configService.getOrThrow<string>('NEO4J_PASSWORD'),
      ),
    );

    await this.driver.verifyConnectivity();
  }

  getDriver(): Driver {
    return this.driver;
  }

  async onModuleDestroy() {
    await this.driver.close();
  }
}
