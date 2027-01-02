import { expect, it } from 'vitest';
import { angle, len, scale, sub, type Vector3 } from '../../../../src/core/math/vec';
import { laidSystem } from '../../../../src/universe/systems/laid';
import { places } from '../../../../src/universe/systems/orbits/orbit';
import { bodyOf } from '../../../../src/universe/systems/record';
import { steps } from '../../../../src/universe/time/clock';
import seen from './horizons.json';

// source: JPL Horizons, asked 2 January 2027, places in km from the body each goes round, ecliptic of J2000, at 1 January and 12 August 2026, 0 h UTC
const DAYS = [0, 223], MOST_DEG = { planet: .08, dwarf: .02, comet: .05, moon: .6 } as const;

it('stands the planets, moons and small worlds where Horizons has them, at two dates of 2026', () => {
  const sol = laidSystem('sol');
  for (const [id, two] of Object.entries(seen)) {
    const body = bodyOf(sol, id)!, most = MOST_DEG[body.kind as keyof typeof MOST_DEG];
    two.forEach((km, k) => {
      const at = places(sol, steps(DAYS[k]! * 86400)), ours = sub(at.get(id)!, at.get(body.about!)!), real = scale(km as Vector3, 1000);
      expect(angle(ours, real) * 180 / Math.PI, `${id} on day ${DAYS[k]}`).toBeLessThan(most);
      expect(Math.abs(len(ours) / len(real) - 1), `${id} on day ${DAYS[k]}`).toBeLessThan(.003);
    });
  }
});
