import { add, dot, len, scale, type Vector3 } from '../../../../core/math/vec';
import { parsecM } from '../../../../core/physics/constants';
import { smoothstep01 } from '../../../../core/math/smooth';
import { fromHalf } from '../../../../core/memory/f16';
import { phaseCs } from '../../../../core/physics/light/phase.twin';
import { octUv } from '../../../../makers/cosmos/galaxy/physics/planetary/shape';
import { NEBULA_FORM, type FrontPicture, type NebulaGiver } from './contract';
import { readStir, type FourLights, type Pieces } from './filled';

// source: front.wgsl
const PIECES = 4, KNOTS = 96, KNOT_WALL = 6, STRIDE = .4, STEP_PX = .4, ANGLE = .028, FADE = .35, RIM_MEAN = .100889, TEXEL = 3.5449077, FOUR_PI = 4 * Math.PI;
const { exp, sqrt, abs, max, min } = Math, clamp = (x: number, a: number, b: number) => min(b, max(a, x));

interface Region { map: FrontPicture; stir?: Uint32Array; phase: Vector3; radiusPc: number }
interface Knot { r: number; front: number; k: number; w: number; used: number; soft: number; swept: number; wall: number; closed: number; eddy: number; lean: number }

function corner(n: number, level: number): [number, number] {
  if (!level) return [1, 1];
  let y = 0;
  for (let i = 1; i < level; i++) y += (n >> i) + 2;
  return [n + 3, y + 1];
}
function read({ n, texels }: FrontPicture, x0: number, y0: number, layer: number, weight: number, out: number[]) {
  const width = 3 * n / 2 + 4, x = x0 - .5, y = y0 - .5, i = max(0, Math.floor(x)), j = max(0, Math.floor(y)), u = x - Math.floor(x), v = y - Math.floor(y);
  for (let q = 0; q < 4; q++) {
    const at = 2 * (layer * width * (n + 6) + (j + (q >> 1)) * width + i + (q & 1)), w = weight * (q & 1 ? u : 1 - u) * (q >> 1 ? v : 1 - v);
    for (let c = 0; c < 4; c++) out[4 * layer + c]! += w * fromHalf(texels[at + (c >> 1)]! >>> 16 * (c & 1) & 0xffff);
  }
}
function smooth(map: FrontPicture, uv: readonly [number, number], level: number) {
  const n = map.n >> level, org = corner(map.n, level), axis = uv.map(u => {
    const x = u * n - .5, i = Math.floor(x), f = x - i, w3 = f ** 3 / 6, w0 = (1 - 3 * f + 3 * f * f - f ** 3) / 6, w1 = (4 - 6 * f * f + 3 * f ** 3) / 6, g = w0 + w1;
    return { g: [g, 1 - g] as const, at: [max(i - 1 + w1 / g, -1), min(i + 1 + w3 / (1 - g), n)] as const };
  });
  const [x, y] = axis as [typeof axis[number], typeof axis[number]], m = Array<number>(8).fill(0), rise = [0, 0];
  for (let q = 0; q < 4; q++) {
    const a = (q & 1) as 0 | 1, b = (q >> 1) as 0 | 1, one = Array<number>(8).fill(0), px = org[0] + .5 + x.at[a], py = org[1] + .5 + y.at[b];
    read(map, px, py, 0, 1, one); read(map, px, py, 1, 1, one);
    one.forEach((v, c) => { m[c]! += x.g[a] * y.g[b] * v; });
    rise[0]! += (a ? 1 : -1) * y.g[b] * one[0]!; rise[1]! += (b ? 1 : -1) * x.g[a] * one[0]!;
  }
  return { m, lean: Math.hypot(rise[0]! / (x.at[1] - x.at[0]), rise[1]! / (y.at[1] - y.at[0])) * n / TEXEL };
}
function stirred({ stir, phase, radiusPc }: Region, p: Vector3, px: number): [Vector3, number] {
  if (!stir) return [[0, 0, 0], 0];
  const eddy = .4, u = add(scale(p, 1 / (3 * eddy)), phase), fine = 1 - smoothstep01(.02, .08, px / (3 * eddy)), larson = .0877 * sqrt(eddy * radiusPc), push = min(larson, .08) * eddy;
  let s = readStir(stir, u).slice(0, 3) as Vector3;
  if (fine > 0) s = add(s, readStir(stir, add(scale(u, 8), [.2, .6, .4])).slice(0, 3) as Vector3, min(.044194 * larson, .01) * eddy / push * fine);
  const r = len(p);
  return [scale(s, push * r / (r + .15)), s[0]];
}
const texel = (map: FrontPicture) => TEXEL / map.n;
const base = (map: FrontPicture) => Math.round(max(Math.log2(ANGLE / texel(map)), 0));
const patch = (map: FrontPicture) => texel(map) * 2 ** base(map);

