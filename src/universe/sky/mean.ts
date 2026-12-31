import * as det from '../../core/math/det';
import { nextTurn } from '../../core/workers/turn';
import { child, uniform } from '../census/chance';
import type { Path } from '../census/galaxy';
import { BAND_NAMES, BAND_COUNT } from '../census/starlight';
import { defaultCosmology } from '../../core/physics/cosmology';
import { LEAST, sampleHost } from '../catalogue/hosts';
import { KNOTS, type Cut } from '../interface';
import { kindNumber, magnitudeOf, recordOf } from '../time/light';
import { family, momentAt, type Moment } from '../catalogue/members';
import { stoodFor, type Stood } from '../web/stands';
import { atLimit } from '../units';

// source: the galaxy census starts at redshift 20.
export const Z_STOP = 19.9;
export interface Judge { cut: number; flux: boolean; of(light: ArrayLike<number>, at: number, ratio: number, dl: number, z: number): number }
export function judgeOf(cut: Cut): Judge {
  if (cut.magnitude !== undefined) return { cut: cut.magnitude, flux: false, of: magnitudeOf };
  const w = cut.bandWeights ?? Float32Array.from({ length: BAND_COUNT }, (_, i) => i === 4 ? 1 : 0);
  return { cut: -2.5 * det.log10(cut.flux!), flux: true, of: (l, at, _r, dl) => { let s = 0; for (let b = 0; b < BAND_COUNT; b++) s += w[b]! * l[at + b]!; return -2.5 * det.log10(s / (4 * Math.PI * dl * dl)); } };
}
export class SkyMean {
  constructor(private readonly causes?: Path['causes']) {}
  private fair: ({ light: Float32Array; weight: Float32Array } | undefined)[] = [];
  sampleAt(k: number, seed: number) {
    const old = this.fair[k];
    if (old) return old;
    const light: number[] = [], weight: number[] = [];
    for (const { galaxy, perMpc3 } of this.galaxies(momentAt(KNOTS[k]!), seed, k)) {
      for (const band of BAND_NAMES) light.push(galaxy.seen[band]);
      weight.push(perMpc3);
    }
    return this.fair[k] = { light: Float32Array.from(light), weight: Float32Array.from(weight) };
  }

  private *galaxies(m: Moment, seed: number, sample: number) {
    if (m.z > Z_STOP) return;
    const N = 260, lo = det.log10(LEAST[2]!), hi = 15.4, step = (hi - lo) / N;
    for (let i = 0; i < N; i++) {
      const n = child({ hi: 7000 + seed, lo: sample }, i), logM = lo + (i + uniform(n, 70)) * step;
      const perMpc3 = defaultCosmology().haloesPerLnMassMpc3(det.pow10(logM), 1) * step * Math.LN10;
      const { path, keep } = sampleHost(n, logM, this.causes);
      for (const member of family(n, path, m, LEAST[2]!, keep)) {
        const galaxy = recordOf(member, m);
        yield { galaxy, haloMassSun: member.from?.halo ?? galaxy.halo, perMpc3: member.from ? perMpc3 / keep : perMpc3 };
      }
    }
  }

  stands(m: Moment, seed: number, floors: readonly number[]): Stood[] {
    const forms = stoodFor(0).forms;
    const levels = floors.map(() => ({ number: 0, lightSun: 0, forms: forms.map(() => 0) }));
    for (const { galaxy, haloMassSun, perMpc3 } of this.galaxies(m, seed, 0)) {
      if (haloMassSun < floors.at(-1)! || !(galaxy.seen.r > 0)) continue;
      const form = kindNumber(galaxy.kind), lightSun = galaxy.seen.r * perMpc3;
      for (let i = 0; i < floors.length && haloMassSun < floors[i]!; i++) {
        const level = levels[i]!;
        level.number += perMpc3;
        level.lightSun += lightSun;
        level.forms[form]! += lightSun;
      }
    }
    for (const level of levels) if (level.lightSun) level.forms = level.forms.map(light => light / level.lightSun);
    return levels;
  }

  async mean(cut: Cut, seed: number, distance?: number) {
    const out = new Float32Array(KNOTS.length * BAND_COUNT), judge = judgeOf(cut);
    for (let k = 0; k < KNOTS.length; k++) {
      if (k) await nextTurn();
      const { light, weight } = this.sampleAt(k, seed), z = KNOTS[k]!, dl = distance ?? Math.max(1, defaultCosmology().comovingMpc(z)) * (1 + z);
      for (let i = 0; i < weight.length; i++) {
        const rest = weight[i]! * (1 - atLimit(judge.of(light, BAND_COUNT * i, 1 / (1 + z), dl, z), judge.cut));
        for (let b = 0; b < BAND_COUNT; b++) out[k * BAND_COUNT + b]! += rest * light[BAND_COUNT * i + b]!;
      }
    }
    return out;
  }
}
