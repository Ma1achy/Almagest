export function ownerBytes(owners: Record<string, unknown>) {
  const counted = new Set<object>();
  function bytes(value: unknown): number {
    if (!value || typeof value !== 'object' || counted.has(value)) return 0;
    counted.add(value);
    if (ArrayBuffer.isView(value)) return bytes(value.buffer);
    if (value instanceof ArrayBuffer || typeof SharedArrayBuffer !== 'undefined' && value instanceof SharedArrayBuffer) return value.byteLength;
    let total = 0;
    if (value instanceof Map) {
      for (const [key, item] of value) total += bytes(key) + bytes(item);
    } else if (value instanceof Set || Array.isArray(value)) {
      for (const item of value) total += bytes(item);
    } else {
      for (const key of Object.keys(value)) total += bytes((value as Record<string, unknown>)[key]);
    }
    return total;
  }
  const held: Record<string, number> = {};
  for (const [name, value] of Object.entries(owners)) held[name] = bytes(value);
  return held;
}
