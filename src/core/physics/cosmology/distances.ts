import { broken } from '../../result';
import type { Expansion } from './expansion';
import type { historyOf } from './history';

function solve(f: (z: number) => number, target: number, left: number, right: number) {
  const increasing = f(left) < f(right);
  for (let i = 0; i < 96; i++) {
    const mid = (left + right) / 2;
    if (mid === left || mid === right) break;
    if ((f(mid) < target) === increasing) left = mid;
    else right = mid;
  }
  return (left + right) / 2;
}

// source: Hogg 1999, eqs. 18 and 21. The extrema split each inverse into monotone branches.
export function distancesOf(law: Expansion, history: ReturnType<typeof historyOf>) {
  const { comovingMpc, earliestRedshift, latestRedshift } = history;
  function planeAt(z: number) {
    const distanceMpc = comovingMpc(z);
    return { comovingMpc: distanceMpc, angularDiameterMpc: distanceMpc / (1 + z) };
  }
  const angularDiameterMpc = (z: number) => planeAt(z).angularDiameterMpc;
  const luminosityDistanceMpc = (z: number) => {
    if (!(z > -1 && Number.isFinite(z))) broken('Invalid redshift', RangeError);
    return comovingMpc(z) * (1 + z);
  };
  const tangent = (z: number) => (1 + z) * law.hubbleMpc / law.expansion(z);
  let maximum: number | undefined, minimum: number | undefined;
  function redshiftAtAngularMpc(distanceMpc: number, branch: 'near' | 'far') {
    maximum ??= solve(z => tangent(z) - comovingMpc(z), 0, 0, earliestRedshift);
    return branch === 'near' ? solve(angularDiameterMpc, distanceMpc, latestRedshift, maximum)
      : solve(angularDiameterMpc, distanceMpc, maximum, earliestRedshift);
  }
  function redshiftAtLuminosityMpc(distanceMpc: number, branch: 'near' | 'far' = 'near') {
    minimum ??= solve(z => tangent(z) + comovingMpc(z), 0, latestRedshift, 0);
    return branch === 'near' ? solve(luminosityDistanceMpc, distanceMpc, minimum, earliestRedshift)
      : solve(luminosityDistanceMpc, distanceMpc, latestRedshift, minimum);
  }
  return { planeAt, angularDiameterMpc, luminosityDistanceMpc, redshiftAtAngularMpc, redshiftAtLuminosityMpc };
}
