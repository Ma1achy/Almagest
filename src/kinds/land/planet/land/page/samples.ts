import { soilNames } from '../../../../../makers/land/planet-sites/made/soils';
import { len, unit } from '../../../../../core/math/vec';
import { datumRadiusM } from '../../../../../makers/land/planet-sites/land/ground/datum';
import { soilRows } from '../../../../../engine/render/matter/surface/soil';
import { pageRelief } from '../../../../../engine/render/ground/relief';
import { CELLS, STORE, texelM } from '../../../../../core/math/geometry/cube';
import { whole } from '../../../../../core/math/det';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { GroundSamples } from '../../../../../engine/render/matter/gives';
import { listOf, type Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { PAINTED } from '../../../../../makers/land/planet-sites/land/paint';
import type { TileAt } from '../../../../../universe/address/place-key';
import type { Patch } from '../ground/patch';
import { SIDE } from '../ground/under';
import { shareOf, type Page } from './index';

// source: kinds/land/planet/land/page/land.wgsl (painted_soil)
function paintedSoilIndex(way: number, count: number): number {
  let soil = 3;
  if (way === 2) soil = 7;
  else if (way === 6 || way === 7 || way === 10) soil = 6;
  else if (way === 11) soil = 4;
  else if (way === 12) soil = 0;
  return soil < count ? soil : Math.min(3, count - 1);
}

export function groundSamples(land: Land, radiusM: number, tile: TileAt, page: Page | Patch, pointsM: Vec3[]): GroundSamples {
  function packed(samples: GroundSamples) {
    const { minerals, datum } = land;
    if (minerals && !samples.missing) {
      const { bed, frost } = minerals;
      const names = frost ? [bed, frost.mineral] : [bed];
      const shares = new Float32Array(pointsM.length * names.length);
      for (const [i, point] of pointsM.entries()) {
        const top = frost && len(point) - (datum ? datumRadiusM(datum, unit(point)) : radiusM) >= frost.aboveM;
        shares[i * names.length + (top ? 1 : 0)] = 1;
      }
      samples = { ...samples, names, shares };
    }
    return { ...samples, rows: soilRows(samples, fields, 'stones' in page ? page.stones : undefined) };
  }
  const fields = new Float32Array(4 * pointsM.length);
  if ('heightM' in page) {
    const samples = { ...land.datum && { datum: land.datum }, tile, radiusM, pointsM, names: page.names, shares: page.shares, missing: page.missing };
    for (let n = 0; n < pointsM.length; n++) {
      fields[4 * n] = page.damp?.[n] ?? 0;
      if (land.planet && page.warmthK) fields[4 * n + 1] = page.warmthK[n]!;
      fields[4 * n + 2] = page.pebbles?.[n] ?? 0;
      fields[4 * n + 3] = page.waters[n]!;
    }
    return packed(samples);
  }
  const isPainted = page.names?.[0] === PAINTED;
  const names = page.soils ? page.soilNames ?? soilNames : !page.names?.length ? [] : listOf(land);
  const shares = new Float32Array(pointsM.length * names.length);
  if (names.length || land.minerals) for (let n = 0; n < pointsM.length; n++) {
    const x = n % (SIDE + 1), y = Math.floor(n / (SIDE + 1));
    const k = (1 + y * CELLS / SIDE) * STORE + 1 + x * CELLS / SIDE;
    fields[4 * n] = land.made && !isPainted ? 0 : page.state[4 * k + 1]! / 255;
    for (let c = page.stones ? 0 : 3; c < 4; c++) fields[4 * n + 2]! += whole(page.cover[4 * k + c]! / 255, 2);
    fields[4 * n + 3] = page.state[4 * k + 2]! / 255;
    if (land.minerals) continue;
    if (page.soils) {
      const at = ((y * CELLS / SIDE + 2) * (STORE + 2) + x * CELLS / SIDE + 2) * names.length;
      for (let i = 0; i < names.length; i++) shares[n * names.length + i] = page.soils[at + i]! / 255;
      continue;
    }
    if (isPainted) {
      const index = paintedSoilIndex(page.share[4 * k + 3]! >> 4, names.length);
      shares[n * names.length + index] = 1;
      continue;
    }
    let rest = 1;
    page.names.forEach((index, c) => {
      const weight = shareOf(page, k, c);
      shares[n * names.length + index] = weight;
      rest -= weight;
    });
    if (rest > 0) page.rest.forEach((weight, index) => { shares[n * names.length + index]! += rest * weight; });
  }
  const samples = { ...land.datum && { datum: land.datum }, tile, radiusM, pointsM, names, shares };
  return packed({ ...samples, relief: pageRelief(page, SIDE, texelM(radiusM, tile.level)) });
}
