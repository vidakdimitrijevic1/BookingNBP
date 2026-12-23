export const FIND_INDEXED_CANDIDATES_SCRIPT = `
  local priceIds = redis.call(
    'ZRANGEBYSCORE', KEYS[1], ARGV[1], ARGV[2]
  )

  local capacityIds = redis.call(
    'ZRANGEBYSCORE', KEYS[2], ARGV[3], '+inf'
  )

  local capacitySet = {}
  local result = {}

  for _, id in ipairs(capacityIds) do
    capacitySet[id] = true
  end

  for _, id in ipairs(priceIds) do
    if capacitySet[id] and
       redis.call('SISMEMBER', KEYS[3], id) == 1 then
      table.insert(result, id)
    end
  end

  return result
`;

export const UPSERT_OFFER_SCRIPT = `
  local oldCityId = redis.call('HGET', KEYS[1], 'cityId')

  if oldCityId and oldCityId ~= ARGV[2] then
    redis.call('SREM', ARGV[9] .. oldCityId, ARGV[1])
  end

  redis.call('HSET', KEYS[1],
    'id', ARGV[1],
    'cityId', ARGV[2],
    'hostId', ARGV[3],
    'name', ARGV[4],
    'priceCents', ARGV[5],
    'capacity', ARGV[6],
    'zone', ARGV[7],
    'version', ARGV[8]
  )

  redis.call('SADD', KEYS[2], ARGV[1])
  redis.call('ZADD', KEYS[3], ARGV[5], ARGV[1])
  redis.call('ZADD', KEYS[4], ARGV[6], ARGV[1])

  return 1
`;
