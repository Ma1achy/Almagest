import { MAX_BRIGHT_SPIKES, TILE_PRIM_INDEX_BITS, TILE_PROJECTED_PRIM_FLOATS } from '../../generated/abi';

/** Each bank has a separate set of atomic winner keys, followed by one shared payload array. */
export function brightSpikeBytes(slots: number): number {
  const banks = Math.max(1, Math.ceil(slots / 2 ** TILE_PRIM_INDEX_BITS));
  return (banks * MAX_BRIGHT_SPIKES + slots * 4) * Uint32Array.BYTES_PER_ELEMENT;
}

/** Check before retiring the old buffers. The projected record is the largest per-slot binding. */
export function checkPrimitiveCapacity(
  slots: number,
  limits: Pick<
    GPUSupportedLimits,
    'maxStorageBufferBindingSize' | 'maxBufferSize' | 'maxComputeWorkgroupsPerDimension'
  >,
): void {
  const bytes = Math.max(slots * TILE_PROJECTED_PRIM_FLOATS * 4, brightSpikeBytes(slots));
  const maxBytes = Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize);
  if (!Number.isSafeInteger(slots) || slots < 1 || slots > 0xffffffff || bytes > maxBytes) {
    throw new RangeError(`Cannot bind ${slots} splat slots (${bytes} bytes, limit ${maxBytes})`);
  }
  if (Math.ceil(slots / 64) > limits.maxComputeWorkgroupsPerDimension) {
    throw new RangeError(`Splat dispatch exceeds device workgroup limit for ${slots} slots`);
  }
}
