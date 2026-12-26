/**
 * What a blast or a wind runs into, how it went off, and the front that follows: the causes of a remnant's shape
 * (docs/objects/variety.md). Twin of rb_around, rb_blast and rb_push in kinds/remnant/build.wgsl, on a few directions and
 * without the gas field's own clumps, which enter the light as a spread of densities.
 * pc, kyr, km/s, H per cm^3; positions from the explosion.
 */
import { balmerHalpha, blastSpeed, blastRadius } from '../../../../kinds/remnant/laws';
import { shockLines } from '../../../../kinds/remnant/shock';

export type V3 = [number, number, number];
export interface Surroundings {
  /** ln density rises by 1 over 1/slope pc along dir. */
  slope?: { dir: V3; perPc: number };
  /** A dense cloud: ln contrast. */
  cloud?: { at: V3; radius: number; ln: number };
  /** Hole blown by the star's own wind: ln depth, ln excess and thickness (share of the radius) of its wall, length over width. */
  cavity?: { at: V3; radius: number; axis: V3; long: number; depth: number; wall: number; thick: number };
  /** Hole and wall of an older remnant next door. */
  neighbour?: { at: V3; radius: number };
  /** ln energy per direction: a one-sided part (vector) and a pair of jets. */
  lopsided?: V3;
  jets?: { axis: V3; ln: number };
  /** Height above the gas layer's middle and the layer's scale height; used only where the galaxy's gas maps are missing. */
  layer: { z: number; height: number };
  /** Scale of the fine nets (threads, strands), 1 on the mean. */
  grain: number;
}
const { exp, log, log10, sqrt, abs, min, max, cos, sin, PI } = Math;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x: number, a: number, b: number) => min(b, max(a, x));
const step = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const FRONT_DEPTH = 0.06;
/** Gas swept while a front was faster than its neighbours is too hot to cool now: the column falls with its slowing to this power. */
export const FORGET = 4;

/** The nine vec4 of RbJob.around; n: density of the plain gas, pace: pc of this step. */
export function aroundRows(e: Surroundings, n: number, pace: number): number[] {
  const o = [0, 0, 0], v = (a: V3 | undefined, w: number) => [...(a ?? o), w], c = e.cavity;
  return [...v(e.slope?.dir, e.slope?.perPc ?? 0), ...v(e.cloud?.at, e.cloud?.radius ?? 0), e.cloud?.ln ?? 0, c?.depth ?? 0, c?.wall ?? 0, c?.thick ?? 0.1,
    ...v(c?.at, c?.radius ?? 0), ...v(c?.axis, c?.long ?? 1), ...v(e.neighbour?.at, e.neighbour?.radius ?? 0), ...v(e.lopsided, e.jets?.ln ?? 0), ...v(e.jets?.axis, e.grain),
    e.layer.z, e.layer.height, n, pace];
}
export function lnAround(e: Surroundings, p: V3): number {
  const far = (a: V3) => Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
  let l = e.slope ? clamp(dot(e.slope.dir, p) * e.slope.perPc, -3, 3) : 0;
  if (e.cloud) l += e.cloud.ln * (1 - step(0.75, 1.2, far(e.cloud.at) / e.cloud.radius));
  const c = e.cavity;
  if (c) {
    const r = max(far(c.at), 1e-6), m = ((p[0] - c.at[0]) * c.axis[0] + (p[1] - c.at[1]) * c.axis[1] + (p[2] - c.at[2]) * c.axis[2]) / r;
    const x = r / (c.radius * (1 + (c.long - 1) * m * m)), y = (x - 1 - 0.5 * c.thick) / c.thick;
    l = l * step(0.7, 1, x) + c.depth * (1 - step(0.88, 1, x)) + c.wall * exp(-y * y);
  }
  if (e.neighbour) { const x = far(e.neighbour.at) / e.neighbour.radius, y = (x - 1.06) / 0.08; l += -3 * (1 - step(0.88, 1, x)) + 1.6 * exp(-y * y); }
  return l;
}
export const lnBlast = (e: Surroundings, d: V3) => (e.lopsided ? dot(e.lopsided, d) : 0) + (e.jets ? e.jets.ln * exp((abs(dot(e.jets.axis, d)) - 1) / 0.05) : 0);
function layerContrast({ layer }: Surroundings) {
  const height = max(layer.height, 1);
  const at = (z: number) => -2 * log(Math.cosh(clamp(z / height, -20, 20)));
  const origin = at(layer.z);
  return (z: number) => at(layer.z + z) - origin;
}

