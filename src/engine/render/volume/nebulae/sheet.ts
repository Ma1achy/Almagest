import { add, dot, len, scale, type Vector3 } from '../../../../core/math/vec';
import { erf } from '../../../../core/math/integration/erf';
import { smoothstep01 } from '../../../../core/math/smooth';
import { fromHalf } from '../../../../core/memory/f16';
import { octUv } from '../../../../makers/cosmos/galaxy/physics/planetary/shape';
import { NEBULA_FORM, type NebulaGiver, type SheetMap } from './contract';
import { BLUR2, readStir, type FourLights, type Pieces } from './filled';
import { nebulaRows } from './pack';
import { lightRow, shapeRow, shapeWords } from './sheet-job';
import { NebulaStore } from './store';

// source: sheet.wgsl
const KNOTS = 24, CLOSE = 4, LEAN = 1.05, STRIDE = .92, PRESS = -14, PIXEL = .16, STRAND = .0008, SHAPE_PX = 3, PIECES = 4;
const TEXEL = 3.5449077, HOT = 1 / 12, HOT_VOLUME = 4 * Math.PI / 3 * (1 - (1 - HOT) ** 3), WIND = .13;
interface Sum { light: FourLights; hot: number }
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));
const cdf = (x: number, width: number) => .5 + .5 * erf(x / (Math.SQRT2 * width));

interface Knot { f: number; r: number; wide: number }
interface Sheet { map: SheetMap; words: Uint32Array; stir?: Uint32Array; slope: number; field: Vector3; along: number; phase: Vector3; light: number; focalPx: number; eye: Vector3; way: Vector3 }

function corner(n: number, level: number): [number, number] {
  if (!level) return [1, 1];
  let y = 0;
  for (let i = 1; i < level; i++) y += (n >> i) + 2;
  return [n + 3, y + 1];
}
function flat(words: Uint32Array, first: number, width: number, x: number, y: number): FourLights {
  const i = Math.max(0, Math.floor(x)), j = Math.max(0, Math.floor(y)), u = x - Math.floor(x), v = y - Math.floor(y), out: FourLights = [0, 0, 0, 0];
  for (let q = 0; q < 4; q++) {
    const at = 2 * (first + (j + (q >> 1)) * width + i + (q & 1)), weight = (q & 1 ? u : 1 - u) * (q >> 1 ? v : 1 - v);
    for (let c = 0; c < 4; c++) out[c]! += weight * fromHalf(words[at + (c >> 1)]! >>> 16 * (c & 1) & 0xffff);
  }
  return out;
}
const direction = (p: Vector3): [Vector3, number] => { const r = Math.max(len(p), 1e-6); return [scale(p, 1 / r), r]; };

function knot(s: Sheet, t: number, px: number): Knot {
  const { map: { shapeN }, slope } = s, [d, r] = direction(add(s.eye, s.way, t)), uv = octUv(d), texel = TEXEL / shapeN;
  const lod = clamp(Math.log2(Math.max(px / (r * texel), 1e-6)), 0, Math.log2(shapeN / 8)), level = Math.floor(lod + .5), at = corner(shapeN, level), n = shapeN >> level;
  const first = flat(s.words, 0, shapeRow(s.map.n), at[0] + uv[0] * n - .5, at[1] + uv[1] * n - .5), R = Math.exp(first[0] + first[1]);
  if (Math.abs(r - R) > .04 * slope + 4 * px) return { f: r - R, r, wide: 0 };
  const top = 10 * texel, near = s.stir ? 1 - smoothstep01(.1, .35, px / (top * R)) : 0, amp = 1.2 * slope * top * R;
  let fold = 0;
  if (near > 0) {
    const q = add(scale(add(d, scale(s.field, dot(d, s.field) * (s.along - 1))), 1 / (3 * top)), s.phase);
    fold = near * amp * readStir(s.stir!, q)[0];
  }
  const lost = s.stir ? .35 * amp * (1 - near) : 0, gone = R * texel * (2 ** lod - 1) * (1.25 * slope + .1);
  return { f: r - R - fold, r, wide: gone * gone + lost * lost };
}

