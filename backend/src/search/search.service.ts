import {
  Injectable,
  HttpException,
  UnprocessableEntityException,
  ServiceUnavailableException,
  NotFoundException,
} from '@nestjs/common';

import { InventoryService } from '../inventory/inventory.service';
import { CatalogService } from '../catalog/catalog.service';
import { GraphService } from '../catalog/graph.service';
import { listStayNights } from '../common/date-utils';
import type { SearchQuery, SearchCard, Page } from '../common/contracts';
import type { SimilarQueryDto } from './search.dto';

@Injectable()
export class SearchService {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly catalogService: CatalogService,
    private readonly graphService: GraphService,
  ) {}

  async search(query: SearchQuery): Promise<Page<SearchCard>> {
    try {
      const epoch = await this.inventoryService.readCatalogEpoch();

      const city = await this.catalogService.getCity(query.cityId);

      if (!city) {
        await this.inventoryService.assertCatalogEpoch(epoch);

        throw new UnprocessableEntityException('Grad ne postoji.');
      }

      if (
        query.minCents !== undefined &&
        query.maxCents !== undefined &&
        query.minCents > query.maxCents
      ) {
        throw new UnprocessableEntityException(
          'Minimalna cena ne može biti veća od maksimalne.',
        );
      }

      if (
        query.maxMeters !== undefined &&
        !query.attractionId &&
        !query.categoryId
      ) {
        throw new UnprocessableEntityException(
          'Za udaljenost morate izabrati znamenitost ili kategoriju.',
        );
      }

      let nights: number;

      try {
        nights = listStayNights(query, city.zone).length;
      } catch (error) {
        if (error instanceof RangeError) {
          throw new UnprocessableEntityException(error.message);
        }

        throw error;
      }

      // 1. Redis filtriranje
      const candidates = await this.inventoryService.findCandidates(query);

      // 2. Neo4j filtriranje
      const graphResults = await this.graphService.filterApartmentsForSearch({
        cityId: query.cityId,
        candidateIds: candidates.map((candidate) => candidate.id),
        amenityIds: query.amenityIds,
        attractionId: query.attractionId,
        categoryId: query.categoryId,
        maxMeters: query.maxMeters,
      });

      const matches = new Map(
        graphResults.map((item) => [item.id, item.nearestMeters]),
      );

      // 3. Presek rezultata, uz očuvan redosled po ceni
      const filtered = candidates.filter((candidate) =>
        matches.has(candidate.id),
      );

      // 4. Paginacija
      const page = query.page ?? 1;
      const size = query.size ?? 12;
      const total = filtered.length;

      const selected = filtered.slice((page - 1) * size, page * size);

      // 5. Formiranje kartica
      const items = await Promise.all(
        selected.map(async (candidate): Promise<SearchCard> => {
          const detail = await this.graphService.getAccommodationDetail(
            candidate.id,
          );

          if (
            !detail ||
            detail.version !== candidate.version ||
            detail.priceCents !== candidate.priceCents ||
            detail.city.id !== query.cityId
          ) {
            throw new ServiceUnavailableException(
              'Podaci o smeštaju trenutno nisu usklađeni.',
            );
          }

          const nearestMeters = matches.get(candidate.id);

          return {
            id: detail.id,
            name: detail.name,
            city: {
              id: detail.city.id,
              name: detail.city.name,
            },
            priceCents: candidate.priceCents,
            capacity: detail.capacity,
            imageKey: detail.imageKey,
            amenities: detail.amenities,
            version: candidate.version,
            nights,
            totalCents: candidate.priceCents * nights,
            ...(typeof nearestMeters === 'number' ? { nearestMeters } : {}),
          };
        }),
      );

      // 6. Provera da katalog nije izmenjen tokom pretrage
      await this.inventoryService.assertCatalogEpoch(epoch);

      return { items, page, size, total };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new ServiceUnavailableException('Pretraga trenutno nije dostupna.');
    }
  }

  async getAccommodationDetail(id: string) {
    const epoch = await this.inventoryService.readCatalogEpoch();

    const accommodation = await this.graphService.getAccommodationDetail(id);

    await this.inventoryService.assertCatalogEpoch(epoch);

    if (!accommodation) {
      throw new NotFoundException('Apartman nije pronađen.');
    }

    return accommodation;
  }

  async getSimilarAccommodations(id: string, query: SimilarQueryDto) {
    const epoch = await this.inventoryService.readCatalogEpoch();

    const original = await this.graphService.getAccommodationDetail(id);

    if (!original) {
      throw new NotFoundException('Apartman nije pronađen.');
    }

    const { from, to, guests } = query;

    let candidateIds: string[] | undefined;

    if (from !== undefined || to !== undefined || guests !== undefined) {
      if (from === undefined || to === undefined || guests === undefined) {
        throw new UnprocessableEntityException(
          'Potrebno je uneti oba datuma i broj gostiju.',
        );
      }

      try {
        listStayNights({ from, to }, original.city.zone);
      } catch (error) {
        if (error instanceof RangeError) {
          throw new UnprocessableEntityException(error.message);
        }

        throw error;
      }

      const candidates = await this.inventoryService.findCandidates({
        cityId: original.city.id,
        from,
        to,
        guests,
      });

      candidateIds = candidates.map((candidate) => candidate.id);
    }

    const similar = await this.graphService.findSimilarAccommodations(
      id,
      candidateIds,
    );

    const items = await Promise.all(
      similar.map(async (item) => {
        const detail = await this.graphService.getAccommodationDetail(item.id);

        if (!detail) {
          throw new ServiceUnavailableException(
            'Nedosledni podaci o apartmanu.',
          );
        }

        return {
          id: detail.id,
          name: detail.name,
          city: {
            id: detail.city.id,
            name: detail.city.name,
          },
          priceCents: detail.priceCents,
          capacity: detail.capacity,
          imageKey: detail.imageKey ?? null,
          amenities: detail.amenities,
          version: detail.version,
          score: item.score,
          sharedAmenities: item.sharedAmenities,
          sharedAttractions: item.sharedAttractions,
        };
      }),
    );

    await this.inventoryService.assertCatalogEpoch(epoch);

    return { items };
  }
}
