import { expect, it } from 'vitest';
import { LEAST_STEP, stepShare } from '../../../../../src/core/physics/dynamics/stride';
import { iceGrip } from '../../../../../src/core/physics/matter/ice-bearing';
import { wayBase } from '../../../../../src/makers/built/ways/record';
import { evaluateWayStep } from '../../../../../src/makers/built/ways/routes/cost';
import { groundSourceFromPlanet } from '../../../../../src/makers/built/ways/ground-sample';

it('takes whole steps on dry rock, short ones on cold ice, and none on melting ice or on a slope of ice', () => {
  expect(stepShare(0.8, 0.4)).toBe(1);
  expect(stepShare(iceGrip(255))).toBeGreaterThan(LEAST_STEP);
  expect(stepShare(iceGrip(255))).toBeLessThan(1);
  expect(stepShare(iceGrip(273))).toBeLessThan(LEAST_STEP);
  expect(stepShare(iceGrip(255), 0.05)).toBeLessThan(LEAST_STEP);
});

it('leads a walker slowly over cold ice and turns them back from melting ice, while wheels need their own grip', () => {
  const flat = groundSourceFromPlanet({ worldAddress: 'A1', radiusM: 1e6, heightM: () => 0, kelvin: () => 260 }).sample([0, 0, 1], 2, 0n);
  const over = (id: 'walker' | 'wheeled', grip: number) => evaluateWayStep(wayBase(id), { ...flat, grip }, { ...flat, grip }, 'ground', 'ground', 0, 0, 10);
  const rock = over('walker', 0.8), ice = over('walker', iceGrip(255));
  expect(ice.blocked).toBe(false);
  expect(ice.speedMps / rock.speedMps).toBeCloseTo(stepShare(iceGrip(255)), 6);
  expect(over('walker', iceGrip(273)).blocked).toBe(true);
  expect(over('wheeled', iceGrip(255)).blocked).toBe(true);
});
