import { localDate } from '../../common/date-utils';

export function localDayStartMs(date: string, zone: string): number {
  const base = Date.parse(`${date}T00:00:00Z`);

  let left = base - 36 * 60 * 60 * 1000;
  let right = base + 36 * 60 * 60 * 1000;

  while (left < right) {
    const mid = Math.floor((left + right) / 2);

    if (localDate(zone, new Date(mid)) < date) {
      left = mid + 1;
    } else {
      right = mid;
    }
  }

  if (localDate(zone, new Date(left)) !== date) {
    throw new RangeError('Nevažeći lokalni datum.');
  }

  return left;
}

export function nextDate(date: string): string {
  const value = new Date(`${date}T00:00:00Z`);

  value.setUTCDate(value.getUTCDate() + 1);

  return value.toISOString().slice(0, 10);
}
