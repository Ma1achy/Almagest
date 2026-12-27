import { expect, it, vi } from 'vitest';
import { MOST_CORNERS, PART_CORNERS } from '../../../src/engine/surface/draws';
import type { Draw } from '../../../src/engine/surface/draw';
import { Visible } from '../../../src/engine/surface/visible';

const draw = (key: string, reachM: number) => ({
  seen: { entry: { key, reachM }, originM: 100 }, mesh: 0, first: 0, count: 1, corners: PART_CORNERS,
} as Draw);

it('ranks a whole cluster against independent runs, keeps the margin and restores draw order', () => {
  const visible = new Visible(), cut = vi.fn();
  const small = draw('small', 8), large = draw('large', 20);
  const runs = Array.from({ length: MOST_CORNERS / PART_CORNERS - 1 }, (_, first) => ({ ...large, first }));
  const frame = (reachM: number) => {
    const cluster = draw('cluster', reachM);
    const regions = [0, 1].map(region => ({ ...cluster, region }));
    return visible.limit(100, cut)([small, ...regions, ...runs]);
  };
  expect(frame(10)).toEqual([small, ...runs]);
  expect(frame(20.25)).toEqual([small, ...runs]);
  const kept = frame(21);
  expect(kept.slice(0, 2).map(x => x.region)).toEqual([0, 1]);
  expect(kept.slice(2)).toEqual(runs.filter(x => kept.includes(x)));
  expect(kept).toHaveLength(MOST_CORNERS / PART_CORNERS);
  expect(cut).toHaveBeenCalledTimes(6);
});

it('rejects every region if a single part exceeds the submission limit', () => {
  const visible = new Visible(), cut = vi.fn();
  const cluster = draw('cluster', 20), small = draw('small', 8);
  const regions = [{ ...cluster, region: 0 }, { ...cluster, region: 1, corners: PART_CORNERS + 1 }];
  expect(visible.limit(100, cut)([...regions, small])).toEqual([small]);
  expect(cut).toHaveBeenCalledTimes(2);
});
