import { expect, it } from 'vitest';
import { packHalf2x16AsU32, RADIATIVE_SPLAT_3D_FLOATS, Word } from '../../src/makers/galaxy/types';
import { ChangeShelf } from '../../src/names/change-shelf';
import { namedBy, namesOf } from '../../src/names/own';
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
  const shelf = new ChangeShelf(), names = shelf.of(1), f = new Finder(null);
  names.set({ galaxy: HOME, star: a, body: 'A' }, 'name', 'First'); names.set({ galaxy: HOME, star: b, body: 'A' }, 'name', 'Second');
  expect(namedBy(names)).toHaveLength(2);
  expect(namesOf(names, HOME, a)).toEqual({ 'A.name': 'First' });
  expect(namesOf(names, HOME, b)).toEqual({ 'A.name': 'Second' });
  expect(namedBy(shelf.of(2))).toEqual([]);
  shelf.of(2).set({ galaxy: HOME, star: a, body: 'A' }, 'name', 'Third');
  expect(namesOf(names, HOME, a)).toEqual({ 'A.name': 'First' });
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
    const block = new Float32Array(RADIATIVE_SPLAT_3D_FLOATS), words = new Uint32Array(block.buffer);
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
});
