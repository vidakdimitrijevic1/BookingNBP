export const READ_CATALOG_EPOCH_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then
    return redis.error_reply('Invalid store')
  end

  if redis.call('EXISTS', KEYS[2], KEYS[3]) > 0 then
    return redis.error_reply('Catalog unavailable')
  end

  local epoch = redis.call('GET', KEYS[4])

  if not epoch then
    return redis.error_reply('Missing catalog epoch')
  end

  if epoch ~= '0' and not string.match(epoch, '^[1-9]%d*$') then
    return redis.error_reply('Invalid catalog epoch')
  end

  return epoch
`;

export const ACQUIRE_CATALOG_GATE_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then
    return redis.error_reply('Invalid store')
  end

  if redis.call('EXISTS', KEYS[2], KEYS[3]) > 0 then
    return redis.error_reply('Catalog unavailable')
  end

  local epoch = redis.call('GET', KEYS[4])

  if not epoch then
    return redis.error_reply('Missing catalog epoch')
  end

  if epoch ~= '0' and not string.match(epoch, '^[1-9]%d*$') then
    return redis.error_reply('Invalid catalog epoch')
  end

  redis.call('SET', KEYS[2], ARGV[2])

  return 1
`;

export const ABORT_CATALOG_GATE_SCRIPT = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then
    return redis.error_reply('Invalid store')
  end

  if redis.call('EXISTS', KEYS[3]) > 0 then
    return redis.error_reply('Pending write')
  end

  if redis.call('GET', KEYS[2]) ~= ARGV[2] then
    return redis.error_reply('Invalid gate token')
  end

  redis.call('DEL', KEYS[2])

  return 1
`;

export const PUBLISH_CATALOG_CHANGE_SCRIPT = `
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

  redis.call('INCR', KEYS[4])

  local newEpoch = redis.call('GET', KEYS[4])

  redis.call('DEL', KEYS[2])

  return newEpoch
`;
