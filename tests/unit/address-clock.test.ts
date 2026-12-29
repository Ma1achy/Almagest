import { expect, it } from 'vitest';
import { packHalf2x16AsU32, SOURCE_FLOATS, Word } from '../../src/makers/galaxy/types';
import { stagePoints } from '../../src/makers/galaxy/subsystems/points';
import { OwnNames } from '../../src/names/own';
import type { StarAt } from '../../src/names/where';
import { Finder } from '../../src/search/find';
import { HOME } from '../../src/session/universe';
import { readSystem } from '../../src/session/star-system';
import { SECOND, steps, YEAR_S } from '../../src/universe/clock';
import { nowIn } from '../../src/universe/now';
import { NONE } from '../../src/universe/common';
import { rig } from './interface/rig';
import { Recorder, Replay, read, write } from '../../src/ui/controls/track';
import { STILL } from '../../src/ui/controls/pilot';
import { STEPS } from '../../src/ui/controls/hands';

const a: StarAt = { seed: 5, at: [1, 0, 0], in: [1, 0, 0, 0, 1], light: 1, age: 2, metals: 0 };
const b: StarAt = { ...a, age: 4, in: [1, 0, 0, 0, 2] };

it('keeps colliding stars separate through names, search, navigation and saving', () => {
  let universe = 1;
  const names = new OwnNames(undefined, () => universe), f = new Finder(null);
  names.set(HOME, a, 'A', 'First'); names.set(HOME, b, 'A', 'Second');
  expect(names.list()).toHaveLength(2);
  expect(names.of(HOME, a)).toEqual({ 'A.name': 'First' });
  expect(names.of(HOME, b)).toEqual({ 'A.name': 'Second' });
  expect(names.of(HOME, a.seed)).toEqual({});
  universe = 2;
  expect(names.list()).toEqual([]);
  names.set(HOME, a, 'A', 'Third');
  universe = 1;
  expect(names.of(HOME, a)).toEqual({ 'A.name': 'First' });
  expect(f.system(a).spec.age).toBe(2);
  expect(f.system(b).spec.age).toBe(4);
  const { engine } = rig(), galaxy = engine.surroundings().galaxy;
  for (const star of [a, b, a]) {
    engine.goWhere({ galaxy, star });
    expect(engine.surroundings().star?.in).toEqual(star.in);
    expect(readSystem(engine.saved().system)).toMatchObject({ in: star.in });
  }
});

it('search uses the visited time and resolves equal distances independently of arrival order', () => {
  const { engine } = rig(), f = new Finder(null), t = steps(-1e9 * YEAR_S);
  engine.setMoment(t);
  const l = engine.surroundings();
  f.move({ ...l, stars: [b, a] }); const first = f.atHand();
  expect(f.now).toEqual(nowIn(NONE, t));
  f.move({ ...l, stars: [a, b] }); expect(f.atHand()).toEqual(first);
});

it('plays between marks by step, remembers a one tick seek and rejects invalid marks', () => {
  const now = { view: {}, own: {}, moment: '0', rate: 0 };
  const rec = new Recorder({}, now, (a, b) => Number(BigInt(b) - BigInt(a)) / Number(SECOND));
  rec.after(STILL, now); rec.before({ ...now, moment: '1' });
  expect(rec.track.marks.at(-1)!.moment).toBe('1');
  const { engine, session } = rig();
  engine.loadScene('two-suns');
  const track = { ...rec.track, marks: [{ ...rec.track.marks[0]!, rate: 1 }], scene: { ...engine.saved() }, steps: STEPS };
  engine.flyAgain(track);
  const replay: Replay = engine.again!;
  for (let i = 0; i < STEPS; i++) replay.one();
  expect(session.clock.now).toBe(SECOND);
  track.marks[0]!.moment = String(1n << 95n);
  expect(() => read(write(track))).toThrow();
});

it('breaks ties at the reticle and the nearest-star cutoff by address', () => {
  const { engine, session } = rig();
  engine.setMode('fly');
  const c = session.camera;
  c.flyPos = [0, 0, 0]; c.flyQuat = [0, 0, 0, 1]; c.place = undefined;
  const pick = () => session.starSystem.starAt(c.width / 2, c.height / 2);
  const blocks = [12346, 12345].map(word => {
    const block = new Float32Array(SOURCE_FLOATS), words = new Uint32Array(block.buffer);
    block.set([0, 0, -1]);
    block[Word.log_amp] = Math.log(Math.expm1(3e-6));
    words[Word.spec01] = packHalf2x16AsU32(9.6, .1); words[Word.seed_id] = word;
    return block;
  });
  Object.assign(session.renderer, { heldStars: () => blocks });
  const first = pick()!, nearest = session.starSystem.stars(c.flyPos, 1);
  expect(first.word).toBeDefined();
  expect(nearest).toHaveLength(1);
  blocks.reverse();
  expect(pick()).toEqual(first);
  expect(session.starSystem.stars(c.flyPos, 1)).toEqual(nearest);
  const packed = stagePoints(new Float32Array([...blocks[0]!, ...blocks[1]!]), 0, 2).slice();
  Object.assign(session.renderer, { heldStars: () => [packed] });
  expect(pick()).toEqual(first);
  expect(session.starSystem.stars(c.flyPos, 1)).toEqual(nearest);
});
