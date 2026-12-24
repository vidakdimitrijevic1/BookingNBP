import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  UnprocessableEntityException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { InventoryService } from '../inventory/inventory.service';
import { CatalogService, CityInput } from './catalog.service';
import { AttractionInput, AccommodationInput } from './catalog-input';
import { AccommodationRecord } from './catalog-queries';

@Injectable()
export class SyncService {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly catalogService: CatalogService,
  ) {}

  private async changeCatalog<T>(
    operation: string,
    resourceId: string,
    change: (token: string) => Promise<T>,
    publish?: (result: T, token: string) => Promise<unknown>,
  ): Promise<T> {
    const token = await this.inventoryService.acquireCatalogGate(
      operation,
      resourceId,
    );

    let result: T;

    try {
      result = await change(token);
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof ConflictException ||
        error instanceof UnprocessableEntityException
      ) {
        await this.inventoryService.abortCatalogGate(token);
        throw error;
      }

      throw new ServiceUnavailableException(
        'Izmena kataloga nije uspela. Potrebna je provera stanja.',
      );
    }

    if (publish) {
      await publish(result, token);
    } else {
      await this.inventoryService.publishCatalogChange(token);
    }

    return result;
  }

  private async getCurrentAccommodation(
    id: string,
    hostId: string,
    version: number,
  ): Promise<AccommodationRecord> {
    const current = await this.catalogService.getOwnedAccommodation(id, hostId);

    if (!current) {
      throw new NotFoundException('Smeštaj nije pronađen.');
    }

    if (current.version !== version) {
      throw new ConflictException({
        code: 'STALE_VERSION',
        message: 'Verzija smeštaja nije aktuelna.',
      });
    }

    const offer = await this.inventoryService.getOffer(id);

    if (
      !offer ||
      offer.version !== current.version ||
      offer.hostId !== current.hostId ||
      offer.cityId !== current.cityId ||
      offer.priceCents !== current.priceCents ||
      offer.capacity !== current.capacity ||
      offer.zone !== current.zone ||
      offer.name !== current.name
    ) {
      throw new ServiceUnavailableException(
        'Podaci o smeštaju nisu usklađeni između baza.',
      );
    }

    return current;
  }

  createCity(input: CityInput) {
    return this.changeCatalog('CREATE_CITY', 'new-city', () =>
      this.catalogService.createCity(input),
    );
  }

  updateCity(id: string, version: number, input: CityInput) {
    return this.changeCatalog('UPDATE_CITY', id, () =>
      this.catalogService.updateCity(id, version, input),
    );
  }

  deleteCity(id: string, version: number) {
    return this.changeCatalog('DELETE_CITY', id, () =>
      this.catalogService.deleteCity(id, version),
    );
  }

  createAmenity(input: { name: string }) {
    return this.changeCatalog('CREATE_AMENITY', 'new-amenity', () =>
      this.catalogService.createAmenity(input),
    );
  }

  updateAmenity(id: string, version: number, input: { name: string }) {
    return this.changeCatalog('UPDATE_AMENITY', id, () =>
      this.catalogService.updateAmenity(id, version, input),
    );
  }

  deleteAmenity(id: string, version: number) {
    return this.changeCatalog('DELETE_AMENITY', id, () =>
      this.catalogService.deleteAmenity(id, version),
    );
  }

  createCategory(input: { name: string }) {
    return this.changeCatalog('CREATE_CATEGORY', 'new-category', () =>
      this.catalogService.createCategory(input),
    );
  }

  updateCategory(id: string, version: number, input: { name: string }) {
    return this.changeCatalog('UPDATE_CATEGORY', id, () =>
      this.catalogService.updateCategory(id, version, input),
    );
  }

  deleteCategory(id: string, version: number) {
    return this.changeCatalog('DELETE_CATEGORY', id, () =>
      this.catalogService.deleteCategory(id, version),
    );
  }

  createAttraction(input: AttractionInput) {
    return this.changeCatalog('CREATE_ATTRACTION', 'new-attraction', () =>
      this.catalogService.createAttraction(input),
    );
  }

  updateAttraction(id: string, version: number, input: AttractionInput) {
    return this.changeCatalog('UPDATE_ATTRACTION', id, () =>
      this.catalogService.updateAttraction(id, version, input),
    );
  }

  deleteAttraction(id: string, version: number) {
    return this.changeCatalog('DELETE_ATTRACTION', id, () =>
      this.catalogService.deleteAttraction(id, version),
    );
  }

  createAccommodation(id: string, hostId: string, input: AccommodationInput) {
    return this.changeCatalog(
      'CREATE_ACCOMMODATION',
      id,
      () => this.catalogService.createAccommodation(id, hostId, input),
      (result, token) => this.inventoryService.upsertOffer(result, token),
    );
  }

  updateAccommodation(
    id: string,
    hostId: string,
    version: number,
    input: AccommodationInput,
  ) {
    return this.changeCatalog(
      'UPDATE_ACCOMMODATION',
      id,
      async (token) => {
        const current = await this.getCurrentAccommodation(id, hostId, version);

        if (
          current.cityId !== input.cityId ||
          current.address !== input.address.trim() ||
          input.capacity < current.capacity
        ) {
          await this.inventoryService.assertNoActiveNights(id, token);
        }

        return this.catalogService.updateAccommodation(
          id,
          hostId,
          version,
          input,
        );
      },
      (result, token) => this.inventoryService.upsertOffer(result, token),
    );
  }

  deleteAccommodation(id: string, hostId: string, version: number) {
    return this.changeCatalog(
      'DELETE_ACCOMMODATION',
      id,
      async (token) => {
        await this.getCurrentAccommodation(id, hostId, version);

        await this.inventoryService.assertNoActiveNights(id, token);

        await this.catalogService.deleteAccommodation(id, hostId, version);
      },
      (_, token) => this.inventoryService.removeOffer(id, token),
    );
  }
}
