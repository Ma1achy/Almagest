import laws from '../../../../../makers/land/terrain/patterns/chip/index.gen.json';
import { siteOf } from '../../../../../makers/land/planet-sites/site-place';
import { brightOf, lawOf as madeLawOf } from '../../../../../makers/land/planet-sites/made/index';
import { soilNames } from '../../../../../makers/land/planet-sites/made/soils';
import { len, unit } from '../../../../../core/math/vec';
import { datumRadiusM } from '../../../../../makers/land/planet-sites/land/ground/datum';
import { nodeFields, soilRows } from '../../../../../engine/render/matter/surface/soil';
import { cornerSheet, type Sheet, coverOf, heatCode, heatOf, lightTold, packCoverShares, pageRelief, roundsAt, toneCode, toneOf, toneOver } from '../../../../../engine/render/ground/relief';
import { CELLS, STORE, direction, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import { whole } from '../../../../../core/math/det';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { GroundSamples } from '../../../../../engine/render/matter/gives';
import { listOf, type Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { CROWNS_M } from '../../../../../makers/life/flora/sites/places';
import { PAINTED } from '../../../../../makers/land/planet-sites/land/paint';
import type { TileAt } from '../../../../../universe/address/place-key';
import type { Patch } from '../ground/patch';
import { soilsSend } from './tone';
import { SIDE } from '../ground/under';
import { shareOf, type Page } from './index';

// source: kinds/land/planet/land/page/land.wgsl (painted_soil)
export function paintedSoilIndex(way: number, count: number): number {
  let soil = 3;
  if (way === 2) soil = 7;
  else if (way === 6 || way === 7 || way === 10) soil = 6;
  else if (way === 11) soil = 4;
  else if (way === 12) soil = 0;
  return soil < count ? soil : Math.min(3, count - 1);
}

// source: tools/build/law/write.mjs, the law of each recorded place that has one on the chip
const LAWS: Readonly<Record<string, string>> = laws;
const lawOf = (land: Land) => LAWS[siteOf(land.made)?.site ?? ''];

// source: flora/sites/places.ts CROWNS_M, where a texel is wider than a crown the crowns are the ground that is seen, and nearer the floor under them
const seenAt = (names: readonly string[], texel: number): string[] => names.map(name => name === 'leaves' && texel >= CROWNS_M[0] ? 'crowns' : name);

export function patchMesh(radiusM: number, { face, level, i, j }: TileAt & { ball?: number }, page: Pick<Page, 'height' | 'midM'> | Patch) {
  const positions: Vec3[] = [];
  for (let y = 0; y <= CELLS; y += CELLS / SIDE) for (let x = 0; x <= CELLS; x += CELLS / SIDE) {
    const d = direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y));
    const h = 'heightM' in page ? page.heightM[positions.length]! : page.midM + page.height[2 * ((y + 1) * STORE + x + 1)]!;
    const r = radiusM + h;
    positions.push([d[0] * r, d[1] * r, d[2] * r]);
  }
  return positions;
}

export const middleOf = (page: Page | Patch) => 'heightM' in page ? (page.lowM + page.highM) / 2 : page.midM;
export interface Corners { readonly middleM: number; readonly heightM: ArrayLike<number> }
export function cornerHeights(page: Page | Patch): Corners {
  const middleM = middleOf(page), row = SIDE + 1;
  return { middleM, heightM: 'heightM' in page ? page.heightM : Float64Array.from({ length: row * row }, (_, n) => middleM + page.height[2 * ((Math.floor(n / row) * CELLS / SIDE + 1) * STORE + n % row * CELLS / SIDE + 1)]!) };
}
export function cornersOf(radiusM: number, level: number, { heightM }: Corners, { names, shares, rows }: Pick<GroundSamples, 'names' | 'shares' | 'rows'>): Sheet {
  const fieldsAt = (n: number) => { const [wet, , pebbles, water] = nodeFields(rows!, n); return { wet: wet!, pebbles: pebbles!, water: water! }; };
  return cornerSheet(heightM, names.length ? shares : [], fieldsAt, SIDE, texelM(radiusM, level));
}
// source: OURS, the hand that makes a page lays its texels too, so that the worker of the pictures only joins them to those beside it
export function withSheet(land: Land, radiusM: number, tile: TileAt, page: Patch): Patch {
  return { ...page, sheet: cornersOf(radiusM, tile.level, cornerHeights(page), groundSamples(land, radiusM, tile, page, patchMesh(radiusM, tile, page))) };
}

