import { add, clamp, cross, dot, len, scale, sub, unit, type Vector3 } from '../../../../../core/math/vec';
import type { Passage } from '../../../terrain/landforms/water/channels/passage';

export function passageFrame(p: Passage) {
  const mid = scale(add(p.a, p.b), 0.5);
  const along = unit(sub(p.b, p.a));
  const alongM = dot(mid, along);
  const up = unit(add(mid, along, -alongM)), across = cross(up, along);
  const halfM = len(sub(p.a, mid));
  const vector = (x: number, y: number, z: number) => add(add(scale(along, x), across, y), up, z);
  const offset = (x: number, y: number, z: number) => add(mid, vector(x, y, z));
  return { mid, up, along, across, halfM, alongM, vector, offset };
}

export function passageRange(p: Passage, cellM: number, widthM = p.radiusM + cellM, riseM = 0) {
  const { mid, up, along, across, halfM, alongM } = passageFrame(p);
  const innerM = dot(mid, up) - p.radiusM + riseM;
  return (d: Vector3) => {
    const front = dot(up, d);
    if (front <= 0 || cellM > p.radiusM / 2) return;
    const rangeM = innerM / front;
    const x = rangeM * dot(d, along) - alongM, y = rangeM * dot(d, across);
    const endM = x - clamp(x, -halfM, halfM);
    const distance2 = endM * endM + y * y;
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
