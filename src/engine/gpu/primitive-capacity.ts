import { TILE_PROJECTED_PRIM_FLOATS } from '../../generated/abi';

/** Check before retiring the old buffers. The projected record is the largest per-slot binding. */
export function checkPrimitiveCapacity(
  slots: number,
  limits: Pick<
    GPUSupportedLimits,
    'maxStorageBufferBindingSize' | 'maxBufferSize' | 'maxComputeWorkgroupsPerDimension'
  >,
): void {
  const bytes = slots * TILE_PROJECTED_PRIM_FLOATS * Float32Array.BYTES_PER_ELEMENT;
  const maxBytes = Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize);
  if (!Number.isSafeInteger(slots) || slots < 1 || slots > 0xffffffff || bytes > maxBytes) {
    throw new RangeError(`Cannot bind ${slots} splat slots (${bytes} bytes, limit ${maxBytes})`);
  }
  if (Math.ceil(slots / 64) > limits.maxComputeWorkgroupsPerDimension) {
    throw new RangeError(`Splat dispatch exceeds device workgroup limit for ${slots} slots`);
  }
}
