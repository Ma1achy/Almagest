import * as det from '../../../../../core/math/det';
import { risingRamp } from '../../../../../core/math/smooth';
import { MILKY_WAY } from '../../catalogue/milky-way';
import { birthGas } from '../birth-gas';
import { params as p } from '../data/params';
import { dustToGas, oh12 } from './light/metallicity';
import type { GasProfiles } from './profiles';

function discDustRatioBudget(g: GasProfiles, r: number, dust: number, catalogue: boolean) {
  const x = oh12(g, r);
  const prior = dustToGas(x, dust, catalogue ? undefined : birthGas(g, r)?.elements);
  // source: Draine+2007; Pilyugin & Thuan; Remy-Ruyer+2014
  const neutral = p.dgDraine * Math.min(p.dgLimit, Math.max(0, dust / p.dustRef)) * det.pow10((x - p.neutralOH));
  // Molecular gas is at least as depleted into grains as atomic gas
  // (Jenkins 2009 arXiv:0905.3173), so the enriched neutral law holds
  // whatever the molecular share. (Gating it by the atomic fraction gave a
  // molecular inner disc the lower H II-region law: D/G rose outwards.)
  const mix = risingRamp(7.95, 8.13, x) * (1 - risingRamp(.82, 1.20, r / g.r25));
  return prior + mix * (neutral - prior);
}

export function discDustRatio(g: GasProfiles, r: number, dust: number, catalogue = false) {
  const available = discDustRatioBudget(g, r, dust, catalogue);
  const sun = MILKY_WAY.r0Kpc;
  if (!g.ring || r <= sun) return available;
  // Zhang et al. 2026 §4.3, Fig. 7b (arXiv:2601.02724) measure a
  // 6.6 ± 0.3 kpc scale length in vertically integrated reddening out
  // to R=14 kpc. The outer HI maximum is not a second dust ring.
  const edge = Math.min(14, r);
  const gas = (radius: number) => g.sigmaHI(radius) + g.sigmaH2(radius);
  const column = discDustRatioBudget(g, sun, dust, catalogue) * gas(sun) * det.exp((sun - edge) / 6.6);
  const budget = edge === r ? available : discDustRatioBudget(g, edge, dust, catalogue);
  return budget > 0 ? available * Math.min(1, column / (gas(edge) * budget)) : 0;
}
