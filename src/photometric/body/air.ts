/**
 * The air of a sphere: gas and dust in still shells, per unit of starlight, so that no table holds a star's size, strength or
 * direction (docs/planet-architecture.md 2.9). Single scattering is marched in body/air.wgsl; what is scattered more often is
 * taken as even in all directions and summed as a series (Hillaire 2020). Dust throws half its light forward in a narrow
 * peak: for all but the glow about a sun that part counts as never scattered (delta scaling, Wiscombe 1977).
 */
import { WATER_ROWS } from './living/water';
import { Table } from '../../engine/table';
import type { Bands } from './frame';
import type { V3 } from './light';
import { atOnce } from '../slices';

export interface Air {
  pressurePa: number; temperatureK: number; molarKg: number;
  /** Rayleigh cross-section of a molecule at 0.55 um, m2. */
  rayleighM2: number;
  /** Grains: optical depth at 0.55 um over level ground, effective radius (um) and variance of a gamma distribution, refractive index, its imaginary part by wavelength. */
  dust: { depth: number; radiusUm: number; variance: number; index: number; absorbs: readonly (readonly [um: number, k: number])[] };
}
/** Dust as over Mars in a clear season. Absorption: the shape of Wolff et al. 2009, by hand (PRIOR). CO2: 1.15e-30 m2, near Sneep and Ubachs 2005 (PRIOR). */
export const thinAir: Air = { pressurePa: 700, temperatureK: 215, molarKg: 0.0433, rayleighM2: 1.15e-30,
  dust: { depth: 0.4, radiusUm: 1.5, variance: 0.3, index: 1.5, absorbs: [[0.38, 0.0145], [0.44, 0.0095], [0.5, 0.006], [0.55, 0.004], [0.6, 0.0024], [0.67, 0.0014], [0.75, 0.0011], [1, 0.001]] } };
/** Beyond this the bands and glow of gas and dust rule, which are not known here: no air is drawn. */
const LONGEST_UM = 3;

const mixed = (t: Air['dust']['absorbs'], x: number): number => {
  if (x <= t[0]![0]) return t[0]![1];
  const i = t.findIndex(p => p[0] >= x);
  if (i < 0) return t[t.length - 1]![1];
  const [a, b] = [t[i - 1]!, t[i]!];
  return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
};

/** A sphere in light (Mie 1908, after Bohren and Huffman's BHMIE): efficiencies, and the light sent to each cosine, whose mean over the sphere is `scatter`. */
export function mie(x: number, n: number, k: number, cosines: ArrayLike<number>): { extinction: number; scatter: number; to: Float64Array } {
  const stop = Math.ceil(x + 4 * x ** (1 / 3) + 2), top = Math.ceil(Math.max(stop, x * Math.hypot(n, k)) + 16);
  // Logarithmic derivative in the sphere, downward: D(j - 1) = j / y - 1 / (D(j) + j / y), y = (n + i k) x.
  const mm = n * n + k * k, ir = n / (x * mm), ii = -k / (x * mm), dr = new Float64Array(top + 1), di = new Float64Array(top + 1);
  for (let j = top; j > 0; j--) {
    const a = j * ir, b = j * ii, p = dr[j]! + a, q = di[j]! + b, s = p * p + q * q;
    dr[j - 1] = a - p / s; di[j - 1] = b + q / s;
  }
  const m = cosines.length, s1r = new Float64Array(m), s1i = new Float64Array(m), s2r = new Float64Array(m), s2i = new Float64Array(m), pi0 = new Float64Array(m), pi1 = new Float64Array(m).fill(1);
  let psi0 = Math.cos(x), psi1 = Math.sin(x), chi0 = -Math.sin(x), chi1 = Math.cos(x), ext = 0, sca = 0;
  for (let j = 1; j <= stop; j++) {
    const psi = (2 * j - 1) * psi1 / x - psi0, chi = (2 * j - 1) * chi1 / x - chi0;
    // ((r + i q + j / x) psi - psi1) / ((r + i q + j / x) xi - xi1), xi = psi - i chi
    const coefficient = (r: number, q: number) => {
      const p = r + j / x, a = p * psi - psi1, b = q * psi, c = a + q * chi, d = b - p * chi + chi1, s = c * c + d * d;
      return [(a * c + b * d) / s, (b * c - a * d) / s] as const;
    };
    const Dr = dr[j]!, Di = di[j]!, [ar, ai] = coefficient((Dr * n + Di * k) / mm, (Di * n - Dr * k) / mm), [br, bi] = coefficient(Dr * n - Di * k, Dr * k + Di * n);
    ext += (2 * j + 1) * (ar + br); sca += (2 * j + 1) * (ar * ar + ai * ai + br * br + bi * bi);
    const w = (2 * j + 1) / (j * (j + 1));
    for (let q = 0; q < m; q++) {
      const mu = cosines[q]!, p = pi1[q]!, tau = j * mu * p - (j + 1) * pi0[q]!;
      s1r[q]! += w * (ar * p + br * tau); s1i[q]! += w * (ai * p + bi * tau); s2r[q]! += w * (ar * tau + br * p); s2i[q]! += w * (ai * tau + bi * p);
      pi1[q] = ((2 * j + 1) * mu * p - (j + 1) * pi0[q]!) / j; pi0[q] = p;
    }
    psi0 = psi1; psi1 = psi; chi0 = chi1; chi1 = chi;
  }
  return { extinction: 2 / (x * x) * ext, scatter: 2 / (x * x) * sca, to: s1r.map((v, q) => 2 * (v * v + s1i[q]! ** 2 + s2r[q]! ** 2 + s2i[q]! ** 2) / (x * x)) };
}

