import { expect, it } from 'vitest';
import { arrows, flat, placeAt, pointAt } from '../../../../../../src/kinds/land/planet/maps/projection';
import type { WorldMap } from '../../../../../../src/kinds/land/planet/maps/record';
import { decodeStateFromHash, encodeStateToHash, snapshotViewportState } from '../../../../../../src/engine/render/frame/export';
import { scenarioState } from '../../../../engine/run/config/scenario-state';

it('lays both poles as discs of true areas', () => {
  for (const [lat, lon] of [[90, 0], [45, 90], [2, -170], [-1, 20], [-60, 135], [-89, -30]] as const) { const [x, y] = pointAt(lat, lon, 'poles'), p = placeAt(x, y, 'poles')!; expect(p.lat).toBeCloseTo(lat, 6); if (Math.abs(lat) < 90) expect(p.lon).toBeCloseTo(lon, 6); expect(x < .5).toBe(lat >= 0); }
  expect(placeAt(.5, .02, 'poles')).toBeNull();
  const m: WorldMap = { id: 'x', name: 'X', group: 'Ground', unit: '', scale: { of: 'kinds', names: ['cap', 'rest'] }, read: d => d[2] > .5 ? 0 : 1 }, px = flat(m, 400, 200, undefined, undefined, 'poles'), dots = [...px], cap = dots.filter(v => v === px[100 * 400 + 100]).length, all = dots.filter(v => v).length;
  expect(cap / all).toBeCloseTo(.25, 2); expect(px[0]).toBe(0);
  const wind = arrows({ ...m, scale: { of: 'amount', low: 0, high: 10 }, way: () => [5, 0] }, 24, .04, undefined, 'poles'); expect(wind.length).toBeGreaterThan(100);
  for (const a of wind) { const north = a.from[0] < .5, X = (a.from[0] + a.to[0]) / 2 - (north ? .25 : .75), Y = ((a.from[1] + a.to[1]) / 2 - .5) / 2; expect(Math.sign(X * (a.to[1] - a.from[1]) / 2 - Y * (a.to[0] - a.from[0]))).toBe(north ? -1 : 1); }
});
it('goes with a link, without what a stranger adds', () => {
  const s = scenarioState(640, 480, 'spiral'), link = (worldMap: unknown) => { const o = { ...s.obs, worldMap } as never, own = { version: 'galaxy-jepa-s0-v4', params: s.params, camera: s.camera, obs: o }; return decodeStateFromHash(encodeStateToHash({ ...snapshotViewportState(own as never, null).scene, ...own } as never))!.obs.worldMap; };
  expect(link({ id: 'height', over: ['waters', 'No <b>', 3], at: 2, more: 'x' })).toEqual({ id: 'height', over: ['waters'], at: 2 }); expect(link({ id: '../x' })).toBeUndefined(); expect(link(undefined)).toBeUndefined();
});