export function groundSamples(land: Land, radiusM: number, tile: TileAt, page: Page | Patch, pointsM: Vec3[]): GroundSamples {
  const law = lawOf(land);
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
    return { ...samples, ...law && { law }, ...'painted' in page && page.painted && { painted: true as const }, rows: soilRows(samples, fields, 'stones' in page ? page.stones : undefined) };
  }
  const fields = new Float32Array(4 * pointsM.length);
  if ('heightM' in page) {
    const samples = { relief: page.relief, ...land.datum && { datum: land.datum }, tile, radiusM, pointsM, names: land.planet ? seenAt(page.names, texelM(radiusM, tile.level)) : page.names, shares: page.shares, missing: page.missing };
    for (let n = 0; n < pointsM.length; n++) {
      fields[4 * n] = page.damp?.[n] ?? 0;
      if (land.planet && page.warmthK) fields[4 * n + 1] = page.warmthK[n]!;
      fields[4 * n + 2] = page.pebbles?.[n] ?? 0;
      fields[4 * n + 3] = page.waters[n]!;
    }
    return packed(samples);
  }
  const made = page;
  const isPainted = page.names?.[0] === PAINTED;
  const names = page.soils ? page.soilNames ?? soilNames : !page.names?.length ? [] : listOf(land);
  const width = names.length, shares = new Float32Array(pointsM.length * width);
  const texel = new Float32Array(width);
  function soilsAt(x: number, y: number, k: number) {
    texel.fill(0);
    if (made.soils) {
      const at = ((y + 1) * (STORE + 2) + x + 1) * width;
      for (let i = 0; i < width; i++) texel[i] = made.soils[at + i]! / 255;
    } else if (isPainted) texel[paintedSoilIndex(made.share[4 * k + 3]! >> 4, width)] = 1;
    else {
      let rest = 1;
      made.names.forEach((index, c) => {
        const weight = shareOf(made, k, c);
        texel[index] = weight;
        rest -= weight;
      });
      if (rest > 0) made.rest.forEach((weight, index) => { texel[index]! += rest * weight; });
    }
    return texel;
  }
  if (width || land.minerals) for (let n = 0; n < pointsM.length; n++) {
    const x = 1 + n % (SIDE + 1) * CELLS / SIDE, y = 1 + Math.floor(n / (SIDE + 1)) * CELLS / SIDE;
    const k = y * STORE + x;
    fields[4 * n] = land.made && !isPainted ? 0 : page.state[4 * k + 1]! / 255;
    for (let c = page.stones ? 0 : 3; c < 4; c++) fields[4 * n + 2]! += whole(page.cover[4 * k + c]! / 255, 2);
    fields[4 * n + 3] = page.state[4 * k + 2]! / 255;
    if (!land.minerals) shares.set(soilsAt(x, y, k), n * width);
  }
  const relief = pageRelief(page, SIDE, texelM(radiusM, tile.level));
  if (land.made && madeLawOf({ made: land.made }).hot !== 0) {
    const heat = heatOf(relief);
    for (let k = 0; k < heat.length; k++) heat[k] = heatCode(page.height[2 * k + 1]!);
  }
  if (width && width <= 8 && !land.minerals) {
    const cover = coverOf(relief);
    const tone = toneOf(relief), told = !page.soils || !!page.soilNames, sent = told ? soilsSend(names) : [], bright = land.made ? brightOf({ made: land.made }) : 1;
    for (let k = 0; k < cover.length; k++) {
      const parts = soilsAt(k % STORE, Math.floor(k / STORE), k), word = cover[k] = packCoverShares(parts, roundsAt(tile.i * CELLS - 1 + k % STORE, tile.j * CELLS - 1 + Math.floor(k / STORE)));
      if (!told || isPainted && !page.soils) continue;
      if (!isPainted) { tone[k] = toneCode(word, parts, sent, bright); continue; }
      let painted = 0;
      for (let c = 0; c < 3; c++) painted += whole(page.share[4 * k + c]! / 255, 2);
      const soils = lightTold(word, sent);
      tone[k] = toneOver(soils > 0 ? painted / soils : 1);
    }
  }
  const samples = { ...land.datum && { datum: land.datum }, tile, radiusM, pointsM, names: land.planet ? seenAt(names, texelM(radiusM, tile.level)) : names, shares };
  return packed({ ...samples, relief });
}
