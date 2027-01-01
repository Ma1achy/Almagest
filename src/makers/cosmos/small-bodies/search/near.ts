import { atan2, sin } from '../../../../core/math/det';
import { add, dot, len, sub, TAU } from '../../../../core/math/vec';
import { eccentricAnomaly, stateAtTurn } from '../../../../core/physics/orbits/ellipse';
import { kepler3 } from '../../../../core/physics/orbits/period';
import { broken } from '../../../../core/result';
import { places } from '../../../../universe/systems/orbits/orbit';
import { massOf, type StarSystem, type Vector3 } from '../../../../universe/systems/record';
import { phase, rate, type Moment } from '../../../../universe/time/clock';
import type { Moving } from '../moving';
import { phaseInSector, sizeBand, type OrbitalCells } from './cells';
import { nextWithin, railAt, type Rails } from './rails';

type Seen = Moving & { readonly index: number; readonly distanceM: number; readonly angularRad: number };
export interface Near<T> {
  readonly members: readonly (T & Seen)[];
  readonly count: number;
  readonly lookedAt: number;
  readonly railsTried: number;
  readonly partial?: true;
}

export interface Search { readonly most: number; readonly leastRad?: number; readonly newRails?: number }

const order = (a: Seen, b: Seen) => b.angularRad - a.angularRad || a.distanceM - b.distanceM || a.index - b.index;
const angular = (radiusM: number, distanceM: number) => Math.min(1, radiusM / distanceM);

export function populationNear<T>(
  system: StarSystem, about: string, cells: OrbitalCells, rails: Rails, eyeM: Vector3, time: Moment, { most, leastRad = 0, newRails = Infinity }: Search,
  radiusAt: (index: number) => number, memberAt: (index: number) => T,
): Near<T> {
  const { count } = cells;
  if (!count || most <= 0) return { members: [], count, lookedAt: 0, railsTried: 0 };
  const hostM = places(system, time).get(about) ?? broken(`what a belt or ring goes round has a place, ${about}`);
  const hostKg = massOf(system, about);
  const eyeRelativeM = sub(eyeM, hostM), eyeDistanceM = len(eyeRelativeM);
  const coordinateScaleM = Math.max(eyeDistanceM, len(hostM));
  const best: Seen[] = [];
  let lookedAt = 0, railsTried = 0;
  const canShow = (radiusM: number, leastDistanceM: number) => {
    const largestAngle = angular(radiusM, leastDistanceM);
    if (largestAngle < leastRad) return false;
    if (best.length < most) return true;
    const last = best[best.length - 1]!;
    return largestAngle > last.angularRad || (largestAngle === last.angularRad && leastDistanceM <= last.distanceM);
  };

  const seen = () => ({ count, lookedAt, railsTried, members: best.map(found => ({ ...memberAt(found.index), ...found })) });
  let drawn = 0;
  for (let start = 0; start < count;) {
    const band = sizeBand(cells, start), { rows, made } = rails.drawn(band, newRails - drawn);
    drawn += made;
    if (!rows) return { ...seen(), partial: true };
    const largestM = radiusAt(start), slackM = 64 * Number.EPSILON * Math.max(2 * eyeDistanceM, coordinateScaleM);
    const reachM = () => { const leastSeen = Math.max(leastRad, best.length < most ? 0 : best[best.length - 1]!.angularRad); return leastSeen > 0 ? largestM / leastSeen * (1 + 1e-9) + slackM : Infinity; };
    for (let radialCell = -1; (radialCell = nextWithin(rows, radialCell + 1, eyeRelativeM, eyeDistanceM, reachM())) < Math.min(band.radialCells, band.count);) {
      const orbit = railAt(rows, radialCell), { a, e, basis } = orbit, first = band.first + radialCell;
      railsTried++;
      const allowanceM = 64 * Number.EPSILON * Math.max(a, coordinateScaleM);
      const radialAllowanceM = a * e + allowanceM;
      if (!canShow(radiusAt(first), Math.max(0, Math.abs(eyeDistanceM - a) - radialAllowanceM))) continue;

      // source: x = a(cos E - e), y = b sin E. Scaling by the shorter axis b gives a lower bound on distances.
      const [x, y, z] = basis, { sectors } = band, occupiedSectors = Math.ceil((band.count - radialCell) / band.radialCells);
      const b = a * Math.sqrt(1 - e * e);
      const eyeX = dot(eyeRelativeM, x) / a + e;
      const eyeY = dot(eyeRelativeM, y) / b;
      const eyeRadius = Math.sqrt(eyeX * eyeX + eyeY * eyeY);
      const normalM = dot(eyeRelativeM, z);
      const radialM = (eyeRadius - 1) * b;
      const ellipseDistanceM2 = radialM * radialM + normalM * normalM;
      const ellipseDistanceM = Math.sqrt(ellipseDistanceM2);
      if (!canShow(radiusAt(first), Math.max(0, ellipseDistanceM - allowanceM))) continue;

      const angleRad = atan2(eyeY, eyeX);
      // source: Kepler's third law in the test-particle limit, with a common period for each debris rail.
      const periodS = kepler3(a, hostKg);
      const turnNow = phase(time, rate(periodS));
      const visit = (low: number, high: number) => {
        const index = first + low * band.radialCells;
        const radiusM = radiusAt(index);
        if (high - low > 1) {
          const centreRad = eccentricAnomaly(turnNow + orbit.phase + (low + high) / (2 * sectors), e);
          const deltaRad = angleRad - centreRad;
          // source: dE/dM = 1/(1 - e cos E), so |E - E_mid| ≤ |M - M_mid|/(1 - e).
          const halfArcRad = TAU * (high - low) / (2 * sectors * (1 - e));
          const gapRad = Math.max(0, Math.abs(deltaRad - TAU * Math.round(deltaRad / TAU)) - halfArcRad);
          const chordM = 2 * b * Math.sqrt(eyeRadius) * sin(gapRad / 2);
          const leastDistanceM = Math.max(0, Math.sqrt(ellipseDistanceM2 + chordM * chordM) - allowanceM);
          if (!canShow(radiusM, leastDistanceM)) return;
          const middle = Math.floor((low + high) / 2);
          visit(low, middle);
          visit(middle, high);
          return;
        }
        const memberTurn = phaseInSector(cells, orbit, index, low, sectors);
        const state = stateAtTurn(orbit, turnNow + memberTurn, periodS, basis);
        const posM = add(hostM, state.r);
        const distanceM = len(sub(posM, eyeM));
        const angularRad = angular(radiusM, distanceM);
        lookedAt++;
        if (!canShow(radiusM, distanceM)) return;
        best.push({ index, distanceM, angularRad, posM, velMs: state.v });
        best.sort(order);
        if (best.length > most) best.pop();
      };
      visit(0, occupiedSectors);
    }
    start += band.count;
  }
  return seen();
}
