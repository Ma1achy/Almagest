import * as det from '../../core/math/det';
import { AGE_EDGES, AGE_GROUPS, galaxy, growthSpeed, haloPath, LAW, newLitPast, type Ask, type Galaxy, type Past } from './galaxy';
import { cosmologyOfCauses } from './ladder';
import { births, gradientShare, type BirthStep } from './returns';
import { BAND_COUNT } from './starlight';

// source: ESTIMATE, Sun's distance over Milky Way scale length
export const COROTATION = 3;
const TYPICAL_GYR = [0.004, 0.035, 0.35, 5] as const;
export const CLUMPED = TYPICAL_GYR.map((t, i) => i === 3 ? 0 : 0.9 * det.exp(-t / 0.045));
const KPC_PER_KMS_GYR = 1.0227;

export interface Group {
  /** Disc light before dust, Lsun per kpc^2 in the r band. */ light: number;
  /** Light-weighted log10 age (yr) and metals (log over solar) of that light. */ logAge: number; metals: number;
    clumped: number;
  /** Turned past the inner edge of the arm, radians, along the rotation inside corotation; its spread; height over the disc's. */ drift: number; spread: number; height: number;
}
export interface Formation {
  galaxy: Galaxy;
  births: BirthStep[];
  /** Spheroid: r light (Lsun), log10 age, metals. */ spheroid: { light: number; logAge: number; metals: number };
    disc: Float64Array;
    ionising: number;
  /** The groups as one exponential each: r light (Lsun), log10 age, metals at the centre and per kpc, scale length (kpc). */
  layers: { light: number; logAge: number; metals: number; slope: number; scale: number }[];
  at(R: number): Group[];
}
export function recall(g: Galaxy): Formation {
  const z = g.satellite ? cosmologyOfCauses(g.causes).redshiftAtAgeGyr(g.infall) : g.z;
  return formation({ name: g.name, path: haloPath(g.halo, z, growthSpeed(g.name), g.causes), t: g.t, infall: g.satellite ? g.infall : undefined, host: g.host });
}

export function formation(ask: Omit<Ask, 'past'>): Formation {
  const past = newLitPast(), g = galaxy({ ...ask, past });
  return arrange(g, past);
}

export function arrange(g: Galaxy, past: Past): Formation {
  const TIMES = past.times, n = past.steps, lit = past.light!, iron = past.iron!, r = 4, now = g.t;
  const share = new Float64Array(n);
  let mass = 0, inside = 0;
  const made = (k: number) => past.rate[k]! * (Math.min(TIMES[k + 1]!, now) - TIMES[k]!) * 1e9 * (1 - LAW.returned);
  for (let k = 0; k < n; k++) { mass += made(k) + past.brought[k]!; inside += made(k) * past.centre[k]! + past.brought[k]!; share[k] = past.centre[k]!; }
  for (let k = 0, left = g.bulge * mass - inside; k < n && left > 0; k++) {
    const free = made(k) * (1 - share[k]!), take = Math.min(left, free);
    if (free > 0) share[k]! += (1 - share[k]!) * take / free;
    left -= take;
  }
  const disc = new Float64Array(AGE_GROUPS * BAND_COUNT);
  const guest = past.guests![r]!;
  let ball = guest, ballAge = guest * 9.95, ballIron = guest * Math.min(-0.3, g.metals - 0.2);
  const parts: number[][][] = Array.from({ length: AGE_GROUPS }, () => []);
  for (let k = 0; k < n; k++) {
    const old = (now - TIMES[k]!) * 1e9, young = Math.max(0, now - TIMES[k + 1]!) * 1e9;
    for (let i = 0; i < AGE_GROUPS; i++) {
      const o = (k * AGE_GROUPS + i) * BAND_COUNT, L = lit[o + r]!;
      if (!L) continue;
      const a = Math.max(young, AGE_EDGES[i]!, 2e6), b = Math.max(1.01 * a, Math.min(old, AGE_EDGES[i + 1]!)), logAge = det.log10(a * b) / 2;
      const s = share[k]!;
      ball += L * s; ballAge += L * s * logAge; ballIron += L * s * iron[k]!;
      for (let q = 0; q < BAND_COUNT; q++) disc[i * BAND_COUNT + q]! += lit[o + q]! * (1 - s);
      if (s < 1) parts[i]!.push([past.disc[k]! * 1.12, L * (1 - s), logAge, iron[k]!]);
    }
  }
  let sum = 0, sumR = 0;
  for (const p of parts) for (const [d, L] of p) { sum += L!; sumR += L! * det.log(d!); }
  const stretch = sum ? g.discScale / det.exp(sumR / sum) : 1;
  const Rd = g.discScale, inner = g.bar ? g.barLength : 0.4 * Rd, corotation = g.bar ? Math.max(1.2 * g.barLength, 0.8 * COROTATION * Rd) : COROTATION * Rd;
  const slopeOf = (i: number) => 1.15 * g.gradient * gradientShare(i);
  const layers = parts.map((p, i) => {
    let L = 0, a = 0, m = 0, h = 0;
    for (const [d, l, age, fe] of p) { L += l!; a += l! * age!; m += l! * fe!; h += l! * det.log(d! * stretch); }
    const scale = L ? det.exp(h / L) : Rd;
    return { light: L, logAge: L ? a / L : [6.6, 7.5, 8.6, 9.7][i]!, metals: (L ? m / L : 0) - slopeOf(i) * 1.678 * Rd, slope: slopeOf(i), scale };
  });
  return {
    galaxy: g, births: births(past, now, 1.12 * stretch), disc, layers, ionising: g.byAge[r]! / g.light.r,
    spheroid: { light: ball, logAge: ball ? ballAge / ball : 10, metals: ball ? ballIron / ball : 0 },
    at(R) {
      const turn = g.speed * KPC_PER_KMS_GYR * (1 / Math.max(R, inner) - 1 / corotation), half = Math.PI / Math.max(1, g.arms);
      return parts.map((p, i) => {
        let light = 0, age = 0, fe = 0;
        for (const [d, L, a, m] of p) { const h = d! * stretch, w = L! * det.exp(-R / h) / (2 * Math.PI * h * h); light += w; age += w * a!; fe += w * m!; }
        const slope = slopeOf(i) * (R - 1.678 * Rd);
        const wander = Math.min(half, 0.10 + Math.abs(turn) * TYPICAL_GYR[i]! * 0.6);
        return {
          light, logAge: light ? age / light : 9, metals: Math.max(-1.5, Math.min(0.4, (light ? fe / light : 0) + slope)), clumped: CLUMPED[i]!,
          drift: Math.sign(turn) * Math.min(0.8 * half, Math.abs(turn) * TYPICAL_GYR[i]!), spread: wander, height: [0.35, 0.45, 0.7, 1][i]!,
        };
      });
    },
  };
}

export const COLUMNS = ['light', 'logAge', 'metals', 'clumped', 'drift', 'spread', 'height'] as const;
/** Row j lies at reach (j / (rows - 1))^2 kpc: closer rows near the centre. */
export interface FormationTable { rows: number; reach: number; data: Float32Array }
export function formationTable(f: Formation, rows = 32, reach = 6 * f.galaxy.discScale): FormationTable {
  const w = COLUMNS.length, data = new Float32Array(rows * AGE_GROUPS * w);
  for (let j = 0; j < rows; j++) f.at(reach * det.whole(j / (rows - 1), 2)).forEach((p, i) => COLUMNS.forEach((c, q) => { data[(j * AGE_GROUPS + i) * w + q] = p[c]; }));
  return { rows, reach, data };
}
