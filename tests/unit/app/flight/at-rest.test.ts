import { expect, it } from 'vitest';
import { BareSteer } from '../../../../src/app/flight/steer';
import { cross, scale, unit } from '../../../../src/core/math/vec';
import { universeFrame, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { RowRoom } from '../../../../src/engine/render/debug-picture/rows/places';
import type { PageMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import type { BareSession } from '../../../../src/session';
import { FlatGround, type Patch } from '../../../../src/session/things/ground';
import { WAIT_HIGH_M } from '../../../../src/session/things/landing';
import { pageOf } from '../../kinds/land/planet/land/ground/seams';

const R = 1_737_400, FRAME_S = .4, MADE_A_FRAME = 24;
const wide = { focalPx: 1483, widthPx: 1920, heightPx: 1080 }, small = { focalPx: 260, widthPx: 336, heightPx: 190 }, least = { focalPx: 90, widthPx: 120, heightPx: 68 };

it.each([['3,301 km', 3_301_060, wide], ['300 m', 300, small], ['its feet', 1.7, least]] as const)('an eye that has arrived, %s over the ground, comes to rest over ground that still becomes finer', (_, overM, LOOK) => {
  const up = unit([.3, .2, 1]) as Vec3, right = unit(cross([0, 1, 0], up)) as Vec3, back = up, down = scale(cross(back, right), -1) as Vec3, frame = { ...universeFrame(), id: 'ground' };
  type Job = Parameters<PageMaker<Patch>['ask']>[0];
  const asked = new Set<{ job: Job; done: (page: Patch, ms: number) => void }>();
  const ground = new FlatGround({ seed: 1, gravity: 1.6, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => {
    const one = { job, done };
    asked.add(one);
    return () => { asked.delete(one); };
  } } as PageMaker<Patch>);
  let at = scale(up, R + overM) as Vec3, puts = 0, nowS = 0, chosen = '';
  const reading: { feet?: { frame: string; eye: Vec3; heightM: number }[] } = {};
  const travel = { camera: { mode: 'fly' }, stars: {}, place: () => ({ at, rows: [1, 0, 0, 0, 1, 0, 0, 0, 1] }), flightFrames: () => ({ known: [frame] }), put: (to: { at: Vec3 }) => { at = [...to.at]; puts++; } };
  const camera = { mode: 'fly', width: LOOK.widthPx, height: LOOK.heightPx, fovYDeg: 2 * Math.atan(LOOK.heightPx / 2 / LOOK.focalPx) * 180 / Math.PI };
  const steer = new BareSteer({ travel, camera, flat: { answer: { reading } }, clock: {}, flightStance: {}, markDirty() {} } as unknown as BareSession);
  steer.standOn(frame, R, overM, up);
  let stillFrom = 0;
  for (let n = 0; n < 300; n++) {
    for (const one of [...asked].slice(0, MADE_A_FRAME)) { asked.delete(one); one.done(pageOf(R, one.job, !!one.job.relief, 1) as never, 1); }
    const shown = ground.select({ eye: scale(at, 1 / 1000) as Vec3, axes: [right, down, back], ...LOOK }, true, nowS += FRAME_S, new RowRoom(1 << 30)).filter(({ slot }) => slot >= 0);
    ground.end();
    const names = shown.map(({ name }) => [name.face, name.level, name.i, name.j].join('/')).sort().join(), was = puts;
    const { feet } = ground;
    if (feet) reading.feet = [{ frame: 'ground', ...feet }];
    steer.follow();
    if (names !== chosen || puts !== was || ground.passing) stillFrom = n + 1;
    chosen = names;
  }
  expect(stillFrom).toBeLessThan(200);
  if (overM > WAIT_HIGH_M) expect(puts, 'no ground reaches this eye').toBe(0);
  ground.close();
}, 120_000);
