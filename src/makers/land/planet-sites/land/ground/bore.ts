import { add, clamp, cross, dot, len, scale, sub, unit, type Vector3 } from '../../../../../core/math/vec';
import type { Passage } from '../../../terrain/landforms/water/channels/passage';

export function passageFrame(p: Passage) {
  const mid = scale(add(p.a, p.b), 0.5);
  const up = unit(mid), along = unit(sub(p.b, p.a)), across = cross(up, along);
  const halfM = len(sub(p.a, mid));
  const vector = (x: number, y: number, z: number) => add(add(scale(along, x), across, y), up, z);
  const offset = (x: number, y: number, z: number) => add(mid, vector(x, y, z));
  return { mid, up, along, across, halfM, vector, offset };
}

export function passageRange(p: Passage, cellM: number) {
  const { mid, up, along, across, halfM } = passageFrame(p);
  const innerM = len(mid) - p.radiusM;
  return (d: Vector3) => {
    const front = dot(up, d);
    if (front <= 0 || cellM > p.radiusM / 2) return;
    const rangeM = innerM / front;
    const x = rangeM * dot(d, along), y = rangeM * dot(d, across);
    const endM = x - clamp(x, -halfM, halfM);
    const distance2 = endM * endM + y * y;
    const widthM = p.radiusM + cellM;
    if (distance2 > widthM * widthM) return;
    return rangeM;
  };
}

export function passageFloor(p: Passage, radiusM: number, cellM: number) {
  const range = passageRange(p, cellM);
  return (d: Vector3, heightM: number) => {
    const floorM = range(d);
    return floorM === undefined ? heightM : Math.min(heightM, floorM - radiusM);
  };
}
