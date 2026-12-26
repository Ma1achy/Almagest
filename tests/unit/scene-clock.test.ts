import { expect, it } from 'vitest';
import { rig, NONE } from './interface/rig';
import { SECOND, steps, YEAR_S } from '../../src/universe/clock';
import { STAGE_SECONDS } from '../../src/makers/galaxy/sim/merger-time';
import { GROUP_MYR } from '../../src/makers/galaxy/scene/galaxy-spec';
import { RING_MYR } from '../../src/makers/galaxy/scene/displaced';
import { SPAN } from '../../src/kinds/early/flight';

const myr = steps(1e6 * YEAR_S);

it('a seek, the slider, a step and playback all visit the same merger stage', () => {
  const { engine, session } = rig(720, 450, 'antennae_merger'), p = session.params;
  const initial = p.mTime!, unit = steps(STAGE_SECONDS);
  engine.setMoment(unit);
  expect(p.mTime).toBe(initial + 1);
  engine.stepTime(-1);
  expect(session.clock.now).toBe(unit - steps(.1 * STAGE_SECONDS));
  engine.control('mTime')!.write!(initial + 2);
  expect(session.clock.now).toBe(2n * unit);
  engine.play(); session.advance(.5, NONE); engine.play();
  expect(p.mTime).toBe(initial + 3.05);
  engine.setMoment(-unit); expect(p.mTime).toBe(initial - 1);
  engine.setMoment(0n); expect(p.mTime).toBe(initial);
});

it('turns stellar patterns and evaluates groups, rings and early views on the same clock', () => {
  const { engine, session } = rig(), p = session.params;
  engine.setMoment(-1000n * myr);
  expect(p.stellarTimeMyr).toBe(-1000);
  engine.setMoment(0n); expect(p.stellarTimeMyr ?? 0).toBe(0);
  session.setParams({ groupMembers: 3 });
  engine.setMoment(5n * myr); expect(p.groupTimeMyr).toBe(GROUP_MYR + 5);
  engine.control('groupTimeMyr')!.write!(GROUP_MYR + 9);
  expect(session.clock.now).toBe(9n * myr);
  session.setParams({ groupMembers: 0, collisionalRing: 1 });
  engine.setMoment(7n * myr); expect(p.encounterMyr).toBe(RING_MYR + 7);
  engine.control('encounterMyr')!.write!(RING_MYR + 2);
  expect(session.clock.now).toBe(2n * myr);
  session.obs.web = 'one-galaxy';
  engine.control('webAge')!.write!(6); const at = session.clock.now;
  engine.setMoment(at - 1000n * myr); expect(session.obs.webAge).toBeCloseTo(5, 8);
  session.obs.web = 'flight';
  engine.control('webMoment')!.write!(2);
  expect(session.clock.now).toBe(2n * SECOND);
  engine.setMoment(100n * SECOND); expect(session.obs.webMoment).toBe(SPAN[1]);
});

it('carries the fraction in the real star system update loop', () => {
  const { engine, session } = rig();
  engine.loadScene('two-suns'); engine.rate = 0; engine.play();
  for (let i = 0; i < 60; i++) engine.pass(1 / 60);
  expect(session.clock.now).toBe(SECOND);
  expect(engine.system!.time).toBe(SECOND);
});

it('seeks to zero in a recorded flight and records moments in the galaxy', () => {
  const { engine, session } = rig();
  engine.setMoment(13n); engine.flown({ forward: 1, right: 0, up: 0, roll: 0, glance: false, fast: false, zoom: 0, near: 0, turn: [0, 0], pan: [0, 0] }, 1 / 120);
  const track = engine.lastFlight!;
  expect(track.marks[0]!.moment).toBe('13');
  track.marks[0]!.moment = '0';
  engine.flyAgain(track); engine.again!.one();
  expect(session.clock.now).toBe(0n);
});

it('applies a direct seek in a named system and resets a merger to its own preset', () => {
  const { engine, session } = rig();
  engine.loadScene('two-suns');
  session.clock.now = 733n; session.advance(0, NONE);
  expect(engine.system!.time).toBe(733n);
  engine.loadScene('antennae_merger'); engine.setMoment(99n * myr);
  engine.control('resetTime')!.action!();
  expect(session.clock.now).toBe(0n);
  expect(session.params.mTime).toBe(session.activeScenario.params.mTime);
});