const sphere = (n: number): V3[] => Array.from({ length: n }, (_, i) => { const z = 1 - (2 * i + 1) / n, a = 2.39996323 * i, r = sqrt(1 - z * z); return [r * cos(a), r * sin(a), z]; });
/** Directions a front is followed on: SECTORS for a map, FEW for a whole population. */
export const SECTORS = sphere(128), FEW = sphere(40);

export interface Front { radius: number; speed: number; r: Float64Array; ln: Float64Array; v: Float64Array; column: Float64Array }
/** The front at age t: sectors driven by one even pressure E / V, never faster than the ejecta, slower once cooled. */
export function carryFront(e: Surroundings, t: number, n: number, E: number, M: number, dirs = SECTORS): Front {
  const k = dirs.length, r = new Float64Array(k), v = new Float64Array(k), ln = new Float64Array(k), col = new Float64Array(k), cool = new Float64Array(k), f = dirs.map(d => exp(lnBlast(e, d)));
  const mean = f.reduce((s, x) => s + x, 0) / k, free = 1.0227e-3 * sqrt(10 * E * 1e51 / (3 * M * 1.989e33)) / 1e5;   // pc per kyr
  const weights = f.map(x => sqrt(x / mean)), contrast = layerContrast(e);
  const p: V3 = [0, 0, 0];
  r.fill(max(1e-3, free * min(t, 0.02)));
  for (let i = 0; i < k; i++) col[i] = r[i]! / 3;
  let now = min(t, 0.02);
  while (now < t) {
    let V = 0, lost = 0;
    for (let i = 0; i < k; i++) { V += r[i]! ** 3; if (cool[i]) lost += 1 / k; }
    const R = Math.cbrt(V / k), push = 22.36 * sqrt(E * (1 - 0.7 * lost) / n) * R ** -1.5;
    let top = 1e-9;
    for (let i = 0; i < k; i++) {
      const d = dirs[i]!, distance = r[i]!;
      p[0] = d[0] * distance; p[1] = d[1] * distance; p[2] = d[2] * distance;
      ln[i] = clamp(lnAround(e, p) + contrast(p[2]), -6, 7);
      const q = weights[i]!, a = push * q * exp(-0.5 * ln[i]!), b = free * q;
      v[i] = a * b / sqrt(a * a + b * b) * (cool[i] ? cool[i]! / r[i]! : 1);
      top = max(top, v[i]! / r[i]!);
    }
    const dt = min(t - now, (k > 64 ? 0.04 : 0.08) / top);
    for (let i = 0; i < k; i++) {
      const dr = v[i]! * dt, a = r[i]! / (r[i]! + dr);
      col[i] = col[i]! * a * a + exp(ln[i]!) * dr; r[i]! += dr;
      if (!cool[i] && cooled(col[i]! * n, v[i]! * 977.8) > 0) cool[i] = r[i]!;
    }
    now += dt;
  }
  const avg = (x: Float64Array) => x.reduce((s, y) => s + y, 0) / k;
  return { radius: avg(r), speed: avg(v) * 977.8, r, ln, v: v.map(x => x * 977.8), column: col };
}
/** log10 of swept column (pc x cm^-3) over what a shock of v km/s needs to cool; 0 where a shell forms in even gas. */
export const cooled = (column: number, v: number) => log10(max(column, 1e-6)) + 0.39 - 4.2 * log10(max(v / 100, 0.05));

/**
 * The build's own front, without clumps: pace of every step (pc for a front in the plain gas) that keeps the mean radius
 * on R 4^(s/steps - 1), and the state it ends in.
 */
