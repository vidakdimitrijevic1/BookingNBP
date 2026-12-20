import type { DateRange, DateRangeWithGuests } from '../../../backend/src/common/contracts';
import { addDays, nights, overlaps, statusOf, todayIn, validRange } from '../dates';
import type { Apartment, ApartmentDraft, DemoData, Hold, User } from '../model';

export const demoUsers: User[] = [
  { id: 'guest-1', displayName: 'Gost 1', role: 'GUEST' },
  { id: 'guest-2', displayName: 'Gost 2', role: 'GUEST' },
  { id: 'host-1', displayName: 'Domaćin 1', role: 'HOST' },
  { id: 'host-2', displayName: 'Domaćin 2', role: 'HOST' },
  { id: 'admin-1', displayName: 'Administrator', role: 'ADMIN' },
];

function apartment(
  id: string, cityId: string, hostId: string, name: string, priceCents: number,
  capacity: number, address: string, amenityIds: string[], attractionId: string, distanceMeters: number,
): Apartment {
  return {
    id, cityId, hostId, name, priceCents, capacity, address, amenityIds,
    description: 'Apartman sa opremljenom kuhinjom i kupatilom.',
    zone: 'Europe/Belgrade',
    version: 1,
    near: [{ attractionId, distanceMeters }],
  };
}

function initialData(): DemoData {
  const today = todayIn();
  return {
    cities: [
      { id: 'nis', name: 'Niš', countryCode: 'RS', zone: 'Europe/Belgrade' },
      { id: 'beograd', name: 'Beograd', countryCode: 'RS', zone: 'Europe/Belgrade' },
      { id: 'novi-sad', name: 'Novi Sad', countryCode: 'RS', zone: 'Europe/Belgrade' },
    ],
    amenities: [{ id: 'wifi', name: 'Wi-Fi' }, { id: 'parking', name: 'Parking' }, { id: 'ac', name: 'Klima' }],
    categories: [{ id: 'park', name: 'Park' }, { id: 'kultura', name: 'Kultura' }],
    attractions: [
      { id: 'tvrdjava', name: 'Niška tvrđava', cityId: 'nis', categoryId: 'kultura', description: 'Tvrđava u centru grada.' },
      { id: 'cair', name: 'Park Čair', cityId: 'nis', categoryId: 'park', description: 'Park u Nišu.' },
      { id: 'kalemegdan', name: 'Kalemegdan', cityId: 'beograd', categoryId: 'park', description: 'Park kraj Beogradske tvrđave.' },
      { id: 'dunavski', name: 'Dunavski park', cityId: 'novi-sad', categoryId: 'park', description: 'Park u centru Novog Sada.' },
    ],
    apartments: [
      apartment('nis-studio', 'nis', 'host-1', 'Studio kod Tvrđave', 3400, 2, 'Centar, Niš', ['wifi', 'ac'], 'tvrdjava', 300),
      apartment('nis-cair', 'nis', 'host-1', 'Apartman Čair', 4600, 4, 'Čair, Niš', ['parking', 'ac'], 'cair', 250),
      apartment('nis-dupleks', 'nis', 'host-2', 'Dupleks kod Nišave', 6400, 6, 'Kej, Niš', ['wifi', 'parking'], 'tvrdjava', 700),
      apartment('bg-dorcol', 'beograd', 'host-2', 'Dorćol Studio', 5200, 2, 'Dorćol, Beograd', ['wifi'], 'kalemegdan', 800),
      apartment('bg-kalemegdan', 'beograd', 'host-2', 'Apartman Kalemegdan', 8100, 4, 'Stari grad, Beograd', ['wifi', 'ac'], 'kalemegdan', 150),
      apartment('ns-park', 'novi-sad', 'host-1', 'Studio kod Dunavskog parka', 3800, 2, 'Centar, Novi Sad', ['wifi', 'ac'], 'dunavski', 200),
      apartment('ns-podbara', 'novi-sad', 'host-2', 'Apartman Podbara', 5600, 5, 'Podbara, Novi Sad', ['parking', 'wifi'], 'dunavski', 900),
    ],
    blocks: [{ id: 'block-1', apartmentId: 'nis-studio', from: addDays(today, 1), to: addDays(today, 3) }],
    holds: [],
    bookings: [],
  };
}

const storageKey = 'booking-nbp-demo-v2';

export function loadDemo(): DemoData {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return JSON.parse(saved) as DemoData;
  } catch {
    // Ako skladište nije dostupno ili je zapis oštećen, učitavamo početne podatke.
  }
  return initialData();
}

export function saveDemo(data: DemoData) {
  localStorage.setItem(storageKey, JSON.stringify(data));
}

export function stateOnDay(data: DemoData, apartmentId: string, date: string, ignoreBlock?: string) {
  const contains = (item: DateRange & { apartmentId: string }) =>
    item.apartmentId === apartmentId && item.from <= date && date < item.to;
  if (data.bookings.some((item) => !item.cancelled && contains(item))) return 'Rezervisano';
  if (data.holds.some((item) => item.expiresAt > Date.now() && contains(item))) return 'Zadržano';
  if (data.blocks.some((item) => item.id !== ignoreBlock && contains(item))) return 'Blokirano';
  return 'Slobodno';
}

export function isAvailable(data: DemoData, apartment: Apartment, query: DateRangeWithGuests) {
  if (!validRange(query, apartment.zone) || query.guests < 1 || query.guests > apartment.capacity) return false;
  for (let date = query.from; date < query.to; date = addDays(date, 1)) {
    if (stateOnDay(data, apartment.id, date) !== 'Slobodno') return false;
  }
  return true;
}

