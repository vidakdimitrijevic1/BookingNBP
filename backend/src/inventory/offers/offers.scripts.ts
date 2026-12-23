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
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then
    return redis.error_reply('Invalid store')
  end

  if redis.call('GET', KEYS[2]) ~= ARGV[2] then
    return redis.error_reply('Invalid gate token')
  end

  if redis.call('EXISTS', KEYS[3]) > 0 then
    return redis.error_reply('Pending write')
  end

  local epoch = redis.call('GET', KEYS[4])

  if not epoch then
    return redis.error_reply('Missing catalog epoch')
  end

  if epoch ~= '0' and not string.match(epoch, '^[1-9]%d*$') then
    return redis.error_reply('Invalid catalog epoch')
  end

  local function validType(key, expected)
    local keyType = redis.call('TYPE', key).ok
    return keyType == 'none' or keyType == expected
  end

  if not validType(KEYS[5], 'hash')
    or not validType(KEYS[6], 'set')
    or not validType(KEYS[7], 'set')
    or not validType(KEYS[8], 'zset')
    or not validType(KEYS[9], 'zset') then
    return redis.error_reply('Invalid index type')
  end

  local oldCityId = redis.call('HGET', KEYS[5], 'cityId')

  if (oldCityId or '') ~= ARGV[11] then
    return redis.error_reply('Offer city changed')
  end

  local oldVersion = redis.call('HGET', KEYS[5], 'version')
  local newVersion = tonumber(ARGV[10])

  if oldVersion then
    if newVersion ~= tonumber(oldVersion) + 1 then
      return redis.error_reply('Invalid offer version')
    end
  elseif newVersion ~= 1 then
    return redis.error_reply('Invalid initial offer version')
  end

  if oldCityId and oldCityId ~= ARGV[4] then
    redis.call('SREM', KEYS[6], ARGV[3])
  end

  redis.call('HSET', KEYS[5],
    'id', ARGV[3],
    'cityId', ARGV[4],
    'hostId', ARGV[5],
    'name', ARGV[6],
    'priceCents', ARGV[7],
    'capacity', ARGV[8],
    'zone', ARGV[9],
    'version', ARGV[10]
  )

  redis.call('SADD', KEYS[7], ARGV[3])
  redis.call('ZADD', KEYS[8], ARGV[7], ARGV[3])
  redis.call('ZADD', KEYS[9], ARGV[8], ARGV[3])

  redis.call('INCR', KEYS[4])
  redis.call('DEL', KEYS[2])

  return 1
`;

export const REMOVE_OFFER_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then
    return redis.error_reply('Invalid store')
  end

  if redis.call('GET', KEYS[2]) ~= ARGV[2] then
    return redis.error_reply('Invalid gate token')
  end

  if redis.call('EXISTS', KEYS[3]) > 0 then
    return redis.error_reply('Pending write')
  end

  local epoch = redis.call('GET', KEYS[4])

  if not epoch then
    return redis.error_reply('Missing catalog epoch')
  end

  if epoch ~= '0' and not string.match(epoch, '^[1-9]%d*$') then
    return redis.error_reply('Invalid catalog epoch')
  end

  local function validType(key, expected)
    local keyType = redis.call('TYPE', key).ok
    return keyType == 'none' or keyType == expected
  end

  if not validType(KEYS[5], 'hash')
    or not validType(KEYS[6], 'set')
    or not validType(KEYS[7], 'zset')
    or not validType(KEYS[8], 'zset') then
    return redis.error_reply('Invalid index type')
  end

  if redis.call('HGET', KEYS[5], 'id') ~= ARGV[3]
    or redis.call('HGET', KEYS[5], 'cityId') ~= ARGV[4]
    or redis.call('HGET', KEYS[5], 'version') ~= ARGV[5] then
    return redis.error_reply('Offer changed or missing')
  end

  redis.call('SREM', KEYS[6], ARGV[3])
  redis.call('ZREM', KEYS[7], ARGV[3])
  redis.call('ZREM', KEYS[8], ARGV[3])
  redis.call('DEL', KEYS[5])

  redis.call('INCR', KEYS[4])
  redis.call('DEL', KEYS[2])

  return 1
`;
