import { expect, it } from 'vitest';
import { WorkTimeline } from '../../../../../src/engine/run/jobs/timeline';

it('says when a kind of piece was asked, begun, done and drawn, from the last restart', () => {
  const line = new WorkTimeline(), page = {}, made = { page };
  line.asked('planet/relief', 3, 5);
  line.restart(100);
  line.asked('planet/relief', 3, 110);
  line.begun('planet/relief', 3, 130, 20);
  line.done('planet/relief', 3, 190, { key: 'a', ms: 60, value: made, ahead: false });
  line.seen(page, 200);
  expect(line.report(300)).toEqual({ sinceMs: 200, rows: [expect.objectContaining({
    maker: 'planet/relief', level: 3, asked: 1, begun: 1, done: 1, seen: 1, waitedMs: 20, workMs: 60, seenMs: 60,
    firstAskedMs: 10, firstBegunMs: 30, firstDoneMs: 90, lastDoneMs: 90, firstSeenMs: 100,
  })] });
});

it('counts a piece as drawn once, by what was made or by its key', () => {
  const line = new WorkTimeline(), made = {};
  line.done('tree/wood', null, 1, { key: 'oak', ms: 7, value: made, ahead: true });
  line.done('tree/wood', null, 2, { key: 'ash', ms: 5, value: {}, ahead: true });
  line.seen('oak', 3);
  line.seen(made, 4);
  expect(line.report(5).rows[0]).toMatchObject({ done: 2, seen: 1, seenMs: 7, aheadMs: 12 });
});
