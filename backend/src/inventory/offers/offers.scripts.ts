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
