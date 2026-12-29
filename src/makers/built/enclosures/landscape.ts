import { exp } from '../../../core/math/det';
import { failed, succeeded } from '../../../core/result';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { PlaceConditions } from '../../life/biospheres/habitat/conditions';
import type { EnclosurePower, EnclosureSite } from './gives';

// source: first-order storage dX/dt = (passive - X)/time for lumped heat capacity and linear reservoir drainage.
function relax(held: number, passive: number, elapsedS: number, timeS: number) {
  return passive + (held - passive) * exp(-elapsedS / timeS);
}

export function conditionsAt(site: EnclosureSite, spot: Spot, power: EnclosurePower): Answer<PlaceConditions> {
  const service = site.landscape(spot);
  if (!service.ok) return service;
  const { held, passive } = service.value;
  const local = { ...held, dir: spot.direction, gravityMS2: site.gravityMS2, pressurePa: site.pressurePa ?? site.airPa };
  const elapsedS = power.withoutPowerS;
  if (elapsedS === undefined) {
    return power.working ? succeeded(local) : failed({ kind: 'part-not-in-yet', what: 'the undated loss of landscape services' });
  }
  const { warmthC, warmthTimeS, wetness, drainageTimeS, lightShare, monthlyRainMm, rainMmYr } = passive;
  if (![warmthTimeS, drainageTimeS].every(timeS => Number.isFinite(timeS) && timeS > 0)) {
    return failed({ kind: 'outside-law', law: 'landscape storage', says: 'Give positive heat and drainage times in seconds' });
  }
  const cool = (heldC: number) => relax(heldC, warmthC, elapsedS, warmthTimeS);
  return succeeded({
    ...local, lightShare, monthlyRainMm, rainMmYr,
    monthlyWarmthC: held.monthlyWarmthC.map(cool), meanWarmthC: cool(held.meanWarmthC),
    coldestMonthC: cool(held.coldestMonthC), warmestMonthC: cool(held.warmestMonthC),
    wetness: relax(held.wetness, wetness, elapsedS, drainageTimeS),
  });
}
