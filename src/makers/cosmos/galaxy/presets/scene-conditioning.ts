import { failed, succeeded, type Result } from '../../../../core/result';
import { CONDITIONING } from './conditioning-ranges';
import type { ProceduralGalaxyParams } from '../types';

export interface SceneConditioningV1 {
  version: 1;
  intrinsic: Partial<Pick<ProceduralGalaxyParams,
    'bulge' | 'bar' | 'arms' | 'pitchDeg' | 'thick' | 'dust' | 'intrinsicLum1e6LsunR'
  >>;
}

const bounds = CONDITIONING satisfies Record<keyof SceneConditioningV1['intrinsic'], readonly [number, number]>;

function isJsonRecord(input: unknown): input is Record<string, unknown> {
  if (!input || typeof input !== 'object') return false;
  const prototype = Object.getPrototypeOf(input);
  return (prototype === Object.prototype || prototype === null) && Reflect.ownKeys(input).every(key => {
    const property = Object.getOwnPropertyDescriptor(input, key);
    return typeof key === 'string' && property?.enumerable === true && Object.hasOwn(property, 'value');
  });
}

type ConditionFault =
  | { kind: 'object' | 'version' | 'intrinsic'; message: string }
  | { kind: 'control'; key: string; message: string }
  | { kind: 'value'; key: string; value: unknown; lo: number; hi: number; message: string };
export function parseSceneConditioning(input: unknown): Result<SceneConditioningV1['intrinsic'], ConditionFault> {
  if (!isJsonRecord(input)) {
    return failed({ kind: 'object', message: 'Scene conditioning must be a JSON object' });
  }
  if (
    !Object.hasOwn(input, 'version') || input.version !== 1
    || Object.keys(input).some(key => key !== 'version' && key !== 'intrinsic')
  ) {
    return failed({ kind: 'version', message: 'Expected scene conditioning format version 1' });
  }
  if (!Object.hasOwn(input, 'intrinsic') || !isJsonRecord(input.intrinsic)) {
    return failed({ kind: 'intrinsic', message: 'Scene conditioning requires an intrinsic controls object' });
  }

  const patch: SceneConditioningV1['intrinsic'] = {};
  for (const [key, value] of Object.entries(input.intrinsic)) {
    if (!Object.hasOwn(bounds, key)) {
      return failed({ kind: 'control', key, message: `Unsupported intrinsic control: ${key}` });
    }
    const field = key as keyof typeof bounds;
    const [lo, hi] = bounds[field];
    if (
      typeof value !== 'number' || !Number.isFinite(value) || value < lo || value > hi
      || (field === 'arms' && !Number.isInteger(value))
    ) {
      return failed({ kind: 'value', key, value, lo, hi, message: `Invalid scene conditioning value for ${key}` });
    }
    patch[field] = value;
  }
  return succeeded(patch);
}
