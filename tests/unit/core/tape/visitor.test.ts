import { afterEach, expect, it } from 'vitest';
import { PicturesUnderGuard, tellPictures, visitorLines, watchPictures } from '../../../../src/core/tape/visitor';

const page = globalThis as { paced?: unknown; gpuPiece?: (what: string, ms: number, compiled: number) => void };
afterEach(() => { delete page.paced; delete page.gpuPiece; });

it('parts the time of a picture under the guard into the page, the chip and the waiting of the tool, and says what a visitor would wait', async () => {
  let now = 100;
  const stats = { sent: 7 }, pictures = new PicturesUnderGuard({ on: true, stats, async idle() { now += 50; } }, () => now);
  const picture = async (pageMs: number, pieces: readonly number[]) => {
    pictures.begin();
    now += pageMs;
    const done = pictures.end();
    for (const ms of pieces) { stats.sent++; pictures.piece(ms); }
    await done;
    now += 10;
  };
  await picture(5, [1, 2, 9]);
  await picture(20, [1]);
  await picture(1, []);
  pictures.begin();
  expect(pictures.tell()).toEqual([
    { atMs: 100, gapMs: 65, pieces: 3, pageMs: 5, chipMs: 12, toolMs: 38, visitorMs: 12 },
    { atMs: 165, gapMs: 80, pieces: 1, pageMs: 20, chipMs: 1, toolMs: 49, visitorMs: 20 },
  ]);
  expect(pictures.tell(150)).toHaveLength(1);
  const lines = visitorLines(pictures.tell());
  expect(lines[0]).toBe('ESTIMATE: a visitor would wait about 20.0 ms for this picture: 1 pieces, chip 1.0 ms, page 20.0 ms, the tool\'s waiting 49.0 ms, next picture after 80 ms');
  expect(lines[1]).toContain('of 2 pictures');
});

it('watches no page without the guard, and passes each piece on to who heard them before', () => {
  expect(watchPictures()).toBe(undefined);
  expect(tellPictures()).toBe(undefined);
  const told: string[] = [];
  page.paced = { on: true, stats: { sent: 0 }, async idle() { /* nothing is sent */ } };
  page.gpuPiece = what => { told.push(what); };
  const pictures = watchPictures()!;
  pictures.begin();
  page.gpuPiece('sweep', 3, 0);
  expect(told).toEqual(['sweep']);
});
