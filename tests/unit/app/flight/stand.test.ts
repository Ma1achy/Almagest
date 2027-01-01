import { expect, it } from 'vitest';
import { BareSteer } from '../../../../src/app/flight/steer';
import type { Vector3 } from '../../../../src/core/math/vec';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import type { BareSession } from '../../../../src/session';

const RADIUS_M = 6e6, OVER_M = 1.7, frame = { ...universeFrame(), id: 'ground' };

it('keeps the eye over the ground that is drawn, from the picture in which it is drawn, whatever that ground becomes', () => {
  let at: Vector3 = [0, 0, RADIUS_M + OVER_M], puts = 0;
  const reading: { feet?: { frame: string; eye: Vector3; heightM: number }[] } = {};
  const travel = { camera: { mode: 'fly' }, stars: {}, place: () => ({ at, rows: [1, 0, 0, 0, 1, 0, 0, 0, 1] }), flightFrames: () => ({ known: [frame] }),
    put: (to: { at: Vector3 }) => { at = [...to.at]; puts++; } };
  const session = { travel, camera: {}, flat: { answer: { reading } }, clock: {}, flightStance: {}, markDirty() {} } as unknown as BareSession;
  const steer = new BareSteer(session), draw = (heightM: number, eye: Vector3 = at) => { reading.feet = [{ frame: 'ground', eye, heightM }]; steer.follow(); return at[2] - RADIUS_M - heightM; };
  steer.standOn(frame, RADIUS_M, OVER_M, [0, 0, 1]);
  reading.feet = [{ frame: 'ground', eye: [1, 0, 0], heightM: 900 }];
  steer.follow();
  expect(at[2], 'the ground under the place it left').toBe(RADIUS_M + OVER_M);
  steer.follow(310);
  expect(at[2] - RADIUS_M).toBeCloseTo(310 + OVER_M, 6);
  for (const heightM of [302, 302, 303.5, 306, 309, 309.2]) expect(draw(heightM)).toBeCloseTo(OVER_M, 6);
  steer.follow(310);
  expect(at[2] - RADIUS_M, 'ground that is drawn goes before the charter').toBeCloseTo(309.2 + OVER_M, 6);
  const stood = puts;
  draw(309.2);
  expect(puts, 'an eye at rest stays at rest').toBe(stood);
  steer.halt();
  expect(draw(900)).toBeCloseTo(309.2 + OVER_M - 900, 6);
});
