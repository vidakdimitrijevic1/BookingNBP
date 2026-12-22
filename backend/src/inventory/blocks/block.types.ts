import type { UUID, DateRange } from '../../common/contracts';

export interface Block extends DateRange {
  id: UUID;
  a: UUID;
  version: number;
}

export interface StoredBlock extends Block {
  hostId: UUID;
}

export interface CreateBlockInput extends DateRange {
  offerVersion: number;
}

export interface UpdateBlockInput extends DateRange {
  version: number;
}

export interface CalendarDay {
  date: string;
  state: 'FREE' | 'HELD' | 'BOOKED' | 'BLOCKED';
  blockId?: UUID;
}

export interface HostCalendar {
  a: UUID;
  version: number;
  days: CalendarDay[];
}
