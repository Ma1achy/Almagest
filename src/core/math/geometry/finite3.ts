import type { Vector3 } from '../vec';

export function finite3(value: unknown): value is Vector3 {
  return Array.isArray(value) && value.length === 3 &&
    Number.isFinite(value[0]) && Number.isFinite(value[1]) && Number.isFinite(value[2]);
}