export const ANGLES = 96;
const ANGLE = Float64Array.from({ length: ANGLES }, (_, i) => Math.PI * (i / (ANGLES - 1)) ** 2), COS = ANGLE.map(Math.cos);
/** Solid angle of the ring that stands for each angle. */
const RING = ANGLE.map((_, i) => 2 * Math.PI * (Math.cos((ANGLE[Math.max(i - 1, 0)]! + ANGLE[i]!) / 2) - Math.cos((ANGLE[i]! + ANGLE[Math.min(i + 1, ANGLES - 1)]!) / 2)));

/** Sizes of grain in the sum. A grain of one size throws rings of light and dark, at other angles for each colour: with 28 sizes they stayed (a fifth of the light), as green and red bands round the sun. With 400 they are under .5 %. */
const SIZES = 400;
/** Of grains of one gamma distribution: extinction and scattering for each unit of cross-section, and the share of the scattered light sent to each angle, per steradian. */
export function grains(d: Air['dust'], um: number): { extinction: number; scatter: number; phase: Float64Array } {
  const k = mixed(d.absorbs, um), phase = new Float64Array(ANGLES), a = d.radiusUm, b = d.variance, N = SIZES;
  let ext = 0, sca = 0, area = 0;
  for (let i = 0; i < N; i++) {
    const r = a * 0.04 * 125 ** (i / (N - 1)), w = r ** ((1 - 3 * b) / b + 3) * Math.exp(-r / (a * b)), one = mie(2 * Math.PI * r / um, d.index, k, COS);
    ext += w * one.extinction; sca += w * one.scatter; area += w;
    one.to.forEach((v, q) => { phase[q]! += w * v; });
  }
  const sum = phase.reduce((s, v, q) => s + v * RING[q]!, 0);
  return { extinction: ext / area, scatter: sca / area, phase: phase.map(v => v / sum) };
}

/** What a channel sees of the air at the height of level ground, per metre. `peak`: share of the dust's scattered light that counts as not scattered. */
export interface Channel { gas: number; dust: number; scatter: number; phase: Float64Array; peak: number }
export const gasScaleM = (a: Air, gravity: number) => 8.314462618 * a.temperatureK / (a.molarKg * gravity);
/** Density of dust over that at the ground: mixed with the gas, thinning out above (Conrath 1975, nu = 0.03). */
export const dustAt = (h: number, scale: number) => Math.exp(-h / scale + 0.03 * (1 - Math.exp(Math.max(h, 0) / scale)));

export const channelsOf = (a: Air, gravity: number, bands: Bands, longest?: number): Channel[] => atOnce(channelSteps(a, gravity, bands, longest));
function* channelSteps(a: Air, gravity: number, bands: Bands, longest = LONGEST_UM): Generator<void, Channel[]> {
  const H = gasScaleM(a, gravity), base = grains(a.dust, 0.55).extinction, n = a.pressurePa / (1.380649e-23 * a.temperatureK);
  let column = 0;
  for (let h = 50; h < 12 * H; h += 100) column += 100 * dustAt(h, H);
  const made: Channel[] = [];
  for (const list of bands.channels) {
    const out: Channel = { gas: 0, dust: 0, scatter: 0, phase: new Float64Array(ANGLES), peak: 0 };
    let all = 0;
    for (const [seen, w] of list) {
      const um = seen / (1 + bands.z);
      all += w;
      if (um > longest || !(w > 0)) continue;
      yield;
      const g = grains(a.dust, um), e = a.dust.depth / column / base;
      out.gas += w * n * a.rayleighM2 * (0.55 / um) ** 4.08; out.dust += w * e * g.extinction; out.scatter += w * e * g.scatter;
      g.phase.forEach((v, q) => { out.phase[q]! += w * e * g.scatter * v; });
    }
    if (out.scatter > 0) for (let q = 0; q < ANGLES; q++) out.phase[q]! /= out.scatter;
    if (all > 0) { out.gas /= all; out.dust /= all; out.scatter /= all; }
    out.peak = out.phase.reduce((s, v, q) => s + v * RING[q]! * (1.5 * COS[q]! ** 2 - 0.5), 0);
    made.push(out);
  }
  return made;
}

