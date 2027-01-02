import { levelUp } from '../../../../../makers/land/planet-sites/land/ground/datum-radius';
import { cross, dot, len, sub, unit, type Vector3 } from '../../../../../core/math/vec';
import { gridFaces } from '../../../../../engine/render/debug-picture/surface/sphere';
import type { GroundSamples, GroundSky } from '../../../../../engine/render/matter/gives';
import { SIDE } from '../ground/under';
import { compass } from './index';

const faces: [number, number, number][] = [];
gridFaces(SIDE, (a, b, c) => faces.push([a, b, c]));

export function groundSky(page: GroundSamples, pointM: Vector3, normal: Vector3): GroundSky {
  const delta = page.pointsM.map(p => sub(p, pointM));
  const above = delta.map(p => dot(p, normal));
  const distance = new Float64Array(delta.length), side = new Float64Array(delta.length);
  const returns: { triangle: number; share: number }[] = [];

  function skyline(up: Vector3, way: Vector3, heights: number[]) {
    const across = cross(up, way);
    let sine = 0, triangle = -1;
    for (let i = 0; i < delta.length; i++) {
      distance[i] = dot(way, delta[i]!);
      side[i] = dot(across, delta[i]!);
    }
    // source: intersection of a mesh edge with the vertical plane through the incident ray.
    for (let i = 0; i < faces.length; i++) {
      const face = faces[i]!;
      for (let k = 0; k < 3; k++) {
        const a = face[k]!, b = face[(k+1)%3]!;
        if (side[a]! >= 0 === (side[b]! >= 0) || heights[a]! <= 0 && heights[b]! <= 0) continue;
        const t = side[a]! / (side[a]! - side[b]!);
        const run = distance[a]! + t * (distance[b]! - distance[a]!);
        const rise = heights[a]! + t * (heights[b]! - heights[a]!);
        if (run <= 0 || rise <= 0) continue;
        const elevation = rise / Math.sqrt(run * run + rise * rise);
        if (elevation > sine) { sine = elevation; triangle = i; }
      }
    }
    return { sine, triangle };
  }

  const ways = compass(normal);
  for (const way of ways) {
    const { sine, triangle } = skyline(normal, way, above);
    if (triangle < 0) continue;
    // source: projected solid angle of a sector from the tangent plane to elevation h, divided by pi.
    const share = sine * sine / ways.length;
    const same = returns.find(r => r.triangle === triangle);
    if (same) same.share += share;
    else returns.push({ triangle, share });
  }
  return { returns, horizonSine(sun) {
    const up = levelUp({ radiusM: page.radiusM, land: { datum: page.datum } }, unit(pointM)), along = cross(cross(up, sun), up);
    if (len(along) === 0) return 0;
    return skyline(up, unit(along), delta.map(p => dot(p, up))).sine;
  } };
}
