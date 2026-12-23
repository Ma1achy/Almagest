/**
 * Where a galaxy's remnants and wind bubbles are, how old and how bright: the counts and rules of
 * docs/objects/dying-stars.md sections 1 and 2, drawn from the scene's own clusters, old disc and gas.
 * Shapes come later, from the gas, on the GPU (remnant-build.wgsl).
 */
import { dustField, type DustFieldParams } from '../physics/dust/field';
import { random } from '../physics/gas/clouds';
import type { AnalyticDiscGas } from '../physics/gas/gas-field';
import { balmerLight, blastRadius, blastSpeed, CC_FROM, CC_PER_MSUN, CC_UNTIL, IA_PER_CC, opticalUntil, OUTSIDE,
  pulsarRadius, shellLight, shellTime, WR_PER_SFR, WR_RINGS } from '../physics/nebular/remnant';
import type { ObRootDonor } from '../subsystems/star-clusters';
import type { SceneMean } from './hii-clusters';

type V3 = [number, number, number];
/** Numbers shared with remnant-build.wgsl. */
export const ShellKind = { OLD: 0, BALMER: 1, EJECTA: 2, THREADS: 3, WIND: 4, SKIN: 5 } as const;
export interface Shell {
  id: string; kind: number;
  /** Scene units. */
  centre: V3;
  /** Mean radius, pc; age, kyr; mean speed, km/s; mean density met, H per cm^3. */
  radiusPc: number; ageKyr: number; speed: number; n: number;
  /** H-alpha and [O III] 5007, erg/s; smooth synchrotron light, 1e6 Lsun r. */
  ha: number; o3: number; synchrotron: number;
  /** Share of the directions that shine; how strongly the gas's own contrast acts on the front. */
  cover: number; soft: number;
  /** Wrinkle slope (amplitude over wavelength), and how far wrinkles are drawn out along the field (1: not). */
  slope: number; along: number;
  field: V3; axis: V3;
  /** Elongation along axis. */
  stretch: number;
  key: number;
}
export interface RemnantPopulation {
  shells: Shell[];
  /** Per century; optical counts remnants whose whole front has cooled and is still above OPTICAL_KMS. */
  ccRate: number; iaRate: number; optical: number; hidden: number; windBubbles: number;
}
export const SHELLS_MAX = 4096;
/** Ages are drawn up to here, kyr: no remnant in gas above 0.03 per cm^3 is optical for longer. */
const WINDOW = 500;

const normal = (seed: number, i: number, l: number) =>
  Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, i, l)))) * Math.cos(2 * Math.PI * random(seed, i, l + 1));
const unit = (seed: number, i: number, l: number): V3 => {
  const z = 2 * random(seed, i, l) - 1, a = 2 * Math.PI * random(seed, i, l + 1), r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z];
};
/** Whole number whose mean is x, from one random number. */
const count = (x: number, u: number) => Math.floor(x) + (u < x - Math.floor(x) ? 1 : 0);

