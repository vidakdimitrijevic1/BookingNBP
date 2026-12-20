import type { DateRange } from '../../backend/src/common/contracts';

const DAY = 86_400_000;
const dateFormat = new Intl.DateTimeFormat('sr-Latn-RS', { dateStyle: 'medium', timeZone: 'UTC' });
const priceFormat = new Intl.NumberFormat('sr-Latn-RS', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function todayIn(zone = 'Europe/Belgrade'): string {
  const parts = new Intl.DateTimeFormat('en', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone,
  }).formatToParts();
  const get = (name: string) => parts.find((part) => part.type === name)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// UTC ovde služi samo za računanje kalendarskih dana, bez prelazaka na letnje vreme.
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}

export function nights({ from, to }: DateRange): number {
  return (Date.parse(to) - Date.parse(from)) / DAY;
}

export function validRange(range: DateRange, zone = 'Europe/Belgrade'): boolean {
  const today = todayIn(zone);
  const length = nights(range);
  return [range.from, range.to].every((date) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && addDays(date, 0) === date,
  ) && range.from > today && range.to <= addDays(today, 365) && length >= 1 && length <= 30;
}

export function overlaps(first: DateRange, second: DateRange): boolean {
  return first.from < second.to && second.from < first.to;
}

export function formatDate(date: string): string {
  return dateFormat.format(new Date(date));
}

export function price(cents: number): string {
  return priceFormat.format(cents / 100);
}

export function statusOf(booking: DateRange & { cancelled: boolean; zone: string }) {
  const today = todayIn(booking.zone);
  if (booking.cancelled) return 'Otkazana';
  if (today < booking.from) return 'Predstojeća';
  if (today >= booking.to) return 'Prošla';
  return 'U toku';
}
