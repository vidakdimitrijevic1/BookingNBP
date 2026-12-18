import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { scrypt, timingSafeEqual } from 'node:crypto';
import type { Actor } from '../common/contracts';

export interface DemoUser extends Actor {
  displayName: string;
}

interface DemoAccount extends DemoUser {
  login: string;
  salt: string;
  passwordHash: string;
}

function deriveKey(
  password: string,
  salt: string,
  length: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, length, (error, key) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(key);
    });
  });
}

@Injectable()
export class AuthService {
  constructor(
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
  ) {}

  async login(login: string, password: string) {
    const user = await this.verifyCredentials(login, password);
    const expiresAtSeconds = Math.floor(Date.now() / 1000) + 3600;

    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      role: user.role,
      exp: expiresAtSeconds,
    });

    return {
      accessToken,
      expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
      user,
    };
  }

  async verifyCredentials(login: string, password: string): Promise<DemoUser> {
    const accounts = JSON.parse(
      this.config.get<string>('DEMO_AUTH_ACCOUNTS') ?? '[]',
    ) as DemoAccount[];

    const account = accounts.find((item) => item.login === login);

    if (!account) {
      throw new UnauthorizedException('Pogrešan login ili lozinka.');
    }

    const expectedHash = Buffer.from(account.passwordHash, 'hex');
    const actualHash = await deriveKey(password, account.salt, 64);

    if (
      expectedHash.length !== actualHash.length ||
      !timingSafeEqual(expectedHash, actualHash)
    ) {
      throw new UnauthorizedException('Pogrešan login ili lozinka.');
    }

    return {
      id: account.id,
      displayName: account.displayName,
      role: account.role,
    };
  }
}
