import { expect, it } from 'vitest';
import { WorkTimeline, type TimelineSpan } from '../../../../../src/engine/run/jobs/timeline';
import { barsOf, chainSays, longestChain, waitsBetween } from '../../../../../src/session/inquiry/survey/chain';

const span = (maker: string, askedMs: number, begunMs: number, doneMs: number, more: Partial<TimelineSpan> = {}): TimelineSpan => ({ maker, level: null, key: maker, askedMs, begunMs, doneMs, workMs: doneMs - begunMs, ...more });

it('follows the last piece back through its parent, the hand it waited for and what came before', () => {
  const spans = [span('form', 0, 0, 100), span('season', 100, 101, 400), span('other', 100, 100, 120), span('page', 100, 400, 450), span('relief', 300, 451, 900, { parent: 'page' })];
  expect(longestChain(spans).map(({ maker, because }) => [maker, because])).toEqual([['form', 'the first'], ['season', 'asked after'], ['page', 'a hand'], ['relief', 'its parent']]);
  expect(waitsBetween(spans)[0]).toEqual({ waiting: 'page', heldBy: 'season', ms: 299, times: 1 });
});
it('tells pieces of one maker one after another as one line', () => {
  const cells = Array.from({ length: 40 }, (_, i) => span('place/cell', 10 * i, 10 * i, 10 * i + 10, { key: 'cell ' + i }));
  expect(chainSays(longestChain([...cells, span('relief', 400, 400, 500)]))).toEqual(['0 to 400 ms place/cell, 40 pieces one after another, 400 ms at a worker', '400 to 500 ms relief, asked after the piece above was done']);
});
it('keeps spans only from a start that asks for them, and draws bars of what waited and worked', () => {
  const timeline = new WorkTimeline(), one = span('planet/form', 1000, 1500, 2000, { workMs: 500 });
  timeline.ended(one);
  expect(timeline.report(1)).not.toHaveProperty('spans');
  timeline.restart(1000, true);
  timeline.asked('planet/form', 0, 1000);
  timeline.begun('planet/form', 0, 1500, 500);
  timeline.done('planet/form', 0, 2000, { key: 'a', ms: 500, value: {}, ahead: false });
  timeline.ended(one);
  const { spans, rows, sinceMs } = timeline.report(2000);
  expect(spans).toMatchObject([{ askedMs: 0, begunMs: 500, doneMs: 1000 }]);
  const [bar] = barsOf(rows, sinceMs);
  expect(bar).toMatch(/^planet\/form 0 \|\.{30}={30} \| 1\/1, 500 ms of work, longest 500, done 1000 to 1000 ms$/);
});
it('tells of every piece when it was first drawn, and nothing of one never drawn', () => {
  const line = new WorkTimeline(), drawn = { a: 1 }, kept = { b: 1 };
  line.restart(100, true);
  for (const [key, value] of [['drawn', drawn], ['kept', kept]] as const) {
    line.done('page', 3, 150, { key, ms: 5, value, ahead: false });
    line.ended({ ...span('page', 110, 120, 150), level: 3, key });
  }
  line.seen(drawn, 180);
  line.seen(drawn, 190);
  expect(line.report(200).spans?.map(({ key, seenMs }) => [key, seenMs])).toEqual([['drawn', 80], ['kept', undefined]]);
});
