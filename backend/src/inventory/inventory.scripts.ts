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

export const READ_FREE_NIGHTS_SCRIPT = `
  if redis.call('EXISTS', KEYS[1], KEYS[2]) > 0 then
    return redis.error_reply('Inventory unavailable')
  end

  local result = {}

  for i = 3, #KEYS do
    local keyType = redis.call('TYPE', KEYS[i]).ok

    if keyType == 'none' then
      table.insert(result, 1)

    elseif keyType == 'string' then
      local value = redis.call('GET', KEYS[i])

      if not value or not string.match(value, '^[HRB]:.+$') then
        return redis.error_reply('Invalid night value')
      end

      table.insert(result, 0)

    else
      return redis.error_reply('Invalid night key type')
    end
  end

  return result
`;

export const READ_NIGHT_MARKERS_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then
    return redis.error_reply('Invalid store')
  end

  if redis.call('EXISTS', KEYS[2], KEYS[3]) > 0 then
    return redis.error_reply('Inventory unavailable')
  end

  local result = {}

  for i = 4, #KEYS do
    local keyType = redis.call('TYPE', KEYS[i]).ok

    if keyType == 'none' then
      table.insert(result, '')

    elseif keyType == 'string' then
      local value = redis.call('GET', KEYS[i])

      if not value or not string.match(value, '^[HRB]:.+$') then
        return redis.error_reply('Invalid night marker')
      end

      table.insert(result, value)

    else
      return redis.error_reply('Invalid night key type')
    end
  end

  return result
`;
