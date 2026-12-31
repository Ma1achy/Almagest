import { failed, succeeded, type Result } from '../../../../core/result';
import { TURB_3D_RES } from './limits';

interface Plan {
  tier: number;
  descriptor: { requiredFeatures: GPUFeatureName[]; requiredLimits: { maxStorageBufferBindingSize: number; maxBufferSize: number } };
}
export interface InsufficientLimit { kind: 'limit'; name: string; required: number; available: number }

// source: OURS, a sea with its air and the galaxy behind it holds 176 MB of volumes in one store
const MOST_BYTES = 256 << 20;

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
  const storage = Math.min(l.maxBufferSize, l.maxStorageBufferBindingSize, MOST_BYTES);
  const tier = pressure;
  const optional: GPUFeatureName[] = tier ? ['timestamp-query'] : ['timestamp-query', 'float32-blendable'];
  return succeeded({
    tier,
    descriptor: {
      requiredFeatures: optional.filter(f => adapter.features.has(f)),
      requiredLimits: { maxStorageBufferBindingSize: storage, maxBufferSize: Math.min(l.maxBufferSize, MOST_BYTES) },
    },
  });
}
