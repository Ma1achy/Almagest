import { expect, it } from 'vitest';
import { RowRoom } from '../../../../../src/engine/render/debug-picture/rows/places';
import type { PageMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import type { PageName } from '../../../../../src/kinds/land/planet/land/page/table';
import type { GroundView } from '../../../../../src/kinds/land/planet/land/ground/ask';
import { FlatGround, type Patch } from '../../../../../src/session/things/ground';
import { over, patchFrom, rough } from '../../../kinds/land/planet/land/ground/under';

// source: OURS, ground at rest asks once more by a finer rule
const AGAIN = 12;
const R = 1e6, VIEW: GroundView = { ...over([1, .2, .1], 12_000, R), focalPx: 600, widthPx: 1000, heightPx: 620 };

// source: MEASURED on this ground: 567 pages that the eye sees stand after 95 frames of 3 MB and all 1878 after 366; after 22 and 97 frames where six a second leave room for 11 MB. An eighth more is allowed
it.each([[60, 107, 412], [6, 25, 110]])('brings all ground over mountains at %f frames a second, what the eye sees first, and comes to rest', (fps, seenBy, restBy) => {
  const height = rough(R);
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => { done(patchFrom(height, job as unknown as PageName), 0); } } as PageMaker<Patch>);
  let room = new RowRoom(), stands = 0, lateAgain = 0, frames = 0;
  for (let quiet = 0; frames < restBy && quiet < 4; frames++) {
    room = room.next(1000 / fps);
    const waiting = ground.select(VIEW, true, (frames + 1) / fps, room).filter(({ slot }) => slot < 0).length;
    ground.end();
    if (!ground.late && ground.whole && !stands) stands = frames + 1;
    if (ground.late && stands) lateAgain++;
    quiet = waiting || ground.passing ? 0 : quiet + 1;
  }
  const { pages } = ground.waitsForRoom(0);
  ground.close();
  console.log('mountains at', fps, 'frames a second: seen ground stands after', stands, 'late again at rest for', lateAgain, 'at rest after', frames);
  expect(pages).toBe(0);
  expect(stands).toBeLessThan(seenBy);
  expect(lateAgain).toBeLessThan(AGAIN);
  expect(frames).toBeLessThan(restBy);
}, 900_000);