function lit(s: Sheet, t: number, px: number, blur: number): FourLights {
  const { n, strands } = s.map, [d, r] = direction(add(s.eye, s.way, t)), uv = octUv(d), lod = clamp(Math.log2(Math.max(px / r * n / TEXEL, 1e-6)), 0, Math.log2(n / 8));
  const read = (level: number, beside = 0) => { const at = corner(n, level), side = n >> level; return flat(s.words, s.light, lightRow(n), at[0] + uv[0] * side - .5 + beside, at[1] + uv[1] * side - .5); };
  const level = Math.floor(lod), part = lod - level;
  let m = read(level);
  if (!level && strands > 0) {
    const q = read(0, 1.5 * n + 4), w = Math.sqrt(STRAND * STRAND + .36 * blur * blur), even = smoothstep01(.12, .45, blur * strands);
    const g = [0, 2].map(a => ((1 - even) * .39894228 / w * Math.exp(-.5 * Math.min(q[a]! ** 2 / (w * w), 80)) + even * strands) * q[a + 1]!) as [number, number];
    const both = 1 + 1.1 * g[0] + .35 * g[1];
    m = [m[0] * (1 + g[0] + .5 * g[1]), m[1] * (1 + .4 * g[0] + g[1]), m[2] * both, m[3] * both];
  }
  if (part > .01) { const far = read(level + 1); m = m.map((x, c) => x * (1 - part) + far[c]! * part) as FourLights; }
  return m;
}

function layer(a: number, b: number, d: number): number {
  if (Math.abs(b - a) < .02 * d) return .39894228 / d * Math.exp(-.5 * Math.min((.5 * (a + b) / d) ** 2, 160));
  return (cdf(b, d) - cdf(a, d)) / (b - a);
}

function hotIn(a: number, b: number, long: number): number {
  if (Math.abs(a - b) < 1e-5) return a <= 0 && a >= -HOT ? long : 0;
  return long * Math.abs(clamp(a, -HOT, 0) - clamp(b, -HOT, 0)) / Math.abs(a - b);
}

function piece(s: Sheet, out: Sum, A: Knot, B: Knot, from: number, to: number, px: number) {
  const { behind } = s.map, w = Math.sqrt(PIXEL * px * px + .5 * (A.wide + B.wide)), long = to - from;
  out.hot += hotIn(A.f, B.f, long);
  if (Math.min(A.f, B.f) > 2.9 * w || Math.max(A.f, B.f) + behind < -2.9 * w) return;
  const area = Math.min(long, 8 * (Math.abs(A.f - B.f) + 3 * w)) / (A.r * B.r);
  const low = area * layer(A.f + behind, B.f + behind, w), high = area * layer(A.f, B.f, w);
  if (low + high <= 1e-9) return;
  const at = low > high ? -behind : 0, a = A.f - at, b = B.f - at, q = a * b < 0 ? clamp(a / (a - b), 0, 1) : Math.abs(a) < Math.abs(b) ? 0 : 1;
  const lean = Math.max(Math.abs(A.f - B.f) / Math.max(long, 1e-9), .08), m = lit(s, from + q * long, px, px / lean ** .7);
  [low, high, low, low].forEach((v, c) => { out.light[c]! += v * m[c]!; });
}

function side(s: Sheet, from: number, to: number): Sum {
  const out: Sum = { light: [0, 0, 0, 0], hot: 0 }, { behind, shapeN } = s.map, fold = 80 * TEXEL / shapeN * s.slope, pixel = (t: number) => Math.max(t, 0) / s.focalPx;
  let t = from, A = knot(s, t, pixel(t));
  for (let k = 1; k < KNOTS && t < to; k++) {
    const px = pixel(t), d = Math.sqrt(PIXEL * px * px + A.wide), gap = Math.min(Math.abs(A.f), Math.abs(A.f + behind));
    const c = clamp(Math.abs(dot(add(s.eye, s.way, t), s.way)) / A.r, 0, 1);
    let h = Math.max(STRIDE * Math.max(.45, 1 - 2 * px / A.r) * gap / (c + LEAN * Math.sqrt(1 - c * c)), Math.min(1.8 * Math.max(px, d), .08 * A.r));
    h = Math.max(h, (to - t) / (KNOTS - k) * clamp((k - PRESS) / (KNOTS - 1 - PRESS), 0, 1));
    const u = Math.min(to, t + h), B = knot(s, u, px), close = 3 * (Math.max(px, d) + behind) + fold;
    let P = A, Q = B, p = t, q = u;
    for (let i = 0; i < CLOSE && P.f * Q.f < 0 && q - p > close; i++) {
      const at = p + (q - p) * P.f / (P.f - Q.f), off = (q - at > at - p ? 1 : -1) * Math.min(.4 * close, .3 * (q - p));
      const m = clamp(at + off, p + .05 * (q - p), p + .95 * (q - p)), C = knot(s, m, px);
      if (C.f * P.f > 0) { piece(s, out, P, C, p, m, px); P = C; p = m; } else { piece(s, out, C, Q, m, q, px); Q = C; q = m; }
    }
    piece(s, out, P, Q, p, q, px);
    t = u; A = B;
  }
  return out;
}

