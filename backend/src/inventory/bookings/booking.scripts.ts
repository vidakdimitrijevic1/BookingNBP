export const CREATE_HOLD_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then
    return {'UNAVAILABLE'}
  end

  if redis.call('EXISTS', KEYS[2], KEYS[3]) > 0 then
    return {'UNAVAILABLE'}
  end

  local request = redis.call('GET', KEYS[7])

  if request then
    local fingerprint, kind, id =
      string.match(request, '^([^|]+)|([^|]+)|([^|]+)$')

    if not fingerprint then
      return {'CORRUPT'}
    end

    if fingerprint ~= ARGV[9] or kind ~= 'HOLD' then
      return {'REQUEST_CONFLICT'}
    end

    return {'REPLAY', id}
  end

  if redis.call('EXISTS', KEYS[4]) == 0 then
    return {'NOT_FOUND'}
  end

  local offer = redis.call('HMGET', KEYS[4],
    'name', 'priceCents', 'capacity', 'zone', 'version'
  )

  for i = 1, 5 do
    if not offer[i] then
      return {'CORRUPT'}
    end
  end

  if offer[5] ~= ARGV[8] or ARGV[10] == 'NO_OFFER' then
    return {'OFFER_CHANGED'}
  end

  local price = tonumber(offer[2])
  local capacity = tonumber(offer[3])
  local guests = tonumber(ARGV[7])

  if not price or not capacity
    or price < 1 or price > 1000000
    or price ~= math.floor(price)
    or capacity < 1 or capacity > 20
    or capacity ~= math.floor(capacity) then
    return {'CORRUPT'}
  end

  if guests > capacity then
    return {'CAPACITY'}
  end

  if ARGV[10] ~= 'READY' or #KEYS < 8 or #KEYS > 37 then
    return {'INVALID_DATES'}
  end

  if offer[4] ~= ARGV[13] then
    return {'OFFER_CHANGED'}
  end

  if redis.call('EXISTS', KEYS[5], KEYS[6]) > 0 then
    return {'CORRUPT'}
  end

  for i = 8, #KEYS do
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

  local time = redis.call('TIME')
  local now = tonumber(time[1]) * 1000
            + math.floor(tonumber(time[2]) / 1000)

  if now < tonumber(ARGV[14]) or now >= tonumber(ARGV[12]) then
    return {'INVALID_DATES'}
  end

  local expiresAt = math.min(now + 300000, tonumber(ARGV[11]))

  if expiresAt <= now then
    return {'INVALID_DATES'}
  end

  local expiry = string.format('%.0f', expiresAt)
  local total = price * (#KEYS - 7)

  redis.call('SET', KEYS[3], cjson.encode({
    operation = 'CREATE_HOLD',
    id = ARGV[4],
    a = ARGV[3],
    from = ARGV[5],
    to = ARGV[6]
  }))

  redis.call('HSET', KEYS[5],
    'guestId', ARGV[2],
    'a', ARGV[3],
    'from', ARGV[5],
    'to', ARGV[6],
    'guests', ARGV[7],
    'unitCents', price,
    'totalCents', total,
    'name', offer[1],
    'zone', offer[4],
    'offerVersion', offer[5],
    'expiresAt', expiry
  )

  redis.call('PEXPIREAT', KEYS[5], expiry)

  for i = 8, #KEYS do
    redis.call('SET', KEYS[i], 'H:' .. ARGV[4],
      'PXAT', expiry)
  end

  redis.call('SET', KEYS[7],
    ARGV[9] .. '|HOLD|' .. ARGV[4],
    'EX', 86400
  )

  redis.call('DEL', KEYS[3])

  return {'CREATED', ARGV[4]}
`;

export const GET_HOLD_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1]
    or redis.call('EXISTS', KEYS[2]) > 0 then
    return {'UNAVAILABLE'}
  end

  if redis.call('EXISTS', KEYS[4]) == 1 then
    if redis.call('HGET', KEYS[4], 'guestId') ~= ARGV[2] then
      return {'FORBIDDEN'}
    end

    return {'BOOKED'}
  end

  if redis.call('EXISTS', KEYS[3]) == 0 then
    return {'EXPIRED'}
  end

  local data = redis.call('HMGET', KEYS[3],
    'guestId', 'a', 'from', 'to', 'guests',
    'unitCents', 'totalCents', 'name',
    'offerVersion', 'expiresAt'
  )

  for i = 1, 10 do
    if not data[i] then
      return {'CORRUPT'}
    end
  end

  if data[1] ~= ARGV[2] then
    return {'FORBIDDEN'}
  end

  local time = redis.call('TIME')
  local now = tonumber(time[1]) * 1000
            + math.floor(tonumber(time[2]) / 1000)

  if not tonumber(data[10]) then
    return {'CORRUPT'}
  end

  if tonumber(data[10]) <= now then
    return {'EXPIRED'}
  end

  return {
    'HELD',
    string.format('%.0f', now),
    data[2], data[3], data[4], data[5],
    data[6], data[7], data[8], data[9], data[10]
  }
`;

export const CONFIRM_HOLD_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then
    return 'UNAVAILABLE'
  end

  if redis.call('EXISTS', KEYS[2], KEYS[3]) > 0 then
    return 'UNAVAILABLE'
  end

  if redis.call('EXISTS', KEYS[5]) == 1 then
    if redis.call('HGET', KEYS[5], 'guestId') ~= ARGV[2] then
      return 'FORBIDDEN'
    end

    return 'EXISTING'
  end

  if redis.call('EXISTS', KEYS[4]) == 0 then
    return 'EXPIRED'
  end

  local hold = redis.call('HMGET', KEYS[4],
    'guestId', 'a', 'from', 'to', 'guests',
    'unitCents', 'totalCents', 'name', 'zone',
    'offerVersion', 'expiresAt'
  )

  for i = 1, 11 do
    if not hold[i] then
      return 'CORRUPT'
    end
  end

  if hold[1] ~= ARGV[2] then
    return 'FORBIDDEN'
  end

  if hold[2] ~= ARGV[4]
    or hold[3] ~= ARGV[5]
    or hold[4] ~= ARGV[6]
    or hold[11] ~= ARGV[7] then
    return 'CHANGED'
  end

  local time = redis.call('TIME')
  local now = tonumber(time[1]) * 1000
            + math.floor(tonumber(time[2]) / 1000)

  local expiresAt = tonumber(hold[11])

  if not expiresAt then
    return 'CORRUPT'
  end

  if now >= expiresAt then
    return 'EXPIRED'
  end

  if #KEYS < 7 or #KEYS > 36 then
    return 'CORRUPT'
  end

  if redis.call('PEXPIRETIME', KEYS[4]) ~= expiresAt then
    return 'CORRUPT'
  end

  local historyType = redis.call('TYPE', KEYS[6]).ok

  if historyType ~= 'none' and historyType ~= 'zset' then
    return 'CORRUPT'
  end

  if redis.call('ZSCORE', KEYS[6], ARGV[3]) then
    return 'CORRUPT'
  end

  for i = 7, #KEYS do
    if redis.call('GET', KEYS[i]) ~= 'H:' .. ARGV[3] then
      return 'CHANGED'
    end

    if redis.call('PEXPIRETIME', KEYS[i]) ~= expiresAt then
      return 'CORRUPT'
    end
  end

  redis.call('SET', KEYS[3], cjson.encode({
    operation = 'CONFIRM_HOLD',
    id = ARGV[3],
    a = hold[2],
    from = hold[3],
    to = hold[4]
  }))

  redis.call('HSET', KEYS[5],
    'id', ARGV[3],
    'guestId', hold[1],
    'a', hold[2],
    'from', hold[3],
    'to', hold[4],
    'guests', hold[5],
    'unitCents', hold[6],
    'totalCents', hold[7],
    'name', hold[8],
    'zone', hold[9],
    'offerVersion', hold[10],
    'status', 'CONFIRMED',
    'createdAt', string.format('%.0f', now),
    'version', '1'
  )

  for i = 7, #KEYS do
    redis.call('SET', KEYS[i], 'R:' .. ARGV[3])
  end

  redis.call('ZADD', KEYS[6], now, ARGV[3])

  redis.call('DEL', KEYS[4])
  redis.call('DEL', KEYS[3])

  return 'CONFIRMED'
`;

export const GET_BOOKING_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1]
    or redis.call('EXISTS', KEYS[2]) > 0 then
    return {'UNAVAILABLE'}
  end

  if redis.call('EXISTS', KEYS[3]) == 0 then
    return {'NOT_FOUND'}
  end

  if redis.call('HGET', KEYS[3], 'guestId') ~= ARGV[2] then
    return {'FORBIDDEN'}
  end

  local time = redis.call('TIME')
  local now = tonumber(time[1]) * 1000
            + math.floor(tonumber(time[2]) / 1000)

  local data = redis.call('HGETALL', KEYS[3])

  local result = {'FOUND', string.format('%.0f', now)}

  for i = 1, #data do
    table.insert(result, data[i])
  end

  return result
`;

export const RELEASE_HOLD_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1]
    or redis.call('EXISTS', KEYS[2], KEYS[3]) > 0 then
    return 'UNAVAILABLE'
  end

  if redis.call('EXISTS', KEYS[5]) == 1 then
    if redis.call('HGET', KEYS[5], 'guestId') ~= ARGV[2] then
      return 'FORBIDDEN'
    end

    return 'CONFIRMED'
  end

  if redis.call('EXISTS', KEYS[4]) == 0 then
    return 'EXPIRED'
  end

  if redis.call('HGET', KEYS[4], 'guestId') ~= ARGV[2] then
    return 'FORBIDDEN'
  end

  if redis.call('HGET', KEYS[4], 'a') ~= ARGV[4]
    or redis.call('HGET', KEYS[4], 'from') ~= ARGV[5]
    or redis.call('HGET', KEYS[4], 'to') ~= ARGV[6]
    or redis.call('HGET', KEYS[4], 'expiresAt') ~= ARGV[7] then
    return 'CHANGED'
  end

  local time = redis.call('TIME')
  local now = tonumber(time[1]) * 1000
            + math.floor(tonumber(time[2]) / 1000)

  if now >= tonumber(ARGV[7]) then
    return 'EXPIRED'
  end

  for i = 6, #KEYS do
    if redis.call('GET', KEYS[i]) ~= 'H:' .. ARGV[3] then
      return 'CHANGED'
    end
  end

  redis.call('SET', KEYS[3], cjson.encode({
    operation = 'RELEASE_HOLD',
    id = ARGV[3],
    a = ARGV[4],
    from = ARGV[5],
    to = ARGV[6]
  }))

  for i = 6, #KEYS do
    redis.call('DEL', KEYS[i])
  end

  redis.call('DEL', KEYS[4])
  redis.call('DEL', KEYS[3])

  return 'RELEASED'
