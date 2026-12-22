import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';

export function requireIdempotencyKey(value?: string): string {
  if (!value || !isUUID(value)) {
    throw new BadRequestException('Nevažeće Idempotency-Key zaglavlje.');
  }

  return value;
}

export function requireVersion(value?: string): number {
  const match = value?.match(/^(?:"([1-9]\d*)"|([1-9]\d*))$/);

  const version = Number(match?.[1] ?? match?.[2]);

  if (!Number.isSafeInteger(version) || version < 1) {
    throw new BadRequestException('Nevažeće If-Match zaglavlje.');
  }

  return version;
}
