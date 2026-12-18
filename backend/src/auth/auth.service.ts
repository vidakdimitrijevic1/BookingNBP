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
    const account = this.loadAccounts().find((item) => item.login === login);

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

    return this.toDemoUser(account);
  }

  async getCurrentUser(authorization?: string): Promise<DemoUser> {
    const token = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];

    if (!token) {
      throw new UnauthorizedException('Potreban je Bearer token.');
    }

    let payload: { sub?: unknown; exp?: unknown };

    try {
      payload = await this.jwt.verifyAsync<{ sub?: unknown; exp?: unknown }>(
        token,
        { algorithms: ['HS256'] },
      );
    } catch {
      throw new UnauthorizedException('Token je nevažeći ili je istekao.');
    }

    if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number') {
      throw new UnauthorizedException('Token je nevažeći.');
    }

    const userId = payload.sub;
    const account = this.loadAccounts().find((item) => item.id === userId);

    if (!account) {
      throw new UnauthorizedException('Demo nalog više nije dostupan.');
    }

    return this.toDemoUser(account);
  }

  private loadAccounts(): DemoAccount[] {
    return JSON.parse(
      this.config.get<string>('DEMO_AUTH_ACCOUNTS') ?? '[]',
    ) as DemoAccount[];
  }

  private toDemoUser(account: DemoAccount): DemoUser {
    return {
      id: account.id,
      displayName: account.displayName,
      role: account.role,
    };
  }
}