export function createHold(data: DemoData, apartmentId: string, version: number, query: DateRangeWithGuests, user: User): Hold {
  if (user.role !== 'GUEST') throw new Error('Termin može da zadrži samo gost.');
  const offer = data.apartments.find((item) => item.id === apartmentId);
  if (!offer || offer.version !== version) throw new Error('Oglas je promenjen. Ponovo otvori detalje.');
  if (!isAvailable(data, offer, query)) throw new Error('Termin je zauzet ili nije odgovarajući.');
  const hold = {
    ...query,
    id: crypto.randomUUID(),
    apartmentId,
    guestId: user.id,
    name: offer.name,
    zone: offer.zone,
    unitCents: offer.priceCents,
    totalCents: nights(query) * offer.priceCents,
    expiresAt: Date.now() + 5 * 60 * 1000,
  };
  data.holds.push(hold);
  return hold;
}

export function confirmHold(data: DemoData, holdId: string, guestId: string) {
  const existing = data.bookings.find((item) => item.id === holdId && item.guestId === guestId);
  if (existing) return existing;
  const hold = data.holds.find((item) => item.id === holdId && item.guestId === guestId);
  if (!hold || hold.expiresAt <= Date.now() || hold.from <= todayIn(hold.zone)) {
    throw new Error('Vreme za potvrdu je isteklo.');
  }
  const { expiresAt, ...stay } = hold;
  const booking = { ...stay, cancelled: false };
  data.bookings.push(booking);
  releaseHold(data, holdId, guestId);
  return booking;
}

export function releaseHold(data: DemoData, id: string, guestId: string) {
  data.holds = data.holds.filter((item) => item.id !== id || item.guestId !== guestId);
}

export function cancelBooking(data: DemoData, id: string, guestId: string) {
  const booking = data.bookings.find((item) => item.id === id && item.guestId === guestId);
  if (!booking || statusOf(booking) !== 'Predstojeća') throw new Error('Otkazivanje više nije moguće.');
  booking.cancelled = true;
}

export function ownedApartment(data: DemoData, id: string, hostId: string) {
  const item = data.apartments.find((offer) => offer.id === id && offer.hostId === hostId);
  if (!item) throw new Error('Oglas nije pronađen.');
  return item;
}

export function hasActiveDates(data: DemoData, offer: Apartment) {
  const today = todayIn(offer.zone);
  return data.bookings.some((item) => item.apartmentId === offer.id && !item.cancelled && item.to > today)
    || data.holds.some((item) => item.apartmentId === offer.id && item.expiresAt > Date.now())
    || data.blocks.some((item) => item.apartmentId === offer.id && item.to > today);
}

export function saveApartment(data: DemoData, draft: ApartmentDraft, hostId: string, current?: Apartment) {
  const city = data.cities.find((item) => item.id === draft.cityId);
  if (!city) throw new Error('Izaberi postojeći grad.');
  if (draft.name.length < 2 || draft.description.length < 1 || draft.address.length < 3) {
    throw new Error('Proveri naziv, opis i adresu.');
  }
  if (draft.near.some((item) => !data.attractions.some((place) => place.id === item.attractionId && place.cityId === city.id))) {
    throw new Error('Atrakcije moraju biti u gradu apartmana.');
  }
  if (draft.amenityIds.some((id) => !data.amenities.some((item) => item.id === id))) {
    throw new Error('Izabrani sadržaj više ne postoji.');
  }
  if (new Set(draft.near.map((item) => item.attractionId)).size !== draft.near.length) {
    throw new Error('Ista atrakcija može biti dodata samo jednom.');
  }
  if (current) {
    const previous = ownedApartment(data, current.id, hostId);
    if (previous.version !== current.version) throw new Error('Oglas je promenjen. Osveži stranicu.');
    if ((previous.cityId !== draft.cityId || previous.capacity !== draft.capacity) && hasActiveDates(data, previous)) {
      throw new Error('Grad i kapacitet su zaključani dok postoje aktivni datumi.');
    }
    Object.assign(previous, draft, { zone: city.zone, version: previous.version + 1 });
  } else {
    data.apartments.push({ ...draft, id: crypto.randomUUID(), zone: city.zone, hostId, version: 1 });
  }
}

export function deleteApartment(data: DemoData, id: string, hostId: string) {
  const apartment = ownedApartment(data, id, hostId);
  if (hasActiveDates(data, apartment)) throw new Error('Oglas ima aktivne termine. Proveri kalendar.');
  data.apartments = data.apartments.filter((item) => item.id !== id);
}

export function saveBlock(data: DemoData, apartmentId: string, range: DateRange, hostId: string, blockId?: string) {
  const apartment = ownedApartment(data, apartmentId, hostId);
  if (!validRange(range, apartment.zone)) throw new Error('Unesi period od sutra, do 30 noći.');
  const existing = data.blocks.find((item) => item.id === blockId && item.apartmentId === apartmentId);
  if (blockId && (!existing || existing.from <= todayIn(apartment.zone))) {
    throw new Error('Blokada više ne može da se izmeni.');
  }
  for (let date = range.from; date < range.to; date = addDays(date, 1)) {
    if (stateOnDay(data, apartmentId, date, blockId) !== 'Slobodno') throw new Error('Period se preklapa sa zauzetim terminom.');
  }
  if (existing) Object.assign(existing, range);
  else data.blocks.push({ ...range, apartmentId, id: crypto.randomUUID() });
}

export function deleteBlock(data: DemoData, apartmentId: string, blockId: string, hostId: string) {
  ownedApartment(data, apartmentId, hostId);
  data.blocks = data.blocks.filter((item) => item.id !== blockId || item.apartmentId !== apartmentId);
}

export function blockOnDay(data: DemoData, apartmentId: string, date: string) {
  return data.blocks.find((item) =>
    item.apartmentId === apartmentId && overlaps(item, { from: date, to: addDays(date, 1) }),
  );
}
