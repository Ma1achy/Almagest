import { atOnce } from '../../../../core/workers/steps';
import { BoundedMap } from '../../../../core/memory/cache';
import { cubic } from '../../surfaces/pages';
import type { Round } from '../../surfaces/relief/height-parts.ts';
import { scale } from '../../../../core/math/vec';
import { FIELDS as BROAD } from '../../surfaces/worlds.ts';
import { CELLS, direction, nodeAt, texelM } from '../../../../core/math/geometry/cube';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { MadeSheet, MadeWorld } from './index';

const BLOCK = 9, COARSE = 8;
// source: 4096 nodes at eight doubles each keep 256 KiB of regional fields per world.
const nodes = new WeakMap<MadeWorld, BoundedMap<string, Float64Array>>();
function regional(m: MadeWorld, face: number, level: number, gx: number, gy: number, across: number, down: number) {
  const kept = nodes.get(m) ?? new BoundedMap<string, Float64Array>(4096);
  nodes.set(m, kept);
  const grid = new Float64Array(across * down * BROAD);
  for (let b = 0; b < down; b++) for (let a = 0; a < across; a++) {
    const u = nodeAt(level, (gx + a) * COARSE), v = nodeAt(level, (gy + b) * COARSE);
    const key = face + '/' + u + '/' + v;
    let fields = kept.peek(key);
    if (!fields) {
      fields = new Float64Array(BROAD);
      m.broad(direction(face, u, v), fields, 0);
      kept.set(key, fields);
    }
    grid.set(fields, (b * across + a) * BROAD);
  }
  return grid;
}

function pageRound(R: number, texel: number, x: number, y: number, at: (x: number, y: number) => Vector3, horizon: boolean): Round {
  const middle = (v: number) => (Math.floor(v / CELLS) + 0.5) * CELLS;
  return { c: scale(at(middle(x), middle(y)), R), rad: 1.15 * CELLS * texel, horizon };
}
export function madeSheet(m: MadeWorld, face: number, level: number, x0: number, y0: number, nx: number, ny: number, horizon = false): MadeSheet {
  return atOnce(gridSteps(m, face, level, x0, y0, nx, ny, horizon));
}

export function* gridSteps(m: MadeWorld, face: number, level: number, x0: number, y0: number, nx: number, ny: number, horizon: boolean): Generator<void, MadeSheet> {
  const w = m.old, CH = m.channels, n = nx * ny, R = w.R, texel = texelM(R, level), none = new Float32Array(0), at = (x: number, y: number) => direction(face, nodeAt(level, x), nodeAt(level, y));
  const out: MadeSheet = { x0, y0, nx, ny, h: new Float64Array(n), lost: new Float32Array(n), age: none, fresh: none, held: none, wake: none, rubble: none, m: new Float64Array(0), c: new Float64Array(horizon ? 0 : n * CH), map: horizon ? none : new Float32Array(n) };
  const mid = at(x0 + (nx - 1) / 2, y0 + (ny - 1) / 2), away = (a: Vector3, b: Vector3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const rad = 1.06 * R * Math.max(...[[0, 0], [nx - 1, 0], [0, ny - 1], [nx - 1, ny - 1]].map(([x, y]) => away(at(x0 + x!, y0 + y!), mid)), texel / R);
  const patch = yield* m.piece(mid, rad, texel, pageRound(R, texel, x0 + (nx - 1) / 2, y0 + (ny - 1) / 2, at, horizon));
  yield;
  const coarse = texel * CELLS > R / 160, gx = Math.floor(x0 / COARSE) - 1, gy = Math.floor(y0 / COARSE) - 1, K = Math.floor((x0 + nx - 1) / COARSE) + 3 - gx, L = Math.floor((y0 + ny - 1) / COARSE) + 3 - gy;
  const f = new Float64Array(BROAD), grid = coarse ? f : regional(m, face, level, gx, gy, K, L);
  const slow = !coarse && (patch.broad?.(mid, f, true) ?? null) !== null ? new Float64Array(K * L) : null;
  if (slow) for (let b = 0; b < L; b++) for (let a = 0; a < K; a++) { for (let k = 0; k < BROAD; k++) f[k] = grid[(b * K + a) * BROAD + k]!; slow[b * K + a] = patch.broad!(at((gx + a) * COARSE, (gy + b) * COARSE), f)!; }
  function interpolate(x: number, y: number, f: Float64Array) {
    const X = (x0 + x) / COARSE - gx, Y = (y0 + y) / COARSE - gy, a = Math.floor(X), b = Math.floor(Y), u = cubic(X - a), v = cubic(Y - b);
    f.fill(0); let known = 0;
    for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) { const z = u[p]! * v[q]!, o = (b + q - 1) * K + a + p - 1; for (let k = 0; k < BROAD; k++) f[k]! += z * grid[o * BROAD + k]!; if (slow) known += z * slow[o]!; }
    for (let k = 1; k < BROAD; k++) if (k !== 2 && !(k === 5 && w.kind === 'moon') && f[k]! < 0) f[k] = 0;
    if (f[6]! > 1) f[6] = 1; if (f[7]! > 1) f[7] = 1; if (f[5]! > 1) f[5] = 1;
    return slow ? known : null;
  }
  const one = { h: 0, c: new Float64Array(CH) };
  for (let by = 0; by < ny; by += BLOCK) for (let bx = 0; bx < nx; bx += BLOCK) {
    yield;
    const wx = Math.min(BLOCK, nx - bx), wy = Math.min(BLOCK, ny - by), q0 = at(x0 + bx + (wx - 1) / 2, y0 + by + (wy - 1) / 2);
    let far = 0; for (const [a, b] of [[0, 0], [wx - 1, 0], [0, wy - 1], [wx - 1, wy - 1]]) far = Math.max(far, away(at(x0 + bx + a!, y0 + by + b!), q0));
    patch.focus(q0, Math.max(far * R * 1.02, texel));
    const directions: Vector3[] = [];
    if (patch.highland) for (let y = by; y < by + wy; y++) for (let x = bx; x < bx + wx; x++) directions.push(at(x0 + x, y0 + y));
    const points = patch.highland?.block(directions, horizon, coarse ? undefined : (i, m) => interpolate(bx + i % wx, by + Math.floor(i / wx), m));
    for (let y = by; y < by + wy; y++) for (let x = bx; x < bx + wx; x++) {
      if (x === bx && y > by && (y - by) % 3 === 0) yield;
      const i = (y - by) * wx + x - bx, point = points?.[i];
      const d = directions[i] ?? at(x0 + x, y0 + y), fields = point?.fields ?? f;
      if (point) patch.known = point.known;
      else if (coarse) m.broad(d, fields);
      else patch.known = interpolate(x, y, fields);
      patch.at(d, fields, one, horizon, point);
      const o = y * nx + x; out.h[o] = one.h;
      if (horizon) continue;
      out.lost[o] = one.c[0]!; out.c.set(one.c, o * CH); out.map[o] = fields[0]!;
    }
  }
  return out;
}
