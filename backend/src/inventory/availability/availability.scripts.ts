export const READ_FREE_NIGHTS_SCRIPT = `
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

export const CHECK_ACTIVE_NIGHTS_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then
    return redis.error_reply('Invalid store')
  end

  if redis.call('GET', KEYS[2]) ~= ARGV[2] then
    return redis.error_reply('Invalid gate token')
  end

  if redis.call('EXISTS', KEYS[3]) > 0 then
    return redis.error_reply('Pending write')
  end

  for i = 4, #KEYS do
    local keyType = redis.call('TYPE', KEYS[i]).ok

    if keyType == 'string' then
      local value = redis.call('GET', KEYS[i])

      if not value or not string.match(value, '^[HRB]:.+$') then
        return redis.error_reply('Invalid night marker')
      end

      return 1
    elseif keyType ~= 'none' then
      return redis.error_reply('Invalid night key type')
    end
  end

  return 0
`;