export function paces(e: Surroundings, R: number, steps: number, stretch = 0, axis: V3 = [0, 0, 1], dirs = SECTORS) {
  const k = dirs.length, r = new Float64Array(k).fill(R / 4), v = new Float64Array(k).fill(1), ln = new Float64Array(k), col = new Float64Array(k).fill(R / 12), out: number[] = [];
  const contrast = layerContrast(e);
  const gain = dirs.map(d => 1 + stretch * (1.5 * dot(d, axis) * dot(d, axis) - 0.5));
  const blast = dirs.map(d => lnBlast(e, d));
  const density = new Float64Array(k), eq = new Float64Array(k), next = new Float64Array(k), p: V3 = [0, 0, 0];
  for (let s = 0; s < steps; s++) {
    const want = R * 4 ** ((s + 1) / steps - 1);
    let radii = 0, speeds = 0;
    for (let i = 0; i < k; i++) {
      const d = dirs[i]!, distance = r[i]!;
      radii += distance; speeds += v[i]!;
      p[0] = d[0] * distance; p[1] = d[1] * distance; p[2] = d[2] * distance;
      density[i] = clamp(lnAround(e, p) + contrast(p[2]), -5, 7);
      eq[i] = clamp(exp(0.5 * (blast[i]! - density[i]!)) * gain[i]!, 0.04, 6);
    }
    const advance = want - radii / k;
    let pace = advance / (speeds / k);
    for (let q = 0; q < 2; q++) {
      speeds = 0;
      for (let i = 0; i < k; i++) {
        const x = v[i]!;
        next[i] = s ? x + (1 - exp(-pace * x / (FRONT_DEPTH * r[i]!))) * (eq[i]! - x) : eq[i]!;
        speeds += next[i]!;
      }
      pace = max(1e-6, advance / (speeds / k));
    }
    for (let i = 0; i < k; i++) {
      const w = s ? 1 - exp(-pace * v[i]! / (FRONT_DEPTH * r[i]!)) : 1, g = density[i]!, dr = next[i]! * pace, a = r[i]! / (r[i]! + dr);
      ln[i] = ln[i]! + w * (g - ln[i]!);
      col[i] = (s ? col[i]! * a * a * min(1, next[i]! / v[i]!) ** FORGET : r[i]! / 3 * exp(g)) + dr * exp(g); r[i]! += dr;
    }
    v.set(next); out.push(pace);
  }
  return { paces: out, r, v, ln, column: col };
}

/**
 * H-alpha, [O III] 5007, [N II] pair, [S II] pair with [O I], erg/s, and the share of directions that have cooled,
 * for a front of mean speed V in gas n. nitrogen: over the shock table's own.
 */
export function sectorLight(e: Surroundings, R: number, V: number, n: number, soft: number, steps = 32, dirs = SECTORS, nitrogen = 1) {
  const s = paces(e, R, steps, 0, [0, 0, 1], dirs), mean = s.v.reduce((a, x) => a + x, 0) / dirs.length, area = 4 * PI * 3.0857e18 ** 2;
  let ha = 0, o3 = 0, n2 = 0, s2 = 0, share = 0, fast = 0;
  // Clumps of the gas field: ln density spread of 1.1 times soft, by three-point quadrature.
  for (const [z, w] of [[-1.732, 1 / 6], [0, 2 / 3], [1.732, 1 / 6]] as const) for (let i = 0; i < dirs.length; i++) {
    const g = min(6, s.ln[i]! + 1.1 * soft * z), v = V / mean * s.v[i]! * exp(-0.55 * soft * z), v7 = v / 100, N = n * exp(g), a = w / dirs.length * area * s.r[i]! ** 2;
    const x = cooled(n * s.column[i]! * exp(1.1 * soft * z), v), hb = 7.44e-6 * v7 ** 2.41 * N * step(0.5, 0.75, v7), k = shockLines(v, x);   // slower shocks no longer show [A]
    ha += a * hb * k.ha; o3 += a * hb * k.o3; n2 += a * hb * nitrogen * k.n2; s2 += a * hb * k.s2;
    fast += a * balmerHalpha(v, 0.15 * N) * step(1.5, 2.5, v7);
    share += w / dirs.length * step(-0.1, 0.4, x) * step(0.4, 0.7, v7);
  }
  return { ha: ha + fast, o3, n2, s2, fast, share };
}
/** Even gas, for tests: the law this must fall back to. */
export const evenGas = (t: number, n: number, E = 1, M = 1.4) => ({ radius: blastRadius(t, n, E, M), speed: blastSpeed(t, n, E, M) });
