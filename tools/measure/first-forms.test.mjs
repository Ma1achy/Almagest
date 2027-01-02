import { expect, it } from 'vitest';
import { arrivalOf, judged, reckonedMs, tableOf, waitedFor } from './first-forms.mjs';

// source: MEASURED, the chain to the first ground of the meadow in the twin (1 January 2027)
const job = (maker, askedMs, begunMs, doneMs) => [maker, null, maker, null, askedMs, begunMs, doneMs, null];
const spans = [job('planet-air/keep', 2943, 8208, 12690), job('planet/charter', 40, 12691, 12881), job('planet/climate', 12881, 12944, 15524), job('planet/globe', 15525, 16295, 18505), job('planet/preview', 15530, 16826, 17709)];
const ground = { place: 'meadow', on: 'twin', seconds: 20, spans, firsts: { rows: [{ what: 'ground', held: { frame: 9, ms: 17797, chipMs: 0 } }] } };

it('says of a kind what it waited for, and names the work that held its place in the queue', () => {
  const steps = waitedFor(spans, /^planet\/preview/, 17797);
  expect(steps.map(({ why, ms }) => [why, ms])).toEqual([['queue', 12651], ['work', 190], ['queue', 63], ['work', 2580], ['queue', 1296], ['work', 883], ['reply', 88]]);
});

// source: MEASURED, a root page of the meadow on exp/one-line 99b7425d0 in the twin (1 January 2027)
it('tells work of its own from lying on a hand behind another piece', () => {
  const work = [['crew #2', 'galaxy made', 5004, 5130], ['crew #2', 'planet preview', 10134, 270], ['crew #2', 'catalogue addresses ages', 10427, 13415], ['crew #4', 'galaxy made', 755, 5729]];
  const steps = waitedFor([job('planet/preview', 5041, 5041, 24017)], /^planet\/preview/, 24100, work);
  expect(steps.map(({ why, ms }) => [why, ms])).toEqual([['reply', 5041], ['behind', 18508], ['work', 468], ['reply', 83]]);
  expect(steps[1].of).toBe('planet/preview on a hand behind catalogue addresses ages 13415, galaxy made 5093');
  const after = waitedFor([job('planet/preview', 5041, 5041, 24017), job('web tiles/stands', 24000, 24100, 24480), job('planet/preview', 24485, 24485, 24900)], /^planet\/preview/, 24950, work);
  expect(after.filter(({ why }) => why === 'behind').map(({ ms }) => ms)).toEqual([18508]);
  const told = waitedFor([[...job('planet/preview', 5041, 5041, 24017), 23747]], /^planet\/preview/, 24100, work);
  expect(told.map(({ why, ms }) => [why, ms])).toEqual([['reply', 5041], ['behind', 18706], ['work', 270], ['reply', 83]]);
  const queued = waitedFor([job('planet/charter', 40, 6000, 6200)], /^planet/, 6200, work);
  expect(queued[0]).toMatchObject({ why: 'queue', of: 'planet/charter, while the hands did galaxy made 6241' });
});

it('calls a kind that never came late, and lets the list of late kinds only shrink', () => {
  const { table } = tableOf([ground]), rows = Object.fromEntries(table.map(({ kind, ms }) => [kind, ms]));
  expect(rows).toMatchObject({ ground: 17797, sky: Infinity });
  expect(judged(table, ['sky']).red).toContain('ground');
  expect(judged([{ kind: 'sky', ms: 200 }], ['sky'])).toMatchObject({ red: [], met: ['sky'] });
});

it('adds to the seconds of the twin what the chip took from the held form to the shown one', () => {
  const chip = { heldMs: 9000, held: { frame: 10, chipMs: 100 }, shown: { frame: 40, chipMs: 300 } };
  expect(reckonedMs({ heldMs: 700 }, chip)).toBe(1200);
  expect(reckonedMs(undefined, undefined)).toBeUndefined();
  expect(arrivalOf({ ...ground, on: undefined }).arrivals.find(({ kind }) => kind === 'ground').on).toBe('chip');
});
