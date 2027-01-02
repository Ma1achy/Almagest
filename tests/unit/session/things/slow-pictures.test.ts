import { expect, it } from 'vitest';
import { RowRoom } from '../../../../src/engine/render/debug-picture/rows/places';
import { onFace } from '../../../../src/core/math/geometry/cube';
import { QUICK_S, type AgreedGround } from '../../../../src/kinds/land/planet/land/ground/agreed';
import { RELIEF_WORDS } from '../../../../src/engine/render/ground/relief';
import type { PageMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import type { PageName } from '../../../../src/kinds/land/planet/land/page/table';
import { FlatGround, choiceShareMs, type Patch } from '../../../../src/session/things/ground';
import { key, over, patchFrom, rough } from '../../kinds/land/planet/land/ground/under';

const R = 1e6, FRAME_S = 1 / 60;

it.each([
  ['pass in over several pictures where they come quickly', FRAME_S, FRAME_S, 0, 20_000],
  ['pass in where pictures stand a little shorter than a passing takes', QUICK_S - .001, QUICK_S - .001, 0, 20_000],
  ['stand whole at once where pictures stand as long as a passing takes', QUICK_S + .001, QUICK_S + .001, 1, 20_000],
  // source: OURS, an eye inside the wide ground is set on top of it, so the ground carries it
  ['stand whole at once where pictures stand as long as a passing takes, but for those that carry the eye', QUICK_S + .001, QUICK_S + .001, 1, 0],
  ['pass in after one long wait between quick pictures', FRAME_S, .2, 0, 20_000],
])('new pages %s', (_, beforeS, pictureS, whole, upM) => {
  const height = rough(R), late: (() => void)[] = [], new3 = new Set<string>();
  let holds = false, nowS = 0;
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => {
    const name = job as unknown as PageName, answer = () => { done(patchFrom(height, name), 0); };
    if (holds || name.level > 2) late.push(() => { new3.add(key(name)); answer(); }); else answer();
  } } as PageMaker<Patch>);
  const view = { ...over([1, .2, .1], upM, R), focalPx: 260, widthPx: 400, heightPx: 260 }, foot = view.eye.map(x => x / Math.hypot(...view.eye));
  const picture = (s: number) => { const shown = ground.select(view, true, nowS += s, new RowRoom(1 << 30, 1 << 30)); ground.end(); return shown; };
  for (let n = 0; n < 600; n++) picture(FRAME_S);
  expect(ground.passing).toBe(false);
  holds = true;
  picture(beforeS);
  picture(beforeS);
  for (const answer of late.splice(0)) answer();
  const { agreed } = ground as unknown as { agreed: AgreedGround }, far: boolean[] = [], feet: boolean[] = [];
  for (const { slot, name } of picture(pictureS)) if (slot >= 0 && new3.has(key(name))) {
    const wide = 2 ** name.level, mid = onFace(name.face, (2 * name.i + 1) / wide - 1, (2 * name.j + 1) / wide - 1), long = Math.hypot(...mid);
    (Math.hypot(...mid.map((x, k) => x / long - foot[k]!)) < 1 / wide ? feet : far).push(agreed.settled(slot));
  }
  expect(far.length).toBeGreaterThan(0);
  expect(feet.length).toBeGreaterThan(0);
  if (!whole || !upM) expect(feet, 'ground at the feet passes softly').not.toContain(true); else expect(feet).toContain(true);
  if (whole) expect(far.filter(Boolean).length).toBeGreaterThan(0); else expect(far.every(Boolean)).toBe(false);
  ground.close();
});

it('gives a choice its part of the time that other work takes of a picture, never more than one choice needs, and never because the choice itself took long', () => {
  expect([1000 / 60, 100, 1000].map(ms => Math.round(choiceShareMs(ms, 0)))).toEqual([6, 36, 50]);
  for (const otherMs of [1, 100, 1000]) {
    let ownMs = 0, pictureMs = 0;
    for (let n = 0; n < 50; n++) { pictureMs = otherMs + ownMs; ownMs = choiceShareMs(pictureMs, ownMs); }
    expect(ownMs).toBeCloseTo(choiceShareMs(otherMs, 0));
  }
});

it('ends a choice of a world that is left in the middle of it before the places of that world are used again', () => {
  const height = rough(R), view = { ...over([1, .2, .1], 20_000, R), focalPx: 260, widthPx: 400, heightPx: 260 }, rows = 3 << 20;
  const world = () => new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => { done(patchFrom(height, job as unknown as PageName), 0); } } as PageMaker<Patch>);
  const settle = (ground: FlatGround, fromS: number) => {
    let shown: ReturnType<FlatGround['select']> = [];
    for (let n = 0; n < 400; n++) { shown = ground.select(view, true, fromS + n * FRAME_S, new RowRoom(rows)); ground.end(); }
    return shown.filter(({ slot }) => slot >= 0).map(({ name }) => key(name)).sort();
  };
  const left = world(), stayed = world();
  for (const ground of [left, stayed]) for (let n = 0; n < 30; n++) { ground.select(view, true, n * FRAME_S, new RowRoom(rows)); ground.end(); }
  left.selectWithin(view, 1, new RowRoom(rows), undefined, 0);
  expect(left.hasNews, 'the choice is not whole yet').toBe(true);
  left.rest();
  const back = left.selectWithin(view, 20, new RowRoom(rows), undefined, Infinity).filter(({ slot }) => slot >= 0);
  expect(back.length * 4 * RELIEF_WORDS, 'what comes back is bounded as what is new').toBeLessThanOrEqual(rows);
  expect(settle(left, 21)).toEqual(settle(stayed, 21));
  left.close();
  stayed.close();
});