/** Tables over height and the sun's height; sizes as in body/air.wgsl. */
export const DEPTH = [32, 96] as const, LATER = [12, 32] as const, SKY = [6, 48] as const;
const TOP_SCALES = 8;
/** Most bodies of mist at once, and rows of each. */
export const MOST_MIST = 64, MIST_BODY = 6;
/** Most small lamps of things at once: a place and width, a light in the bands (surface/lamps.ts). */
export const MOST_LAMPS = 256;
/** Struct AirData of body/air.wgsl. */
export const AirRows = new Table('AIR', {
  head: ['body:u32', 'top', 'scale', 'low'], gas: ['r', 'g', 'b'], dust: ['r', 'g', 'b'], scatter: ['r', 'g', 'b'], taken: ['r', 'g', 'b'], ground: ['r', 'g', 'b'],
  phase: ANGLES, depth: DEPTH[0] * DEPTH[1], later: LATER[0] * LATER[1], sky: SKY[0] * SKY[1],
  // Falling water and cloud of things, written apart from the tables (body/mist.wgsl, src/engine/surface/mist.ts).
  mist: ['count', 'seconds', 'lamps'], mists: MOST_MIST * MIST_BODY, lamps: 2 * MOST_LAMPS,
  // The light in the sea for an eye under it (living/water.ts); all 0 until one is.
  water: WATER_ROWS,
} as const);
export const DEPTHS = AirRows.float('depth'), LATERS = AirRows.float('later'), SKIES = AirRows.float('sky'), /** Of the tables alone; the list of mist begins there. */ AIR_FLOATS = AirRows.float('mist'), WATER_AT = AirRows.float('water'), AIR_BYTES = 16 * AirRows.rows;
const PHASES = AirRows.float('phase'), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! });
/** Lowest ground the tables reach, m. */
const LOW_M = -9000;
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);

