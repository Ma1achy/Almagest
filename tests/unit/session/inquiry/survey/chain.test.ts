import { expect, it } from 'vitest';
import { WorkTimeline, type TimelineSpan } from '../../../../../src/engine/run/jobs/timeline';
import { codeIn, dearWait, madeAgain, tellDear } from '../../../../../src/core/tape/dear';
import { atWorkSays, barsOf, chainSays, codeSays, knownChain, longestChain, waitsBetween, waysSay } from '../../../../../src/session/inquiry/survey/chain';

const span = (maker: string, askedMs: number, begunMs: number, doneMs: number, more: Partial<TimelineSpan> = {}): TimelineSpan => ({ maker, level: null, key: maker, askedMs, begunMs, doneMs, workMs: doneMs - begunMs, ...more });

it('follows the last piece back through its parent, the hand it waited for and what came before', () => {
  const spans = [span('form', 0, 0, 100), span('season', 100, 101, 400), span('other', 100, 100, 120), span('page', 100, 400, 450), span('relief', 300, 451, 900, { parent: 'page' })];
  expect(longestChain(spans).map(({ maker, because }) => [maker, because])).toEqual([['form', 'the first'], ['season', 'asked after'], ['page', 'a hand'], ['relief', 'its parent']]);
  expect(waitsBetween(spans)[0]).toEqual({ waiting: 'page', heldBy: 'season', ms: 299, times: 1 });
});
it('tells pieces of one maker one after another as one line', () => {
  const cells = Array.from({ length: 40 }, (_, i) => span('place/cell', 10 * i, 10 * i, 10 * i + 10, { key: 'cell ' + i }));
  expect(chainSays(longestChain([...cells, span('relief', 400, 400, 500)]))).toEqual(['0 to 400 ms place/cell, 40 pieces one after another, 400 ms at a worker', '400 to 500 ms relief, next asked after the piece above was done; nothing tells that it waited for it']);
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
it('takes for known only what was written down, and not that one piece was asked for after another was done', () => {
  const spans = [span('land', 0, 0, 2020), span('web tile', 0, 90, 2030), span('patch', 2217, 2217, 2443)];
  expect(longestChain(spans).map(({ maker }) => maker)).toEqual(['web tile', 'patch']);
  expect(knownChain(longestChain(spans)).map(({ maker }) => maker)).toEqual(['patch']);
});
it('tells the code that was fetched inside a piece of work, and which other work lay in the same hand', () => {
  const file = (name: string, startTime: number, responseEnd: number) => ({ name, startTime, responseEnd, decodedBodySize: 1e6 });
  const code = codeIn([file('http://here/a.js', 10, 40), file('http://here/b.ts?v=1', 30, 510), file('http://here/c.wasm', 0, 900)], 'web tiles/tile')!;
  expect(code).toMatchObject({ ms: 500, bytes: 2e6 });
  expect(codeIn([])).toBeUndefined();
  expect(codeSays([{ ...code, by: 'deep-field/land' }, { what: 'crust', key: 'a', ms: 90, by: 'deep-field/land' }])).toEqual(
    ['code fetched inside deep-field/land: 2.0 MB in 500 ms, 1 times, longest 500 ms; begun in the same hand and perhaps the one that asked: web tiles/tile']);
});
it('tells a long piece from the question sent to the answer heard, and what its hand waited for inside', async () => {
  const land = span('deep-field/land', 300, 380, 2020, { receivedMs: 382, workedFromMs: 392, madeMs: 2010, workMs: 1618 });
  tellDear();
  expect(await dearWait('the code of births', 'Moon', new Promise(done => { setTimeout(() => { done(7); }, 40); }))).toBe(7);
  const waited = tellDear(), [says] = waysSay([span('web tile', 0, 0, 9000), land], [{ ...waited[0]!, ms: 1400, by: 'deep-field/land' }]);
  expect(says).toBe('deep-field/land sent at 380: read by its hand after 2 ms, begun after 10, made after 1618 (1618 of work), heard after 10; inside all of its kind: wait for the code of births 1400');
  expect(madeAgain([...waited, ...waited].map(one => ({ ...one, by: 'land' }))), 'a wait is no work made twice').toEqual([]);
});

it('names the pieces that hold a hand without having ended, the longest first', () => {
  const timeline = new WorkTimeline();
  timeline.restart(1000);
  const { atWork } = timeline.report(3000, [{ maker: 'planet/patch', level: 0, begunMs: 1500 }, { maker: 'light-picture/matter', level: null, begunMs: 400 }]);
  expect(atWorkSays(atWork!)).toEqual(['still at work: light-picture/matter, begun at -600 ms', 'still at work: planet/patch 0, begun at 500 ms']);
});
