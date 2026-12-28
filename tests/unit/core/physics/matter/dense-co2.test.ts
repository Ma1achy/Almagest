import { expect, it } from 'vitest';
import * as sound from '../../../../../src/engine/sound/medium/air';
import * as rock from '../../../../../src/makers/life/alien/rock-world/air';

it('uses one equation of state, absorption law and hydrostatic column', () => {
  expect(sound.air).toBe(rock.air);
  expect(sound.loss).toBe(rock.loss);
  expect(sound.column).toBe(rock.column);
  // source: CO₂ at STP, CRC Handbook of Chemistry and Physics, density of gases.
  expect(sound.air(273.15, 101325).rho).toBeCloseTo(1.977, 2);
});