/** The tables over black ground, and what each value gains for every unit of light the ground sends back: they follow it in a straight line. */
export interface AirParts { black: Float32Array; gain: Float32Array }
export function airOver({ black, gain }: AirParts, ground: V3): Float32Array<ArrayBuffer> {
  const out = new Float32Array(black);
  out.set(ground, AirRows.float('ground'));
  for (let i = LATERS; i < AIR_FLOATS; i++) if (i % 4 < 3) out[i]! += ground[i % 4]! * gain[i - LATERS]!;
  return out;
}
/** What air.wgsl `air_sun` and `air_sky` read from these tables: the share of a sun's light that comes through to a height, and what a white card gets back of the whole sky, both against the sun's above the air. km; the sine of its height. */
export function lightAt(t: Float32Array, radiusKm: number, h: number, mu: number): { sun: V3; sky: V3 } {
  const HEAD = AirRows.float('head'), top = t[HEAD + 1]!, scale = t[HEAD + 2]!, under = t[HEAD + 3]!, low = radiusKm + under, r = Math.max(radiusKm + h, low), e = -Math.sqrt(Math.max(1 - (low / r) ** 2, 0));
  const read = (o: number, [n, m]: readonly [number, number], y: number, x: number) => { const i = Math.min(Math.floor(y), n - 2), j = Math.min(Math.floor(x), m - 2), a = y - i, b = x - j, p = o + 4 * (i * m + j), q = p + 4 * m; return [0, 1, 2].map(c => (t[p + c]! * (1 - b) + t[p + 4 + c]! * b) * (1 - a) + (t[q + c]! * (1 - b) + t[q + 4 + c]! * b) * a) as V3; };
  const over = mu >= -Math.sqrt(Math.max(1 - (radiusKm / Math.max(r, radiusKm)) ** 2, 0)) - .005;
  const depth = read(DEPTHS, DEPTH, Math.sqrt(clamp((r - low) / (top - under), 0, 1)) * (DEPTH[0] - 1), Math.sqrt(clamp((mu - e) / (1 - e), 0, 1)) * (DEPTH[1] - 1)), sky = read(SKIES, SKY, clamp(h / (3 * scale), 0, 1) * (SKY[0] - 1), clamp((mu + .3) / 1.3, 0, 1) * (SKY[1] - 1));
  return { sun: depth.map(x => over ? Math.exp(-x) : 0) as V3, sky };
}
/** The buffer of body/air.wgsl; `longest`: um up to which gas and grains scatter, for air whose own glow is known (living/gas.ts). Its first word, the sphere's row, is left out. Lengths in km. */
export const airTables = (a: Air, radiusM: number, gravity: number, bands: Bands, ground: V3, longest?: number) => airOver(atOnce(airSteps(a, radiusM, gravity, bands, longest)), ground);
export function* airSteps(a: Air, radiusM: number, gravity: number, bands: Bands, longest?: number): Generator<void, AirParts> {
  const gain = new Float32Array(AIR_FLOATS - LATERS), C = yield* channelSteps(a, gravity, bands, longest), H = gasScaleM(a, gravity) / 1e3, R = radiusM / 1e3, low = R + LOW_M / 1e3, top = TOP_SCALES * H, out = new Float32Array(AIR_FLOATS);
  const per = (f: (c: Channel) => number) => C.map(c => 1e3 * f(c)), gas = per(c => c.gas), taken = per(c => c.dust - c.peak * c.scatter), sent = per(c => (1 - c.peak) * c.scatter);
  AirRows.writeSome({ head: { body: 0, top, scale: H, low: LOW_M / 1e3 }, gas: rgb(gas), dust: rgb(per(c => c.dust)), scatter: rgb(per(c => c.scatter)), taken: rgb(taken) }, out);
  yield;
  for (let q = 0; q < ANGLES; q++) C.forEach((c, i) => { out[PHASES + 4 * q + i] = c.phase[q]!; });
  const dust = (h: number) => dustAt(h, H), edge = (r: number) => -Math.sqrt(Math.max(1 - (low / r) ** 2, 0));
  const leaves = (r: number, mu: number) => -r * mu + Math.sqrt(Math.max(r * r * (mu * mu - 1) + (R + top) ** 2, 0));
  // Depth to space from any height, towards cosines crowded at the horizon.
  for (let i = 0; i < DEPTH[0]; i++) for (let j = 0; j < DEPTH[1]; j++) {
    if (!(j & 31)) yield;
    const r = low + (R + top - low) * (i / (DEPTH[0] - 1)) ** 2, e = edge(r), mu = e + (1 - e) * (j / (DEPTH[1] - 1)) ** 2, far = leaves(r, mu), N = 160;
    let g = 0, d = 0;
    for (let s = 0; s < N; s++) {
      const x = (s + 0.5) / N, t = far * x * x, h = Math.sqrt(r * r + t * t + 2 * r * t * mu) - R, w = 2 * x * far / N;
      g += w * Math.exp(-h / H); d += w * dust(h);
    }
    for (let c = 0; c < 3; c++) out[DEPTHS + 4 * (i * DEPTH[1] + j) + c] = gas[c]! * g + taken[c]! * d;
  }
  const A = [0, 0, 0], B = [0, 0, 0], BG = [0, 0, 0];
  const read = (o: number, [n, m]: readonly [number, number], y: number, x: number, to: number[], out: Float32Array) => {
    const i = Math.min(Math.floor(y), n - 2), j = Math.min(Math.floor(x), m - 2), a = y - i, b = x - j, p = o + 4 * (i * m + j), q = p + 4 * m;
    for (let c = 0; c < 3; c++) to[c] = (out[p + c]! * (1 - b) + out[p + 4 + c]! * b) * (1 - a) + (out[q + c]! * (1 - b) + out[q + 4 + c]! * b) * a;
  };
  /** Light of the sun that comes through to radius r, none where the ground is in the way. */
  const beam = (r: number, mu: number) => {
    if (mu < -Math.sqrt(Math.max(1 - (R / Math.max(r, R)) ** 2, 0))) { A.fill(0); return; }
    const e = edge(r);
    read(DEPTHS, DEPTH, Math.sqrt(clamp((r - low) / (R + top - low), 0, 1)) * (DEPTH[0] - 1), Math.sqrt(clamp((mu - e) / (1 - e), 0, 1)) * (DEPTH[1] - 1), A, out);
    for (let c = 0; c < 3; c++) A[c] = Math.exp(-A[c]!);
  };
  const later = (r: number, mu: number) => {
    const y = Math.sqrt(clamp((r - R) / top, 0, 1)) * (LATER[0] - 1), x = clamp((mu + 0.4) / 1.4, 0, 1) * (LATER[1] - 1);
    read(LATERS, LATER, y, x, B, out); read(0, LATER, y, x, BG, gain);
  };
  // Light along one way: from first scattering alone, with an even phase, or for the `sky` with the dust's own and all later light; and the share of an even light that comes back to it. G: what L gains with the ground.
  const L = [0, 0, 0], G = [0, 0, 0], F = [0, 0, 0];
  const along = (r: number, up: number, sun: number, across: number, sky: boolean) => {
    L.fill(0); G.fill(0); F.fill(0);
    const drop = r * r * (up * up - 1) + R * R, meets = up < 0 && drop > 0, far = meets ? -r * up - Math.sqrt(drop) : leaves(r, up), T = [1, 1, 1], steps = 14;
    const mu = up * sun + Math.sqrt(Math.max((1 - up * up) * (1 - sun * sun), 0)) * across, q = Math.min(Math.sqrt(Math.acos(clamp(mu, -1, 1)) / Math.PI) * (ANGLES - 1), ANGLES - 1.001), q0 = Math.floor(q);
    for (let s = 0; s < steps; s++) {
      const x = (s + 0.5) / steps, t = far * x * x, dt = 2 * x * far / steps, z = Math.sqrt(r * r + t * t + 2 * r * t * up), h = z - R, ms = (r * sun + t * mu) / z, g = Math.exp(-h / H), d = dust(h);
      beam(z, ms); if (sky) later(z, ms);
      for (let c = 0; c < 3; c++) {
        const S = gas[c]! * g + sent[c]! * d, e = gas[c]! * g + taken[c]! * d, a = Math.exp(-e * dt), w = T[c]! * (e > 1e-12 ? (1 - a) / e : dt), P = C[c]!.phase;
        // The peak is out of the phase: what is left is held to three times an even light.
        const p = sky ? gas[c]! * g * 3 / (16 * Math.PI) * (1 + mu * mu) + sent[c]! * d * Math.min(P[q0]! + (P[q0 + 1]! - P[q0]!) * (q - q0), 3 / (4 * Math.PI)) : S / (4 * Math.PI);
        L[c]! += w * (p * A[c]! + (sky ? S * B[c]! : 0)); if (sky) G[c]! += w * S * BG[c]!; F[c]! += w * S; T[c]! *= a;
      }
    }
    if (meets) { const ms = (r * sun + far * mu) / R; beam(R, ms); for (let c = 0; c < 3; c++) G[c]! += T[c]! / Math.PI * A[c]! * Math.max(ms, 0); }
  };
  const TILTS = 10, TURNS = 6;
  for (let i = 0; i < LATER[0]; i++) for (let j = 0; j < LATER[1]; j++) {
    const r = R + 1e-3 + (top - 2e-3) * (i / (LATER[0] - 1)) ** 2, sun = -0.4 + 1.4 * j / (LATER[1] - 1), sum = [0, 0, 0], more = [0, 0, 0], back = [0, 0, 0];
    if (!(j & 7)) yield;
    for (let a = 0; a < TILTS; a++) for (let b = 0; b < TURNS; b++) {
      along(r, -1 + 2 * (a + 0.5) / TILTS, sun, Math.cos(Math.PI * (b + 0.5) / TURNS), false);
      for (let c = 0; c < 3; c++) { sum[c]! += L[c]! / (TILTS * TURNS); more[c]! += G[c]! / (TILTS * TURNS); back[c]! += F[c]! / (TILTS * TURNS); }
    }
    for (let c = 0; c < 3; c++) { const o = 4 * (i * LATER[1] + j) + c, all = Math.max(1 - back[c]!, 0.05); out[LATERS + o] = sum[c]! / all; gain[o] = more[c]! / all; }
  }
  // Light of the whole sky on level ground.
  for (let i = 0; i < SKY[0]; i++) for (let j = 0; j < SKY[1]; j++) {
    const r = R + 1e-3 + 3 * H * i / (SKY[0] - 1), sun = -0.3 + 1.3 * j / (SKY[1] - 1);
    if (!(j & 7)) yield;
    for (let a = 0; a < 8; a++) for (let b = 0; b < 10; b++) {
      along(r, Math.sqrt((a + 0.5) / 8), sun, Math.cos(Math.PI * (b + 0.5) / 10), true);
      for (let c = 0; c < 3; c++) { const o = SKIES + 4 * (i * SKY[1] + j) + c; out[o]! += L[c]! * Math.PI / 80; gain[o - LATERS]! += G[c]! * Math.PI / 80; }
    }
  }
  return { black: out, gain };
}
