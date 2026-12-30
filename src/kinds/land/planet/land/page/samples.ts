import { soilRows } from '../../../../../engine/render/matter/surface/soil';
import { CELLS, STORE } from '../../../../../core/math/geometry/cube';
import { whole } from '../../../../../core/math/det';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { GroundSamples } from '../../../../../engine/render/matter/gives';
import { listOf, type Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { PAINTED } from '../../../../../makers/land/planet-sites/land/paint';
import type { TileAt } from '../../../../../universe/address/place-key';
import type { Patch } from '../ground/patch';
import { SIDE } from '../ground/under';
import { shareOf, type Page } from './index';

export function groundSamples(land: Land, radiusM: number, tile: TileAt, page: Page | Patch, pointsM: Vec3[]): GroundSamples {
  const fields = new Float32Array(4 * pointsM.length);
  if ('heightM' in page) {
    const samples = { tile, radiusM, pointsM, names: page.names, shares: page.shares, missing: page.missing };
    for (let n = 0; n < pointsM.length; n++) {
      fields[4 * n] = page.damp?.[n] ?? 0;
      if (land.planet && page.warmthK) fields[4 * n + 1] = page.warmthK[n]!;
      fields[4 * n + 2] = page.pebbles?.[n] ?? 0;
      fields[4 * n + 3] = page.waters[n]!;
    }
    return { ...samples, rows: soilRows(samples, fields) };
  }
  const names = !page.names?.length || page.names[0] === PAINTED ? [] : listOf(land);
  const shares = new Float32Array(pointsM.length * names.length);
  if (names.length) for (let n = 0; n < pointsM.length; n++) {
    const x = n % (SIDE + 1), y = Math.floor(n / (SIDE + 1));
    const k = (1 + y * CELLS / SIDE) * STORE + 1 + x * CELLS / SIDE;
    fields[4 * n] = page.state[4 * k + 1]! / 255;
    fields[4 * n + 2] = whole(page.cover[4 * k + 3]! / 255, 2);
    fields[4 * n + 3] = page.state[4 * k + 2]! / 255;
    let rest = 1;
    page.names.forEach((index, c) => {
      const weight = shareOf(page, k, c);
      shares[n * names.length + index] = weight;
      rest -= weight;
    });
    if (rest > 0) page.rest.forEach((weight, index) => { shares[n * names.length + index]! += rest * weight; });
  }
  const samples = { tile, radiusM, pointsM, names, shares };
  return { ...samples, rows: soilRows(samples, fields) };
}
