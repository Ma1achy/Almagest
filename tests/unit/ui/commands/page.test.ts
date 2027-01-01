import { afterEach, expect, it, vi } from 'vitest';
import { cameraEye, cameraFocalPx, cameraRotationMatrix } from '../../../../src/engine/render/camera/flight/state';
import { selectView } from '../../../../src/engine/render/views/view-choice.dev';
import { convertVector, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { faceOf } from '../../../../src/core/math/geometry/cube';
import type { Cell, PlaceContext } from '../../../../src/engine/run/things/kind';
import { makePage } from '../../../../src/kinds/land/planet/land/page/index';
import { world as landWorld } from '../../../../src/makers/land/planet-sites/land/ground/relief';
import { STELLAR_POINT_FLOATS } from '../../../../src/makers/cosmos/galaxy/types';
import type { BareSession } from '../../../../src/session/index';
import { Hands, type Event } from '../../../../src/ui/controls/hands';
import { Profile } from '../../../../src/ui/controls/profile';
import { STILL, type Move } from '../../../../src/ui/controls/pilot';
import { visit } from '../../session/visit';

vi.mock('../../../../src/session/web/reach', async original => ({ ...await original<typeof import('../../../../src/session/web/reach')>(), REACH: [0, 0, 0, 0, 0, 1, 1] }));
vi.mock('../../../../src/kinds/shared/registry/world', async original => {
  const { cellMiddle } = await import('../../../../src/engine/run/things/place');
  const { template, greyBall } = await import('../../../../src/kinds/shared/template/world');
  const post = { ...template, id: 'post', wanted: () => ({}), fields: { reads: ['land.relief'] }, place: { layers: [{ cellM: 100, reachM: 250 }],
    *items(ctx: PlaceContext, cell: Cell) {
      const { id, radiusM } = ctx.body!, dir = cellMiddle(cell, radiusM).dir, r = radiusM + ctx.fields.at('land.relief', { body: id, dir, radiusM });
      yield { n: 0, place: { frame: cell.frame, offset: dir.map(x => x * r), turn: [0, 0, 0, 1] }, data: greyBall(1.5) };
    } } };
  return { ...await original<typeof import('../../../../src/kinds/shared/registry/world')>(), WORLD_KINDS: [post] };
});
afterEach(() => { vi.unstubAllGlobals(); });

const inSpace = (picture: { bySpace: Map<number, number> }, space: number) => picture.bySpace.get(space) ?? 0;

function topmostStar(session: BareSession): [number, number] {
  const camera = session.camera, eye = cameraEye(camera), r = cameraRotationMatrix(camera), focalPx = cameraFocalPx(camera);
  let top: [number, number] = [0, Infinity];
  for (const block of session.flat!.heldStars()) for (let o = 0; o < block.length; o += STELLAR_POINT_FLOATS) {
    const x = block[o]! - eye[0], y = block[o + 1]! - eye[1], z = block[o + 2]! - eye[2], w = -(r[6]! * x + r[7]! * y + r[8]! * z);
    const u = camera.width / 2 + (r[0]! * x + r[1]! * y + r[2]! * z) / w * focalPx, v = camera.height / 2 + (r[3]! * x + r[4]! * y + r[5]! * z) / w * focalPx;
    if (w > 0 && u > 8 && u < camera.width - 8 && v > 8 && v < top[1]) top = [u, v];
  }
  return top;
}

it('goes from the web of galaxies to the ground by hand, with the web and the stars round the eye on the way', async () => {
  const page = await visit(), { session, settle, picture } = page;
  selectView(session, 'bare');
  const { BareSteer } = await import('../../../../src/app/flight/steer');
  const steer = new BareSteer(session);
  // source: on a busy Mac the code of a visit took 64 and 90 s to come through the test's own compiler, longer than a click may wait
  await import('../../../../src/session/flight/travel');
  const DT = 1 / 120;
  const hands = (move: Partial<Move>, seconds: number) => { for (let i = 0; i < seconds / DT; i++) steer.step({ ...STILL, ...move }, DT); session.markDirty(); };
  async function whileTurning<T>(work: Promise<T>): Promise<T> {
    let going = true;
    const ended = work.finally(() => { going = false; });
    while (going) await page.turn();
    return ended;
  }
  await settle();
  const flat = () => session.flat!;
  const touched = new Hands(Profile.read(null).profile, () => steer.mode);
  let nowMs = 1000;
  const report = (...events: (Omit<Event, 'at'> & Record<string, unknown>)[]) => { for (const event of events) touched.say({ ...event, at: nowMs } as Event); };
  const play = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) { touched.frame(nowMs += 1000 / 60, said => steer.take(said, DT)); steer.shown(); } };
  play(.1);

  expect(page.tiles).toBeGreaterThan(20);
  expect(flat().numbers.standsFor).toBeGreaterThan(100);
  hands({ near: -7 }, DT);
  hands({}, 2);
  await settle();
  const { standsFor, galaxies } = flat().numbers;
  expect(standsFor).toBeGreaterThan(1000);
  expect(galaxies).toBeLessThanOrEqual(standsFor);
  expect(inSpace(picture(), 0)).toBeGreaterThan(1000);
  console.log('The input fixture drew the web marks');
  hands({ near: 7 }, DT);
  hands({}, 2);
  await settle();
  const galaxy = picture();
  const radiusPx = 4.4 / Math.hypot(...cameraEye(session.camera)) * cameraFocalPx(session.camera);
  expect(inSpace(galaxy, 1)).toBeGreaterThan(.05 * radiusPx ** 2);

  const rim = topmostStar(session);
  const click = [{ kind: 'down', input: 'mouse:0' }, { kind: 'up', input: 'mouse:0' }] as const;
  report({ kind: 'point', x: rim[0], y: rim[1] }, ...click);
  play(.1);
  report(...click);
  play(.1);
  for (const until = performance.now() + 60000; !steer.flying && performance.now() < until;) await page.turn();
  expect(steer.flying).toBe(true);
  hands({}, 17);
  expect(steer.about).toBe('');
  await settle();
  const sky = picture();
  expect(inSpace(sky, 1)).toBeGreaterThan(5000);
  expect(inSpace(sky, 0)).toBeGreaterThan(0);
  console.log('The input fixture arrived at the system');

  expect(await whileTurning(steer.nearestGround())).toBe(true);
  const trip = session.travel!;
  expect(trip.grounded.map(b => b.id)).toContain(trip.target);
  expect(steer.flying).toBe(true);
  hands({}, 17);
  expect(steer.flying).toBe(false);
  for (const until = performance.now() + 120000; !trip.land && performance.now() < until;) await page.turn();
  expect(steer.land()).toBe(true);
  hands({}, 17);
  const solid = () => trip.flightFrames().solid!.find(s => s.frame.id.endsWith('/' + trip.target))!;
  const eye = () => trip.place(solid().ground).at;
  const up = () => { const at = eye(), length = Math.hypot(...at); return at.map(x => x / length) as Vec3; };
  // source: since 991b9c697 the land of a body is made on a hand when it is asked for, and the body stands without it until then
  for (const until = performance.now() + 60000; !trip.land && performance.now() < until;) await page.turn();
  expect(trip.land, 'the land of the world landed on').toBeDefined();
  for (const face of new Set([faceOf(up()).face, 0, 1, 2, 3, 4, 5])) {
    const land = trip.land!, radiusM = solid().radius;
    trip.learn({ pages: [{ land, radiusM, name: { face, level: 0, i: 0, j: 0, ball: 0 }, page: makePage(landWorld(land, radiusM), face, 0, 0, 0) }] });
  }
  hands({}, 17);
  expect(steer.walking).toBe(true);
  console.log('The input fixture arrived on foot');

  const upright = () => convertVector(up(), solid().ground, trip.stars.frame!) as Vec3;
  const lift = () => { const r = cameraRotationMatrix(session.camera), u = upright(); return { ahead: -(r[6]! * u[0] + r[7]! * u[1] + r[8]! * u[2]), down: r[3]! * u[0] + r[4]! * u[1] + r[5]! * u[2] }; };
  expect(Math.abs(lift().ahead)).toBeLessThan(.15);
  expect(lift().down).toBeLessThan(-.95);

  const stood = eye();
  steer.look(0, 400);
  const high = lift().ahead;
  steer.look(0, -800);
  const low = lift().ahead;
  expect(Math.max(high, low)).toBeGreaterThan(.6);
  expect(Math.min(high, low)).toBeLessThan(-.5);
  steer.look(0, 400);
  expect(Math.hypot(...eye().map((x, i) => x - stood[i]!))).toBeLessThan(.01);

  const awayM = (from: number[]) => Math.hypot(...eye().map((x, i) => x - from[i]!));
  const strides = async (from: number[], leastM: number) => { for (const until = performance.now() + 200000; awayM(from) <= leastM && performance.now() < until;) await page.turn(); };
  hands({ forward: 1 }, 4);
  await strides(stood, 2);
  const walkedM = awayM(stood);
  console.log('The input fixture walked', walkedM, steer.message);
  expect(walkedM, steer.message).toBeGreaterThan(2);
  expect(walkedM).toBeLessThan(60);
  expect(steer.walking).toBe(true);
  const started = performance.now();
  while (!flat().numbers.things && performance.now() - started < 400000) {
    hands({}, .05);
    await page.turn();
  }
  expect(flat().numbers.error).toBe('');
  expect(flat().numbers.things).toBeGreaterThan(0);
  const overM = Math.hypot(...eye()) - solid().radius - trip.heightM(trip.target, up())!;
  expect(overM).toBeGreaterThan(1);
  expect(overM).toBeLessThan(5);
  expect(Object.values(flat().answer!.groundLevels!).reduce((a, b) => a + b, 0)).toBe(flat().numbers.patches);
  // The galaxy stands in the sky: turning round on the spot finds it, above the horizon or under it.
  const SAMPLED = 25;
  let most = 0;
  for (let turn = 0; turn < 8; turn++) {
    for (const pitch of [-350, 700, -350]) {
      if (pitch === 700) most = Math.max(most, inSpace(picture(SAMPLED), 1));
      steer.look(0, pitch);
      if (pitch !== 700) most = Math.max(most, inSpace(picture(SAMPLED), 1));
    }
    steer.look(Math.PI / 4 / .0024, 0);
  }
  expect(most * SAMPLED).toBeGreaterThan(2000);

  const from = eye();
  report({ kind: 'down', input: 'KeyW' });
  play(3);
  report({ kind: 'up', input: 'KeyW' });
  play(1);
  await strides(from, 1.5);
  expect(awayM(from)).toBeGreaterThan(1.5);

  steer.toggleFly();
  expect(steer.mode).toBe('fly');
  const before = Math.hypot(...trip.place().at);
  hands({ up: 1 }, 2);
  expect(Math.hypot(...trip.place().at)).not.toBe(before);
  steer.leave();
  expect(session.travel).toBeDefined();
  hands({}, 17);
  expect(session.travel).toBeUndefined();
  expect(steer.mode).toBe('orbit');
});
