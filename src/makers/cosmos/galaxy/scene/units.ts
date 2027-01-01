import * as det from '../../../../core/math/det';
import { broken } from '../../../../core/result';
import { kpcPerUnit } from '../../../../core/physics/dynamics/units';
import { galaxyInput, USE_GAS_FIELD } from '../physics/galaxy-model';
import { params } from '../physics/data/params';
import { coupledDisc } from '../physics/gas/profiles';
import { Halo, concentration, spin, spiralHaloMass, abundanceMatch } from '../physics/halo';
import type { ProceduralGalaxyParams } from '../types';

export const ARCSEC_PER_RAD = 648000 / Math.PI;

// Use the supplied dynamical scale when available. For legacy scenes infer
// the median late-type r-band R50 (Shen et al. 2003, eq. 15, Table 1,
// https://arxiv.org/abs/astro-ph/0301527). This is an exponential-disc
// equivalent size prior, including for spheroids without a measured radius.
export function galaxyScale(p: ProceduralGalaxyParams): number {
  if (p.kpcPerUnit !== undefined) {
    if (!(p.kpcPerUnit > 0 && Number.isFinite(p.kpcPerUnit))) broken('Invalid kpcPerUnit', RangeError);
    return p.kpcPerUnit;
  }
  if (!p.intrinsicLum1e6LsunR) return 1;
  if (USE_GAS_FIELD && !p.mergerActive && !p.collisionalRing && !p.polarRing && !p.ramPressure) {
    const input = galaxyInput(p, true);
    const infer = input.haloPrior === 'spiral' ? spiralHaloMass : abundanceMatch;
    const mass = input.m200 ?? infer(input.stellarMass, input.seed);
    const halo = new Halo(mass, concentration(mass, input.seed));
    const rd = params.sizeSpin * spin(input.seed) * halo.virialRadius() / params.reOverRd;
    return kpcPerUnit(input.phases ? coupledDisc(rd, input.phases).rd : rd);
  }
  const mr = 4.65 - 2.5 * det.log10(p.intrinsicLum1e6LsunR * 1e6);
  const r50 = det.pow10((-0.4 * .21 * mr - 1.31)) * det.pow((1 + det.pow10((-.4 * (mr + 20.52)))), (.53 - .21));
  return kpcPerUnit(r50 / 1.67834699001666);
}
