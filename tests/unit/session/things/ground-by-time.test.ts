import { expect, it } from 'vitest';
import { RowRoom } from '../../../../src/engine/render/debug-picture/rows/places';
import type { PageMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import type { PageName } from '../../../../src/kinds/land/planet/land/page/table';
import { FlatGround, type Patch } from '../../../../src/session/things/ground';
import { key, over, patchFrom, rough } from '../../kinds/land/planet/land/ground/under';

const R = 6.371e6, MB = 1 << 20;

// source: MEASURED, low Earth on the built page (2 January 2027, 1cbbf2d8a8): 428 pages came in with 149 pictures of .76 s, and 1,310 that were made waited up to 116 s
// source: OURS, a picture sends 32 MB at most, so that what others send in a slow one leaves less for the ground
it.each([['nothing else is sent', 0, 20], ['others send 20 MB with each picture', 20 * MB, 40]])('lets ground that is made into the picture by the time that goes by and not by the pictures, where %s', (_, othersBytes, seconds) => {
  const height = rough(R), view = over([1, .2, .1], 637_100, R);
  const after = (pictureS: number, seconds: number) => {
    const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => { done(patchFrom(height, job as unknown as PageName), 0); } } as PageMaker<Patch>);
    let room = new RowRoom(), shown: ReturnType<FlatGround['select']> = [];
    for (let n = 1; n * pictureS <= seconds; n++) {
      shown = ground.selectWithin(view, n * pictureS, room = room.next(8, othersBytes, 0, 1000 * pictureS), undefined, Infinity);
      ground.end();
    }
    const pages = shown.filter(({ slot }) => slot >= 0).map(({ name }) => key(name)).sort(), waiting = ground.waitsForRoom(seconds).pages;
    ground.close();
    return { pages, waiting };
  };
  const quick = after(.016, seconds), slow = after(.8, seconds);
  expect(quick.pages.length).toBeGreaterThan(1000);
  expect(slow.waiting).toBe(0);
  expect(quick.waiting).toBe(0);
  expect(slow.pages).toEqual(quick.pages);
}, 120_000);

it('lets a wide page in beside more fine ones than a picture has room for, which waited without end and held all others behind it', () => {
  const height = rough(R), view = { ...over([1, .2, .1], 637_100, R), focalPx: 1158, widthPx: 1920, heightPx: 1080 };
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => { done(patchFrom(height, job as unknown as PageName), 0); } } as PageMaker<Patch>);
  let room = new RowRoom(), ready = 0;
  for (let n = 1; n <= 24; n++) {
    ready = ground.selectWithin(view, n * .8, room = room.next(8, 20 * MB, 0, 800), undefined, Infinity).filter(({ slot }) => slot >= 0).length;
    ground.end();
  }
  ground.close();
  expect(ready, 'it stood at 1322 from 12.8 s on').toBeGreaterThan(1500);
}, 120_000);