export function remnants(gas: AnalyticDiscGas, dust: DustFieldParams, donors: readonly ObRootDonor[], mean: SceneMean): RemnantPopulation {
  const seed = (gas.frame.params.seed ^ 0x5e4a) >>> 0, pc = 1 / (1000 * gas.kpcPerUnit), shells: Shell[] = [];
  const out: RemnantPopulation = { shells, ccRate: 0, iaRate: 0, optical: 0, hidden: 0, windBubbles: 0 };
  // Gas around a blast: the disc's mean, part of it the smooth warm gas that fills the space between the clouds (0.3 [A]),
  // the rest the field averaged over the remnant's size.
  const around = (p: V3) => Math.min(30, Math.max(0.03, mean(p) * (0.3 + 0.7 * dustField(dust, null, p, 20 * pc))));
  const base = (key: number, centre: V3) => ({ centre, key, field: unit(seed, key, 40), axis: unit(seed, key, 42), stretch: 0,
    along: 0.18 + 0.5 * random(seed, key, 44), slope: 0.035 + 0.05 * random(seed, key, 45), synchrotron: 0, o3: 0 });

  const explode = (key: number, centre: V3, ia: boolean) => {
    const age = Math.max(0.15, WINDOW * random(seed, key, 1)), n = around(centre);
    const E = Math.exp(Math.log(0.6) + 0.6 * Math.max(-1.5, Math.min(1.5, normal(seed, key, 2)))), M = ia ? 1.4 : 5;
    if (age > opticalUntil(n, E)) return;
    const R = blastRadius(age, n, E, M), v = blastSpeed(age, n, E, M), a = age / shellTime(n, E), b = base(key, centre);
    if (a < 0.12) {
      // Not yet cooling anywhere: a Balmer rim round a young Ia, hot ejecta or a pulsar nebula in a young core collapse.
      const neutral = 0.3 * n;
      if (ia || age > 3) shells.push({ ...b, id: `b${key}`, kind: ShellKind.BALMER, radiusPc: R, ageKyr: age, speed: v, n, ha: balmerLight(R, v, neutral, 0.22),
        cover: 0.06 + 0.16 * random(seed, key, 6), soft: 0.1 + 0.15 * random(seed, key, 7), slope: 0.4 * b.slope });
      if (!ia && random(seed, key, 8) < 0.3) {
        const r = pulsarRadius(age), q = 0.25 + 0.3 * random(seed, key, 9), fade = (1 + age / 0.7) ** -2.5 / (1 + 0.97 / 0.7) ** -2.5;
        // Lines and smooth light of the Crab at 1 kyr (V 8.4, A_V 1.6, 2 kpc: 5500 Lsun; lines about 2e36 erg/s) [U], fading with the pulsar's power.
        for (const [l, w] of [[0, 0.6], [1, 0.4]] as const) shells.push({ ...b, id: `p${key}.${l}`, key: key + 0x400000 * l, kind: ShellKind.THREADS, radiusPc: r * (l ? 0.8 : 1), ageKyr: age, speed: 1500, n,
          ha: w * 1e36 * fade, o3: w * 1.5e36 * fade, synchrotron: l ? 0 : 5.5e-3 * fade, cover: 1, soft: 0, slope: 0, stretch: q });
      } else if (!ia && age <= 3) for (const l of [0, 1]) shells.push({ ...b, id: `c${key}.${l}`, key: key + 0x400000 * l, kind: ShellKind.EJECTA, radiusPc: 0.68 * R * (l ? 0.94 : 1), ageKyr: age, speed: 5000, n,
        // Optical light of Cas A's knots, about 1e36 erg/s [U], falling as the ejecta thin out.
        ha: 0.5 * 4e35 / Math.max(0.3, age), o3: 0.5 * 8e35 / Math.max(0.3, age), cover: 0.6, soft: 0.15, slope: 0.02 });
      return;
    }
    // Older ones have more cooled directions; before the shell forms only the densest clouds have [A].
    const cover = Math.min(0.6, Math.max(0.12, 0.3 + 0.18 * Math.log(a) + 0.12 * normal(seed, key, 10))) * Math.min(1, a) ** 1.5;
    shells.push({ ...b, id: `s${key}`, kind: ShellKind.OLD, radiusPc: R, ageKyr: age, speed: v, n, ...shellLight(R, v, n, cover), cover, soft: 0.35 + 0.35 * random(seed, key, 11) });
    if (a > 1) out.optical++;
  };

  // Core collapse, in the clusters whose stars of 8-100 Msun are dying now.
  for (const d of donors) {
    const slot = 65537 * d.id.candidateIndex + 257 * (d.id.generation ?? 0);
    if (d.ageMyr >= CC_FROM && d.ageMyr < CC_UNTIL) {
      const rate = CC_PER_MSUN * d.birthMsun / ((CC_UNTIL - CC_FROM) * 1e3);   // per kyr
      out.ccRate += 100e-3 * rate;
      for (let k = 0, m = count(rate * WINDOW, random(seed, slot, 0)); k < m; k++) {
        const key = 0x100000 + 97 * slot + k;
        // The rest go off inside the hole made by the cluster's earlier ones and light no shell until they reach its wall.
        if (random(seed, key, 20) >= OUTSIDE) { out.hidden++; continue; }
        const at = d.positionHr.map((x, a) => x + (a < 2 ? 60 : 25) * pc * normal(seed, key, 22 + 2 * a)) as V3;
        explode(key, at, false);
      }
    }
    // Wolf-Rayet stars live in clusters of 3-6 Myr.
    if (d.ageMyr >= 3 && d.ageMyr < 6) for (let k = 0, m = count(WR_PER_SFR * WR_RINGS * d.birthMsun / 3e6, random(seed, slot, 30)); k < m; k++) {
      const key = 0x8000000 + 97 * slot + k, at = d.positionHr.map((x, a) => x + 15 * pc * normal(seed, key, 22 + 2 * a)) as V3, b = base(key, at);
      // Radii 3-9 pc, mean 6 (mean diameter 12 pc); shapes 29 % clean, 39 % broken, 32 % mixed. The star's light, about
      // 1e49 photons/s, is what makes them shine; a thin shell takes some 5 % of it [A].
      const R = 3 + 6 * random(seed, key, 6), u = random(seed, key, 7), kind = u < 0.29 ? 0 : u < 0.68 ? 1 : 2, soft = [0.2, 0.55, 0.35][kind]!, ha = 7e35;
      const shell = { ...b, ageKyr: 30, speed: 80, n: 1, stretch: 0.05 + 0.3 * random(seed, key, 8), soft };
      shells.push({ ...shell, id: `w${key}`, kind: ShellKind.WIND, radiusPc: R, ha, o3: 0.15 * ha, cover: [0.9, 0.45, 0.65][kind]!, slope: 0.06 },
        { ...shell, id: `o${key}`, kind: ShellKind.SKIN, radiusPc: R * (1.04 + 0.08 * random(seed, key, 9)), ha: 0, o3: 0.35 * ha, cover: 0.5, soft: 0.7 * soft, slope: 0.04 });
      out.windBubbles++;
    }
  }
  // Type Ia follow the old disc: half thin, half 800 pc high; scale length from the galaxy's own frame.
  out.iaRate = IA_PER_CC * out.ccRate;
  const Rd = 2.9 / gas.kpcPerUnit;
  for (let k = 0, m = count(out.iaRate * 10 * WINDOW / 1000, random(seed, 0, 3)); k < m; k++) {
    const key = 0x4000000 + k, u = Math.max(1e-6, random(seed, key, 30) * random(seed, key, 31)), r = -Rd * Math.log(u), t = 2 * Math.PI * random(seed, key, 32);
    const h = random(seed, key, 33) < 0.5 ? 300 : 800, z = random(seed, key, 34) - 0.5;
    explode(key, [r * Math.cos(t), r * Math.sin(t), -h * pc * Math.sign(z) * Math.log(Math.max(1e-6, 1 - 2 * Math.abs(z)))], true);
  }
  return out;
}