function knot(region: Region, p0: Vector3, px: number): Knot {
  const { map } = region, [push, eddy] = stirred(region, p0, px), p = add(p0, push), r = max(len(p), 1e-6), uv = octUv(scale(p, 1 / r));
  const lod = clamp(max(Math.log2(max(px / r / texel(map), 1e-6)), base(map)), 0, Math.log2(map.n / 8)), level = Math.floor(lod), part = lod - level, near = smooth(map, uv, level);
  let t = near.m;
  if (part > .01) {
    const org = corner(map.n, level + 1), side = map.n >> level + 1, far = Array<number>(8).fill(0);
    for (const layer of [0, 1]) read(map, org[0] + uv[0] * side, org[1] + uv[1] * side, layer, 1, far);
    t = t.map((x, c) => x * (1 - part) + far[c]! * part);
  }
  const [lnR, spread, k, w, used, lnSwept, wall, closed] = t as [number, number, number, number, number, number, number, number], front = exp(lnR), open = .2 * (1 - closed) * front;
  const soft = max(sqrt(.5 * (.06 * spread * front * front + px * px / 12) + open * open), 5e-3 * front);
  return { r, front, k, w, used, soft, swept: exp(lnSwept), wall: max(wall * front, soft), closed, eddy, lean: near.lean };
}

const quotient = (k: number, a: number) => { const q = max(a * k, -.9); return abs(q - 1) < .01 ? .99 : q; };
function edgeTo(d: number, k0: number, a: number): number {
  const q = quotient(k0, a), k = q / a, own = a / (2 * (1 + q));
  if (d <= 0) return own * exp(max(d / a, -80));
  const x = k * d, ramp = abs(x) < 1e-3 ? d * (1 - .5 * x) : (1 - exp(-clamp(x, -60, 80))) / k;
  return own + ramp / (1 - q * q) - a * (1 - exp(-min(d / a, 80))) / (2 * (1 - q));
}
function edgeAt(d: number, k0: number, a: number): number {
  const q = quotient(k0, a);
  if (d <= 0) return exp(max(d / a, -80)) / (2 * (1 + q));
  return exp(-clamp(q / a * d, -60, 80)) / (1 - q * q) - exp(-min(d / a, 80)) / (2 * (1 - q));
}
const edgeMean = (d0: number, d1: number, k: number, a: number) => abs(d1 - d0) < .02 * a ? edgeAt(.5 * (d0 + d1), k, a) : (edgeTo(d1, k, a) - edgeTo(d0, k, a)) / (d1 - d0);
function volume(k: number, w: number): number {
  if (abs(k) < .5) {
    const at = (x: number) => x ** 3 / 3 - k * (x ** 3 / 3 - x ** 4 / 4) + .5 * k * k * (x ** 3 / 3 - x ** 4 / 2 + x ** 5 / 5) - k ** 3 / 6 * (x ** 3 / 3 - .75 * x ** 4 + .6 * x ** 5 - x ** 6 / 6);
    return at(1) - at(w);
  }
  const i = 1 / k;
  return i - 2 * i * i + 2 * i ** 3 - exp(-k * (1 - w)) * (w * w * i - 2 * w * i * i + 2 * i ** 3);
}
const depth = (k: number, w: number) => abs(k) < 1e-3 ? 1 - w : (1 - exp(-k * (1 - w))) / k;
function left(k: number, w: number, x0: number, v: number): number {
  const x = clamp(x0, w, 1);
  return x <= w ? 1 : 1 - clamp(exp(-k * (1 - x)) * x ** 3 * volume(k * x, w / x) / v, 0, 1);
}
function layers(s: number, rho: number, [edge, mean, meanLow]: Vector3): FourLights {
  const r = Math.cbrt(1 - edge) / max(rho, .05), u = s / edge * r * r, hi = u * u / (1 + u * u);
  return [hi / mean, 1, (1 - hi) / ((1 + s / .15) * meanLow), 1 / ((1 + s / .028) * RIM_MEAN)];
}

