import { Injectable } from '@nestjs/common';
import {
  Offer,
  Candidate,
  SearchQuery,
  DateRangeWithGuests,
} from '../common/contracts';
import type {
  Block,
  CreateBlockInput,
  UpdateBlockInput,
  HostCalendar,
} from './blocks/block.types';
import type { Actor, DateRange, Page } from '../common/contracts';
import type {
  CreateHoldInput,
  HoldResult,
  Booking,
  ConfirmHoldResult,
  BookingListQuery,
} from './bookings/booking.types';

import { OffersService } from './offers/offers.service';
import { AvailabilityService } from './availability/availability.service';
import { BlocksService } from './blocks/blocks.service';
import { BookingInventoryService } from './bookings/booking-inventory.service';
import { CatalogStateService } from './catalog-state/catalog-state.service';

@Injectable()
export class InventoryService {
  constructor(
    private readonly offersService: OffersService,
    private readonly availabilityService: AvailabilityService,
    private readonly blocksService: BlocksService,
    private readonly bookingInventoryService: BookingInventoryService,
    private readonly catalogStateService: CatalogStateService,
  ) {}

  upsertOffer(offer: Offer, token: string): Promise<void> {
    return this.offersService.upsertOffer(offer, token);
  }

  getOffer(id: string): Promise<Offer | null> {
    return this.offersService.getOffer(id);
  }

  removeOffer(id: string, token: string): Promise<boolean> {
    return this.offersService.removeOffer(id, token);
  }

  findIndexedCandidates(
    query: Pick<
      SearchQuery,
      'cityId' | 'minCents' | 'maxCents' | 'guests' | 'sort'
    >,
  ): Promise<Candidate[]> {
    return this.offersService.findIndexedCandidates(query);
  }

  checkAvailability(id: string, query: DateRangeWithGuests) {
    return this.availabilityService.checkAvailability(id, query);
  }

  findCandidates(query: SearchQuery): Promise<Candidate[]> {
    return this.availabilityService.findCandidates(query);
  }

  createBlock(
    actor: Actor,
    a: string,
    input: CreateBlockInput,
    requestKey: string,
  ): Promise<Block> {
    return this.blocksService.createBlock(actor, a, input, requestKey);
  }

  getBlock(actor: Actor, id: string): Promise<Block> {
    return this.blocksService.getBlock(actor, id);
  }

  updateBlock(
    actor: Actor,
    id: string,
    input: UpdateBlockInput,
  ): Promise<Block> {
    return this.blocksService.updateBlock(actor, id, input);
  }

  removeBlock(actor: Actor, id: string, version: number): Promise<void> {
    return this.blocksService.removeBlock(actor, id, version);
  }

  getHostCalendar(
    actor: Actor,
    a: string,
    range: DateRange,
  ): Promise<HostCalendar> {
    return this.blocksService.getHostCalendar(actor, a, range);
  }

  createHold(
    actor: Actor,
    input: CreateHoldInput,
    requestKey: string,
  ): Promise<HoldResult> {
    return this.bookingInventoryService.createHold(actor, input, requestKey);
  }

  getHold(actor: Actor, id: string): Promise<HoldResult> {
    return this.bookingInventoryService.getHold(actor, id);
  }

  getBooking(actor: Actor, id: string): Promise<Booking> {
    return this.bookingInventoryService.getBooking(actor, id);
  }

  confirmHold(actor: Actor, id: string): Promise<ConfirmHoldResult> {
    return this.bookingInventoryService.confirmHold(actor, id);
  }

  releaseHold(actor: Actor, id: string): Promise<void> {
    return this.bookingInventoryService.releaseHold(actor, id);
  }

  cancelBooking(actor: Actor, id: string, version: number): Promise<void> {
    return this.bookingInventoryService.cancelBooking(actor, id, version);
  }

  listGuestBookings(
    actor: Actor,
    query: BookingListQuery = {},
  ): Promise<Page<Booking>> {
    return this.bookingInventoryService.listGuestBookings(actor, query);
  }

  readCatalogEpoch(): Promise<string> {
    return this.catalogStateService.readEpoch();
  }

  assertCatalogEpoch(epoch: string): Promise<void> {
    return this.catalogStateService.assertEpoch(epoch);
  }

  acquireCatalogGate(operation: string, resourceId: string): Promise<string> {
    return this.catalogStateService.acquireGate(operation, resourceId);
  }

  abortCatalogGate(token: string): Promise<void> {
    return this.catalogStateService.abortGate(token);
  }

  publishCatalogChange(token: string): Promise<string> {
    return this.catalogStateService.publishCatalogChange(token);
  }

  assertNoActiveNights(id: string, token: string): Promise<void> {
    return this.availabilityService.assertNoActiveNights(id, token);
  }
}
