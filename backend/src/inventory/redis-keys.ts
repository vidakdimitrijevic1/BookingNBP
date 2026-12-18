export const RedisKeys = {
  item: (id: string) => `idx:item:${id}`,
  city: (cityId: string) => `idx:city:${cityId}`,

  price: 'idx:price',
  capacity: 'idx:capacity',

  night: (id: string, date: string) => `night:${id}:${date}`,

  hold: (id: string) => `hold:${id}`,
  booking: (id: string) => `booking:${id}`,
  guestBookings: (guestId: string) => `guest:${guestId}:bookings`,
  block: (id: string) => `block:${id}`,

  request: (userId: string, key: string) => `request:${userId}:${key}`,

  catalogGate: 'catalog:gate',
  catalogEpoch: 'catalog:epoch',
  writePending: 'write:pending',
  storeId: 'store:id',
} as const;
