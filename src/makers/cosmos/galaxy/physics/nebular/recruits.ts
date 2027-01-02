import * as det from '../../../../../core/math/det';
import { pcg4d } from '../../../../../core/random/rng';
import * as L from './chain';

interface BirthSlot { readonly slot: number; readonly generation: number }
export interface ClusterBirth extends BirthSlot {
  readonly ageMyr: number; readonly msun: number; readonly top: number; readonly cloudPc: number;
}

const STREAM = 97;
const T32 = 1 / 4294967296;
export const four = (seed: number, a: number, b: number) => { const r = pcg4d(seed, STREAM, a >>> 0, b >>> 0); return r.map(x => (x + 0.5) * T32) as [number, number, number, number]; };

export const beforeBirth = (ageMyr: number): boolean => ageMyr >= L.CYCLE - L.CLOUD_WAIT;
export const hasBirthCloud = (ageMyr: number): boolean => ageMyr < L.CLOUD_ALL - L.CLOUD_WAIT || beforeBirth(ageMyr);
export const hasYoungStars = (ageMyr: number, spreadMyr: number): boolean => ageMyr <= 40 + spreadMyr && !beforeBirth(ageMyr);

export function* clusterBirths(seed: number, c: ClusterBirth): Generator<{ k: number; massMsun: number; ageMyr: number }> {
  const spread = L.spreadMyr(c.cloudPc), top = Math.min(c.top, c.msun);
  const A = c.msun / Math.max(1, det.log(top / Math.min(L.CLUSTER_MIN, 0.5 * top)));
  let left = c.msun, rank = 0;
  for (let k = 0; left > 0 && k < 40000; k++) {
    const [u, v] = four(seed, c.slot, 16 + 8 * (c.generation & 1023) + 8192 * (k + 1));
    rank -= det.log(u);
    const law = 1 / (rank / A + 1 / top), massMsun = law < L.CLUSTER_MIN ? left : Math.min(left, law);
    left -= massMsun;
    const ageMyr = c.ageMyr - spread * L.birthStage(v);
    if (ageMyr > 0) yield { k, massMsun, ageMyr };
  }
}

export function someHeavyStar(seed: number, c: BirthSlot, k: number, msun: number, test: (mass: number, rank: number) => boolean): boolean {
  const mean = L.HEAVY_PER_MSUN * msun;
  for (let j = 0, sum = 0; j < 200000; j += 2) {
    const s = four(seed ^ 0x5a17, c.slot + (c.generation & 255) * 0x1000000, 65536 * k + j);
    for (const o of [0, 2]) {
      sum -= det.log(s[o]!);
      if (sum > mean) return false;
      if (test(L.starMass(s[o + 1]!), j + o / 2)) return true;
    }
  }
  return false;
}

export function eachHeavyStar(seed: number, c: BirthSlot, cluster: number, massMsun: number, visit: (mass: number, rank: number) => void) {
  someHeavyStar(seed, c, cluster, massMsun, (mass, rank) => {
    visit(mass, rank);
    return false;
  });
}

export const memberRandom = (seed: number, c: BirthSlot, k: number, lane: number) => four(seed ^ 0x71c3, c.slot + (c.generation & 255) * 0x1000000, 4096 * k + lane);
