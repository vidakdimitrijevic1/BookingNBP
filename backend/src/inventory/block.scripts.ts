export const CREATE_BLOCK_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then
    return {'UNAVAILABLE'}
  end

  if redis.call('EXISTS', KEYS[2], KEYS[3]) > 0 then
    return {'UNAVAILABLE'}
  end

  local request = redis.call('GET', KEYS[6])

  if request then
    local fingerprint, kind, id =
      string.match(request, '^([^|]+)|([^|]+)|([^|]+)$')

    if not fingerprint then
      return {'CORRUPT'}
    end

    if fingerprint ~= ARGV[8] or kind ~= 'BLOCK' then
      return {'REQUEST_CONFLICT'}
    end

    return {'REPLAY', id}
  end

  local offerType = redis.call('TYPE', KEYS[4]).ok

  if offerType == 'none' then
    return {'NOT_FOUND'}
  end

  if offerType ~= 'hash' then
    return {'CORRUPT'}
  end

  local hostId = redis.call('HGET', KEYS[4], 'hostId')
  local version = redis.call('HGET', KEYS[4], 'version')

  if not hostId or not version then
    return {'CORRUPT'}
  end

  if hostId ~= ARGV[2] then
    return {'FORBIDDEN'}
  end

  if version ~= ARGV[7] or ARGV[9] == 'NO_OFFER' then
    return {'OFFER_CHANGED'}
  end

  if ARGV[9] ~= 'READY' or #KEYS < 7 then
    return {'INVALID_DATES'}
  end

  if redis.call('EXISTS', KEYS[5]) == 1 then
    return {'CORRUPT'}
  end

  for i = 7, #KEYS do
    local keyType = redis.call('TYPE', KEYS[i]).ok

    if keyType == 'string' then
      local value = redis.call('GET', KEYS[i])

      if not value or not string.match(value, '^[HRB]:.+$') then
        return {'CORRUPT'}
      end

      return {'BUSY'}
    elseif keyType ~= 'none' then
      return {'CORRUPT'}
    end
  end

  redis.call('SET', KEYS[3], cjson.encode({
    operation = 'CREATE_BLOCK',
    id = ARGV[4],
    a = ARGV[3],
    from = ARGV[5],
    to = ARGV[6]
  }))

  redis.call('HSET', KEYS[5],
    'id', ARGV[4],
    'a', ARGV[3],
    'hostId', ARGV[2],
    'from', ARGV[5],
    'to', ARGV[6],
    'version', '1'
  )

  for i = 7, #KEYS do
    redis.call('SET', KEYS[i], 'B:' .. ARGV[4])
  end

  redis.call('SET', KEYS[6],
    ARGV[8] .. '|BLOCK|' .. ARGV[4],
    'EX', 86400
  )

  redis.call('DEL', KEYS[3])

  return {'CREATED'}
`;

export const UPDATE_BLOCK_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then
    return 'UNAVAILABLE'
  end

  if redis.call('EXISTS', KEYS[2], KEYS[3]) > 0 then
    return 'UNAVAILABLE'
  end

  if redis.call('EXISTS', KEYS[4]) == 0 then
    return 'NOT_FOUND'
  end

  if redis.call('HGET', KEYS[4], 'hostId') ~= ARGV[2] then
    return 'FORBIDDEN'
  end

  if redis.call('HGET', KEYS[4], 'version') ~= ARGV[7]
    or redis.call('HGET', KEYS[4], 'a') ~= ARGV[4]
    or redis.call('HGET', KEYS[4], 'from') ~= ARGV[5]
    or redis.call('HGET', KEYS[4], 'to') ~= ARGV[6] then
    return 'CHANGED'
  end

  if redis.call('HGET', KEYS[5], 'hostId') ~= ARGV[2]
    or redis.call('HGET', KEYS[5], 'version') ~= ARGV[11] then
    return 'CHANGED'
  end

  local oldCount = tonumber(ARGV[10])
  local oldKeys = {}
  local newKeys = {}

  local marker = 'B:' .. ARGV[3]

  for i = 6, 5 + oldCount do
    if redis.call('GET', KEYS[i]) ~= marker then
      return 'CORRUPT'
    end

    oldKeys[KEYS[i]] = true
  end

  for i = 6 + oldCount, #KEYS do
    local key = KEYS[i]
    local value = redis.call('GET', key)

    if oldKeys[key] then
      if value ~= marker then
        return 'CORRUPT'
      end
    elseif value then
      return 'BUSY'
    end

    newKeys[key] = true
  end

  redis.call('SET', KEYS[3], cjson.encode({
    operation = 'UPDATE_BLOCK',
    id = ARGV[3],
    a = ARGV[4],
    oldFrom = ARGV[5],
    oldTo = ARGV[6],
    newFrom = ARGV[8],
    newTo = ARGV[9]
  }))

  for key, _ in pairs(newKeys) do
    if not oldKeys[key] then
      redis.call('SET', key, marker)
    end
  end

  for key, _ in pairs(oldKeys) do
    if not newKeys[key] then
      redis.call('DEL', key)
    end
  end

  redis.call('HSET', KEYS[4],
    'from', ARGV[8],
    'to', ARGV[9]
  )

  redis.call('HINCRBY', KEYS[4], 'version', 1)
  redis.call('DEL', KEYS[3])

  return 'UPDATED'
`;

export const REMOVE_BLOCK_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then
    return 'UNAVAILABLE'
  end

  if redis.call('EXISTS', KEYS[2], KEYS[3]) > 0 then
    return 'UNAVAILABLE'
  end

  if redis.call('EXISTS', KEYS[4]) == 0 then
    return 'NOT_FOUND'
  end

  if redis.call('HGET', KEYS[4], 'hostId') ~= ARGV[2] then
    return 'FORBIDDEN'
  end

  if redis.call('HGET', KEYS[4], 'version') ~= ARGV[7]
    or redis.call('HGET', KEYS[4], 'a') ~= ARGV[4]
    or redis.call('HGET', KEYS[4], 'from') ~= ARGV[5]
    or redis.call('HGET', KEYS[4], 'to') ~= ARGV[6] then
    return 'CHANGED'
  end

  local marker = 'B:' .. ARGV[3]

  for i = 5, #KEYS do
    if redis.call('GET', KEYS[i]) ~= marker then
      return 'CORRUPT'
    end
  end

  redis.call('SET', KEYS[3], cjson.encode({
    operation = 'REMOVE_BLOCK',
    id = ARGV[3],
    a = ARGV[4],
    from = ARGV[5],
    to = ARGV[6]
  }))

  for i = 5, #KEYS do
    redis.call('DEL', KEYS[i])
  end

  redis.call('DEL', KEYS[4])
  redis.call('DEL', KEYS[3])

  return 'REMOVED'
`;
