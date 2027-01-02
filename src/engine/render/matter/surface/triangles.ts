import { NONE } from '../../../../core/physics/matter/types';
import { groundLocation } from './ground-rows';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { FlatFrame } from '../../frame/hosts';
import type { SurfacePoint } from './answers';
import type { SurfaceRange } from './patches';
import type { SurfacePass } from './picture.gpu';

// source: pass.wgsl SurfaceTriangle and Passage, in words
const TRIANGLE = 24, PASSAGE = 8, CORNERS = 46;
export const SURROUNDING = 12;

export interface PackedTriangles {
  readonly triangles: Float32Array<ArrayBuffer>;
  readonly paths: Float32Array<ArrayBuffer>;
  readonly surrounding: Float32Array<ArrayBuffer>;
  readonly count: number;
  readonly ranges: SurfaceRange[];
}
export type MatterLimitFault = { readonly kind: 'matter-limit'; readonly bytes: number; readonly limitBytes: number };

export function packTriangles(patches: readonly (SurfaceRange & { points: SurfacePoint[] })[], surface: SurfacePass,
  material: NonNullable<FlatFrame['material']>, limitBytes: number): Result<PackedTriangles, MatterLimitFault> {
  let count = 0, cornerPairs = 0, extra = 0, neighbours = 0, brightest = 0;
  for (const patch of patches) for (const { light, nearby, corners } of patch.points) {
    count++;
    if (corners) cornerPairs += CORNERS;
    neighbours += nearby?.length ?? 0;
    extra += light.others?.length ?? 0;
    for (let c = 0; c < 3; c++) {
      let direct = light.directNmgy[c]!;
      if (light.others) for (const beam of light.others) direct += beam.directNmgy[c]!;
      brightest = Math.max(brightest, direct, light.skyNmgy[c]!);
    }
  }
  const bytes = 4 * Math.max(count * TRIANGLE, (count + extra) * PASSAGE, (SURROUNDING * count + neighbours + cornerPairs) * 2);
  if (bytes > limitBytes) return failed({ kind: 'matter-limit', bytes, limitBytes } as const);
  surface.meter?.(brightest);
  const triangles = new Float32Array(count * TRIANGLE), words = new Uint32Array(triangles.buffer);
  const paths = new Float32Array((count + extra) * PASSAGE), links = new Uint32Array(paths.buffer);
  const surrounding = new Float32Array((SURROUNDING * count + neighbours + cornerPairs) * 2), indices = new Uint32Array(surrounding.buffer);
  const ranges: SurfaceRange[] = [];
  let index = 0, next = count, link = SURROUNDING * count;
  for (const { first, count, points } of patches) {
    const base = index;
    ranges.push({ first, count });
    for (const { pointM, heightM, recipe, normal, cause, placement, light, nearby, corners, weather, waterReturn } of points) {
      const around = 2 * SURROUNDING * index + 6;
      if (light.surroundings) {
        const { up, groundNmgy, behindNmgy } = light.surroundings;
        surrounding.set([...up, 1, ...groundNmgy, 0, ...behindNmgy], around);
      }
      if (weather) {
        surrounding[around + 7] = weather.wet;
        surrounding[around + 11] = weather.kelvin;
      }
      if (waterReturn) surrounding.set([...waterReturn, 1], around + 12);
      const at = index * TRIANGLE, path = index * PASSAGE;
      let localM: readonly number[] = pointM;
      if (heightM === undefined) indices[2 * SURROUNDING * index + 5] = NONE;
      else {
        const location = groundLocation(pointM);
        localM = location.restM;
        indices.set(location.cell, 2 * SURROUNDING * index + 2);
        surrounding[2 * SURROUNDING * index + 5] = heightM;
      }
      triangles.set([...localM, 0, ...normal, placement?.index ?? -1, cause.edge, cause.own, cause.up, cause.age, ...light.sun, light.angularRadiusRad,
        ...light.directNmgy, light.shadow, ...light.skyNmgy, surface.exposure], at);
      words[at + 3] = material(recipe);
      if (light.path) {
        paths.set(light.path.transmission, path);
        paths.set(light.path.scatteredNmgySr, path + 4);
      } else paths.fill(1, path, path + 3);
      links[path + 3] = next;
      if (light.others) for (const beam of light.others) {
        paths.set([...beam.sun, beam.angularRadiusRad, ...beam.directNmgy, beam.shadow], PASSAGE * next++);
      }
      links[path + 7] = next;
      indices[index * 2 * SURROUNDING] = link;
      if (nearby) for (const { triangle, share } of nearby) {
        indices[2 * link] = base + triangle;
        surrounding[2 * link + 1] = share;
        link++;
      }
      indices[index * 2 * SURROUNDING + 1] = link;
      if (corners) {
        indices[2 * SURROUNDING * index + 22] = link;
        indices[2 * SURROUNDING * index + 23] = corners.pebbles ? material(corners.pebbles) : NONE;
        indices.fill(NONE, 2 * link, 2 * link + 8);
        corners.rows.forEach((row, k) => { if (row) indices[2 * link + k] = material(row); });
        corners.shares.forEach((shares, k) => surrounding.set(shares, 2 * link + 8 * (k + 1)));
        corners.fields?.forEach((fields, k) => surrounding.set(fields, 2 * link + 32 + 20 * k));
        corners.deposits?.forEach((data, k) => surrounding.set(data, 2 * link + 36 + 20 * k));
        link += CORNERS;
      }
      index++;
    }
  }
  return succeeded({ triangles, paths, surrounding, count, ranges });
}
