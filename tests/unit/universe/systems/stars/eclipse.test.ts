import { expect, it } from 'vitest';
import { eclipsesAt } from '../../../../../src/universe/systems/stars/eclipses';
import { pairSystem } from '../../../../../src/universe/systems/stars/feeding/record';
import { periodOf } from '../../../../../src/universe/systems/record';
import { steps } from '../../../../../src/universe/time/clock';

it('distinguishes a binary eclipse from quadrature and a view above the orbit', () => {
  const system = pairSystem({ seed: 23, mass: 1.36, age: 0, metals: 0, compact: 'dwarf-nova' });
  const periodS = periodOf(system, 'AB');
  const aligned = eclipsesAt(system, [1e13, 0, 0], 0n);
  expect(aligned).toEqual({ ok: true, value: [{ star: 'A', visibleAreaShare: 0 }, { star: 'B', visibleAreaShare: 1 }] });
  const bothVisible = { ok: true, value: [{ star: 'A', visibleAreaShare: 1 }, { star: 'B', visibleAreaShare: 1 }] };
  expect(eclipsesAt(system, [1e13, 0, 0], steps(periodS / 4))).toEqual(bothVisible);
  expect(eclipsesAt(system, [0, 0, 1e13], 0n)).toEqual(bothVisible);
  expect(eclipsesAt(system, [1e13, 0, 0], steps(periodS))).toEqual(aligned);
});
