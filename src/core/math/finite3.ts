import type { Vec3 } from '../camera/frames';

export function finite3(value: unknown): value is Vec3 {
  return Array.isArray(value) && value.length === 3 &&
    Number.isFinite(value[0]) && Number.isFinite(value[1]) && Number.isFinite(value[2]);
}
