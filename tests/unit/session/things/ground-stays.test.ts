import { expect, it } from 'vitest';
import { childFrame, universeFrame, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { gatherSoil } from '../../../../src/engine/render/frame/soil';
import { RELIEF_WORDS } from '../../../../src/engine/render/ground/relief';
import type { Eye, FrameReading } from '../../../../src/engine/render/level/world';
import type { GroundBody } from '../../../../src/engine/render/level/system';
import { Passing } from '../../../../src/engine/run/level/passing';
import type { PageMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import type { PageName } from '../../../../src/kinds/land/planet/land/page/table';
import { FlatBodies } from '../../../../src/session/bodies';
import type { Patch } from '../../../../src/session/things/ground';
import { over, patchFrom, rough } from '../../kinds/land/planet/land/ground/under';

const R = 1e6, FPS = 60, STAR = '10/273/448/247/0>8/12/3/0/17';
function visit() {
  const height = rough(R), scene = new FlatScene(), page = new FlatScene(), passing = new Passing(), eye = {} as Eye;
  const maker = { stop() {}, ask: (job, done) => { done(patchFrom(height, job as unknown as PageName), 0); } } as PageMaker<Patch>;
  const bodies = new FlatBodies(() => {}, () => maker), level = bodies.level();
  const at = (id: string, place: Vec3) => {
    const own = childFrame(universeFrame(), { id, kind: 'body', unitPc: 1 }), view = { ...over(place, 3000, R), focalPx: 260, widthPx: 400, heightPx: 260 };
    return { id, body: { sphere: { id, radiusM: R, land: { seed: 1, gravity: 9.8, oldestGyr: 4 } }, own, system: own, view, distanceM: 1000 * Math.hypot(...view.eye), address: id } as unknown as GroundBody };
  };
  let nowS = 0;
  let chip = new Uint32Array(0);
  const look = (seen?: ReturnType<typeof at>) => {
    scene.clear();
    bodies.begin([], passing.frame(nowS += 1 / FPS), undefined, undefined, scene.reliefPlaces);
    const made: object[] = [], shown: string[] = [];
    for (const cell of seen ? level.here(seen.body, eye) : []) {
      level.flat(cell, eye, scene, 0, 0);
      const { patch, ground } = cell, { face, level: fine, i, j } = patch.name, own = patch.slot >= 0 && ground.page(patch), name = [face, fine, i, j].join('/');
      if (own) shown.push(name);
      made.push({ level: 'ground', address: `${STAR}>${seen!.id}>ground ${name}`, ends: scene.groups.map(rows => rows.count), ...own ? { page: own } : { pendingGround: true } });
    }
    gatherSoil({ made, faults: [], bytes: 0 } as unknown as FrameReading, scene);
    bodies.end();
    page.apply({ spaces: [], edits: scene.take([]) });
    let sent = 0;
    page.relief.flush(false, (from, to) => {
      sent += (to - from) / RELIEF_WORDS;
      if (to > chip.length) { const more = new Uint32Array(2 * to); more.set(chip); chip = more; }
      chip.set(page.relief.words.subarray(from, to), from);
    });
    return { shown: shown.sort(), sent, rows: scene.reliefPlaces.end, resting: scene.reliefPlaces.resting };
  };
  const settle = (seen: ReturnType<typeof at>) => {
    let last = look(seen);
    for (let n = 0, quiet = 0; n < 600 && quiet < 4; n++) { quiet = last.sent || bodies.late || bodies.passing || bodies.roomWaits.pages ? 0 : quiet + 1; last = look(seen); }
    return last;
  };
  // source: OURS, words of the ground that is seen now which the chip does not hold as they are
  const differ = () => {
    const { words, count, stride } = scene.relief;
    let sum = 0;
    for (let n = 0; n < count * stride; n++) if (words[n] !== chip[n]) sum++;
    return sum;
  };
  return { at, look, settle, differ };
}

it('has ground whole again that was out of the picture for a moment, and sends none of its relief anew', () => {
  const { at, look, settle } = visit(), here = at('A1', [1, .2, .1]), whole = settle(here);
  expect(whole.shown.length).toBeGreaterThan(50);
  expect(look().shown).toEqual([]);
  const back = look(here);
  expect(back.shown).toEqual(whole.shown);
  expect(back.sent).toBe(0);
});

it('lets the relief of ground go that has been away for two seconds', () => {
  const { at, look, settle, differ } = visit(), here = at('A1', [1, .2, .1]), whole = settle(here);
  for (let n = 0; n < 1.5 * FPS; n++) expect(look().resting).toBeGreaterThanOrEqual(whole.shown.length);
  for (let n = 0; n < FPS; n++) look();
  expect(look().resting).toBe(0);
  const back = look(here);
  expect(back.shown).toEqual(whole.shown);
  expect(back.rows).toBeGreaterThan(50);
  expect(differ(), 'words on the chip that are not those of the ground').toBe(0);
  expect(back.sent, 'no other ground took these rows, and the same page came into each, so the chip holds every word of it').toBe(0);
});

it('holds no more on the chip when two grounds change places again and again', () => {
  const { at, look, settle } = visit(), one = at('A1', [1, .2, .1]), two = at('A2', [.1, 1, .3]);
  const change = () => Math.max(...[one, two].flatMap(seen => [look().rows, settle(seen).rows, look().rows]));
  const first = Math.max(change(), change());
  for (let n = 0; n < 6; n++) expect(change()).toBeLessThanOrEqual(first);
});
