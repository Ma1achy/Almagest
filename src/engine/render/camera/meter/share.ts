import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Sphere } from '../../../simulate/worlds/scene';

export const shines = ({ albedo, temperatureK }: Sphere) => albedo === undefined && temperatureK > 0;

export interface WorldInView { readonly eyeKm: Vector3; readonly radiusKm: number }
const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function filled({ eyeKm, radiusKm }: WorldInView, half: number, high: number): { inView: number; low: number } {
  const far = Math.hypot(...eyeKm), limb = Math.asin(Math.min(1, radiusKm / far)), apart = Math.acos(Math.min(1, Math.max(-1, -eyeKm[2] / far)));
  const inView = Math.min(2 * limb, limb + half - apart) / high;
  return { inView, low: ease(.3, .05, far / radiusKm - 1) * ease(0, .04, inView) };
}
export const worldShare = (worlds: readonly WorldInView[], half: number, high: number): number => Math.max(0, ...worlds.map(world => {
  const { inView, low } = filled(world, half, high);
  return Math.max(low, ease(.04, .16, inView));
}));
export const groundShare = (worlds: readonly WorldInView[], half: number, high: number): number => Math.max(0, ...worlds.map(world => filled(world, half, high).low));
