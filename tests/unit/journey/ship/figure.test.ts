import { expect, it } from 'vitest';
import { dot, type Vector3 } from '../../../../src/core/math/vec';
import { land } from '../../../../src/journey/ship/fly';
import { stateAt, type Ground } from '../../../../src/journey/ship/record';
import { obstacles } from '../../../../src/journey/route/clear';
import { circle } from '../../../../src/core/physics/orbits/conic';
import { System, type World } from '../../../../src/journey/worlds/system';
import { STRANGE_WORLDS } from '../../../../src/makers/cosmos/strange/catalogue';
import { altitudeOver, datumOf } from '../../../../src/makers/land/planet-sites/land/ground/datum';

// source: the Earth's mass and size, turning once in 3.5 hours
const radiusM = 6.371e6, { shape } = STRANGE_WORLDS.find(record => record.id === 'fast-spinner')!;
const datum = datumOf({ ...shape, meanRadiusM: radiusM, massKg: 5.9722e24, spinPeriodS: 12600, momentOfInertiaFactor: 0.33 })!;
const round: World = { id: 'A', name: 'A', kind: 'planet', parent: null, mu: 3.986e14, radius: radiusM, reach: Infinity, pole: [0, 0, 1], day: 12600, relief: 9000 };
const sys = new System([{ ...round, datum }]), ball = new System([round]);

it('keeps an orbit clear of the bulge of a flattened world', () => {
  expect(sys.clear('A')).toBeGreaterThan(ball.clear('A') + 3e5);
  const low = circle(round.mu, ball.clear('A') + 1e5, [0, 0, 1], 0), pieces = [{ kind: 'coast', frame: 'A', path: low, t0: 0, t1: 3000, name: '' } as const];
  expect(obstacles(ball, pieces)).toEqual([]);
  expect(obstacles(sys, pieces)[0]).toMatchObject({ world: 'A', what: 'ground' });
});

it.each([['round the equator', [0, 0, 1]], ['over the poles', [1, 0, 0]]] as const)('comes down %s onto the ground of a flattened world', (_, pole) => {
  const orbit = circle(round.mu, sys.clear('A') * 1.1, pole as Vector3, 0), descent = land(sys, 'A', orbit, 600, 15000, 2), last = descent.pieces.at(-1)! as Ground;
  const overM = (t: number) => {
    const { r } = stateAt({ pieces: descent.pieces } as never, t, sys), g = sys.ground('A', t);
    return altitudeOver({ radiusM, land: { datum } }, [dot(r, g.x), dot(r, g.y), dot(r, g.z)]);
  };
  expect(overM(last.t1)).toBeCloseTo(2, 0);
  const at = (t: number) => stateAt({ pieces: descent.pieces } as never, t, sys), middleS = (last.t0 + last.t1) / 2;
  for (const k of [0, 1, 2]) expect((at(middleS + 1).r[k]! - at(middleS - 1).r[k]!) / 2).toBeCloseTo(at(middleS).v[k]!, 0);
  for (let i = 0; i <= 50; i++) expect(overM(last.t0 + (last.t1 - last.t0) * i / 50)).toBeGreaterThan(-50);
});
