import * as det from '../../../../../core/math/det';
import { sceneField, type SceneDust } from '../gas/birthplace';
import { random } from '../gas/clouds';
import type { AnalyticDiscGas } from '../gas/field';
import { params as gasParams } from '../data/params';
import { oh12 } from '../gas/light/metallicity';
import {
  CC_FROM, CC_PER_MSUN, CC_UNTIL, HA_PER_PHOTON, IA_PER_CC, OUTSIDE, WR_PER_SFR, WR_RINGS
} from '../../../../../core/physics/dynamics/remnant';
import { shellLaws, type Shell } from './shells';
import type { ObRootDonor } from '../../subsystems/stars/star-clusters';
import type { SceneMean } from '../gas/scene';

type V3 = [number, number, number];
export interface RemnantPopulation {
  shells: Shell[];
  ccRate: number; iaRate: number; optical: number; hidden: number; windBubbles: number;
  photons: number;
}
export const SHELLS_MAX = 4096;
const WINDOW_KYR = 500;

const normal = (seed: number, i: number, l: number) =>
  Math.sqrt(-2 * det.log(Math.max(1e-9, random(seed, i, l)))) * det.cos(2 * Math.PI * random(seed, i, l + 1));
const count = (x: number, u: number) => Math.floor(x) + (u < x - Math.floor(x) ? 1 : 0);

export function remnants(gas: AnalyticDiscGas, dust: SceneDust, donors: readonly ObRootDonor[], mean: SceneMean, onShare?: (share: number) => void): RemnantPopulation {
  const seed = (gas.frame.params.seed ^ 0x5e4a) >>> 0, pc = 1 / (1000 * gas.kpcPerUnit), shells: Shell[] = [];
  const hand = dust.hand ?? 1, field = sceneField(dust), out: RemnantPopulation = { shells, ccRate: 0, iaRate: 0, optical: 0, hidden: 0, windBubbles: 0, photons: 0 };
  // source: ESTIMATE, 0.3 smooth warm-gas fill
  const around = (p: V3) => Math.min(30, Math.max(0.03, mean(p) * (0.3 + 0.7 * field(p, 20 * pc))));
  // source: ESTIMATE, secondary N/O scaling (~1.5 power)
  const nitrogenAt = (p: V3) => det.pow10((1.5 * Math.max(-0.5, Math.min(0.35, oh12(gas.tables.profiles, det.hypot(p[0], p[1]) * gas.kpcPerUnit) - gasParams.solarOH))));
  const hollow = (key: number, at: V3) => random(seed, key, 20) >= 1 / (1 + (1 / OUTSIDE - 1) * det.pow((0.4 / around(at)), 1.2));
  const ageOf = (key: number) => Math.max(0.15, WINDOW_KYR * random(seed, key, 1));
  const { explode, blow } = shellLaws({ seed, pc, hand, around, nitrogenAt });
  const end = (key: number, at: V3, mass: number, older?: readonly { at: V3; radius: number }[]) => {
    const { radius, shells: left, seen } = explode(key, at, mass, ageOf(key), older);
    shells.push(...left);
    if (seen === 'hidden') out.hidden++;
    if (seen === 'optical') out.optical++;
    return radius;
  };

  const blown: { at: V3; radius: number }[] = [];
  let done = 0;
  for (const d of donors) {
    onShare?.(done++ / donors.length);
    const slot = 65537 * d.id.candidateIndex + 257 * (d.id.generation ?? 0);
    if (d.ageMyr >= CC_FROM && d.ageMyr < CC_UNTIL) {
      const ratePerKyr = CC_PER_MSUN * d.birthMsun / ((CC_UNTIL - CC_FROM) * 1e3);
      out.ccRate += 100e-3 * ratePerKyr;
      const wide = det.hypot(40, 4.6 * d.ageMyr), high = Math.min(90, det.hypot(20, 2.3 * d.ageMyr));
      const group: { key: number; at: V3; age: number }[] = [], standing: { at: V3; radius: number }[] = [];
      for (let k = 0, m = count(ratePerKyr * WINDOW_KYR, random(seed, slot, 0)); k < m; k++) {
        const key = 0x100000 + 97 * slot + k;
        const at = d.positionHr.map((x, a) => x + (a === 1 ? hand : 1) * (a < 2 ? wide : high) * pc * normal(seed, key, 22 + 2 * a)) as V3;
        // source: ESTIMATE, cavity fraction anchored at 0.4 cm^-3
        if (hollow(key, at)) { out.hidden++; continue; }
        group.push({ key, age: ageOf(key), at });
      }
      for (const g of group.sort((a, b) => b.age - a.age)) {
        if (standing.some(o => det.hypot(...g.at.map((x, i) => x - o.at[i]!)) / pc < o.radius)) { out.hidden++; continue; }
        standing.push({ at: g.at, radius: end(g.key, g.at, 8 * det.pow((CC_UNTIL / d.ageMyr), 0.975) * (0.9 + 0.2 * random(seed, g.key, 21)), standing) });
      }
    }
    if (d.ageMyr >= 3 && d.ageMyr < 6) for (let k = 0, m = count(WR_PER_SFR * WR_RINGS * d.birthMsun / 3e6, random(seed, slot, 30)); k < m; k++) {
      const key = 0x8000000 + 97 * slot + k, at = d.positionHr.map((x, a) => x + (a === 1 ? hand : 1) * 15 * pc * normal(seed, key, 22 + 2 * a)) as V3;
      const ring = blow(key, at, blown);
      shells.push(...ring);
      out.windBubbles += ring.length;
    }
  }
  for (const s of shells) if (s.id[0] === 'w') out.photons += s.ha / HA_PER_PHOTON;
  out.iaRate = IA_PER_CC * out.ccRate;
  const Rd = 2.9 / gas.kpcPerUnit;
  for (let k = 0, m = count(out.iaRate * 10 * WINDOW_KYR, random(seed, 0, 3)); k < m; k++) {
    const key = 0x4000000 + k, u = Math.max(1e-6, random(seed, key, 30) * random(seed, key, 31)), r = -Rd * det.log(u), t = hand * 2 * Math.PI * random(seed, key, 32);
    const h = random(seed, key, 33) < 0.5 ? 300 : 800, z = random(seed, key, 34) - 0.5;
    const at: V3 = [r * det.cos(t), r * det.sin(t), -h * pc * Math.sign(z) * det.log(Math.max(1e-6, 1 - 2 * Math.abs(z)))];
    if (hollow(key, at)) { out.hidden++; continue; }
    end(key, at, 0);
  }
  return out;
}
