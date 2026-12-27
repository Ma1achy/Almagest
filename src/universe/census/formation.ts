// Where a galaxy's light of each age comes from: one function of name, age and radius.
//
//   formation(ask, R)       light and place of four age groups at radius R (kpc)
//   formationTable(ask)     the same at set radii, as floats a renderer can take
//
// Age groups (AGE_EDGES): under 10 Myr, 10 to 100, 100 to 1000, older. The history
// is the record's own, so the groups add up to the record's light in every band.
// Places: the youngest sit in clumps on the inner edge of the arms with the gas they
// ionise; the next have drifted on by the difference between the turning of the disc
// and of the pattern; from 100 Myr the drift is wound up and only a broad wake is left.
import * as det from '../det';
import { AGE_EDGES, AGE_GROUPS, galaxy, growthSpeed, haloPath, LAW, newLitPast, TIMES, type Ask, type Galaxy, type Past } from './galaxy';
import { redshiftAt } from './cosmos';
import { births, gradientShare, type BirthStep } from './returns';
import { NB } from './starlight';

/** Rigid turning of the arms: they keep step with the disc at this many scale lengths. PRIOR: the Sun's distance over the Milky Way's scale length. */
export const COROTATION = 3;
/** Typical age of a group's light, Gyr: middle of its light at a steady rate. */
const TYPICAL = [0.004, 0.035, 0.35, 5] as const;
/** Share of a group still in clumps. Birth groups thin out within some 30 Myr and are gone by a few hundred. */
export const CLUMPED = TYPICAL.map((t, i) => i === 3 ? 0 : 0.9 * det.exp(-t / 0.045));
const KPC_PER_KMS_GYR = 1.0227;

export interface Group {
  /** Disc light before dust, Lsun per kpc^2 in the r band. */ light: number;
  /** Light-weighted log10 age (yr) and metals (log over solar) of that light. */ logAge: number; metals: number;
  /** Share in clumps; the rest is smooth. */ clumped: number;
  /** Turned past the inner edge of the arm, radians, along the rotation inside corotation; its spread; height over the disc's. */ drift: number; spread: number; height: number;
}
export interface Formation {
  galaxy: Galaxy;
  births: BirthStep[];
  /** Spheroid: r light (Lsun), log10 age, metals. */ spheroid: { light: number; logAge: number; metals: number };
  /** Light of each group in the disc, all radii, by band: AGE_GROUPS rows of NB. */ disc: Float64Array;
  /** Hydrogen-ionising share: r light under 10 Myr over all. */ ionising: number;
  /** The groups as one exponential each: r light (Lsun), log10 age, metals at the centre and per kpc, scale length (kpc). */
  layers: { light: number; logAge: number; metals: number; slope: number; scale: number }[];
  at(R: number): Group[];
}
/** The past of a record made from the closed growth law: asked again by its own name. Trees of your own: call `formation`. */
export function recall(g: Galaxy): Formation {
  const z = g.satellite ? redshiftAt(g.infall) : g.z;
  return formation({ name: g.name, path: haloPath(g.halo, z, growthSpeed(g.name), g.causes), t: g.t, infall: g.satellite ? g.infall : undefined, host: g.host });
}

/** Light of the four groups, and where they lie. */
export function formation(ask: Omit<Ask, 'past'>): Formation {
  const past = newLitPast(), g = galaxy({ ...ask, past });
  return arrange(g, past);
}

export function arrange(g: Galaxy, past: Past): Formation {
  const n = past.steps, lit = past.light!, iron = past.iron!, r = 4, now = g.t;
  // The record's spheroid holds more than was born in the centre: mergers threw the rest in, oldest first.
  const share = new Float64Array(n);
  let mass = 0, inside = 0;
  const made = (k: number) => past.rate[k]! * (Math.min(TIMES[k + 1]!, now) - TIMES[k]!) * 1e9 * (1 - LAW.returned);
  for (let k = 0; k < n; k++) { mass += made(k) + past.brought[k]!; inside += made(k) * past.centre[k]! + past.brought[k]!; share[k] = past.centre[k]!; }
  for (let k = 0, left = g.bulge * mass - inside; k < n && left > 0; k++) {
    const free = made(k) * (1 - share[k]!), take = Math.min(left, free);
    if (free > 0) share[k]! += (1 - share[k]!) * take / free;
    left -= take;
  }
  const disc = new Float64Array(AGE_GROUPS * NB);
  const guest = past.guests![r]!;
  let ball = guest, ballAge = guest * 9.95, ballIron = guest * Math.min(-0.3, g.metals - 0.2);
  // [scale, r light, log age, metals] of each step and group that shines
  const parts: number[][][] = Array.from({ length: AGE_GROUPS }, () => []);
  for (let k = 0; k < n; k++) {
    const old = (now - TIMES[k]!) * 1e9, young = Math.max(0, now - TIMES[k + 1]!) * 1e9;
    for (let i = 0; i < AGE_GROUPS; i++) {
      const o = (k * AGE_GROUPS + i) * NB, L = lit[o + r]!;
      if (!L) continue;
      const a = Math.max(young, AGE_EDGES[i]!, 2e6), b = Math.max(1.01 * a, Math.min(old, AGE_EDGES[i + 1]!)), logAge = det.log10(a * b) / 2;
      const s = share[k]!;
      ball += L * s; ballAge += L * s * logAge; ballIron += L * s * iron[k]!;
      for (let q = 0; q < NB; q++) disc[i * NB + q]! += lit[o + q]! * (1 - s);
      // stars move outward a little with time (as the record's scale does)
      if (s < 1) parts[i]!.push([past.disc[k]! * 1.12, L * (1 - s), logAge, iron[k]!]);
    }
  }
  // the layers together keep the record's scale length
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
        // older stars have wandered, so their gradient is flatter
        const slope = slopeOf(i) * (R - 1.678 * Rd);
        const wander = Math.min(half, 0.10 + Math.abs(turn) * TYPICAL[i]! * 0.6);
        return {
          light, logAge: light ? age / light : 9, metals: Math.max(-1.5, Math.min(0.4, (light ? fe / light : 0) + slope)), clumped: CLUMPED[i]!,
          drift: Math.sign(turn) * Math.min(0.8 * half, Math.abs(turn) * TYPICAL[i]!), spread: wander, height: [0.35, 0.45, 0.7, 1][i]!,
        };
      });
    },
  };
}

/** Columns of one group in the table; four groups a row, rows from the centre out to `reach`. */
export const COLUMNS = ['light', 'logAge', 'metals', 'clumped', 'drift', 'spread', 'height'] as const;
/** Row j lies at reach (j / (rows - 1))^2 kpc: closer rows near the centre. */
export interface FormationTable { rows: number; reach: number; data: Float32Array }
/** Read between them by straight lines (light by its logarithm: exact for one exponential). */
export function formationTable(f: Formation, rows = 32, reach = 6 * f.galaxy.discScale): FormationTable {
  const w = COLUMNS.length, data = new Float32Array(rows * AGE_GROUPS * w);
  for (let j = 0; j < rows; j++) f.at(reach * (j / (rows - 1)) ** 2).forEach((p, i) => COLUMNS.forEach((c, q) => { data[(j * AGE_GROUPS + i) * w + q] = p[c]; }));
  return { rows, reach, data };
}
