import { tangent } from '../land/ground/tangent';
import { CELLS, STORE, direction, nodeAt, texelM } from '../../../../core/math/geometry/cube';
import { add, clamp, cross, len, sat, scale, unit } from '../../terrain/noise';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Sheet, World } from '../land/ground/relief';
import { surroundings } from './surroundings';
import { painted, type MadeWorld } from './index';
import { datumBoundsM } from '../land/ground/datum';

const RINGS = [0, 1, 3, 5, 7], WAYS = 10;

const compass = Array.from({ length: WAYS }, (_, k) => {
  const angle = k * 2 * Math.PI / WAYS;
  return { cos: Math.cos(angle), sin: Math.sin(angle) };
});

export function horizonLimitM(w: World): number {
  const m = w.made;
  if (!m || m.old.top === undefined || painted(m) || w.strewn || w.placed || w.reliefSites?.length ||
    w.skins?.length || w.passages?.length || w.edits?.length || w.changeM) return Infinity;
  const highM = w.datum ? datumBoundsM(w.datum).high : w.radiusM;
  // source: the patch clamps height to top, plus the figure. Allow roundoff in the radius and two linear interpolations.
  return highM - w.radiusM + m.old.top + 32 * Number.EPSILON * (highM + Math.abs(m.old.top));
}

export function* closed(m: MadeWorld, face: number, level: number, i: number, j: number, own: Sheet, world: World) {
  const ceilingM = horizonLimitM(world);
  const slopes = new Float64Array(STORE * STORE), v: Vector3 = [0, 0, 0];
  const R = m.old.R, texel = texelM(R, level), out = new Float32Array(STORE * STORE), at = (x: number, y: number) => direction(face, nodeAt(level, own.x0 + x), nodeAt(level, own.y0 + y)), half = CELLS / 2 * 2 ** level, seen = 640 * 1.8;
  const rings = RINGS.map(k => {
    const q = Math.min(k, level), a = 2 ** q;
    if (!q && !k) return { s: own, a: 1 };
    const far = Math.min(Math.min(seen, 2.5 * 4 ** (RINGS.indexOf(k)) * 1.8), CELLS / 2 * 2 ** level) / a, X0 = Math.floor(i * CELLS / a - far) - 1, Y0 = Math.floor(j * CELLS / a - far) - 1;
    const nx = Math.ceil((i + 1) * CELLS / a + far) + 2 - X0, ny = Math.ceil((j + 1) * CELLS / a + far) + 2 - Y0;
    const s = surroundings(world, face, level - q, X0, Y0, nx, ny);
    return { s, a };
  });
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    if (!x) yield;
    const o = (y + 1) * own.nx + x + 1, u = at(x + 1, y + 1), rise = tangent(own, at, R, x + 1, y + 1);
    slopes[y * STORE + x] = len(rise);
    const n = unit(add(u, scale(rise, -1))), p = scale(u, R + own.h[o]!), e = unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n)), f = cross(n, e);
    let sky = 0;
    for (let k = 0; k < WAYS; k++) {
      const { cos: c, sin: z } = compass[k]!;
      const dx = c * e[0] + z * f[0], dy = c * e[1] + z * f[1], dz = c * e[2] + z * f[2];
      let hi = 0;
      for (let q = 0, t = 2.5 * texel; q < rings.length; q++, t *= 4) {
        v[0] = p[0] + t * dx; v[1] = p[1] + t * dy; v[2] = p[2] + t * dz;
        const a = face >> 1, front = v[a]! * (face & 1 ? -1 : 1);
        if (front <= 0.2 * R) break;
        const riseM = len(v) - R;
        if (riseM > ceilingM) continue;
        const { s, a: step } = rings[q]!, X = clamp((v[(a + 1) % 3]! / front + 1) * half / step - s.x0, 0, s.nx - 1.0001), Y = clamp((v[(a + 2) % 3]! / front + 1) * half / step - s.y0, 0, s.ny - 1.0001), I = Math.floor(X), J = Math.floor(Y), g = X - I, h = Y - J, b = J * s.nx + I;
        if ('reach' in s) {
          if (Number.isNaN(s.h[b]!)) yield* s.reach(I, J);
          if (Number.isNaN(s.h[b + 1]!)) yield* s.reach(I + 1, J);
          if (Number.isNaN(s.h[b + s.nx]!)) yield* s.reach(I, J + 1);
          if (Number.isNaN(s.h[b + s.nx + 1]!)) yield* s.reach(I + 1, J + 1);
        }
        const up = (s.h[b]! * (1 - g) + s.h[b + 1]! * g) * (1 - h) + (s.h[b + s.nx]! * (1 - g) + s.h[b + s.nx + 1]! * g) * h - riseM;
        if (up > 0) hi = Math.max(hi, up / Math.hypot(up, t));
      }
      sky += 1 - hi * hi;
    }
    out[y * STORE + x] = sat(1 - sky / WAYS);
  }
  return { hidden: out, slopes };
}
