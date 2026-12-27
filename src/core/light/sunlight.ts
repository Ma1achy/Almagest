/**
 * How much of a star's disc a point sees, and the light that comes from what is left. The one place that knows where a sun
 * is: engine/body/shaders/light.wgsl is this file for the graphics card, and tests/unit/engine/worlds/light.test.ts and tests/body.spec.ts keep the
 * two together.
 *
 * The disc is cut into strips. In each, every covered stretch (moon, planet, companion star, the point's own horizon) is
 * joined to the ones it overlaps before it is taken away, so nothing is removed twice. Limb darkening is linear,
 * I = 1 - u (1 - mu), and has a closed form along a strip. The strips sit at the points of the second Chebyshev rule: its
 * largest error with a moon of the sun's size is 0.013, against 0.047 for equal strips.
 */
export type V3 = [number, number, number];
/** A disc on the sky in units of the star's radius, about the star's centre. */
export interface SkyDisc { x: number; y: number; r: number }
/** The ground hides the points with x nx + y ny < at. */
export interface SkyCut { x: number; y: number; at: number }
export interface Share { share: V3; mid: [number, number] }

/** Strips across the disc of a source drawn in detail, and of the others. */
export const STRIPS = 8, COARSE_STRIPS = 2;
/** A cover smaller than this part of the star is taken as its area times the brightness there. */
export const SMALL_COVER = 0.3;

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 =>
  [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const each = (f: (c: number) => number): V3 => [f(0), f(1), f(2)];
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function discShare(covers: readonly SkyDisc[], cut: SkyCut, limb: V3, strips: number): Share {
  if (cut.at >= 1) return { share: [0, 0, 0], mid: [0, 0] };
  // Strips run toward the main cover, or up from a horizon that cuts the disc.
  let ax = cut.x, ay = cut.y;
  if (cut.at <= -1) {
    let near = Infinity;
    ax = 1; ay = 0;
    for (const c of covers) {
      const d = Math.hypot(c.x, c.y);
      if (d - c.r < near) { near = d - c.r; if (d > 1e-6) { ax = c.x / d; ay = c.y / d; } }
    }
  }
  const mean = (limb[0] + limb[1] + limb[2]) / 3;
  const seen: V3 = [0, 0, 0], whole: V3 = [0, 0, 0];
  let mx = 0, my = 0, weight = 0;
  for (let i = 0; i < strips; i++) {
    const phi = Math.PI * (i + 1) / (strips + 1), x = Math.cos(phi), h = Math.sin(phi), width = h;
    const q = (y: number) => Math.sqrt(Math.max(h * h - y * y, 0));
    const round = (y: number) => 0.5 * (y * q(y) + h * h * Math.asin(clamp(y / h, -1, 1)));
    let lo = -h, hi = h;
    const ca = cut.x * ax + cut.y * ay, cb = cut.y * ax - cut.x * ay, rest = cut.at - cb * x;
    if (ca > 1e-4) lo = Math.max(lo, rest / ca);
    else if (ca < -1e-4) hi = Math.min(hi, rest / ca);
    else if (rest > 0) hi = lo;
    const gone: [number, number][] = [];
    for (const c of covers) {
      const along = c.x * ax + c.y * ay, across = c.y * ax - c.x * ay, half2 = c.r * c.r - (x - across) ** 2;
      if (half2 > 0) gone.push([along - Math.sqrt(half2), along + Math.sqrt(half2)]);
    }
    gone.sort((a, b) => a[0] - b[0]);
    gone.push([hi, hi]);
    let from = lo;
    for (const [a, b] of gone) {
      const to = Math.min(a, hi);
      if (to > from) {
        const flat = to - from, bent = round(to) - round(from);
        for (let c = 0; c < 3; c++) seen[c]! += width * ((1 - limb[c]!) * flat + limb[c]! * bent);
        const part = width * ((1 - mean) * flat + mean * bent);
        weight += part;
        mx += x * part;
        my += width * ((1 - mean) * 0.5 * (to * to - from * from) - mean * (q(to) ** 3 - q(from) ** 3) / 3);
      }
      from = Math.max(from, b);
    }
    for (let c = 0; c < 3; c++) whole[c]! += width * ((1 - limb[c]!) * 2 * h + limb[c]! * 0.5 * Math.PI * h * h);
  }
  if (!(weight > 0)) return { share: [0, 0, 0], mid: [0, 0] };
  const across = mx / weight, along = my / weight;
  return { share: each(c => seen[c]! / whole[c]!), mid: [along * ax - across * ay, along * ay + across * ax] };
}

/** A star as a point sees it: where it is from the centre of the point's own body, km. */
export interface SourceSeen { at: V3; radiusKm: number; flux: V3; limb: V3; strips: number }
export interface CoverSeen { at: V3; radiusKm: number }
export interface Lit { dir: V3; width: number; light: V3; share: V3 }
export const KM_PER_AU = 149597870.7;

/** The light of one source at a point of a sphere: normal n, radius km. Flux is given at 1 AU; `light` is on a face turned to it.
 * `edge`: sine of the height up to which the ground there hides the sky. */
export function lightAt(n: V3, radiusKm: number, src: SourceSeen, covers: readonly CoverSeen[], edge = 0): Lit {
  const to = each(i => src.at[i]! - n[i]! * radiusKm), d = Math.hypot(...to), s = each(i => to[i]! / d);
  const width = Math.asin(Math.min(src.radiusKm / d, 1)), sinUp = dot(n, s), up = Math.asin(clamp(sinUp, -1, 1)) - Math.asin(edge);
  const full = each(c => src.flux[c]! * (KM_PER_AU / d) ** 2);
  const dark: Lit = { dir: s, width, light: [0, 0, 0], share: [0, 0, 0] };
  if (up <= -width) return dark;
  if (up >= width && !covers.length) return { dir: s, width, light: full, share: [1, 1, 1] };
  const e1 = unit(cross(Math.abs(s[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], s)), e2 = cross(s, e1);
  const discs: SkyDisc[] = [];
  let small: V3 = [0, 0, 0];
  for (const c of covers) {
    const at = each(i => c.at[i]! - n[i]! * radiusKm), dc = Math.hypot(...at);
    if (dc >= d) continue;
    const dir = each(i => at[i]! / dc), tx = dot(dir, e1), ty = dot(dir, e2), t = Math.hypot(tx, ty);
    const off = Math.atan2(t, dot(dir, s)) / width, r = Math.asin(Math.min(c.radiusKm / dc, 1)) / width;
    if (off >= 1 + r) continue;
    const k = off / Math.max(t, 1e-12);
    if (r >= SMALL_COVER) { discs.push({ x: tx * k, y: ty * k, r }); continue; }
    const over = clamp((1 + r - off) / (2 * r), 0, 1), mid = clamp(Math.min(off, (1 + off - r) / 2), 0, 1);
    const mu = Math.sqrt(1 - mid * mid), part = r * r * over * over * (3 - 2 * over);
    small = each(b => small[b]! + part * (1 - src.limb[b]! * (1 - mu)) / (1 - src.limb[b]! / 3));
  }
  const nx = dot(n, e1), ny = dot(n, e2), nt = Math.max(Math.hypot(nx, ny), 1e-12);
  const seen = discShare(discs, { x: nx / nt, y: ny / nt, at: -up / width }, src.limb, src.strips);
  const share = each(c => Math.max(seen.share[c]! - small[c]!, 0));
  return { dir: unit(each(i => s[i]! + width * (e1[i]! * seen.mid[0] + e2[i]! * seen.mid[1]))), width,
    light: each(c => full[c]! * share[c]!), share };
}

function unit(v: V3): V3 { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; }