export function marchFront(giver: NebulaGiver, eye: Vector3, way: Vector3, focalPx: number): Pieces | undefined {
  const { map, radiusM, groupsWSr, grains, stir } = giver;
  if (map?.form !== NEBULA_FORM.front) return;
  const region: Region = { map, stir, phase: giver.phase, radiusPc: radiusM / parsecM };
  const middle = -dot(eye, way), near = add(eye, way, middle), nn = dot(near, near), reach = 1.3 * map.widest, h = sqrt(max(reach * reach - nn, 0)), from = max(middle - h, 0), to = middle + h;
  if (nn >= reach * reach || to <= from) return;
  const zero = (): Vector3[] => Array.from({ length: PIECES }, () => [0, 0, 0]), out = { fromM: from * radiusM, toM: to * radiusM, emission: zero(), extinction: zero() }, long = (to - from) / PIECES;
  const own = (light: FourLights, c: number) => light.reduce((sum, x, group) => sum + x * groupsWSr[group as 0 | 1 | 2 | 3][c]!, 0) / radiusM ** 3;
  let t = from, A = knot(region, add(eye, way, t), max(t, 0) / focalPx);
  for (let step = 1; step <= KNOTS && t < to; step++) {
    const px = max(t, 0) / focalPx, p0 = add(eye, way, t);
    let go: number;
    if (A.r > reach) go = max(A.r - reach, .05 * reach);
    else {
      const fold = 1.5 * patch(map) * A.front, gap = max(abs(A.front - A.r) - fold, 0), c = min(abs(dot(p0, way)) / max(A.r, 1e-20), 1);
      const free = STRIDE * gap / (c + max(A.lean, 1) * sqrt(1 - c * c)), least = max(STEP_PX * px, (gap <= 0 ? .25 : .5) * patch(map) * A.r);
      const hollow = A.w > .02 ? max(.5 * abs(A.r - A.w * A.front), .12 * A.w * A.front) : Infinity;
      go = min(max(least, min(free, hollow)), .1 * reach);
    }
    go = max(go, (to - t) / (KNOTS + 1 - step) * clamp((step - KNOT_WALL) / (KNOTS - KNOT_WALL), 0, 1));
    const u = min(to, t + go), p1 = add(eye, way, u), B = knot(region, p1, px), mid = scale(add(p0, p1), .5), rs = max(len(mid), 1e-6), half = (x: number, y: number) => .5 * (x + y);
    const bound = 1 - smoothstep01(.85 * reach, reach, rs), window = bound * (1 - (1 - half(A.closed, B.closed)) * smoothstep01(FADE, 1, 1.3 * rs / reach));
    const R = sqrt(A.front * B.front), K = half(A.k, B.k), w = half(A.w, B.w), a = half(A.soft, B.soft), k = K / R, D = R * (1 - w), d0 = A.front - A.r, d1 = B.front - B.r, dd = d1 - d0, dm = half(d0, d1);
    const V = max(volume(K, w), 1e-5), cut = exp(-clamp(k * D, -60, 60)), used = half(A.used, B.used), J = used / (FOUR_PI * (R ** 3 * V + 2 * a * a * R * depth(K, w))), fold = .3 * w * R;
    const glow = window * max(edgeMean(d0, d1, k, a) - cut * edgeMean(d0 - D - fold * A.eddy, d1 - D - fold * B.eddy, k, a), 0) * J;
    const at = min(Math.floor((half(t, u) - from) / long), PIECES - 1), share = (u - t) / long;
    if (glow > 0) {
      const s = 1 - used * (1 - half(left(K, w, 1 - d0 / R, V), left(K, w, 1 - d1 / R, V))), light = layers(s, rs / R, map.edge as Vector3);
      for (let c = 0; c < 3; c++) out.emission[at]![c]! += own(light, c) * glow * share;
    }
    const W = max(half(A.wall, B.wall), a), e = W / R, nw = half(A.closed, B.closed) * half(A.swept, B.swept) / (W * (1 + 2 * e + 2 * e * e)), x0 = exp(min(d0, 0) / W), x1 = exp(min(d1, 0) / W);
    const wall = bound * nw * (abs(dd) >= .02 * W ? W * (x1 - x0) / dd : dm < 0 ? exp(dm / W) : 0);
    if (wall > 0 && grains) {
      const through = nw * W * (1 - exp(min(dm, 0) / W)), phase = phaseCs(clamp(-dot(mid, way) / rs, -1, 1), grains.asymmetryG);
      for (let c = 0; c < 3; c++) {
        const sigma = grains.depthPerColumn[c]! * wall, star = groupsWSr[5][c]! / radiusM ** 3;
        const flux = (star / (rs * rs) + own([1, 1, 1, 1], c) / (rs * rs + .5 * R * R)) * exp(-min(grains.depthPerColumn[c]! * through, 60));
        out.extinction[at]![c]! += sigma * share / radiusM;
        out.emission[at]![c]! += sigma * grains.albedo[c]! * flux * phase * share;
      }
    }
    t = u; A = B;
  }
  return out;
}
