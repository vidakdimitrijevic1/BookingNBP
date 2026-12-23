import type { DateOnly, DateRange } from './contracts';

const MAX_STAY_NIGHTS = 30;
const MAX_CALENDAR_DAYS = 31;
const BOOKING_HORIZON_DAYS = 365;

function parseDateOnly(value: unknown): Date | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return undefined;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (Number.isNaN(date.getTime())) {
    return undefined;
  }

  return date.toISOString().slice(0, 10) === value ? date : undefined;
}

export function isDateOnly(value: unknown): value is DateOnly {
  return parseDateOnly(value) !== undefined;
}

export function listNights({ from, to }: DateRange): DateOnly[] {
  const start = parseDateOnly(from);
  const end = parseDateOnly(to);

  if (!start || !end) {
    throw new RangeError('Datumi moraju biti važeći i u formatu YYYY-MM-DD.');
  }

  if (start >= end) {
    throw new RangeError('Datum odlaska mora biti posle datuma dolaska.');
  }

  const nights: DateOnly[] = [];

  while (start < end) {
    nights.push(start.toISOString().slice(0, 10));
    start.setUTCDate(start.getUTCDate() + 1);
  }

  return nights;
}

export function localDate(timeZone: string, now = new Date()): DateOnly {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    calendar: 'iso8601',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts
    .find((part) => part.type === 'year')
    ?.value.padStart(4, '0');
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;

  return `${year}-${month}-${day}`;
}

function addCalendarDays(value: DateOnly, days: number): DateOnly {
  const date = parseDateOnly(value);

  if (!date) {
    throw new RangeError('Nevažeći datum.');
  }

  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().split('T')[0];
}

function listDaysWithin(
  range: DateRange,
  earliest: DateOnly,
  latest: DateOnly,
  maxDays: number,
): DateOnly[] {
  if (!isDateOnly(range.from) || !isDateOnly(range.to)) {
    throw new RangeError('Datumi moraju biti važeći i u formatu YYYY-MM-DD.');
  }

  if (range.from >= range.to) {
    throw new RangeError('Krajnji datum mora biti posle početnog.');
  }

  if (range.from < earliest || range.to > latest) {
    throw new RangeError(`Dozvoljeni period je od ${earliest} do ${latest}.`);
  }

  if (range.to > addCalendarDays(range.from, maxDays)) {
    throw new RangeError(`Period može trajati najviše ${maxDays} dana.`);
  }

  return listNights(range);
}

export function listStayNights(
  range: DateRange,
  timeZone: string,
  now = new Date(),
): DateOnly[] {
  const today = localDate(timeZone, now);

  return listDaysWithin(
    range,
    addCalendarDays(today, 1),
    addCalendarDays(today, BOOKING_HORIZON_DAYS),
    MAX_STAY_NIGHTS,
  );
}

export function listCalendarDays(
  range: DateRange,
  timeZone: string,
  now = new Date(),
): DateOnly[] {
  const today = localDate(timeZone, now);

  return listDaysWithin(
    range,
    today,
    addCalendarDays(today, BOOKING_HORIZON_DAYS),
    MAX_CALENDAR_DAYS,
  );
}

export function isBeforeArrivalDay(
  arrival: DateOnly,
  timeZone: string,
  now = new Date(),
): boolean {
  if (!isDateOnly(arrival)) {
    throw new RangeError('Nevažeći datum dolaska.');
  }

  return localDate(timeZone, now) < arrival;
}

export function listBookingHorizonNights(
  timeZone: string,
  now = new Date(),
): DateOnly[] {
  const today = localDate(timeZone, now);

  return listNights({
    from: today,
    to: addCalendarDays(today, BOOKING_HORIZON_DAYS),
  });
}
