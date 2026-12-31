import { failed, succeeded, type Result } from '../../../../core/result';
import { TARGET_MAX_TILE_PAIRS, TURB_3D_RES } from './limits';

interface Plan {
  tier: number;
  descriptor: { requiredFeatures: GPUFeatureName[]; requiredLimits: { maxStorageBufferBindingSize: number; maxBufferSize: number } };
}
// source: OURS, room for the sky of a world beside its galaxy where a chip gives it; a chip that has just run out is asked for the least
const MOST_BUFFER_BYTES = 512 << 20, LEAST_BUFFER_BYTES = 4 * TARGET_MAX_TILE_PAIRS;
export interface InsufficientLimit { kind: 'limit'; name: string; required: number; available: number }

export function devicePlan(adapter: GPUAdapter, pressure: number): Result<Plan, InsufficientLimit> {
  const l = adapter.limits;
  const minimum = {
    maxStorageBuffersPerShaderStage: 8, maxComputeWorkgroupStorageSize: 16384,
    maxComputeInvocationsPerWorkgroup: 256, maxComputeWorkgroupSizeX: 256,
    maxComputeWorkgroupSizeY: 16, maxTextureDimension3D: TURB_3D_RES,
    maxTextureDimension2D: 1024, maxBufferSize: 32 << 20,
    maxStorageBufferBindingSize: 32 << 20, maxComputeWorkgroupsPerDimension: 8192,
  };
  for (const [name, required] of Object.entries(minimum)) {
    const available = l[name as keyof typeof minimum];
    if (available < required) return failed({ kind: 'limit', name, required, available });
  }
  const tier = pressure, room = tier ? LEAST_BUFFER_BYTES : MOST_BUFFER_BYTES;
  const storage = Math.min(l.maxBufferSize, l.maxStorageBufferBindingSize, room);
  const optional: GPUFeatureName[] = tier ? ['timestamp-query'] : ['timestamp-query', 'float32-blendable'];
  return succeeded({
    tier,
    descriptor: {
      requiredFeatures: optional.filter(f => adapter.features.has(f)),
      requiredLimits: { maxStorageBufferBindingSize: storage, maxBufferSize: Math.min(l.maxBufferSize, Math.max(room, 256 << 20)) },
    },
  });
}
