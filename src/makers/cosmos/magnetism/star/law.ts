// source: cloud/stars-look-3 stars-look/look.py `Look` and solar.h `Bfield`: a dipole inside a source surface, and poles; star-hydrogen.wgsl and star-sun.wgsl hold its twin on the chip
import type { Vector3 } from '../../../../core/physics/light/sunlight';

export interface StarField { m: Vector3; rss: number; poles: readonly { at: Vector3; q: number }[] }

export function starFieldPacked(m: ArrayLike<number>, rss: number, poles: ArrayLike<number>, x: number, y: number, z: number): Vector3 {
  const mx = m[0]!, my = m[1]!, mz = m[2]!, radiusSquared = x * x + y * y + z * z, radius = Math.sqrt(radiusSquared);
  const along = 3 * (x * mx + y * my + z * mz) / (radiusSquared * radiusSquared * radius), sourceTerm = 1 / (radiusSquared * radius) - 1 / rss ** 3;
  let fieldX = x * along - mx * sourceTerm, fieldY = y * along - my * sourceTerm, fieldZ = z * along - mz * sourceTerm;
  for (let i = 0; i < poles.length; i += 4) {
    const awayX = x - poles[i]!, awayY = y - poles[i + 1]!, awayZ = z - poles[i + 2]!, awaySquared = awayX * awayX + awayY * awayY + awayZ * awayZ;
    const weight = poles[i + 3]! / (awaySquared * Math.sqrt(awaySquared));
    fieldX += weight * awayX;
    fieldY += weight * awayY;
    fieldZ += weight * awayZ;
  }
  return [fieldX, fieldY, fieldZ];
}

const packed = new WeakMap<StarField['poles'], Float64Array>();

export function starField(field: StarField, point: Vector3): Vector3 {
  let poles = packed.get(field.poles);
  if (!poles) packed.set(field.poles, poles = Float64Array.from(field.poles.flatMap(pole => [pole.at[0], pole.at[1], pole.at[2], pole.q])));
  return starFieldPacked(field.m, field.rss, poles, point[0], point[1], point[2]);
}