`;

export const CANCEL_BOOKING_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1]
    or redis.call('EXISTS', KEYS[2], KEYS[3]) > 0 then
    return 'UNAVAILABLE'
  end

  if redis.call('EXISTS', KEYS[4]) == 0 then
    return 'NOT_FOUND'
  end

  if redis.call('HGET', KEYS[4], 'guestId') ~= ARGV[2] then
    return 'FORBIDDEN'
  end

  local status = redis.call('HGET', KEYS[4], 'status')

  if status == 'CANCELLED' then
    return 'ALREADY_CANCELLED'
  end

  if status ~= 'CONFIRMED' then
    return 'CORRUPT'
  end

  if redis.call('HGET', KEYS[4], 'version') ~= ARGV[7]
    or redis.call('HGET', KEYS[4], 'a') ~= ARGV[4]
    or redis.call('HGET', KEYS[4], 'from') ~= ARGV[5]
    or redis.call('HGET', KEYS[4], 'to') ~= ARGV[6]
    or redis.call('HGET', KEYS[4], 'zone') ~= ARGV[9] then
    return 'CHANGED'
  end

  local time = redis.call('TIME')
  local now = tonumber(time[1]) * 1000
            + math.floor(tonumber(time[2]) / 1000)

  if now >= tonumber(ARGV[8]) then
    return 'ALREADY_STARTED'
  end

  if not redis.call('ZSCORE', KEYS[5], ARGV[3]) then
    return 'CORRUPT'
  end

  for i = 6, #KEYS do
    if redis.call('GET', KEYS[i]) ~= 'R:' .. ARGV[3] then
      return 'CORRUPT'
    end

    if redis.call('PTTL', KEYS[i]) ~= -1 then
      return 'CORRUPT'
    end
  end

  redis.call('SET', KEYS[3], cjson.encode({
    operation = 'CANCEL_BOOKING',
    id = ARGV[3],
    a = ARGV[4],
    from = ARGV[5],
    to = ARGV[6]
  }))

  for i = 6, #KEYS do
    redis.call('DEL', KEYS[i])
  end

  redis.call('HSET', KEYS[4],
    'status', 'CANCELLED',
    'cancelledAt', string.format('%.0f', now)
  )

  redis.call('HINCRBY', KEYS[4], 'version', 1)
  redis.call('DEL', KEYS[3])

  return 'CANCELLED'
`;

export const LIST_BOOKING_IDS_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1]
    or redis.call('EXISTS', KEYS[2]) > 0 then
    return redis.error_reply('Inventory unavailable')
  end

  return redis.call('ZREVRANGE', KEYS[3], 0, -1)
`;
