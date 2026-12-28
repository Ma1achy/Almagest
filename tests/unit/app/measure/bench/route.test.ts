import { expect, it } from 'vitest';
import { cameraViewKey } from '../../../../../src/engine/render/camera/flight/state';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { findPlace } from '../../../../../src/app/measure/routes/places.dev';
import { poses } from '../../../../../src/app/measure/routes/pose.dev';
import { baseline, compareRuns, costs, difference, type Trial } from '../../../../../src/app/measure/bench/repeated.dev';
import { parse, verbs } from '../../../../../src/ui/verbs.mjs';

const frame = (ms: number, speed = 1): Trial => ({
  pageMs: ms, workerMs: 0, chipMs: ms / speed, sumMs: 1 / speed, chipPerSum: ms, allocatedRowBytes: 0,
  heapChangeBytes: null, allocatedHeapBytes: null, reclaimedHeapBytes: null, jobs: 0, buffersSent: 0, buffersMade: 0, sentBytes: 0, late: 0, rays: null, stepsPerRay: null,
});
const readings = (cost = 1, speed = 1) => [{ place: 'galaxy', motion: 'rest',
  runs: [1, 1.01, 1, 1.02, .99].map(ms => costs([frame(ms * cost, speed)])) }];
const conditions = { route: 'galaxy', version: '1', widthPx: 64, heightPx: 48, device: 'twin', seed: 1, settings: {} };

it('names a doubled law, discounts a clock shift and treats overlap and a single run as noise', () => {
  const metric = (cost: number, speed: number) => compareRuns(readings(), readings(cost, speed)).find(r => r.metric === 'chipPerSum' && r.stat === 'median');
  expect(metric(2, 4)).toMatchObject({ old: 1, new: 2, change: 1, verdict: 'real' });
  expect(compareRuns(readings(), readings(1, 4)).every(c => c.verdict === 'noise')).toBe(true);
  expect(metric(1, 4)?.verdict).toBe('noise');
  expect(compareRuns(readings(), readings()).every(c => c.verdict === 'noise')).toBe(true);
  expect(difference([1, 3, 2], [1, 2, 3.1]).verdict).toBe('noise');
  expect(difference([1], [2]).verdict).toBe('noise');
});

it('keeps the p95, the worst and no pretend heap value', () => {
  const group = costs(Array.from({ length: 21 }, (_, i) => frame(i)));
  expect(group.pageMs).toEqual({ median: 10, p95: 19, worst: 20 });
  expect(group.heapChangeBytes).toBeUndefined();
});

it('refuses other devices, sizes, routes, settings, seeds, missing runs and damaged files', () => {
  const read = (patch: object) => baseline(JSON.stringify({ ...conditions, rows: readings(), ...patch }), conditions, readings());
  expect(read({}).ok).toBe(true);
  for (const patch of [{ route: 'disc' }, { widthPx: 2 }, { heightPx: 1 }, { device: 'other' }, { settings: { v: 1 } }, { seed: 2 }, { rows: [] },
    { rows: [{ ...readings()[0], runs: [{ pageMs: 0 }] }] }]) expect(read(patch).ok).toBe(false);
  expect(baseline('{', conditions, readings()).ok).toBe(false);
});

it('takes the route from one plug and distinguishes rest from repeatable travel', () => {
  expect(verbs.filter(v => v.name === 'bench')).toHaveLength(1);
  expect(parse(['bench', 'galaxy', '--runs', '5', '--against', 'then.json']).flags).toMatchObject({ runs: '5', against: 'then.json' });
  const found = findPlace('galaxy');
  if (!found.ok) throw Error(found.error.message);
  const scene = universeFrame(), path = poses(found.value, { scene, known: [scene] }, 80, 60);
  if (!path.ok) throw Error('Missing route');
  const eye = (motion: 'rest' | 'travel', i: number) => cameraViewKey(path.value(motion, i));
  expect(eye('rest', 0)).toBe(eye('rest', 59));
  expect(eye('travel', 0)).not.toBe(eye('travel', 59));
  expect(eye('travel', 59)).toBe(eye('travel', 59));
});