export function marchSheet(giver: NebulaGiver, eye: Vector3, way: Vector3, focalPx: number): Pieces | undefined {
  const { radiusM, groupsWSr, stir } = giver, map = giver.map?.form === NEBULA_FORM.sheet ? giver.map : undefined;
  const rows = nebulaRows(giver, new NebulaStore(), 0, word => word), least = rows[9]!, most = rows[10]!, slope = rows[13]!;
  const middle = -dot(eye, way), near = add(eye, way, middle), nn = dot(near, near), px = Math.max(middle, 0) / focalPx;
  const show = map ? smoothstep01(SHAPE_PX, 2 * SHAPE_PX, 1 / Math.max(px, 1e-9)) : 0, room = .12 * slope + 2 * px + .02, high = most + room, sigma2 = 1 / 3 + .25 * px * px;
  const h1 = Math.sqrt(Math.max(high * high - nn, 0)), [, , , , hot, wind] = groupsWSr, blows = wind.some(x => x > 0), wide = show < 1 || blows ? Math.max(h1, 2 * Math.sqrt(sigma2)) : h1, from = Math.max(middle - wide, 0), to = middle + wide;
  if (!(to > from)) return;
  const count = show >= 1 ? PIECES : 1, long = (to - from) / count, zero = (): Vector3[] => Array.from({ length: count }, () => [0, 0, 0]);
  const out = { fromM: from * radiusM, toM: to * radiusM, emission: zero(), extinction: zero() };
  const colour = (k: number, watts: readonly number[], weight: number) => { for (let c = 0; c < 3; c++) out.emission[k]![c]! += weight / radiusM ** 3 * watts[c]!; };
  const put = (k: number, light: FourLights, weight: number) => {
    for (let c = 0; c < 3; c++) out.emission[k]![c]! += weight / radiusM ** 3 * light.reduce((sum, x, group) => sum + x * groupsWSr[group as 0 | 1 | 2 | 3][c]!, 0);
  };
  if (show < 1 && nn < BLUR2 * sigma2) for (let k = 0; k < count; k++) {
    const even = (1 - show) * Math.exp(-.5 * nn / sigma2) / (2 * Math.PI * sigma2) / (to - from);
    put(k, [1, 1, 1, 1], even);
    colour(k, hot, even);
  }
  const wide2 = WIND + .25 * px * px;
  if (blows && nn < BLUR2 * wide2) for (let k = 0, s = Math.sqrt(wide2); k < count; k++) {
    const a = from + k * long - middle;
    colour(k, wind, Math.exp(-.5 * nn / wide2) / (2 * Math.PI * wide2) * (cdf(a + long, s) - cdf(a, s)) / long);
  }
  if (!map || show <= 0 || nn >= high * high) return out;
  const sheet: Sheet = { map, words: map.texels, stir, slope, field: rows.slice(20, 23) as Vector3, along: rows[23]!, phase: giver.phase, light: shapeWords(map.n) / 2, focalPx, eye, way };
  const low = Math.max(least - room - (hot.some(x => x > 0) ? HOT : 0), 0), h0 = Math.sqrt(Math.max(low * low - nn, 0));
  for (const [a, b] of [[middle - h1, middle - h0], [middle + h0, middle + h1]] as const) {
    const ta = Math.max(a, 0);
    if (b <= ta) continue;
    const { light: [low1, o3, n2, s2], hot: held } = side(sheet, ta, b), light: FourLights = [o3, low1, n2, s2];
    const first = Math.min(Math.floor((ta - from) / long + .001), count - 1), last = Math.min(Math.floor(Math.max((b - from) / long - .001, 0)), count - 1);
    for (let k = first; k <= last; k++) {
      const share = show / (long * (last - first + 1));
      put(k, light, .079577472 * share);
      colour(k, hot, held / HOT_VOLUME * share);
    }
  }
  return out;
}
