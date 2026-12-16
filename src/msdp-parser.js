'use strict';

// MSDP scalars are UTF-8 strings on the wire, even when they encode a number.
// Preserve strings, empty array slots and native nested structures.
function parseMsdp(payload) {
  if (!Buffer.isBuffer(payload) || !payload.length || payload.length > 65536) return null;
  const VAR = 1, VAL = 2, TABLE_OPEN = 3, TABLE_CLOSE = 4, ARRAY_OPEN = 5, ARRAY_CLOSE = 6;
  let i = 0, nodes = 0;
  function consume(code) {
    if (payload[i++] !== code) throw new Error('Malformed MSDP');
  }
  function text() {
    const start = i;
    while (i < payload.length && (payload[i] < 1 || payload[i] > 6)) i++;
    return payload.toString('utf8', start, i);
  }
  function value(depth) {
    if (++nodes > 4096 || depth > 8) throw new Error('MSDP nesting or node limit');
    if (payload[i] === TABLE_OPEN) {
      i++;
      const result = Object.create(null);
      while (i < payload.length && payload[i] !== TABLE_CLOSE) {
        const [key, child] = pair(depth + 1);
        result[key] = child;
      }
      consume(TABLE_CLOSE);
      return result;
    }
    if (payload[i] === ARRAY_OPEN) {
      i++;
      const result = [];
      while (i < payload.length && payload[i] !== ARRAY_CLOSE) {
        consume(VAL);
        result.push(value(depth + 1));
      }
      consume(ARRAY_CLOSE);
      return result;
    }
    return text();
  }
  function pair(depth) {
    consume(VAR);
    const key = text();
    if (!key || key.length > 128 || /[\x00-\x1f\x7f]/u.test(key) ||
        ['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('Invalid MSDP key');
    consume(VAL);
    return [key, value(depth)];
  }
  try {
    const fields = [];
    while (i < payload.length) fields.push(pair(0));
    return fields;
  } catch {
    return null;
  }
}
module.exports = { parseMsdp };
