import { add, dot, scale, type Vector3 } from '../../../../core/math/vec';
import { smoothstep01 } from '../../../../core/math/smooth';
import { fromHalf } from '../../../../core/memory/f16';
import { octUv, PN_POWER } from '../../../../makers/cosmos/galaxy/physics/planetary/shape';
import { PN_COARSE, PN_UNIT } from '../../../../makers/cosmos/galaxy/physics/planetary/texels';
import { STIR_N } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/stir';
import { NEBULA_FORM, type FilledMap, type NebulaGiver } from './contract';
import { PLAIN_RMS } from './pack';

export type FourLights = [number, number, number, number];
export interface Pieces { readonly fromM: number; readonly toM: number; readonly emission: Vector3[]; readonly extinction: Vector3[] }
// source: store.wgsl and filled.wgsl
export const BLUR2 = 30.25;
const PIECES = 4, SHAPE_PX = 3, INNER = .62;

function texel(words: Uint32Array, at: number, weight: number, out: FourLights) {
  for (let c = 0; c < 4; c++) out[c]! += weight * fromHalf(words[2 * at + (c >> 1)]! >>> 16 * (c & 1) & 0xffff);
}

export function readFilled(words: Uint32Array, first: number, n: number, m: number, p: Vector3): FourLights {
  const r = Math.hypot(...p), out: FourLights = [0, 0, 0, 0];
  if (r >= 1) return out;
  const z = Math.min(m - .5, Math.max(.5, r ** (1 / PN_POWER) * m)) - .5, k = Math.floor(z), width = n + 2;
  const uv = octUv(r > 1e-9 ? scale(p, 1 / r) : [0, 0, 1]), x = uv[0] * n + .5, y = uv[1] * n + .5, i = Math.floor(x), j = Math.floor(y);
  for (const [slice, share] of [[k, 1 - z + k], [k + 1, z - k]] as const) if (share > 0) for (let q = 0; q < 4; q++) {
    const a = q & 1, b = q >> 1;
    texel(words, first + ((slice * width + j + b) * width) + i + a, PN_UNIT * share * (a ? x - i : 1 - x + i) * (b ? y - j : 1 - y + j), out);
  }
  return out;
}

export function readStir(words: Uint32Array, u: Vector3, layer = 0): FourLights {
  const out: FourLights = [0, 0, 0, 0], p = u.map(x => (x - Math.floor(x)) * STIR_N), cell = p.map(Math.floor);
  for (let q = 0; q < 8; q++) {
    let weight = 1, at = 0, stride = 1;
    for (let a = 0; a < 3; a++) {
      const up = q >> a & 1, f = p[a]! - cell[a]!;
      weight *= up ? f : 1 - f;
      at += stride * ((cell[a]! + up) & STIR_N - 1);
      stride *= STIR_N;
    }
    texel(words, layer * STIR_N ** 3 + at, weight, out);
  }
  return out;
}

const inside = (b: number, h2: number, from: number, to: number) => {
  const h = Math.sqrt(Math.max(h2, 0));
  return Math.max(Math.min(to, b + h) - Math.max(from, b - h), 0);
};
const coarseAt = ({ n, m }: FilledMap) => (n + 2) ** 2 * m;

export function marchFilled({ map: shape, stir, radiusM, groupsWSr, phase }: NebulaGiver, eye: Vector3, direction: Vector3, focalPx: number): Pieces | undefined {
  const map = shape?.form === NEBULA_FORM.filled ? shape : undefined;
  const gridM = radiusM * (map?.reach ?? 1), middle = -dot(eye, direction), near = add(eye, direction, middle), dd = dot(near, near);
  const px = Math.max(middle, 0) / focalPx, rms = map ? map.rms / map.reach : PLAIN_RMS;
  const show = smoothstep01(SHAPE_PX, 2 * SHAPE_PX, radiusM / gridM / Math.max(px, 1e-30));
  const sigma2 = rms * rms / 3 + .25 * px * px, h = Math.sqrt(Math.max(1 - dd, 0));
  const wide = show < 1 ? Math.max(h, 2 * Math.sqrt(sigma2)) : h, from = Math.max(middle - wide, 0), to = middle + wide;
  if (!(to > from)) return;
  const per = 1 / gridM ** 3, count = show >= 1 ? PIECES : 1, piece = (to - from) / count;
  const emission: Vector3[] = Array.from({ length: count }, () => [0, 0, 0]);
  const extinction: Vector3[] = Array.from({ length: count }, () => [0, 0, 0]);
  const put = (k: number, light: FourLights, weight: number) => {
    for (let c = 0; c < 3; c++) emission[k]![c]! += weight * per * light.reduce((sum, x, group) => sum + x * groupsWSr[group as 0 | 1 | 2 | 3][c]!, 0);
  };
  const even: FourLights = [1, 1, 1, 1], pieces = { fromM: from * gridM, toM: to * gridM, emission, extinction };
  if (show < 1 && dd < BLUR2 * sigma2) {
    const flat = (1 - show) * Math.exp(-.5 * dd / sigma2) / (2 * Math.PI * sigma2) / (to - from);
    for (let k = 0; k < count; k++) put(k, even, flat);
  }
  if (show <= 0 || dd >= 1) return pieces;
  if (!map) {
    const volume = 4 * Math.PI / 3 * (1 - INNER ** 3);
    for (let k = 0; k < count; k++) {
      const a = from + k * piece;
      put(k, even, show * (inside(middle, 1 - dd, a, a + piece) - inside(middle, INNER ** 2 - dd, a, a + piece)) / (volume * piece));
    }
    return pieces;
  }
  const { n, m, texels } = map, t0 = Math.max(middle - h, 0), t1 = middle + h;
  const steps = Math.min(32, Math.max(8, Math.ceil((t1 - t0) / Math.max(Math.min(1.5 * px, .4 * rms), .04)))), dt = (t1 - t0) / steps;
  const eddy = 6 / n, eddies = stir ? 1 - smoothstep01(.05, .25, px / eddy) : 0, far = map.coarse ? smoothstep01(4, 9, px * n) : 0;
  let push: Vector3 = [0, 0, 0];
  for (let i = 0; i < steps; i++) {
    const t = t0 + (i + .5) * dt, p = add(eye, direction, t), light: FourLights = [0, 0, 0, 0];
    if (far < 1) readFilled(texels, 0, n, m, add(p, push)).forEach((x, c) => { light[c]! += (1 - far) * x; });
    if (far > 0) readFilled(texels, coarseAt(map), PN_COARSE.n, PN_COARSE.m, p).forEach((x, c) => { light[c]! += far * x; });
    let gather = 1;
    if (eddies > 0 && light[0] + light[1] + light[2] > .02) {
      const w = readStir(stir!, add(scale([p[2], p[0], p[1]], 1 / (6.5 * eddy)), phase));
      push = scale([w[1], w[2], w[0]], .16 * eddy * eddies);
      gather = 1 + (.45 + 1.96 * Math.exp(-w[3] * w[3] / .18) - 1) * eddies;
    }
    put(Math.min(Math.floor((t - from) / piece), count - 1), light, show * dt / piece * gather);
  }
  return pieces;
}
