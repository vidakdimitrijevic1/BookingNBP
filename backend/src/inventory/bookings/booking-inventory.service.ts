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

import type { Actor, Page } from '../../common/contracts';

import { listStayNights, listNights, localDate } from '../../common/date-utils';

import {
  CREATE_HOLD_SCRIPT,
  GET_HOLD_SCRIPT,
  CONFIRM_HOLD_SCRIPT,
  GET_BOOKING_SCRIPT,
  RELEASE_HOLD_SCRIPT,
  CANCEL_BOOKING_SCRIPT,
  LIST_BOOKING_IDS_SCRIPT,
} from './booking.scripts';

import type {
  CreateHoldInput,
  HoldResult,
  Booking,
  ConfirmHoldResult,
  BookingListQuery,
} from './booking.types';

import { localDayStartMs, nextDate } from './booking-times';

@Injectable()
export class BookingInventoryService {
  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly offersService: OffersService,
  ) {}

  async createHold(
    actor: Actor,
    input: CreateHoldInput,
    requestKey: string,
  ): Promise<HoldResult> {
    if (actor.role !== 'GUEST') {
      throw new ForbiddenException();
    }

    if (
      !input.a ||
      !requestKey ||
      !Number.isSafeInteger(input.offerVersion) ||
      input.offerVersion < 1
    ) {
      throw new BadRequestException('Nevažeći zahtev.');
    }

    if (
      !Number.isInteger(input.guests) ||
      input.guests < 1 ||
      input.guests > 20
    ) {
      throw new UnprocessableEntityException('Nevažeći broj gostiju.');
    }

    if (typeof input.from !== 'string' || typeof input.to !== 'string') {
      throw new UnprocessableEntityException('Nevažeći datumi.');
    }

    const redis = this.redisService.getClient();
    const offer = await this.offersService.getOffer(input.a);
    const id = randomUUID();

    let nights: string[] = [];
    let dateStatus = 'NO_OFFER';
    let arrivalStart = 0;
    let todayStart = 0;
    let tomorrowStart = 0;

    if (offer) {
      try {
        const now = new Date();
        const today = localDate(offer.zone, now);

        nights = listStayNights(input, offer.zone, now);

        arrivalStart = localDayStartMs(input.from, offer.zone);
        todayStart = localDayStartMs(today, offer.zone);
        tomorrowStart = localDayStartMs(nextDate(today), offer.zone);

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
          'CREATE_HOLD',
          input.a,
          input.from,
          input.to,
          input.guests,
          input.offerVersion,
        ]),
      )
      .digest('hex');

    const keys = [
      RedisKeys.storeId,
      RedisKeys.catalogGate,
      RedisKeys.writePending,
      RedisKeys.item(input.a),
      RedisKeys.hold(id),
      RedisKeys.booking(id),
      RedisKeys.request(actor.id, requestKey),
      ...nights.map((date) => RedisKeys.night(input.a, date)),
    ];

    let result: string[];

    try {
      result = (await redis.eval(
        CREATE_HOLD_SCRIPT,
        keys.length,
        ...keys,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        actor.id,
        input.a,
        id,
        input.from,
        input.to,
        input.guests,
        input.offerVersion,
        fingerprint,
        dateStatus,
        arrivalStart,
        tomorrowStart,
        offer?.zone ?? '',
        todayStart,
      )) as string[];
    } catch {
      throw new ServiceUnavailableException(
        'Privremena rezervacija trenutno nije dostupna.',
      );
    }

    switch (result[0]) {
      case 'CREATED':
      case 'REPLAY':
        return this.getHold(actor, result[1]);

      case 'NOT_FOUND':
        throw new NotFoundException('Apartman ne postoji.');

      case 'BUSY':
        throw new ConflictException('Termin je zauzet.');

      case 'OFFER_CHANGED':
        throw new ConflictException('Ponuda je izmenjena.');

      case 'REQUEST_CONFLICT':
        throw new ConflictException('Ključ zahteva je već iskorišćen.');

      case 'CAPACITY':
        throw new UnprocessableEntityException(
          'Kapacitet apartmana nije dovoljan.',
        );

      case 'INVALID_DATES':
        throw new UnprocessableEntityException('Nevažeći period rezervacije.');

      default:
        throw new ServiceUnavailableException(
          'Rezervacija trenutno nije dostupna.',
        );
    }
  }

  async getHold(actor: Actor, id: string): Promise<HoldResult> {
    if (actor.role !== 'GUEST') {
      throw new ForbiddenException();
    }

    const redis = this.redisService.getClient();

    let result: string[];

    try {
      result = (await redis.eval(
        GET_HOLD_SCRIPT,
        4,
        RedisKeys.storeId,
        RedisKeys.writePending,
        RedisKeys.hold(id),
        RedisKeys.booking(id),
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        actor.id,
      )) as string[];
    } catch {
      throw new ServiceUnavailableException(
        'Privremena rezervacija nije dostupna.',
      );
    }

    switch (result[0]) {
      case 'BOOKED':
        return { bookingId: id };

      case 'EXPIRED':
        throw new GoneException('Privremena rezervacija je istekla.');

      case 'FORBIDDEN':
        throw new ForbiddenException();

      case 'HELD': {
        const from = result[3];
        const to = result[4];

        return {
          id,
          a: result[2],
          from,
          to,
          guests: Number(result[5]),
          nights: listNights({ from, to }).length,
          unitCents: Number(result[6]),
          totalCents: Number(result[7]),
          name: result[8],
          offerVersion: Number(result[9]),
          serverNow: new Date(Number(result[1])).toISOString(),
          expiresAt: new Date(Number(result[10])).toISOString(),
        };
      }

      default:
        throw new ServiceUnavailableException(
          'Privremena rezervacija nije dostupna.',
        );
    }
  }

  async getBooking(actor: Actor, id: string): Promise<Booking> {
    if (actor.role !== 'GUEST') {
      throw new ForbiddenException();
    }

    const redis = this.redisService.getClient();

    let result: string[];

    try {
      result = (await redis.eval(
        GET_BOOKING_SCRIPT,
        3,
        RedisKeys.storeId,
        RedisKeys.writePending,
        RedisKeys.booking(id),
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        actor.id,
      )) as string[];
    } catch {
      throw new ServiceUnavailableException(
        'Rezervacija trenutno nije dostupna.',
      );
    }

    if (result[0] === 'NOT_FOUND') {
      throw new NotFoundException('Rezervacija ne postoji.');
    }

    if (result[0] === 'FORBIDDEN') {
      throw new ForbiddenException();
    }

    if (result[0] !== 'FOUND') {
      throw new ServiceUnavailableException();
    }

    const data: Record<string, string> = {};

    for (let i = 2; i < result.length; i += 2) {
      data[result[i]] = result[i + 1];
    }

    const status = data.status;

    if (
      data.id !== id ||
      !data.a ||
      !data.zone ||
      !data.from ||
      !data.to ||
      (status !== 'CONFIRMED' && status !== 'CANCELLED')
    ) {
      throw new ServiceUnavailableException('Neispravni podaci rezervacije.');
    }

    const now = new Date(Number(result[1]));
    const today = localDate(data.zone, now);

    let phase: Booking['phase'];

    if (status === 'CANCELLED') {
      phase = 'cancelled';
    } else if (today < data.from) {
      phase = 'upcoming';
    } else if (today >= data.to) {
      phase = 'past';
    } else {
      phase = 'current';
    }

    return {
      id,
      a: data.a,
      name: data.name,
      from: data.from,
      to: data.to,
      guests: Number(data.guests),
      nights: listNights({
        from: data.from,
        to: data.to,
      }).length,
      unitCents: Number(data.unitCents),
      totalCents: Number(data.totalCents),
      zone: data.zone,
      status,
      phase,
      createdAt: new Date(Number(data.createdAt)).toISOString(),
      cancelledAt: data.cancelledAt
        ? new Date(Number(data.cancelledAt)).toISOString()
        : undefined,
      version: Number(data.version),
    };
  }

  async confirmHold(actor: Actor, id: string): Promise<ConfirmHoldResult> {
    if (actor.role !== 'GUEST') {
      throw new ForbiddenException();
    }

    const redis = this.redisService.getClient();
    const hold = await redis.hgetall(RedisKeys.hold(id));

    let nights: string[] = [];

    if (Object.keys(hold).length > 0) {
      if (hold.guestId !== actor.id) {
        throw new ForbiddenException();
      }

      try {
        nights = listNights({
          from: hold.from,
          to: hold.to,
        });

        if (nights.length > 30) {
          throw new RangeError();
        }
      } catch {
        throw new ServiceUnavailableException(
          'Neispravan period privremene rezervacije.',
        );
      }
    }

    const keys = [
      RedisKeys.storeId,
      RedisKeys.catalogGate,
      RedisKeys.writePending,
      RedisKeys.hold(id),
      RedisKeys.booking(id),
      RedisKeys.guestBookings(actor.id),
      ...nights.map((date) => RedisKeys.night(hold.a, date)),
    ];

    let result: string;

    try {
      result = (await redis.eval(
        CONFIRM_HOLD_SCRIPT,
        keys.length,
        ...keys,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        actor.id,
        id,
        hold.a ?? '',
        hold.from ?? '',
        hold.to ?? '',
        hold.expiresAt ?? '',
      )) as string;
    } catch {
      throw new ServiceUnavailableException(
        'Potvrđivanje trenutno nije dostupno.',
      );
    }

    switch (result) {
      case 'CONFIRMED':
      case 'EXISTING':
        return {
          booking: await this.getBooking(actor, id),
          created: result === 'CONFIRMED',
        };

      case 'EXPIRED':
        throw new GoneException('Privremena rezervacija je istekla.');

      case 'FORBIDDEN':
        throw new ForbiddenException();

      case 'CHANGED':
        throw new ConflictException(
          'Stanje privremene rezervacije je promenjeno.',
        );

      default:
        throw new ServiceUnavailableException(
          'Potvrđivanje rezervacije nije dostupno.',
        );
    }
  }

  async releaseHold(actor: Actor, id: string): Promise<void> {
    if (actor.role !== 'GUEST') {
      throw new ForbiddenException();
    }

    const redis = this.redisService.getClient();
    const hold = await redis.hgetall(RedisKeys.hold(id));

    let nights: string[] = [];

    if (Object.keys(hold).length > 0) {
      if (hold.guestId !== actor.id) {
        throw new ForbiddenException();
      }

      try {
        nights = listNights({
          from: hold.from,
          to: hold.to,
        });

        if (nights.length > 30) {
          throw new RangeError();
        }
      } catch {
        throw new ServiceUnavailableException(
          'Neispravan period privremene rezervacije.',
        );
      }
    }

    const keys = [
      RedisKeys.storeId,
      RedisKeys.catalogGate,
      RedisKeys.writePending,
      RedisKeys.hold(id),
      RedisKeys.booking(id),
      ...nights.map((date) => RedisKeys.night(hold.a, date)),
    ];

    let result: string;

    try {
      result = (await redis.eval(
        RELEASE_HOLD_SCRIPT,
        keys.length,
        ...keys,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        actor.id,
        id,
        hold.a ?? '',
        hold.from ?? '',
        hold.to ?? '',
        hold.expiresAt ?? '',
      )) as string;
    } catch {
      throw new ServiceUnavailableException(
        'Oslobađanje termina trenutno nije dostupno.',
      );
    }

    switch (result) {
      case 'RELEASED':
      case 'EXPIRED':
        return;

      case 'CONFIRMED':
        throw new ConflictException('Rezervacija je već potvrđena.');

      case 'FORBIDDEN':
        throw new ForbiddenException();

      case 'CHANGED':
        throw new ConflictException('Stanje je promenjeno.');

      default:
        throw new ServiceUnavailableException();
    }
  }

  async cancelBooking(
    actor: Actor,
    id: string,
    version: number,
  ): Promise<void> {
    if (!Number.isSafeInteger(version) || version < 1) {
      throw new BadRequestException('Nevažeća verzija.');
    }

    const booking = await this.getBooking(actor, id);

    const nights = listNights(booking);

    const arrivalStart = localDayStartMs(booking.from, booking.zone);

    const redis = this.redisService.getClient();

    const keys = [
      RedisKeys.storeId,
      RedisKeys.catalogGate,
      RedisKeys.writePending,
      RedisKeys.booking(id),
      RedisKeys.guestBookings(actor.id),
      ...nights.map((date) => RedisKeys.night(booking.a, date)),
    ];

    let result: string;

    try {
      result = (await redis.eval(
        CANCEL_BOOKING_SCRIPT,
        keys.length,
        ...keys,
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
        actor.id,
        id,
        booking.a,
        booking.from,
        booking.to,
        version,
        arrivalStart,
        booking.zone,
      )) as string;
    } catch {
      throw new ServiceUnavailableException(
        'Otkazivanje rezervacije trenutno nije dostupno.',
      );
    }

    switch (result) {
      case 'CANCELLED':
      case 'ALREADY_CANCELLED':
        return;

      case 'NOT_FOUND':
        throw new NotFoundException('Rezervacija ne postoji.');

      case 'FORBIDDEN':
        throw new ForbiddenException();

      case 'CHANGED':
        throw new ConflictException('Rezervacija je izmenjena.');

      case 'ALREADY_STARTED':
        throw new ConflictException('Boravak je već počeo.');

      default:
        throw new ServiceUnavailableException();
    }
  }

  async listGuestBookings(
    actor: Actor,
    query: BookingListQuery = {},
  ): Promise<Page<Booking>> {
    if (actor.role !== 'GUEST') {
      throw new ForbiddenException();
    }

    const page = query.page ?? 1;
    const size = query.size ?? 12;

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isInteger(size) ||
      size < 1 ||
      size > 50
    ) {
      throw new BadRequestException('Nevažeća paginacija.');
    }

    const allowed = ['upcoming', 'current', 'past', 'cancelled'];

    if (query.status !== undefined && !allowed.includes(query.status)) {
      throw new BadRequestException('Nepoznat status rezervacije.');
    }

    const redis = this.redisService.getClient();

    let ids: string[];

    try {
      ids = (await redis.eval(
        LIST_BOOKING_IDS_SCRIPT,
        3,
        RedisKeys.storeId,
        RedisKeys.writePending,
        RedisKeys.guestBookings(actor.id),
        this.configService.getOrThrow<string>('REDIS_STORE_ID'),
      )) as string[];
    } catch {
      throw new ServiceUnavailableException(
        'Istorija rezervacija nije dostupna.',
      );
    }

    const bookings: Booking[] = [];

    for (let i = 0; i < ids.length; i += 10) {
      const batch = ids.slice(i, i + 10);

      try {
        const results = await Promise.all(
          batch.map((id) => this.getBooking(actor, id)),
        );

        bookings.push(...results);
      } catch (error) {
        if (
          error instanceof NotFoundException ||
          error instanceof ForbiddenException
        ) {
          throw new ServiceUnavailableException(
            'Nedosledni podaci istorije rezervacija.',
          );
        }

        throw error;
      }
    }

    const filtered = query.status
      ? bookings.filter((booking) => booking.phase === query.status)
      : bookings;

    const start = (page - 1) * size;

    return {
      items: filtered.slice(start, start + size),
      page,
      size,
      total: filtered.length,
    };
  }
}
